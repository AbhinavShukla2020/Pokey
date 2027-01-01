// GTOpen's own solves (free) hand by hand, small enough to keep: a line for each decision that came up at least 0.5% of the time and hand: choices up to there, hand, how often, the mix, cost in % of the pot going on as learned | as well as possible.
import fs from "node:fs";
import zlib from "node:zlib";
import { gtopen } from "./read.mjs";
for (const flop of process.argv.slice(2)) {
  const g = gtopen(flop, "free"), odds = new Map(), of = (k) => k.slice(0, k.indexOf(",")); for (const [k, h] of g.at) odds.set(of(k), (odds.get(of(k)) || 0) + h.w);
  const text = `# ${flop} free, left for each player ${g.last.gains.map((x) => x.toFixed(2)).join(" ")} % of the pot, goal ${g.reached ? "reached" : "NOT reached"}\n` + [...g.at].filter(([k]) => odds.get(of(k)) >= 0.005).map(([k, h]) => `${of(k) || "-"} ${k.slice(k.indexOf(",") + 1)} ${h.w.toExponential(1)} ${h.freq.map((x) => +x.toFixed(2)).join(" ")} | ${h.cost[0].map((x) => +x.toFixed(1)).join(" ")} | ${h.cost[1].map((x) => +x.toFixed(1)).join(" ")}\n`).join("");
  const b = zlib.gzipSync(text, { level: 9 }); fs.writeFileSync(new URL(`free-${flop}.txt.gz`, import.meta.url), b); console.log(flop, text.split("\n").length, Math.round(b.length / 1024), "KB");
}
process.exit();
