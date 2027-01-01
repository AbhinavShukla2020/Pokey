// How many of the hands on which the trainings differ would have a clear answer, for an error per hand: node clear.mjs     By the big blind's measured calls with the small blind out (bb-exact.json), whose values lie as close to 0 as those asked for here probably do.
import fs from "node:fs";
const B = JSON.parse(fs.readFileSync(new URL("../../../trainer/web/data/bb-exact.json", import.meta.url)));
const SIZE = (h) => (h.length === 2 ? 6 : h[2] === "s" ? 4 : 12);
const sum = (l) => l.reduce((a, b) => a + b, 0);
const key = Object.keys(B).find((k) => B[k]?.btn || B[k]?.BTN);
const of = B[key];
for (const o of Object.keys(of)) {
  const l = Object.entries(of[o]).map(([h, [mark, v, e, , fold, call]]) => ({ h, mark, v, e, fold, call }));
  const mid = (x) => [...x].sort((a, b) => a - b)[x.length >> 1];
  // Near the line: a call worth between -0.6 and 0.6 bb.
  const near = l.filter((x) => Math.abs(x.v) < 0.6);
  console.log(`${o}: ${l.length} hands, error (two standard errors, 24 flops) in the middle ${mid(l.map((x) => x.e)).toFixed(2)}, marks ${["call", "fold", "close"].map((m) => `${m} ${l.filter((x) => x.mark === m).length}`).join(" ")}; worth within 0.6 bb of a fold ${near.length}, in the middle ${mid(near.map((x) => Math.abs(x.v))).toFixed(2)} bb away`);
  for (const t of [1.4, 1, 0.7, 0.5]) console.log(`   error x ${t}: clear ${near.filter((x) => Math.abs(x.v) > Math.max(0.05, x.e * t)).length} of ${near.length} hands, ${Math.round((100 * sum(near.filter((x) => Math.abs(x.v) > Math.max(0.05, x.e * t)).map((x) => SIZE(x.h)))) / sum(near.map((x) => SIZE(x.h))))}% of their combinations`);
}
