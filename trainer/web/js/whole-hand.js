// "Play the hand out": one hand from the first decision before the flop to its end, every decision the player's own. No page.
//
//   dealWhole({n, flops, avoid, hard})  -> a hand: {state, entry, act(i, onProgress), think(), hurry(), stop()}, used like the hands of fullHand() in drills.js
//     state   {decision}, or how it ended: {over: "fold" | "showdown", ...} as there; {over: "pre", won, net, say}: it ended before the flop;
//             {over: "off", why, say}: nobody can say how to play on. No result is given then.
//   wholeFrom(d, {flops, hard, turned}) the same, from a decision that was open when the page was left
//   OFF                                 why a hand stops, in words
//
// Which hands come: the table is played by the charts. The seat is drawn, everybody before the player acts as the charts do on average, and so does everybody after them, so
// pots come as often as at a table, with these exceptions:
//   * only decisions trust.js is sure of are dealt: first in before the small blind, and the big blind against one raise, both with the usual 2.5 bb; the pots after them have stored flops
//   * plain folds are thinned until FOLDS of the hands are ones to fold. Some have to stay: with none, whoever plays everything would be right before the flop
//   * of the raises that everybody folds to only WALKS are shown
//   * the button faces a 3-bet more often than at a table when it holds a hand whose answer was measured (THREES)
//   * the flop is often one where the raiser has something to decide (TELLS). The turn and the river come as they fall
//   * on Hard most hands are chosen from their flop backwards (PLAN), and the big blind is not asked to check where the solver checks with everything
// A hand that got here by a mistake is played on as long as the solver has it in its range on that flop. After a play the solver hardly makes it goes on with one that the solver does make
// (goesOn in hand-line.js): `state.went` = {d, i, on} says which, and `state.turned` that the result is not the player's own any more.
import { bookOfPre, flopAsks, flops, fullHand, playOn, preflopSpot, sureEntry, withLook } from "./drills.js";
import { byShare, canon, depthOf, recolour, tellAt } from "./flop-pool.js";
import { COMBOS, className, classCombos, classOf, classSize, parse } from "./cards.js";
import { openingChart, preKey, preOpt, readPreKey } from "./seats.js";
import { goesOn } from "./hand-line.js";
import { sharpBets } from "./hands.js";
import { mayDeal } from "./bb-exact.js";
import { checkedThree, onlySure } from "./trust.js";
import { SEATS, counts, grade, isAggro } from "./model.js";
import { draw, pick, sum } from "./util.js";

export const FOLDS = 0.2;
export const WALKS = 0.05;
/**
 * Pots with a 3-bet stop before their flop: none of them passed the test of bot/eval/pot-trust.md. The button's answer to the 3-bet itself was measured, for some hands
 * (mayDeal). When it holds one of those, so often a blind 3-bets: more often than at a table, for these are the big pots there is a sure answer for.
 */
export const THREES = 0.4;
const SIZE = 2.5;
const NAME = "full-hand";
/** On Hard: how many flops are looked at for a first decision that most simple rules get wrong. */
const LOOK = 6;
/**
 * With most single hands the raiser may bet or check the flop, both are fine: whoever always does the one would be told "Best" nearly every time. So for this share of
 * the hands up to LOOK flops are looked at for one where the check is wrong, or as often one where the bet is.
 */
export const TELLS = 0.7;

/**
 * On Hard this share of the hands is chosen backwards: first a stored flop and a hand for it where the solver is sure and the usual habits go wrong (always bet, always call, never put money in),
 * then the way there. The rest comes as ever, with enough folds that about one hand in seven is still one to fold.
 */
export const PLAN = 0.7;
/** The solver checks this often with all its hands and with this one: on Hard that is no question, and it is not asked. */
const NOTHING = 0.9;

export const OFF = {
  rare: "The solver almost never plays this way here, so there is no reliable answer for what comes next.",
  range: "The solver never brings this hand to this flop, so it has no answer for it from here.",
  gap: "Your play was right, but our solved flops were made without this hand, so there is no reliable answer from here.",
  // bot/eval/pot-trust.md: 4.65% of the grades turn around in such pots, 1.5% is the most we allow.
  three: "This pot was raised twice before the flop, and our answers after such a flop failed our own test: about one grade in twenty would be wrong.",
  odd: "There is no reliable solution for what follows this play before the flop.",
  lost: "The solver could not follow this line any further.",
};
const off = (why) => ({ over: "off", why, say: OFF[why] });

const charts = new Map();
/** The chart for a line, and how often each play is made there by everybody who gets that far. */
async function at(line, n) {
  const id = `${n}|${line.join(" ")}`;
  if (!charts.has(id)) charts.set(id, openingChart(line, preOpt(100, n), line.every((t) => t === "f") ? SIZE : 0).then((pf) => {
    if (!pf.grid) return { pf, mix: null };
    const reach = pf.seats[pf.seat].reach;
    const mix = pf.acts.map((_, i) => sum(pf.grid.map((q, k) => (q ? (q[i] || 0) * classSize(k) * (reach?.[k] ?? 1) : 0))));
    return { pf, mix };
  }).catch((e) => (charts.delete(id), Promise.reject(e))));
  return charts.get(id);
}
const token = (a) => (a.t === "r" ? (a.allin ? "a" : `r${a.to}`) : a.t);
const isOpen = (t) => t[0] === "r" && Math.abs(+t.slice(1) - SIZE) < 0.05;

/** Is this play clearly wrong here? `bet`: the usual bets, all of them; else the check. */
function wrong(d, bet) {
  if (!d || d.rough || d.proxy || d.toCall > 0) return false;
  const l = d.acts.map((a, i) => ({ a, i })).filter(({ a }) => (bet ? isAggro(a) && !a.allin : a.t === "x"));
  return l.length > 0 && l.every(({ i }) => ((g) => counts(g) && g.score < 100)(grade(d, i)));
}
/** How the hand comes to the player: one of the sheet's pages, by the charts. */
async function comeTo(pages, n) {
  for (let go = 0; go < 400; go++) {
    const hero = Math.floor(Math.random() * n); // in the order they act
    const line = [];
    while (line.length < hero) {
      const { mix, pf } = await at(line, n);
      line.push(token(pf.acts[draw(mix)]));
      if (line.at(-1) !== "f" && !isOpen(line.at(-1))) break;
    }
    const page = line.length === hero && pages.find((s) => s.line.join(" ") === line.join(" "));
    if (page) return page;
  }
  return pick(pages);
}

/** Which hand: as cards fall, but plain folds thinned out. `avoid`: signatures of late hands. */
function handFor(page, avoid, hard, rate = FOLDS) {
  const looks = page.hands;
  const w = looks.map((l, k) => (l ? classSize(k) * (avoid?.has(`${page.key}:${className(k)}`) ? 0.2 : 1) : 0));
  if (hard) {
    // To fold or not is settled first, then mostly one that simple charts by look get wrong, where there is any.
    const fold = Math.random() < rate;
    const fits = (l) => !!l && (l.best === "fold") === fold;
    const some = (f) => looks.map((l, k) => (f(l) ? w[k] : 0));
    const [tricky, all] = [some((l) => fits(l) && l.hard), some((l) => fits(l) && !(fold && l.trivial))];
    const from = sum(tricky) && Math.random() < 0.8 ? tricky : all;
    if (sum(from)) return draw(from);
  }
  const folds = looks.map((l) => l?.best === "fold");
  // The folds that come are mostly ones somebody would think about.
  folds.forEach((f, k) => f && looks[k].trivial && (w[k] *= 0.15));
  const [f, p] = [sum(w.filter((_, k) => folds[k])), sum(w.filter((_, k) => !folds[k]))];
  if (f && p) folds.forEach((x, k) => x && (w[k] *= (rate / (1 - rate)) * (p / f)));
  return draw(w);
}

/** How often everybody folds to this raise, of the times when they do or only the big blind calls. */
async function walks(line, n) {
  let p = 1;
  const l = [...line];
  for (;;) {
    const { pf, mix } = await at(l, n);
    const share = (t) => sum(mix.filter((_, i) => pf.acts[i].t === t)) / sum(mix);
    if (l.length === n - 1) return share("f") / (share("f") + share("c") || 1);
    p *= share("f");
    if (!(p > 0)) return 0;
    l.push("f");
  }
}
/** The 3-bets to this raise whose answer was measured for these cards, with how often the blind makes them. */
async function threesTo(line, n, cards) {
  const out = [];
  for (const who of [n - 2, n - 1]) { // the small blind, the big blind
    const l = [...line, ...Array(Math.max(0, who - line.length)).fill("f")];
    if (line.length > who) continue;
    const { pf, mix } = await at(l, n);
    for (const [i, a] of pf.acts.entries()) {
      const all = token(a)[0] === "r" && checkedThree([...l, token(a), ...Array(n - 1 - who).fill("f")], n);
      const next = all && (await at(all, n)).pf;
      if (next?.grid && mayDeal({ key: preKey(all, 100, n), line: all, acts: next.acts, c: cards })) out.push({ line: all, w: mix[i] / sum(mix) });
    }
  }
  return out;
}
/** What everybody else does after the player's raise: {line, end: "walk" | "flop" | "three"}. */
async function answers(line, n, cards) {
  const threes = await threesTo(line, n, cards);
  if (threes.length && Math.random() < THREES) return { line: (threes[draw(threes.map((x) => x.w))] || threes[0]).line, end: "three" };
  for (let go = 0; go < 200; go++) {
    const l = [...line];
    while (l.length < n) {
      const { pf, mix } = await at(l, n);
      const t = token(pf.acts[draw(mix)]);
      l.push(t);
      if (t !== "f") break;
    }
    if (l.every((t, i) => i < line.length || t === "f")) {
      if (Math.random() < WALKS) return { line: l, end: "walk" };
      continue;
    }
    if (l.length === n && l.at(-1) === "c") return { line: l, end: "flop" };
  }
  return { line: [...line, ...Array(n - line.length).fill("f")], end: "walk" };
}

/** Kinds of hand (hands.js) that everybody bets. */
const PLAIN = new Set(["set", "straight", "two"]);
let sharp = null; // {id, cells}: the flops where the raiser's bet or check is graded wrong at all
const potsOf = (n) => flops().map((e) => tellAt(e, n)).filter((e) => e && depthOf(e) === 100 && sureEntry(e));
/** A hand for Hard, from its flop backwards: {page, cards, plan: {line, entry, via}}, or null when none is found in a few looks. */
async function backwards(pages, n, had, avoid) {
  const all = potsOf(n);
  const late = new Set(had.slice(-12).map((b) => canon(b.slice(-6))));
  const fresh = (e) => !late.has(canon(e.board));
  const id = `${n}|${all.length}`;
  if (sharp?.id !== id) sharp = { id, cells: await sharpBets(all).catch(() => ({ on: [], off: [] })) };
  const opener = (e) => pages.find((s) => s.line.join(" ") === e.line.slice(0, e.line.findIndex((t) => t !== "f")).join(" "));
  const defends = pages.filter((s) => s.line.length === n - 1);
  // Every right answer about as often as the others: who always gives the same one is wrong at least half the time. What is looked for is settled first, or the rare ones would lose out.
  let raiser = Math.random() < 0.5;
  let right = raiser ? pick(["bet", "check"]) : pick(["fold", "call", "raise"]);
  for (let go = 0; go < 16; go++) {
    if (go === 10) [raiser, right] = [!raiser, raiser ? "call" : pick(["bet", "check"])];
    let entry;
    let page;
    if (raiser) {
      const cells = sharp.cells[right === "bet" ? "on" : "off"].filter((c) => fresh(c.x) && opener(c.x) && !PLAIN.has(c.kind));
      if (!cells.length) continue;
      entry = cells[draw(cells.map((c) => c.w * c.o.w * (right === "bet" ? c.o.pw : c.o.aw)))]?.x;
      page = entry && opener(entry);
    } else {
      page = defends.length ? await comeTo(defends, n) : null;
      const line = page && [...page.line, "c"].join(" ");
      const own = all.filter((e) => e.line.join(" ") === line && fresh(e));
      entry = own.length ? byShare(own) : null;
    }
    if (!entry) continue;
    const seat = raiser ? entry.seats.find((s) => s !== 1) : 1;
    const asks = await flopAsks(entry, entry.seats.indexOf(seat)).catch(() => []);
    // A bet that the solver is sure of is nearly always one with a hand every simple player bets: only who checks too much goes wrong there. Without such hands "check" would always be right.
    const w = asks.map((x) => {
      const k = classOf(...COMBOS[x.c]);
      const pre = page.hands[k];
      if (x.check < NOTHING || (x.trivial && right !== "bet") || x.best !== right || x.bad[right] !== 0 || !pre || pre.best !== (raiser ? "raise" : "call")) return 0;
      const wrongs = Object.values(x.bad).filter((b) => b > 0).length;
      if (wrongs < (raiser || right === "raise" ? 1 : 2)) return 0; // two wrong ones beside a raise are hardly ever found
      return x.w * (!raiser && wrongs > 1 ? 4 : 1) * (x.hard ? 12 : 1) * (pre.hard ? 15 : 1) * (avoid?.has(`${page.key}:${className(k)}`) ? 0.2 : 1);
    });
    if (!sum(w)) continue;
    const x = asks[draw(w)];
    // One change of suits for the flop and the hand together. Where two of them give the same flop, either will do.
    const turns = [];
    const made = recolour(entry, Math.random, (f) => turns.push(f));
    const turn = turns.find((f) => same(parse(entry.board).map(f)) === same(parse(made.board)));
    const via = x.steps.length > 1 ? { steps: x.steps.slice(0, 1), i: x.steps[1] } : { steps: [], i: x.steps[0] };
    return { page, cards: [...COMBOS[x.c]].reverse().map(turn), plan: { line: entry.line.map(String), entry: made, via } };
  }
  return null;
}
const same = (cs) => [...cs].sort((a, b) => a - b).join();

export async function dealWhole({ n = 6, flops: had = [], avoid, hard = false } = {}) {
  const pages = (await bookOfPre(n)).filter((s) => !s.three && s.hands.some(Boolean) && (!s.to || s.to === SIZE));
  let d = null;
  let page;
  let plan = null;
  const planned = hard && Math.random() < PLAN ? await backwards(pages, n, had, avoid) : null;
  if (planned) {
    ({ page, plan } = planned);
    d = await preflopSpot((await at(page.line, n)).pf, page.line, 100, planned.cards, NAME);
    if (!d) plan = null;
  }
  for (let go = 0; go < 20 && !d; go++) {
    page = await comeTo(pages, n);
    const k = handFor(page, avoid, hard, hard ? 0.45 : FOLDS);
    const { pf } = await at(page.line, n);
    d = await preflopSpot(pf, page.line, 100, [...COMBOS[pick(classCombos(k))]].reverse(), NAME);
  }
  if (!d) throw new Error("No hand could be dealt. Try again.");
  withLook(d);
  if (hard && d.look?.hard) d.picked = true;
  return hand(d, page.line, { n, had, hard, plan });
}
/** The hand a decision belongs to, to go on with: after the page was left and opened again. */
export function wholeFrom(d, { flops: had = [], hard = false, turned = false } = {}) {
  const x = d.street ? null : readPreKey(d.key);
  const inner = d.street ? playOn(d, !hard, hard) : null;
  if (d.street && !inner) return null;
  return hand(d, x?.line || [], { n: x?.players || d.seats.length, had, hard, inner, turned });
}

function hand(d, line0, { n, had, hard, plan = null, inner = null, turned = false }) {
  const { seat, cards } = d.hero;
  let stage = { d, line: line0 }; // before the flop: the decision the player is at
  // `inner`: the hand after the flop. `turned`: it went on with another play than the player's own
  let gone = false;
  let ahead = null;

  /** The flop of a pot, with the player's own cards: {inner} or {over}. */
  async function flop(line, right = false) {
    const key = line.join(" ");
    if (plan && key === plan.line.join(" ")) {
      const x = await fullHand({ entry: plan.entry, hero: plan.entry.seats.indexOf(seat), cards, via: plan.via, late: true }).catch(() => null);
      if (gone) throw (x?.stop(), new Error("cancelled"));
      if (x?.state.decision) return (x.state.decision.picked = true), { inner: x };
    }
    const all = flops().map((e) => tellAt(e, n)).filter((e) => e && depthOf(e) === 100 && e.line.join(" ") === key);
    if (!all.length) return { over: off("odd") };
    const late = new Set(had.slice(-12).map((b) => canon(b.slice(-6))));
    let left = all.filter((e) => !late.has(canon(e.board)));
    if (!left.length) left = all;
    let spare = null;
    const seek = hard ? (x) => x?.look?.hard && !x.rough && !x.proxy : seat !== 1 && Math.random() < TELLS ? ((bet) => (x) => wrong(x, bet))(Math.random() < 0.5) : null;
    let failed = 0;
    for (let go = 0; go < (seek ? LOOK : 1) + failed && left.length; go++) {
      const base = byShare(left);
      left = left.filter((e) => e !== base);
      const free = (swapped) => !parse(base.board).some((c) => cards.includes(swapped(c)));
      let x;
      try {
        x = await fullHand({ entry: recolour(base, Math.random, free), hero: base.seats.indexOf(seat), cards, fair: !hard, late: hard });
      } catch (e) {
        if (e.out) return { over: off(right ? "gap" : "range") };
        if (gone || ++failed > 3) throw e; // its file cannot be had: another flop
        continue;
      }
      if (gone) throw (x.stop(), new Error("cancelled"));
      const first = x.state.decision;
      if (!seek) return { inner: x };
      if (seek(first)) return hard && (first.picked = true), spare?.stop(), { inner: x };
      spare ? x.stop() : (spare = x);
    }
    return spare ? { inner: spare } : { over: off("lost") };
  }
  /** What follows the player's play `i` before the flop: {inner}, {stage} or {over}. Changes nothing by itself: it is also asked ahead of time. */
  const before = async (from, i) => {
    const got = await played(from, i);
    const first = hard && got.inner?.state.decision;
    if (!first || seat !== 1 || first.toCall > 0) return got;
    const x = first.acts.findIndex((a) => a.t === "x");
    if (!(first.view.mix[x] >= NOTHING && first.freq[x] >= NOTHING)) return got;
    const next = await got.inner.act(x);
    if (gone) throw (got.inner.stop(), new Error("cancelled"));
    if (next.decision) next.decision.checked = true;
    if (plan && next.decision) next.decision.picked = true;
    return got;
  };
  async function played({ d: now, line }, i) {
    const t = token(now.acts[i]);
    const right = ((g) => counts(g) && g.score === 100)(grade(now, i));
    const done = (won, net, say) => ({ over: { over: "pre", won, net, say } });
    if (checkedThree(line, n)) {
      if (t === "f") return done(0, -SIZE, "You fold to the second raise.");
      return t === "c" && !onlySure() ? flop([...line, "c"]) : { over: off(t === "c" ? "three" : "odd") };
    }
    if (t === "f") return done(0, seat === 1 ? -1 : 0, "You fold before the flop.");
    if (seat === 1) {
      if (t === "c") return flop([...line, "c"], right);
      const { mix, pf } = await at([...line, t], n).catch(() => ({}));
      const r = mix && sum(mix) > 0 ? pf.acts[draw(mix)].t : "";
      return r === "f" ? done(1, SIZE + 0.5, `${SEATS[n][pf.seat]} folds to your raise. The pot is yours.`) : { over: off(r === "c" ? "three" : "odd") };
    }
    if (!isOpen(t)) return { over: off("odd") };
    const x = plan && plan.line.slice(0, line.length + 1).join(" ") === [...line, t].join(" ") ? { line: plan.line, end: "flop" } : await answers([...line, t], n, cards);
    const walk = () => done(1, 1.5, "Everybody folds. The blinds are yours.");
    if (x.end === "walk") return walk();
    if (x.end === "flop") {
      const got = await flop(x.line, right);
      // A right raise with a hand our flops do not hold (K5s from the first seat, A5o from the second): nobody is told that it always wins the blinds. It does as often as it would.
      return got.over?.why === "gap" && Math.random() < (await walks([...line, t], n)) ? walk() : got;
    }
    const next = await preflopSpot((await at(x.line, n)).pf, x.line, 100, cards, NAME);
    return next ? { stage: { d: withLook(next), line: x.line } } : { over: off("odd") };
  }

  const it = {
    state: { decision: d, ...(turned && { turned }) },
    get entry() { return inner?.entry || null; },
    /** Works out what follows the solver's own play while the player thinks. */
    think() {
      if (inner) return void inner.think();
      if (ahead || !it.state.decision) return;
      const { freq } = stage.d;
      const i = freq.indexOf(Math.max(...freq));
      ahead = { i, job: before(stage, i) };
      ahead.job.catch(() => {});
    },
    hurry: () => inner?.hurry(),
    async act(i, onProgress, how) {
      if (inner) {
        const way = goesOn(it.state.decision, i);
        if (!way && it.state.decision.view.next(i) !== "fold") return inner.stop(), (it.state = off("rare"));
        // Nothing reliable follows a play the solver hardly makes. The answer keeps its grade, and the hand goes on with one it does make: `went` says so, and there is no result of the player's own any more.
        const went = way?.instead ? { d: it.state.decision, i, on: way.i } : null;
        if (went) turned = true;
        const next = await inner.act(way ? way.i : i, onProgress, how).catch((e) => { if (gone) throw e; return off("lost"); });
        return (it.state = { ...next, ...(went && { went }), ...(turned && { turned }) });
      }
      const was = ahead;
      ahead = null;
      if (was && was.i !== i) was.job.then((x) => x.inner?.stop(), () => {}); // worked out for another play
      const got = (was?.i === i && (await was.job.catch(() => null))) || (await before(stage, i));
      if (gone) throw (got.inner?.stop(), new Error("cancelled"));
      if (got.inner) inner = got.inner;
      if (got.stage) stage = got.stage;
      it.state = got.over || inner?.state || { decision: stage.d };
      if (got.stage) it.think();
      return it.state;
    },
    stop() {
      gone = true;
      inner?.stop();
      ahead?.job.then((x) => x.inner?.stop(), () => {});
    },
  };
  return it;
}
