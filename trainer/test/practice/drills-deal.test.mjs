// Every drill that Practice offers really deals. On 1 January 2027 the one against a 3-bet was offered and had nothing to give, because its search left out which hand it asked about (aloneOf in model.js).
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
      // A search may end with nothing now and then, and Practice asks again then, as here.
      const ask = () => d.make({ ...o, wide: false, stored: true, avoid: d.id === "vs-3bet" ? new Set() : avoid, flops: [] });
      const x = await ask().catch(ask).catch(ask);
      avoid.add(x.sig);
      assert.ok(M.counts(M.grade(x, M.mainOf(x), { simple: true })), `${d.id} ${JSON.stringify(o)} ${x.key}`);
    }
  }
});
