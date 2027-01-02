// After the flop: the hand next to the player's own that goes the other way in this very spot, or how far hands of its kind go the same way.
// "Your hand is often behind" is true of a dozen hands that do different things. Where the line runs is what separates this one from them.
//
//   next(d) -> null, or {side, name, other, close, between}
//     side      what the player's hand does: "fold", "stay", "check" or "bet"
//     name      the other hand by its two ranks, "99" or "KJ": every one of them that gets here, suited or not
//     other     true: it goes the other way, and no hand in between is known to. false: it goes the same way, and so does every hand in between that has an answer
//     close     true: for the other hand the two sides come to about the same, and everything in between goes the player's way
//     between   [[combo, weight]]: what the other player has here that beats one of the two and loses to the other (only with `other`)
//
// Only hands of one kind are compared: pairs of the same sort with another kicker, pocket pairs of another rank, high cards with another second card. None has a draw.
// The player's own hand has to be as clear as a graded answer, and what is said of the other one is "mostly": what all of them together do in the same solution.
import { COMBOS, RANKS, combo, rank, read } from "./cards.js";
import { agreed, counts, grade, kindOf, mainOf, price } from "./model.js";
import { strength } from "./dealer.js";

const drawing = (r) => r.draws.some((x) => x.k !== "backdoor");
const SIDE = { fold: "fold", call: "stay", raise: "stay", check: "check" };
const sideOf = (d, a) => (d.toCall > 0 ? SIDE[kindOf(a)] : kindOf(a) === "check" ? "check" : "bet");

/** What the player's hand does here, or "" where its play has no grade or the other side of it does about as well. */
function clear(d) {
  const top = mainOf(d);
  const g = grade(d, top, { simple: true });
  const side = sideOf(d, d.acts[top]);
  return counts(g) && g.score === 100 && most(d, [[0, d.hero.cards, 1]]) === side ? side : "";
}
/** From which share on a hand "mostly" does something, and by how much of the pot that has to be the better play. */
const MOSTLY = 0.85, AHEAD = 0.01;
/** A name is called close only where that holds for each of its hands: below this share of the pot, about where a play stops being graded. KT offsuit can be close where KT suited is a clear call. */
const EACH = 0.015;
/** So many ranks below the player's own card the line may run and still be worth a word. */
const NEAR = 3;
/** What all hands of a name do together, each as often as it gets here: their side, "close" where it makes next to no difference, or "" where the suits decide. */
function most(d, l) {
  const sides = [...new Set(d.acts.map((a) => sideOf(d, a)))];
  const [often, best] = [{}, {}];
  let all = 0;
  const say = {}; // where several solutions have to agree (3-bet and 4-bet pots): how many of these hands they do so for, by side
  let widest = 0;
  for (const [, x, w] of l) {
    const q = d.view.at(combo(...x));
    if (!q?.ev || !q.freq) return "";
    all += w;
    const own = sides.map((s) => Math.max(...d.acts.map((_, j) => (sideOf(d, d.acts[j]) === s ? q.ev[j] : -Infinity))));
    widest = Math.max(widest, Math.max(...own) - Math.min(...own));
    for (const s of sides) {
      const of = d.acts.map((_, j) => j).filter((j) => sideOf(d, d.acts[j]) === s);
      often[s] = (often[s] || 0) + w * of.reduce((t, j) => t + q.freq[j], 0);
      best[s] = (best[s] || 0) + w * Math.max(...of.map((j) => q.ev[j]));
      const votes = of.map((j) => q.agree?.[kindOf(d.acts[j])] || 0);
      if (votes.includes(1)) say[s] = (say[s] || 0) + w;
      else if (votes.every((v) => v === -1)) say[`no ${s}`] = true;
    }
  }
  const s = sides.find((y) => often[y] >= MOSTLY * all);
  const stake = Math.max(1, d.toCall > 0 ? price(d).win : d.pot);
  if (s && sides.every((y) => y === s || best[s] - best[y] >= AHEAD * stake * all)) return !agreed(d) || (say[s] >= MOSTLY * all && !say[`no ${s}`]) ? s : "";
  if (agreed(d)) return ""; // close by ours alone says little there
  return Math.max(...sides.map((y) => best[y])) - Math.min(...sides.map((y) => best[y])) < AHEAD * stake * all && widest < EACH * stake ? "close" : "";
}

export function next(d) {
  const v = d.view;
  if (!(d.street > 0) || !d.ev || !d.meet || d.multi || d.proxy || d.rough || d.doubt || d.marks || d.limits || !v?.reach || typeof v.at !== "function") return null;
  if (d.beside !== undefined) return d.beside;
  return (d.beside = find(d, v));
}
function find(d, v) {
  const me = read(d.hero.cards, d.board);
  if (drawing(me)) return null;
  const side = clear(d);
  if (!side || (me.group > 4 && (side !== "fold" || !["set", "trips", "two pair"].includes(me.cat))) || // that a set stays in needs no neighbour
     (me.group < 2 && !(d.toCall > 0))) return null; // hands without a pair bet or check for reasons that no order of theirs shows
  const [a, b] = d.hero.cards.map(rank).sort((x, y) => y - x);
  const on = new Set(d.board.map(rank));
  // The card that stays: the one that pairs the board, or the higher one of two that do not.
  const stays = a === b ? -1 : on.has(a) ? a : on.has(b) ? b : a;
  const moves = stays === a ? b : a;
  const up = side === "fold" || side === "check" ? 1 : -1;
  const reach = v.reach[v.player];
  const top = Math.max(...reach);
  let even = null;
  for (let r = moves + up; r >= 0 && r < 13; r += up) {
    const pair = stays < 0 ? [r, r] : [Math.max(stays, r), Math.min(stays, r)];
    if (stays >= 0 && (r === stays || on.has(r))) continue;
    if (stays === a && me.group < 2 && r > a) break;
    const l = COMBOS.map((x, c) => [c, x, reach[c]]).filter(([c, x]) => reach[c] > 0.05 * top && !x.some((y) => d.board.includes(y)) && ((p) => (p[0] === pair[0] && p[1] === pair[1]) || (p[1] === pair[0] && p[0] === pair[1]))(x.map(rank)));
    const same = l.filter(([, x]) => ((q) => q.cat === me.cat && !drawing(q))(read(x, d.board)));
    if (!same.length || same.length < 0.5 * l.length) continue; // another kind of hand, or hardly ever here
    const does = most(d, same);
    if (!does) continue;
    const name = pair.map((x) => RANKS[x]).join("");
    if (does === side) { even = { side, name, other: false }; continue; }
    // "Not much lower" with the line ten kickers down would say nothing: how far the same play goes says more.
    if (up < 0 && does !== side && Math.abs(r - moves) > NEAR) return even;
    if (does === "close") return { side, name, other: false, close: true };
    const [low, high] = [d.hero.cards, same[0][1]].map((x) => strength([...x, ...d.board])).sort((x, y) => x - y);
    return { side, name, other: true, between: d.meet.theirs.filter(([c]) => ((s) => s > low && s < high)(strength([...COMBOS[c], ...d.board]))) };
  }
  return even;
}
