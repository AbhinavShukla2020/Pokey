// What can be read off a decision with several players without the list of pots. On its own so that Home, which needs one of these for the
// tutor's facts, does not load the drills of multiway.js with it.
import { actLabel, isAggro, price, rival } from "./model.js";
import { and } from "./multiway-lib.js";

/**
 * Who is still in and who acts after the player, for the moment before the answer: ["Still in: SB and BTN.", "BTN can still raise after you."].
 */
export function whoIsIn(d) {
  const v = d.multi.node;
  const names = (l) => and(l.map((q) => v.from.names[q]));
  const foes = v.live.filter((q) => q !== v.p);
  const can = raisers(v);
  const then = d.toCall > 0 && can.length ? `${names(can)} can still raise after you.` : v.behind.length ? `${names(v.behind)} ${v.behind.length === 1 ? "acts" : "act"} after you.` : "You act last.";
  return [foes.length === 1 ? `Only ${names(foes)} is still in.` : `Still in: ${names(foes)}.`, then];
}

/** The kind of an action: "fold", "check", "call" or "raise", which a bet counts as. */
export const KIND = (a) => (a.t === "f" ? "fold" : a.t === "x" ? "check" : a.t === "c" ? "call" : "raise");

/** What was bet on this street before a decision. */
export function scene(v) {
  const done = v.path.map((i, j) => v.from.node(v.k, v.path.slice(0, j)).acts[i]);
  const ups = done.filter(isAggro).length;
  const last = done.findLastIndex(isAggro);
  return { ups, called: last < 0 ? 0 : done.slice(last + 1).filter((a) => a.t === "c").length };
}
/** Does a call end all betting? On the river, or when at most one player would have chips left, with nobody left to act. */
export const ends = (d) => {
  const v = d.multi.node;
  return !v.behind.length && (v.street === 3 || v.live.filter((q) => (q === v.p ? v.stacks[q] - d.toCall : v.stacks[q]) > 0.005).length < 2);
};
/** Who is behind and could still raise: with chips beyond the bet to call. Against an all-in the others can only call or fold. */
export const raisers = (v) => v.behind.filter((q) => v.stacks[q] + v.bets[q] > Math.max(...v.bets) + 0.005);
/**
 * Does the hand win often enough for the price? 1 yes, -1 no, 0 too near to say: dealt figures (turns, flops, rivers with more
 * players) can be off by two points. null without a price.
 */
export function side(d) {
  const { hand: x } = d.multi;
  if (!(d.toCall > 0) || x.eq === null) return null;
  const spare = x.eq - price(d).need;
  return Math.abs(spare) <= (x.exact ? 0.01 : 0.02) ? 0 : Math.sign(spare);
}
/**
 * Where the price alone would give the wrong answer: a call that loses with more equity than it asks for, or earns with less.
 * {loses, by} in bb, or null. Only gaps the solution can tell, and equities that differ by more than they can be off.
 */
export function against(d) {
  const { hand: x } = d.multi;
  const c = d.acts.findIndex((a) => a.t === "c");
  if (!d.ev || c < 0 || !(d.toCall > 0) || x.eq === null || ends(d) || Math.abs(d.ev[c]) <= d.limits[c]) return null;
  const spare = x.eq - price(d).need;
  return Math.abs(spare) < 0.03 || spare > 0 === d.ev[c] > 0 ? null : { loses: d.ev[c] < 0, by: Math.abs(d.ev[c]) };
}
/** The other side of a choice that cannot be told apart: the answer itself, unless it is the kind that came out ahead. -1 when it can be told. */
export function closest(d, i) {
  if (!d.ev) return -1;
  const best = d.ev.indexOf(Math.max(...d.ev));
  return rival(d, i) < 0 ? -1 : KIND(d.acts[i]) === KIND(d.acts[best]) ? rival(d, i)
    : d.ev.reduce((m, e, k) => (KIND(d.acts[k]) === KIND(d.acts[i]) && d.ev[best] - e <= d.limits[k] + 1e-6 && e > d.ev[m] ? k : m), i);
}
/** Is this a kind of play whose verdict longer solves did not repeat (`d.again`)? Then "too close" would be a wrong word for it. */
export const another = (d, j) => !!d.again?.some((k) => KIND(d.acts[k]) === KIND(d.acts[j]));
/** The plays marked as big mistakes for this hand, in words: "folding", "calling and raising", "betting 75% and 125%". Sizes only where another size has no mark. */
export function markedPlays(d) {
  const out = [];
  for (const k of new Set(d.marks.map((j) => KIND(d.acts[j])))) {
    const [mine, all] = [d.marks.filter((j) => KIND(d.acts[j]) === k), d.acts.filter((a) => KIND(a) === k)];
    const say = { f: "folding", x: "checking", c: "calling", b: "betting", r: "raising" }[d.acts[mine[0]].t];
    out.push(mine.length === all.length ? say : `${say} ${and(mine.map((j) => actLabel(d.acts[j], { pot: d.pot }).replace(/^\S+ /, "")))}`);
  }
  return and(out);
}
