// The skill test: 60 hands, always made up the same way, and what they prove about the player. Pure functions; skill-deal.js finds the hands, skill-view.js shows them.
//
// Half of what makes a hand easy is that it looks like what it is. So there are two sorts of hand in here, told apart by the simple players of habits.js, who go by their own cards alone:
//   plain       every rule of thumb finds the right play. Who misses these does not have the basics yet.
//   deceiving   most rules of thumb are graded wrong: a good-looking hand that has to fold, a weak one that has to call, a bluff, a thin bet.
// Knowing the basics gets nearly all of the first and few of the second; what comes after the basics shows only in the second.
// Of each sort about as many want the player to stop (fold, check) as to go on (call, bet, raise), so doing always the same scores like a coin.
//
//   meta/skill-<uid>: {kind: "skill", v, start, end?, order: [slot], hands: [attempt + {slot}], open?: attempt without an answer, left?: true}
// Not in `sessions` on purpose: three hands in four are chosen to go wrong, so in Progress they would look like a bad week, also in versions of the app that do not
// know them. No average, streak, goal or weakness counts them (test/skill/apart.test.mjs).
import { sayings } from "./habits.js";
import { sum } from "./util.js";

/** The make-up of a test and what an answer means. A test is only compared with one of the same number. */
export const VERSION = 1;
export const PARTS = 5;
export const PART = 12;
export const LENGTH = PARTS * PART;

/** id: {street, drills to deal from, name, take: how many [plain stop, deceiving stop, plain go, deceiving go]} */
export const JOBS = {
  open: { street: 0, drills: ["open"], name: "Opening the pot", take: [1, 3, 1, 3] },
  // Against 2.5 bb, the only raise its answers were checked for, no fold that looks good is clear enough to grade: those come from the flop and turn instead.
  blind: { street: 0, drills: ["bb-defend"], name: "Big blind against a raise", take: [1, 0, 1, 3] },
  // The raiser's flop bet is hardly ever graded wrong, so only hands that must bet can be asked. That betting always gets these right is made up for by the turns and rivers.
  bet1: { street: 1, drills: ["cbet-ip"], name: "Betting the flop", take: [0, 0, 2, 0] },
  face1: { street: 1, drills: ["vs-cbet"], name: "Facing a flop bet", take: [1, 6, 1, 4] },
  bet2: { street: 2, drills: ["turn-barrel", "turn-probe"], name: "Betting the turn", take: [1, 2, 1, 3] },
  face2: { street: 2, drills: ["turn-defence"], name: "Facing a turn bet", take: [1, 4, 1, 3] },
  bet3: { street: 3, drills: ["river-bet"], name: "Betting the river", take: [1, 3, 1, 3] },
  face3: { street: 3, drills: ["river-call"], name: "Facing a river bet", take: [1, 4, 1, 3] },
};
export const isBet = (job) => /^bet/.test(job);
const shuffle = (l, random) => l.map((x) => [random(), x]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
const SORTS = [["stop", "plain"], ["stop", "hard"], ["go", "plain"], ["go", "hard"]];
/** A slot is "job stop|go plain|hard". */
export const readSlot = (s) => (([job, side, sort]) => ({ job, side, sort, street: JOBS[job].street }))(String(s).split(" "));

/** All slots of a test in an order of chance: every part has its share of each street and of each sort. */
export function layout(random = Math.random) {
  const all = Object.entries(JOBS).flatMap(([job, j]) => j.take.flatMap((n, i) => Array(n).fill([job, ...SORTS[i]].join(" "))));
  const mix = (l) => shuffle(l, random);
  // Dealt out like cards: first by sort, then by street, so that no part is all rivers or all plain hands.
  const parts = Array.from({ length: PARTS }, () => []);
  let k = 0;
  for (const sort of ["plain", "hard"]) for (const street of [0, 1, 2, 3]) for (const s of mix(all.filter((x) => readSlot(x).sort === sort && readSlot(x).street === street))) parts[k++ % PARTS].push(s);
  return parts.flatMap(mix);
}

/** What the simple players of habits.js do with a hand. kinds: what is on offer, raiser: did the player raise last before the flop. */
export const sightOf = ({ cards, board, kinds, raiser }) => {
  const T = { fold: "f", check: "x", call: "c", raise: "r" };
  const bet = kinds.includes("call") || (board.length > 0 && kinds.includes("fold"));
  return sayings({ street: Math.max(0, board.length - 2), hero: { cards, seat: 0 }, board, acts: kinds.map((k) => ({ t: T[k] })), toCall: +bet, raiser: !!raiser, view: { raises: +bet } }).map((x) => x.kind);
};
/** Which slot a hand fits, or null. look: {kinds, best, cost: by kind, -1 right, a share of the pot where wrong, null without a grade}, sight: what the simple players do. */
export function slotOf(job, { kinds, best, cost }, sight) {
  // Every answer has to have a grade: a test is no place for "too close to call".
  if (cost.some((x) => x === null)) return null;
  const at = (k) => cost[kinds.indexOf(k)];
  const stop = kinds.includes("fold") ? "fold" : "check";
  const side = at(stop) < 0 ? "stop" : "go";
  if ((side === "stop") !== (best === stop)) return null;
  const others = cost.filter((_, i) => kinds[i] !== stop);
  if (side === "stop" && others.some((x) => x < 0)) return null; // both are right: it tells nothing
  const wrong = sight.filter((k) => at(k) >= 0).length;
  // Before the flop hands that look good to most and still fold are too close to grade; what tempts one of the three is a temptation all the same.
  const sort = !wrong ? "plain" : 2 * wrong >= sight.length || (side === "stop" && !JOBS[job].street) ? "hard" : null;
  return sort && `${job} ${side} ${job === "bet1" ? "plain" : sort}`;
}

/* ---------- what the answers prove ---------- */

/** Where a true share lies nine times in ten, after `right` of `n` (Wilson). */
export function span(right, n, z = 1.645) {
  if (!n) return [0, 1];
  const p = right / n;
  const m = 1 + (z * z) / n;
  const [c, w] = [(p + (z * z) / (2 * n)) / m, (z / m) * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))];
  return [Math.max(0, c - w), Math.min(1, c + w)];
}
/**
 * The levels, by the share of deceiving hands a player gets right in the long run: up to `to`. They stand between the simulated players of test/skill/players.mjs: a rule of thumb
 * alone gets about 3 in 10, one who sees through a quarter, half and three quarters of the rest gets 5, 6.5 and 8. The words say what was seen here and nothing about money or other people.
 */
export const LEVELS = [
  { name: "Basics missing", least: "Too many plain hands went wrong to say that you have the basics.", best: "Even at best you miss many hands that are just what they look like." },
  { name: "Basics only", to: 0.42, least: "You get most hands right that are just what they look like.", best: "At best you go by how a hand looks, and here that is often wrong." },
  { name: "Past the basics", to: 0.6, least: "You have the plain hands, and see through some of those that fool people.", best: "At best you see through about half of the hands that fool people." },
  { name: "Solid", to: 0.78, least: "You mostly see what a hand is worth here, not just what it looks like.", best: "At best you see through most hands that fool people, and some still get you." },
  { name: "Strong on these spots", to: 1.01, least: "You get nearly all of them right, also the ones that fool most players.", best: "" },
];
/** With fewer plain hands right than this, in the long run, a player does not have the basics; below `sure` nothing above "Basics only" is claimed. `shown`: what a test has to prove for that, 15 of 16. */
const BASICS = { least: 0.65, sure: 0.8, shown: 0.75 };
const levelAt = (h) => LEVELS.findIndex((l) => h < l.to);

const kindAt = (h) => ({ f: "fold", x: "check", c: "call", b: "raise", r: "raise", a: "raise" })[String(h.acts?.[h.a] || "")[0]];
/** The answers of a test as they count: {job, street, side, sort, ok, did, went: did the player go on, lost: share of the pot or null, h}. One without a grade says nothing. */
export const answersOf = (t) => (t?.hands || []).filter((h) => h.slot && ["best", "good", "inaccuracy", "mistake", "blunder"].includes(h.g)).map((h) => {
  const did = kindAt(h);
  const ok = h.g === "best" || h.g === "good";
  return { ...readSlot(h.slot), ok, did, went: did !== "fold" && did !== "check", lost: ok ? 0 : h.s && h.pot > 0 && typeof h.l === "number" ? h.l / h.pot : null, h };
});
const tally = (l) => ({ n: l.length, right: l.filter((x) => x.ok).length });

/**
 * The level a test proves: {low, high: places in LEVELS, plain, hard: {n, right, from, to}, held: do missed plain hands hold the low end down} or null before enough is answered. The truth lies in low..high about nine times in ten.
 */
export function levelOf(list) {
  const of = (sort) => ((x) => ({ ...x, from: span(x.right, x.n)[0], to: span(x.right, x.n)[1] }))(tally(list.filter((x) => x.sort === sort)));
  const [plain, hard] = [of("plain"), of("hard")];
  if (plain.n < 12 || hard.n < 33) return null;
  const top = plain.to < BASICS.least ? 0 : plain.to < BASICS.sure ? 1 : LEVELS.length;
  // A few plain hands missed leave the basics open, but nobody without them gets most of the deceiving ones as well; who only does the opposite of the look misses the plain ones.
  const unsure = plain.from < BASICS.shown;
  const least = plain.from < BASICS.least ? +(hard.from >= LEVELS[2].to && plain.right / plain.n >= 0.75) : Math.min(unsure ? 1 : 9, levelAt(hard.from));
  return { low: Math.min(top, least), high: Math.min(top, levelAt(hard.to)), plain, hard, held: unsure };
}

/** One number for comparing two tests of the same player, with its variance. Shown to nobody. */
function sizeUp(list) {
  let [x, v] = [0, 0];
  for (const [sort, w] of [["plain", 0.4], ["hard", 0.6]]) {
    const { n, right } = tally(list.filter((y) => y.sort === sort));
    if (!n) return null;
    const p = (right + 1) / (n + 2);
    x += (w * right) / n;
    v += (w * w * p * (1 - p)) / n;
  }
  return { x, v };
}
/** Is a test better or worse than an earlier one by more than both can be off? "better" | "worse" | "same", or null where they cannot be compared. */
export function compare(now, before) {
  if (!now || !before || now.v !== before.v || !now.end || !before.end) return null;
  const [a, b] = [sizeUp(answersOf(now)), sizeUp(answersOf(before))];
  if (!a || !b) return null;
  const z = (a.x - b.x) / Math.sqrt(a.v + b.v);
  return z > 2 ? "better" : z < -2 ? "worse" : "same";
}

/** Two shares further apart than chance explains: standard errors between them. */
const apart = (a, b) => {
  if (!a.n || !b.n) return 0;
  const p = (a.right + b.right + 1) / (a.n + b.n + 2);
  return (a.right / a.n - b.right / b.n) / Math.sqrt(p * (1 - p) * (1 / a.n + 1 / b.n));
};
/** Kinds of thinking the deceiving hands ask for. `n` in a full test: 17, 16, 6, 5. */
export const KINDS = [
  { id: "letgo", name: "Folding hands that look good", has: (x) => !isBet(x.job) && x.side === "stop" },
  { id: "goon", name: "Playing on with hands that look weak", has: (x) => !isBet(x.job) && x.side === "go" },
  { id: "bet", name: "Betting hands that do not look like a bet", has: (x) => isBet(x.job) && x.side === "go" },
  { id: "hold", name: "Checking hands that look like a bet", has: (x) => isBet(x.job) && x.side === "stop" },
];
/** With fewer answers than this a share is shown as it is, and nothing is said about it. */
export const FEW = 10;
/** "yes", "no", or "open": is a share clearly high, clearly low, or cannot be told? */
export const verdictOf = ({ n, right }) => (n < FEW ? "few" : ((s) => (s[0] >= 0.55 ? "yes" : s[1] <= 0.6 ? "no" : "open"))(span(right, n, 1.28)));

/**
 * What stands out: {kinds: [{id, name, n, right, verdict}], streets: [{street, n, right}], jobs, weak: a street clearly behind the others or null, way: "calls" | "folds" | "bets" | "checks" | null}
 * `way` is said only where the player errs to one side by more than chance explains.
 */
export function findingsOf(list) {
  const hard = list.filter((x) => x.sort === "hard");
  const kinds = KINDS.map((k) => ({ id: k.id, name: k.name, ...tally(hard.filter(k.has)) })).map((k) => ({ ...k, verdict: verdictOf(k) }));
  const streets = [0, 1, 2, 3].map((street) => ({ street, ...tally(list.filter((x) => x.street === street)) }));
  const jobs = Object.keys(JOBS).map((job) => ({ job, name: JOBS[job].name, ...tally(list.filter((x) => x.job === job)) }));
  // Four streets are looked at, and each has the same share of deceiving hands but the flop, so those are compared.
  const at = streets.map(({ street }) => ({ street, z: apart(tally(hard.filter((x) => x.street !== street)), tally(hard.filter((x) => x.street === street))) })).sort((a, b) => b.z - a.z)[0];
  const lean = (f) => ((l) => apart(tally(l.filter((x) => x.side === "go")), tally(l.filter((x) => x.side === "stop"))))(list.filter(f));
  const [facing, betting] = [lean((x) => x.job !== "open" && !isBet(x.job)), lean((x) => isBet(x.job))];
  const ways = [["calls", facing], ["folds", -facing], ["bets", betting], ["checks", -betting]].filter(([, z]) => z > 2.4).sort((a, b) => b[1] - a[1]);
  return { kinds, streets, jobs, weak: at.z > 2.6 ? at.street : null, way: ways[0]?.[0] || null };
}
/** The one thing to do next: {job, drill, n, missed, sure: is it more than the most misses of eight small numbers}, or null when next to nothing went wrong. */
export function nextStep(list, found = findingsOf(list)) {
  const fits = { calls: (x) => !isBet(x.job) && x.side === "stop", folds: (x) => !isBet(x.job) && x.side === "go", bets: (x) => isBet(x.job) && x.side === "stop", checks: (x) => isBet(x.job) && x.side === "go" }[found.way];
  const of = (l) => Object.keys(JOBS).map((job) => {
    const own = l.filter((x) => x.job === job);
    const missed = own.filter((x) => !x.ok);
    // Three answers more, as the player answers elsewhere, keep one unlucky hand from naming a drill.
    const usual = l.filter((x) => !x.ok).length / Math.max(1, l.length);
    return { job, n: own.length, missed: missed.length, rate: (missed.length + 3 * usual) / (own.length + 3), lost: sum(missed.map((x) => x.lost ?? 0.05)) };
  }).filter((x) => x.missed).sort((a, b) => b.rate - a.rate || b.lost - a.lost)[0];
  if (list.filter((x) => !x.ok).length < 3) return null;
  const x = (fits && of(list.filter((y) => y.job !== "open" && fits(y)))) || of(list);
  return x && { job: x.job, drill: JOBS[x.job].drills[0], n: x.n, missed: x.missed, sure: !!fits };
}
/** The mistakes that cost most, dearest first. Those before the flop have no price and come last. */
export const dearest = (list, most = 5) => list.filter((x) => !x.ok).sort((a, b) => (b.lost ?? -1) - (a.lost ?? -1) || (a.h.t || 0) - (b.h.t || 0)).slice(0, most);

/* ---------- a test as it is kept ---------- */

export const isTest = (d) => d?.kind === "skill" && Array.isArray(d.order) && Array.isArray(d.hands);
/** The places of `order` that are done: answered, or without a hand to deal. */
const doneIn = (t) => new Set([...t.hands.map((x) => x.q), ...(t.none || [])]);
/** The part a test is in, from 0, and the places of it that are still to come: {part, left: [place]}; part is PARTS when all is done. */
export function standing(t) {
  const done = doneIn(t);
  for (let part = 0; part < PARTS; part++) {
    const left = t.order.map((_, i) => i).filter((i) => Math.floor(i / PART) === part && !done.has(i));
    if (left.length) return { part, left };
  }
  return { part: PARTS, left: [] };
}
/** The answers of one part. */
export const partOf = (t, part) => t.hands.filter((x) => Math.floor(x.q / PART) === part);
/** Finished tests, newest first, and the one that is under way, from the stored documents. */
export function testsOf(docs) {
  const all = docs.filter(isTest).sort((a, b) => b.start - a.start);
  return { done: all.filter((t) => t.end).sort((a, b) => b.end - a.end), open: all.find((t) => !t.end && !t.left && t.v === VERSION) || null };
}
