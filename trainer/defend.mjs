// What the big blind's answers to an open are worth, for the grades in js/defend.js.
//   node trainer/defend.mjs DIR [OUT]     DIR holds dec_live_<seat>_<repeat>.txt, made by the bot's measuring tool
// Each hand was trained alone against the opener's range of the chart, every later street played out. Values are bb over
// folding. The chart's own mix is kept beside them, so that a value is only used where the chart still answers the same way.
import fs from "node:fs";
import path from "node:path";
const [dir, out = new URL("web/data/defend.json", import.meta.url)] = process.argv.slice(2);
const r2 = (x) => Math.round(x * 100) / 100;
const spots = {};
for (const f of fs.readdirSync(dir).sort()) {
  const seat = /^dec_live_([a-z0-9]+)_\d+\.txt$/.exec(f)?.[1]?.toUpperCase();
  if (!seat) continue;
  for (const l of fs.readFileSync(path.join(dir, f), "utf8").split("\n")) {
    const [k, hand, ...w] = l.split(/\s+/);
    if (k !== "hand") continue;
    const x = w.map(Number);
    ((spots[seat] ??= {})[hand] ??= []).push([x[1], x[2], x[3], x[9], x[11]]); // the chart's fold, call, 3-bet; worth of call, 3-bet
  }
}
for (const [s, hands] of Object.entries(spots)) {
  if (Object.keys(hands).length !== 169) throw new Error(`${s}: ${Object.keys(hands).length} hands`);
  spots[s] = Object.fromEntries(Object.entries(hands).sort().map(([k, l]) => [k, l[0].map((_, i) => r2(l.reduce((a, x) => a + x[i], 0) / l.length))]));
}
fs.writeFileSync(out, JSON.stringify({ open: 2.5, opens: { SB: 3 }, spots }));
console.log(Object.keys(spots).join(" "), fs.statSync(out).size, "bytes");
