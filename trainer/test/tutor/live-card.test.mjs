// A hand dealt on a card of the tutor before the flop (walk, quiz, coach) has the grade of today's chart, or the plain reason why there is none: never that an earlier chart said something else.   node --test test/tutor/live-card.test.mjs
import test, { after } from "node:test";
import assert from "node:assert/strict";
const { drills: D, load, stop } = await import("./app.mjs");
const [M, S, C, T] = await Promise.all(["model", "tutor-spotcard", "cards", "tsolver"].map((f) => load(f + ".js")));
await T.loadTsolver();
after(stop);

test("a live card before the flop", async () => {
  // Small blind against a 3-bet: on the chart, without grades. Button against one: graded.
  const open = S.pack(await D.replay({ k: "pf|f f f f r3 r9", c: C.parse("Ah6h") }));
  for (const i of open.acts.keys()) {
    const g = S.gradeOf(open, i);
    assert.ok(!M.counts(g) && !g.turned && g.alone, JSON.stringify(g));
    assert.doesNotMatch(M.unsureSay(g), /another chart/);
  }
  const d = await D.replay({ k: "pf|f f f r2.5 f r11", c: C.parse("AhAd") });
  const q = S.pack(d);
  for (const i of q.acts.keys()) assert.deepEqual([S.gradeOf(q, i).grade, S.gradeOf(q, i).score], [M.grade(d, i).grade, M.grade(d, i).score]);
  assert.ok(M.counts(S.gradeOf(q, 0)) && S.gradeOf(q, 0).score < 100, "folding aces is wrong");
  // An answer kept from before, called right where the chart says wrong, still drops out with that reason.
  const old = S.unpack({ ...S.answered(q, 0), g: "best", l: 0 });
  assert.ok(S.gradeOf(old, 0).turned);
});
