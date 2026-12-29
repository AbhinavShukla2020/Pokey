// All 1,755 flops in an order in which every beginning stands for the whole: node flop-order.mjs > flops.json
// The first 36 are those of trainer/library.json, chosen by flop-set.mjs. Then always the flop that is most like flops as they are dealt and least like
// those already there (kernel herding with the same likeness), so each step covers the kinds of flop evenly and common ones come before rare ones.
import fs from "node:fs";
import { allFlops, alike, toAll } from "../../flop-set.mjs";
import { name, parse } from "../../web/js/cards.js";
const all = allFlops();
const id = (b) => {
  // The same text for flops that differ only in their suits.
  const four = [0, 1, 2, 3];
  let best = "";
  for (const a of four) for (const c of four) for (const d of four) for (const e of four) {
    if (new Set([a, c, d, e]).size < 4) continue;
    const s = b.map((k) => (k & ~3) | [a, c, d, e][k & 3]).sort((x, y) => y - x).map((k) => String(k).padStart(2, "0")).join();
    if (!best || s < best) best = s;
  }
  return best;
};
const place = new Map(all.map((x, i) => [id(x.b), i]));
const first = JSON.parse(fs.readFileSync(new URL("../../library.json", import.meta.url))).flops;
const p = all.map((x) => toAll(x));
const near = new Float64Array(all.length);
const used = new Set();
const names = [];
const take = (i, as) => {
  used.add(i);
  names.push(as ?? all[i].b.map((c) => (c & ~3) | [c & 3, (c & 3) ^ 1, (c & 3) ^ 2, (c & 3) ^ 3][names.length & 3]).sort((x, y) => y - x || x - y).map(name).join(""));
  all.forEach((x, j) => (near[j] += alike(x, all[i])));
};
for (const f of first) take(place.get(id(parse(f))), f);
while (names.length < all.length) {
  let best = -1;
  let most = -Infinity;
  for (let i = 0; i < all.length; i++) {
    const v = used.has(i) ? -Infinity : p[i] - near[i] / (names.length + 1) + (0.02 * all[i].n) / 24;
    if (v > most) [most, best] = [v, i];
  }
  take(best);
}
if (new Set(names.map((f) => id(parse(f)))).size !== 1755) throw new Error("a flop is missing or there twice");
console.log(JSON.stringify(names));
