// What the stored answers say about the player. Pure functions, no page and no storage.
//
// Preflop answers carry no EV, so everything is compared in points: a hand is worth 100 when the
// solver would play it that way and less for a mistake (see GRADES). What counts as a weakness is decided in
// patterns.js: a kind of mistake made clearly more often than the player's other mistakes. `weight`, which ranks
// them, is the points it costs over 100 spots as they come up in play, beyond the player's usual rate of mistakes.
import { sum } from "./util.js";
import { nearWord, openOf } from "./close-opens.js";
import { className, classOf, prettyAll, read } from "./cards.js";
import { GRADES, STREETS, counts, readAct, readPreKey } from "./model.js";
import { isTough, moods, patterns, potOf } from "./patterns.js";
import { tableCost } from "./table-cost.js";
import { leanFact, leanIn } from "./lean.js";
import { crowd, crowdFacts, isCrowd } from "./crowd.js";
import { overcome } from "./retest.js";
import { guessedIn } from "./guessed-answers.js";
import { gradeStored, wrongSize } from "./size-mark.js";
import { isOdd } from "./odd-hands.js";
import { SURE, drillShut, onlySure } from "./trust.js";
import { deals } from "./multiway-lib.js";

/** Only the latest answers in each group count, so a leak that has been fixed goes away. */
const RECENT = 150;
/** Drill id to its name, filled in by drills.js when it loads. Without it a drill goes by the title its spots carry most. */
export const drillNames = new Map();
/** Drill id to how much its spots matter (how often they come up times the pot), filled in by drills.js as well. */
export const drillWeights = new Map();
export const MIN_GROUP = 8;
export const MIN_TENDENCY = 25;

const kindOf = (t) => (t === "f" ? "fold" : t === "x" ? "check" : t === "c" ? "call" : "raise");
const pc = (x) => Math.round(x * 100) + "%";
const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;

/** Every answer from all sessions in the order given, with a few derived fields. Those the app itself was not sure of stay out, unless `all`,
 * and so do those it once graded by no answer or no longer grades (guessed-answers.js): they are marked `guess` then. */
export function flatten(sessions, { all = false } = {}) {
  const out = [];
  const guess = guessedIn(sessions);
  for (const s of sessions || []) for (const a of s.hands || []) {
    if (!GRADES[a.g] || !Array.isArray(a.acts) || !a.acts[a.a] || !Array.isArray(a.f)) continue;
    const bare = guess(a);
    // A right play of a wrong size has half of the points for the play; one whose size nobody can judge counts for the play (size-mark.js).
    const own = gradeStored(a);
    const g = own ? own.grade : a.g;
    const score = own ? own.score : GRADES[a.g].score;
    if (!all && (bare || !counts(g))) continue;
    const acts = a.acts.map(readAct);
    out.push({ ...a, s: a.s || 0, t: a.t || s.start || 0, d: a.d || s.drill || "other", x: acts, kind: kindOf(acts[a.a].t), ...(own && { g, l: own.loss }), score, lost: 1 - score / 100, ...(bare && { guess: true }), ...(isOdd(a) && { od: 1 }) });
  }
  return out.sort((p, q) => p.t - q.t);
}

/**
 * Does an answer count in an average? Not on a hand that most habits get wrong or an exception among those solved ahead (`od`), and not on one of the player's own choice "Hard" (`hc`): Practice deals more of them to
 * whoever does well, so an average with them in it would fall as somebody gets better. They have a score of their own (`tough` of analyse()), and count for habits, where like
 * is held against like. Old answers are told apart in the same way. Where next to nothing else is there, all count: the first plain answer of somebody who has only played Hard would
 * otherwise turn an average of 55 into 100.
 */
export const rated = (h) => !h.hc && !h.od && !isTough(h);
const FEW_RATED = 10;
/** Are there plain answers enough to leave the hard ones out? */
const restsOnPlain = (l, x) => x.length >= FEW_RATED || 2 * x.length >= l.length;
export const averaged = (l) => ((x) => (restsOnPlain(l, x) ? x : l))(l.filter(rated));

const mean = (l, f) => (l.length ? sum(l.map(f)) / l.length : 0);
const common = (l) => {
  const n = new Map();
  l.forEach((x) => (x || x === 0) && n.set(x, (n.get(x) || 0) + 1));
  return [...n].sort((a, b) => b[1] - a[1])[0]?.[0];
};
function groupBy(l, f) {
  const m = new Map();
  for (const x of l) {
    const k = f(x);
    if (k !== null && k !== undefined) m.has(k) ? m.get(k).push(x) : m.set(k, [x]);
  }
  return m;
}
/** What answers {s: street, l: bb lost} gave up after the flop. Those before it may carry a value too, but every text built on this says "after the flop". */
export const evOf = (l) => {
  const e = l.filter((h) => h.s > 0 && typeof h.l === "number");
  return { evLost: sum(e.map((h) => h.l)), evHands: e.length };
};
/** The same for a run that is on the screen: [{d, g}]. */
export const evOfRun = (all) => evOf(all.map((e) => ({ s: e.d.street, l: e.g.loss })));
/** `hard`: nearly all of them hard hands, so the score is over those as well and not to be held against others. */
const stat = (l) => ((x) => ({ n: l.length, score: Math.round(mean(x, (h) => h.score)), ...evOf(x), ...(x === l && 2 * l.filter(rated).length < l.length && { hard: true }) }))(averaged(l));

/** Kinds of hands worth telling apart: starting hands before the flop, made hands after it. */
export function handKind(h) {
  if (h.s > 0) {
    const r = read(h.c, h.b || []);
    if (r.group >= 5) return "strong made hands";
    if (r.cat === "overpair" || r.cat === "top pair") return "top pairs and overpairs";
    if (r.draws.some((x) => x.k !== "backdoor")) return "draws";
    return r.group >= 2 ? "middle and small pairs" : "hands that missed";
  }
  const k = classOf(...h.c);
  const [r, c] = [Math.floor(k / 13), k % 13];
  const [hi, lo] = [Math.max(r, c), Math.min(r, c)];
  if (r === c) return hi >= 9 ? "big pairs" : hi >= 5 ? "middle pairs" : "small pairs";
  const s = r > c;
  if (hi === 12) return s ? "suited aces" : "offsuit aces";
  if (lo >= 8) return s ? "suited broadways" : "offsuit broadways";
  if (hi - lo <= 2) return s ? "suited connectors" : "offsuit connectors";
  if (hi === 11) return s ? "suited kings" : "offsuit kings";
  return s ? "other suited hands" : "other offsuit hands";
}

/* ---------- tendencies ---------- */

const PLACES = [
  { id: "pre", label: "Before the flop", where: "before the flop", street: 0, has: (h) => h.s === 0, kinds: ["fold", "check", "call", "raise"] },
  { id: "facing", label: "Facing a bet after the flop", where: "facing a bet after the flop", street: 1, has: (h) => h.s > 0 && h.x.some((a) => a.t === "f"), kinds: ["fold", "call", "raise"] },
  { id: "first", label: "No bet yet after the flop", where: "after the flop with no bet yet", street: 1, has: (h) => h.s > 0 && !h.x.some((a) => a.t === "f"), kinds: ["check", "raise"] },
];

/** Share of each action, chosen against expected, for one group of answers. */
export function compare(hands, kinds) {
  return kinds.map((k) => {
    const want = hands.map((h) => sum(h.x.map((a, i) => (kindOf(a.t) === k ? h.f[i] || 0 : 0))) / 100);
    const you = hands.filter((h) => h.kind === k).length;
    const solver = sum(want);
    // How far chance alone moves the count for someone who mixes exactly as the solver does.
    const sd = Math.sqrt(sum(want.map((p) => p * (1 - p))) + 1);
    return { kind: k, you: you / (hands.length || 1), solver: solver / (hands.length || 1), z: (you - solver) / sd };
  });
}

/** How the player's mix of actions compares, with `over` only where patterns.js finds a clear habit behind the difference. */
function tendencies(hands, leaks) {
  return PLACES.map((p) => {
    const l = hands.filter((h) => !h.od && p.has(h)).slice(-RECENT * 2);
    const rows = compare(l, p.kinds).filter((r) => r.you > 0 || r.solver > 0.002);
    const top = leaks.find((x) => x.focus.place === p.id && x.focus.act)?.focus.act;
    return { id: p.id, label: p.label, where: p.where, n: l.length, rows, over: rows.some((r) => r.kind === top && r.you > r.solver) ? top : null };
  });
}

/* ---------- leaks ---------- */

const cap = (s) => s[0].toUpperCase() + s.slice(1);
const VERBS = { folded: ["folds", "folds"], called: ["calls", "calls"], checked: ["checks", "checks"], limped: ["limps", "limps"], raised: ["raises", "raises"], bet: ["bets", "bets"], "called or checked": ["calls or checks", "choices"], "bet or raised": ["bets or raises", "bets and raises"], "bet, called or raised": ["puts money in with", "choices"] };
/** What stands behind a weaker sign. On simulated players more than half of them are nothing (test/progress). */
const EARLY_SAY = " That is an early sign, and those often turn out to be chance.";
const aboutN = (x) => (Math.round(x) ? `about ${Math.round(x)}` : "hardly any");
/** One pattern of patterns.js in the player's words: how often, against what would be usual for them, and what it costs. */
function sayPattern(p) {
  const cost = p.priced >= 5 && p.priced >= p.falls.length / 2 && p.each >= 0.05 ? `, about ${p.each < 1 ? p.each.toFixed(2) : p.each.toFixed(1)} bb each` : "";
  const v = VERBS[p.did];
  if (p.seen && v) return `${p.where} you ${p.did} ${p.seen.of === p.seen.you ? "every one of" : `${p.seen.you} of`} ${plural(p.seen.of, "hand")}. The solver ${v[0]} ${aboutN(p.seen.solver)} of them. ${p.o} of your ${v[1]} were mistakes${cost}.`;
  if (p.area) return `${p.where} you went wrong ${p.o} times. At your usual rate of mistakes it would be about ${Math.round(p.e)}.${cost ? ` They cost${cost.replace(",", "")}.` : ""}`;
  return `You ${p.did} ${p.o} of ${p.n} ${p.what}${cost}.`;
}
/** The one count worth showing beside the words of finding-words.js. */
function figureOf(p) {
  if (p.seen && VERBS[p.did]) return `You ${p.did} ${p.seen.of === p.seen.you ? "every one of" : `${p.seen.you} of`} ${plural(p.seen.of, "such hand")}. The solver ${VERBS[p.did][0]} ${aboutN(p.seen.solver)}.`;
  if (p.area) return `${plural(p.o, "mistake")} there. At your usual rate it would be about ${Math.round(p.e)}.`;
  return `You ${p.did} ${p.o} of ${p.n} ${p.what}.`;
}
/** Most costly first: by what it costs at the table, in bb per 100 hands dealt (table-cost.js has the rule), and by grade points only among those without a price. */
export const costFirst = (a, b) => (b.gave?.per100 || 0) - (a.gave?.per100 || 0) || b.weight - a.weight;
/** What answers cost at the table, over the latest ones: {of(falls), before}. */
export const costsOf = (all) => tableCost(all.slice(-900), averaged, potOf);
/** A pattern as the rest of the app reads it. `focus.key` is a spot of `focus.pos`: the two are put together in one drill, and no hand has the big blind opening the pot. */
function leakOf(p, costs) {
  // The drill in which it went wrong most, among those that train it.
  const pos = common(p.falls.map((h) => h.p));
  const by = [...groupBy(p.falls.filter((h) => !p.drills || p.drills.includes(h.d)), (h) => h.d)].sort((a, b) => b[1].length - a[1].length)[0]?.[0];
  return {
    id: p.id, title: p.title, detail: sayPattern(p) + (p.sure === "early" ? EARLY_SAY : ""), fix: p.fix, figure: figureOf(p), sure: p.sure, topic: p.topic || null,
    drill: p.drill || by || p.drills?.[0] || common(p.falls.map((h) => h.d)) || null, drills: p.drills || (p.drill ? [p.drill] : [...new Set(p.falls.map((h) => h.d))].slice(0, 4)),
    weight: Math.round(p.weight * 100) / 100, gave: costs.of(p.falls), n: p.n, wrong: p.o, usual: p.e,
    focus: { street: p.street === "any" || p.street === undefined ? common(p.falls.map((h) => h.s)) : p.street, pos, act: p.act || null, hands: p.hands || null, key: common(p.falls.filter((h) => !pos || h.p === pos).map((h) => h.k)), place: p.place || null, pot: p.pot || null, ...(p.spot && { spot: p.spot }) },
  };
}

/**
 * One idea is named once: a mistake that comes with three or more players stands in for the wider pattern it was hiding in,
 * and one that patterns.js has already pinned to such pots gets the comparison with heads-up added.
 */
function withCrowd(found, finds, costs) {
  const list = found.map((p) => ({ p, l: leakOf(p, costs) }));
  for (const { falls, ...f } of finds) {
    const same = ({ p, l }) => p.pot === "multi" && !p.area && (p.kinds.includes(f.focus.act) || l.focus.act === f.focus.act);
    const wide = ({ p }) => (p.pot === "multi" && p.area) || (p.pot !== "multi" && !p.pre && (p.area || (p.act === f.focus.act && p.place === f.focus.place)) && p.falls.filter(isCrowd).length >= 0.6 * p.falls.length);
    const has = list.find((x) => same(x) && (x.p.sure === "sure" || f.sure === "early"));
    if (has) {
      has.l.lesson = f.lesson;
      if (f.sure === "sure") has.l.detail += ` ${f.versus}`;
      continue;
    }
    for (let i = list.length - 1; i >= 0; i--) if ((wide(list[i]) || same(list[i])) && (f.sure === "sure" || list[i].p.sure === "early")) list.splice(i, 1);
    list.push({ p: f, l: { ...f, gave: costs.of(falls), detail: f.detail + (f.sure === "early" ? EARLY_SAY : "") } });
  }
  return list.map((x) => x.l).sort((a, b) => (b.sure === "sure") - (a.sure === "sure") || costFirst(a, b));
}

/** Has practice a drill for this that it may deal now? Without one it is named, but nothing leads with it (`idle`). */
const trains = (l) => [l.drill, ...(l.drills || [])].some((d) => d && !drillShut(d) && deals(d) && (!onlySure() || SURE.has(d)));

/** {leaks: clear weaknesses, signs: what may become one, fixed: what used to be one}, each most costly first. */
function findLeaks(all, many, gone, costs) {
  const { found, fixed } = patterns(all, drillWeights, gone);
  const list = withCrowd(found, many.finds, costs).map((l) => (trains(l) ? l : { ...l, idle: true })).sort((a, b) => !!a.idle - !!b.idle);
  return { leaks: list.filter((l) => l.sure === "sure").slice(0, 4), signs: list.filter((l) => l.sure === "early").slice(0, 3), fixed: fixed.slice(0, 2).map((f) => ({ id: f.id, title: f.title, topic: f.topic, detail: `It used to go wrong ${f.before.o} times in ${f.before.n} chances. Lately it is ${f.now.o} in ${f.now.n}.` })) };
}

/* ---------- confidence ---------- */

/** "sure", "unsure" or null, from however an answer recorded it. */
export function sureness(h) {
  const v = h.conf ?? h.confidence ?? null;
  if (v === null) return null;
  if (typeof v === "string") return /^(sure|high|certain)$/i.test(v) ? "sure" : "unsure";
  if (typeof v === "boolean") return v ? "sure" : "unsure";
  return v >= (v <= 1 ? 0.8 : 3) ? "sure" : "unsure";
}
function confidence(all) {
  const l = all.filter((h) => sureness(h)).slice(-RECENT * 2);
  if (l.length < 10) return null;
  return { sure: stat(l.filter((h) => sureness(h) === "sure")), unsure: stat(l.filter((h) => sureness(h) === "unsure")) };
}

/** When clearly more than this share of the answers somebody felt sure about goes wrong, "sure" means too little. */
const TRUST = 0.12;
/**
 * Feeling sure when it is wrong, in the form of `moods`, or null: too many sure answers go wrong, and no fewer than of the others.
 * On 150 simulated players none of the 75 who judge themselves well was told so within six weeks, nor a strong one who always feels
 * sure and is right; nearly all others who always feel sure were, mostly within a week (test/progress).
 */
function trusting(all) {
  const of = (k) => all.filter((h) => sureness(h) === k).slice(-RECENT);
  const share = (l) => {
    const p = l.filter((h) => h.lost > 0).length / Math.max(1, l.length);
    return { n: l.length, o: Math.round(p * l.length), p, v: Math.max(p * (1 - p), 0.05) / Math.max(1, l.length) };
  };
  const [sure, not] = [share(of("sure").filter(rated)), share(of("unsure").filter(rated))];
  if (sure.n < 40 || sure.p - 2.6 * Math.sqrt(sure.v) <= TRUST) return null;
  if (not.n >= 15 && (not.p - sure.p) / Math.sqrt(sure.v + not.v) >= 1) return null;
  return { id: "sure", title: "Feeling sure when it is wrong", fix: "When you feel sure, name the one thing that would change your mind before you choose.",
    detail: `Of the last ${sure.n} answers you felt sure about, ${sure.o} went wrong.${not.n >= 15 ? ` Of the last ${not.n} you were not sure about, ${not.o} did, so the feeling does not tell you much yet.` : ""}` };
}

/* ---------- the whole picture ---------- */

function trendOf(all) {
  const size = Math.max(10, Math.ceil(all.length / 20));
  const out = [];
  for (let i = 0; i < all.length; i += size) {
    const l = all.slice(i, i + size);
    if (l.length < size / 2 && out.length) {
      // A short tail joins the point before it instead of jumping around on its own.
      const merged = all.slice(i - size);
      out[out.length - 1] = { from: merged[0].t, t: merged[merged.length - 1].t, end: all.length, ...stat(merged) };
    } else out.push({ from: l[0].t, t: l[l.length - 1].t, end: i + l.length, ...stat(l) });
  }
  return out;
}

/** Preflop answers by starting hand: how often each was wrong and what was done instead. */
function preflopMap(all) {
  const m = {};
  for (const h of all.filter((x) => x.s === 0 && x.c?.length === 2).slice(-1500)) {
    const e = (m[classOf(...h.c)] ??= { n: 0, wrong: { fold: 0, call: 0, raise: 0 }, lost: 0 });
    e.n++;
    if (h.score >= 100) continue;
    e.wrong[h.kind === "check" ? "call" : h.kind]++;
    e.lost += h.lost;
  }
  return m;
}

function worst(all) {
  const seen = new Set();
  return all.slice(-300).filter((h) => h.lost > 0)
    .sort((a, b) => b.lost - a.lost || (b.l || 0) - (a.l || 0) || b.t - a.t)
    .filter((h) => {
      const k = h.k + (h.c?.length === 2 ? classOf(...h.c) : "");
      return seen.has(k) ? false : seen.add(k);
    }).slice(0, 10);
}

/**
 * sessions: the stored `sessions` documents.
 *   hands, score (0-100), evLost (bb, postflop only), evHands
 *   tough {n, score, chosen, inAll}: hard hands, which are in no other average (rated()), `chosen` of them dealt because the player asked for such, or null. `inAll`: there are next to
 *     no others, so the score is over these as well
 *   recent {n, score, before}: the last 50 answers that count in an average against everything earlier, or null
 *   byDrill, byPosition, byStreet: [{id, name, n, score, evLost, evHands, last, hard}], weakest first, those of hard hands only (`hard`) at the end
 *   tendencies: [{id, label, n, rows: [{kind, you, solver}], over}]
 *   leaks: [{id, title, detail, figure, fix, sure, topic, drill, drills, weight, gave: {per100, n, hard, open} (tableCost), n, wrong, usual, focus}], clear ones only, most costly first (costFirst)
 *   before: {n, of}: of the answers before the flop, how many have a measured price
 *     `idle`: practice may deal no drill for it now. Those come last, and no page leads with one
 *   signs: the same for what may turn out to be one: used to deal more such spots, never stated as a fact
 *   fixed: [{id, title, topic, detail}] what used to be one and seems gone. Not shown: simulated players who changed nothing get it nearly as often as those who improved
 *   moods: [{id: "quick" | "late" | "sure", title, detail, fix}] when the player does clearly worse on spots just as hard, or feels sure and is wrong
 *   lean: betting or checking far more often than the solver where single answers are hardly ever marked (lean.js), or null
 *   trend: [{from, t, end, n, score, evLost}]  equal steps of hands
 *   crowd: pots with three or more players by street, against heads-up (crowd.js)
 *   preflop: {class: {n, wrong: {fold, call, raise}}}, mistakes: [attempt...], confidence
 */
export function analyse(sessions) {
  const all = flatten(sessions);
  const table = (f, name = (k) => k) => [...groupBy(all, f)].map(([id, l]) => ({ id, name: name(id, l), last: l[l.length - 1].t, ...stat(l) })).sort((a, b) => !!a.hard - !!b.hard || a.score - b.score || b.n - a.n);
  const gone = overcome(all, sessions); // by a re-test
  const every = flatten(sessions, { all: true });
  const many = crowd(all, drillWeights, gone);
  const costs = costsOf(all);
  const { leaks, signs, fixed } = findLeaks(all, many, gone, costs);
  many.finds = [...leaks, ...signs].filter((l) => l.focus.pot === "multi"); // what Progress names is what the plan names
  const plain = averaged(all); // like against like: fifty answers on Hard say nothing against what was before
  const last = plain.slice(-50);
  const before = plain.slice(0, -50);
  return {
    hands: all.length, ...(({ score, evLost, evHands }) => ({ score, evLost, evHands }))(stat(all)),
    tough: ((l) => (l.length ? { n: l.length, score: Math.round(mean(l, (h) => h.score)), chosen: l.filter((h) => h.hc).length, ...(plain === all && { inAll: true }) } : null))(all.filter((h) => !rated(h)).slice(-RECENT)),
    recent: before.length >= 30 ? { n: last.length, score: stat(last).score, before: stat(before).score } : null,
    byDrill: table((h) => h.d, (id, l) => drillNames.get(id) || common(l.map((h) => h.n)) || id),
    byPosition: table((h) => h.p || null),
    byStreet: table((h) => h.s, (s, l) => STREETS[s] + (s > 0 && l.every(isCrowd) ? " with three or more players" : "")).sort((a, b) => a.id - b.id),
    tendencies: tendencies(all, leaks),
    before: costs.before,
    leaks, signs, fixed, moods: [...moods(all), trusting(all)].filter(Boolean), crowd: many,
    lean: leanIn(every),
    gone: every.filter((h) => h.guess && counts(h.g)).length, // had a grade once and have none now
    trend: trendOf(all),
    preflop: preflopMap(all),
    mistakes: worst(all),
    confidence: confidence(all),
  };
}

/** `more`: times of what else counts as one answer, such as a whole range played. Answers per calendar day and the run of days up to today. `dayOf` maps a time to YYYY-MM-DD. */
export function activity(sessions, dayOf, now = Date.now(), more = []) {
  const days = {};
  for (const h of flatten(sessions, { all: true })) days[dayOf(h.t)] = (days[dayOf(h.t)] || 0) + 1;
  for (const t of more) days[dayOf(t)] = (days[dayOf(t)] || 0) + 1;
  const back = (i) => {
    const d = new Date(now);
    d.setDate(d.getDate() - i);
    return dayOf(d.getTime());
  };
  let streak = 0;
  // Today not played yet does not break the run.
  for (let i = days[back(0)] ? 0 : 1; days[back(i)]; i++) streak++;
  return { days, streak, today: days[back(0)] || 0, back };
}

/** All that was played beside what the results rest on. Without the second number the two look like a wrong count on Progress. */
export const playedSay = (total, days, graded) => {
  const n = (x, w) => `${x.toLocaleString("en")} ${w}${x === 1 ? "" : "s"}`;
  const left = total - graded;
  return `${n(total, "spot")} on ${n(days, "day")} so far.${left > 0 ? ` Your results rest on ${graded.toLocaleString("en")} of them. The other ${left === 1 ? "one has" : `${left} have`} no grade or ${left === 1 ? "was" : "were"} a guess.` : ""}`;
};

/* ---------- words for the coach ---------- */

const DO = { fold: "fold", check: "check", call: "call", raise: "raise" };
const doing = (p, k) => (p.id === "first" && k === "raise" ? "bet" : DO[k]);

/** The analysis as short exact lines, for Claude to read. Small samples say that they are small. */
export function analysisFacts(a) {
  const ev = (x) => (x.evHands >= 5 ? `, ${(x.evLost / x.evHands).toFixed(2)} bb lost per spot after the flop (${x.evHands} spots)` : "");
  const small = (n) => (n < 30 ? " (small sample)" : "");
  const row = (x) => `${x.name}: ${x.score} out of 100 over ${plural(x.n, "spot")}${ev(x)}${small(x.n)}`;
  const out = [`${plural(a.hands, "answered spot")} in total. Average score ${a.score} out of 100${ev(a)}. 100 means the solver would play it that way; big blinds lost are counted after the flop only.`];
  if (a.gone) out.push(`${plural(a.gone, "more answer")} stored from before ${a.gone === 1 ? "counts" : "count"} for nothing: the app took the grades of such spots back because they did not pass its check, above all turns and rivers against one player. So where a score, a weakness or the plan is not what it was, that is no sign that the player has changed.`);
  if (a.tough?.inAll) out.push("Nearly all of these were hard hands, which simple rules get wrong. A low average is usual there and says little about how the player does otherwise.");
  else if (a.tough) out.push(`Hard hands, which simple rules get wrong, are left out of every average here and have their own: ${a.tough.score} out of 100 over ${plural(a.tough.n, "spot")}. A lower score there is usual and no sign of getting worse.`);
  if (a.recent) out.push(`The last ${a.recent.n} spots score ${a.recent.score}, everything before them ${a.recent.before}. That compares unlike spots, so it is no sign of progress or decline by itself.`);
  a.leaks.forEach((l, i) => out.push(`Leak ${i + 1}, by points lost: ${l.title}. ${l.detail}${l.idle ? " Practice has no drill for it that it may deal now, so do not send the player to one." : ""}`));
  if (a.lean) out.push(leanFact(a.lean));
  else if (!a.leaks.length) out.push(a.hands < 250 ? "Too few spots to name a weakness. Do not name one." : "No weakness stands out: the mistakes are spread evenly. Do not name one.");
  out.push(...crowdFacts(a.crowd));
  a.signs.forEach((l) => out.push(`Early sign, not proven, so do not call it a weakness: ${l.title}. ${l.detail}`));
  a.moods.forEach((l) => out.push(`${l.title}: ${l.detail}`));
  for (const t of a.tendencies) if (t.n) out.push(`${t.label}, over ${plural(t.n, "spot")}: ${t.rows.map((r) => `${doing(t, r.kind)} ${pc(r.you)} (solver ${pc(r.solver)})`).join(", ")}.${t.n < MIN_TENDENCY ? " Too few hands to draw conclusions." : t.over || (a.lean && t.id === "first") ? "" : " Close enough to the solver for this many hands."}`);
  if (a.byStreet.length) out.push(`By street: ${a.byStreet.map(row).join("; ")}.`);
  if (a.byPosition.length) out.push(`By position: ${a.byPosition.map(row).join("; ")}.`);
  if (a.byDrill.length) out.push(`By drill, weakest first: ${a.byDrill.slice(0, 12).map(row).join("; ")}.`);
  if (a.confidence?.sure.n) out.push(`When the player said they were sure they scored ${a.confidence.sure.score} (${plural(a.confidence.sure.n, "spot")})${a.confidence.unsure.n ? `, when unsure ${a.confidence.unsure.score} (${plural(a.confidence.unsure.n, "spot")})` : ""}.`);
  if (a.mistakes.length) out.push(`Costliest recent mistakes: ${a.mistakes.slice(0, 6).map(mistakeText).join("; ")}.`);
  return out;
}
/** "A5s in BTN, BTN vs BB: chose fold, solver raise 92%" */
export function mistakeText(h) {
  const o = openOf(h); // an answer from before a play was turned still has the chart's shares
  const side = o?.turned ? h.x.findIndex((a) => kindOf(a.t) === o.side) : -1;
  const best = side >= 0 ? side : h.f.indexOf(Math.max(...h.f));
  const say = (i) => (h.x[i].t === "b" ? "bet" : DO[kindOf(h.x[i].t)]) + (h.x[i].to ? " " + h.x[i].to : "");
  return `${h.c?.length === 2 ? className(classOf(...h.c)) : "A hand"}${h.p ? " in " + h.p : ""}, ${h.n || h.d}${h.b?.length ? " on " + prettyAll(h.b) : ""}: chose ${say(h.a)}, ${o?.turned ? `the better play is ${say(best)}` : `solver ${say(best)} ${h.f[best]}%`}${nearWord(h, h.a) && `, ${nearWord(h, h.a)}`}${wrongSize(gradeStored(h)) ? ", right play, only the size is wrong" : ""}${h.l ? `, ${h.l.toFixed(2)} bb lost` : ""}`;
}

/* ---------- drills made from the results, without Claude ---------- */

/** The preflop situation behind an answer's key, by how many raises came before. */
function spotOf(key) {
  const [id, line = ""] = String(key || "").split("|");
  if (id !== "pf") return null;
  const acts = line.split(" ").filter(Boolean);
  const raises = acts.filter((t) => t[0] === "r" || t === "a").length;
  if (!raises) return acts.includes("c") ? "vs_limp" : "rfi";
  const at = acts.findIndex((t) => t[0] === "r" || t === "a");
  if (raises === 1) return acts.slice(at).includes("c") ? "squeeze" : "vs_open";
  return raises === 2 ? "vs_3bet" : "vs_4bet";
}
const PLAN = {
  "pre-fold": ["Fold less before the flop", "Spots where folding is often too tight"], "pre-call": ["Raise or fold", "Spots where calling is often the weaker choice"],
  "pre-raise": ["Raise with a reason", "Spots where raising too often gets punished"], "pre-check": ["Use your option", "Big blind spots where checking misses value"],
  "facing-fold": ["Stop overfolding", "Facing bets after the flop: which hands have to continue"], "facing-call": ["Call with a plan", "Facing bets after the flop: which calls to give up"],
  "facing-raise": ["Raise with purpose", "Facing bets after the flop: when a raise beats a call"], "first-check": ["Find the bet", "Nobody has bet yet: spot the hands that should"],
  "first-raise": ["Find the check", "Nobody has bet yet: spot the hands that should wait"],
};

/** The table a drill needs when it is not one of six: that of the spot it comes from, or one that has such a seat. */
const seatsOf = (key, pos) => (key && readPreKey(key)?.players > 6 ? readPreKey(key).players : ["UTG1", "LJ"].includes(pos) ? 8 : null);

/**
 * Up to four drills for the biggest leaks, as specs for drills.js, most useful first. They are
 * proposals: check them with `validateSpec` before starting one. `wanted(leak)` leaves out what practice does not deal now.
 */
export function suggestDrills(a, wanted = () => true) {
  const out = [];
  const add = (spec) => {
    const clean = Object.fromEntries(Object.entries(spec).filter(([, v]) => v !== null && v !== undefined && v !== ""));
    const same = (x) => JSON.stringify([x.street, x.hero, x.hands, x.facing, x.spots]) === JSON.stringify([clean.street, clean.hero, clean.hands, clean.facing, clean.spots]);
    if (!out.some(same)) out.push(clean);
  };
  for (const l of a.leaks) {
    const f = l.focus;
    if (f.pot === "multi" || !wanted(l)) continue; // custom drills deal two players; these weaknesses have drills of their own
    const street = STREETS[f.street ?? 0].toLowerCase();
    const plan = f.act && PLAN[`${f.place}-${f.act}`];
    add({
      name: plan?.[0] || (l.id.startsWith("sizing") ? "Pick the right size" : l.title.slice(0, 40)),
      blurb: plan ? plan[1] + "." : "Made from your results: " + l.title[0].toLowerCase() + l.title.slice(1) + ".",
      street, seats: seatsOf(f.street === 0 && f.key, f.pos), hero: f.pos && [f.pos], hands: f.hands && [f.hands], spots: f.street === 0 && f.act && spotOf(f.key) ? [spotOf(f.key)] : null,
      facing: f.place === "facing" ? "bet" : f.place === "first" ? "check" : null,
    });
  }
  // Fill up with the weakest streets and seats, once there is something to go on.
  for (const s of a.byStreet.filter((x) => x.n >= MIN_GROUP).sort((x, y) => x.score - y.score)) add({ name: `More ${STREETS[s.id].toLowerCase()} practice`, blurb: `You score ${s.score} out of 100 on this street.`, street: STREETS[s.id].toLowerCase() });
  for (const p of a.byPosition.filter((x) => x.n >= MIN_GROUP)) add({ name: `Playing from ${p.name}`, blurb: `You score ${p.score} out of 100 from this seat.`, street: "preflop", seats: seatsOf(null, p.name), hero: [p.name] });
  return out.slice(0, 4);
}
