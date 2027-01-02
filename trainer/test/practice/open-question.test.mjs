// A question that was open when the app was closed comes back, whatever kind it is.   node --test trainer/test/practice/open-question.test.mjs
import test, { after } from "node:test";
import assert from "node:assert/strict";
globalThis.pokeyAllSpots = false;
const { drills: D, load, stop } = await import("../tutor/app.mjs");
const [O, W, store] = [await load("practice-open.js"), await load("which-hand.js"), await load("store.js")];
await D.flopsIn;
after(stop);
const again = async (mode, q) => {
  O.keepOpen({ mode, ids: [], count: 1 }, q);
  return O.openQuestion(JSON.parse(JSON.stringify(O.openRun(mode))));
};
for (const part of [undefined, "big3", "open"]) test(`two hands to compare (${part || "any"}): the same two`, async () => {
  for (let i = 0; i < 5; i++) {
    const q = await W.whichQuestion({ avoid: new Set(), flops: [], part });
    if (!q) return assert.fail("no question");
    const back = await again("which-hand", q);
    assert.ok(back, `${q.title} did not come back`);
    assert.deepEqual([back.title, back.options, back.right], [q.title, q.options, q.right]);
  }
});
test("no two hands are compared against a blind's 3-bet while that has no grade", async () => {
  assert.ok(D.drill("vs-3bet").shut || !(await load("trust.js")).SURE.has("vs-3bet"), "it has a grade again: put three back in the list above");
  assert.ok(!(await W.whichQuestion({ avoid: new Set(), flops: [], part: "three" })));
});
test("two hands to compare on a flop: the same two", async () => {
  for (const id of ["vs-cbet", "cbet-ip"]) {
    const q = await (await load("two-flop.js")).flopQuestion(D.drill(id), { avoid: new Set(), flops: [], wide: false, stored: true });
    if (!q) continue;
    const back = await again("endless", q);
    assert.ok(back, `${q.title} did not come back`);
    assert.deepEqual(back.options, JSON.parse(JSON.stringify(q.options)));
  }
});
test("a hand of each drill that practice deals", async () => {
  for (const id of ["open", "bb-defend", "cbet-ip", "vs-cbet"]) for (let i = 0; i < 4; i++) {
    const d = await D.drill(id).make({});
    const back = await again("endless", d);
    assert.ok(back, `${id}: ${d.title} did not come back`);
    assert.deepEqual([back.key, [...back.hero.cards].sort()], [d.key, [...d.hero.cards].sort()]);
  }
});
