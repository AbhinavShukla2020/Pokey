// Two hands to compare before the flop come back as the same two: by our own values, which alone can say which is worth more.   node --test trainer/test/practice/open-pairs.test.mjs
import "../core/own-chart.mjs";
import test, { after } from "node:test";
import assert from "node:assert/strict";
globalThis.pokeyAllSpots = false;
const { drills: D, load, stop } = await import("../tutor/app.mjs");
const [O, W] = [await load("practice-open.js"), await load("which-hand.js")];
await D.flopsIn;
after(stop);
for (const part of [undefined, "big3", "open"]) test(`two hands to compare (${part || "any"}): the same two`, async () => {
  for (let i = 0; i < 5; i++) {
    const q = await W.whichQuestion({ avoid: new Set(), flops: [], part });
    if (!q) return assert.fail("no question");
    O.keepOpen({ mode: "which-hand", ids: [], count: 1 }, q);
    const back = await O.openQuestion(JSON.parse(JSON.stringify(O.openRun("which-hand"))));
    assert.ok(back, `${q.title} did not come back`);
    assert.deepEqual([back.title, back.options, back.right], [q.title, q.options, q.right]);
  }
});
test("no two hands are compared against a blind's 3-bet while that has no grade", async () => {
  assert.ok(D.drill("vs-3bet").shut || !(await load("trust.js")).SURE.has("vs-3bet"), "it has a grade again: put three back in the list above");
  assert.ok(!(await W.whichQuestion({ avoid: new Set(), flops: [], part: "three" })));
});
