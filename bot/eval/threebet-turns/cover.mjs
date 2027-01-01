// Which hands of our range does each other solution hold when the turn comes? node cover.mjs SOLVES [LEAST]   Counted from the solved flops, nothing is solved.
// LEAST (0.01): the app's solver leaves out hands under this share of the commonest one (request() in tree.js). A hand that one voter leaves out has no grade, whatever the rest say.
// Without lift() of solve.mjs, which is there for this reason. For each player: the share of our range that a source holds, that all four voters hold, and how seldom the source goes this way.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { open } from "../../../trainer/agree.mjs";
import { parse, COMBOS } from "../../../trainer/web/js/cards.js";
const [solves, least = 0.01] = process.argv.slice(2);
const VOTERS = ["long", "dec23", "s102", "s103"];
const mean = (l) => l.reduce((a, b) => a + b, 0) / l.length;
async function start(file, spec) {
  const t = open(file);
  let [steps, v, way] = [[], await t.node([]), 1];
  for (const [k, s] of spec.line.entries()) {
    const i = v.acts.findIndex((a) => a.t + (a.to ?? "") === s);
    way = Math.min(way, v.mix[i]);
    if (k === spec.line.length - 1) {
      const c = parse(spec.turn)[0];
      return { way, reach: v.reachAfter(i).map((r) => r.map((x, n) => (COMBOS[n].includes(c) ? 0 : x))) };
    }
    steps = [...steps, i];
    v = await t.node(steps);
  }
}
const all = {};
for (const spec of JSON.parse(fs.readFileSync(new URL("test.json", import.meta.url), "utf8")).filter((x) => x.set === "choose")) {
  const app = await start(fileURLToPath(new URL(`../../../trainer/web/data/flops/${spec.pot}-${spec.flop}.bin`, import.meta.url)), spec);
  const has = {};
  for (const s of [...VOTERS, "next", "gtopen"]) {
    const x = await start(path.join(solves, `${spec.pot}_${s}-${spec.flop}.bin`), spec);
    has[s] = x.reach.map((r) => ((top) => (c) => r[c] > least * top)(Math.max(...r)));
    (all[`${s} way`] ??= []).push(x.way);
  }
  for (const p of [0, 1]) {
    const r = app.reach[p];
    const top = Math.max(...r);
    const sum = (f) => r.reduce((a, x, c) => a + (x > 0.01 * top && f(c) ? x : 0), 0);
    for (const s of Object.keys(has)) (all[`${s} ${p}`] ??= []).push(sum(has[s][p]) / sum(() => true));
    (all[`all voters ${p}`] ??= []).push(sum((c) => VOTERS.every((s) => has[s][p](c))) / sum(() => true));
  }
}
for (const [k, l] of Object.entries(all).sort()) console.log(k.padEnd(14), k.endsWith("way") ? `under 5% on ${l.filter((x) => x < 0.05).length} of ${l.length}, under 1% on ${l.filter((x) => x < 0.01).length}` : `mean ${(100 * mean(l)).toFixed(0)}%, least ${(100 * Math.min(...l)).toFixed(0)}%`);
