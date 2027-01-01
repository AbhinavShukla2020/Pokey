// 3-bet pots: a hand for which no answer is wrong is seldom dealt, first to act or facing a bet. Before that was seen to, one hand in eight was like that.   node --test test/practice/first-idle.test.mjs
import test, { after } from "node:test";
import assert from "node:assert/strict";
globalThis.pokeyAllSpots = false;
const { drills: D, load, stop } = await import("../tutor/app.mjs");
const { seeded } = await import("../tutor/reasons.mjs");
const M = await load("model.js");
await D.flopsIn;
after(stop);

test("first to act in a 3-bet pot: there is mostly something to get wrong, and the spot is still dealt; facing a bet there nearly always is", async () => {
  const drill = D.DRILLS.find((d) => d.id === "3bet-pots");
  let [n, first, idle, faced] = [0, 0, 0, 0];
  for (let k = 0; k < 150; k++) {
    seeded(6151 * k + 77);
    const d = await drill.make({ level: 2, wide: false }).catch(() => null);
    if (!d?.view?.agree) continue;
    n++;
    const none = !d.acts.some((_, i) => ((g) => M.counts(g) && g.score < 100)(M.grade(d, i)));
    if (d.toCall > 0) { faced += none; continue; }
    first++;
    idle += none;
  }
  console.log(`${n} hands, ${first} first to act, ${idle} of them with nothing to get wrong, and ${faced} of those that face a bet`);
  assert.ok(n > 120, `${n} hands`);
  assert.ok(first > 0, "being first to act still comes up");
  assert.ok(idle / n < 0.07, `${idle} of ${n}`);
  assert.ok(faced / n < 0.025, `${faced} of ${n}`);
});
