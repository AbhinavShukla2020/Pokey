// A hand after the flop: walks a solved flop from the library and, past what is stored, solves the
// turn and river live. Steps are action indices and card names: [0, 2, 1, "Th", 0].
import { json } from "./files.js";
import { sum } from "./util.js";
import { CLASS, COMBOS, name, parse } from "./cards.js";
import { leanAgainst, live, solveSpot, solvedNode } from "./engine.js";
import { entries, listOf, stored } from "./stored.js";
import { agreeIn, votesOf, withAgreed } from "./agree.js";
import { RARE, isAggro } from "./model.js";
import { closeUnder, MENU, NOT_STORED, OLD_FLOP, deviceFlops, noFlop, openerOf, recorded, simplified, shutPot, ungraded, leadFrom, wrongFrom } from "./menu.js";

const NC = 1326;
/** Bet sizes for a turn, unless a tree brings its own: small, big and an overbet. `turn_sizes` in the engine has the same turn bets for stored turns, but still one river bet behind them. */
// The river bets are only for the solver to look ahead: a river that is reached is solved again with its own. With one of 75% there, as until the end of
// December 2026, big turn bets look too good and small ones too bad: two are worth 0.40% of the pot (+-0.04, 66 turns dealt anew; bot/eval/auto-sizes.md).
export const TURN = { turnBet: [0.5, 1, 1.5], riverBet: [0.5, 1.3] };
/**
 * How near to its end a turn or river is solved here, as a share of the pot, and the longest it may take. With 1.2% and 0.4%, as it was
 * until December 2026, 3 to 11% of the "mistakes" on a turn and 1 to 8% on a river cost less than 1% of the pot by a solve ten times finer; now it is
 * less than half of that. These limits take about half as much time again on a turn, and a river stays under a third of a second.
 * Rivers went from 0.15% to 0.05% after that: of all marks on 12 rivers 1.2% were wrong before and 0.3% are now, for half as much time
 * again (0.04 s in the middle, 0.21 s at most on one thread).
 * And from 0.05% to 0.01%: of all marks on the 80 rivers of a sample that Practice dealt (test/practice/served.mjs, seed 2612) 2.4% cost
 * less than a quarter of a percent of the pot by a solve to 0.001%, now 0.7% do. It takes 0.03 s in the middle and 0.26 s at most, against
 * 0.01 and 0.05 s. What was off are plays the solver almost never makes, which it learns last.
 * On a river all-in is always among the choices (`allinSpr`: with up to so many pots behind), as a bet and as a raise. Until the end of December 2026 it was only
 * with up to two and a half pots behind. On 42 rivers dealt anew the player who may do it alone gains 0.21% of the pot on average (+-0.07); most gain nothing and
 * a few one to five percent. A river takes twice as long for it, 0.04 s on average (bot/eval/auto-sizes.md).
 * Turns went from 0.5% to 0.2% together with values that count good play after the action (`node` in the engine's lib.rs): of all
 * answers on 32 flops 24% had another mark by a far finer solve before; now 6% have, and 9% are called uncertain, for 1.7 times the work (1.5 s in the middle, 5 s at most on one busy
 * core of a laptop, 39 turns). What an answer must cost to be called wrong follows from how far the solve came: margin() in model.js.
 */
export const LATE = { turn: { target: 0.002, maxMs: 15000 }, river: { target: 0.0001, maxMs: 4000, allinSpr: 1000 } };

/** The same for a flop, where the device may solve one, and how near it has to come before anything of it is shown. */
export const FLOP = { target: 0.003, maxMs: 180000, maxMb: 300, allinSpr: undefined }; // all-in at any depth is for rivers: it makes a flop many times larger
export const ENOUGH = 0.005;
const RIVERS = 24;

let index;
/**
 * [{id, match, who, pot_type, seats, line, board, pot, stack, exploit, root, reply, ev, w, note}], small enough to load at once.
 * betting: the sizes it was solved with. Flops with the simplified tree are left out (menu.js), so nobody deals, shows or grades them.
 * w: how much this flop counts in an average that should stand for every flop; the flops of one line add up to 1.
 */
export const libraryIndex = () => (index ??= json(listOf("flops"), "The list of solved flops").catch((e) => Promise.reject(e.status ? new Error("The solved flops could not be loaded.") : e)).then(entries).then((l) => l.filter((x) => !simplified(recorded(x.betting)))).catch((e) => ((index = undefined), Promise.reject(e))));

const books = new Map();
export function openFlop(id) {
  if (!books.has(id)) {
    const p = stored("flops", id, libraryIndex).then(async (b) => {
      const tree = new Tree(b);
      if (tree.simple) throw noFlop(OLD_FLOP); // the file itself has the last word
      if (/[34]-\w+$/.test(id)) await agreeIn(); // only 3-bet and 4-bet pots can have such verdicts
      return withAgreed(tree, id);
    });
    books.set(id, p);
    p.catch(() => books.delete(id));
    if (books.size > 6) books.delete(books.keys().next().value);
  }
  return books.get(id);
}

const blocked = (c, card) => COMBOS[c][0] === card || COMBOS[c][1] === card;

/**
 * One decision in the tree.
 *   street, board, player (0 out of position, 1 in position), acts, pot, toCall
 *   stacks/bets: [oop, ip] behind / in front on this street
 *   reach: [Float32Array(1326), Float32Array(1326)]  both ranges at this point
 *   at(combo) -> {freq, ev} or null, mix: overall frequency per action, ev: average value
 *   rare: the smallest share of a range that took any action on the way here (1 at the start)
 *   seldom: [oop, ip], the same for each player's own actions; then: both ranges as they were before the first action under
 *   model.RARE, or undefined where there was none. model.byPrice() rests on these two
 *   hint: the ranges it began with are only an estimate, so nothing in it is graded (HINT_SAY in model.js)
 *   agree: a flop that is graded only where several solutions agree (agree.js); its hands then have {freq, ev, agree: {kind of play: 1 right, -1 wrong, 0 no grade}}
 *   bare: how often is known, what the plays are worth is not (a street that is only practised, late-ready.js). node() never gives one out, only peek()
 *   source: "library" or "live", exploit: distance from equilibrium as a share of the pot
 */
export class NodeView {
  constructor(o) {
    Object.assign(this, o);
    const p = this.player;
    this.toCall = Math.max(0, this.bets[1 - p] - this.bets[p]);
    const mix = this.acts.map(() => 0);
    let tot = 0;
    let ev = 0;
    let deals = 0;
    // The average value counts each hand as often as it is dealt against the other range (blockers).
    const foe = this.reach[1 - p];
    const by = new Float64Array(52);
    let all = 0;
    for (let c = 0; c < NC; c++) if (foe[c]) {
      all += foe[c];
      by[COMBOS[c][0]] += foe[c];
      by[COMBOS[c][1]] += foe[c];
    }
    for (const [c, h] of this.hands) {
      const w = this.reach[p][c];
      const d = w * (all - by[COMBOS[c][0]] - by[COMBOS[c][1]] + foe[c]);
      tot += w;
      deals += d;
      h.freq.forEach((f, i) => {
        mix[i] += w * f;
        ev += d * f * h.ev[i];
      });
    }
    this.combos = tot;
    this.mix = mix.map((x) => x / (tot || 1));
    this.ev = ev / (deals || 1);
  }
  at(c) {
    return this.hands.get(c) || null;
  }
  /** What follows action i: "node" another decision, "card" the next street, "fold" or "show". */
  next(i) {
    const a = this.acts[i];
    if (a.t === "f") return "fold";
    if (a.t === "x") return this.player === 0 ? "node" : this.street === 3 ? "show" : "card";
    if (a.t === "c") return this.street === 3 || Math.min(...this.after(i).stacks) < 0.01 ? "show" : "card";
    return "node";
  }
  /** Money after action i: {pot, stacks, bets}. */
  after(i) {
    const a = this.acts[i];
    const p = this.player;
    const to = a.t === "c" ? Math.min(this.bets[1 - p], this.bets[p] + this.stacks[p]) : a.to ?? this.bets[p];
    const add = to - this.bets[p];
    const stacks = [...this.stacks];
    const bets = [...this.bets];
    stacks[p] -= add;
    bets[p] = to;
    return { pot: this.pot + add, stacks, bets };
  }
  reachAfter(i) {
    const p = this.player;
    const r = Float32Array.from(this.reach[p]);
    for (let c = 0; c < NC; c++) if (r[c]) r[c] *= this.hands.get(c)?.freq[i] ?? 0;
    const out = [...this.reach];
    out[p] = r;
    return out;
  }
}

/**
 * Live solving starts here: {ranges, board, pot, stacks} give a tree with nothing stored.
 * A flop is solved only where menu.js allows it, with `sizes` or else MENU, and fails when it does not come within ENOUGH. `limit: {target, maxMs,
 * maxMb}` says how far to go for it; `patience` is the longest a turn or river may take, in ms, and `strict` holds turns and rivers to ENOUGH too.
 * `sizes` are the bets there may be, `late: {2: sizes, 3: sizes}` other ones for turns and rivers further on.
 * `hint`: the ranges are only an estimate. `began`: the smallest share of a range that took any action before this tree, where that is known (`rare` of a NodeView).
 * `agreed`: the ranges come from a flop that is graded only where several solutions agree, so nothing after it has a grade.
 * `fine: {target, maxMs}` asks for more exact turns and rivers than usual, to compare two solutions.
 * With `lean` ({foe, bet, fold, raise, trust}, see engine.leanAgainst) every solution is then bent
 * into the best answer to an opponent who strays from equilibrium that way.
 */
export class Tree {
  constructor(src) {
    this.cache = new Map();
    this.stored = new Map();
    this.busy = new Map();
    if (!(src instanceof ArrayBuffer)) {
      Object.assign(this, { id: "live" + Math.random(), sizes: undefined, rake: undefined }, src);
      this.board = src.board;
      if (this.board.length === 3) this.sizes ??= MENU;
      this.start = { pot: src.pot, stacks: src.stacks, reach: src.ranges.map((r) => Float32Array.from(r)) };
      return;
    }
    const n = new DataView(src).getUint32(0, true);
    const head = JSON.parse(new TextDecoder().decode(new Uint8Array(src, 4, n)));
    // What a file says beside what is worked out here stays out: its menu (the sizes in `betting` say what it is), and whatever a later version writes.
    // A page left open during an update reads files newer than itself, and a name that has a getter here would end in an error.
    for (const k of Object.keys(head)) if (k in Tree.prototype) delete head[k];
    Object.assign(this, head, { board: parse(head.board), buf: src, base: 4 + n });
    head.nodes.forEach((x) => this.stored.set(x.s.join("."), x));
    const reach = [0, 1].map((p) => {
      const r = new Float32Array(NC);
      head.hands[p].forEach((c, i) => (r[c] = head.weights[p][i] / 1000));
      return r;
    });
    this.start = { pot: head.pot, stacks: [head.stack, head.stack], reach };
  }

  /** Does it begin with a flop solved with too few sizes (menu.js)? Then nothing in it is graded, its turns and rivers included: their ranges come from there. */
  get simple() {
    return this.board.length === 3 && simplified(this.menu);
  }
  /** The sizes it was solved with, or null where a file does not say. */
  get menu() {
    return this.buf ? recorded(this.betting) : this.sizes;
  }
  has(steps) {
    return this.cache.has(steps.join(".")) || this.stored.has(steps.join("."));
  }

  /** The decision after `steps`. Solves live when it must; `onProgress({exploit, target, ms})`. One that came without what its plays are worth (`bare`, late-ready.js) is solved here first. */
  async node(steps, onProgress) {
    const v = await this.peek(steps, onProgress);
    return v.bare ? this.priced(steps, v, onProgress) : v;
  }
  /** The street of a bare decision solved here, beside the stored one: what was asked and graded stays as it is, and so do the ranges the next street begins with. */
  async priced(steps, v, onProgress) {
    const [key, root] = [steps.join("."), v.frameSteps];
    const at = root.join(".");
    this.beside ??= new Map();
    let t = this.beside.get(at);
    if (!t) {
      const way = [...this.cache].filter(([k]) => k !== at && !k.startsWith(`${at}.`) && at.startsWith(k));
      t = Object.assign(Object.create(Tree.prototype), this, { cache: new Map(way), busy: new Map(), newest: [], given: undefined, beside: undefined });
      this.beside.set(at, t);
      if (this.beside.size > 2) this.beside.delete(this.beside.keys().next().value);
    }
    if (!t.cache.has(key)) await t.solve(at, root, v.frame, onProgress);
    const n = t.cache.get(key);
    const said = (x) => x.acts.map((a) => a.t + (a.to ?? "")).join(" ");
    if (!n || said(n) !== said(v)) throw new Error("What the plays are worth was not kept for this decision.");
    return n;
  }
  /** The same as it is stored, for whoever reads only how often the plays are made: nothing is solved for a bare one. */
  async peek(steps, onProgress) {
    const key = steps.join(".");
    if (this.cache.has(key)) return this.cache.get(key);
    let from;
    let isCard = false;
    if (!steps.length) from = { ...this.start, bets: [0, 0], board: this.board };
    else {
      const last = steps[steps.length - 1];
      const prev = await this.peek(steps.slice(0, -1).length && typeof last === "string" ? steps.slice(0, -2) : steps.slice(0, -1), onProgress);
      if (typeof last === "string") {
        const i = steps[steps.length - 2];
        const card = parse(last)[0];
        const m = prev.after(i);
        const reach = prev.reachAfter(i).map((r) => r.map((x, c) => (blocked(c, card) ? 0 : x)));
        // A bet nobody matched in full comes back.
        const back = m.bets.map((b, p) => Math.max(0, b - m.bets[1 - p]));
        from = { pot: m.pot - sum(back), stacks: m.stacks.map((x, p) => x + back[p]), bets: [0, 0], reach, board: [...prev.board, card] };
        isCard = true;
      } else from = { ...prev.after(last), reach: prev.reachAfter(last), board: prev.board, frame: prev.frame, frameSteps: prev.frameSteps };
    }
    if (this.cache.has(key)) return this.cache.get(key); // read out with the street on the way here
    const s = this.stored.get(key);
    if (s) return this.keep(key, from, this.unpack(s), { source: "library", exploit: (from.board.length > 3 && this.turn_exploit) || this.exploit });
    if (isCard || !steps.length) return this.solve(key, steps, from, onProgress);
    // Same street as a live solution: its nodes were all read out when it finished, unless the
    // solver has moved on or the branch was too rare to keep.
    const root = from.frameSteps;
    if (!root) throw new Error("That line is too rare to have been solved.");
    await this.solve(root.join("."), root, from.frame, onProgress, true);
    if (!this.cache.has(key)) throw new Error("That line ends the hand.");
    return this.cache.get(key);
  }

  unpack(s) {
    const hs = this.hands[s.p];
    const na = s.acts.length;
    const f = new Uint8Array(this.buf, this.base + s.off, na * hs.length);
    const v = new DataView(this.buf, this.base + s.off + na * hs.length, na * hs.length * 2);
    const hands = new Map();
    const votes = this.votes?.[s.s.join(".")];
    hs.forEach((c, i) => {
      const ev = s.acts.map((_, a) => v.getInt16((a * hs.length + i) * 2, true));
      if (ev[0] === -32768) return;
      const freq = s.acts.map((_, a) => f[a * hs.length + i]);
      const t = sum(freq) || 1;
      hands.set(c, { freq: freq.map((x) => x / t), ev: ev.map((x) => x / 100), ...(votes && { agree: votesOf(votes, i) }) });
    });
    return { player: s.p, acts: s.acts, hands };
  }

  /** {rare, seldom, then, led} on the way to `key`, see NodeView; `led`: on the turn the player who acts first bet, or somebody raised (turnDoubt in model.js). model.RARE is the line below which nothing is graded. */
  way(key) {
    const steps = key ? key.split(".") : [];
    while (/[cdhs]/.test(steps.at(-1) || "")) steps.pop();
    // `began`: how seldom the line before this tree was, where one is known to have led to it. Under RARE everything in it is as uncertain as its start.
    if (this.began < RARE) return { rare: this.began };
    if (!steps.length) return { rare: this.began ?? 1, seldom: [1, 1] };
    const i = +steps.pop();
    const v = this.cache.get(steps.join("."));
    if (!v) return { rare: 1 };
    const share = v.mix[i] ?? 1;
    const seldom = v.seldom?.map((x, p) => (p === v.player ? Math.min(x, share) : x));
    const led = v.led || (v.street === 2 && isAggro(v.acts[i]) && (v.player === 0 || v.toCall > 0)) || undefined;
    return { rare: Math.min(v.rare ?? 1, share), seldom, then: v.then || (share < RARE ? v.reach : undefined), led };
  }
  /** `seldom`: of a street with ranges of its own, how usual the way there was by those (late-ready.js). */
  keep(key, from, n, extra, seldom) {
    const p = n.player;
    const acts = n.acts.map((a) => ({ ...a, allin: a.to !== undefined && a.to >= from.bets[p] + from.stacks[p] - 0.011 || undefined }));
    const v = new NodeView({ ...from, ...extra, ...n, acts, street: from.board.length - 2, ...(from.board.length > 3 && { opener: (this.opener ??= openerOf(this.id)) }), ...(this.lateCharts && from.board.length > 3 && { charts: this.lateCharts }), simple: this.simple || undefined, hint: this.hint || undefined, close: (from.board.length === 3 && closeUnder(this.menu)) || undefined, wrong: (from.board.length === 3 && this.buf && wrongFrom(this.match)) || undefined, lead: (!key && from.board.length === 3 && this.buf && leadFrom(this.match)) || undefined, ungraded: (from.board.length === 3 && (ungraded(this.menu) || (this.buf && shutPot(this.match, this.agreed) && "pot"))) || (from.board.length > 3 && this.agreed && "later") || undefined, agree: (from.board.length === 3 && this.agreed) || undefined, then: undefined, ...(seldom ? { rare: Math.min(...seldom), seldom, then: Math.min(...seldom) < RARE ? from.reach : undefined } : this.way(key)) });
    this.cache.set(key, v);
    return v;
  }

  /** Two callers who want the same spot at once share one solution. */
  solve(key, steps, from, onProgress, again = false) {
    const busy = this.busy.get(key);
    if (busy) {
      busy.hear.push(onProgress);
      return busy.run;
    }
    const me = { hear: [onProgress] };
    this.busy.set(key, me);
    me.run = this.solveNow(key, steps, from, (p) => me.hear.forEach((f) => f?.(p)), again).finally(() => this.busy.delete(key));
    return me.run;
  }

  /** A street solved ahead (late-ready.js), read as if it had just been solved here. `g`: {exploit, value, nodes: [{s: actions from its start, player, acts, hands}]}, parents first. */
  fill(g, steps, from) {
    const seen = new Map();
    for (const { s, player, acts, hands, why, bare } of g.nodes) {
      const up = seen.get(s.slice(0, -1).join("."));
      const i = s.at(-1);
      const f = s.length ? { ...up.after(i), reach: up.reachAfter(i), board: up.board } : from;
      seen.set(s.join("."), this.keep([...steps, ...s].join("."), f, { player, acts, hands: new Map([...hands].map(([c, h]) => [c, { freq: [...h.freq], ev: [...h.ev], ...(h.agree && { agree: h.agree }) }])) }, { source: "live", exploit: g.exploit, value: g.value, frame: from, frameSteps: steps, ...(why && { why }), ...(bare && { bare }) }, s.length ? undefined : g.seldom));
    }
    return seen.get("");
  }

  /** What the solver is asked for a street that begins as `from` says. */
  request(from) {
    const flop = from.board.length === 3;
    const turn = from.board.length === 4;
    const list = (r) => {
      const top = Math.max(...r);
      const out = [];
      r.forEach((x, c) => x > top * 0.01 && out.push([c, Math.round((x / top) * 1e4) / 1e4]));
      return out;
    };
    return {
      board: from.board.map(name).join(""), pot: from.pot, stack: from.stacks, ranges: from.reach.map(list),
      rake: this.rake, sizes: (!flop && this.late?.[from.board.length - 2]) || this.sizes || (turn ? TURN : undefined), ...(turn ? LATE.turn : LATE.river), ...(this.patience && { maxMs: this.patience }), maxMb: 700,
      ...(flop && { ...FLOP, ...this.limit }), ...(!flop && this.fine),
    };
  }

  async solveNow(key, steps, from, onProgress, again) {
    // `given`: such streets by their steps. Asked `again` for a decision that they leave out, the street is solved here after all.
    const g = !again && !this.lean && this.given?.get(key);
    // Only for the very ranges it was solved with: the flop may be a newer solution than the street.
    if (g?.reach) return this.fill(g, steps, { ...from, reach: g.reach }); // it brings the ranges it was solved with
    if (g && from.reach.every((r, p) => Math.abs(sum(Array.from(r)) - g.sum[p]) <= 0.002 * g.sum[p] + 0.01)) return this.fill(g, steps, from);
    const flop = from.board.length === 3;
    const turn = from.board.length === 4;
    if (flop && !deviceFlops()) throw noFlop(NOT_STORED);
    const req = this.request(from);
    // Named by its contents, so the same spot asked for by another tree needs no second solve.
    let id = JSON.stringify(req);
    let info = await solveSpot(id, req, onProgress);
    const mine = () => {
      if (live.key !== id) throw new Error("stopped");
    };
    mine();
    if ((flop || this.strict) && !(info.exploit <= ENOUGH)) throw noFlop(`This device did not get this ${flop ? "flop" : turn ? "turn" : "river"} solved well enough in the time it has. It came within ${Math.round(info.exploit * 1000) / 10}% of the pot, and it takes ${ENOUGH * 100}%.`);
    if (this.lean && !flop) {
      // The solver no longer holds the equilibrium after this, so nobody may ask it for that.
      id = live.key = "lean" + Math.random();
      live.info = null;
      onProgress?.({ lean: true });
      info = { ...info, ...(await leanAgainst({ ms: turn ? 8000 : 3000, ...this.lean })) };
    }
    // Read out every decision on this street at once, so moving around needs no more solving.
    const read = async (st, f) => {
      const r = await solvedNode(st.slice(steps.length));
      mine(); // another spot may have taken the solver over meanwhile
      const v = this.keep(st.join("."), f, {
        player: r.player, acts: r.acts,
        hands: new Map(r.hands.map(([c, , freq, ev]) => [c, { freq, ev }])),
      }, { source: "live", exploit: info.exploit, value: info.ev, frame: from, frameSteps: steps, solvedAs: id });
      for (let i = 0; i < v.acts.length; i++) if (v.next(i) === "node") await read([...st, i], { ...v.after(i), reach: v.reachAfter(i), board: v.board });
      return v;
    };
    const under = key ? key + "." : "";
    if (again) for (const k of [...this.cache.keys()]) if (k !== key && k.startsWith(under) && !k.slice(under.length).match(/[cdhs]/)) this.cache.delete(k);
    const root = await read(steps, from);
    if (from.board.length === 5) this.letGo(key);
    return root;
  }
  /** A river takes about 2.5 MB. Of all but the newest RIVERS only the first decisions stay, as in runoutJob(); a later one is solved again when it is asked for. */
  letGo(key) {
    this.newest = [...(this.newest || []).filter((k) => k !== key), key];
    if (this.newest.length <= RIVERS) return;
    const old = this.newest.shift() + ".";
    if (old !== ".") for (const k of [...this.cache.keys()]) if (k.startsWith(old) && k.slice(old.length).includes(".")) this.cache.delete(k);
  }

  /** Cards that can still come. */
  deck(board) {
    return Array.from({ length: 52 }, (_, c) => c).filter((c) => !board.includes(c));
  }
}

/** Collapse a 1326-combo reach into the 169 classes of the chart (average weight per class). */
export function toClasses(reach) {
  const out = new Float32Array(169);
  const n = new Float32Array(169);
  reach.forEach((x, c) => ((out[CLASS[c]] += x), n[CLASS[c]]++));
  return out.map((x, k) => x / n[k]);
}
