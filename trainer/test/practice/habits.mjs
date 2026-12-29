// How far a blind habit gets in the drills after the flop: spots dealt as Practice deals them, each with the grade of every play, written down for habits-table.mjs.
//   nice node trainer/test/practice/habits.mjs OUT.jsonl SEED PER_LEVEL [drill,drill] [level,level]
import fs from "node:fs";
import { nested, rng } from "../core/shim.mjs";
const [, , out, seed = "1", per = "100", which = "cbet-ip,turn-barrel,river-bet,turn-probe,vs-cbet,turn-defence,river-call,vs-raise", levels = "1,2,3"] = process.argv;
globalThis.pokeyAllSpots = false; // the default: only the spots the solver is sure of
Math.random = rng(+seed);
const A = await import("../tutor/app.mjs");
nested.cores = 2;
const { model: M, drills: D, cards: C } = A;
await D.flopsIn;
const r4 = (x) => Math.round(x * 1e4) / 1e4;
const lines = fs.createWriteStream(out, { flags: "a" });
const pr = D.profile([]);
const t0 = Date.now();
for (const id of which.split(",")) for (const level of levels.split(",").map(Number)) {
  const drill = D.drill(id);
  const [avoid, flops] = [[], []];
  let lost = 0;
  for (let k = 0; k < +per; k++) {
    try {
      const d = await drill.make({ ...D.tuned(pr, drill), level, pos: undefined, avoid: new Set(avoid.slice(-60)), flops: flops.slice(-8) });
      avoid.push(d.sig);
      flops.push(d.flop);
      const g = d.acts.map((_, i) => M.grade(d, i));
      lines.write(JSON.stringify({ d: id, level, s: d.street, k: d.key, c: C.names(d.hero.cards), match: d.entry.match, pot: r4(d.pot), acts: d.acts.map((a) => a.t + (a.to ?? "") + (a.allin ? "!" : "")), f: d.freq.map(r4), ev: d.ev.map(r4), mix: d.view.mix.map(r4),
        g: g.map((x) => x.grade), sc: g.map((x) => (M.counts(x) ? x.score : null)), l: g.map((x) => (x.loss === null ? null : r4(x.loss))) }) + "\n");
    } catch (e) {
      if (lost++ > 5) { console.log(id, level, "stopped", e.message); break; }
    }
  }
  console.log(((Date.now() - t0) / 60000).toFixed(1), id, level, "failed", lost);
}
lines.end(() => process.exit(0));
