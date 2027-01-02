// Which of the cards one holds matter, on a turn or river of two players: what they take out of the other player's range, counted from the two ranges at that point. No page.
//   groundOf({v, tree, steps, names})   what there is to count, once for a decision (async: the answers to a bet stand one place further on), or {shut: why not}
//                                       {foe, call: is there a bet to answer, last: a river, open, scale: what a weight of 1 in it is worth in hands, need, answers: combo -> share that folds, i: the bet it is about}
//   effectOf(g, c)                      {change, with, without, beats}: how much more often the other player folds to the bet, or is beaten where there is a bet to call, because of the cards of
//                                       combo c; the very figures of meet() in because.js (fold - fold0, beats - wins0)
//   cardsSay(g, c)                      {code: "good" | "bad" | "none", text}: in words, one figure at most
//   handSay(g, list)                    the same for a square of the chart, [combo]: the suits where it matters, and that it does not with the others
//   cardsCell(g, list), CARDS_KEY(g)    a square of the chart ([[weight, combo]]) and what its colours mean
// Counting, never a grade: a card that helps does not make a play right, and the words say so where the matter is settled without it.
import { sum } from "./util.js";
import { COMBOS, listed, prettyAll, rank, read } from "./cards.js";
import { RAKE, strength } from "./dealer.js";
import { isAggro, offLine, turnDoubt } from "./model.js";
import { WORTH, seen } from "./because.js";
import { blocks, cardName } from "./telling.js";
import { limitOf } from "./study-say.js";
import { RARELY } from "./study-cost.js";

/** This far from the price a bluff or a call is settled, whatever one card does. */
const CLEAR = 0.08;
const EARLY = 0.25; // on a turn, where being ahead now is not yet winning
const W = (l) => sum(l.map((x) => x[1]));

export async function groundOf({ v, tree, steps, names }) {
  if (v.street < 2) return { shut: "Before the turn your cards take too little away to talk about." };
  if (v.unpriced || v.hint || limitOf(v, tree) || offLine({ street: v.street, view: v }) || turnDoubt({ street: v.street, view: v })) return { shut: "Who holds what is not sure enough here to count what your cards take away." };
  const me = v.player, foe = names[1 - me], open = listed(v.reach[1 - me]);
  const power = new Map(open.map(([c]) => [c, strength([...COMBOS[c], ...v.board])]));
  const g = { v, foe, me: names[me], open, power, scale: v.reach[1 - me].reduce((a, b) => Math.max(a, b), 0), last: v.street === 3, call: v.toCall > 0 };
  if (g.call) {
    const pay = Math.min(v.toCall, v.stacks[me]), total = v.pot - (v.toCall - pay) + pay;
    return { ...g, need: pay / (total - Math.min(RAKE.cap / 100, RAKE.pct * total)) };
  }
  // The bet that is made most. How a bet that nobody makes would be answered is hardly fixed by a solution.
  const i = v.acts.map((_, j) => j).filter((j) => isAggro(v.acts[j])).reduce((a, b) => (a < 0 || v.mix[b] > v.mix[a] ? b : a), -1);
  if (i < 0 || !(v.mix[i] >= RARELY) || v.next(i) !== "node" || !tree.has([...steps, i])) return { shut: `${names[me]} hardly ever bets here, so nobody knows how ${foe} would answer. Then there is nothing to count.` };
  const n = await seen(tree, [...steps, i]), f = n.acts.findIndex((a) => a.t === "f");
  if (f < 0) return { shut: `${foe} never folds here, so your cards change nothing about that.` };
  const risk = v.acts[i].to - v.bets[me];
  return { ...g, i, need: risk / (risk + v.pot), answers: new Map(open.flatMap(([c]) => { const q = n.at(c)?.freq; return q?.length ? [[c, q[f] || 0]] : []; })) };
}

const clash = (a, b) => COMBOS[a].some((x) => COMBOS[b].includes(x));
/** The part of the other range that folds, or that is beaten, as {hit, all}. A tie is half a win. */
function tally(g, list, power) {
  let [hit, all] = [0, 0];
  for (const [c, w] of list) {
    const x = g.call ? (1 + Math.sign(power - g.power.get(c))) / 2 : g.answers.get(c);
    if (x === undefined) continue;
    hit += w * x;
    all += w;
  }
  return all ? hit / all : 0;
}
export function effectOf(g, c) {
  const power = strength([...COMBOS[c], ...g.v.board]), left = g.open.filter(([x]) => !clash(x, c));
  const now = tally(g, left, power), before = tally(g, g.open, power);
  let beats = null;
  if (!g.call) {
    const stay = left.flatMap(([x, w]) => (g.answers.has(x) ? [[x, w * (1 - g.answers.get(x))]] : []));
    beats = W(stay) > 1e-9 ? sum(stay.map(([x, w]) => (w * (1 + Math.sign(power - g.power.get(x)))) / 2)) / W(stay) : 0;
  }
  return { change: now - before, with: now, without: before, beats, power };
}
/** The hands that the cards take away most of: those that would call or fold, those ahead or behind. */
function takes(g, c, e) {
  const up = e.change > 0;
  const part = g.call ? g.open.filter(([x]) => (up ? g.power.get(x) > e.power : g.power.get(x) < e.power)) : g.open.flatMap(([x, w]) => { const f = g.answers.get(x); return f === undefined ? [] : [[x, w * (up ? 1 - f : f)]]; }).filter((x) => x[1] > 1e-6);
  return blocks({ hero: { cards: [...COMBOS[c]].reverse() }, board: g.v.board }, g.open, part);
}
/** "6 of the 20 flushes", or in words where so few are left that a figure would say too much. */
function amount({ took, of, kind }) {
  const [n, all] = [Math.round(took), Math.round(of)], many = kind || "hands";
  return n < 1 || all < 3 ? `some of the ${many}` : n >= all ? `all ${all} of the ${many}` : `${n} of the ${all} ${many}`;
}
/** The verdict comes first where the cards decide nothing: because they take little away, or because the matter is settled with or without them. */
const hardly = (why) => ({ code: "none", text: `Your cards hardly matter here${why}` });
export function cardsSay(g, c) {
  if (g.shut) return { code: "none", text: g.shut };
  const e = effectOf(g, c), good = e.change > 0, x = Math.abs(e.change) >= WORTH ? takes(g, c, e) : null;
  const value = e.beats > 0.5, bluff = !g.call && e.beats < 0.2;
  if (!x) return hardly(g.call ? `. ${g.foe} has about as many better hands and as many worse ones whatever you hold. Go by how strong your hand is, and by the price.` : `. ${g.foe} folds about as often to a bet whatever you hold. Go by how strong your hand is.`);
  const [low, high] = [e.with, e.without].sort((a, b) => a - b), far = g.last ? CLEAR : EARLY;
  const settled = low > g.need + far ? "yes" : high < g.need - far ? "no" : "", tips = g.last && low < g.need && high > g.need ? " It is close enough that this tips it." : "";
  const what = `Your ${cardName(x.card)} takes away ${amount({ ...x, took: x.took * g.scale, of: x.of * g.scale })}`;
  if (g.call) {
    if (!g.last && e.with < 0.5 && read([...COMBOS[c]], g.v.board).draws.some((d) => d.k !== "backdoor")) return hardly(": you call with a draw, so what counts is the card to come, not the hands yours take away.");
    if (settled) return hardly(g.last ? `: a call ${settled === "yes" ? "pays" : "loses"} whatever they take away.` : settled === "yes" ? `: you are ahead of so many of ${g.foe}'s hands that a few more or less change nothing.` : ": you are behind most of what bets. What counts is the card to come, not the hands yours take away.");
    return { code: good ? "good" : "bad", change: e.change, rank: rank(x.card), text: `${what} ${good ? (g.last ? "that beat you" : "that are ahead of you now") : g.last ? "you beat" : "you are ahead of now"}. ${good ? "That is good for a call." : "That is bad for a call: fewer worse hands are left."}${tips}` };
  }
  if (bluff && settled && g.last) return hardly(`: ${g.foe} folds ${settled === "yes" ? "often enough" : "too seldom"} for a bluff whatever you hold.`);
  return { code: good ? "good" : "bad", change: e.change, rank: rank(x.card), text: `${what} that would ${good ? "call a bet" : "fold to a bet"}. ${good ? (value ? "You want those calls, so that is against you." : bluff ? "That is good for a bluff." : `So ${g.foe} folds a little more often.`)
    : value ? "You want to be called, so that is fine." : bluff ? "That is bad for a bluff: more of what is left calls." : `So ${g.foe} folds a little less often.`}${bluff ? tips : ""}` };
}
export function handSay(g, list) {
  if (g.shut || !list.length) return { code: "none", text: g.shut || "" };
  const l = list.map((c) => [c, cardsSay(g, c)]), said = [];
  // Suits that come out with the same words are one case.
  for (const [c, x] of l) { const at = said.find((y) => y.text === x.text); at ? at.cards.push(c) : said.push({ ...x, cards: [c] }); }
  const real = said.filter((x) => x.code !== "none").sort((a, b) => Math.abs(b.change) - Math.abs(a.change));
  if (!real.length) return said[0];
  const suits = (cs) => cs.slice(0, 3).map((c) => prettyAll([...COMBOS[c]].reverse())).join(", ") + (cs.length > 3 ? ` and ${cs.length - 3} more` : "");
  if (said.length === 1) return real[0];
  if (real.length === said.length && real.every((x) => x.code === real[0].code && x.rank === real[0].rank)) return { ...real[0], more: `The numbers are for ${prettyAll([...COMBOS[real[0].cards[0]]].reverse())}. With the other suits it is much the same.` };
  const rest = l.length - real[0].cards.length, other = real.length > 1;
  return { ...real[0], suits: suits(real[0].cards), more: other ? `With the other suits it is different: tap one below${said.length > real.length ? "; with some your cards hardly matter" : ""}.` : `With the other ${rest > 1 ? `${rest} suits` : "suit"} your cards hardly matter.` };
}

/** [good, bad, none] in the words of the key. */
export const CARDS_KEY = (g) => (g.call ? ["Takes away better hands", "Takes away hands you beat"] : ["Takes away calls", "Takes away folds"]).concat("Hardly matters");
export function cardsCell(g, list) {
  const n = { good: 0, bad: 0, none: 0 }, all = W(list.map(([w, c]) => [c, w])) || 1;
  for (const [w, c] of list) n[g.shut ? "none" : (g.seen ??= new Map()).get(c) ?? (g.seen.set(c, cardsSay(g, c).code), g.seen.get(c))] += w / all;
  let at = 0;
  const order = ["good", "bad", "none"].filter((k) => n[k] > 0.004), key = CARDS_KEY(g);
  return { fill: `linear-gradient(90deg, ${order.map((k) => `var(--cards-${k}) ${at.toFixed(1)}% ${(at += n[k] * 100).toFixed(1)}%`).join(",")})`, pale: n.none > 0.5,
    title: order.map((k) => key[["good", "bad", "none"].indexOf(k)].toLowerCase() + (order.length > 1 ? ` ${Math.round(n[k] * 100)}%` : "")).join(", ") };
}
