// What a player really reads: hands from the drills that are open, dealt with the switches the app ships with (trust.js), and every sentence under every answer
// held against the charts and the solutions. claims, plain and hints switch the closed grades on for themselves (core/late-on.mjs); this file must not.
//   PER=40 node --test trainer/test/tutor/ships.test.mjs   deals more of each
import test, { after } from "node:test";
import assert from "node:assert/strict";
globalThis.pokeyAllSpots = false;
const { show, truth, verdicts } = await import("./claims.mjs");
const { preTruth, preVerdicts, showPre } = await import("./pre-claims.mjs");
const { drills, load, model, stop } = await import("./app.mjs");
const { why } = await load("why.js");
after(stop);
const PER = Number(process.env.PER) || 8;
const open = drills.DRILLS.filter((d) => !d.off && !d.multi && d.available !== false && d.id !== "full-hand");

test("the switches are those that ship", () => {
  for (const k of ["pokeyLate", "pokeyOpeners", "pokeyThrees", "pokeyFlopSizes", "pokeyApart", "pokeyTsolver"]) assert.equal(globalThis[k], undefined, k);
  assert.ok(open.length >= 6, open.map((d) => d.id).join());
});

const seen = {};
for (const x of open) test(`${x.id}: no sentence is false or unknown, whatever is answered`, { timeout: 900000 }, async () => {
  const bad = [];
  let [n, graded] = [0, 0];
  for (let k = 0; k < PER; k++) {
    const d = await x.make({ level: 1 + (k % 3) });
    if (!d) continue;
    n++;
    graded += d.acts.some((_, i) => model.counts(model.grade(d, i)));
    seen[d.street] = (seen[d.street] || 0) + 1;
    let r;
    await drills.rangeEquity(d); // as Practice does before it explains
    if (!d.street) {
      r = (await preVerdicts(d, await preTruth(d))).r;
    } else {
      const t = await truth(d);
      if (!t) continue;
      r = (await verdicts(d, t)).r;
    }
    for (const y of r) if (y.ok === false || y.ok === "unproven") bad.push(`${y.kind}: ${y.text}\n${d.street ? show(d) : showPre(d)}`);
    for (const i of d.acts.keys()) assert.doesNotMatch(JSON.stringify([why(d, i).plain, why(d, i).lines]), /undefined|NaN|nothing is graded|not passed our checks/i, d.key);
  }
  assert.deepEqual([...new Set(bad)], []);
  assert.ok(n > 0 && graded === n, `${graded} of ${n} with a grade`);
});
test("hands before and on the flop were among them, and no turn or river", () => assert.deepEqual(Object.keys(seen), ["0", "1"]));
