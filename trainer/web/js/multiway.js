// Practice with three or more players: drills dealt from the stored multiway pots, and what is said about an answer.
// drills.js adds MULTI_DRILLS to its list and hands keys that begin with "mw|" to replayMulti and similarMulti.
//
// Key: "mw|btn-sb-bb-Kd8c5h|0.1.2", the pot and the place in it (multiway-lib.js). "0.0.0.0~2s.1" goes on after a street solved on
// this device (multiway-solve.js); such streets are dealt and graded only once they are `settled`.
// A decision carries `multi`, with
// everything the shared screens would otherwise read from a heads-up `view`; and `limits`, the loss in bb under which
// an action cannot be told from the best one with this solution (DOUBT in multiway-lib.js). model.js calls such an answer uncertain.
import { h, fill, bb, clamp, draw, pct, pick, sum } from "./util.js";
import { CLASS, COMBOS, className, classOf, combo, deckWithout, name, read } from "./cards.js";
import { actColor, actLabel, AGAIN, counts, grade, isAggro, kindOf as playOf, price, rival } from "./model.js";
import { told } from "./told.js";
import { sayings } from "./habits.js";
import { MARK_SAY, NO_MARK, howExact } from "./how-exact.js";
import { hintMulti } from "./hints-multi.js";
import { and, betShare, byKind, CROWD_DRILLS, doubtOf, exactness, foldShare, gradedStreets, history, judge, kindNames, kindOf, makeup, multiIndex, NUMBERS, openPot, seatsAt, turnSay } from "./multiway-lib.js";
import { canGoOn, goOn, placeAt, solveStreet } from "./multiway-solve.js";
import { mixFill, rangeGrid } from "./grid.js";
import { another, KIND, against, closest, ends, raisers, scene, side } from "./multiway-read.js";

export { against, closest, ends, scene, side };

let POTS = [];
let listed = false;
// Comparison pots with two players belong to the lessons and to Study, not here.
/** The list itself, however long it takes. */
export const pots = multiIndex().then((l) => ((POTS = l.filter((x) => x.live > 2)), (listed = true)));
/** Resolves once it is known which pots there are. Loading this module does not wait for it. After 6 seconds there are none until the list comes. */
export const potsIn = Promise.race([pots, new Promise((r) => setTimeout(r, 6000))]).catch(() => {}).then(() => (listed = true));

const mainOf = (q) => q.indexOf(Math.max(...q));
const cardsText = (cs) => [...cs].sort((a, b) => b - a).map(name).join("");
const two = (x) => (Math.abs(x) < 0.005 ? "0" : x.toFixed(2).replace("-", "\u2212"));
const lower = (t) => t[0].toLowerCase() + t.slice(1);
const cap = (t) => t[0].toUpperCase() + t.slice(1);
const STREET = ["", "flop", "turn", "river"];
/**
 * How many times its limit an action must lose on a turn or river before the text calls the gap real. Against solves with six times the work, up to
 * 6% of the losses called real on one river cost nothing, all of them less than twice the limit (at most 1.9 times).
 */
const SURE = 2;
const ING = { f: "folding", x: "checking", c: "calling", b: "betting", r: "raising" };

/* ---------- dealing ---------- */

/** Values too shaky, or at odds with how often the solver takes the action, are not fit to grade by. */
export function sound(v, x) {
  const limits = x.ev.map((_, i) => v.margin(x, i));
  const top = Math.max(...x.ev);
  if (limits.some((l, i) => !Number.isFinite(l) && x.freq[i] > 0.02)) return false;
  return x.freq.every((f, i) => f < 0.15 || top - x.ev[i] <= limits[i]) && limits.every((l) => l < 0.25 * v.pot || !Number.isFinite(l));
}
/** How clear a decision is: 0 obvious, 1 clear, 2 near the line. */
function hardness(v, x) {
  const best = {};
  v.acts.forEach((a, i) => (best[KIND(a)] = Math.max(best[KIND(a)] ?? -1e9, x.ev[i])));
  const [a, b] = Object.values(best).sort((p, q) => q - p);
  const gap = b === undefined ? 1 : (a - b) / v.pot;
  return gap > 0.35 ? 0 : gap > 0.12 ? 1 : 2;
}
const LEVELS = { 1: [0.5, 1, 0.5], 2: [0.2, 1, 0.8], 3: [0.07, 0.8, 1] };
/** Can an answer be graded, whatever the player does: does the best kind of action beat every other by more than the solution can be off? */
export const gradable = (v, x) => {
  // Each size of a bet has a limit of its own, and the play as a whole goes by the widest of them. Between the two both sizes were a mistake and betting was "right".
  const own = x.ev.map((_, i) => v.margin(x, i));
  const limits = own.map((_, i) => Math.max(...own.filter((_, j) => playOf(v.acts[j]) === playOf(v.acts[i]))));
  return rival({ acts: v.acts, ev: x.ev, limits, open: v.open }, x.ev.indexOf(Math.max(...x.ev))) < 0;
};

/** Every decision of a pot that a plan can use, with how often it comes up. `only` looks at one street. */
function places(pot, plan, only) {
  const out = [];
  for (const s of pot.streets) if (only === undefined ? !s.live : s.k === only) for (const x of s.nodes) {
    const st = s.cards.length - 2;
    if (plan.street && !plan.street.includes(st)) continue;
    if (x.in.reduce((t, q) => t + q, 0) < 3 || x.acts.length < 2 || x.odds < 0.01) continue;
    const v = pot.node(s.k, x.s)?.priced();
    if (!v || v.doubt === null || v.veiled) continue; // a turn that is not shown is not asked about either
    const { ups, called } = scene(v);
    if (plan.facing === "check" && ups) continue;
    if (plan.facing === "bet" && ups !== 1) continue;
    if (plan.facing === "crowd" && !(ups === 1 && called)) continue;
    // Turns and rivers are solved better than flops, so they come up more often.
    // A place after an action the solver hardly ever takes teaches little, and its answers are rough.
    if (v.path.some((i, j) => pot.node(s.k, v.path.slice(0, j)).mix[i] < 0.04)) continue;
    out.push({ v, w: Math.sqrt(x.odds) * (st === 1 ? 0.6 : 1) });
  }
  return out;
}

/** Said where a plan has nothing left that can be graded. */
export const NOTHING = "Nothing in this drill can be graded right now, so it deals no hands.";
const bare = new WeakMap(); // plan -> pots in which no place to grade was found, whatever the list says
/** The stored pots (entries of the list) in which a plan has something to grade, by the table DOUBT. */
const potsFor = (plan) => POTS.filter((x) => (!plan.kind || x.kind === plan.kind) && !bare.get(plan)?.has(x.id)
  && gradedStreets({ ...plan, kind: x.kind }, { saw: [x.live] }).some((s) => x.streets.some(([b]) => b.length / 2 - 2 === s)));

/* Turns and rivers solved here while the player thinks about something else: [{pot, k, left: deals still to be made from it}]. */
const fresh = [];
const AHEAD = 4; // streets kept ready
/* Spots dealt from such a street and not answered yet: [{d, pot, k}]. A turn they come from gets better while the player thinks, and while the
   hand is played up to the decision. The answer is graded by the best solution there is at that moment (`latest`), and that grade stays. */
const open = [];
let now = null; // the turn being gone on with: {pot, k, stop}
const wanted = (x) => [...open, ...fresh].some((y) => y.pot === x.pot && y.k === x.k);
/** Before an answer is graded: take the better solution, if there is one by now, and give up what only this spot needed. */
function latest(d) {
  const i = open.findIndex((x) => x.d === d);
  if (i >= 0) open.splice(i, 1);
  if (now && !wanted(now)) now.stop.abort();
  const old = d.multi.node;
  const v = old.from.place(old.key)?.priced();
  const x = v && v.data !== old.data && v.at(combo(...d.hero.cards));
  if (!x || v.acts.some((a, j) => a.t !== d.acts[j]?.t || a.to !== d.acts[j].to) || v.acts.length !== d.acts.length) return;
  Object.assign(d, { freq: x.freq, ev: x.ev, limits: x.ev.map((_, j) => v.margin(x, j)), usual: v.usual(x), open: v.open, multi: voice(d, v, x) });
}
/** The turn that is worth more work now: that of the next spot, then the one just solved, then any that is still to be dealt from. */
function better() {
  const can = (x) => x && canGoOn(x.pot, x.k);
  return open.find(can) || (fresh.length > 1 && can(fresh.at(-1)) && fresh.at(-1)) || (fresh.length >= AHEAD && fresh.find(can)) || null;
}
const feeds = new WeakSet();
let rough = 0; // turns in a row that did not settle in time; after two this device solves rivers only
/** What follows the flop most often with three or more players left, where it can be graded once it is solved, as [street, path, weight], from streets already solved. */
function onward(pot, want) {
  const out = [];
  for (const s of pot.streets) {
    if (s.cards.length > 4 || s.settled === false || !want.includes(s.cards.length - 1)) continue;
    for (const x of s.nodes) x.acts.forEach((a, i) => {
      const w = x.odds * x.mix[i];
      if (w < 0.03 || a.t === "b" || a.t === "r") return;
      const e = pot.ending(s.k, [...x.s, i]);
      if (e && e.who.length > 2 && doubtOf(s.cards.length - 1, e.who.length, true, pot.kind) !== null && e.who.filter((q) => e.stacks[q] > 0.005).length > 2) out.push([s.k, [...x.s, i], w]);
    });
  }
  return out;
}
/** Solve one more turn or river for practice. False when there are enough, or nothing can be solved here. */
export async function stockMulti(d, { signal } = {}) {
  const streets = d.plan.street && gradedStreets(d.plan, { here: true }).filter((x) => x > 1);
  if (!streets?.length || typeof Worker !== "function") return false;
  if (signal && !feeds.has(signal)) {
    feeds.add(signal);
    signal.addEventListener("abort", () => (open.length = 0), { once: true }); // a run that is over leaves its spots unanswered
  }
  await potsIn;
  const more = fresh.length ? better() : null;
  if (more) {
    now = { ...more, stop: new AbortController() };
    const quit = () => now?.stop.abort();
    signal?.addEventListener("abort", quit, { once: true });
    try {
      await goOn(more.pot, more.k, { signal: now.stop.signal, lane: "back" });
    } catch (e) {
      if (signal?.aborted || !e.stopped) throw e;
    } finally {
      signal?.removeEventListener("abort", quit);
      now = null;
    }
    return true;
  }
  if (fresh.length >= AHEAD) return false;
  const pots = POTS.filter((x) => !x.marks && (!d.plan.kind || x.kind === d.plan.kind));
  if (!pots.length) return false;
  for (let go = 0; go < 6; go++) {
    // A street just solved is gone on from half the time: its river takes seconds.
    const pot = Math.random() < 0.5 && fresh.length ? pick(fresh).pot : await openPot(pick(pots).id, { fresh: true });
    const list = onward(pot, rough > 1 ? [3] : streets);
    if (!list.length) continue;
    // Rivers come first while nothing is ready, since a turn takes much longer.
    const quick = fresh.length ? list : list.filter(([k]) => pot.streets[k].cards.length > 3);
    const from = quick.length ? quick : list;
    const [k, path] = from[draw(from.map((x) => x[2]))];
    const card = pick(deckWithout(pot.streets[k].cards));
    if (pot.live(k, path, card) !== undefined) continue;
    const turn = pot.streets[k].cards.length === 3;
    const n = await solveStreet(pot, k, path, card, { signal, lane: "back", spare: true, ms: turn ? 120000 : 30000 });
    if (turn) rough = pot.streets[n].settled ? 0 : rough + 1;
    if (pot.streets[n].settled) fresh.push({ pot, k: n, left: 3 });
    return true;
  }
  return false;
}

/* ---------- Hard: hands that simple rules get wrong ---------- */

/**
 * What Hard deals after a bet (`face`), before one (`first`), and on the flops where only big mistakes are marked (`marked`): [right play, share, how much of it from hands that
 * most of the habits get wrong]. On the marked flops nothing is right, so there it is the play that is marked: "f", "c" (a raise not) or "cr". The other hands fool at least one habit, never none.
 * The shares are such that no single play does well: too many folds, and who always folds is right. Before a bet hardly a hand fools most of the habits (15 in all the pots): those come first, and Endless on Hard leaves that drill out (`thin`).
 * Measured by test/multiway/hard-players.mjs, the targets are in bot/eval/HARD-MULTI.md.
 */
const HARD = {
  face: [["fold", 0.4, 0.85], ["call", 0.35, 0.1], ["raise", 0.25, 0.8]],
  first: [["check", 0.58, 0.1], ["raise", 0.42, 0.4]],
  marked: [["f", 0.45, 0.1], ["cr", 0.4, 0.85], ["c", 0.15, 0.85]],
};
const FIRST = 0.15; // how often there is no bet yet, in drills that have both
const books = new WeakMap(); // the data of a street -> {place: its hands}
/** The hands of one place that can be graded and fool at least one habit: [{c, x, right, most, cost}]. `cost`: 0 to 1, how badly the wrong plays are marked. */
function bookOf(v) {
  const at = books.get(v.data) || books.set(v.data, new Map()).get(v.data);
  if (at.has(v.key)) return at.get(v.key);
  const out = [];
  const reach = v.reach[v.p];
  const top = reach.reduce((a, b) => Math.max(a, b), 0);
  let base = null;
  for (const [c, x] of v.hands) {
    if (!(reach[c] > top * 0.1) || (v.marked ? !x.marks.length : !sound(v, x) || !gradable(v, x))) continue;
    const cards = [...COMBOS[c]].reverse();
    base ||= decision(v, cards);
    const d = { ...base, hero: { ...base.hero, cards }, freq: x.freq, ...(v.marked ? { marks: x.marks } : { ev: x.ev, limits: x.ev.map((_, i) => v.margin(x, i)) }) };
    const score = {}; // by kind of play, null without a grade
    d.acts.forEach((a, i) => { const g = grade(d, i, { simple: true }); score[playOf(a)] ??= counts(g) ? g.score : null; });
    const say = sayings(d);
    const fooled = say.filter((y) => score[y.kind] !== null && score[y.kind] < 100).length;
    if (!fooled) continue;
    const bad = Object.values(score).filter((y) => y !== null && y < 100);
    const right = !v.marked ? playOf(d.acts[mainOf(x.ev)]) : score.fold !== null ? (score.call !== null ? "" : "f") : score.call === null ? "" : score.raise !== null && score.raise !== undefined ? "cr" : "c";
    if (right) out.push({ c, x, right, most: 2 * fooled >= say.length, cost: 1 - sum(bad) / bad.length / 100 });
  }
  at.set(v.key, out);
  return out;
}
/** The same list in a random order, a likelier one further in front. */
const shuffled = (l, w = () => 1) => l.map((x) => [x, -Math.log(1 - Math.random()) / Math.max(w(x), 1e-9)]).sort((a, b) => a[1] - b[1]).map((x) => x[0]);
/** Fails with this once the hands of a kind are used up: to go on with the other kinds alone would give the answer away. `again`: they can be gone through once more. */
const spent = () => Object.assign(new Error("You have had the hard hands with several players that we have for this. More come up in other drills, or choose Adapts for every kind of hand."), { spent: true, again: true });

async function dealHard(d, opt) {
  await potsIn;
  const marked = !!d.marked;
  const mine = shuffled(marked ? POTS.filter((x) => x.marks) : potsFor(d.plan));
  const own = marked ? [] : shuffled(fresh.filter((x) => POTS.some((y) => y.id === x.pot.id && (!d.plan.kind || y.kind === d.plan.kind)) && places(x.pot, d.plan, x.k).length));
  if (!mine.length && !own.length) throw new Error(marked ? "The solved pots for this drill are not available yet." : NOTHING);
  const had = opt.back ? new Set([...(opt.avoid || [])].slice(-60)) : opt.avoid;
  const side = marked ? "marked" : d.plan.facing === "check" ? "first" : d.plan.facing ? "face" : Math.random() < FIRST ? "first" : "face";
  const [right, , hard] = HARD[side][draw(HARD[side].map((x) => x[1]))];
  const most = Math.random() < hard;
  // Streets solved here come first most of the time, as in deal(): they are new.
  const from = mine.map((x) => ({ id: x.id }));
  own.forEach((x) => (Math.random() < 0.7 ? from.unshift({ live: x }) : from.push({ live: x })));
  let [failed, seen] = [null, false];
  for (const want of [most, !most]) for (const { id, live } of from) {
    if (opt.signal?.aborted) throw new Error("cancelled");
    const pot = live?.pot || (await openPot(id).catch((e) => void (failed = e)));
    if (!pot) continue;
    const list = (marked ? pot.streets[0].nodes.map((x) => ({ v: pot.node(0, x.s), w: Math.sqrt(x.odds) })).filter(({ v }) => !v.path.some((i, j) => pot.node(0, v.path.slice(0, j)).mix[i] < 0.04)) : places(pot, d.plan, live?.k))
      .filter(({ v }) => (side === "first") === !(v.toCall > 0));
    for (const { v } of shuffled(list, (x) => x.w * (opt.pos?.[x.v.name] ?? 1))) {
      seen = true;
      const key = `mw|${pot.id}|${v.key}`;
      const l = bookOf(v).filter((x) => x.right === right && x.most === want && !had?.has(`${key}:${cardsText(COMBOS[x.c])}`));
      if (!l.length) continue;
      // A hand comes as often as it is held here, and more often where the wrong play costs more.
      const x = l[draw(l.map((y) => v.reach[v.p][y.c] * y.cost ** 2))];
      if (live && --live.left <= 0) fresh.splice(fresh.indexOf(live), 1);
      const got = decision(v, [...COMBOS[x.c]].reverse(), { drill: d.id, picked: true, ...(!marked && { hard: hardness(v, x.x) }) });
      if (live) open.push({ d: got, pot, k: v.k });
      return got;
    }
  }
  if (failed) throw failed; // a pot that did not load may have some
  if (!seen) throw new Error(NOTHING);
  throw spent();
}

async function deal(d, opt = {}) {
  if (opt.hard && !opt.tells && !d.hands) return dealHard(d, opt);
  await potsIn;
  const mine = POTS.filter((x) => !d.plan.kind || x.kind === d.plan.kind);
  if (!mine.length) throw new Error("The solved pots for this drill are not available yet.");
  const lv = LEVELS[clamp(Math.round(opt.level || 2), 1, 3)];
  for (let go = 0; go < (opt.weak ? 60 : 24); go++) {
    if (opt.signal?.aborted) throw new Error("cancelled");
    const pots = potsFor(d.plan);
    const own = fresh.filter((x) => mine.some((y) => y.id === x.pot.id) && places(x.pot, d.plan, x.k).length);
    if (!own.length && !pots.length) throw new Error(NOTHING);
    const live = own.length && (!pots.length || Math.random() < 0.7) ? pick(own) : null;
    const pot = live?.pot || (await openPot(pick(pots).id));
    const list = places(pot, d.plan, live?.k);
    if (!list.length) {
      if (!live) bare.set(d.plan, (bare.get(d.plan) || new Set()).add(pot.id));
      continue;
    }
    const { v } = list[draw(list.map((x) => x.w * (opt.pos?.[x.v.name] ?? 1)))];
    const key = `mw|${pot.id}|${v.key}`;
    const reach = v.reach[v.p];
    const top = reach.reduce((a, b) => Math.max(a, b), 0);
    const hands = [...v.hands].filter(([c, x]) => reach[c] > top * 0.1 && sound(v, x) && (!d.hands || d.hands(c, v)) && !opt.avoid?.has(`${key}:${cardsText(COMBOS[c])}`));
    // Only hands with an answer: one that is "Uncertain" teaches nothing.
    const from = hands.filter(([, x]) => gradable(v, x));
    if (from.length < (go < 12 ? 6 : 1)) continue; // look for a place with more of them first
    const hard = from.map(([, x]) => hardness(v, x));
    // `opt.tells` asks by the answer a hand would leave behind (retest.js).
    const want = ([c, x]) => (opt.tells ? opt.tells({ s: v.street, k: key, n: v.from.title, p: v.name, b: v.board, c: [...COMBOS[c]], x: v.acts, f: x.freq.map((q) => 100 * q), e: x.ev, pot: v.pot, ac: Math.max(...x.ev.map((_, i) => v.margin(x, i))) / v.pot }) : 1);
    const w = from.map((y, i) => reach[y[0]] * lv[hard[i]] * want(y));
    if (!sum(w)) continue;
    // Clear hands are mostly folds and checks. The rarer answers come up more often than in play, or the same button would do every time.
    const right = from.map(([, x]) => KIND(v.acts[x.ev.indexOf(Math.max(...x.ev))]));
    const of = {};
    right.forEach((k, i) => (of[k] = (of[k] || 0) + w[i]));
    // Not so when weak hands are asked for (`tuned` in drills.js): a place and a hand are drawn as ever and any other hand is put back, so each answer is right as often as the solver has it.
    const j = draw(w.map((x, i) => (opt.weak ? x : x / Math.sqrt(of[right[i]] || 1))));
    if (opt.weak && go < 50 && read(COMBOS[from[j][0]], v.board).group > 1) continue;
    if (live && --live.left <= 0) fresh.splice(fresh.indexOf(live), 1);
    const got = decision(v, [...COMBOS[from[j][0]]].reverse(), { drill: d.id, hard: hard[j] });
    if (live) open.push({ d: got, pot, k: v.k });
    return got;
  }
  throw new Error("No spot came up. Try again.");
}

/**
 * The drill on the flops where big mistakes are marked. A hand is dealt only where at least one play has a mark, and after a bet: before one hardly any
 * play is marked. What is marked decides how often a hand comes, so that folding is the mistake about as often as going on is. `hands` as in deal().
 */
async function dealMarked(d, opt = {}) {
  if (opt.hard && !d.hands) return dealHard({ ...d, marked: true }, opt);
  await potsIn;
  const mine = POTS.filter((x) => x.marks);
  if (!mine.length) throw new Error("The solved pots for this drill are not available yet.");
  for (let go = 0; go < 40; go++) {
    if (opt.signal?.aborted) throw new Error("cancelled");
    const pot = await openPot(pick(mine).id);
    const list = pot.streets[0].nodes.map((x) => ({ v: pot.node(0, x.s), w: Math.sqrt(x.odds) })).filter(({ v }) => v.toCall > 0 && !v.path.some((i, j) => pot.node(0, v.path.slice(0, j)).mix[i] < 0.04));
    if (!list.length) continue;
    const { v } = list[draw(list.map((x) => x.w * (opt.pos?.[x.v.name] ?? 1)))];
    const reach = v.reach[v.p];
    const top = reach.reduce((a, b) => Math.max(a, b), 0);
    const key = `mw|${pot.id}|${v.key}`;
    // By what the marks tell: folding is wrong, calling is wrong, or only raising is.
    const want = Math.random();
    const kind = want < 0.45 ? "f" : want < 0.9 ? "c" : "r";
    const tells = (x) => { const l = x.marks.map((i) => v.acts[i].t); return l.includes("f") ? (l.includes("c") ? "" : "f") : l.includes("c") ? "c" : l.length ? "r" : ""; };
    const from = [...v.hands].filter(([c, x]) => reach[c] > top * 0.1 && tells(x) === kind && (!d.hands || d.hands(c, v)) && !opt.avoid?.has(`${key}:${cardsText(COMBOS[c])}`));
    if (from.length < (go < 12 ? 6 : 1)) continue;
    return decision(v, [...COMBOS[from[draw(from.map(([c]) => reach[c]))][0]]].reverse(), { drill: d.id });
  }
  throw new Error("No spot came up. Try again.");
}

/** A decision (model.js) from a place in a stored pot. */
export function decision(at, cards, extra = {}) {
  const v = at.priced();
  if (v?.veiled) throw Object.assign(new Error(turnSay(v)), { ungraded: true });
  const x = v?.at(combo(...cards));
  if (!x) throw new Error("This hand no longer comes this way in the stored solution.");
  const key = `mw|${v.from.id}|${v.key}`;
  const d = {
    kind: "postflop", key, street: v.street, board: v.board, pot: v.pot, toCall: Math.min(v.toCall, v.stacks[v.p]),
    title: v.from.title, seats: seatsAt(v), hero: { seat: v.from.seats[v.p], cards }, history: history(v.from, v.k, v.path),
    acts: v.acts, freq: x.freq, ev: v.marked ? null : x.ev, limits: x.ev.map((_, i) => v.margin(x, i)), ...((v.ownDoubt || x.wide) && { usual: v.usual(x) }), ...(x.wide && v.doubt !== null && { again: x.wide }), ...(v.open.length && { open: v.open }), eq: null, sig: `${key}:${cardsText(cards)}`,
    // Only mistakes can be marked, so an average over such answers would say nothing fair about the player: they are not kept (`rough`).
    ...(v.marked && { marks: x.marks, rough: true }), ...extra,
  };
  d.multi = voice(d, v, x);
  return d;
}
/** What the shared screens ask a decision with several players for. */
export const voice = (d, v, x) => ({ node: v, hand: x, why: (i) => why(d, i), hint: () => hintMulti(d), facts: () => facts(d), panel: () => panel(d), exact: () => exactness(v), flips: () => null, latest: () => latest(d) });

export async function replayMulti(a, how = {}) {
  const [, id, place] = String(a.k).split("|");
  if (!(await multiIndex()).some((x) => x.id === id)) throw new Error("The pot of this hand is no longer in the library.");
  const pot = await openPot(id);
  const v = pot.place(place) || (String(place).includes("~") ? await placeAt(pot, place, { signal: how.signal, onProgress: how.onProgress, lane: how.background ? "back" : "front" }) : null);
  if (!v || !v.at(combo(...a.c))) throw new Error("This pot has been solved again since, and this hand no longer comes this way.");
  const was = a.acts?.map((t) => t.replace("!", ""));
  if (was && was.join() !== v.acts.map((x) => x.t + (x.to ?? "")).join()) throw new Error("This pot has been solved again since, with other bet sizes.");
  return decision(v, a.c, { drill: a.d });
}
/** The same kind of hand in the same kind of place, on another board when there is one. */
export async function similarMulti(a, opt = {}) {
  const was = await replayMulti(a, { background: true, signal: opt.signal });
  const v = was.multi.node;
  const kind = kindOf(combo(...a.c), v.board);
  if (v.marked) return dealMarked({ id: a.d, hands: (c, n) => kindOf(c, n.board) === kind }, opt).catch((e) => {
    if (opt.signal?.aborted) throw e;
    return was;
  });
  if (v.doubt === null) throw Object.assign(new Error("Spots like this one are not graded, so there is none to play."), { ungraded: true });
  const s = scene(v);
  const plan = { street: [v.street], facing: !s.ups ? "check" : s.called ? "crowd" : "bet", kind: v.from.kind };
  const d = MULTI_DRILLS.find((x) => x.id === a.d);
  return deal({ id: a.d, plan: s.ups > 1 ? d?.plan || plan : plan, hands: (c, n) => kindOf(c, n.board) === kind }, opt).catch((e) => {
    if (opt.signal?.aborted) throw e;
    return was;
  });
}

const rounds = new WeakMap(); // the questions asked in a round: its pots
/**
 * A question for the proof of a lesson (nextQuestion in lesson-spots.js): a hand whose best kind of action beats every other
 * kind by more than the solution can be off. `want` lists the kinds of answer, least asked first. The size of a bet is not asked.
 */
export async function askMulti(plan, { used, want, rnd }) {
  await potsIn;
  const up = (a) => (isAggro(a) ? "up" : a.t);
  const found = [];
  // A round keeps to a few pots, so that a phone does not fetch the whole library for eight questions.
  if (!rounds.has(used)) rounds.set(used, potsFor(plan).map((e) => [rnd(), e]).sort((a, b) => a[0] - b[0]).slice(0, 5).map((x) => x[1]));
  for (const e of rounds.get(used)) {
    const pot = await openPot(e.id);
    for (const { v } of places(pot, plan)) for (const [c, x] of v.hands) {
      if (v.reach[v.p][c] < 0.1 || !sound(v, x) || (plan.kinds && !plan.kinds.includes(kindOf(c, v.board)))) continue;
      const top = x.ev.indexOf(Math.max(...x.ev));
      const kind = up(v.acts[top]);
      const clear = v.acts.every((a, i) => up(a) === kind || x.ev[top] - x.ev[i] > v.margin(x, i));
      const often = v.acts.reduce((t, a, i) => t + (up(a) === kind ? x.freq[i] : 0), 0);
      const id = `${pot.id}|${v.key}|${CLASS[c]}`;
      if (clear && often > 0.85 && !used.has(id)) found.push({ v, c, kind, id, often });
    }
  }
  const kind = want.find((k) => found.some((x) => x.kind === k));
  if (!kind) return null;
  const any = (l) => l[Math.floor(rnd() * l.length)];
  const mine = found.filter((x) => x.kind === kind);
  const at = any([...new Set(mine.map((x) => x.v))]); // a place first, then a hand, so that big ranges do not crowd out the rest
  const q = any(mine.filter((x) => x.v === at));
  const d = decision(q.v, [...COMBOS[q.c]].reverse());
  const line = d.history.slice(d.history.findLastIndex((t) => /^(Flop|Turn|River) /.test(t)) + 1);
  const verb = { up: d.toCall ? "raises" : "bets", f: "folds", x: "checks", c: "calls" }[kind];
  return {
    d, id: q.id, kind, acts: d.acts, freq: d.freq,
    say: `${d.title}. ${line.length ? line.join(", ") : `${q.v.name} acts first`}. ${q.v.name} to act${q.v.behind.length ? `, with ${names(d, q.v.behind)} still behind` : ""}.`,
    answer(i) {
      const j = judge(d.ev, d.limits, i);
      const right = up(d.acts[i]) === kind;
      return { right, why: `With ${read(d.hero.cards, d.board).label} the solver ${verb} ${pct(q.often)} of the time.${right ? "" : ` ${cap(ING[d.acts[i].t])} gives up ${two(j.loss)} bb in a pot of ${bb(d.pot)}, clearly more than this solution can be off.`}` };
    },
  };
}

/* ---------- the drills ---------- */

/**
 * The streets a drill deals: those of its plan that are graded, stored or solved here. Everything about a drill that depends on the table
 * DOUBT is asked for when it is needed, so a line that is closed there takes its spots, its words or the whole drill away.
 */
const streetsOf = (id) => {
  const plan = CROWD_DRILLS[id];
  const [kept, here] = [gradedStreets(plan), gradedStreets(plan, { here: true })];
  return [1, 2, 3].filter((s) => kept.includes(s) || here.includes(s));
};
const plural = (l) => and(l.map((s) => `${STREET[s]}s`));
/** "Turns and rivers only: flops are not graded." */
const only = (id) => {
  const has = streetsOf(id);
  const out = (CROWD_DRILLS[id].street || [1, 2, 3]).filter((s) => !has.includes(s));
  return has.length && out.length ? ` ${cap(plural(has))} only: ${plural(out)} are not graded.` : "";
};
const make = (id, nm, weight, blurb) => {
  const plan = Object.defineProperty({ ...CROWD_DRILLS[id] }, "street", { get: () => streetsOf(id), enumerable: true });
  const has = () => potsFor(plan).length > 0;
  return Object.defineProperties({ id, group: "Multiway pots", weight, plan, multi: true, make: (opt) => deal({ id, plan }, opt) }, {
    name: { get: () => (typeof nm === "function" ? nm() : nm), enumerable: true },
    street: { get: () => streetsOf(id)[0] ?? 1, enumerable: true },
    blurb: { get: () => blurb + only(id), enumerable: true },
    // Before the list is here it counts as available if the table lets it, but nothing can be dealt at once.
    available: { get: () => (listed ? has() : gradedStreets(CROWD_DRILLS[id]).length > 0), enumerable: true },
    quick: { get: has, enumerable: true },
    error: { get: () => (gradedStreets(CROWD_DRILLS[id]).length ? undefined : NOTHING), enumerable: true },
  });
};
/** Few flops for a drill, so it comes up seldom in the mix, and never in the practice of sure spots only (trust.js). */
const flopsMarked = Object.defineProperties({ id: "mw-flop", name: "Three-way flops: the big mistakes", group: "Multiway pots", weight: 0.3, plan: { street: [1] }, multi: true, marked: true, street: 1,
  blurb: "The button raises, both blinds call, and you face a bet on the flop. Every hand has at least one play that is a big mistake. Only those are marked: any other play gets no grade, and nothing counts towards your progress.",
  make: (opt) => dealMarked({ id: "mw-flop" }, opt) }, {
  available: { get: () => !listed || POTS.some((x) => x.marks), enumerable: true },
  quick: { get: () => POTS.some((x) => x.marks), enumerable: true },
});
export const MULTI_DRILLS = [
  Object.assign(make("mw-bet", "Betting into a crowd", 0.9, "Two or more opponents, no bet yet. Bet or check. There is no Hard here: checking every time is right too often in the rivers solved so far."), { thin: true }),
  make("mw-face", "Facing a bet, others still in", 0.9, "Somebody bets and you are not the only one left. Fold, call or raise."),
  make("mw-limp", "Limped pots", 0.7, "Several players limped in. Every kind of decision."),
  make("mw-late", () => `Multiway ${plural(streetsOf("mw-late")) || "turns and rivers"}`, 1.2, "Still three or more players after the flop. While you play, your device solves new ones."),
  flopsMarked,
];

/* ---------- what is said about an answer ---------- */

const others = (d) => d.multi.node.live.filter((q) => q !== d.multi.node.p);
const names = (d, qs) => and(qs.map((q) => d.multi.node.from.names[q]));
/** Equity everybody has on average, as one line. */
const equities = (v) => `Counting every hand each player can hold, not just yours: if the rest were dealt out now, ${and(v.live.map((q) => `${v.from.names[q]} would win ${pct(v.eq[q])}`))} of the time.`;

const PLURAL = { strong: "hands of two pair or better", top: "good top pairs and overpairs", pair: "smaller pairs and weaker top pairs", draw: "straight and flush draws", air: "hands with nothing" };
/** What the range does here by kind of hand: {kind: {bet, fold, call, check}}, only kinds it holds often enough to speak of. */
function habits(v) {
  const out = {};
  for (const [k, e] of Object.entries(byKind(v))) {
    const of = (t) => e.mix.reduce((n, f, i) => n + (KIND(v.acts[i]) === t ? f : 0), 0);
    if (e.share >= 0.04) out[k] = { up: of("raise"), fold: of("fold"), call: of("call"), check: of("check") };
  }
  return out;
}
/**
 * Rules that hold for this very pot and this kind of hand. Those about the range carry its numbers, so they are never a saying that
 * this solution contradicts; the others are arithmetic. test/tutor/multi-claims.mjs checks each one.
 */
function rules(d) {
  const { node: v } = d.multi;
  const kind = kindOf(combo(...d.hero.cards), v.board);
  const all = v.doubt === null ? {} : habits(v); // no rule is drawn from play that is too rough to grade
  const mine = all[kind];
  const n = others(d).length;
  const weak = kind === "pair" || kind === "air";
  const { up, fold, call, check } = mine || {};
  if (d.toCall > 0) {
    const { win, need } = price(d);
    if (against(d)?.loses) return [["mw price is least", "While others can still bet, the price is only the least a call needs. A hand that wins just a little more often than that can still lose money."]];
    return [
      mine && kind === "strong" && up > all.all.up + 0.1 && ["mw strong raise", `With several players in, strong hands raise more than the rest. Here ${PLURAL.strong} raise ${pct(up)} of the time, all your hands together ${pct(all.all.up)}.`],
      mine && kind === "strong" && call > 0.5 && ["mw strong call", `A strong hand does not have to raise. Here ${PLURAL.strong} just call ${pct(call)} of the time.`],
      mine && weak && fold > 0.6 && ["mw weak fold", `A bet into several players is a warning. Here ${PLURAL[kind]} fold ${pct(fold)} of the time.`],
      all.draw && all.pair && (kind === "draw" || kind === "pair") && all.pair.fold > all.draw.fold + 0.1 && ["mw draws go on", `Draws can go on where smaller pairs and weaker top pairs cannot. Here ${PLURAL.draw} fold ${pct(all.draw.fold)} of the time, ${PLURAL.pair} ${pct(all.pair.fold)}.`],
      ends(d) && ["mw exact price", `When your call ends the betting, the price is exact. Call when you win at least ${pct(need)} of the time.`],
      raisers(v).length && ["mw behind", "With players left behind you, a call can still be raised. Count them before you count " + (v.street === 3 ? "the hands you beat." : "your outs.")],
      n > 1 && ["mw beat all", "You have to beat every hand still in, not only the one that bet."],
      scene(v).called > 0 && ["mw crowd price", `Each call before yours makes your price better. Here you pay ${bb(d.toCall)} bb for a final pot of ${bb(win + d.toCall)} bb.`],
    ].filter(Boolean);
  }
  const free = others(d).every((q) => v.stacks[q] > 0.005); // nobody all-in, so everybody can still fold
  return [
    mine && (kind === "strong" || kind === "top") && up > all.all.up + 0.1 && ["mw value", `Into several players, bet your strong hands first. Here ${PLURAL[kind]} bet ${pct(up)} of the time, all your hands together ${pct(all.all.up)}.`],
    mine && (kind === "strong" || kind === "top") && check > 0.5 && ["mw strong check", `Even good hands often check into several players. Here ${PLURAL[kind]} check ${pct(check)} of the time.`],
    all.draw && all.air && (kind === "draw" || kind === "air") && all.draw.up > all.air.up + 0.08 && ["mw draw bluffs", `When you bet without a made hand, prefer a draw. Here ${PLURAL.draw} bet ${pct(all.draw.up)} of the time, ${PLURAL.air} ${pct(all.air.up)}.`],
    mine && weak && check > 0.7 && ["mw weak check", `Into several players, most weak hands just check. Here ${PLURAL[kind]} check ${pct(check)} of the time.`],
    free && n > 1 && (kind === "draw" || kind === "air") && ["mw all fold", `A bluff needs everybody to fold. If each of ${n} opponents folds 60% of the time, all of them fold together only ${pct(0.6 ** n)} of the time.`],
    n > 1 && ["mw equal share", `Compare your hand with an equal share of the pot, not with half. Against ${n} opponents that is ${pct(1 / (n + 1))}.`],
  ].filter(Boolean);
}

export function why(d, i) {
  const { node: v, hand: x } = d.multi;
  const top = mainOf(d.freq);
  const best = d.ev ? d.ev.indexOf(Math.max(...d.ev)) : top;
  const say = (k) => lower(actLabel(d.acts[k], { pot: d.pot }));
  const out = [];
  const j = d.ev && judge(d.ev, d.limits, i);
  const next = d.ev?.map((e, k) => [e, k]).filter(([, k]) => KIND(d.acts[k]) !== KIND(d.acts[best])).sort((a, b) => b[0] - a[0])[0];
  const near = closest(d, i);
  if (d.marks) out.push(`${counts(grade(d, i)) ? MARK_SAY : NO_MARK} The first of the two solutions ${{ fold: "folds", check: "checks", call: "calls", raise: d.toCall > 0 ? "raises" : "bets" }[KIND(d.acts[top])]} this hand ${pct(d.acts.reduce((t, a, k) => t + (KIND(a) === KIND(d.acts[top]) ? d.freq[k] : 0), 0))} of the time. That is what it does, not proof that it is right.`);
  else if (v.doubt === null) out.push(`Uncertain${v.notYet ? `. ${v.notYet} ` : `: with ${NUMBERS[v.many].toLowerCase()} players on the ${STREET[v.street]}, our solution is too rough to say which choice is right. `}It would ${KIND(d.acts[top]) === "raise" && !(d.toCall > 0) ? "bet" : KIND(d.acts[top])} ${pct(d.acts.reduce((t, a, k) => t + (KIND(a) === KIND(d.acts[top]) ? d.freq[k] : 0), 0))} of the time.`);
  else if (j.sure) out.push(`${cap(say(best))} is worth ${two(d.ev[best])} bb, ${say(i)} ${two(d.ev[i])}. This solution can tell actions apart from about ${two(j.limit)} bb, so ${v.street === 1 ? (d.acts[i].t === "r" ? "this is probably a mistake; raises are the least certain here" : "this is very likely a mistake, though not a certain one") : j.loss > SURE * j.limit ? "the gap is real" : "the gap is very likely real, though not for certain"}.`);
  else if (near >= 0 && another(d, near)) out.push(`${AGAIN}, so ${ING[d.acts[near].t]} has no grade.`);
  // No limit at all: the action hardly came up while solving, so its number may be far off, and "close" would be a wrong word for it.
  else if (near >= 0 && !(d.limits[near] < 1e3)) out.push(`This solution hardly looked at ${ING[d.acts[near].t]}, so it cannot be judged. Its rough estimate is ${two(d.ev[near])} bb, against ${two(d.ev[best])} for ${ING[d.acts[best].t]}.`);
  else if (near >= 0) out.push(`Too close to call: ${ING[d.acts[best].t]} is worth ${two(d.ev[best])} bb and ${ING[d.acts[near].t]} ${two(d.ev[near])}. With ${NUMBERS[v.many].toLowerCase()} players on the ${STREET[v.street]}, this solution cannot tell differences under ${two(d.limits[near])} bb.`);
  else if (next) out.push(`${cap(ING[d.acts[best].t])} is worth ${two(d.ev[best])} bb, ${ING[d.acts[next[1]].t]} ${two(next[0])}.`);
  const made = read(d.hero.cards, d.board);
  const need = d.toCall > 0 ? price(d).need : null;
  const n = others(d).length;
  const foes = `${n} opponent${n === 1 ? "" : "s"}`;
  if (x.eq !== null) out.push(`You have ${made.label}. Dealt out against ${names(d, others(d))}${n > 1 ? " together" : ""} it wins about ${pct(x.eq)} of the time${need !== null ? `, and the price alone asks for ${pct(need)}${side(d) ? "" : ", which is about the same"}` : `; an equal share would be ${pct(1 / (n + 1))}`}.`);
  const back = v.behind;
  if (need !== null && back.length) out.push(`${names(d, back)} can still act behind you, so a call does not close the betting.`);
  else if (need !== null) out.push(ends(d) ? "Your call ends the betting, so you get exactly the price you see." : "Your call closes this street, but more bets can follow on the next one, so the price is only a guide.");
  else if (isAggro(d.acts[top]) || isAggro(d.acts[i])) out.push(`A bet goes into ${foes} here. Your whole range bets ${pct(betShare(v))} of the time.`);
  else out.push(`Your whole range bets ${pct(betShare(v))} of the time here.`);
  const odd = against(d);
  if (odd) out.push(odd.loses ? `So a call loses ${two(odd.by)} bb here, although the hand wins more often than the price asks.` : `So a call earns ${two(odd.by)} bb here, although the hand wins less often than the price asks.`);
  return { lines: out, tip: told(d, "mw", rules(d))[1] };
}

export function facts(d) {
  const v = d.multi.node;
  const out = [`${v.name}'s whole range here: ${and(v.acts.map((a, i) => `${lower(actLabel(a, { pot: v.pot }))} ${pct(v.mix[i], v.mix[i] > 0 && v.mix[i] < 0.1 ? 1 : 0)}`))}.`, equities(v)];
  for (const q of v.live) {
    const m = makeup(v.reach[q], v.board);
    out.push(`${v.from.names[q]}'s range: ${and(kindNames(v.street).map(([k, t]) => `${pct(m[k])} ${lower(t)}`))}.`);
  }
  if (d.toCall > 0) out.push(`Calling ${bb(d.toCall)} to win ${bb(price(d).win)} needs ${pct(price(d).need)} if no more bets follow. The range folds ${pct(foldShare(v))}.`);
  if (d.marks) return [...out, exactness(v), `${MARK_SAY.replace("this play", "a marked play")} ${NO_MARK}`];
  const less = d.limits.filter((_, i) => d.ev[i] < Math.max(...d.ev) && !d.again?.includes(i));
  out.push(exactness(v), v.notYet || (v.doubt === null ? "This solution is too rough to say which choice is right for a single hand." : less.length ? `For this hand, a difference under ${two(Math.min(...less))} bb cannot be told from none.` : d.again ? `${AGAIN}, so not every choice has a grade.` : "For this hand, every choice is worth the same."));
  return out;
}

/* ---------- ranges ---------- */

/** Chart cells for one player at a decision: what each hand does when it is their turn, or only how much is left. */
export function cellsFor(v, q) {
  const size = new Map();
  const by = new Map();
  const dead = new Set(v.board);
  COMBOS.forEach(([a, b], c) => !dead.has(a) && !dead.has(b) && size.set(CLASS[c], (size.get(CLASS[c]) || 0) + 1));
  v.reach[q].forEach((w, c) => {
    if (w <= 0 || COMBOS[c].some((x) => dead.has(x))) return;
    const e = by.get(CLASS[c]) || { w: 0, k: 0, f: v.acts.map(() => 0) };
    e.w += w;
    const x = q === v.p && v.at(c);
    if (x) (e.k += w), x.freq.forEach((f, i) => (e.f[i] += w * f));
    by.set(CLASS[c], e);
  });
  const top = Math.max(1e-9, ...[...by].map(([k, e]) => e.w / size.get(k)));
  return (k) => {
    const e = by.get(k);
    if (!e || e.w < 0.002) return null;
    const share = e.w / size.get(k) / top;
    const f = e.k ? e.f.map((x) => x / e.k) : null;
    return {
      weight: Math.min(1, share), fill: f ? mixFill(f, v.acts) : "var(--range)",
      title: f ? v.acts.map((a, i) => `${actLabel(a, { pot: v.pot })} ${pct(f[i])}`).join(", ") : `${bb(Math.round(e.w * 10) / 10)} combos here`,
    };
  };
}
/** One player's chart with a line under it that names the hand looked at. */
export function rangeOf(v, q, { mark } = {}) {
  const cells = cellsFor(v, q);
  const say = h("p.mw-cell.num", { "aria-live": "polite" });
  const tell = (k) => fill(say, k === null || k === undefined ? "\u00a0" : `${className(k)}: ${cells(k)?.title || "not in this range"}`);
  tell(mark);
  return h("div.mw-chart", rangeGrid({ cells, picked: mark, onPick: tell, onHover: (k) => tell(k ?? mark), label: `${v.from.names[q]}'s range` }), say);
}
export const legend = (v) => h("div.mw-key", v.acts.map((a) => h("span", h("i", { style: { background: actColor(a, v.acts) } }), actLabel(a, { pot: v.pot }))));

/** Under "Range" in practice: everybody's range, one at a time. */
function panel(d) {
  const v = d.multi.node;
  const mine = classOf(...d.hero.cards);
  const body = h("div");
  const bar = h("div.seg", { role: "group", "aria-label": "Whose range" }, v.live.map((q) => h("button", { type: "button", "aria-pressed": String(q === v.p), onclick: (e) => {
    [...bar.children].forEach((b) => b.setAttribute("aria-pressed", String(b === e.currentTarget)));
    show(q);
  } }, q === v.p ? `You, ${v.name}` : v.from.names[q])));
  const show = (q) => fill(body, rangeOf(v, q, { mark: q === v.p ? mine : undefined }), q === v.p ? legend(v) : h("p.soft", `What ${v.from.names[q]} still holds. The fuller a square, the more of that hand is left.`));
  show(v.p);
  return h("div.stackv", bar, body, h("p.soft", equities(v)), h("p.soft", howExact(v).say, " ", exactness(v)));
}
