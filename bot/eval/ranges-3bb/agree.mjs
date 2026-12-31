// The paid trial of ../RANGES-3BB.md: do two machines give the same values?   node agree.mjs MAC_DIR CLOUD_DIR ID..
import fs from "node:fs";
import * as G from "./game.mjs";
const [, , a, b, ...ids] = process.argv;
let bad = false;
for (const id of ids) {
  const [x, y] = [a, b].map((d) => JSON.parse(fs.readFileSync(`${d}/${id}.json`)));
  let [far, sum, n, who] = [0, 0, 0, ""];
  for (const p of [0, 1]) G.HANDS.forEach((h, k) => {
    if ((x.v[p][k] === null) !== (y.v[p][k] === null)) { bad = true; console.log(id, h, "is in only one of them"); }
    if (x.v[p][k] === null || y.v[p][k] === null || x.w[p][k] < 0.05) return;
    const d = Math.abs(x.v[p][k] - y.v[p][k]);
    const w = x.w[p][k] * G.CNT[k];
    sum += w * d; n += w;
    if (d > far) [far, who] = [d, h];
  });
  if (far > 0.05 || sum / n > 0.01) bad = true;
  console.log(`${id}: apart ${(sum / n).toFixed(4)} bb on average (0.01), furthest ${far.toFixed(4)} ${who} (0.05); rounds ${x.iters} and ${y.iters}, seconds ${Math.round(x.secs)} and ${Math.round(y.secs)}`);
}
console.log(bad ? "THEY DO NOT AGREE" : "they agree");
process.exit(bad ? 1 : 0);
