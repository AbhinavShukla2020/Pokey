// Poker arithmetic and range text. Pure functions, no page, so they can be tested on their own.
import { RANKS, classFrom, className, classSize } from "./cards.js";
import { sum } from "./util.js";

/* Every function here takes the pot before the bet, and the bet, in the same unit. */
/** Equity a caller needs: call / (pot + bet + call). */
export const needToCall = (pot, bet) => bet / (pot + 2 * bet);
/** Minimum defence frequency: how much must continue so that a hand with no equity cannot profit by betting. */
export const mdf = (pot, bet) => pot / (pot + bet);
/** How often a bluff that never wins when called has to work. */
export const bluffWorks = (pot, bet) => bet / (pot + bet);
/** Share of a river betting range that can be bluffs before calling with a bluff-catcher gains. */
export const bluffShare = (pot, bet) => bet / (pot + 2 * bet);
/** Value hands per bluff on the river. */
export const valuePerBluff = (pot, bet) => (pot + bet) / bet;
/** Average result of calling, counted from the moment of the decision. */
export const evCall = (pot, bet, eq) => eq * (pot + 2 * bet) - bet;
/** Bet size, as a share of the pot, that puts the rest of the stack in over n equal streets. */
export const evenSize = (spr, n) => ((1 + 2 * spr) ** (1 / n) - 1) / 2;
/**
 * Raising or betting with a hand that can still improve, assuming no betting afterwards.
 * pot: everything in the middle now, including a bet we face. put: what we add.
 * more: what the opponent adds when calling. eq: our share of the pot when called.
 */
export const evSemi = ({ pot, put, more, eq, folds }) => folds * pot + (1 - folds) * (eq * (pot + put + more) - put);
/** Fold frequency at which that play breaks even (0 when it already profits when called). */
export function foldsNeeded({ pot, put, more, eq }) {
  const called = eq * (pot + put + more) - put;
  return called >= 0 ? 0 : -called / (pot - called);
}

/* Ranges: 169 weights, one per class (see cards.js), and the usual text for them. */
const at = (hi, lo, suited) => (hi === lo ? hi * 14 : suited ? hi * 13 + lo : lo * 13 + hi);

/** "77+, ATs+, KQo, A2s-A5s, T9s:0.5" to 169 weights. Throws with a readable message. */
export function parseRange(text) {
  const w = new Array(169).fill(0);
  for (const tok of text.split(/[,;\s]+/).filter(Boolean)) {
    const [body, share] = tok.split(":");
    const x = share === undefined ? 1 : Number(share);
    const bad = () => new Error(`"${tok}" is not a hand or a range.`);
    if (!(x >= 0 && x <= 1)) throw new Error(`The share in "${tok}" must be between 0 and 1.`);
    if (/^(random|any|100%)$/i.test(body)) {
      w.fill(x);
      continue;
    }
    const m = body.match(/^([2-9TJQKA])([2-9TJQKA])([so]?)(\+|-([2-9TJQKA])([2-9TJQKA])([so]?))?$/i);
    if (!m) throw bad();
    const r = (c) => RANKS.indexOf(c.toUpperCase());
    let [hi, lo] = [r(m[1]), r(m[2])].sort((a, b) => b - a);
    const kinds = hi === lo || m[3] ? [/s/i.test(m[3])] : [true, false];
    const put = (a, b) => kinds.forEach((s) => (w[at(a, b, s)] = x));
    if (!m[4]) put(hi, lo);
    else if (m[4] === "+") {
      if (hi === lo) for (let k = hi; k < 13; k++) put(k, k);
      else for (let k = lo; k < hi; k++) put(hi, k);
    } else {
      let [h2, l2] = [r(m[5]), r(m[6])].sort((a, b) => b - a);
      if ((m[7] || m[3]).toLowerCase() !== m[3].toLowerCase()) throw bad();
      if (hi === lo && h2 === l2) for (let k = Math.min(hi, h2); k <= Math.max(hi, h2); k++) put(k, k);
      else if (hi === h2 && hi !== lo && h2 !== l2) for (let k = Math.min(lo, l2); k <= Math.max(lo, l2); k++) put(hi, k);
      else if (hi - lo === h2 - l2 && hi !== lo) for (let k = Math.min(hi, h2); k <= Math.max(hi, h2); k++) put(k, k - (hi - lo));
      else throw bad();
    }
  }
  return w;
}

/** The shortest usual text for 169 weights. Shares are rounded to 5% and slivers left out. */
export function rangeText(w) {
  const q = Array.from(w, (x) => Math.round(x * 20) / 20);
  const out = [];
  const tail = (x) => (x === 1 ? "" : ":" + x);
  const runs = (list, top) => {
    // list: [[class, name]] from best to worst; neighbours with the same share become one entry.
    for (let i = 0; i < list.length; ) {
      const x = q[list[i][0]];
      let j = i;
      while (j + 1 < list.length && q[list[j + 1][0]] === x) j++;
      if (x > 0) out.push((i === j ? list[i][1] : i === 0 && top ? list[j][1] + "+" : `${list[j][1]}-${list[i][1]}`) + tail(x));
      i = j + 1;
    }
  };
  const row = (hi, s) => Array.from({ length: hi }, (_, i) => at(hi, hi - 1 - i, s)).map((k) => [k, className(k)]);
  runs(Array.from({ length: 13 }, (_, i) => at(12 - i, 12 - i)).map((k) => [k, className(k)]), true);
  for (const s of [true, false]) for (let hi = 12; hi > 0; hi--) runs(row(hi, s), true);
  return out.join(", ");
}
export const rangeCombos = (w) => sum(Array.from(w, (x, k) => x * classSize(k)));
export { classFrom };

/** Ranges the solver reaches at 100 bb, 6 players: [name, preflop line, seat]. */
export const PRESETS = [
  ["UTG opens", "r2.5", 2], ["HJ opens", "f r2.5", 3], ["CO opens", "f f r2.5", 4], ["BTN opens", "f f f r2.5", 5], ["SB raises", "f f f f r3", 0],
  ["BB calls UTG", "r2.5 f f f f c", 1], ["BB calls CO", "f f r2.5 f f c", 1], ["BB calls BTN", "f f f r2.5 f c", 1], ["BB calls SB", "f f f f r3 c", 1],
  ["BTN 3-bets CO", "f f r2.5 r7.5", 5], ["SB 3-bets BTN", "f f f r2.5 r10", 0], ["BB 3-bets BTN", "f f f r2.5 f r11", 1],
  ["CO calls a BTN 3-bet", "f f r2.5 r7.5 f f c", 4], ["BTN calls a BB 3-bet", "f f f r2.5 f r11 c", 5], ["BTN 4-bets BB", "f f f r2.5 f r11 r24", 5], ["BB calls a BTN 4-bet", "f f f r2.5 f r11 r24 c", 1],
];
