// The player's own hands, entered or imported, and what goes wrong in them again and again. The hands themselves are kept in `meta`,
// what the solver found out about them comes from hhparse.js (before the flop) and hand-results.js (after it). Which mistakes make a
// pattern is decided where it is for practice, in leaks.js and patterns.js; nothing from here is ever mixed into the practice answers.
//
//   kept()             every kept hand, newest first
//   judge(hand)        its decisions before the flop with the charts' view
//   worst(hand)        the worst graded decision of the whole hand, or null
//   ownLeaks()         {hands, graded, n, leaks, early, more, open, guessed, beside}, see below
//   besideSolver()     how often the player folds, calls and raises, and the solver with the same cards
import * as store from "./store.js";
import { GRADES, SEATS, attempt, counts, kindOf, potName, preflopDecision } from "./model.js";
import { preflop, sizeDoubt } from "./engine.js";
import { judgeFairly, lineTo, nearest, spotName } from "./hhparse.js";
import { classOf } from "./cards.js";
import { OWN, fromHistory } from "./hand.js";
import { unsure } from "./hand-solve.js";
import { sizeKept, wrongSize } from "./size-mark.js";
import { known } from "./hand-results.js";
import { analyse, compare, drillWeights, flatten } from "./leaks.js";
import { patterns } from "./patterns.js";
import { examples, plainly } from "./finding-words.js";
import { held } from "./notes.js";
import { LEAN } from "./lean.js";
import { openingChart, preOpt } from "./seats.js";
import { sureLine, tsolverPre } from "./trust.js";
import { openOf } from "./close-opens.js";
import { mayDeal, recordOf } from "./bb-exact.js";
import { weigh } from "./preflop-why.js";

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
const early = new Map(); // what countedOf() found before the flop, which stays the same while the turns and rivers of the hands come in
export const forgetJudged = () => (verdicts.clear(), early.clear());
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
export const rankOf = { unsure: -1, best: 0, good: 0, slip: 0.5, inaccuracy: 1, mistake: 2, blunder: 3 };
const rank = (g) => (g.anySize ? 0 : rankOf[g.grade]); // a right bet whose size nobody can judge is a right play, as in Practice
/** Every graded decision: [{at, street, grade, loss, wrongSize where only the size of a bet was wrong}]. An estimate is not one, and a hand of the session still being played has none yet. */
export async function grades(x) {
  if (held(x)) return [];
  const pre = (await judge(x).catch(() => [])).filter((v) => v.grade).map((v) => ({ at: v.i, street: 0, grade: v.grade.grade, loss: v.grade.loss, ...(v.grade.tied && { tied: v.grade.tied }) }));
  return [...pre, ...(later(x) || []).filter((y) => y.g && !unsure(y)).map((y) => ({ at: y.at, street: y.street, grade: y.g.grade, loss: y.g.loss, ...(y.g.wrongSize && { wrongSize: true }), ...(y.g.anySize && !y.g.lost && { anySize: true }), ...(y.g.under && { under: y.g.under }), ...(y.g.tied && { tied: y.g.tied }) }))];
}
/** The worst one; of two just as bad the dearer one, then the earlier one. */
export const worst = (list) => [...list].sort((a, b) => rank(b) - rank(a) || (b.loss || 0) - (a.loss || 0) || a.at - b.at)[0] || null;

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
    if (!y.g || !(counts(y.g) || (y.g.anySize && !y.g.lost)) || unsure(y)) continue; // `anySize`: a right play, as in Practice
    const foe = y.step.seats.find((s, p) => !s.folded && p !== x.hero);
    add(y.street, () => {
      const a = attempt(y.d, y.chosen, { src: y.from === "library" ? "library" : "live", off: y.exploit ?? 0, ...(y.m && { ac: y.m }) });
      return { ...a, ...(y.street === 1 && wrongSize(y.g) && { ...sizeKept(y.d, y.chosen, y.g), sk: y.d.stored || ((h) => `f:${h.acts.slice(0, h.n).join("-")}:100:`)(fromHistory(x).hand) }), g: y.g.grade, l: y.g.loss, t: t + y.at, at: y.at, n: `${SEATS[x.n][x.hero]} vs ${foe?.name || SEATS[x.n].find((_, p) => p !== x.hero)}, ${potOf(x)}` };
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

/* ---------- beside the solver ---------- */

/**
 * What the player did and how often the solver does each with the same cards: [{own, at, s: street, kind, x: actions, f: shares, place, told}], `told`: a hand entered from memory.
 * Unlike answersOf() also decisions without a grade, or the very ones that show a habit would be missing (lean.js). Only spots trust.js calls sure, which are 100 bb deep: deeper stacks
 * change nothing when nobody in the hand can win or lose more than 100. `list.deep` counts decisions left out for their stacks only.
 */
export async function countedOf(x) {
  const list = Object.assign([], { deep: 0 });
  if (held(x) || !fromHistory(x).hand) return list;
  const from = guessedFrom(x);
  const add = (o) => list.push({ own: keyOf(x), told: x.site === OWN, ...o });
  if (from > 0) {
    const k = `${keyOf(x)}|${store.get("meta", "settings")?.opens || 0}`;
    if (!early.has(k)) {
      const p = earlyOf(x);
      early.set(k, p);
      p.then((r) => r.failed && early.delete(k), () => early.delete(k)); // no connection, for one: asked again next time
    }
    const pre = await early.get(k);
    pre.list.forEach(add);
    list.deep += pre.deep;
  }
  const before = lineTo(x);
  for (const y of (sureLine(before, { n: x.n, flop: true }) && later(x)) || []) {
    if (y.street >= from || unsure(y) || !y.g || !y.d?.freq || y.d.limits || (y.g.grade === "unsure" && y.g.near === undefined && !y.g.tied && !y.g.anySize && !y.g.under)) continue;
    if (!isDeep(x, y.at)) { list.deep++; continue; }
    const act = nearest(y.d.acts, x.acts[y.at]);
    if (act >= 0) add({ at: y.at, s: y.street, kind: kindOf(y.d.acts[act]), x: y.d.acts, f: y.d.freq.map((q) => q * 100), place: y.d.acts.some((a) => a.t === "f") ? "facing" : "first" });
  }
  return list;
}

/** Can the player win or lose 100 bb, no more and no less, against those still in when action `i` comes? As near as usualRaise() in trust.js takes it. */
function isDeep(x, i) {
  const out = new Set(x.acts.slice(0, i).filter((a) => a.t === "f").map((a) => a.p));
  return Math.abs(Math.min(x.stacks[x.hero], Math.max(...x.stacks.filter((_, p) => p !== x.hero && !out.has(p)))) - 100) <= 0.5;
}
/** The decisions before the flop for countedOf(): {list, deep, failed: a chart did not come}. */
async function earlyOf(x) {
  const out = { list: [], deep: 0, failed: false };
  for (const i of mine(x)) {
    const line = lineTo(x, i);
    if (!sureLine(line, { n: x.n })) continue;
    if (!isDeep(x, i)) { out.deep++; continue; }
    const pf = await openingChart(line, preOpt(100, x.n)).catch(() => ((out.failed = true), null));
    if (!pf?.grid || !pf.known || pf.over || pf.seat !== x.hero) continue;
    const d = preflopDecision(pf, line, x.cards);
    // A hand that hardly ever gets here was hardly trained, and one where our own check speaks against the chart has no share to compare with.
    if (!d.freq || pf.seats[pf.seat].reach?.[classOf(...x.cards)] < 0.02 || (await weigh(d)).unsure || !mayDeal(d) || openOf(d)?.turned || recordOf(d)?.turned) continue;
    // sureLine() leaves three kinds: nobody in yet, one raise with the big blind to answer, and the opener against a 3-bet.
    const ups = line.filter((t) => /^[ra]/.test(t)).length;
    out.list.push({ at: i, s: 0, kind: kindOf(x.acts[i].t === "x" ? { t: "c" } : x.acts[i]), x: d.acts, f: d.freq.map((q) => q * 100), place: ups > 1 ? "vs-3bet" : ups ? "blinds" : "open" });
  }
  return out;
}

const ON = ["", " on the flop", " on the turn", " on the river"];
const PLACES = [
  { id: "pre-open", place: "open", where: "First in before the flop", kinds: ["fold", "call", "raise"] },
  { id: "pre-blinds", place: "blinds", where: "In the big blind against a raise", kinds: ["fold", "call", "raise"] },
  { id: "pre-vs-3bet", place: "vs-3bet", where: "When your raise is raised again", kinds: ["fold", "call", "raise"] },
  // Street by street first: all streets together are looked at only where no single one says enough.
  ...["facing", "first"].flatMap((place) => [1, 2, 3, 0].map((street) => ({ id: place, place, street, where: `${place === "facing" ? "Facing a bet" : "With no bet yet"}${ON[street] || " after the flop"}`, kinds: place === "facing" ? ["fold", "call", "raise"] : ["check", "raise"] }))),
];
const VERB = { fold: ["folded", "folds"], check: ["checked", "checks"], call: ["called", "calls"], raise: ["raised", "raises"], bet: ["bet", "bets"], limp: ["limped", "limps"] };
const verb = (p, k) => VERB[p.place === "first" && k === "raise" ? "bet" : p.place === "open" && k === "call" ? "limp" : k];
const often = (x) => (Math.round(x) ? `about ${Math.round(x)}` : "hardly any");

/**
 * {lines: [{id, street, place, act, n, you, solver, told, say, why, rows, hands}], next: {where, n, need} | null, enough, half}. The clearest first, and nothing below the limits of lean.js.
 * Hands entered from memory are the ones where something happened: nobody types in what they folded at once. So that somebody folds too rarely, calls or bets too much, is never
 * said from those (`told` counts what was left out), while folding or checking too much shows in spite of it. `next`: the kind of spot nearest to enough, while none has it.
 */
export function besideSolver(list) {
  const lines = [];
  let most = null;
  let half = true; // no kind of spot has enough imported hands, so that calls and raises were looked at nowhere
  for (const p of PLACES) {
    if (p.street === 0 && lines.some((l) => l.place === p.place)) continue;
    const all = list.filter((h) => h.place === p.place && (!p.street || h.s === p.street));
    if (p.street !== 0 && all.length > (most?.n || 0)) most = { where: p.where, n: all.length };
    if (all.filter((h) => !h.told).length >= LEAN.n) half = false;
    const tests = p.kinds.map((act) => {
      const l = all.filter((h) => act === "fold" || act === "check" || !h.told).slice(-LEAN.last);
      const rows = compare(l, p.kinds);
      const r = rows.find((x) => x.kind === act);
      const gap = r.you - r.solver;
      return l.length >= LEAN.n && r.z >= LEAN.z && gap >= (r.you >= 0.9 ? LEAN.never : LEAN.gap) && { act, l, rows, r, left: all.length - l.length && all.filter((h) => h.told).length };
    }).filter(Boolean).sort((a, b) => b.r.z - a.r.z);
    const t = tests[0];
    if (!t) continue;
    const n = t.l.length;
    const [you, solver] = [Math.round(t.r.you * n), t.r.solver * n];
    const [did, does] = verb(p, t.act);
    const share = (h) => h.f.reduce((s, q, i) => s + (kindOf(h.x[i]) === t.act ? q : 0), 0);
    const id = `${p.id}-${t.act}${p.street ? ON[p.street].replace(" on the ", "-") : ""}`;
    const by = new Map();
    for (const h of t.l.filter((y) => y.kind === t.act && share(y) < 50).sort((a, b) => share(a) - share(b))) if (!by.has(h.own)) by.set(h.own, { key: h.own, at: h.at, street: h.s });
    lines.push({ id, place: p.place, street: p.street ?? null, act: t.act, n, you, solver, z: t.r.z, told: t.act === "fold" || t.act === "check" ? 0 : t.left,
      say: `${p.where} you ${did} ${you === n ? `all ${n}` : `${you} of ${n}`} ${p.street === 0 ? "times" : "hands"}. With the same cards the ${!t.l.some((y) => y.s) && tsolverPre() ? "chart" : "solver"} ${does} ${often(solver)}.`, why: plainly(id, t.l.filter((y) => y.kind === t.act && share(y) < 50))?.why || "",
      rows: t.rows.filter((r) => r.you > 0 || r.solver > 0.002).map((r) => ({ ...r, name: verb(p, r.kind)[1] })), hands: [...by.values()] });
  }
  return { lines: lines.sort((a, b) => b.z - a.z), next: !most || most.n < LEAN.n ? { where: most?.where || null, n: most?.n || 0, need: LEAN.n - (most?.n || 0) } : null, enough: !!most && most.n >= LEAN.n, half };
}
/** Does a pattern of ownLeaks() speak of the same thing as such a line? Then the two are told together. */
export const sameThing = (leak, line) => leak.focus?.act === line.act && (line.place === "open" || line.place === "blinds" || line.place === "vs-3bet" ? leak.focus.place === "pre" && (leak.focus.spot === line.place || leak.focus.spot === "pre")
  : leak.focus.place === line.place && (!line.street || leak.focus.street === line.street));

/** Hands from a real table that are over. Those against bots count in Progress already, and only the ones with a mistake are kept (play-review.js): among others they would give the answer away. */
export const realOnes = (hands) => hands.filter((x) => x.site !== "Against bots" && !held(x));
/** The same hand entered twice counts once. */
export const onceEach = (hands, seen = new Set()) => hands.filter((x) => !seen.has(same(x)) && seen.add(same(x)));

let last = null; // the last answer, with what it was made from
/**
 * hands     kept hands, the same one entered twice counted once
 * graded    of them, hands with at least one decision that counts; n: those decisions
 * all       those decisions as flattened answers
 * leaks     proven patterns, most costly first; early: what may become one
 * more      while nothing is proven: how many more hands it would take, about, if the player goes on like this; null when nothing points anywhere
 * beside    besideSolver() of the same hands, each line's hands with their grade, and `deep`: decisions left out because the stacks were not 100 bb
 * open      hands not worked out after the flop yet; guessed: decisions left out because a size was only guessed
 */
export async function ownLeaks(hands = kept()) {
  hands = realOnes(hands);
  const sig = JSON.stringify([hands.map(keyOf), store.all("meta").filter((d) => d.kind === "solved").map((d) => [d.id, d.v, d.spots?.length, !!d.over])]);
  if (last?.sig === sig) return last.out;
  await import("./drills.js").catch(() => {}); // names and weights of the drills
  const one = onceEach(hands);
  const got = [];
  for (const x of one) got.push(await answersOf(x));
  const list = got.flatMap((g) => g.list).filter((h) => GRADES[h.g]);
  const done = [];
  let deep = 0;
  for (const x of [...one].reverse()) { // oldest first: the latest are the ones that count
    const l = await countedOf(x).catch((e) => (console.warn("own hands", e), []));
    done.push(...l);
    deep += l.deep || 0;
  }
  const beside = { ...besideSolver(done), deep };
  const verdict = new Map(list.map((h) => [`${h.own}|${h.at}`, h]));
  for (const y of beside.lines.flatMap((l) => l.hands)) Object.assign(y, { grade: verdict.get(`${y.key}|${y.at}`)?.g });
  const { leaks, early, all } = patternsIn(list);
  const graded = new Set(all.map((h) => h.own)).size;
  const out = { all, hands: one.length, graded, n: all.length, wrong: all.filter((h) => h.lost > 0).length, leaks, early, more: leaks.length ? null : moreHands(all, graded), open: waiting(one).length, guessed: got.reduce((n, g) => n + g.guessed, 0), beside };
  last = { sig, out };
  return out;
}
