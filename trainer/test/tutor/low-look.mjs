// Deals a mixed run of spots as Practice does and prints, for reading, the solver's reason and what stands under "At low stakes":
//   FLOPS=<folder> nice node test/tutor/low-look.mjs [how many] [seed] [drills]
import { deal, say } from "./reasons.mjs";
import { load, model, stop } from "./app.mjs";
const { DRILLS } = await load("drills.js");
const { why } = await load("why.js");
const low = await load("low-stakes.js");
const [n = "40", seed = "1", ids] = process.argv.slice(2);
const list = ids?.split(",") || DRILLS.map((d) => d.id);
const count = {};
let k = 0;
for (let round = 0; k < +n; round++) for (let j = 0; j < list.length && k < +n; j++) {
  const id = list[j];
  for await (const { d } of deal(1, +seed + round, [id])) {
    k++;
    await low.meetLow(d);
    const main = model.mainOf(d);
    const w = why(d, main);
    const name = (i) => model.actLabel(d.acts[i], { pot: d.street ? d.pot : undefined });
    console.log(`\n#${k} ${id} | ${say(d)}\n   SOLVER ${name(main)}: ${w.plain?.text || w.lines[w.lead ?? 0]}`);
    const x = low.lowStakes(d, main);
    count[x ? (x.same ? "same: " : "") + x.rule : "nothing"] = (count[x ? (x.same ? "same: " : "") + x.rule : "nothing"] || 0) + 1;
    console.log(`   LOW    ${x ? `[${x.rule}] ${x.text}` : "-"}`);
    d.acts.forEach((_, i) => { const y = i !== main && low.lowStakes(d, i); if (y && y.text !== x?.text) console.log(`     after ${name(i)} (${model.grade(d, i).score}): ${y.text}`); });
  }
}
console.log("\n", count);
await stop();
process.exit(0);
