// How often does the app find what is wrong with a player, and how often does it claim something that is not there?
//
//   [POOL=<file from deal-pool.mjs>] [WEB=<other copy>/web/js/] nice -n 15 node trainer/test/progress/run.mjs [players each] [days] [answers a day] ["name;name"] [--json FILE]
import { lostRiver, noLonger, riversToday } from "../../web/js/guessed-answers.js";
import { flatten } from "../../web/js/leaks.js";
import { THREE, wrongFromKey } from "../../web/js/menu.js";
import { GRADES, RIVERS, grade, margin, readAct } from "../../web/js/model.js";
import fs from "node:fs";
import zlib from "node:zlib";
import { rng } from "../core/shim.mjs";
import { DAY, HABITS, WHO, live, readPool } from "./players.mjs";
import { loadApp } from "./the-app.mjs";

const args = process.argv.slice(2);
const json = args.includes("--json") ? args.splice(args.indexOf("--json"), 2)[1] : null;
const [each = 20, days = 28, perDay = 40, only] = args;
const AT = [50, 100, 200, 400, 800];
const pc = (x) => (x === null || Number.isNaN(x) ? "-" : Math.round(100 * x) + "%");
const mean = (l) => (l.length ? l.reduce((a, b) => a + b, 0) / l.length : NaN);
const mid = (l) => [...l].sort((a, b) => a - b)[Math.floor(l.length / 2)];

/** The decisions kept with the tests, or a larger file from deal-pool.mjs. */
const GOAL = { 1: 0.005, 2: 0.002, 3: 0.0005 }; // how far the app solves each street now (LIMIT in flop-pool.js, LATE in tree.js)
/**
 * The spots were dealt when answers after the flop were graded without a margin for what their solution can be off by. Their wrong answers are
 * graded again here by the app's own rule, as if they had been solved to today's goals. The values themselves are those of that time.
 * On flops that rule has no grade for a size, as for every stored flop.
 */
export function today(x) {
  const a = x.a;
  const far = GOAL[a.s];
  if (!far || !a.e || /^mw/.test(a.k)) return x;
  const { ac, ...rest } = a;
  const d = { street: a.s, freq: a.f.map((f) => f / 100), ev: a.e, pot: a.pot, toCall: a.tc || 0, acts: a.acts.map(readAct), exploit: far, ...(a.s === 1 && { view: { close: THREE, wrong: wrongFromKey(a.k) } }) };
  const m = margin(d);
  return { ...x, a: { ...rest, off: far, ...(m > 0.005 && { ac: m }) }, G: x.G.map((g, i) => {
    if (GRADES[g[0]].score === 100) return g;
    const n = grade(d, i);
    return [n.grade, n.loss === null ? null : Math.round(n.loss * 1000) / 1000, n.close ? 1 : 0];
  }) };
}
/**
 * What a call cost (`tc`) is kept with answers since 23 December 2026, after these spots were dealt. Without it no bet counts as small, so a player who "folds to small bets" had
 * no habit at all here, and the app was right to find none. A raise is always to the bet and three quarters of the pot after a call, so the raise on offer tells the bet, unless it is
 * all-in. On two newer files of 19,700 bets that keep `tc` this was right wherever it said something, 13,000 times. Where it says nothing the price stays unknown, as in old answers.
 */
const BETS = [0.33, 0.5, 0.75, 1, 1.3, 1.5];
export function priced(x) {
  const { a } = x;
  const up = a.acts.find((t) => /^r[\d.]+$/.test(t));
  if (!a.s || a.tc !== undefined || a.acts[0] !== "f" || !up) return x;
  const bet = (parseFloat(up.slice(1)) - 0.75 * a.pot) / 1.75;
  return BETS.some((b) => Math.abs(bet / (a.pot - bet) - b) < 0.012) ? { ...x, a: { ...a, tc: Math.round(bet * 100) / 100 } } : x;
}
/** Practice deals no spot with several players that is not graded (DOUBT in multiway-lib.js). The file still has some, from when they were. */
const gone = (a) => String(a.k).startsWith("mw|") && noLonger(a);
const readAll = (file) => readPool((/gz$/.test(String(file)) ? zlib.gunzipSync(fs.readFileSync(file)) : fs.readFileSync(file)).toString().trim().split("\n").map((l) => JSON.parse(l)).filter((p) => !gone(p.a)).map((p) => JSON.stringify(today(priced(p)))).join("\n"));
/** Rivers with several players as they are graded now: a play that lost its mark since (RIVERS in model.js) has none here either, and the rest are answers of today.
 * Where the best play has none, Practice does not deal the hand (`gradable` in multiway.js), so it is not in here.
 * Those in pool.jsonl.gz were dealt anew on 31 December 2026 (180 for each of the four drills), so this matters for older files. */
export async function poolOf(file = new URL("pool.jsonl.gz", import.meta.url)) {
  const pool = readAll(file);
  await riversToday(pool.all.map((p) => p.a));
  for (const p of pool.all) {
    if (p.a.s !== 3 || !String(p.a.k).startsWith("mw|")) continue;
    p.G = p.G.map((g, i) => (lostRiver(p.a, i) ? ["unsure", null, 0] : g));
    p.a.rv = RIVERS;
  }
  // Before the flop too: of the 3,000 such hands 276 still count (1 January 2027). The rest are of kinds without a grade, which Practice does not deal any more, and a player who answered them here would seem to practise for nothing.
  const counts = (p) => p.a.s || flatten([{ start: 1, hands: [{ ...p.a, t: 2, a: p.best, g: p.G[p.best][0], l: p.G[p.best][1] }] }]).length > 0;
  const dealt = (p) => counts(p) && (p.a.s !== 3 || !String(p.a.k).startsWith("mw|") || p.G[p.best][0] !== "unsure");
  pool.all = pool.all.filter(dealt);
  for (const [k, l] of pool.by) pool.by.set(k, l.filter(dealt));
  pool.drills = pool.drills.filter((id) => [1, 2, 3].some((lv) => pool.by.get(id + lv)?.length)); // closed drills are not practised
  return pool;
}
/** One player's weeks, watched every day. */
export function follow(name, app, pool, seed, o = {}) {
  const who = WHO[name];
  const habit = HABITS[who.habit];
  const looks = [];
  Math.random = rng(seed * 31 + 5); // the app's own choices are repeatable too
  const a = app();
  const out = live(who, { pool, app: a, seed, days: o.days, perDay: o.perDay, steer: o.steer ?? true, look({ day, n, t, sessions, dealt, state }) {
    const x = a.analyse(sessions);
    const all = a.L.flatten(sessions);
    const says = x.leaks.map((l) => (habit ? habit.says(l) : 0));
    const d = a.K.direction(all);
    looks.push({ day, n, score: x.score, leaks: x.leaks.map((l, i) => ({ id: l.id, title: l.title, detail: l.detail, says: says[i], early: /early sign/i.test(l.detail) })), says, dir: d.say, diff: d.diff, topic: a.plan.topic, planLeak: a.plan.leak,
      base: a.plan.base, now: a.P.progress(a.plan, { sessions, lessons: {} }).now, waiting: state.waiting, compare: a.P.compared ? a.P.compared(a.plan, { sessions }) : undefined, moods: (x.moods || []).map((m) => m.id), signs: (x.signs || []).map((l) => (habit ? habit.says(l) : 0)), fixed: (x.fixed || []).map((l) => l.id), signTitles: (x.signs || []).map((l) => l.title),
      gains: a.gains(sessions, x), worst: a.K.skillMap(all).worst[0]?.id || null, habits: a.K.habits(all).flatMap((h) => ["facing", "first"].filter((k) => h[k]?.off).map((k) => `${h.street}-${k}-${h[k].dir > 0 ? "more" : "less"}-${h[k].off}`)) });
  } });
  return { name, seed, looks, plans: a.plans, dealt: out.dealt.map((d) => [d.how, d.here, d.day, d.wrong]), left: out.cards.size, n: out.n };
}

/** The look nearest to a number of answers, from it on. */
const lookAt = (r, n) => r.looks.find((l) => l.n >= n);
export function report(name, runs) {
  const habit = HABITS[WHO[name].habit];
  const row = {};
  for (const n of AT) {
    const l = runs.map((r) => lookAt(r, n)).filter(Boolean);
    if (!l.length) continue;
    row[n] = { of: l.length, found: habit ? mean(l.map((x) => +x.says.some((s) => s > 0))) : null, exact: habit ? mean(l.map((x) => +x.says.some((s) => s === 2))) : null, first: habit ? mean(l.map((x) => +(x.says[0] > 0))) : null,
      wrong: mean(l.map((x) => +x.leaks.some((k) => !k.says))), claims: mean(l.map((x) => x.leaks.length)), extra: mean(l.map((x) => x.leaks.filter((k) => !k.says).length)), hint: habit ? mean(l.map((x) => +[...x.says, ...x.signs].some((s) => s > 0))) : null, wrongHint: mean(l.map((x) => +x.signs.some((s) => !s))) };
  }
  const looks = runs.flatMap((r) => r.looks);
  // From when on is it on the list in four looks of five?
  const stays = habit ? runs.map((r) => {
    for (let i = 0; i < r.looks.length; i++) if (r.looks[i].says.some((s) => s > 0) && mean(r.looks.slice(i).map((x) => +x.says.some((s) => s > 0))) >= 0.8) return r.looks[i].n;
    return Infinity;
  }) : [];
  const dirs = (f) => {
    const l = looks.filter((x) => x.dir !== "few" && f(x));
    return { up: mean(l.map((x) => +(x.dir === "up"))), down: mean(l.map((x) => +(x.dir === "down"))) };
  };
  const ever = (s, f = () => true) => mean(runs.map((r) => +r.looks.some((x) => x.dir === s && f(x))));
  const half = days / 2;
  const dealt = runs.flatMap((r) => r.dealt);
  const share = (how) => mean(dealt.filter((d) => d[0] === how && d[2] >= 5).map((d) => +d[1]));
  const cmp = looks.filter((l) => l.base && l.now && l.now.n >= 20);
  const mood = (m) => mean(looks.filter((l) => l.n >= 400).map((l) => +l.moods.includes(m)));
  const gained = mean(runs.map((r) => +r.looks.some((l) => l.gains?.length)));
  const praise = mean(runs.map((r) => +r.looks.some((l) => l.fixed.length)));
  return { gained, quick: mood("quick"), latenight: mood("late"), praise, everWrong: mean(runs.map((r) => +r.looks.some((l) => l.leaks.some((k) => !k.says)))), row, stays: habit ? mid(stays) : null, dir: { early: dirs((x) => x.day < 14), late: dirs((x) => x.day >= 14), everUp: ever("up"), everDown: ever("down") }, half,
    plan: habit ? mean(looks.filter((l) => l.n >= 200).map((l) => +habit.topics.includes(l.topic))) : null, changes: mean(runs.map((r) => r.plans.length)),
    better: mean(cmp.map((l) => +(l.compare !== undefined ? l.compare?.say === "up" : l.now.score > l.base.score + 3))), gain: mean(cmp.map((l) => l.now.score - l.base.score)),
    daily: share("daily"), endless: share("endless"), card: share("card"), waiting: mean(runs.map((r) => r.looks.at(-1).waiting)), left: mean(runs.map((r) => r.left)), score: mean(runs.map((r) => r.looks.at(-1).score)) };
}
function print(name, x, n) {
  console.log(`\n${name}  (${n} players, ends at ${x.score.toFixed(0)} points)`);
  for (const [k, v] of Object.entries(x.row)) console.log(`  ${k.padStart(4)} answers: ${v.found === null ? "" : `found ${pc(v.found)}, exactly ${pc(v.exact)}, first ${pc(v.first)}; `}other claims in ${pc(v.wrong)} of looks, ${v.extra.toFixed(1)} each${v.hint !== null || v.wrongHint ? `; with early signs found ${pc(v.hint)}, other signs in ${pc(v.wrongHint)}` : ""}`);
  if (x.stays !== null) console.log(`  on the list for good after ${x.stays} answers (median); plan on it ${pc(x.plan)} of the time from 200 answers`);
  console.log(`  getting better? first two weeks up ${pc(x.dir.early.up)} down ${pc(x.dir.early.down)}, later up ${pc(x.dir.late.up)} down ${pc(x.dir.late.down)}; ever up ${pc(x.dir.everUp)}, ever down ${pc(x.dir.everDown)}`);
  console.log(`  any other claim on any day: ${pc(x.everWrong)}; says worse when quick ${pc(x.quick)}, late ${pc(x.latenight)} (from 400 answers); told that a focus has become rarer ${pc(x.gained)}`);
  console.log(`  plans ${x.changes.toFixed(1)}; plan says better ${pc(x.better)}, by ${x.gain.toFixed(1)} points`);
  console.log(`  where the habit shows: daily ${pc(x.daily)}, endless ${pc(x.endless)}, repeats ${pc(x.card)}; missed ideas waiting ${x.waiting.toFixed(0)} of ${x.left.toFixed(0)}`);
}

if (process.argv[1]?.endsWith("run.mjs")) {
  const pool = await poolOf(process.env.POOL);
  const app = await loadApp();
  const all = {};
  const raw = {};
  for (const name of Object.keys(WHO).filter((k) => !only || only.split(";").includes(k))) {
    const t0 = Date.now();
    const runs = Array.from({ length: +each }, (_, i) => follow(name, app, pool, (+process.env.SEED || 1000) + i * 7, { days: +days, perDay: +perDay, steer: process.env.STEER !== "0" }));
    all[name] = report(name, runs);
    raw[name] = runs.map((r) => ({ ...r, dealt: undefined }));
    print(name, all[name], runs.length);
    if (process.env.TITLES) {
      const m = new Map();
      for (const r of runs) for (const l of r.looks.filter((y) => y.n >= 200)) for (const k of l.leaks) if (!k.says) m.set(k.title, (m.get(k.title) || 0) + 1);
      console.log("   other claims: " + [...m].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, v]) => `${k} ${v}`).join("; ") + `  (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
    }
    if (json) fs.writeFileSync(json, JSON.stringify({ all, raw }));
  }
  process.exit(0);
}
