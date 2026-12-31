// How far to trust a pot with three or more players, in words: the same four everywhere. The measured figure behind a word is
// exactness() in multiway-lib.js. What is graded, and from which loss on, is decided there too (DOUBT) and not by these words.
import { CHECKING } from "./multiway-lib.js";

const LEVEL = {
  near: ["Nearly exact", "Only choices that are very close to each other could swap places."],
  good: ["Good guide", "A choice that is clearly ahead is ahead. Two that are close could swap places."],
  rough: ["Rough guide", "Trust what most hands do. Do not lean on small differences or on one single hand."],
  first: ["First impression", "It has not been solved for long enough to lean on. Take the main idea from it and no more."],
};
/** Said wherever a pot is shown in which no answer is graded. */
export const UNGRADED_PLAYS = "Single plays are not graded here: the solution is too rough to call one right or wrong.";
/** The same for one decision: turns whose costs are being checked have a reason of their own. */
export const ungraded = (v) => (v.notYet === CHECKING ? CHECKING : UNGRADED_PLAYS);
/** On the flops where big mistakes are marked: what a mark means, and what a missing one does not. */
export const MARK_SAY = "Two separate solutions both put this play more than a tenth of the pot behind the best one.";
export const NO_MARK = "No mark does not mean right: about half of the big mistakes here get none.";
export const MARKED_PLAYS = `Big mistakes are marked here, and nothing else is graded. ${NO_MARK}`;
/**
 * Said where a bet or raise has no mark or grade because next to nobody makes it. It is about the bet, never about the player's hand, and no verdict: not good, not bad, no reason to
 * leave it out. The only wording for it, for two players too. Whether it is due is for the caller to know, by a rule that takes marks or grades away for this very reason, and not from a share alone.
 */
export const rareBet = (a, players = 3) => `Hardly any hand makes this ${a.t === "r" ? "raise" : "bet"} here, and what it costs depends on which hands ${players > 2 ? "the others think" : "the other player thinks"} are making it.`;
/** On these flops a solve of another solver's own agreed on just these bets, so there they can have marks (CLEARED in three-flops.mjs). */
const CLEARED = new Set(["AhTh6s", "AhJd3d"]);
const HARDLY = 0.01;
/** The sentence for play `i` of a decision on a flop with marks, or "": only for a bet that under 1% of the range makes and that has no mark with any hand, because three-flops.mjs gives it none. */
export function rareSay(v, i) {
  const a = v?.marked && v.acts[i];
  if (!a || !["b", "r"].includes(a.t) || CLEARED.has(v.from.board) || !(v.mix[i] < HARDLY)) return "";
  return [...v.hands.values()].some((h) => h.marks.includes(i)) ? "" : rareBet(a, v.many);
}
/** The same for a whole decision, with the plays it is about in front: "Bet 75% or bet 125%: hardly any hand makes this bet here ...", or "". `name`: (action) -> its words. */
export function rareLine(v, name) {
  const l = v.acts.map((_, i) => i).filter((i) => rareSay(v, i));
  const t = l.length ? rareSay(v, l[0]) : "";
  return t && `${l.map((i) => name(v.acts[i])).map((x, k) => (k ? x[0].toLowerCase() + x.slice(1) : x)).join(" or ")}: ${t[0].toLowerCase()}${t.slice(1)}`;
}
/** v: a decision of a stored pot (openPot().node()). {id, tag: two words, say: a sentence with them} */
export function howExact(v) {
  const far = Math.max(v.gain, v.held || 0);
  // Flops are rough whatever their own figure says: the turns and rivers they count on are rougher still.
  // So is a street on which no single play is graded.
  const shut = v.doubt === null;
  const id = v.solvedHere && !v.settled ? "first" : v.street === 1 || shut || far >= 0.06 ? "rough" : v.street === 3 && far < 0.01 ? "near" : "good";
  const [tag, say] = LEVEL[id];
  return { id, tag, say: `${tag}. ${say}${v.marked ? ` ${MARKED_PLAYS}` : shut ? ` ${ungraded(v)}` : ""}` };
}
/** Of several answers of howExact(), the one to trust least. */
export const roughest = (l) => ["first", "rough", "good", "near"].map((id) => l.find((x) => x.id === id)).find(Boolean) || null;
