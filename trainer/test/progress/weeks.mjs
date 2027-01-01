// Three weeks of 30 to 100 hands a day, by players of whom it is known how they change: what do Home, Progress and the plan tell them after one, two and three weeks, and is it true?
//   POOL=<file from deal-pool.mjs, dealt with SURE_ONLY=1> SURE_ONLY=1 [SEED=1] [DAYS=21] nice -n 15 node trainer/test/progress/weeks.mjs [players each] [name;name] [--read: print one player's words]
import { rng } from "../core/shim.mjs";
import { live } from "./players.mjs";
import { poolOf } from "./run.mjs";
import { loadApp } from "./the-app.mjs";

const clamp = (x) => Math.max(0, Math.min(1, x));
/** From `a` to `b` over the three weeks. */
const line = (a, b) => (day) => a + (b - a) * clamp(day / 20);
const good = { sees: 0.6, slips: 0.04 };
const river = (p) => (p.a.s === 3 && p.face && !p.strong ? "fold" : null);
const weakOpen = (p) => (p.sit.spot === "open" && !p.a.s && p.kinds[p.best] === "fold" ? "raise" : null);
/** `is`: what is true of them over the three weeks: "up", "down" or "same" as a whole, and `leak`: {id: findings that name it, goes: "away" | "comes"}. */
export const THREE_WEEKS = {
  "gets better at river calls": { ...good, leak: river, mood: ({ day }) => ({ much: line(0.7, 0)(day) }), is: "up", names: /^facing-fold(-river)?$|^area-river-facing/, goes: "away" },
  "stopped folding rivers after a week": { ...good, leak: river, mood: ({ day }) => ({ much: day < 7 ? 0.7 : 0 }), is: "up", names: /^facing-fold(-river)?$|^area-river-facing/, goes: "away" },
  "does not change": { ...good, is: "same" },
  "does not change, with a leak": { ...good, leak: river, much: 0.5, is: "same", names: /^facing-fold(-river)?$|^area-river-facing/, goes: "stays" },
  "gets worse at opening": { ...good, leak: weakOpen, mood: ({ day }) => ({ much: line(0, 0.7)(day) }), is: "down", names: /^pre-(open-)?raise$|^area-pre-open/, goes: "comes" },
  "better, on harder hands each week": { ...good, mood: ({ day }) => ({ sees: line(0.45, 0.8)(day) }), hard: (day) => [0, 0.35, 0.75][Math.min(2, Math.floor(day / 7))], is: "up" },
  "the same, on harder hands each week": { ...good, hard: (day) => [0, 0.35, 0.75][Math.min(2, Math.floor(day / 7))], is: "same" },
  "better at everything": { ...good, mood: ({ day }) => ({ sees: line(0.35, 0.85)(day) }), is: "up" },
};
export const WEEKS = [7, 14, 21];
const START = new Date(2027, 0, 4, 12).getTime(); // answers from before have rules of their own (guessed-answers.js, LEFT_OUT in tutor-plan.js)

/** What the pages say on the evening of a day, by the app's own functions. */
export function said(a, app, { sessions, t, state }, X) {
  const { L, K, P } = a;
  const all = L.flatten(sessions);
  const an = L.analyse(sessions);
  const d = K.direction(all);
  const x = { sessions, analysis: an, now: t };
  return { n: all.length, plain: an.score, d, leaks: an.leaks.map((l) => ({ id: l.id, title: l.title, detail: l.detail, then: X.thenNow(l.id, all, t) })), signs: an.signs.map((l) => l.id), lean: an.lean, plan: a.plan && { title: a.plan.leakTitle || a.plan.title, leak: a.plan.leak, early: !!a.plan.early, made: a.plan.made, note: a.plan.note },
    verdict: a.plan && P.verdict(a.plan, x), works: a.plan ? P.works(a.plan, x) : [], moods: an.moods.map((m) => m.id), steps: K.trends(all), worst: K.skillMap(all).worst.slice(0, 2).map((c) => ({ name: c.name, hard: !!c.hard })), rows: K.skillMap(all).rows.map((r) => `${r.pot}-${r.side}`), state };
}
export function threeWeeks(name, app, X, pool, seed, { days = 21, every = 1 } = {}) {
  const who = THREE_WEEKS[name];
  Math.random = rng(seed * 31 + 5);
  const r = rng(seed + 99);
  const a = app();
  const looks = [];
  const out = live(who, { pool, app: a, seed, days, start: START, perDay: 30 + Math.floor(70 * r()), look: (o) => (o.day % every === every - 1 || WEEKS.includes(o.day + 1)) && looks.push({ day: o.day + 1, ...said(a, app, o, X) }) });
  return { name, seed, looks, plan: a.plan, sessions: out.sessions, dealt: out.dealt };
}

if (process.argv[1]?.endsWith("weeks.mjs")) {
  const args = process.argv.slice(2).filter((y) => y !== "--read");
  const [each = 10, only] = args;
  const pool = await poolOf(process.env.POOL);
  const app = await loadApp();
  const X = await import(new URL("leak-then.js", process.env.WEB ? `file://${process.env.WEB}/` : new URL("../../web/js/", import.meta.url)));
  const pc = (l, f) => `${Math.round((100 * l.filter(f).length) / Math.max(1, l.length))}%`;
  for (const [name, who] of Object.entries(THREE_WEEKS).filter(([k]) => !only || only.split(";").includes(k))) {
    const t0 = Date.now();
    const runs = Array.from({ length: +each }, (_, i) => threeWeeks(name, app, X, pool, (+process.env.SEED || 1) * 1000 + i * 7, { days: +process.env.DAYS || 21 }));
    console.log(`\n${name} (${runs.length} players, ${Math.round(runs.reduce((s, r) => s + r.looks.at(-1).n, 0) / runs.length)} graded answers, ${((Date.now() - t0) / 1000).toFixed(0)} s). True: ${who.is}${who.goes ? `, the leak ${who.goes}` : ""}`);
    for (const w of WEEKS) {
      const l = runs.map((r) => r.looks.find((y) => y.day === w)).filter(Boolean);
      const own = (y) => who.names && y.leaks.find((k) => who.names.test(k.id));
      const right = runs.map((r) => ((d) => d.reduce((s, y) => s + y.right, 0) / d.length)(r.dealt.filter((y) => y.day >= w - 7 && y.day < w)));
      console.log(`  week ${w / 7}: really right ${(100 * right.reduce((s, y) => s + y, 0) / right.length).toFixed(0)}%, plain score ${(l.reduce((s, y) => s + y.plain, 0) / l.length).toFixed(0)}; says better ${pc(l, (y) => y.d.say === "up")} worse ${pc(l, (y) => y.d.say === "down")} steady ${pc(l, (y) => y.d.say === "same")} early ${pc(l, (y) => y.d.say === "few")}`
        + `${who.names ? `; the leak named ${pc(l, own)}, then and now: ${["smaller", "larger", "same", "early"].map((k) => `${k} ${pc(l, (y) => own(y)?.then?.say === k)}`).join(" ")}; plan on it ${pc(l, (y) => who.names.test(y.plan?.leak || ""))}` : ""}; other leaks ${pc(l, (y) => y.leaks.some((k) => !who.names?.test(k.id)))}; week's verdict ${["up", "down"].map((k) => `${k} ${pc(l, (y) => y.verdict?.say === k)}`).join(" ")}; re-test better ${pc(l, (y) => y.works.some((k) => k.state === "better"))}, rarer in daily spots ${pc(l, (y) => y.works.some((k) => k.rarer))}, no longer stands out ${pc(l, (y) => y.works.some((k) => k.state !== "better" && !k.rarer && !k.named))}`);
    }
    const ever = (k) => pc(runs, (r) => r.looks.some((y) => y.d.say === k));
    console.log(`  on any day: better ${ever("up")}, worse ${ever("down")}; a leak "smaller" ${pc(runs, (r) => r.looks.some((y) => y.leaks.some((k) => k.then?.say === "smaller")))}, "larger" ${pc(runs, (r) => r.looks.some((y) => y.leaks.some((k) => k.then?.say === "larger")))}; verdict up ${pc(runs, (r) => r.looks.some((y) => y.verdict?.say === "up"))} down ${pc(runs, (r) => r.looks.some((y) => y.verdict?.say === "down"))}; rarer ${pc(runs, (r) => r.looks.some((y) => y.works.some((k) => k.rarer)))}`);
    if (process.argv.includes("--read")) for (const y of runs[0].looks.filter((q) => WEEKS.includes(q.day))) console.log(JSON.stringify({ ...y, state: undefined, steps: y.steps.map((s) => [s.hard, s.easy]) }, null, 1));
  }
  process.exit(0);
}
