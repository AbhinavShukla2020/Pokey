// "Better" or "worse" overall only when the look of the practice day before said the same (direction() in skills.js, against look(), the rule until now)?
//   SURE_ONLY=1 nice -n 15 node trainer/test/progress/two-days.mjs
//
// The plan, written down and committed before any of these players was played:
//   Players   seeds 50000, 50007, ... of each kind, none of them played before. 240 who do not change: 120 "does not change", 120 "the same, on harder hands each week".
//             80 who improve: 40 "better, on harder hands each week", 40 "better at everything". 21 days of 30 to 99 hands, looked at on the evening of every day.
//   Counted   once per player and verdict: said on at least one of the evenings. Both rules are asked about the same answers.
//   It ships  if, among the 240, false "better" and false "worse" together are at most half as many as by the rule until now,
//             and among the 80 at least 80% as many are told "better" as by the rule until now.
//   If not    the rule until now stays, and why is written here. No other threshold, kind of player or number of days is tried on these seeds.
//   The idea came from other players (seeds 12000 and 20000 on): of 240 unchanged 16 false verdicts against 2, of 40 who improved 33 noticed against 27.
//
// Result, 1 January 2027: it ships. Unchanged, false verdicts 15 -> 3 (better 9 -> 2, worse 6 -> 1); improving, noticed 75 -> 65 of 80 (87%), none called worse by either rule.
//   By kind: on harder hands 38 -> 30 of 40, better at everything 37 -> 35. On the last evening 50 -> 37 of the 80 who improve read "better".
import { day } from "../../web/js/util.js";
import { flatten } from "../../web/js/leaks.js";
import { direction, look } from "../../web/js/skills.js";
import { threeWeeks } from "./weeks.mjs";
import { poolOf } from "./run.mjs";
import { loadApp } from "./the-app.mjs";

const KINDS = [["does not change", 120, false], ["the same, on harder hands each week", 120, false], ["better, on harder hands each week", 40, true], ["better at everything", 40, true]];
const pool = await poolOf(new URL("pool-sure.jsonl.gz", import.meta.url));
const app = await loadApp();
const X = await import("../../web/js/leak-then.js");
const all = { same: { old: 0, now: 0 }, up: { old: 0, now: 0 }, wrong: { old: 0, now: 0 } };
for (const [name, n, better] of KINDS) {
  const t = { old: { up: 0, down: 0, end: 0 }, now: { up: 0, down: 0, end: 0 } };
  for (let i = 0; i < n; i++) {
    const answers = flatten(threeWeeks(name, app, X, pool, 50000 + i * 7, { every: 99 }).sessions);
    const ends = answers.map((h, k) => (k === answers.length - 1 || day(answers[k + 1].t) !== day(h.t) ? k + 1 : 0)).filter(Boolean);
    const said = { old: ends.map((k) => look(answers.slice(0, k)).say), now: ends.map((k) => direction(answers.slice(0, k)).say) };
    for (const r of ["old", "now"]) {
      for (const w of ["up", "down"]) t[r][w] += said[r].includes(w);
      t[r].end += said[r].at(-1) === "up";
    }
  }
  for (const r of ["old", "now"]) {
    all.same[r] += better ? 0 : t[r].up + t[r].down;
    all.up[r] += better ? t[r].up : 0;
    all.wrong[r] += better ? t[r].down : 0;
  }
  console.log(`${name} (${n}): better ${t.old.up} -> ${t.now.up}, worse ${t.old.down} -> ${t.now.down}, better on the last evening ${t.old.end} -> ${t.now.end}`);
}
const ships = all.same.now <= 0.5 * all.same.old && all.up.now >= 0.8 * all.up.old;
console.log(`unchanged, false verdicts ${all.same.old} -> ${all.same.now}; improving, noticed ${all.up.old} -> ${all.up.now}, called worse ${all.wrong.old} -> ${all.wrong.now}. ${ships ? "It ships." : "It does not ship."}`);
process.exit(0);
