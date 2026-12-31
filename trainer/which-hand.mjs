// "Which is the better call?": writes web/data/which-hand.json for js/which-hand.js.
//   node trainer/which-hand.mjs PICKED.json        from bot/eval/which-hand/pick.py; the rule: bot/eval/WHICH-HAND.md
import fs from "node:fs";
import { install, stopWorkers } from "./test/core/shim.mjs";

install();
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
const { openPrint } = await import("./web/js/seats.js");
const pairs = JSON.parse(fs.readFileSync(process.argv[2], "utf8")).map((p) => ({ h: p.hands, kind: p.kind, s: p.spots.map(([spot, w, d, cause]) => [spot, p.hands.indexOf(w), +d.toFixed(2), cause]) }));
fs.writeFileSync(new URL("./web/data/which-hand.json", import.meta.url), JSON.stringify({ charts: await openPrint(), source: "Two hands in one spot (6 seats, 100 bb): kind (hard, easy or turned), and for each spot which of the two is worth more as a call, by how many bb, and the cause where one was shown. bot/eval/WHICH-HAND.md", pairs }) + "\n");
console.log(pairs.length, "pairs");
await stopWorkers();
