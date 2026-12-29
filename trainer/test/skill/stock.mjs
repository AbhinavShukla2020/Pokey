// Makes the stock the calibration runs on, small enough to keep: node trainer/test/skill/stock.mjs OUT.jsonl.gz FILES of nodes.mjs and charts.mjs
// Only hands that fit a slot, and of each slot at most 40 hands a place, spread evenly over it.
import fs from "node:fs";
import { gzipSync } from "node:zlib";
import { COMBOS } from "../../web/js/cards.js";
import { JOBS, sightOf, slotOf } from "../../web/js/skill-test.js";
const [out, ...files] = process.argv.slice(2);
const jobOf = Object.fromEntries(Object.entries(JOBS).flatMap(([job, j]) => j.drills.map((d) => [d, job])));
const lines = [];
for (const f of files) for (const l of fs.readFileSync(f, "utf8").trim().split("\n")) {
  const n = JSON.parse(l);
  const by = {};
  for (const x of n.h) {
    const slot = slotOf(jobOf[n.d], { kinds: n.kinds, best: x[2], cost: x[3] }, sightOf({ cards: COMBOS[x[0]], board: n.b, kinds: n.kinds, raiser: n.raiser }));
    if (slot) (by[slot] ??= []).push([x[0], +x[1].toFixed(1), x[2], x[3].map((c) => (c === null ? null : +c.toFixed(3)))]);
  }
  const h = Object.values(by).flatMap((l2) => l2.filter((_, i) => i % Math.ceil(l2.length / 40) === 0));
  if (h.length) lines.push(JSON.stringify({ ...n, k: undefined, h }));
}
fs.writeFileSync(out, gzipSync(lines.join("\n"), { level: 9 }));
console.log(`${lines.length} places`);
