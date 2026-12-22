// The shared language of the app: seats, actions, decisions and grades.
import { bb, sum } from "./util.js";
import { classOf, combo } from "./cards.js";

/** Seats are numbered in postflop order, as in the engine. */
export const SEATS = { 2: ["BB", "BTN"], 3: ["SB", "BB", "BTN"], 4: ["SB", "BB", "CO", "BTN"], 5: ["SB", "BB", "HJ", "CO", "BTN"], 6: ["SB", "BB", "UTG", "HJ", "CO", "BTN"],
  7: ["SB", "BB", "UTG", "LJ", "HJ", "CO", "BTN"], 8: ["SB", "BB", "UTG", "UTG1", "LJ", "HJ", "CO", "BTN"] };
/** Seats in the order they act preflop. */
export const order = (n) => (n === 2 ? [1, 0] : [...Array.from({ length: n - 2 }, (_, i) => i + 2), 0, 1]);
/**
 * The name of a spot before the flop: "pf|f f r2.5", with "|40" for other stacks than 100 bb and "|100|8" for other tables
 * than six seats. Stacks that differ, as in the player's own hands, are listed by seat at the end: "|100|6|100,37.5,...".
 */
export const preKey = (line, stack = 100, n = 6) => "pf|" + line.join(" ") + (Array.isArray(stack) ? (stack.some((x) => x !== stack[0]) ? `|100|${n}|${stack.join()}` : preKey([], stack[0], n).slice(3))
  : n !== 6 ? `|${stack}|${n}` : stack !== 100 ? "|" + stack : "");
/** {line, stack, players} of such a name, with `stacks` where they differ, or null for any other. */
export function readPreKey(k) {
  const [id, line = "", stack, n, each] = String(k || "").split("|");
  const stacks = each?.split(",").map(Number);
  return id === "pf" ? { line: line.split(" ").filter(Boolean), stack: +stack || 100, players: +n || 6, ...(stacks?.length === +n && stacks.every((x) => x > 0) && { stacks }) } : null;
}
export const STREETS = ["Preflop", "Flop", "Turn", "River"];

/**
 * An action: {t, to?, allin?}
 *   t: "f" fold, "x" check, "c" call, "b" bet, "r" raise.  to: total put in on this street, in bb.
 */
export const isAggro = (a) => a.t === "b" || a.t === "r";
export function actLabel(a, { pot, short } = {}) {
  if (a.t === "f") return "Fold";
  if (a.t === "x") return "Check";
  if (a.t === "c") return "Call";
  if (a.allin) return short ? "All-in" : `All-in ${bb(a.to)}`;
  if (a.t === "b") return pot ? `Bet ${Math.round((a.to / pot) * 100)}%` : `Bet ${bb(a.to)}`;
  return `${short ? "" : "Raise "}${short ? "Raise" : "to " + bb(a.to)}`;
}
/** CSS colour for an action; bigger bets are deeper red. */
export function actColor(a, acts = [a]) {
  if (a.t === "f") return "var(--fold)";
  if (a.t === "x" || a.t === "c") return "var(--call)";
  if (a.allin) return "var(--jam)";
  const i = acts.filter(isAggro).findIndex((b) => b.to === a.to);
  return ["var(--bet1)", "var(--bet2)", "var(--bet3)"][Math.min(i, 2)] || "var(--bet1)";
}
/** The past tense used in hand histories: "BTN raises to 2.5". */
export function actSay(who, a) {
  const v = { f: "folds", x: "checks", c: "calls", b: `bets ${bb(a.to || 0)}`, r: `raises to ${bb(a.to || 0)}` }[a.t];
  return `${who} ${v}${a.allin ? ", all-in" : ""}`;
}

/**
 * A decision put to the player. Everything a screen, the grader or the tutor needs:
 *   key      names the situation without the cards, e.g. "pf|f f f" or "btn-bb-Kd8c5h|0.1"
 *   drill    id of the drill it came from
 *   title    "BTN vs BB, raised pot"
 *   street   0..3, board [cards], pot (all money in, bb), toCall (bb)
 *   seats    [{name, stack, bet, folded, button, hero}]
 *   hero     {seat, cards:[a, b]}
 *   history  ["UTG folds", ...]  one line per action, streets marked "Flop K♦ 8♣ 5♥"
 *   acts     [{t, to, allin}], freq [0..1 per act] for this hand, ev [bb per act] or null
 *   view     the range-level picture: a preflop answer from the engine or a NodeView (tree.js)
 */
export function preflopDecision(pf, line, cards, extra = {}) {
  const n = pf.seats.length;
  const names = SEATS[n];
  const k = classOf(...cards);
  return {
    kind: "preflop", key: preKey(line, pf.seats.map((s) => Math.round((s.stack + s.bet) * 100) / 100), n), street: 0, board: [], line,
    pot: pf.pot, toCall: pf.toCall,
    seats: pf.seats.map((s, i) => ({ name: names[i], stack: s.stack, bet: s.bet, folded: s.folded, button: i === n - 1, hero: i === pf.seat })),
    hero: { seat: pf.seat, cards },
    history: pf.log.map((l) => actSay(names[l.seat], l.a)),
    acts: pf.acts, freq: pf.grid[k], ev: pf.worth ? pf.worth.map((a) => a[k] / 100) : null, view: pf, ...extra,
  };
}

const ORDER = ["best", "good", "inaccuracy", "mistake", "blunder"];
export const GRADES = {
  best: { label: "Best", score: 100 },
  good: { label: "Good", score: 100 },
  inaccuracy: { label: "Inaccuracy", score: 60 },
  mistake: { label: "Mistake", score: 25 },
  blunder: { label: "Blunder", score: 0 },
};
export const worse = (a, b) => ORDER.indexOf(a) - ORDER.indexOf(b);

/** How finely a decision can be graded, as a share of the pot: half a percent, or the solution's own accuracy if that is worse. */
export const margin = (d) => Math.max(0.005, d.limits ? Math.max(...d.limits) / d.pot : d.exploit ?? d.view?.exploit ?? 0);
/** fold, check, call or raise (a bet counts as one): what is left of an action without its size. */
export const kindOf = (a) => (a.t === "f" ? "fold" : a.t === "x" ? "check" : a.t === "c" ? "call" : "raise");
/** Actions by kind, for answering without sizes: [{kind, all: [indices], i: the size the solver likes best}] */
export function byKind(d) {
  const out = [];
  d.acts.forEach((a, i) => {
    const k = kindOf(a);
    const g = out.find((x) => x.kind === k);
    g ? g.all.push(i) : out.push({ kind: k, all: [i] });
  });
  for (const g of out) g.i = g.all.reduce((x, y) => (d.freq[y] > d.freq[x] || (d.freq[y] === d.freq[x] && d.ev && d.ev[y] > d.ev[x]) ? y : x));
  return out;
}

/**
 * Grade the action at index i. With EVs the loss in bb decides; without them, how often the
 * solver takes the action. An action the solver mixes in is never called wrong, and neither is a loss
 * smaller than the solution can tell. `close: true` when another choice is worth as much.
 * With `simple` only the kind of action counts, not the size. Where the solver read a raise as another size
 * (`d.lean`, see sizeDoubt in engine.js), straying to the side the real size asks for is no mistake.
 */
export function grade(d, i, opt = {}) {
  const g = graded(d, i, opt);
  const fold = d.acts?.[i]?.t === "f";
  if (g.score < 60 && ((d.lean === "tight" && fold) || (d.lean === "loose" && !fold))) return { ...g, grade: "inaccuracy", score: 60 };
  return g;
}
function graded(d, i, { simple } = {}) {
  let { freq, ev, limits } = d; // limits: multiway pots know for every action how far, in bb, its value can be trusted
  if (simple) {
    const groups = byKind(d);
    i = groups.findIndex((x) => x.all.includes(i));
    freq = groups.map((x) => sum(x.all.map((j) => d.freq[j])));
    ev = ev && groups.map((x) => Math.max(...x.all.map((j) => d.ev[j])));
    limits = limits && groups.map((x) => Math.max(...x.all.map((j) => d.limits[j])));
  }
  const f = freq[i];
  const top = Math.max(...freq);
  if (ev) {
    const best = Math.max(...ev);
    const loss = Math.max(0, best - ev[i]);
    // Preflop pots are tiny next to what is at stake, so mistakes there are measured against 5 bb at least.
    // The part of a bet above the player's stack is not at stake for them.
    const base = Math.max(d.toCall > 0 && d.seats ? price(d).win : d.pot, d.street ? 1 : 5);
    const share = loss / base;
    const tell = (k) => (limits ? (limits[k] + 1e-6) / base : margin(d));
    const m = tell(i);
    let g = f >= top - 1e-6 ? "best" : f >= 0.15 || share < m ? "good" : share < Math.max(0.025, 2 * m) ? "inaccuracy" : share < Math.max(0.08, 3 * m) ? "mistake" : "blunder";
    if (g === "best" && share > Math.max(0.01, m)) g = "good";
    const close = GRADES[g].score === 100 && share < m && ev.filter((x, k) => (best - x) / base < tell(k)).length > 1;
    return { grade: g, loss, share, score: GRADES[g].score, ...(close && { close }) };
  }
  const g = f >= top - 1e-6 ? "best" : f >= 0.15 ? "good" : f >= 0.04 ? "inaccuracy" : "mistake"; // how often says nothing about cost, so never a blunder
  const close = f >= 0.15 && freq.filter((x) => x >= 0.15).length > 1;
  return { grade: g, loss: null, share: null, score: GRADES[g].score, ...(close && { close }) };
}

/** Compact record of an answer, as kept in a session document. `sm` marks an answer given without a size. */
export function attempt(d, i, extra = {}) {
  const g = grade(d, i, { simple: extra.sm });
  return {
    t: Date.now(), k: d.key, d: d.drill, s: d.street, c: d.hero.cards, b: d.board, p: d.seats[d.hero.seat].name,
    a: i, acts: d.acts.map((a) => a.t + (a.to ?? "") + (a.allin ? "!" : "")), f: d.freq.map((x) => Math.round(x * 100)), e: d.ev && d.ev.map((x) => Math.round(x * 100) / 100),
    g: g.grade, l: g.loss === null ? null : Math.round(g.loss * 1000) / 1000, pot: d.pot, n: d.title,
    ...(d.street && margin(d) > 0.005 && { ac: Math.round(margin(d) * 1e4) / 1e4 }), ...(g.close && { cl: 1 }), ...(d.hard !== undefined && { hd: d.hard }), ...extra,
  };
}
export const readAct = (s) => ({ t: s[0], to: s.length > 1 ? parseFloat(s.slice(1)) : undefined, allin: s.endsWith("!") });

/**
 * The price of a call: {win, need}. `win` is what a caller can win. That is less than the pot when somebody bet more
 * than the caller has left: the part above their stack is not theirs to win. `need` is the equity that breaks even.
 * Works on anything with `pot`, `toCall`, `seats` ({stack, bet}) and `hero.seat`.
 */
export function price(d) {
  const most = d.seats[d.hero.seat].bet + d.toCall;
  const win = d.pot - sum(d.seats.map((s) => Math.max(0, (s.bet || 0) - most)));
  return { win, need: d.toCall > 0 ? d.toCall / (win + d.toCall) : 0 };
}

/** Overall frequency of each action across a preflop grid, weighted by the player's range. */
export function preflopMix(pf, reach = pf.seats[pf.seat].reach) {
  const mix = pf.acts.map(() => 0);
  let tot = 0;
  pf.grid.forEach((q, k) => {
    if (!q) return;
    const r = Math.floor(k / 13);
    const c = k % 13;
    const w = reach[k] * (r === c ? 6 : r > c ? 4 : 12);
    tot += w;
    q.forEach((x, i) => (mix[i] += w * x));
  });
  return { mix: mix.map((x) => x / (tot || 1)), combos: tot };
}
export { combo, sum };
