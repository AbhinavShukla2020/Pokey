// The twelve flops of ../TSOLVER-START.md, drawn once: node pick.mjs STORED SETS.json LIST.json > test.json
// Out of all 1,755 flops by how often they are dealt, seed 20270112, without those the app has stored for this pot and without the 36 that the fit of ranges (../THREEBET-FIT.md) keeps for its own judging (SETS.json).
// LIST.json gets the order of solving for ../fourbet-agree/queue.py: first the graded solve of each flop, then flop after flop with all sources.
import fs from "node:fs";
import { name, parse, rank, suit } from "../../../trainer/web/js/cards.js";
const [stored, sets, list] = process.argv.slice(2), POT = "co-btn3", SOURCES = ["ours", "long", "dec23", "s102", "next", "gtopen"];
const perms = [0, 1, 2, 3].flatMap((a) => [0, 1, 2, 3].filter((b) => b !== a).flatMap((b) => [0, 1, 2, 3].filter((c) => c !== a && c !== b).map((c) => [a, b, c, 6 - a - b - c])));
const key = (b) => perms.map((p) => b.map((c) => rank(c) * 4 + p[suit(c)]).sort((x, y) => y - x).map((x) => String(x).padStart(2, "0")).join("")).sort()[0];
const all = new Map();
for (let a = 2; a < 52; a++) for (let b = 1; b < a; b++) for (let c = 0; c < b; c++) { const k = key([a, b, c]), x = all.get(k); x ? x.n++ : all.set(k, { n: 1, b: [a, b, c] }); }
if (all.size !== 1755) throw new Error(`${all.size} flops`);
const S = JSON.parse(fs.readFileSync(sets, "utf8"));
const out = [...fs.readdirSync(stored).filter((f) => f.startsWith(`${POT}-`) && f.endsWith(".bin")).map((f) => f.slice(POT.length + 1, -4)), ...S.judge, ...S.test];
for (const b of out) all.delete(key(parse(b)));
let seed = 20270112; const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const got = [];
while (got.length < 12) {
  const l = [...all]; let t = rnd() * l.reduce((s, [, x]) => s + x.n, 0);
  const [k, x] = l.find(([, y]) => (t -= y.n) < 0);
  all.delete(k); got.push([...x.b].sort((p, q) => rank(q) - rank(p) || q - p).map(name).join(""));
}
fs.writeFileSync(list, JSON.stringify([...got.map((f) => [POT, f, "app"]), ...got.flatMap((f) => SOURCES.map((s) => [POT, f, s]))]));
console.log(JSON.stringify(got.map((flop) => ({ pot: POT, flop })), null, 1));
