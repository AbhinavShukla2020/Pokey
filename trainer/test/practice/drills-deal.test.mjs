// The drill against a 3-bet has hands to deal while only hands measured one by one have a grade: the search has to say which hand it asks about (aloneOf in model.js).
import test, { after } from "node:test";
import assert from "node:assert/strict";
globalThis.pokeyAllSpots = false;
const { drills: D, load, stop } = await import("../tutor/app.mjs");
after(stop);
const M = await load("model.js");
await Promise.all([D.flopsIn, D.listsIn, (await load("bb-exact.js")).loadBB()]);

test("every drill that Practice offers deals, at every level, and what it deals has a grade", async () => {
  for (const d of D.DRILLS.filter((x) => x.available !== false)) for (const o of [{ level: 1 }, { level: 2 }, { level: 2, hard: true }]) {
    const avoid = new Set();
    for (let i = 0; i < 3; i++) {
      const x = await d.make({ ...o, wide: false, stored: true, avoid: d.id === "vs-3bet" ? new Set() : avoid, flops: [] });
      avoid.add(x.sig);
      assert.ok(M.counts(M.grade(x, M.mainOf(x), { simple: true })), `${d.id} ${JSON.stringify(o)} ${x.key}`);
    }
  }
});
