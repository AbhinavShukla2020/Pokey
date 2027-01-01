// The re-test: when a weakness has been worked on for a while, a short run of spots of exactly that kind shows whether
// it has gone. Pure functions; practice.js deals the spots and progress.js shows what came out.
//
// Most of the spots are clear ones where the old habit is the wrong answer, since close ones say little. In some of them
// the old habit is right, so nobody passes by simply doing the opposite.
//
// The comparison is about what the answers cost, on the very spots of the re-test. From the answers before the weakness
// became a focus we know how often the habit won over the player's usual play. Playing like that, these spots would have
// cost so much each; what they did cost is known. Better is only said when both the number of mistakes and the cost have
// fallen by more than chance explains.
import { sum } from "./util.js";
import { flatten } from "./leaks.js";
import { clearTrap, costOf, finding, traps, usualRate } from "./patterns.js";
import { SURE as KNOWN, onlySure } from "./trust.js";

/** Spots in a re-test, and how many of them have the old habit as the right answer. */
export const SPOTS = 20;
export const OTHER = 5;
const DAY = 864e5;
/**
 * When it is worth doing: days since the weakness became the focus, chances of that kind since, and days between two. This proves nothing, SURE below does.
 * It was 20 chances. Since answers that lose less than a solution can be off have no grade, practice brings about 9 such chances a week where it brought 22, so many
 * players who had stopped never bluffing were not offered a re-test in six weeks. Set at 10 on simulated players and held against fresh ones; the rates are in test/progress/players.test.mjs.
 */
const READY = { days: 7, met: 10, again: 7 };
/**
 * Bet sizes need fewer: practice brings only a few bets a week whose size can show anything, while a re-test looks for fifteen of them. The proof asked for (SURE) is the same.
 * Of 80 fresh players who stop using one size, 25 were told with four and 14 with ten; the habit had been found in 36 and 32 of them. Of 200 who go on with it none was told, with either.
 */
const FEW = 4;
const needOf = (id) => (/^sizing-/.test(id) ? FEW : READY.met);
/** What is compared with: chances to go wrong this way before it was the focus, the latest ones; where they are few, the first ones after that make them up to `fill`. */
const BEFORE = { most: 150, fill: 30, least: 14 };

const potOf = (h) => Math.max(h.s ? 1 : 5, h.pot || 1);
const BLIND = 0.05; // of the pot, where the app has no price (before the flop)
const priceOf = (t) => Math.min(0.5, t.usual ?? t.price ?? BLIND);
/** A spot nobody has answered yet, as the size traps need it: as if the best bet had been made. */
const asked = (h) => {
  const up = h.x.map((a, i) => (["b", "r", "a"].includes(a.t) ? i : -1)).filter((i) => i >= 0);
  return { ...h, kind: "raise", lost: 0, a: up.length ? up.reduce((a, b) => (h.f[b] > h.f[a] ? b : a)) : 0 };
};
/** What a spot is worth to the re-test of a finding: {tell: how much it says about the habit, other: is the habit right here and something else clearly wrong}. */
export function worth(x, h) {
  if (!x.has(h)) return { tell: 0, other: false };
  const l = traps(asked(h));
  const own = l.filter((t) => x.kinds.includes(t.kind));
  const clear = own.filter(clearTrap);
  // A very expensive mistake is one that nearly nobody makes, habit or not.
  return { tell: clear.length ? Math.max(...clear.map((t) => (t.price > 0.4 ? 0.4 : 1))) : 0, other: !x.area && !own.length && l.some(clearTrap) };
}

/** How often a habit wins over the usual play: falls beyond the usual rate, as a share of all the falls there could be beyond it. */
function habit(list, rate) {
  const [o, e, n] = [sum(list.map((t) => +t.fell)), sum(list.map((t) => rate[t.c])), list.length];
  return { n, o, room: n - e, share: Math.min(0.98, Math.max(0, (o - e) / Math.max(1, n - e))) };
}
const spread = (list, rate, m) => sum(list.map((t) => ((p) => p * (1 - p))(rate[t.c] + m * (1 - rate[t.c]))));

/**
 * What a re-test says. all: flattened answers up to its end, at: when the weakness became the focus, run: the answers it goes by (see resultsOf).
 * {before: {n, o}, now: {n, o}, other: {n, o}, z: of the mistakes, zCost: of the cost, was, is: cost per spot in bb (null before the flop), wasShare, isShare: of the pot, restShare: the same with the habit gone}
 */
export function judge(id, all, at, run, o = BEFORE) {
  const x = finding(id);
  if (!x || !run.length) return null;
  const own = (t) => x.kinds.includes(t.kind) && x.has(t.h);
  const first = run[0].t;
  // A bet size is in question in few of the answers after the flop. What the others cost says nothing about it.
  const sizing = x.kinds.some((k) => k === "small" || k === "big");
  if (sizing) run = run.filter((h) => x.has(h) && traps(h).some(own));
  const met = all.filter((h) => h.t < first && x.has(h)).flatMap((h) => traps(h)).filter(own);
  const n = met.filter((t) => t.h.t <= at).length;
  const old = met.slice(Math.max(0, n - o.most), Math.max(n, o.fill));
  const fresh = run.filter(x.has).flatMap((h) => traps(h));
  const mine = fresh.filter(own);
  if (old.length < o.least || mine.length < 6) return null;
  const rate = usualRate(all.filter((h) => h.t < first), own);
  const [was, is, both] = [habit(old, rate), habit(mine, rate), habit([...old, ...mine], rate)];
  const v = spread(old, rate, both.share) / was.room ** 2 + spread(mine, rate, both.share) / is.room ** 2;
  // What these very spots would have cost with the old habit, mistakes of other kinds included.
  const m = was.share;
  let [cost, bb, vc, lean, rest] = [0, 0, 0, 0, 0];
  for (const t of fresh) {
    const [r, c] = [rate[t.c], priceOf(t)];
    const p = own(t) ? r + m * (1 - r) : r * (1 - m);
    cost += p * c;
    rest += r * c; // with the habit gone and everything else as it was
    bb += p * c * potOf(t.h);
    vc += p * (1 - p) * c * c;
    if (own(t)) lean += (1 - r) * c;
  }
  const lost = run.map((h) => (h.s ? Math.min(0.5, costOf(h) / potOf(h)) : h.lost ? BLIND : 0));
  vc += lean ** 2 * (spread(old, rate, m) / was.room ** 2);
  const other = fresh.filter((t) => !own(t) && !mine.some((y) => y.h === t.h) && clearTrap(t));
  const priced = run.every((h) => h.s && typeof h.l === "number");
  return {
    before: { n: was.n, o: was.o }, now: { n: is.n, o: is.o }, other: { n: new Set(other.map((t) => t.h)).size, o: new Set(other.filter((t) => t.fell).map((t) => t.h)).size },
    z: (was.share - is.share) / Math.sqrt(v + 1e-6), zCost: (cost - sum(lost)) / Math.sqrt(vc + 1e-6), wasShare: cost / run.length, isShare: sum(lost) / run.length, restShare: rest / run.length,
    was: priced ? bb / run.length : null, is: priced ? sum(run.map((h) => h.l)) / run.length : null, habit: [was.share, is.share], area: x.area, river: /^facing-fold(-river)?$/.test(id), pre: run.every((h) => !h.s),
  };
}

/** Fewer answers than this are a re-test broken off: it does not count, and stays on offer. */
export const LEAST = 12;
/** The re-tests taken of a weakness, oldest first: [{t: when it began, run: its answers}]. */
export const takenOf = (id, sessions) => (sessions || []).filter((s) => s.mode === "retest" && s.focus === id && s.hands?.length >= LEAST).sort((a, b) => a.start - b.start).map((s) => ({ t: s.start, run: flatten([s]) })).filter((x) => x.run.length);

/** The drills of a finding that practice deals from today: only those the solver is sure of, unless the player has all spots on (trust.js). */
const dealt = (x) => (onlySure() && x.rare ? [] : x.drills).filter((id) => !onlySure() || KNOWN.has(id));
/** Is it time to re-test a weakness? {ready, met: chances since, need, days: until the earliest day}. held: practice deals no spots of this kind for now, so there is no re-test either; `shut`: because they are not graded any more. */
export function dueFor(f, all, sessions, now) {
  const x = finding(f.id);
  const last = takenOf(f.id, sessions).at(-1);
  const chances = x ? all.filter((h) => x.has(h) && traps(h).some((t) => x.kinds.includes(t.kind))) : [];
  const met = chances.filter((h) => h.t > (last ? last.run.at(-1).t : f.at)).length;
  // judge() compares with the answers before a re-test. With too few of them there would be no result however it goes, so it waits for them.
  const short = Math.max(0, BEFORE.least - chances.length);
  const days = Math.max(0, Math.ceil((last ? last.t + READY.again * DAY : f.at + READY.days * DAY) / DAY - now / DAY));
  const held = !!x && !dealt(x).length;
  const need = Math.max(needOf(f.id), short && met + short);
  return { ready: !!x && !held && !days && met >= need, held, ...(held && !x.drills.length && { shut: true }), met: Math.min(met, need), need, days };
}

/**
 * What it takes to be called better: standard errors, of the mistakes and of the cost, and the most that may be left of
 * the cost and of the habit. Mistakes of every kind in one place are the vaguer finding and need more, as in patterns.js.
 * Folding too much on the river is found from few chances, so it looks worse at first than it is, and more of it has to be gone.
 * Before the flop there are no prices: the cost counts mistakes of every kind there, and those that are not the habit stay.
 * Some habits cost little beside the ordinary mistakes in the same spots, betting too often above all, and those stay: after the flop it is enough that
 * `gone` of what the habit itself adds is no longer there. Without this 10 of 43 simulated players who stopped betting too often were told, with it 24.
 * Set on simulated players over six weeks (test/progress/run.mjs), so that at most three in a hundred who change nothing are told so.
 * A weakness is re-tested every week, and every re-test is another chance to pass by luck. On the same fresh players, z 2.6 instead of 2.3 told 8 of 300 who
 * go on folding rivers of a gain, not 14, and 101 of 120 who stopped never bluffing, not 102. Asking more at each further re-test cost more real gains,
 * since those mostly show at the second to the fourth.
 * z went from 2.6 to 3 when re-tests began to come sooner (READY), so that asking more often does not make praise by luck likelier. It cost hardly any real gains (77 of 120, not 81).
 */
export const SURE = { z: 3, area: 4, cost: 1.2, left: 0.5, gone: 0.5, pre: 0.7, habit: 0.35, river: 0.25 };
const most = (r) => (r.river ? SURE.river : SURE.habit) * r.habit[0];
const cheaper = (r) => r.isShare <= (r.pre ? SURE.pre : SURE.left) * r.wasShare || (!r.pre && !r.area && r.wasShare > r.restShare && r.wasShare - r.isShare >= SURE.gone * (r.wasShare - r.restShare));
export const isBetter = (r) => !!r && r.z >= (r.area ? SURE.area : SURE.z) && r.zCost >= SURE.cost && cheaper(r) && r.habit[1] <= most(r);
/** Spots of the same kind met in the days before a re-test speak with it: twenty alone are few. */
const WEEK = 7 * DAY;
/** What every re-test of a weakness said, oldest first: [{...judge(), t, own: spots of the re-test itself, better}]. f: {id, at}. */
export const resultsOf = (f, all, sessions) => takenOf(f.id, sessions).filter((x) => x.t > f.at).map(({ t, run }) => {
  const x = finding(f.id);
  const near = x ? all.filter((h) => h.t < t && h.t > t - WEEK && h.t > f.at && x.has(h)) : [];
  const r = judge(f.id, all.filter((h) => h.t <= run.at(-1).t), f.at, [...near, ...run]);
  return r && { ...r, t, own: run.length, better: isBetter(r) };
}).filter(Boolean);

/**
 * Weaknesses a re-test has shown to be better: Map of id to when. What went wrong that way before no longer counts as a
 * finding (leaks.js), or a player would be told in one breath that it has gone and that it costs the most.
 * A re-test keeps `since`, the day its weakness became the focus.
 */
export function overcome(all, sessions) {
  const out = new Map();
  for (const s of sessions || []) if (s.mode === "retest" && typeof s.since === "number") for (const r of resultsOf({ id: s.focus, at: s.since }, all, [s])) if (r.better) out.set(s.focus, Math.max(r.t, out.get(s.focus) || 0));
  return out;
}

/**
 * What to deal: {drills: ids, order: ["tell" | "other"], wants(kind): for `opt.tells` of a drill} or null for an unknown one.
 * Nobody is told which spots are the ones where the old habit is right.
 */
export function layout(id, random = Math.random) {
  const x = finding(id);
  if (!x || !dealt(x).length) return null;
  const order = Array.from({ length: SPOTS }, (_, i) => (!x.area && i < OTHER ? "other" : "tell"));
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return { drills: dealt(x), order, wants: (kind) => Object.assign((h) => (kind === "other" ? +worth(x, h).other : worth(x, h).tell), { stock: true }) }; // `stock`: hands solved ahead will do (readyTelling in drills.js)
}

/* ---------- in words ---------- */

const num = (x) => (x < 0.095 ? x.toFixed(2) : x.toFixed(1)).replace(/^0\.00$/, "0");
/**
 * Why a weakness may go for months without a verdict, or "". Of the bets a simulated player with one bet size made in six weeks only a handful could show it: the
 * size of a bet counts here only on the turn (traps() in patterns.js), and there two sizes are mostly worth about the same. A check that should be a bluff is wrong only from lateLine() in model.js on:
 * of 24 simulated players who stopped never bluffing 3 were told within 60 days; with the old line of 1.5% of the pot it was 15 within 40.
 */
export const slowSay = (id) => (/^sizing-/.test(id) ? "This one is slow to prove. For this we count the size of a bet only on the turn, and there two sizes are often worth about the same. So few of your bets can show it. Until a re-test says better, we do not know whether it has gone." : id === "bluff-check" ? "This one is slow to prove. On the turn and river we call a check wrong only when it clearly costs too much, so few of your hands can show it. Until a re-test says better, we do not know whether it has gone." : "");
/** A result in plain sentences: {cost, sure, other}, each "" where there is nothing to say. */
export function saysOf(r) {
  const cost = r.was === null ? "" : `Played the old way, these spots would have cost about ${num(r.was)} bb each. They cost you ${num(r.is)} bb.${r.better || r.is >= r.was ? "" : " Less, but not by enough to be sure."}`;
  const sure = r.better ? "Fewer mistakes and less lost, by more than luck explains."
    : r.z >= SURE.z && r.habit[1] > most(r) ? "Fewer mistakes, but the habit still wins too often to call it gone."
    : r.z >= SURE.z && r.area && r.z < SURE.area ? `Fewer mistakes, but in ${r.now.n} chances that can still be luck.`
    : r.z >= SURE.z ? "Fewer mistakes, but what they cost has not clearly fallen yet."
    : r.z >= 1 ? `Fewer mistakes, but in ${r.now.n} chances that can still be luck.` : r.z > -1.5 ? "About as often as before." : "More often than before. Go back to the lesson and take these spots slowly.";
  const other = r.other.n >= 3 && r.other.o * 2 >= r.other.n ? `Where the old habit was the right play you missed ${r.other.o} of ${r.other.n}, so do not overdo it.` : "";
  return { cost, sure, other };
}
