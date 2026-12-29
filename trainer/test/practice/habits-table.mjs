// The table over what habits.mjs wrote down: how often a blind habit is marked wrong, and what it scores beside the solver's own mix.
//   node trainer/test/practice/habits-table.mjs FILE.jsonl
import fs from "node:fs";
import { rng } from "../core/shim.mjs";
const rows = fs.readFileSync(process.argv[2], "utf8").trim().split("\n").map(JSON.parse);
const rnd = rng(3);
const up = (t) => /^[br]/.test(t);
const HABITS = { bet: { "always bet": up, "always check": (t) => t[0] === "x" }, face: { "always fold": (t) => t[0] === "f", "always call": (t) => t[0] === "c" } };
const pc = (x) => String(Math.round(x * 100)).padStart(3) + "%";
const mean = (l) => l.reduce((a, b) => a + b, 0) / (l.length || 1);
/** The play of a habit that is graded best where it has several (bet sizes): the habit at its luckiest. */
const luck = (r, has) => { const l = r.acts.map((t, i) => i).filter((i) => has(r.acts[i])); return l.length ? l.reduce((a, i) => ((r.sc[i] ?? 100.5) > (r.sc[a] ?? 100.5) ? i : a), l[0]) : null; };
const drills = [...new Set(rows.map((r) => r.d))];
console.log("drill          level  spots  hands | habit         wrong  ungraded  score | second habit  wrong  ungraded  score | solver mix: wrong score | solver bets/folds");
for (const d of drills) for (const lv of [1, 2, 3, 0]) {
  const l = rows.filter((r) => r.d === d && (!lv || r.level === lv));
  if (!l.length) continue;
  const h = HABITS[l[0].acts.some((t) => t[0] === "f") ? "face" : "bet"];
  const cell = Object.entries(h).map(([n, has]) => {
    const p = l.map((r) => { const i = luck(r, has); return i === null ? null : r.sc[i]; }), can = l.map((r) => luck(r, has) !== null);
    const g = p.filter((x, i) => can[i] && x !== null);
    return `${n.padEnd(12)} ${pc(p.filter((x, i) => can[i] && x !== null && x < 100).length / l.length)}   ${pc(p.filter((x, i) => can[i] && x === null).length / l.length)}     ${String(Math.round(mean(g))).padStart(3)}`;
  });
  const mix = l.map((r) => { let t = rnd(); let i = r.f.findIndex((f) => (t -= f) < 0); return r.sc[i < 0 ? r.f.indexOf(Math.max(...r.f)) : i]; }).filter((x) => x !== null);
  const first = Object.values(h)[0];
  console.log(`${d.padEnd(14)} ${lv || "all"}`.padEnd(20), String(l.length).padStart(5), String(new Set(l.map((r) => r.k + r.c)).size).padStart(6), "|", cell.join(" | "), "|", pc(mix.filter((x) => x < 100).length / mix.length), String(Math.round(mean(mix))).padStart(4), "|", pc(mean(l.map((r) => r.f.reduce((a, f, i) => a + (first(r.acts[i]) ? f : 0), 0)))));
}
