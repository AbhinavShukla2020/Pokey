// The player's own hands, entered or imported, and what goes wrong in them again and again. The hands themselves are kept in `meta`,
// what the solver found out about them comes from hhparse.js (before the flop) and hand-results.js (after it). Which mistakes make a
// pattern is decided where it is for practice, in leaks.js and patterns.js; nothing from here is ever mixed into the practice answers.
//
//   kept()             every kept hand, newest first
//   judge(hand)        its decisions before the flop with the charts' view
//   worst(hand)        the worst graded decision of the whole hand, or null
//   ownLeaks()         {hands, graded, n, leaks, early, more, open, guessed}, see below
import * as store from "./store.js";
import { GRADES, SEATS, attempt, counts, potName } from "./model.js";
import { preflop, sizeDoubt } from "./engine.js";
import { judgeFairly, spotName } from "./hhparse.js";
import { classOf } from "./cards.js";
import { fromHistory } from "./hand.js";
import { unsure } from "./hand-solve.js";
import { known } from "./hand-results.js";
import { analyse, drillWeights, flatten } from "./leaks.js";
import { patterns } from "./patterns.js";
import { examples } from "./finding-words.js";
import { held } from "./notes.js";

/** Mistakes of one kind before they are called a pattern, each in another hand. On top of that patterns.js has to be sure it is not chance. */
export const CASES = 5;

export const docs = () => store.all("meta").filter((d) => d.kind === "hands" && Array.isArray(d.hands));
export const keyOf = (x) => x.site + x.id;
/** Every kept hand, newest first. */
export const kept = () => {
  const seen = new Set();
  return docs().flatMap((d) => d.hands).filter((x) => !seen.has(keyOf(x)) && seen.add(keyOf(x))).sort((a, b) => (b.when || 0) - (a.when || 0));
};

/* ---------- what is known about one hand ---------- */

export const mine = (hand) => hand.acts.map((a, i) => (a.p === hand.hero && a.s === 0 ? i : -1)).filter((i) => i >= 0);
const verdicts = new Map();
export const forgetJudged = () => verdicts.clear();
/** All preflop decisions of a hand with the solver's view: [{i, ...judgePreflop}]. */
export const judge = (hand) => {
  const k = keyOf(hand);
  if (!verdicts.has(k)) {
    const p = Promise.all(mine(hand).map(async (i) => ({ i, ...(await judgeFairly(hand, i, preflop, sizeDoubt)) })));
    p.catch(() => verdicts.delete(k)); // no connection, for one: asked again next time
    verdicts.set(k, p);
  }
  return verdicts.get(k);
};
/** The answers after the flop that are remembered, or null while the hand was not worked out. */
export const later = (x) => {
  const { hand } = fromHistory(x);
  return hand ? known(hand, keyOf(x)) : null;
};
export const rankOf = { unsure: -1, best: 0, good: 0, inaccuracy: 1, mistake: 2, blunder: 3 };
/** Every graded decision: [{at, street, grade, loss}]. An estimate is not one, and a hand of the session still being played has none yet. */
export async function grades(x) {
  if (held(x)) return [];
  const pre = (await judge(x).catch(() => [])).filter((v) => v.grade).map((v) => ({ at: v.i, street: 0, grade: v.grade.grade, loss: v.grade.loss, ...(v.grade.tied && { tied: v.grade.tied }) }));
  return [...pre, ...(later(x) || []).filter((y) => y.g && !unsure(y)).map((y) => ({ at: y.at, street: y.street, grade: y.g.grade, loss: y.g.loss }))];
}
/** The worst one; of two just as bad the dearer one, then the earlier one. */
export const worst = (list) => [...list].sort((a, b) => rankOf[b.grade] - rankOf[a.grade] || (b.loss || 0) - (a.loss || 0) || a.at - b.at)[0] || null;

/** Is there a decision after the flop that could be graded? Only pots with two players left are, without a straddle or an ante. */
export function solvable(x) {
  const out = new Set();
  let two = false;
  for (const a of x.acts) {
    if (a.p === x.hero && a.s > 0 && x.n - out.size === 2) two = true;
    if (a.t === "f") out.add(a.p);
  }
  return two && !!fromHistory(x).hand;
}
/** Hands that could still be worked out after the flop: [{hand, key}], newest first. */
export const waiting = (hands = kept()) => hands.filter((x) => !held(x) && solvable(x) && !later(x)?.over).map((x) => ({ hand: fromHistory(x).hand, key: keyOf(x) }));

/* ---------- as answers ---------- */

/** The street from which on a hand rests on a size the player did not remember, or 9. A forgotten suit changes the price of nothing. */
export const guessedFrom = (x) => Math.min(9, ...(x.unsure || []).map((t) => (/^The suit/.test(t) ? 9 : /before the flop/.test(t) ? 0 : /on the flop/.test(t) ? 1 : /on the turn/.test(t) ? 2 : /on the river/.test(t) ? 3 : 0)));
const potOf = (x) => {
  const pre = x.acts.filter((a) => a.s === 0);
  const first = pre.findIndex((a) => a.t === "r");
  return potName(pre.filter((a) => a.t === "r").length, pre.slice(0, first < 0 ? pre.length : first).some((a) => a.t === "c"));
};
/**
 * The decisions of a hand in the form of a practice answer (attempt() in model.js) with `own`, the key of the hand, and `at`: {list, guessed}.
 * Only what is graded and certain: no estimate, no grade in doubt, no hand the charts hardly ever have there, and nothing from the first
 * size on that the player only guessed (`guessed` counts those).
 */
export async function answersOf(x) {
  const from = guessedFrom(x);
  const list = [];
  let guessed = 0;
  const add = (street, make) => (street >= from ? guessed++ : list.push({ ...make(), own: keyOf(x), d: "own" }));
  const t = x.when || 0;
  for (const v of await judge(x).catch(() => [])) {
    if (!v.grade || !counts(v.grade)) continue;
    const d = v.decision;
    if (d.view?.seats?.[d.view.seat]?.reach[classOf(...x.cards)] < 0.02) continue;
    add(0, () => ({ ...attempt(d, v.chosen, { src: "chart" }), g: v.grade.grade, l: v.grade.loss, t: t + v.i, at: v.i, n: spotName(x, v.i) }));
  }
  for (const y of later(x) || []) {
    if (!y.g || !counts(y.g) || unsure(y)) continue;
    const foe = y.step.seats.find((s, p) => !s.folded && p !== x.hero);
    add(y.street, () => {
      const a = attempt(y.d, y.chosen, { src: y.from === "library" ? "library" : "live", off: y.exploit ?? 0, ...(y.m && { ac: y.m }) });
      return { ...a, g: y.g.grade, l: y.g.loss, t: t + y.at, at: y.at, n: `${SEATS[x.n][x.hero]} vs ${foe?.name || SEATS[x.n].find((_, p) => p !== x.hero)}, ${potOf(x)}` };
    });
  }
  return { list, guessed };
}

/* ---------- patterns ---------- */

const same = (x) => JSON.stringify([x.n, x.hero, x.cards, x.board, x.stacks, x.acts.map((a) => [a.p, a.t, a.to])]);
const handsOf = (id, all) => {
  const by = new Map();
  for (const h of examples(id, all, 900)) if (!by.has(h.own)) by.set(h.own, { key: h.own, at: h.at, street: h.s, grade: h.g });
  return [...by.values()];
};
/** Would these answers prove something, if the player went on in the same way? The same hands dealt `times` times over, asked of the same test. */
const proves = (all, times) => {
  const long = Array.from({ length: Math.ceil(times) }, (_, i) => all.slice(0, Math.round(all.length * Math.min(1, times - i))).map((h) => ({ ...h, t: h.t + i }))).flat();
  return patterns(long, drillWeights).found.some((p) => p.sure === "sure" && new Set(p.falls).size >= CASES);
};
const STEPS = [1.25, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10];
/** Hands still needed until a pattern would show, if it goes on like this, rounded up to fives; null when nothing points anywhere. */
export function moreHands(all, hands) {
  const at = all.length ? STEPS.find((k) => all.length * k <= 900 && proves(all, k)) : null;
  return at ? Math.max(5, Math.ceil((hands * (at - 1)) / 5) * 5) : null;
}

/** The patterns in a list of such answers: {leaks, early}. A finding is a leak of leaks.js with `hands`: [{key, at, street, grade}], dearest first. */
export function patternsIn(list) {
  const a = analyse([{ start: 1, hands: list }]);
  const all = flatten([{ start: 1, hands: list }]);
  const with5 = (l) => l.map((x) => ({ ...x, hands: handsOf(x.id, all) })).filter((x) => x.hands.length >= CASES);
  return { leaks: with5(a.leaks), early: with5(a.signs), all };
}

let last = null; // the last answer, with what it was made from
/**
 * hands     kept hands, the same one entered twice counted once
 * graded    of them, hands with at least one decision that counts; n: those decisions
 * leaks     proven patterns, most costly first; early: what may become one
 * more      while nothing is proven: how many more hands it would take, about, if the player goes on like this; null when nothing points anywhere
 * open      hands not worked out after the flop yet; guessed: decisions left out because a size was only guessed
 */
export async function ownLeaks(hands = kept()) {
  hands = hands.filter((x) => x.site !== "Against bots" && !held(x)); // play-review.js: those answers count in Progress already, and only the hands with a mistake are kept
  const sig = JSON.stringify([hands.map(keyOf), store.all("meta").filter((d) => d.kind === "solved").map((d) => [d.id, d.v, d.spots?.length, !!d.over])]);
  if (last?.sig === sig) return last.out;
  await import("./drills.js").catch(() => {}); // names and weights of the drills
  const seen = new Set();
  const one = hands.filter((x) => !seen.has(same(x)) && seen.add(same(x)));
  const got = [];
  for (const x of one) got.push(await answersOf(x));
  const list = got.flatMap((g) => g.list).filter((h) => GRADES[h.g]);
  const { leaks, early, all } = patternsIn(list);
  const graded = new Set(all.map((h) => h.own)).size;
  const out = { hands: one.length, graded, n: all.length, wrong: all.filter((h) => h.lost > 0).length, leaks, early, more: leaks.length ? null : moreHands(all, graded), open: waiting(one).length, guessed: got.reduce((n, g) => n + g.guessed, 0) };
  last = { sig, out };
  return out;
}
