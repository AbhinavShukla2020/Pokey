// Does the app find a weakness that shows only with three or more players in, and does it keep quiet about one that is not there?
//
//   [POOL=...] [WEB=<other copy>/web/js/] nice -n 15 node trainer/test/progress/crowd-players.mjs [players each] [days] [answers a day] ["name;name"]
import { HABITS, WHO } from "./players.mjs";
import { follow, poolOf } from "./run.mjs";
import { loadApp } from "./the-app.mjs";

const lean = (from, to) => (q, p, much) => {
  const goal = p.kinds.map((k, i) => (k === to ? i : -1)).filter((i) => i >= 0);
  if (!goal.length) return q;
  const out = q.map((x, i) => (p.kinds[i] === from ? x * (1 - much) : x));
  const best = goal.reduce((a, b) => (p.a.f[b] > p.a.f[a] ? b : a));
  out[best] += q.reduce((t, x, i) => t + (p.kinds[i] === from ? x * much : 0), 0);
  return out;
};
const many = (p) => String(p.a.k).startsWith("mw|");
const add = (name, at, play, much) => {
  HABITS[name] = { at, play, says: (l) => (l.focus?.pot === "multi" ? 2 : 0), topics: ["multiway"], drills: [] };
  WHO[name] = { blur: 0.03, slip: 0.25, lapse: 0.02, habit: name, much };
};
/** Only with three or more players in. */
export const PLANTED = ["crowd: calls too much", "crowd: bets too much", "crowd: folds too much late"];
add(PLANTED[0], (p) => many(p) && p.face, lean("fold", "call"), 0.5);
add(PLANTED[1], (p) => many(p) && !p.face, lean("check", "raise"), 0.4);
add(PLANTED[2], (p) => many(p) && p.face && p.a.s > 1 && !p.strong, lean("call", "fold"), 0.6);
/** The same everywhere, so nothing about a crowd: this must not be called one. */
export const EVERYWHERE = ["everywhere: calls too much", "everywhere: bets too much"];
add(EVERYWHERE[0], (p) => p.a.s > 0 && p.face, lean("fold", "call"), 0.4);
add(EVERYWHERE[1], (p) => p.a.s > 0 && !p.face, lean("check", "raise"), 0.3);
/** No habit, or another one. */
export const OTHERS = [...EVERYWHERE, "noise, strong", "noise, middling", "noise, weak", "noise, careless", "folds rivers", "never bluffs", "3-bet pots", "calls from the blinds"];

/** Does a finding on the list say that the crowd is the trouble? */
export const isCrowd = (l) => /three or more players|several players/i.test(l.title);

if (process.argv[1]?.endsWith("crowd-players.mjs")) {
  const [each = 20, days = 28, perDay = 40, only] = process.argv.slice(2);
  const pool = await poolOf(process.env.POOL);
  const app = await loadApp();
  const pc = (x) => Math.round(100 * x) + "%";
  for (const name of [...PLANTED, "one pair with many in", ...OTHERS].filter((k) => !only || only.split(";").includes(k))) {
    const runs = Array.from({ length: +each }, (_, i) => follow(name, app, pool, (+process.env.SEED || 1000) + i * 7, { days: +days, perDay: +perDay }));
    const at = (n) => runs.filter((r) => r.looks.find((l) => l.n >= n)?.leaks.some(isCrowd)).length / runs.length;
    const titles = new Map();
    runs.forEach((r) => new Set(r.looks.flatMap((l) => l.leaks.filter(isCrowd).map((x) => x.id))).forEach((t) => titles.set(t, (titles.get(t) || 0) + 1)));
    const looks = runs.flatMap((r) => r.looks);
    console.log(`${name.padEnd(28)} a crowd weakness at 200, 400, 800, 1050 answers: ${[200, 400, 800, 1050].map((n) => pc(at(n))).join(" ")}; on any day ${pc(runs.filter((r) => r.looks.some((l) => l.leaks.some(isCrowd))).length / runs.length)} of players, ${pc(looks.filter((l) => l.leaks.some(isCrowd)).length / looks.length)} of days; plan on it ${pc(looks.filter((l) => l.topic === "multiway").length / looks.length)}   ${[...titles].map(([k, v]) => `${k} ${v}`).join(", ")}`);
  }
  process.exit(0);
}
