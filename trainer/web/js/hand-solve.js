// Works out what the solver says about every decision the player had in a hand (hand.js), in the background and
// one at a time. Which of the solver's parts can answer depends on the decision, and each answer says which one did:
//
//   chart    preflop strategy
//   library  a stored flop with the same line, cards and stacks
//   own      a turn or river after a flop this device has solved for this hand, graded by the rule of own-flop.js
//   solver   two players, solved on this device: `exploit` says how far from perfect play it is for its bet sizes
//   sampled  three or more players (or a flop that cannot be solved here): an estimate, made twice to see if it holds
//
// Whatever none of them can answer stays open and says why. No page in here; tests pass in their own `call`.
import { mixSaid, nearly, openOf, turnedSay } from "./close-opens.js";
import { bb, pct, sum } from "./util.js";
import { COMBOS, className, classOf, combo, names as cardNames, name as cardName, prettyAll, read, texture } from "./cards.js";
import { kindOff, GRADES, HINT_SAY, isShut, SHUT_SAY, unagreed, RARE_SAYS, SEATS, STREETS, actLabel, counts, grade, isAggro, labelOf, offLine, price, toneOf, ledTurn, turnDoubt, TURN_SAYS, agreeSay } from "./model.js";
import { inBB, publicLog, token } from "./dealer.js";
import { withFlopSize } from "./size-mark.js";
import { closest, gradeFlop, gradePreflop, libraryRanges, matchFlop, note, walkFlop } from "./playbot.js";
import { flopSizesOf, nearest, sizesOf } from "./hhparse.js";
import { OFF_RULE, rangeMakeup } from "./tutor-facts.js";
import { manyway } from "./tutor-why.js";
import { guessed, preflop as askChart, sizeDoubt, solving, start } from "./engine.js";
import { deviceFlops } from "./menu.js";
import { borrowed } from "./seats.js";
import { NodeView, Tree, libraryIndex, openFlop } from "./tree.js";
import { actions, follow, inChipsOf, money, says, stakesOf } from "./hand.js";
import { rakeWords } from "./table-money.js";
import { flopSteps, loadMore, planOf, ruled, sameAct, settled, treeOf } from "./own-flop.js";
import { recordFor } from "./flop-job.js";
import { tsolverPre } from "./trust.js";

const CHART = 6; // the largest table the charts were made for, until a bigger one shows up in them
const nap = (ms) => new Promise((r) => setTimeout(r, ms));

/* ---------- the engine that follows whole hands ---------- */

let desk = null;
let idle;
/** Its own worker, so a long estimate never holds up the charts. Let go after a minute without work. */
const table = (req) => {
  clearTimeout(idle);
  desk ??= start({ preflop: true });
  return desk.call({ op: "table", ...req }).finally(() => {
    clearTimeout(idle);
    idle = setTimeout(() => (desk?.end(), (desk = null)), 60000);
  });
};

/* ---------- which table size the charts know ---------- */

const known = new Map();
/** Whether the charts really hold tables of n: an open from the first seat has to have trained answers, and not those of six seats once more (seats.js). */
export function covers(n, chart = askChart) {
  if (!known.has(n)) known.set(n, chart(["r2.5"], { players: n }).then(async (pf) => !!pf.known && !!pf.grid?.some(Boolean) && !(await borrowed(n, 100, chart)), () => (known.delete(n), false)));
  return known.get(n);
}
/**
 * The same hand at a table the charts know. Early seats that folded can be left out: what remains is the smaller
 * table. {hand, keep: [old seat by new seat], note} or {why}.
 */
export async function shrink(hand, chart = askChart) {
  const all = hand.stacks.map((_, i) => i);
  if (await covers(hand.n, chart)) return { hand, keep: all, note: "" };
  const extra = hand.n - CHART;
  if (extra > 0 && hand.hero !== undefined && !(hand.hero >= 2 && hand.hero < 2 + extra) && hand.acts.length >= extra && hand.acts.slice(0, extra).every((t) => t === "f")) {
    const keep = all.filter((p) => p < 2 || p >= 2 + extra);
    return {
      hand: { ...hand, n: CHART, hero: keep.indexOf(hand.hero), stacks: keep.map((p) => hand.stacks[p]), acts: hand.acts.slice(extra), shown: Object.fromEntries(Object.entries(hand.shown || {}).filter(([p]) => keep.includes(+p)).map(([p, c]) => [keep.indexOf(+p), c])) },
      keep, note: `Read from the ${CHART}-player charts, because the first ${extra === 1 ? "seat" : extra + " seats"} folded`,
    };
  }
  return { why: `The charts cover tables of up to ${CHART} players for now, and in this hand ${hand.hero >= 2 && hand.hero < 2 + extra ? `you sit in one of the first ${extra} seats, which have to be played tighter` : `one of the first ${extra} seats did not fold`}. So it is not judged.` };
}

/* ---------- one hand ---------- */

const full = (list) => {
  const r = new Float32Array(1326);
  list.forEach(([c, w]) => (r[c] = w));
  return r;
};
const readTok = (t, step) => {
  if (t.length === 1) return { t };
  const to = parseFloat(t.slice(1));
  const me = step.seats[step.actor];
  return { t: t[0], to, ...(to >= me.stack + me.bet - 0.011 && { allin: true }) };
};

/** What stands in place of a verdict on a flop that is not stored. */
const OWN_FLOP = "This device solved your flop well enough to judge the turn and river, but not your play on the flop itself.";
export const NO_VERDICT = "This flop was not solved, so your play on it is not judged.";

export class HandSolve {
  /** onChange() is called whenever a decision gets its answer or progress changes. */
  constructor(hand, onChange = () => {}, { chart = askChart, call = table, ms = 3500 } = {}) {
    Object.assign(this, { hand, onChange, chart, call, ms, busy: "", over: false, note: "", gone: false });
    this.steps = follow(hand).steps;
    this.spots = actions(hand).filter((a) => a.mine).map((a) => ({ at: a.at, street: a.street, state: "wait", why: "", step: this.steps[a.at] }));
  }
  /** Runs once; later calls give the same promise. Never fails. */
  run() {
    return (this.job ??= this.work().catch((e) => console.warn("hand", e)).then(() => {
      this.spots.forEach((x) => x.state === "wait" && this.none(x, "The solver could not work this one out."));
      this.busy = "";
      this.over = true;
      this.tell();
    }));
  }
  stop() {
    this.gone = true;
  }
  tell() {
    if (!this.gone) this.onChange();
  }
  say(text) {
    this.busy = text;
    this.tell();
  }
  none(x, why) {
    Object.assign(x, { state: "none", why });
    this.tell();
  }
  /** Put an answer in place, with the seat names of the real table. */
  done(x, d, chosen, from, extra = {}) {
    const real = x.step;
    const seats = this.small.keep;
    d.seats = d.seats.map((s, i) => ({ ...s, name: SEATS[this.hand.n][seats[i]] }));
    d.history = real.history;
    d.title = this.title(x);
    d.drill = "hand";
    if (x.street === 3 && ledTurn(this.steps.slice(0, x.at).map((q) => q.act).filter(Boolean))) d.led = true;
    const i = chosen >= 0 ? chosen : null;
    // The ranges after the flop come from the same charts, so a raise size they do not know is said on every street.
    if (x.street && this.doubt && !d.doubt) Object.assign(d, { doubt: this.doubt }), extra = { ...extra, why: [extra.why, this.doubt].filter(Boolean).join(" ") };
    if (from !== "own" && offLine(d) && !(i !== null && counts(grade(d, i)))) extra = { ...extra, why: [extra.why, RARE_SAYS].filter(Boolean).join(" ") };
    else if (from === "library" && isShut(d)) extra = { ...extra, why: [extra.why, SHUT_SAY].filter(Boolean).join(" ") };
    else if (i !== null && unagreed(d, i)) extra = { ...extra, why: [extra.why, agreeSay(d)].filter(Boolean).join(" ") };
    else if (!offLine(d) && turnDoubt(d)) extra = { ...extra, g: undefined, why: [extra.why, TURN_SAYS].filter(Boolean).join(" ") };
    if (extra.hint) d.hint = true;
    Object.assign(x, { state: "done", from, d, rough: !!this.guess && x.street > 0, bare: !!(this.guess || this.bare) && x.street > 0, chosen: i, ...extra, g: extra.g !== undefined ? extra.g : i === null ? null : withFlopSize(d, i, grade(d, i), inBB(real.act?.to ?? 0)) });
    this.tell();
  }
  title(x) {
    const live = x.step.seats.filter((s) => !s.folded);
    const me = SEATS[this.hand.n][this.hand.hero];
    return x.street === 0 ? `${me} before the flop` : live.length === 2 ? `${me} vs ${live.find((s) => !s.hero).name}, ${STREETS[x.street].toLowerCase()}` : `${me}, ${live.length} players, ${STREETS[x.street].toLowerCase()}`;
  }

  async work() {
    if (!this.spots.length) return;
    if (await this.solvedHere().catch(() => false)) for (const x of this.spots) if (x.street > 1 && x.state === "done" && (x.hint || x.from === "solver")) Object.assign(x, { state: "wait", kept: undefined, hint: undefined, said: undefined, forced: undefined, why: "", g: null, from: undefined });
    if (this.hand.straddle) return this.spots.forEach((x) => this.none(x, "This hand had a straddle, which the solver was not trained on."));
    this.say("Looking at the charts");
    const s = await shrink(this.hand, this.chart);
    if (s.why) {
      this.small = { hand: this.hand, keep: this.hand.stacks.map((_, i) => i) };
      this.spots.filter((x) => !x.street).forEach((x) => this.none(x, s.why));
      this.guess = true; // the ranges then come from a general rule of the engine, so nothing after the flop is graded by them
    } else this.small = s;
    this.note = this.small.note || "";
    const { hand } = this.small;
    this.shift = this.hand.acts.length - hand.acts.length;
    for (const x of this.spots) {
      const h = follow(hand, x.at - this.shift).h;
      x.n = note({ h, hero: hand.hero }, token(follow(hand, x.at - this.shift + 1).h.log.at(-1)));
    }
    for (const x of this.spots.filter((y) => !y.street && y.state === "wait")) {
      const h = follow(hand).h;
      await gradePreflop({ h, hero: hand.hero }, x.n, (line, o) => this.chart(line, o)).catch(() => {});
      if (x.n.state !== "graded") this.none(x, x.n.why || "The charts could not follow this line.");
      else {
        const even = hand.stacks.every((q) => q === hand.stacks[0]);
        const d = x.n.d;
        if (even && hand.stacks[0] !== 100) d.key += "|" + hand.stacks[0];
        if (!even || hand.n !== 6) delete d.line, (d.key = "hand|" + x.at);
        const doubt = await sizeDoubt(x.n.line, { stacks: hand.stacks }, this.chart).catch(() => null);
        if (doubt) Object.assign(d, { doubt: doubt.text, lean: doubt.lean });
        this.done(x, d, x.n.i, "chart", { why: [x.n.why, doubt?.text].filter(Boolean).join(" ") });
      }
      if (this.gone) return;
    }
    if (!this.guess && this.spots.some((x) => x.street && x.state === "wait")) {
      const h = follow(hand).h;
      const line = h.log.filter((e) => e.street === 0).map(token);
      this.doubt = (await sizeDoubt(line, { stacks: hand.stacks }, this.chart).catch(() => null))?.text || "";
      const loose = await guessed(line, { stacks: hand.stacks }, this.chart).catch(() => new Set());
      this.bare = loose.size > 0;
    }
    for (let street = 1; street < 4; street++) {
      const open = () => this.spots.filter((x) => x.street === street && x.state === "wait");
      if (!open().length || this.gone) continue;
      const first = this.steps.find((q) => q.street === street);
      if (first.seats.filter((q) => !q.folded).length === 2) {
        if (street === 1 && hand.n >= CHART) await this.library().catch((e) => console.warn("library", e));
        // A stored flop judges the play on it. Nothing else does (menu.js): no verdict and no numbers from a poorer solve.
        if (street === 1 && !deviceFlops()) for (const x of open()) this.none(x, this.flop ? OWN_FLOP : NO_VERDICT);
        if (street > 1 && this.flop && open().length) await this.own().catch((e) => (this.trouble = String(e?.message || e)));
        if (open().length) await this.exact(street).catch((e) => (this.trouble = String(e?.message || e)));
      }
      for (const x of open()) {
        if (this.gone) return;
        await this.estimate(x).catch((e) => this.none(x, /not in/.test(e.message) ? e.message : "The solver could not estimate this one."));
      }
    }
  }

  /** Has this device solved the flop of this hand? {plan, rec} then. Needs no charts beyond the fold of early seats. */
  async solvedHere() {
    if (this.hand.straddle || this.hand.board.length < 4) return false;
    const s = this.small || (await shrink(this.hand, this.chart));
    if (s.why) return false;
    await loadMore();
    const plan = planOf(s.hand, await libraryIndex());
    const rec = plan.ok && (await recordFor(plan.id));
    return (this.flop = rec ? { plan, rec } : null);
  }
  /** Turn and river behind a flop solved on this device. What the rule cannot judge keeps its figures, with the reason. */
  async own() {
    const { plan, rec } = this.flop;
    const { hand } = this.small;
    const t = treeOf(plan, rec, hand.board);
    const me = combo(...hand.cards);
    const path = flopSteps(plan, t.plain);
    const spot = (k) => this.spots.find((y) => y.at === k + this.shift);
    const rest = () => this.spots.filter((x) => x.street > 1 && x.state === "wait");
    if (!path) return;
    const steps = [path, [...path]]; // the same way through both trees
    let street = 1;
    for (const s of follow(hand).steps.filter((q) => q.act && q.street > 1)) {
      if (this.gone) return;
      const x = s.act.p === hand.hero ? spot(s.at) : null;
      const no = plan.not.find((q) => q.at === s.at);
      if (no) return rest().forEach((y) => this.none(y, plan.not.find((q) => q.at === y.at - this.shift)?.why || no.why));
      if (s.street > street) steps.forEach((l) => l.push(cardName(hand.board[s.street + 1]))), (street = s.street);
      const views = [];
      for (const [i, k] of ["plain", "shifted"].entries()) views.push(await this.node(t[k], steps[i], `Solving the ${STREETS[street].toLowerCase()}${i ? " again, with strong hands held back on the flop" : ""}`));
      if (views.some((v) => !settled(v))) return rest().forEach((y) => this.none(y, `This device did not get the ${STREETS[street].toLowerCase()} solved well enough in the time it has, so there is no verdict.`));
      const act = { ...s.act, to: s.act.to === undefined ? undefined : inBB(s.act.to) };
      const [i, j] = views.map((v) => sameAct(v, act));
      const [v, w] = views;
      if (x) {
        const [q, r] = [v.at(me), w.at(me)];
        if (!q || v.reach[v.player][me] <= 1e-4) return rest().forEach((y) => this.none(y, "The solver would not hold this hand here after your earlier play, so it has no opinion from here on."));
        if (i < 0) return rest().forEach((y) => this.none(y, "A size like yours was not among those checked, so there is no verdict from here on."));
        const d = (view, h) => ({ ...x.n.d, kind: "postflop", key: "hand|" + x.at, street, board: x.step.board, pot: view.pot, toCall: view.toCall, acts: view.acts, freq: h.freq.map((y) => y / (sum(h.freq) || 1)), ev: h.ev, view, exploit: view.exploit });
        const mine = d(v, q);
        const g = ruled(mine, i, r && d(w, r), j);
        if (x.state === "wait") this.done(x, { ...mine, behind: true, tree: t.plain, steps: [...steps[0]] }, i, "own", { exploit: v.exploit, g, ...(g.own && { hint: true, why: g.own }) });
      }
      if (i < 0 || j < 0) return rest().forEach((y) => this.none(y, "A bet size on the way was not among those checked, so there is no verdict from here on."));
      steps[0].push(i);
      steps[1].push(j);
    }
  }
  /** One decision of a tree. Whatever else needs the solver goes first while nobody looks at this hand (hand-results.js). */
  async node(tree, path, words) {
    for (let go = 0; ; go++) {
      while (this.behind && solving() && !this.gone) await nap(500);
      try {
        return await tree.node(path, (p) => p.exploit !== undefined && this.say(`${words}, ${Math.round((p.ms || 0) / 1000)} s`));
      } catch (e) {
        // Practice or Study needed the solver for a moment.
        if (!/stopped/.test(e.message) || (go > 12 && !this.behind) || this.gone) throw e;
        await nap(400);
      }
    }
  }

  /* a stored flop */
  async library() {
    const { hand } = this.small;
    const h = follow(hand).h;
    const m = matchFlop({ ...h, board: hand.board }, await libraryIndex());
    if (!m || m.near) return; // only the very pot will do
    this.say("Reading the stored flop");
    const tree = await openFlop(m.entry.id);
    const w = await walkFlop(h, m, tree);
    if (!w) return;
    // A stored bet of 75% is not the half pot that was bet: such a flop is no judge of it.
    if (w.seen.some(({ k, v, i }) => isAggro(v.acts[i]) && !v.acts[i].allin && Math.abs(Math.log((v.acts[i].to * w.scale) / inBB(h.log[k].to))) > 0.12)) return;
    for (const x of this.spots.filter((y) => y.street === 1 && y.state === "wait")) {
      gradeFlop({ h, hero: hand.hero }, x.n, w, m, NodeView);
      if (x.n.state === "graded") this.done(x, { ...x.n.d, key: "hand|" + x.at, stored: x.n.d.key }, x.n.i, "library", { exploit: m.entry.exploit, why: x.n.why });
      else x.n.state = "wait";
    }
    this.ranges = libraryRanges(w, m);
    this.agreed = tree.agreed; // then nothing after this flop has a grade (agree.js)
  }

  /** The hand up to action `at`, as the engine follows it. A stored flop knows the ranges better, so its go in after the flop. */
  log(at, more = []) {
    const { hand } = this.small;
    const out = publicLog(follow(hand, at).h);
    if (this.ranges) {
      const cards = out.map((t, i) => (/^[2-9TJQKA]/.test(t) ? i : -1)).filter((i) => i >= 0);
      if (cards.length > 1) out.splice(cards[1] + 1, 0, { ranges: this.ranges });
    }
    return [...out, ...more];
  }
  ask(what, at, extra, id = "") {
    const { hand } = this.small;
    return this.call({ do: what, hand: `mine-${JSON.stringify([hand.acts, hand.board])}-${id}`, seed: 7 + id.length + (id.charCodeAt(0) || 0), stacks: hand.stacks, log: this.log(at, extra.more), ...extra, more: undefined });
  }
  /** Ranges by seat just before action `at`, with the player's real hand put in if the solver would not have it there. */
  async rangesAt(at) {
    const { hand } = this.small;
    const r = Object.fromEntries(Object.entries((await this.ask("ranges", at, {})).ranges).map(([p, l]) => [p, full(l)]));
    const mine = r[hand.hero];
    const me = combo(...hand.cards);
    const top = Math.max(...mine) || 1;
    const forced = mine[me] < top * 0.05;
    if (forced) mine[me] = top * 0.05;
    return { r, forced };
  }

  /* two players, solved here */
  async exact(from) {
    const { hand } = this.small;
    const f = follow(hand);
    const st = f.steps;
    const first = st.find((q) => q.street === from);
    this.say(`Reading both ranges for the ${STREETS[from].toLowerCase()}`);
    const { r, forced } = await this.rangesAt(first.at);
    const live = first.seats.map((q, i) => (q.folded ? -1 : i)).filter((i) => i >= 0);
    const board = hand.board.slice(0, from + 2);
    const hint = from > 1 && !this.ranges; // from the flop on the ranges are only as good as a stored flop makes them (HINT_SAY)
    const story = { ...hand, acts: f.h.log.map((e) => ({ s: e.street, p: e.p, t: e.t, to: e.to === undefined ? undefined : inBB(e.to), allin: e.allin })) };
    const shape = st.map((q) => ({ ...q, act: q.act ? q.at : undefined }));
    const tree = new Tree({
      ranges: live.map((p) => r[p]), board, hint, agreed: from > 1 && !!this.ranges && this.agreed, pot: first.pot, stacks: live.map((p) => first.seats[p].stack),
      // Every bet that was made is one the solver may make too, or the answer would go by another price.
      ...(from > 1 ? { sizes: sizesOf(story, shape, from) } : { sizes: flopSizesOf(story, shape) || undefined, late: { 2: sizesOf(story, shape, 2), 3: sizesOf(story, shape, 3) } }),
    });
    const me = combo(...hand.cards);
    const steps = [];
    let street = from;
    const node = (path) => this.node(tree, path, `Solving the ${STREETS[Math.min(3, path.filter((x) => typeof x === "string").length + from)].toLowerCase()}`);
    for (const a of story.acts.map((x, k) => ({ ...x, k })).filter((x) => x.s >= from)) {
      if (this.gone) return;
      if (a.s > street) {
        steps.push(cardName(hand.board[a.s + 1]));
        street = a.s;
      }
      const v = await node([...steps]);
      const i = nearest(v.acts, a);
      if (a.p === hand.hero) {
        const x = this.spots.find((y) => y.at === a.k + this.shift);
        const q = v.at(me);
        if (!q) {
          // On a later street the hand is solved afresh from there, with the player's own hand put into the range.
          if (x.state === "wait" && a.s === from) this.none(x, "From here on the solver would not hold this hand, so it has no opinion.");
          return;
        }
        if (x.state === "wait") {
          const t = sum(q.freq) || 1;
          this.done(x, { ...x.n.d, kind: "postflop", key: "hand|" + x.at, street: a.s, board: x.step.board, pot: v.pot, toCall: v.toCall, acts: v.acts, freq: q.freq.map((y) => y / t), ev: q.ev, view: v, tree, steps: [...steps] }, i, "solver", {
            exploit: v.exploit, forced, ...(hint && { hint }), why: i >= 0 && isAggro(a) && !v.acts[i].allin && Math.abs(Math.log(v.acts[i].to / a.to)) > 0.12 ? `Your size was compared with ${actLabel(v.acts[i], { pot: v.pot }).toLowerCase()}, the nearest one solved.` : "",
          });
        }
      }
      if (i < 0) return;
      steps.push(i);
    }
  }

  /* three or more players */
  async estimate(x) {
    const { hand } = this.small;
    const at = x.at - this.shift;
    const players = x.step.seats.filter((q) => !q.folded).length;
    this.say(`Estimating the ${STREETS[x.street].toLowerCase()} with ${players} players`);
    const { r, forced } = await this.rangesAt(at);
    const mine = [...r[hand.hero]].map((w, c) => [c, Math.round(w * 1e4) / 1e4]).filter((q) => q[1] > 0);
    const me = combo(...hand.cards);
    // Its own hand at full weight: hands that are rare in the range would be left out of the estimate.
    mine.find((q) => q[0] === me)[1] = 1;
    const two = [];
    for (const id of ["a", "b"]) {
      if (this.gone) return;
      two.push(await this.ask("decide", at, { more: [{ ranges: { [hand.hero]: mine } }], seat: hand.hero, cards: cardNames(hand.cards), kind: "balanced", ms: this.ms }, id));
    }
    if (two.some((q) => q.from !== "sampled" && q.from !== "solver")) throw new Error("The estimate does not hold an answer for your hand, so it is not in here.");
    const mix = two[0].mix.map(([t, w]) => [t, (w + (two[1].mix.find((q) => q[0] === t)?.[1] ?? w)) / 2]);
    const total = sum(mix.map((q) => q[1])) || 1;
    // Compare fold, passive and betting as a whole: how a bet is split over sizes wanders from run to run.
    const sort = (t) => (/^[bra]/.test(t) ? "b" : t);
    const share = (q, s) => sum(q.mix.filter(([t]) => sort(t) === s).map(([, w]) => w)) / (sum(q.mix.map(([, w]) => w)) || 1);
    const spread = Math.max(...["f", "x", "c", "b"].map((s) => Math.abs(share(two[0], s) - share(two[1], s))));
    const step = follow(hand, at + 1).steps[at];
    const seen = new Set();
    const list = mix.filter(([t]) => !seen.has(t) && seen.add(t));
    const acts = list.map(([t]) => readTok(t, step));
    const d = { ...x.n.d, kind: "postflop", key: "hand|" + x.at, acts, freq: list.map((q) => q[1] / total), ev: null, view: null, estimate: true };
    // Equity against everyone at once, from the same ranges. This solver plays later streets coarsely,
    // so a fold with clearly more equity than the price needs is a doubt, not an answer.
    const dead = [...hand.cards, ...step.board];
    const foes = step.seats.map((q, i) => ({ ...q, i })).filter((q) => !q.folded && q.i !== hand.hero);
    const lists = foes.map((q) => [...r[q.i]].map((w, c) => [c, w]).filter(([c, w]) => w > 0.002 && !COMBOS[c].some((y) => dead.includes(y))));
    const equity = lists.every((l) => l.length) ? manyway(hand.cards, lists, step.board, 6000) : null;
    const need = step.toCall > 0 ? price(step).need : null;
    const fold = list.find(([t]) => t === "f")?.[1] / total || 0;
    const doubt = fold > 0.5 && equity !== null && need !== null && equity > need + 0.05;
    const holds = foes.map((q) => `${SEATS[this.hand.n][this.small.keep[q.i]]}: ${rangeMakeup(r[q.i], step.board).list.filter((m) => m.share > 0.06).slice(0, 5).map((m) => `${m.cat} ${pct(m.share)} (${m.eg.split(" ").slice(0, 3).join(" ")})`).join(", ")}`);
    const good = players === 2 && two.every((q) => q.from === "solver") && two[0].exploit !== null;
    this.done(x, d, closest(acts, x.n.did), good ? "solver" : "sampled", { ...(x.street > 1 && !this.ranges && good && { hint: true }), spread, players, forced, equity, need, doubt, holds, exploit: good ? Math.max(...two.map((q) => q.exploit)) : null });
  }
}

/* ---------- in words ---------- */

/** How far an answer can be trusted, in one short sentence for the player. */
export function howSure(x, hand) {
  const said = exactness(x);
  if (!x.rough || x.state !== "done") return said;
  const began = hand ? `The charts do not cover how this hand began: they know tables of up to ${CHART}, and at this table of ${hand.n} one of the first ${hand.n - CHART} seats played. So the ranges come` : "The charts do not cover how this hand began, so the ranges come";
  const table = `${began} from a general rule`;
  return x.from === "sampled" ? `${said} ${table}. This is not graded.` : `An estimate. ${table}. This is not graded.`;
}
/** How far an answer behind a flop solved on this device can be trusted. The solver's own distance is never told there: for such a flop it is an estimate that was far off before, and a turn or
 * river behind it is exact only for the ranges that flop left. A decision with `behind` says so to the tutor's pages (tutor-facts.js, tutor-spotcard.js). */
export const OWN_SAY = "From the flop this device solved for your hand. It is rougher than a stored flop, so only clear answers are graded.";
function exactness(x) {
  if (x.state === "wait") return "Not solved yet.";
  if (x.state === "none") return x.why;
  if (x.from === "chart") return tsolverPre() ? "From the preflop charts. Read 60% as mostly." : "From the preflop charts. They come from self-play, so read 60% as mostly.";
  if (x.from === "own") return `${OWN_SAY}${x.hint ? " This decision has no grade." : ""}`;
  if (x.hint) return HINT_SAY;
  if (x.from === "library") return `From a stored flop, ${within(x.exploit)} for its bet sizes.`;
  if (x.bare && x.from !== "sampled") return "An estimate: the charts have no good answer for how the betting went before the flop, so the ranges are a guess. This is not graded.";
  if (x.from === "solver") return `Solved for two players, ${within(x.exploit ?? 0)} for its bet sizes. Both ranges are worked out from the earlier betting, so they are estimates.`;
  const why = x.players > 2 ? `An estimate: no exact solution exists with ${x.players} players.` : "An estimate: this flop cannot be solved exactly here yet.";
  if (x.doubt) return `${why} It leans to folding, although your ${pct(x.equity)} equity is more than the ${pct(x.need)} the price needs. ${x.street < 3 ? "Equity is not all won while more bets can follow, so that can be right, but it can also be an error of the estimate" : "That can be an error of the estimate"}. Treat the spot as close.`;
  return `${why} ${x.spread > 0.25 ? "Two runs disagreed, so treat the spot as open." : x.spread > 0.1 ? "Two runs roughly agreed." : "Two runs agreed."} Bet sizes are the least certain part.`;
}
/** How far a solution is from perfect play. What rounds to nothing is still not nothing. */
const within = (x) => (x < 0.0005 ? "less than 0.1% of the pot away from perfect play" : `within ${pct(x, 1)} of the pot of perfect play`);
/** howSure() for all decisions of a hand after the flop at once: a sentence or a few, each said one time. What only one of them needs is doubtSay(). */
export function howSureAll(spots, hand) {
  const here = spots.some((x) => x.street && x.state === "done" && x.from === "own");
  const done = spots.filter((x) => x.street && x.state === "done" && x.from !== "own");
  const [exact, est] = [done.filter((x) => !unsure(x)), done.filter(unsure)];
  const out = here ? [OWN_SAY] : [];
  const names = (l) => ((s) => (s.length > 1 ? `${s.slice(0, -1).join(", ")} and ${s.at(-1)}` : s[0]))([...new Set(l.map((x) => STREETS[x.street].toLowerCase()))]);
  if (exact.length) {
    const from = [...new Set(exact.map((x) => x.from))];
    const start = from.length > 1 ? "Partly from a stored flop and partly solved for two players" : from[0] === "library" ? "From a stored flop" : "Solved for two players";
    out.push(`${est.length ? `The ${names(exact)}: ${start[0].toLowerCase()}${start.slice(1)}` : start}, ${within(Math.max(...exact.map((x) => x.exploit ?? 0)))} for its bet sizes.${from.includes("solver") ? " Both ranges are worked out from the earlier betting, so they are estimates." : ""}`);
  }
  if (est.length) {
    const many = Math.max(...est.map((x) => x.players || 2));
    const rough = est.find((x) => x.rough);
    out.push(rough ? howSure(rough, hand) : est.some((x) => x.from !== "sampled") ? howSure(est.find((x) => x.from !== "sampled"), hand)
      : `The ${names(est)}: an estimate, because ${many > 2 ? `no exact solution exists with ${many} players` : "this cannot be solved exactly here yet"}. Bet sizes are the least certain part.`);
  }
  return out.join(" ");
}
/** What makes the estimate of one decision weaker than the others, or "". */
export function doubtSay(x) {
  if (x.state !== "done" || x.from !== "sampled") return "";
  if (x.doubt) return `The estimate leans to folding, although your hand wins often enough for the price.${x.street < 3 ? " That can be right, because more bets can follow." : ""} Treat the spot as close.`;
  return x.spread > 0.25 ? "Two estimates disagreed, so treat the spot as open." : "";
}
export const unsure = (x) => x.from === "sampled" || !!x.bare || !!x.hint;
/** A grade in words. Estimates are never called mistakes. */
export function verdict(x) {
  if (x.state !== "done" || !x.g) return null;
  if (!unsure(x)) return { text: labelOf(x.g), tone: counts(x.g) ? toneOf(x.g) : "" };
  if (x.hint) return { text: x.from === "own" ? "No verdict" : "Estimate", tone: "" };
  const f = isAggro(x.d.acts[x.chosen]) ? sum(x.d.freq.filter((_, i) => isAggro(x.d.acts[i]))) : x.d.freq[x.chosen];
  if (x.spread > 0.25 || x.doubt) return { text: "No clear answer", tone: "" };
  return f >= 0.3 ? { text: "Fits the estimate", tone: "ok" } : f < 0.1 ? { text: "The estimate plays it differently", tone: "warn" } : { text: "Close in the estimate", tone: "" };
}
/** "call 78%, raise to $24 22%" */
export const mixWords = (hand, x) => (x.d.freq.words ? mixSaid(x.d.acts.map((a) => optionWord(hand, a)), x.d.freq) : x.d.acts.map((a, i) => [a, x.d.freq[i]]).filter((q) => q[1] >= 0.02).sort((a, b) => b[1] - a[1]).map(([a, f]) => `${optionWord(hand, a)} ${pct(f)}`).join(", "));
/** One of the solver's options; `write` is money() for an amount the player told. */
export const optionWord = (hand, a, write = inChipsOf) => ({ f: "fold", x: "check", c: "call", b: `bet ${write(hand, a.to || 0)}`, r: `raise to ${write(hand, a.to || 0)}` })[a.t].replace(/^(bet|raise to).*/, (t) => (a.allin ? "all-in" : t));

/** What a stored chat keeps of an answer, small enough to sync. */
export const brief = (x) => ({ at: x.at, street: x.street, state: x.state, from: x.from, why: x.why || "", ...(x.state === "done" && { acts: x.d.acts, f: x.d.freq.map((q) => Math.round(q * 1000) / 1000), e: x.d.ev && x.d.ev.map((q) => Math.round(q * 100) / 100), pot: x.d.pot, i: x.chosen, exploit: x.exploit ?? null, spread: x.spread ?? null, players: x.players ?? null }) });

const graded = (x) => {
  if (x.g.under) return ` A ${x.g.under} is right here, but this size earns less than ${x.g.under === "bet" ? "a check" : "not raising"}, and which size is right cannot be told well enough. So it gets no grade.`;
  if (x.g.anySize) return ` ${x.d.acts[x.chosen].t === "b" ? "Betting" : "Raising"} is right. The size is not judged, because which one is best cannot be told.`;
  const near = nearly(x.g, x.d, x.chosen);
  return x.g.tied ? ` The app shows "${labelOf(x.g)}" and gives no grade. ${near.say}` : near ? ` ${near.say} The label ${GRADES[x.g.grade].label} is from before that was known.` : `${x.g.wrongSize ? " Betting is right, only this size is wrong." : ""} Grade: ${GRADES[x.g.grade].label}${x.g.loss ? `, ${x.g.loss.toFixed(2)} bb lost` : ""}.`;
};
/** Lines for Claude about one version of a hand: exactly what is known, and how well. */
export function handFacts(hand, solve, { focus = null, short = false } = {}) {
  const nm = SEATS[hand.n];
  const steps = solve.steps;
  const both = (x) => (hand.cur ? `${money(hand, x)} (${bb(x)} bb)` : `${bb(x)} bb`);
  const out = [];
  if (!short) {
    out.push(`A hand the player brought from a real game: no-limit hold'em, ${hand.n} players${hand.cur ? `, blinds ${stakesOf(hand)}, so 1 bb is ${money(hand, 1)}. Talk about bets in money, as the player does` : ""}. The player sat in ${nm[hand.hero]} with ${prettyAll(hand.cards)} (${className(classOf(...hand.cards))}).`);
    out.push(`Stacks at the start: ${new Set(hand.stacks).size === 1 ? `${both(hand.stacks[0])} each` : hand.stacks.map((x, i) => `${nm[i]} ${both(x)}`).join(", ")}.`);
    if (hand.notes?.length) out.push(`Not said by the player and assumed: ${hand.notes.join("; ")}.`);
    if (hand.cur && Math.abs(hand.sb / hand.bb - 0.5) > 0.03) out.push(`The solver counts the small blind as half a big blind; here it is ${pct(hand.sb / hand.bb)} of one, a small difference.`);
    if (hand.live) out.push(`${rakeWords(hand.cur ? hand.bb : 0)} Rake cannot be set for this. Where the room takes more, marginal calls are worth a little less than the solver says; where it takes less, a little more.`);
  }
  const list = steps.filter((s) => s.act);
  const words = [];
  let street = 0;
  list.forEach((s) => {
    if (s.street > street) words.push(`${STREETS[(street = s.street)]} ${prettyAll(s.board)} (pot ${both(s.pot)})`);
    words.push(`${s.at + 1}. ${s.seats[s.act.p].name}${s.act.p === hand.hero ? " (the player)" : ""} ${says(hand, s.act)}`);
  });
  out.push(`The action, numbered: ${words.join("; ")}.`);
  const shown = Object.entries(hand.shown || {}).map(([p, c]) => `${nm[p]} showed ${prettyAll(c)}`);
  if (shown.length) out.push(`At the end ${shown.join(", ")}.`);
  if (solve.note) out.push(`${solve.note}.`);
  solve.spots.forEach((x) => {
    const s = x.step;
    const r = s.board.length ? `, holding ${read(hand.cards, s.board).label} on ${prettyAll(s.board)} (${texture(s.board).join(", ")})` : "";
    const cost = s.toCall > 0 ? ` ${both(s.toCall)} to call, which needs ${pct(price(s).need)} equity on its own.` : "";
    let line = `Decision at action ${x.at + 1}, ${STREETS[x.street].toLowerCase()}${r}: pot ${both(s.pot)}.${cost} The player ${says(hand, s.act)}.`;
    if (x.state === "done") {
      line += ` ${unsure(x) ? "Estimated" : "Solver"} play for this exact hand: ${x.d.freq.words ? `${mixSaid(x.d.acts.map((a) => optionWord(hand, a)), x.d.freq)}. ${turnedSay(openOf(x.d))} There is no share for it, so give none` : x.d.acts.map((a, i) => `${optionWord(hand, a)} ${pct(x.d.freq[i])}${x.d.ev ? ` (EV ${x.d.ev[i].toFixed(2)} bb)` : ""}`).join(", ")}.`;
      if (x.g && !unsure(x)) line += graded(x);
      // Shares and values of one solution must agree; where they do not, neither is fit to be quoted closely.
      if (x.d.ev && x.d.freq.some((f, i) => f >= 0.15 && Math.max(...x.d.ev) - x.d.ev[i] > Math.max(3 * (x.exploit || 0), 0.03) * x.d.pot)) line += " The shares and the EVs do not fit together here, so this decision is not settled: say which way it leans, by the EVs, and give no shares.";
      if (x.hint) line += " This is not graded. Do not call the player's choice right or wrong and do not say what it costs.";
      if (x.why) line += ` ${x.why}`;
      if (kindOff(x.d) && !x.hint) line += ` ${OFF_RULE}`;
      line += ` How exact: ${howSure(x, hand)}`;
      if (x.equity !== undefined && x.equity !== null) line += ` Against everyone still in at once the hand has about ${pct(x.equity)} equity; an equal share would be ${pct(1 / x.players)}. Ranges estimated from the betting: ${x.holds.join("; ")}.`;
      if (x.forced) line += " The solver would rarely hold this hand here, so it was added to the range.";
    } else line += ` ${x.state === "wait" ? "Not solved yet" : "NOT SOLVED"}: ${x.state === "wait" ? "still being worked on." : x.why} Give no frequencies or EV for it, and call any advice a judgement.`;
    if (focus === x.at) line += " This is the decision on the player's screen.";
    out.push(line);
  });
  if (!solve.spots.length) out.push("The player had no decision in this hand yet.");
  const end = steps.at(-1);
  if (!follow(hand).over) out.push(`The story stops here, with ${both(end.pot)} in the pot${end.actor >= 0 ? ` and ${nm[end.actor]} to act` : ""}.`);
  return out;
}
