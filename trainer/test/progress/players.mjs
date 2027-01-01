// Simulated players with known habits, who answer real decisions (deal-pool.mjs) day after day the way the app deals
// them: today's session first, then endless practice, with missed ideas coming back. What they leave behind are the
// same documents the app keeps, so everything that reads results can be held against the truth.
import { flatten, analyse, handKind } from "../../web/js/leaks.js";
import { situation } from "../../web/js/skills.js";
import { readAct, kindOf } from "../../web/js/model.js";
import { sayingsOf } from "../../web/js/habits.js";
import { isTough } from "../../web/js/patterns.js";
import { rng } from "../core/shim.mjs";

export const DAY = 864e5;
const sum = (l) => l.reduce((a, b) => a + b, 0);
const drawBy = (w, r) => {
  let t = r() * sum(w);
  for (let i = 0; i < w.length; i++) if ((t -= w[i]) < 0) return i;
  return w.length - 1;
};

/** Read the lines of deal-pool.mjs and add what players and dealers look at. */
export function readPool(text) {
  const all = text.trim().split("\n").map((l) => {
    const p = JSON.parse(l);
    const x = p.a.acts.map(readAct);
    p.a.hd = p.h;
    const h = { ...p.a, x, kind: null };
    const s = situation(h);
    const best = p.a.f.indexOf(Math.max(...p.a.f));
    return { ...p, x, kinds: x.map(kindOf), sit: s, hk: handKind(h), face: x.some((a) => a.t === "f"), best, strong: !p.a.s ? false : handKind(h) === "strong made hands" };
  });
  const by = new Map();
  for (const p of all) {
    const k = p.a.d + p.lv + (p.weak ? "weak" : "");
    by.has(k) ? by.get(k).push(p) : by.set(k, [p]);
  }
  return { all, by, drills: [...new Set(all.map((p) => p.a.d))] };
}

/* ---------- how a player chooses ---------- */

/**
 * By how much too dear each kind of action looks in the app's solutions, as a share of the pot, for things that seem to give up less than 4.5%: the mean
 * against far finer solves (370 questions on flops, 555 on turns; rivers showed none). `exact` players know better than the app and play by the finer values.
 */
const LEAN = { 1: { check: 0.0128, raise: 0.0052, call: 0.0073 }, 2: { check: 0.0017, raise: 0.0012, fold: 0.0031 } };
/** What an action the app calls uncertain comes out behind, in bb, or null where it is in doubt for another reason: the grade keeps no loss then. */
const nearOf = (a, i) => (a.s > 0 && typeof a.off === "number" && a.f[i] < 15 && Array.isArray(a.e) ? Math.max(...a.e) - a.e[i] : null);
/** Chance of each kind of action, then of each size, for a player who errs more the closer the choices are. */
function chances(p, who) {
  const pot = Math.max(1, p.a.pot || 1);
  const kinds = [...new Set(p.kinds)];
  const lapse = who.lapse ?? 0;
  const out = Array(p.x.length).fill(0);
  // An answer the app calls uncertain has no loss there, but the player feels the same difference as before.
  if (p.G.every((g, i) => g[1] !== null || nearOf(p.a, i) !== null)) {
    const t = who.blur ?? 0.03;
    const cost = (i) => {
      const c = (p.G[i][1] ?? nearOf(p.a, i)) / pot;
      return who.exact && c > 0 && c < 0.045 ? Math.max(0, c - (LEAN[p.a.s]?.[p.kinds[i]] || 0)) : c;
    };
    const top = kinds.map((k) => Math.min(...p.kinds.map((q, i) => (q === k ? cost(i) : 9))));
    const w = top.map((c) => Math.exp(-c / t));
    const s = sum(w);
    kinds.forEach((k, j) => {
      const of = p.kinds.map((q, i) => (q === k ? i : -1)).filter((i) => i >= 0);
      const v = of.map((i) => Math.exp(-(cost(i) - top[j]) / t) * (0.2 + p.a.f[i] / 100));
      const n = sum(v);
      const share = (1 - lapse) * (w[j] / s) + lapse / kinds.length;
      of.forEach((i, y) => (out[i] = share * (v[y] / n)));
    });
    return out;
  }
  // Without prices: near the solver's own mix, with slips that are likelier where the chart changes plan.
  const e = Math.min(0.9, (who.slip ?? 0.2) * [0.35, 0.9, 1.4][p.h ?? 2]);
  p.x.forEach((_, i) => (out[i] = (1 - e) * (p.a.f[i] / 100) + e * (1 / kinds.length) / p.kinds.filter((k) => k === p.kinds[i]).length));
  return out;
}
/**
 * The players of test/practice/choice.mjs: simple rules by the look of the hand (habits.js), the right play instead of them with the chance `sees`, and a slip now and then.
 * `leak(p)`: the kind of play they make there instead, `much` of the time.
 */
function byLook(p, who, much) {
  const of = (k) => p.kinds.map((q, i) => (q === k ? i : -1)).filter((i) => i >= 0);
  const best = p.kinds[p.best];
  const fit = (k) => (of(k).length ? k : k === "raise" && of("call").length ? "call" : of("check").length ? "check" : k === "call" && of("raise").length ? "raise" : "fold");
  const says = (p.say ??= sayingsOf({ ...p.a, x: p.x }));
  const say = (id) => says.find((y) => y.id === id)?.kind;
  const look = fit((p.a.s ? say("rules") : say("looks")) ?? (p.face ? "fold" : "check"));
  const kinds = [...new Set(p.kinds)];
  const w = Object.fromEntries(kinds.map((k) => [k, who.slips / kinds.length]));
  w[best] += (1 - who.slips) * who.sees;
  w[look] += (1 - who.slips) * (1 - who.sees);
  const bad = who.leak?.(p);
  if (bad && of(fit(bad)).length) for (const k of kinds) w[k] = (1 - much) * w[k] + (k === fit(bad) ? much : 0);
  return p.x.map((_, i) => ((l) => (i === l.reduce((a, b) => (p.a.f[b] > p.a.f[a] ? b : a)) ? w[p.kinds[i]] : 0))(of(p.kinds[i])));
}
/** Move a share of the choices from some kinds of action to another. */
function lean(q, p, from, to, share) {
  const goal = p.kinds.map((k, i) => (k === to ? i : -1)).filter((i) => i >= 0);
  if (!goal.length) return q;
  const out = [...q];
  let moved = 0;
  p.kinds.forEach((k, i) => {
    if (!from.includes(k) || k === to) return;
    moved += out[i] * share;
    out[i] *= 1 - share;
  });
  const best = goal.reduce((a, b) => (p.a.f[b] > p.a.f[a] ? b : a));
  out[best] += moved;
  return out;
}

/**
 * The habits. `at(p)`: where it shows. `play(q, p, much)`: what it does to the chances. `says(leak)`: does a finding of the
 * app name it: 2 exactly, 1 in part (the right action or the right place, but not both), 0 not at all.
 * `topics`: what the plan should then be about. `drills`: what practice should then deal more of.
 */
const act = (l, place, k) => l.focus?.act === k && String(l.focus?.place || "").startsWith(place);
const drillIn = (l, ids) => (l.id.startsWith("drill-") && ids.includes(l.drill) ? 1 : 0);
export const HABITS = {
  "folds rivers": {
    at: (p) => p.a.s === 3 && p.face && !p.strong, play: (q, p, m) => lean(q, p, ["call", "raise"], "fold", m),
    says: (l) => (act(l, "facing", "fold") ? (l.focus.street === 3 ? 2 : 1) : drillIn(l, ["river-call"]) || (l.id.startsWith("area-") && l.focus.street === 3 && l.focus.place === "facing" ? 1 : 0)), topics: ["river-call"], drills: ["river-call", "mw-late"],
  },
  "calls from the blinds": {
    at: (p) => !p.a.s && (p.a.p === "BB" || p.a.p === "SB") && p.face, play: (q, p, m) => lean(q, p, ["fold"], "call", m),
    says: (l) => (act(l, "pre", "call") ? (l.focus.blinds || /blind/i.test(l.title) || ["BB", "SB"].includes(l.focus.pos) ? 2 : 1) : drillIn(l, ["bb-defend", "blinds", "vs-open", "squeeze"]) || (/^seat-pre-(BB|SB)/.test(l.id) ? 1 : 0)), topics: ["bb-defence", "blind-battle", "threebet"], drills: ["bb-defend", "blinds", "vs-open", "squeeze", "vs-3bet", "vs-4bet"],
  },
  "raises from the blinds": {
    at: (p) => !p.a.s && (p.a.p === "BB" || p.a.p === "SB") && p.face, play: (q, p, m) => lean(q, p, ["fold", "call"], "raise", m),
    says: (l) => (act(l, "pre", "raise") ? (l.focus.blinds || /blind/i.test(l.title) || ["BB", "SB"].includes(l.focus.pos) ? 2 : 1) : drillIn(l, ["bb-defend", "blinds", "vs-open", "squeeze"]) || (/^seat-pre-(BB|SB)/.test(l.id) ? 1 : 0)), topics: ["bb-defence"], drills: ["bb-defend", "blinds"],
  },
  "never bluffs": {
    at: (p) => p.a.s > 0 && !p.face && (p.hk === "hands that missed" || p.hk === "draws"), play: (q, p, m) => lean(q, p, ["raise"], "check", m),
    says: (l) => (act(l, "first", "check") ? (/bluff|miss|draw/i.test(l.title + l.detail) ? 2 : 1) : drillIn(l, ["cbet-ip", "cbet-oop", "turn-barrel", "turn-probe", "river-bet", "mw-bet"]) || (/^hands-post-(hands-that-missed|draws)/.test(l.id) ? 1 : 0)), topics: ["cbet", "turn-barrel", "turn-probe", "river-bet"], drills: ["cbet-ip", "cbet-oop", "turn-barrel", "turn-probe", "river-bet"],
  },
  "one bet size": {
    at: (p) => p.a.s > 0 && p.kinds.filter((k) => k === "raise").length > 1, play(q, p, m) {
      const up = p.kinds.map((k, i) => (k === "raise" ? i : -1)).filter((i) => i >= 0);
      const t = sum(up.map((i) => q[i]));
      const out = [...q];
      up.forEach((i, j) => (out[i] = (1 - m) * q[i] + (j ? 0 : m * t)));
      return out;
    },
    says: (l) => (l.id.startsWith("sizing") ? 2 : 0), topics: ["sizing", "river-bet", "cbet"], drills: ["cbet-ip", "cbet-oop", "river-bet", "turn-barrel"],
  },
  "bets too often": {
    at: (p) => p.a.s > 0 && !p.face && !p.strong, play: (q, p, m) => lean(q, p, ["check"], "raise", m),
    says: (l) => (act(l, "first", "raise") ? 2 : l.id.startsWith("area-") && l.focus.place === "first" ? 1 : 0), topics: ["cbet", "turn-barrel", "turn-probe", "river-bet"], drills: ["cbet-ip", "cbet-oop", "turn-barrel", "turn-probe", "river-bet"],
  },
  "raises bets too often": {
    at: (p) => p.a.s > 0 && p.face && !p.strong, play: (q, p, m) => lean(q, p, ["fold", "call"], "raise", m),
    says: (l) => (act(l, "facing", "raise") ? 2 : l.id.startsWith("area-") && l.focus.place === "facing" ? 1 : 0), topics: ["facing-cbet", "turn-defence", "river-call", "checkraise"], drills: ["vs-cbet", "turn-defence", "river-call", "vs-raise"],
  },
  "calls down too light": {
    at: (p) => p.a.s > 1 && p.face && !p.strong, play: (q, p, m) => lean(q, p, ["fold"], "call", m),
    says: (l) => (act(l, "facing", "call") ? (l.focus.street === 1 ? 1 : 2) : l.id.startsWith("area-") && l.focus.place === "facing" && l.focus.street > 1 ? 1 : 0), topics: ["turn-defence", "river-call"], drills: ["turn-defence", "river-call"],
  },
  "cold-calls": {
    at: (p) => !p.a.s && p.face && p.a.p !== "BB" && p.a.p !== "SB" && p.kinds.includes("call"), play: (q, p, m) => lean(q, p, ["fold", "raise"], "call", m),
    says: (l) => (act(l, "pre", "call") ? (l.focus.spot === "blinds" ? 0 : 2) : /^area-pre-(vs|limpers)/.test(l.id) ? 1 : 0), topics: ["threebet", "ranges", "facing-threebet", "limpers"], drills: ["vs-open", "squeeze"],
  },
  // Only the small blind is offered a limp when nobody is in yet.
  limps: {
    at: (p) => !p.a.s && !/\|.*[rca]/.test(p.a.k.replace(/^pf/, "")) && p.kinds.includes("call"), play: (q, p, m) => lean(q, p, ["fold", "raise"], "call", m),
    says: (l) => (l.id === "pre-open-call" ? 2 : act(l, "pre", "call") || l.id === "area-pre-open" ? 1 : 0), topics: ["blind-battle", "opening", "ranges"], drills: ["blinds", "short"],
  },
  "folds to small bets": {
    at: (p) => p.a.s > 0 && p.face && !p.strong && p.a.tc / (p.a.pot + p.a.tc) <= 0.225, play: (q, p, m) => lean(q, p, ["call", "raise"], "fold", m),
    says: (l) => (l.id === "facing-fold-small" ? 2 : act(l, "facing", "fold") ? 1 : l.id.startsWith("area-") && l.focus.place === "facing" ? 1 : 0), topics: ["facing-cbet", "river-call"], drills: ["vs-cbet", "river-call"],
  },
  "one pair with many in": {
    at: (p) => p.sit.pot === "multi" && (p.hk === "top pairs and overpairs" || p.hk === "middle and small pairs"), play: (q, p, m) => (p.face ? lean(q, p, ["fold"], "call", m) : lean(q, p, ["check"], "raise", m)),
    says: (l) => (l.focus?.pot === "multi" ? (l.focus.act ? 2 : 1) : drillIn(l, ["mw-bet", "mw-face", "mw-limp", "mw-late"]) || (/^hands-post-(top|middle)/.test(l.id) || act(l, "facing", "call") || act(l, "first", "raise") ? 1 : 0)), topics: ["multiway", "limpers"], drills: ["mw-bet", "mw-face", "mw-limp", "mw-late"],
  },
  "bluffs into several players": {
    at: (p) => p.sit.pot === "multi" && !p.face && !p.strong && !/pairs/.test(p.hk || ""), play: (q, p, m) => lean(q, p, ["check"], "raise", m),
    says: (l) => (l.id === "multi-bluff" || l.id.startsWith("crowd-first-raise") ? 2 : act(l, "first", "raise") || l.focus?.pot === "multi" ? 1 : 0), topics: ["multiway", "limpers"], drills: ["mw-bet", "mw-late"],
  },
  // Two rules somebody could learn from what is dealt, if the dealing gave the answer away. They always win over judgement.
  "never folds a river": {
    at: (p) => p.a.s === 3 && p.face, play: (q, p, m) => lean(q, p, ["fold"], "call", m),
    says: (l) => (act(l, "facing", "call") ? 2 : l.id.startsWith("area-") && l.focus.place === "facing" ? 1 : 0), topics: ["river-call"], drills: ["river-call"],
  },
  "3-bet pots": {
    at: (p) => p.sit.pot === "3bet", play: (q, p, m) => q.map((x, i) => (1 - m) * x + (m * (1 / new Set(p.kinds).size)) / p.kinds.filter((k) => k === p.kinds[i]).length),
    says: (l) => (l.focus?.pot === "3bet" ? 2 : drillIn(l, ["3bet-pots"]) ? 2 : 0), topics: ["threebet-pots"], drills: ["3bet-pots"],
  },
};

/* ---------- a player's days ---------- */

/**
 * who: {name, blur, slip, lapse, habit, much, day0..}. `mood(ctx)`: how far a day or an hour changes them, given
 * {day, hour, quick}: {blur, slip, lapse, much} to be multiplied in. x: {pool, app, seed, days, perDay, start}.
 * `spots(day)`: "all" or "sure" for a player who switches in Practice; `pool` is then {all, sure}.
 * `app` are the app's own functions (see run.mjs), so the version under test decides what is dealt.
 */
export function live(who, { pool, app, seed = 1, days = 28, perDay = 30, start = new Date(2026, 8, 7, 12).getTime(), look = () => {}, each = 1, steer = true, spots: which = null }) {
  const r = rng(seed);
  const sessions = [];
  const cards = new Map();
  const recent = [];
  const dealt = []; // {t, d, how: "card" | "daily" | "endless", here: is this where the habit shows, q: how likely each action was, q0: without the habit}
  let daily = null;
  let test0 = null; // the re-test under way
  let n = 0;
  let hardNow = false;
  let today = 0;
  const habit = HABITS[who.habit];
  const pools = pool;
  let drillsOf;
  const open = () => (drillsOf = app.DRILLS.filter((d) => pool.drills.includes(d.id)));
  if (!which) open();

  const pickSpot = (id, pr, like) => {
    const lv = pr.level >= 2.5 ? 3 : pr.level >= 1.5 ? 2 : 1;
    let l = pool.by.get(id + lv) || pool.by.get(id + 2) || [];
    const d = app.drill(id);
    const tune = steer ? app.tuned(pr, d) : {};
    if (d.multi) delete tune.tend; // multiway.js does not look at it
    if (tune.weak && !like) l = pool.by.get(id + lv + "weak") || l;
    if (like) {
      const m = l.filter((p) => p.hk === like.hk && p.face === like.face && p.a.s === like.a.s && p.kinds[p.best] === like.kinds[like.best] && (p.a.s || p.a.k === like.a.k));
      const wide = m.length ? m : l.filter((p) => p.face === like.face && p.a.s === like.a.s && p.kinds[p.best] === like.kinds[like.best]);
      l = wide.length ? wide : l;
    }
    // As in the generator: seats the player needs and hands that go against a habit are dealt more often.
    // On "Hard" only hands that simple rules get wrong are dealt (who.hard: the share of a day's hands that is).
    hardNow = !like && who.hard && r() < who.hard(today);
    if (hardNow) {
      const all = [1, 2, 3].flatMap((x) => pool.by.get(id + x) || []).filter((p) => (p.tough ??= isTough({ ...p.a, x: p.x })));
      if (all.length) return all[Math.floor(r() * all.length)];
      hardNow = false;
    }
    for (let go = 0; ; go++) {
      const p = l[Math.floor(r() * l.length)];
      const at = p.kinds.map((k, i) => (k === tune.tend ? p.a.f[i] / 100 : 0));
      const w = ((tune.pos?.[p.a.p] ?? 1) / 3.3) * (tune.tend && p.kinds.includes(tune.tend) ? (0.5 + 2 * (1 - sum(at))) / 2.5 : 1);
      if (go > 40 || r() < w) return p;
    }
  };
  /** Spots of a re-test: `worth` says what each tells, as when they are dealt. Spots with `lv` "test" come up nowhere else: they were looked for, as the app looks for them. */
  function testSpots({ drills, worth, spots, other }) {
    const l = [1, 2, 3, "test"].flatMap((lv) => drills.flatMap((id) => pool.by.get(id + lv) || [])).map((p) => ({ p, w: worth({ ...p.a, x: p.x }) }));
    const take = (from, n) => {
      const out = [];
      while (out.length < n && from.length) {
        const i = drawBy(from.map((y) => (y.w.tell || 1)), r);
        out.push(from.splice(i, 1)[0].p);
      }
      return out;
    };
    const b = take(l.filter((y) => y.w.other), other);
    return [...take(l.filter((y) => y.w.tell), spots - b.length), ...b].sort(() => r() - 0.5);
  }
  function answer(p, ctx, how, card) {
    const mood = who.mood?.(ctx) || {};
    const now = { ...who, blur: who.blur * (mood.blur ?? 1), slip: who.slip * (mood.slip ?? 1), lapse: (who.lapse ?? 0) + (mood.lapse ?? 0) };
    const byRule = who.sees !== undefined;
    let q = byRule ? byLook(p, { ...who, sees: mood.sees ?? who.sees }, mood.much ?? who.much ?? 0) : chances(p, now);
    const much = habit && (who.much ?? 0.5) * (mood.much ?? 1);
    const q0 = q; // without the habit
    if (habit && much > 0 && habit.at(p)) q = habit.play(q, p, much);
    const i = drawBy(q, r);
    const [g, l, cl] = p.G[i];
    const right = sum(q.map((x, j) => (p.G[j][0] === "best" || p.G[j][0] === "good" ? x : 0)));
    const a = { t: ctx.t, ...p.a, a: i, g, l, ...(cl && { cl: 1 }), ...(who.sure && { conf: r() < who.sure(right) ? "sure" : "unsure" }), ...(hardNow && { hc: 1 }) };
    dealt.push({ t: ctx.t, d: p.a.d, how, right, here: !!(habit?.at(p) || who.leak?.(p)), day: ctx.day, wrong: g !== "best" && g !== "good", p, q, q0 });
    const score = { best: 100, good: 100, inaccuracy: 60, mistake: 25, blunder: 0 }[g];
    app.remember(cards, how === "retest" ? null : card, a, score, ctx.t, p);
    if (how === "retest") {
      if (daily?.focus !== card || daily.day !== ctx.day) sessions.push((daily = { start: ctx.t, drill: "retest", mode: "retest", focus: card, ...(!process.env.SWEEP && { since: test0.at }), hands: [], day: ctx.day }));
    } else if (!daily || daily.hands.length >= 100 || daily.day !== ctx.day || daily.mode !== how2(how)) sessions.push((daily = { start: ctx.t, drill: "mixed", mode: how2(how), hands: [], day: ctx.day }));
    daily.hands.push(a);
    recent.push(p.a.d);
    n++;
    return score;
  }
  const how2 = (h) => (h === "endless" || h === "retest" ? h : "daily");

  for (let day = 0; day < days; day++) {
    if (who.off?.(day, r)) continue;
    today = day;
    hardNow = false;
    if (which) {
      app.allSpots(which(day) === "all");
      pool = pools[which(day)];
      open();
    }
    const hour = who.hour ? who.hour(day, r) : 0;
    let t = start + day * DAY + hour * 36e5 + Math.floor(r() * 36e5);
    const quick = who.quick ? who.quick(day, r) : false;
    const tick = () => (t += (quick ? 4000 : 18000) + r() * (quick ? 4000 : 30000));
    const state = app.today({ sessions, cards, now: t, day, drills: drillsOf, random: r });
    const local = new Date(t).getHours();
    const ctx = () => ({ day, hour: local, quick, t: Math.round(tick()) });
    for (const it of state.todo) {
      if (it.t === "ask") continue;
      const c = it.t === "card" && cards.get(it.card);
      const p = c ? pickSpot(c.p.a.d, state.pr, c.p) : pickSpot(it.id, state.pr);
      answer(p, ctx(), c ? "card" : "daily", c ? it.card : null);
    }
    // A re-test is taken on the day it is offered.
    const test = (test0 = app.retest?.(sessions, t));
    const spots = test ? testSpots(test) : [];
    if (spots.length >= 10) for (const p of spots) answer(p, ctx(), "retest", test.id);
    let pr = null;
    for (let k = 0; k < Math.max(0, perDay - state.todo.length - (spots.length >= 10 ? spots.length : 0)); k++) {
      if (who.most && n >= who.most) break;
      if (k % 12 === 0) pr = app.profile(sessions, k === 0 || steer === "often" ? analyse2(app, sessions) : pr.found);
      let c = null;
      if (k % 6 === 4) c = app.due(cards, t).find((x) => !x.used);
      const id = c ? c.p.a.d : app.next(pr, recent, drillsOf).id;
      if (c) c.used = day + 1;
      answer(pickSpot(id, pr, c?.p), ctx(), c ? "card" : "endless", c?.id);
    }
    cards.forEach((c) => delete c.used);
    if (day % each === each - 1 || day === days - 1) look({ day, n, t, sessions, cards, dealt, state });
    if (who.most && n >= who.most) break;
  }
  return { sessions, cards, dealt, n };
}
const analyse2 = (app, s) => (app.analyse || analyse)(s);
export { flatten };

/* ---------- who they are ---------- */

const plain = { blur: 0.03, slip: 0.25, lapse: 0.02 };
/** How often they say "sure", by how likely they are to be right: somebody who knows it, and somebody who nearly always feels sure. */
const honest = (right) => Math.min(0.95, Math.max(0.05, (right - 0.6) / 0.3));
const always = () => 0.92;
export const WHO = {
  // One habit each, on top of ordinary noise. `much`: how often the habit wins over the player's judgement where it shows.
  "folds rivers": { ...plain, habit: "folds rivers", much: 0.5 },
  "calls from the blinds": { ...plain, habit: "calls from the blinds", much: 0.5 },
  "raises from the blinds": { ...plain, habit: "raises from the blinds", much: 0.4 },
  "never bluffs": { ...plain, habit: "never bluffs", much: 0.95 },
  "one bet size": { ...plain, habit: "one bet size", much: 1 },
  "bets too often": { ...plain, habit: "bets too often", much: 0.4 },
  "raises bets too often": { ...plain, habit: "raises bets too often", much: 0.25 },
  "calls down too light": { ...plain, habit: "calls down too light", much: 0.5 },
  "cold-calls": { ...plain, habit: "cold-calls", much: 0.5 },
  limps: { ...plain, habit: "limps", much: 0.6 },
  "folds to small bets": { ...plain, habit: "folds to small bets", much: 0.5 },
  "one pair with many in": { ...plain, habit: "one pair with many in", much: 0.6 },
  "bluffs into several players": { ...plain, habit: "bluffs into several players", much: 0.4 },
  "3-bet pots": { ...plain, habit: "3-bet pots", much: 0.6 },
  "never folds a river": { ...plain, habit: "never folds a river", much: 1 },
  "always bluffs into several": { ...plain, habit: "bluffs into several players", much: 1 },
  // No habit. Four levels, one of them making its slips anywhere and not mostly in close spots.
  "noise, strong": { blur: 0.012, slip: 0.1, lapse: 0.01 },
  "noise, middling": { ...plain },
  "noise, weak": { blur: 0.07, slip: 0.5, lapse: 0.06 },
  "noise, weak, exact": { blur: 0.07, slip: 0.5, lapse: 0.06, exact: true },
  "noise, middling, exact": { ...plain, exact: true },
  "noise, careless": { blur: 0.015, slip: 0.2, lapse: 0.15 },
  // They say how sure they are before each answer.
  "honest, strong": { blur: 0.012, slip: 0.1, lapse: 0.01, sure: honest },
  "honest, middling": { ...plain, sure: honest },
  "honest, weak": { blur: 0.07, slip: 0.5, lapse: 0.06, sure: honest },
  "always sure, strong": { blur: 0.012, slip: 0.1, lapse: 0.01, sure: always },
  "always sure, middling": { ...plain, sure: always },
  "always sure, weak": { blur: 0.07, slip: 0.5, lapse: 0.06, sure: always },
  // Change over time.
  "improves after two weeks": { ...plain, habit: "folds rivers", much: 0.6, mood: ({ day }) => (day < 14 ? {} : { blur: 0.5, slip: 0.5, much: 0.15 }) },
  // The habit goes once it has been worked on for a while; whether it is seen going is the question.
  ...Object.fromEntries([["folds rivers", 0.6], ["calls from the blinds", 0.5], ["never bluffs", 0.95], ["one pair with many in", 0.6], ["one bet size", 1], ["folds to small bets", 0.5], ["bets too often", 0.4], ["raises bets too often", 0.25], ["calls down too light", 0.5]].map(([habit, much]) => [`learns: ${habit}`, { ...plain, habit, much, mood: ({ day }) => ({ much: Math.max(0.15, Math.min(1, (28 - day) / 10)) }) }])),
  "never changes": { ...plain, habit: "folds rivers", much: 0.4 },
  "worse when quick": { ...plain, quick: (d, r) => r() < 0.4, mood: ({ quick }) => (quick ? { blur: 2.5, slip: 2, lapse: 0.12 } : {}) },
  "worse when late": { ...plain, hour: (d, r) => (r() < 0.4 ? 12 : 3), mood: ({ hour }) => (hour >= 23 || hour < 5 ? { blur: 2.5, slip: 2, lapse: 0.12 } : {}) },
  "forty answers": { ...plain, habit: "folds rivers", much: 0.5, most: 40 },
  "forty answers, no habit": { ...plain, most: 40 },
};
