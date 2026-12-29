// The flops of one pot that are not stored yet, in the order to solve them: node btn-order.mjs btn-bb > queue/btn-bb.json
// As flop-order.mjs, but it begins with the flops the pot has. Always the flop most like flops as they are dealt and least like those already there, so
// whatever kind has too few comes first and every stopping point is a balanced set. Among flops that are alike, the one dealt more often goes first.
import fs from "node:fs";
import { allFlops, alike, key, toAll } from "../../flop-set.mjs";
import { name, parse } from "../../web/js/cards.js";
const pot = process.argv[2];
const all = allFlops();
const place = new Map(all.map((x, i) => [key(x.b), i]));
const stored = fs.readdirSync(new URL("../../web/data/flops/", import.meta.url)).filter((f) => f.startsWith(pot + "-") && f.endsWith(".bin")).map((f) => f.slice(pot.length + 1, -4));
const p = all.map(toAll);
const near = new Float64Array(all.length);
const used = new Set();
const out = [];
const take = (i) => {
  used.add(i);
  all.forEach((x, j) => (near[j] += alike(x, all[i])));
};
for (const f of stored) {
  const i = place.get(key(parse(f)));
  if (used.has(i)) throw new Error(`${f} is there twice`);
  take(i);
}
while (used.size < all.length) {
  let [best, most] = [-1, -Infinity];
  for (let i = 0; i < all.length; i++) {
    const v = used.has(i) ? -Infinity : p[i] - near[i] / (used.size + 1) + (0.02 * all[i].n) / 24;
    if (v > most) [most, best] = [v, i];
  }
  // Suits are free to choose; turned so that not every flop shows the same ones.
  out.push(all[best].b.map((c) => (c & ~3) | ((c & 3) ^ (out.length & 3))).sort((x, y) => y - x || x - y).map(name).join(""));
  take(best);
}
console.log(JSON.stringify(out));
