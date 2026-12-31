// Two versions of the app judge the same answers of the same simulated players, every day. The spots are dealt by each in turn.
//
//   A=<copy>/web/js B=<copy>/web/js [POOL=...] [SEED=...] nice -n 15 node trainer/test/progress/paired.mjs [players each] [days] [answers a day] "name;name" [--json FILE]
//
// Per kind of player and dealer: how many are shown a weakness they do not have on any day, by A and by B, how many only by one of
// them (the numbers that tell a change from chance), and the days that say better or worse.
import fs from "node:fs";
import { rng } from "../core/shim.mjs";
import { HABITS, WHO, live } from "./players.mjs";
import { poolOf } from "./run.mjs";
import { loadApp } from "./the-app.mjs";

const args = process.argv.slice(2);
const json = args.includes("--json") ? args.splice(args.indexOf("--json"), 2)[1] : null;
const [each = 40, days = 28, perDay = 40, only] = args;
const pool = await poolOf(process.env.POOL);
const V = { A: await loadApp(process.env.A), B: await loadApp(process.env.B) };
/** How likely a split at least this uneven is when neither version is worse (sign test, both sides). */
export function chance(a, b) {
  const n = a + b;
  let c = 1;
  let t = 0;
  for (let i = 0; i <= n; i++) {
    if (i <= Math.min(a, b)) t += c;
    c = (c * (n - i)) / (i + 1);
  }
  return Math.min(1, (2 * t) / 2 ** n);
}
const out = [];
for (const name of only ? only.split(";") : Object.keys(WHO)) for (const dealer of ["A", "B"]) {
  const runs = [];
  for (let i = 0; i < +each; i++) {
    const seed = (+process.env.SEED || 1000) + i * 7;
    Math.random = rng(seed * 31 + 5);
    const app = V[dealer]();
    const both = { A: V.A(), B: V.B() };
    const habit = HABITS[WHO[name].habit];
    const r = { A: [], B: [] };
    live(WHO[name], { pool, app, seed, days: +days, perDay: +perDay, look({ day, sessions }) {
      for (const k of ["A", "B"]) {
        const x = both[k].analyse(sessions);
        r[k].push({ day, wrong: x.leaks.filter((l) => !habit?.says(l)).map((l) => l.id), right: x.leaks.some((l) => habit?.says(l)), dir: both[k].K.direction(both[k].L.flatten(sessions)).say });
      }
    } });
    runs.push(r);
  }
  const ever = (f) => ["A", "B"].map((k) => runs.map((r) => r[k].some(f)));
  const [a, b] = ever((x) => x.wrong.length);
  const onlyA = a.filter((x, i) => x && !b[i]).length;
  const onlyB = b.filter((x, i) => x && !a[i]).length;
  const n = (l) => l.filter(Boolean).length;
  const looks = (k) => runs.flatMap((r) => r[k]);
  const names = (k) => {
    const m = {};
    runs.forEach((r) => new Set(r[k].flatMap((x) => x.wrong)).forEach((id) => (m[id] = (m[id] || 0) + 1)));
    return Object.entries(m).sort((x, y) => y[1] - x[1]).slice(0, 8).map((x) => x.join(" ")).join(", ");
  };
  const row = { name, dealer, of: runs.length, wrong: [n(a), n(b)], only: [onlyA, onlyB], p: chance(onlyA, onlyB), days: ["A", "B"].map((k) => looks(k).filter((x) => x.wrong.length).length), looks: looks("A").length,
    right: ["A", "B"].map((k) => runs.filter((r) => r[k].at(-1).right).length), up: ["A", "B"].map((k) => looks(k).filter((x) => x.dir === "up").length), upEver: ever((x) => x.dir === "up").map(n), early: ever((x) => x.dir === "up" && x.day < 14).map(n), earlyDays: ["A", "B"].map((k) => looks(k).filter((x) => x.dir === "up" && x.day < 14).length) };
  out.push(row);
  console.log(`${name}, dealt by ${dealer}: wrong claim on any day A ${row.wrong[0]} B ${row.wrong[1]} of ${row.of} (only A ${onlyA}, only B ${onlyB}, p ${row.p.toFixed(3)}); days A ${row.days[0]} B ${row.days[1]} of ${row.looks}; true one at the end ${row.right.join(" / ")}; "better" ever ${row.upEver.join(" / ")}, days ${row.up.join(" / ")}, before day 14 players ${row.early.join(" / ")} days ${row.earlyDays.join(" / ")}`);
  console.log(`   A: ${names("A")}\n   B: ${names("B")}`);
  if (json) fs.writeFileSync(json, JSON.stringify(out));
}
process.exit(0);
