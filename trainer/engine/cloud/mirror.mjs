// On flops with suits alike: how far apart are hands that differ only by those suits, over everything a player meets?   node mirror.mjs FOLDER
// check.mjs looks at the worst single hand; this one looks at the average, weighted by how often a hand gets there. More than 0.1 points
// on average, or 0.1% of the hands over 5 points, ends with code 1.
import { install, each } from "./opened.mjs";
const D = process.argv[2];
const openFlop = await install(D);
const { COMBOS, combo } = await import("../../web/js/cards.js");
const sum = (a) => a.reduce((p, q) => p + q, 0);
let [flops, all, gap, wide, value] = [0, 0, 0, 0, 0];
for (const [id, h] of each(D)) {
  const t = await openFlop(id);
  const ranks = (s) => t.board.filter((c) => (c & 3) === s).map((c) => c >> 2).sort().join();
  const alike = [];
  for (let a = 0; a < 4; a++) for (let b = a + 1; b < 4; b++) if (ranks(a) === ranks(b)) alike.push([a, b]);
  if (!alike.length) continue;
  flops++;
  for (const n of h.nodes) {
    if (n.s.some((x) => typeof x === "string")) continue;
    const x = await t.node(n.s);
    const share = sum([...x.reach[1 - x.player]]) / sum([...t.start.reach[1 - x.player]]);
    for (const [a, b] of alike) x.reach[x.player].forEach((r, c) => {
      const m = combo(...COMBOS[c].map((k) => ((k & 3) === a ? k - a + b : (k & 3) === b ? k - b + a : k)));
      if (!(r > 0) || m <= c) return;
      const [u, v] = [x.at(c), x.at(m)];
      if (!u || !v) return;
      const w = r * share;
      const g = Math.max(...u.freq.map((y, i) => Math.abs(y - v.freq[i])));
      all += w;
      gap += w * g;
      wide += w * (g > 0.05);
      value += (w * Math.max(...u.ev.map((y, i) => Math.abs(y - v.ev[i])))) / x.pot;
    });
  }
}
const of = (x) => (all ? (100 * x) / all : 0);
console.log(`${flops} flops with suits alike: twins play ${of(gap).toFixed(3)} points apart on average, ${of(wide).toFixed(3)}% of hands over 5 points, values ${of(value).toFixed(3)}% of the pot`);
process.exit(of(gap) > 0.1 || of(wide) > 0.1 ? 1 : 0);
