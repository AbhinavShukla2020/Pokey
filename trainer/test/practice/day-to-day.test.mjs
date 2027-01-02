// What came on the days before rests: the same hand before the flop is not asked every day, and with few hands they go round. And a flop after one raise mostly asks something.
//   node --test trainer/test/practice/day-to-day.test.mjs        (a whole week: week.mjs)
globalThis.pokeyThrees = "on"; // facing a 3-bet is closed now (BLIND_THREES in trust.js); how few hands go round stays tested
import test, { after } from "node:test";
import assert from "node:assert/strict";
globalThis.pokeyAllSpots = false;
const { drills: D, load, stop } = await import("../tutor/app.mjs");
const { seeded } = await import("../tutor/reasons.mjs");
const H = await load("habits.js");
await D.flopsIn;
await D.listsIn;
after(stop);

test("of the hands of before the one that came longest ago is let in first, and only as many as are needed", () => {
  const all = Array.from({ length: 12 }, (_, i) => `h${i}`);
  assert.deepEqual([...D.rested([], all)], []);
  assert.deepEqual([...D.rested(["h3", "h4"], all)], ["h3", "h4"], "enough others are left");
  assert.deepEqual([...D.rested(["x", ...all], all)], ["x", ...all.slice(3)], "all had their turn: the oldest quarter is free again, and a hand that is no candidate stays");
  assert.deepEqual([...D.rested(["h0"], ["h0"])], ["h0"], "the only one of its kind rests: another kind is dealt");
});

/** Ten days of six hands each, every day with the memory of the days before or without it: how often the very same question came. */
async function days(id, memory, level) {
  const count = new Map();
  let before = [];
  for (let day = 0; day < 10; day++) {
    const avoid = [];
    for (let k = 0; k < 6; k++) {
      seeded(day * 7919 + k * 104729 + level);
      const d = await D.drill(id).make({ level, wide: false, avoid: new Set(avoid), flops: [], ...(memory && { before }) });
      avoid.push(d.sig);
      count.set(d.sig, (count.get(d.sig) || 0) + 1);
    }
    before = [...before.filter((x) => !avoid.includes(x)), ...avoid];
  }
  return { most: Math.max(...count.values()), kinds: count.size };
}
test("facing a 3-bet only 31 hands are graded: over ten days they go round, and none is asked every day", async () => {
  const [was, now] = [await days("vs-3bet", false, 3), await days("vs-3bet", true, 3)];
  console.log("facing a 3-bet, 60 hands in ten days, without and with the memory:", was, now);
  assert.ok(was.most >= 5, `without it the same question comes ${was.most} times`);
  assert.ok(now.most <= 3, `${now.most} times the same`);
  assert.ok(now.kinds >= 28, `${now.kinds} different ones`);
});
test("first in the hard hands are few as well, and do not come twice in a week while others have not come", async () => {
  const [was, now] = [await days("open", false, 3), await days("open", true, 3)];
  console.log("first in, without and with:", was, now);
  assert.ok(now.most <= 3 && now.most < was.most, `${was.most} times, now ${now.most}`);
  assert.ok(now.kinds > was.kinds, `${now.kinds} against ${was.kinds}`);
});
for (const [id, most] of [["cbet-ip", 0.13], ["vs-cbet", 0.08]]) test(`${id}: most hands have an answer that is wrong, and a few close ones stay (clear.test.mjs)`, async () => {
  let [n, idle] = [0, 0];
  for (let k = 0; k < 150; k++) {
    seeded(k * 7919 + 12);
    const d = await D.drill(id).make({ level: 2, wide: false, avoid: new Set(), flops: [] }).catch(() => null);
    if (!d) continue;
    n++;
    idle += !Object.values(H.lookOf(d).marks).includes(false);
  }
  console.log(`${id}: ${idle} of ${n} hands with nothing to get wrong`);
  assert.ok(n > 140 && idle / n <= most, `${idle} of ${n}`);
});
