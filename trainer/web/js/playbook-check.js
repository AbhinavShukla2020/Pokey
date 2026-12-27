// Does a plan of the player's hold? The app takes whole flops of its kind, plays every hand on them as the plan says, and grades each as it would
// grade an answer. Only spots the solver is sure of count (trust.js), on stored flops that Practice may grade by (menu.js, usable() in range-spots.js):
// nothing is solved for it. What cannot be graded is left out and told. Never a word of praise for a plan that was not tested, or for the part of it
// that was not. Stored flops cannot tell reliably whether a small or a big bet is better (roughSizes in model.js): there both count as a bet.
import { counts, grade, kindOf } from "./model.js";
import { DOES, HANDS, checkOf, doing, handsOn, kindOfHand, meant, planSay, says, signOf, uidOf, whereSay } from "./playbook.js";
import { planFlops, planReach, wholeFlop } from "./drills.js";
import { closeUnder, recorded } from "./menu.js";
import { usable } from "./range-spots.js";

/** Flops a check looks at. With fewer there is no verdict. */
export const FLOPS = 6;
export const MOST = 12;
/** Shares of the pot: a plan that gives up less than LITTLE each time costs next to nothing, more than MUCH is a leak. */
export const LITTLE = 0.01;
export const MUCH = 0.02;

/** Why a plan cannot be checked, or "" when it can. */
export function cannot(p) {
  if (p.players > 2) return "Can't check this one. With three or more players our solver is not exact enough to judge a plan.";
  if (p.pot === "limped") return "Can't check this one. Limped pots are among the spots where our solver is not sure enough.";
  if (p.pot !== "raised") return "Can't check this one. In re-raised pots our solver is not sure enough of who holds what.";
  if (!handsOn(p.street).some(([k]) => p.does[k])) return "Say what you do first. Then it can be checked.";
  if (planReach(p) !== "sure") return "Can't check this one. The solver has no reliable two-player pot like that: look at the seats, who raised, and who acts last.";
  return "";
}

const SIZED = ["small", "big"];
/** Said where bet sizes are not reliable. */
export const NO_SIZES = "Our solved flops can tell whether to bet, but not yet which size is best. So \u201cbet small\u201d and \u201cbet big\u201d both counted as \u201cbet\u201d, and your sizes were not checked.";
/** The stored flops for a plan: {all, n, coarse}. `coarse`: sizes cannot be judged on some of them, so they are judged on none. */
export async function flopsFor(p) {
  const all = await planFlops(p, (l) => usable(l, true)); // planFlops itself keeps to the pots the solver is sure of
  return { all, n: all.length, coarse: p.street === "flop" && all.some((x) => closeUnder(recorded(x.from.betting)) > 0) };
}
/** Why there is no verdict with `n` flops, or "". */
export const tooFew = (n) => (n >= FLOPS ? "" : `Can't check this one yet. ${n ? `Only ${n} of our solved flops fit${n === 1 ? "s" : ""} this plan` : "None of our solved flops fits this plan"}, and it takes ${FLOPS} to say anything.`);

const zero = () => ({ w: 0, ok: 0, bad: 0, cost: 0, bb: 0 });
/** Add one graded play. `loss` counts only where the play was wrong: what the solution cannot tell from nothing is nothing. */
function put(t, g, w, pot) {
  t.w += w;
  if (!counts(g)) return;
  if (g.score === 100) return void (t.ok += w);
  t.bad += w;
  t.cost += w * ((g.loss || 0) / pot);
  t.bb += w * (g.loss || 0);
}
/** The grade of doing `word` with the hand of `d`, or null where that cannot be done. `at`: the action, when it is known. */
function gradeOf(word, d, at, coarse) {
  const m = at || meant(word, d);
  if (!m.all.length) return null;
  const i = at?.i ?? m.all.reduce((x, y) => (d.freq[y] > d.freq[x] ? y : x));
  return grade(d, i, { simple: coarse || !m.sized });
}

/** An empty count, and one more flop (wholeFlop) added to it. */
export const begin = (coarse = false) => ({ coarse, flops: [], total: 0, none: 0, all: zero(), by: {}, wrong: [] });
export function count(t, p, flop) {
  const here = zero();
  for (const { d, w } of flop.all) {
    t.total += w;
    const s = says(p, d);
    if (!s) {
      if (p.does[kindOfHand(d.hero.cards, d.board)]) t.none += w; // it says something that cannot be done there: no raise is left in the solution
      continue; // otherwise it is silent about this hand
    }
    const g = gradeOf(s.word, d, s, t.coarse);
    const row = (t.by[s.hand] ??= { ...zero(), acts: {} });
    for (const x of [t.all, here, row]) put(x, g, w, d.pot);
    for (const [word] of DOES[p.facing]) {
      if (t.coarse && SIZED.includes(word)) continue;
      const other = gradeOf(word, d, null, t.coarse);
      if (other) put((row.acts[word] ??= zero()), other, w, d.pot);
    }
    if (counts(g) && g.score < 100) t.wrong.push({ c: d.hero.cards, b: d.board, k: d.key, p: d.seats[d.hero.seat].name, h: s.hand, a: s.i, to: d.freq.indexOf(Math.max(...d.freq)), acts: d.acts, pot: d.pot, loss: (g.loss || 0) / d.pot, w });
  }
  t.flops.push({ b: flop.board, ok: here.ok, bad: here.bad, cost: here.ok + here.bad ? here.cost / (here.ok + here.bad) : 0 });
  return t;
}

const graded = (x) => x.ok + x.bad;
const share = (x) => (graded(x) ? x.ok / graded(x) : 0);
const per = (x, k = "cost") => (graded(x) ? x[k] / graded(x) : 0);
const round = (x, n = 4) => Math.round(x * 10 ** n) / 10 ** n;

/**
 * What the count comes to, small enough to be kept with the plan:
 * {sign, t, flops: [board], right, cost, bb, unsure, silent, by: [{h, n, right, cost, act, better?, gain?}], show: [{c, b, k, p, h, a, to, loss}], how}
 *   right   share of the graded hands where the plan's play is right; cost what it gives up each time, as a share of the pot, and in bb
 *   unsure  share of the plan's hands nobody can grade; silent: share of all hands the plan says nothing about; none: share where what it says cannot
 *           be done in our solutions, which have no raise over a raise
 *   better  another play for that kind of hand that loses clearly less
 *   coarse  bet sizes were not judged; `act` and `better` are then "bet" for any size
 *   how     "holds" (and with no kind of hand it goes wrong), "cheap" (often not the best play, and it hardly matters), "mostly", "loses", or "few" (too little to say anything)
 */
export function sumUp(t, p, now = Date.now()) {
  const { all } = t;
  const by = HANDS.filter(([k]) => t.by[k]).map(([h]) => {
    const x = t.by[h];
    const act = t.coarse && SIZED.includes(p.does[h]) ? "bet" : p.does[h];
    // Judged on at least as many hands as the plan's own play, so that a play is not "better" because most of it could not be graded.
    const alt = Object.entries(x.acts).filter(([w, y]) => w !== act && (t.coarse || w !== "bet") && !(act === "bet" && w !== "check") && graded(y) >= 0.7 * graded(x)).sort((a, b) => per(a[1]) - per(b[1]))[0];
    const gain = alt ? per(x) - per(alt[1]) : 0;
    return { h, act, n: round(x.w / (all.w || 1), 2), unsure: round(1 - graded(x) / (x.w || 1), 2), right: round(share(x), 3), cost: round(per(x)), ...(gain > 0.005 && share(alt[1]) > share(x) && { better: alt[0], gain: round(gain) }) };
  });
  const [right, cost] = [share(all), per(all)];
  const few = t.flops.length < FLOPS || graded(all) < 0.35 * all.w;
  // The dearest mistakes, one of a kind of hand and flop.
  const seen = new Set();
  const show = [...t.wrong].sort((a, b) => b.loss * Math.sqrt(b.w) - a.loss * Math.sqrt(a.w)).filter((x) => {
    const k = x.h + x.b.join();
    return kindOf(x.acts[x.a]) + x.to !== kindOf(x.acts[x.to]) + x.a && !seen.has(k) && seen.add(k);
  }).slice(0, 3).map(({ acts, w, ...x }) => ({ ...x, loss: round(x.loss), acts: acts.map((a) => a.t + (a.to ?? "") + (a.allin ? "!" : "")) }));
  return {
    sign: signOf(p), t: now, ...(t.coarse && { coarse: true }), flops: t.flops.map((x) => x.b), right: round(right, 3), cost: round(cost), bb: round(per(all, "bb"), 3), unsure: round(1 - graded(all) / (all.w || 1), 2), silent: round(1 - (all.w + t.none) / (t.total || 1), 2), ...(t.none > 0 && { none: round(t.none / (t.total || 1), 2) }), by, show,
    how: few ? "few" : cost < LITTLE && !by.some(wrongWith) ? (right >= 0.85 ? "holds" : "cheap") : cost < MUCH && right >= 0.7 ? "mostly" : cost < LITTLE ? "cheap" : "loses",
  };
}

/** Is this a kind of hand the plan goes wrong with? */
const wrongWith = (x) => !!x.better || (x.right < 0.7 && x.cost >= LITTLE);
/** "8 of 10", never rounded up to all of them. */
export const outOf = (x) => (x > 0.95 && x < 0.995 ? "19 of 20" : x < 0.05 && x > 0.005 ? "1 of 20" : `${Math.round(10 * x)} of 10`);
const listed = (l) => (l.length < 2 ? l.join("") : `${l.slice(0, -1).join(", ")} and ${l.at(-1)}`);
const handSay = (h) => HANDS.find((x) => x[0] === h)[2];
/** The verdict in words: {head, tone, lines}. `money` writes an amount of big blinds. */
export function verdict(p, c, money = (x) => `${x.toFixed(2)} bb`) {
  if (!c) return { head: "Not checked yet", tone: "soft", lines: ["Nobody knows yet whether this plan is any good."] };
  const n = c.flops.length;
  const left = [c.unsure >= 0.1 && `${outOf(c.unsure).replace(/^0 of/, "1 of")} hands could not be graded: too close, or our answer is not sure enough. They are left out.`, c.silent >= 0.02 && "It says nothing about some kinds of hands. Those were not tested.", c.none > 0 && "Our solved flops have no further raise here. So the hands you would raise once more were not tested."].filter(Boolean);
  if (c.how === "few") return { head: "Too little to say", tone: "soft", lines: [n < FLOPS ? `Only ${n} flop${n === 1 ? " was" : "s were"} looked at. It takes ${FLOPS} to say anything.` : "Most of these hands cannot be graded, so this plan is neither right nor wrong for us.", ...left] };
  const bad = c.by.filter(wrongWith).sort((a, b) => b.n * b.cost - a.n * a.cost);
  const wrong = bad.length ? `It goes wrong with ${listed(bad.map((x) => handSay(x.h)))}.` : "";
  const price = c.cost < 0.0005 ? "It gives up next to nothing." : `Following it costs about ${money(c.bb)} each time, ${(100 * c.cost).toFixed(1)}% of the pot.`;
  const open = c.coarse && Object.values(p.does).some((a) => SIZED.includes(a)); // a part of the plan was not tested
  const head = { holds: open ? "Right about when to bet" : "Your plan holds", cheap: "A cheap shortcut", mostly: "Mostly right", loses: "This plan loses money" }[c.how];
  return {
    head, tone: { holds: "ok", cheap: "ok", mostly: "warn", loses: "bad" }[c.how],
    lines: [`Right in ${outOf(c.right)} hands on ${n} flops. ${wrong}`.trim(), ...(open ? [NO_SIZES] : []), c.how === "cheap" ? `The best play is often another one, but the difference is small. ${price}` : price, ...bad.filter((x) => x.better).map((x) => `With ${handSay(x.h)}, ${doing(p, x.better, 3)} is better than ${doing(p, x.act, 3)}.`), ...left],
  };
}

/** The actions of one of `show`, as in model.js. */
export const actsOf = (x) => x.acts.map((s) => ({ t: s[0], to: s.length > 1 ? parseFloat(s.slice(1)) : undefined, allin: s.endsWith("!") }));
/** One of `show` as a spot for Practice (go("practice", {spot})). The seat and the drill are what others like it are looked for by (similar() in drills.js). */
export const asSpot = (p, x) => ({ d: "book-" + (uidOf(p) || "new"), k: x.k, p: x.p, c: x.c, b: x.b, s: x.b.length - 2, acts: x.acts, pot: x.pot });

/**
 * Check a plan on `flops` stored flops, one after another; those whose file cannot be loaded or that do not lead there are passed over.
 * `onStep({done, of, sum, solving})` after each and while a turn is being solved; stopped by `signal`, it gives what it has. Resolves to the sum,
 * or throws when too few flops fit or none could be had.
 */
export async function checkPlan(p, { flops = FLOPS, signal, onStep } = {}) {
  const no = cannot(p);
  if (no) throw new Error(no);
  const pool = await flopsFor(p);
  if (pool.n < FLOPS) throw new Error(tooFew(pool.n));
  const t = begin(pool.coarse);
  const of = Math.min(flops, pool.n);
  let error = null;
  for (const it of pool.all) {
    if (t.flops.length >= of || signal?.aborted) break;
    onStep?.({ done: t.flops.length, of, sum: t.flops.length ? sumUp(t, p) : null });
    try {
      const f = await wholeFlop(p, it, { signal, onProgress: (x) => onStep?.({ done: t.flops.length, of, solving: x }) });
      if (f) count(t, p, f);
    } catch (e) {
      if (signal?.aborted) break;
      error = e;
      if (/too slow/.test(e.message)) break;
    }
  }
  if (!t.flops.length) throw error || new Error("No flop came up that this plan speaks about.");
  return sumUp(t, p);
}

/** The plans in lines for the tutor. What was not tested is called that, and a note is the player's opinion. */
export function planFacts(p) {
  const c = checkOf(p);
  const no = c ? "" : cannot(p);
  return [`${whereSay(p).join(", ")}: ${planSay(p)}`, c ? `App's check on ${c.flops.length} flops: ${((v) => `${v.head}. ${v.lines.join(" ")}`)(verdict(p, c))}` : no ? `Not tested. ${no}` : "Not tested yet: do not call it right or wrong as if the app had checked it.", p.note && `The player's own note, an opinion the solver has not checked: "${p.note}"`].filter(Boolean).join(" ");
}
