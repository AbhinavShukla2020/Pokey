// TSolver's chart before the flop in the form the app reads (web/data/tsolver/6max-100bb-a0-nl500.json). The plan and the rule: bot/eval/TSOLVER-STANDARD.md.
//   node tsolver-chart.mjs DATA CHART.json [check]     DATA: bot/data, read only, for GTOpen's chart. CHART: what bot/eval/tsolver/chart.py wrote.
// Solves nothing. Of GTOpen only names of hands go into the file: where its answer parts from this chart, and somebody may call, the hand or the one play has no grade.
import fs from "node:fs";
const { C, charts } = await import("../bot/eval/call-sources/charts.mjs");
const { RULE } = await import("./web/js/tsolver.js");
const src = JSON.parse(fs.readFileSync(process.argv[3], "utf8"));
const N = [...Array(169).keys()].map((k) => C.className(k));
const f = (n) => Array(n).fill("f");
// In thousandths, -1: the chart never holds the hand here. Plain numbers: letters that stand for numbers are not let out (encoded.mjs).
const share = (x) => Math.round(x * 1000);
const KIND = { f: "fold", c: "call", r: "raise", a: "raise" }, AT = { fold: 0, call: 1, raise: 2 };
// Up to the answer to a 3-bet, and nobody called on the way.
const spots = Object.fromEntries(Object.entries(src.spots).filter(([line]) => { const l = line.split(" ").filter(Boolean); return !l.includes("c") && !l.includes("a") && l.filter((t) => t[0] === "r").length <= 2; })
  .map(([line, s]) => [line, { acts: s.acts, mix: s.acts.map((_, j) => N.map((h) => (s.mix[h] ? share(s.mix[h][j]) : -1))) }]));
// Where somebody may call: the button and the big blind against one raise, and the opener against a 3-bet of either (GTOpen has those at 7.5 and 10).
const asked = [
  ...[0, 1, 2].map((i) => [[...f(i), "r2.5", ...f(2 - i)]]),
  ...[0, 1, 2, 3].map((i) => [[...f(i), "r2.5", ...f(4 - i)]]),
  ...[0, 1, 2].map((i) => [[...f(i), "r2.5", ...f(2 - i), "r8.5", "f", "f"], [...f(i), "r2.5", ...f(2 - i), "r7.5", "f", "f"]]),
  ...[0, 1, 2, 3].map((i) => [[...f(i), "r2.5", ...f(4 - i), "r11"], [...f(i), "r2.5", ...f(4 - i), "r10"]]),
];
const out = {};
for (const [line, theirs = line] of asked) {
  const s = src.spots[line.join(" ")], g = charts.gtopen(theirs).rows, l = [];
  N.forEach((h, k) => {
    if (!s.mix[h] || !g[k]) return;
    const p = { fold: 0, call: 0, raise: 0 };
    s.acts.forEach((t, j) => (p[KIND[t[0]]] += s.mix[h][j]));
    const kinds = ["fold", "call", "raise"];
    if (kinds.some((x) => Math.abs(g[k][AT[x]] - p[x]) >= RULE.far)) return void l.push(h);
    const lost = kinds.filter((x) => (p[x] >= RULE.right && g[k][AT[x]] < RULE.right) || (p[x] <= RULE.wrong && g[k][AT[x]] >= RULE.right));
    if (lost.length) l.push(`${h}:${lost.map((x) => x[0]).join("")}`);
  });
  out[line.join(" ")] = l.join(" ");
}
const file = new URL("web/data/tsolver/6max-100bb-a0-nl500.json", import.meta.url);
const text = `${JSON.stringify({ set: src.set, seats: 6, stack: 100, rake: [5, 0.6], spots, out })}\n`;
if (process.argv[4] === "check") console.log(fs.readFileSync(file, "utf8") === text ? "as the file" : "NOT as the file");
else { fs.mkdirSync(new URL(".", file), { recursive: true }); fs.writeFileSync(file, text); console.log(`${Object.keys(spots).length} decisions, ${Math.round(text.length / 1000)} kB`); }
for (const [l, t] of Object.entries(out)) console.log(l.padEnd(24), t.split(" ").filter((x) => x && !x.includes(":")).length, "hands,", t.split(" ").filter((x) => x.includes(":")).length, "single");
process.exit(0);
