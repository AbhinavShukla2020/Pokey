// A flop bet is dealt without looking through all flops again for every hand of each flop: that held the page up for seconds.   node --test trainer/test/practice/flop-bet-work.test.mjs
import test, { after } from "node:test";
import assert from "node:assert/strict";
globalThis.pokeyAllSpots = false;
const { drills: D, stop } = await import("../tutor/app.mjs");
const { seeded } = await import("../tutor/reasons.mjs");
await D.flopsIn;
await D.listsIn;
after(stop);

test("how often a deal asks for the name of a board, counted and not timed", async () => {
  const { has } = Map.prototype;
  let n = 0;
  const all = [];
  Map.prototype.has = function (k) { // canon() in flop-pool.js keeps its names in a Map, by the six letters of the flop
    if (typeof k === "string" && k.length === 6) n++;
    return has.call(this, k);
  };
  try {
    for (let k = 0; k < 12; k++) {
      seeded(k * 7919 + 3);
      n = 0;
      await D.drill("cbet-ip").make({ level: 2 + (k % 2), wide: false, stored: true, avoid: new Set(), flops: [] });
      all.push(n);
    }
  } finally {
    Map.prototype.has = has;
  }
  console.log("names asked for in a deal:", all.join(", "));
  assert.ok(Math.max(...all) < 400000, `${Math.max(...all)} in one deal`);
});
