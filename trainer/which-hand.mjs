// "Which is the better call?": writes web/data/which-hand.json for js/which-hand.js.
//   node trainer/which-hand.mjs PICKED.json PARTS.json     from bot/eval/which-hand/pick.py and bot/eval/hard-more/pick.py; the rules: bot/eval/WHICH-HAND.md and HARD-MORE.md
// A dash in place of PICKED.json keeps the pairs that are there.
import fs from "node:fs";
import { install, stopWorkers } from "./test/core/shim.mjs";

install();
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
const { openPrint } = await import("./web/js/seats.js");
const file = new URL("./web/data/which-hand.json", import.meta.url);
const short = (l) => l.map((p) => ({ h: p.hands, kind: p.kind, s: p.spots.map(([spot, w, d, cause]) => [spot, p.hands.indexOf(w), +d.toFixed(2), cause]) }));
const read = (f) => JSON.parse(fs.readFileSync(f, "utf8"));
const pairs = process.argv[2] === "-" ? read(file).pairs : short(read(process.argv[2]));
const parts = Object.fromEntries(Object.entries(read(process.argv[3])).map(([k, l]) => [k, short(l)]));
fs.writeFileSync(file, JSON.stringify({ charts: await openPrint(), source: "Two hands in one spot (6 seats, 100 bb): kind (hard, easy or turned), and for each spot which of the two is worth more as a call, by how many bb, and the cause where one was shown. bot/eval/WHICH-HAND.md. parts: lists for one drill each, evenly mixed by themselves, open for the better open: bot/eval/HARD-MORE.md", pairs, parts }) + "\n");
console.log(pairs.length, "pairs", Object.entries(parts).map(([k, l]) => `${k} ${l.length}`).join(", "));
await stopWorkers();
