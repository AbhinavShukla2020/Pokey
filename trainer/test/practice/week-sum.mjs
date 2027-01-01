// What came twice, how the week divided, and what asked nothing: node trainer/test/practice/week-sum.mjs FILE...     the files of week.mjs, one a week; the figures are means
import fs from "node:fs";
import { RATES } from "../../web/js/table-rates.js";
const weeks = process.argv.slice(2).map((f) => fs.readFileSync(f, "utf8").trim().split("\n").map(JSON.parse));
const all = weeks.flat();
const hands = all.filter((x) => x.drill !== "question");
const per = (n) => (n / weeks.length).toFixed(1).padStart(6);
const pc = (a, b) => `${((100 * a) / (b || 1)).toFixed(1)}%`.padStart(7);
const group = (x) => (!x.s ? "preflop" : x.pot === "3-bet pot" || x.pot === "4-bet pot" ? x.pot : x.pot === "multi" ? "several players" : ["", "flop", "turn", "river"][x.s]);
const GROUPS = ["preflop", "flop", "turn", "river", "3-bet pot", "4-bet pot", "several players"];

console.log(`${weeks.length} weeks, ${(all.length / weeks.length).toFixed(0)} places a week, ${(hands.length / weeks.length).toFixed(0)} hands. On purpose: ${["card", "soon", "pair"].map((w) => `${w} ${pc(hands.filter((x) => x.why === w).length, hands.length).trim()}`).join(", ")}`);

/* repetition: a hand counts when its like was there before, that day or that week. "chance": it was not sent back on purpose. */
const KEYS = {
  "same flop, suits aside": (x) => x.s && x.flop,
  "same flop and turn": (x) => x.s > 1 && x.board.slice(0, 8),
  "same flop, same kind of hand": (x) => x.s && `${x.flop} ${x.kind}`,
  "same flop, same two ranks": (x) => x.s && `${x.flop} ${x.cls}`,
  "preflop, same hand": (x) => !x.s && x.cls,
  "preflop, same hand and place": (x) => !x.s && `${x.k} ${x.cls}`,
  "same kind of spot": (x) => `${x.drill} ${x.k.split("|")[0].replace(/-[2-9TJQKA][a-z0-9TJQKA]{5}$/, "")} ${x.s} ${x.f}`,
  "same rule": (x) => x.tip,
  "same reason first": (x) => x.say,
};
console.log(`\nsay "again"                       of   within the day, on purpose | by chance     in the week before, on purpose | by chance     most times in a week`);
for (const [name, key] of Object.entries(KEYS)) for (const g of /flop,/.test(name) && !/^pre/.test(name) ? ["", "flop", "3-bet pot", "4-bet pot"] : [""]) {
  let [n, d1, d2, w1, w2] = [0, 0, 0, 0, 0];
  const top = [];
  for (const week of weeks) {
    const [seen, days] = [new Map(), new Map()];
    for (const x of week) {
      if (x.drill === "question" || (g && group(x) !== g)) continue;
      const k = key(x);
      if (!k) continue;
      n++;
      if (days.get(k) === x.day) x.why ? d1++ : d2++;
      else if (seen.has(k)) x.why ? w1++ : w2++;
      days.set(k, x.day);
      seen.set(k, (seen.get(k) || 0) + 1);
    }
    top.push(Math.max(0, ...seen.values()));
  }
  console.log(`${(g ? `   in ${g === "flop" ? "a pot with one raise, on the flop" : `${g}s`}` : name).padEnd(36)}${per(n)}${pc(d1, n)} |${pc(d2, n)}          ${pc(w1, n)} |${pc(w2, n)}          ${top.join(", ")}`);
}
console.log("\nthe most repeated in a week");
for (const [name, key] of [["rule", (x) => x.tip], ["reason first", (x) => x.say], ["flop", (x) => x.s && `${x.flop} ${x.pot}`]]) {
  const m = new Map();
  for (const x of hands) ((k) => k && m.set(k, (m.get(k) || 0) + 1))(key(x));
  for (const [k, n] of [...m].sort((a, b) => b[1] - a[1]).slice(0, 8)) console.log(`  ${name.padEnd(13)}${per(n)}  ${k.slice(0, 170)}`);
}

/* balance */
const MID = [0.0125, 0.05, 0.14, 0.3]; // what hangs on a decision of each step (table-cost.js), in pots
const POT = { 0: () => 5, raised: (s) => [0, 6, 11, 20][s], "3bet": (s) => [0, 20, 33, 55][s], "4bet": (s) => [0, 46, 70, 110][s] };
const often = {};
const money = {};
for (const [cell, n] of Object.entries(RATES)) {
  const [a, b, c] = cell.split("|");
  const pre = a[0] === "0";
  const g = pre ? "preflop" : b === "3bet" ? "3-bet pot" : b === "4bet" ? "4-bet pot" : ["", "flop", "turn", "river"][+a[0]];
  const k = n * MID[pre ? b : c] * (pre ? 5 : POT[b](+a[0]));
  const real = pre ? +b : +c;
  (often[g] ??= [0, 0])[0] += n;
  if (real > 0) often[g][1] += n;
  money[g] = (money[g] || 0) + k;
}
const sum = (o) => Object.values(o).reduce((a, b) => a + b, 0);
const [o0, o1, m] = [Object.values(often).reduce((a, x) => a + x[0], 0), Object.values(often).reduce((a, x) => a + x[1], 0), sum(money)];
console.log(`\nbalance            hands a week, share: session  Endless | at the table, two players left: all decisions, those with something at stake, what hangs on them | answered wrong, bb`);
for (const g of GROUPS) {
  const l = hands.filter((x) => group(x) === g);
  const of = (src) => pc(l.filter((x) => x.src === src).length, hands.filter((x) => x.src === src).length);
  console.log(`${g.padEnd(18)}${per(l.length)} ${pc(l.length, hands.length)}  ${of("daily")}  ${of("endless")}  |  ${pc(often[g]?.[0] || 0, o0)} ${pc(often[g]?.[1] || 0, o1)} ${pc(money[g] || 0, m)}  | ${pc(l.filter((x) => x.right === 0).length, l.filter((x) => x.right !== null).length)}`);
}
console.log("by drill: " + [...Map.groupBy(hands, (x) => `${x.drill}`)].sort((a, b) => b[1].length - a[1].length).map(([k, l]) => `${k} ${pc(l.length, hands.length).trim()}`).join(", "));

/* dead time */
console.log("\ndead time          nothing is wrong there   nobody could tell   the answer had no grade   easy for everybody   hard");
for (const g of ["", ...GROUPS]) {
  const l = hands.filter((x) => !g || group(x) === g);
  if (l.length) console.log(`${(g || "all").padEnd(18)}${["none", "ungraded"].map((k) => pc(l.filter((x) => x[k]).length, l.length)).join("                 ")}              ${pc(l.filter((x) => !x.graded).length, l.length)}                  ${pc(l.filter((x) => x.trivial).length, l.length)}            ${pc(l.filter((x) => x.hard).length, l.length)}`);
}
const bad = hands.filter((x) => x.bad || !x.say);
if (bad.length) console.log(`\n${bad.length} hands without words: ${[...new Set(bad.map((x) => x.bad || x.drill))].slice(0, 5).join("; ")}`);
