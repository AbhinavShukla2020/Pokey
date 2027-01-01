// The starting ranges of "button raises to 2.5 bb, both blinds call" by source: how many combinations, how far from the app's, and how much of them lies on hands the app hardly has.
//   node starts.mjs RANGES.json      (trainer/engine/examples/ranges.rs)
import fs from "node:fs";
import { load, stop } from "../../../trainer/test/tutor/app.mjs";
const C = await load("cards.js"), d = JSON.parse(fs.readFileSync(process.argv[2])), name = (k) => k.split("/").pop(), app = d[Object.keys(d).find((k) => k.endsWith("preflop.bin"))]["btn-sb-bb"];
const n = Array.from({ length: 169 }, (_, k) => C.classCombos(k).length), seat = { 0: "small blind", 1: "big blind", 5: "button" };
for (const [k, s] of Object.entries(d)) { const x = s["btn-sb-bb"]; console.log(name(k).padEnd(20), "line known:", x.known, "seats", String(x.live)); x.live.forEach((p, i) => { const a = app.ranges[i].map((w, c) => w * n[c]), b = x.ranges[i].map((w, c) => w * n[c]), A = a.reduce((t, v) => t + v, 0), B = b.reduce((t, v) => t + v, 0);
  console.log("   ", seat[p].padEnd(12), `${B.toFixed(0)} combinations, ${(50 * a.reduce((t, v, c) => t + Math.abs(v / A - b[c] / B), 0)).toFixed(0)}% apart; on hands the app holds under 5%: ${(100 * b.reduce((t, v, c) => t + (app.ranges[i][c] < 0.05 ? v : 0), 0) / B).toFixed(0)}%; of the app's, hands this one holds under 5%: ${(100 * a.reduce((t, v, c) => t + (x.ranges[i][c] < 0.05 ? v : 0), 0) / A).toFixed(0)}%`); }); }
stop(); process.exit();
