// Pots with three or more players for the tutor: what else can be read from the stored solution, beyond the short facts
// under a practice answer. No page elements. The decision carries the place in the pot as d.multi.node (multiway-lib.js).
//
//   crowdFacts(d, chosen)  lines for the first message
//   crowdView(d)           that place in the shape the tools for two players read ({acts, hands, reach, player, board})
//   replies(v, i)          what the others do after a bet, each one asked while everybody before has folded
import { markedPlays, raisers, side } from "./multiway-read.js";
import { pct, sum } from "./util.js";
import { combo, read } from "./cards.js";
import { AGAIN, isHint, doubtful, isAggro, mainOf, price } from "./model.js";
import { MARK_SAY, NO_MARK, rareSay } from "./how-exact.js";
import { and, byKind, CHECKING, doubtOf, faced, kindNames, kindOf, notYet } from "./multiway-lib.js";
import { optionNames } from "./tutor-facts.js";

const NAMES = ["", "", "two", "three", "four", "five", "six", "seven", "eight"];
const STREET = ["", "flop", "turn", "river"];
/**
 * How rough an answer with three or more players is, for the player, from the one table that decides what is graded (DOUBT).
 * `many`: how many saw the street, unknown for answers kept from before it was stored. `here`: solved on this device.
 * `gain`: how far the solution itself is off, as a share of the pot. The limit is never under twice that (margin() in multiway-lib.js), which decides on the device.
 * `own`: the wider line of a single pot (OWN_DOUBT).
 * `kind`: the kind of pot, `facing`: is there a bet to answer? Both can have lines of their own in the table.
 */
export function crowdRough({ street, many, here = false, kind, facing, gain = 0, own = 0 }) {
  const wait = street > 0 && notYet(street, many || 3, here, kind, facing);
  if (wait) return `${wait} Read this as a first impression, not as the right answer.`;
  if (!many || !(street > 0)) return "Three or more players: a much rougher answer than with two, and no solution is proven best.";
  const who = `${NAMES[many][0].toUpperCase()}${NAMES[many].slice(1)} players on the ${STREET[street]}`;
  const table = doubtOf(street, many, here, kind, facing);
  if (table === null) return `${who}: too rough to grade. Read this as a first impression, not as the right answer.`;
  const line = Math.max(table, own, 2 * gain);
  return `${who}: ${street === 3 && gain < 0.01 ? "nearly exact" : "rough"}. An answer counts as wrong only when it costs more than ${line === 0.2 ? "a fifth" : pct(line)} of the pot, and no solution is proven best.${street === 1 && facing ? " Raises are the least certain." : ""}`;
}
/** The same for a place in a pot. */
export const roughAt = (v) => (v.marked ? `Three players on the flop: only big mistakes are marked, by two separate solutions. ${NO_MARK}` : crowdRough({ street: v.street, many: v.many, here: v.solvedHere, kind: v.from.kind, facing: faced(v.acts), gain: v.held, own: v.ownDoubt }));
export const roughOf = (d) => roughAt(d.multi.node);

const views = new WeakMap();
export function crowdView(d) {
  const v = d?.multi?.node;
  if (!v) return null;
  if (!views.has(v)) views.set(v, { acts: v.acts, hands: v.hands, reach: v.reach, player: v.p, board: v.board, pot: v.pot, node: v });
  return views.get(v);
}
const share = (x) => (x > 0 && x < 0.01 ? "<1%" : pct(x));
const some = (l) => l.filter(([, x]) => x >= 0.05).sort((a, b) => b[1] - a[1]).map(([t, x]) => `${t} ${share(x)}`).join(", ");
const kindWords = (street) => Object.fromEntries(kindNames(street).map(([k, t]) => [k, t.toLowerCase()]));

/** {list: [{node, fold}], all}: `all` is how often everybody folds, or null when the store does not hold every answer. */
export function replies(v, i) {
  const list = [];
  let path = [...v.path, i];
  let all = 1;
  const others = v.live.filter((q) => q !== v.p && v.stacks[q] > 0.005).length;
  while (list.length < others) {
    const n = v.from.node(v.k, path);
    const f = n ? n.acts.findIndex((a) => a.t === "f") : -1;
    if (f < 0 || n.p === v.p) break;
    list.push({ node: n, fold: n.mix[f] });
    all *= n.mix[f];
    path = [...path, f];
  }
  // Somebody all-in cannot fold, so the pot is then never won at once.
  const stuck = v.live.some((q) => q !== v.p && v.stacks[q] <= 0.005);
  return { list, all: stuck ? 0 : list.length === others ? all : null };
}
/** What a player goes on with at a decision, by kind of hand: [[words, share]]. */
export function goesOn(n) {
  const w = {};
  const f = n.acts.findIndex((a) => a.t === "f");
  for (const [c, h] of n.hands) {
    const x = n.reach[n.p][c] * (1 - (f < 0 ? 0 : h.freq[f]));
    if (x > 0.001) w[kindOf(c, n.board)] = (w[kindOf(c, n.board)] || 0) + x;
  }
  const t = sum(Object.values(w)) || 1;
  const say = kindWords(n.street);
  return Object.entries(w).map(([k, x]) => [say[k] || "nothing yet", x / t]);
}

/**
 * What is plain although the solution cannot rank every choice, or null: {wrong: "fold", eq, need}. Folding a hand that wins far more
 * often than the price asks, where going on is also worth at least half the pot in the solution, is wrong where only the other choices are too
 * close to rank. Never on a street that is not graded: nothing there is called right or wrong.
 */
export function settled(d) {
  const x = d?.multi?.hand;
  if (!x || isHint(d) || d.multi.node.doubt === null || x.eq === null || !(d.toCall > 0) || !d.ev || !doubtful(d, mainOf(d)) || d.again?.some((i) => d.acts[i].t === "f")) return null;
  const { need } = price(d);
  return d.acts.some((a) => a.t === "f") && x.eq >= need + 0.25 && Math.max(...d.ev) >= 0.5 * d.pot ? { wrong: "fold", eq: x.eq, need } : null;
}
/** Every figure points to a fold, though the gap is one the solution cannot vouch for. */
const leansFold = (d) => {
  const x = d.multi.hand;
  return d.toCall > 0 && x.eq !== null && x.eq < 0.75 * price(d).need && d.acts.every((a, i) => a.t === "f" || d.ev[i] < 0);
};
/** On a flop where only big mistakes are marked: all that is known about right and wrong, and where it ends. `i`: what the player chose, if anything. */
export function markLine(d, i) {
  const l = d.marks.length ? `Marked for this hand: ${markedPlays(d)}. ${MARK_SAY.replace("this play", "each marked play")}` : "No play is marked for this hand.";
  const mine = i === undefined || i === null || !d.acts[i] ? "" : d.marks.includes(i) ? " The player's choice is one of them: call it a big mistake outright, but give no exact cost, for none was measured." : " The player's choice has no mark: say that it is not marked, and that this does not make it right. Do not call it good, fine or correct, and do not call it a mistake.";
  const rare = mine ? rareSay(d.multi.node, i) : "";
  return `On this flop the app marks big mistakes and grades nothing else. ${l} ${NO_MARK}${mine}${rare && ` ${rare} That is about the bet and speaks neither for it nor against it.`} Which play is best was not measured, so name none as the best or the better one. How often the solution takes a play is what one of the two does, not proof that it is right.`;
}
/** The line about the doubt, with what is not in doubt. */
export function openLine(d) {
  if (d.multi.node.doubt === null) return `${d.multi.node.notYet === CHECKING ? CHECKING : "Spots like this one are not graded: the solution is too rough to say that a single play is right or wrong."} Say so once. Do not call the player's choice right or wrong, name no choice as the better one, and do not read a gap between the EVs as a mistake. What the hand is, what it wins against everybody and what the price asks for hold all the same.`;
  const s = settled(d);
  if (s) return `Not in doubt: folding is wrong here. Dealt out, the hand wins ${pct(s.eq)} and a call asks for ${pct(s.need)}, and in the solution going on is worth ${(Math.max(...d.ev)).toFixed(2)} bb against 0 for a fold. In doubt: which of the other choices is best. With this many players the solution cannot rank them, so call none of those better.`;
  if (d.again) return `${AGAIN}, so the app does not grade every play of it. Say so, and do not call the player's choice a mistake or read a gap between the EVs as one.`;
  return `With this many players the solution cannot tell the best choices apart here, so its answer for this hand is uncertain. Say so, and do not call the player's choice a mistake.${leansFold(d) ? ` Every figure leans to folding, though: the hand wins ${pct(d.multi.hand.eq)} against everybody, the price asks for ${pct(price(d).need)}, and every other choice loses in the solution. Call that a lean, not a proof.` : ""}`;
}

export function crowdFacts(d, chosen) {
  const { node: v, hand: x } = d.multi;
  const names = optionNames(d);
  const of = (q) => v.from.names[q];
  const n = v.live.length - 1;
  const out = [];
  if (x.eq !== null) out.push(`Dealt out against ${n > 1 ? `${n === 2 ? "both" : `all ${n}`} opponents at once` : "the one opponent left"}, this hand wins ${pct(x.eq)} of the time; an equal share would be ${pct(1 / (n + 1))}${d.toCall > 0 ? `, and the price of a call asks for ${pct(price(d).need)}${side(d) ? "" : ". That is about the right price: the first figure can be off by two points, so do not say that it is more or less than the price"}` : ""}. That counts no later betting.${d.ev ? " The EVs do count it, so where the two disagree, go by the EV." : ""}`);
  if (v.behind.length) out.push(`Still to act after the player: ${and(v.behind.map(of))}.${d.toCall > 0 && raisers(v).length ? " So a call can still be raised." : ""}`);
  else if (d.toCall > 0) out.push("Nobody can act after the player's call on this street.");
  const kind = kindOf(combo(...d.hero.cards), v.board);
  const mine = byKind(v)[kind];
  if (mine?.share >= 0.02) out.push(`Pattern: the player's hands of this kind (${kindWords(v.street)[kind] || "nothing yet"}${kind === "pair" && read(d.hero.cards, d.board).cat === "top pair" ? ", which here take in top pair with a weak kicker" : ""}) go ${names.map((t, i) => `${t} ${share(mine.mix[i])}`).join(", ")}.`);
  const bets = d.acts.map((_, i) => i).filter((i) => isAggro(d.acts[i]) && (i === chosen || d.freq[i] >= 0.05)).sort((a, b) => d.freq[b] - d.freq[a]).slice(0, 2);
  for (const i of bets) {
    const r = replies(v, i);
    if (!r.list.length) {
      out.push(`${names[i]}: the answers to it are too rare to be stored, so do not say who calls.`);
      continue;
    }
    const risk = d.acts[i].to - v.bets[v.p];
    out.push(`${names[i]}: ${r.list.map(({ node: q, fold }, k) => `${k ? "then " : ""}${q.name} folds ${share(fold)} and goes on mostly with ${some(goesOn(q)) || "nothing"}`).join("; ")}.${r.all === null ? "" : ` All of them fold ${share(r.all)} of the time; a bluff that never wins when called needs ${pct(risk / (risk + v.pot))}.`}`);
  }
  return out;
}
