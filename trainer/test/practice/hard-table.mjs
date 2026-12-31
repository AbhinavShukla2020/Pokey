// The tables over what hard-deal.mjs wrote down: node trainer/test/practice/hard-table.mjs FILE...
import fs from "node:fs";
import { HABITS } from "../../web/js/habits.js";
const all = process.argv.slice(2).flatMap((f) => fs.readFileSync(f, "utf8").trim().split("\n").map((x) => JSON.parse(x)));
const pct = (l, f) => (l.length ? `${Math.round((100 * l.filter(f).length) / l.length)}%`.padStart(5) : "    -");
const STREETS = ["Preflop", "Flop", "Turn", "River"];
/** Players who do not look at their cards, and one who does the opposite of the basic rules. */
export const BLIND = {
  "never puts money in": (x) => (x.kinds.includes("check") ? "check" : "fold"),
  "always calls or checks": (x) => (x.kinds.includes("check") ? "check" : x.kinds.includes("call") ? "call" : "raise"),
  "always bets or raises": (x) => "raise",
  "opposite of the rules": (x) => (x.say[0] === "raise" ? (x.kinds.includes("check") ? "check" : "fold") : x.say[0] === "call" ? "fold" : x.say[0] === "check" ? "raise" : x.kinds.includes("call") ? "call" : "raise"),
};
const right = (x, k) => x.marks[k] === true;
const row = (name, l) => {
  const g = l.filter((x) => Object.values(x.marks).includes(false)); // something here is graded wrong
  console.log(`${name.padEnd(26)}${String(l.length).padStart(5)}${pct(l, (x) => x.say.every((k) => x.marks[k] === true))}${pct(l, (x) => !x.say.some((k) => x.marks[k] === false))}${pct(l, (x) => x.h)}${pct(l, (x) => !x.cl)} |${[0, 1, 2, 3, 4].map((i) => pct(l.filter((x) => x.say[i] && x.marks[x.say[i]] !== null && x.marks[x.say[i]] !== undefined), (x) => right(x, x.say[i]))).join("")} |${["fold", "check", "call", "raise"].map((k) => pct(l, (x) => x.best === k)).join("")} |${Object.values(BLIND).map((f) => pct(g.filter((x) => typeof x.marks[f(x)] === "boolean"), (x) => right(x, f(x)))).join("")}`);
};
for (const how of [...new Set(all.map((x) => x.how))]) for (const lv of [...new Set(all.map((x) => x.lv))].sort()) {
  const l = all.filter((x) => x.how === how && x.lv === lv);
  if (!l.length) continue;
  console.log(`\n${how}, level ${lv}. alls: every habit right; none: no habit wrong; hard: most habits wrong; open: no play is graded wrong or the best has no grade`);
  console.log(`${"".padEnd(26)}spots alls none hard open | habits right 1-5 (${HABITS.after.map((x) => x.id).join(", ")}) | answer fold check call bet | blind: money-never, calls, bets, opposite`);
  row("all", l);
  for (const via of ["new", "on"]) if (l.some((x) => x.via === via)) row(via === "new" ? "new spots" : "later streets", l.filter((x) => x.via === via));
  for (const s of [0, 1, 2, 3]) if (l.some((x) => x.s === s)) row(STREETS[s], l.filter((x) => x.s === s));
  for (const d of [...new Set(l.filter((x) => x.via === "new").map((x) => x.d))].sort()) row("  " + d, l.filter((x) => x.via === "new" && x.d === d));
  console.log(`different hands: ${new Set(l.map((x) => x.sig)).size} of ${l.length}`);
}
