// node --test trainer/test/practice/history.test.mjs   A stored answer opened again is about the action that was taken.
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { install, stopWorkers } from "../core/shim.mjs";
install();
after(stopWorkers);
const { replay, withAnswer } = await import("../../web/js/drills.js");
const { grade } = await import("../../web/js/model.js");
const a = { t: 1, k: "pf|", d: "play", s: 0, c: [51, 47], b: [], p: "UTG", a: 2, acts: ["f", "r2.5", "c1"], f: [0, 100, 0], e: null, g: "mistake", l: null, pot: 1.5, n: "UTG before the flop" };

test("a limp at the table stays a limp, and the grade stays what it was", async () => {
  const d = withAnswer(await replay(a), a);
  assert.equal(d.acts[d.did].t, "c");
  assert.equal(d.freq[d.did], 0);
  assert.equal(grade(d, d.did).grade, a.g);
});
test("the action is found by what it was, not by its place", async () => {
  const b = { ...a, a: 0, acts: ["r2.5", "f"], f: [100, 0], g: "best" };
  const d = withAnswer(await replay(b), b);
  assert.equal(d.acts[d.did].t, "r");
});
test("dealing the hand again offers only what the solver knows", async () => {
  assert.ok((await replay(a)).acts.every((x) => x.t !== "c"));
});
test("a 3-bet whose size the solver has changed is still that raise, and a grade that no longer fits says so", async () => {
  const { decisionFacts } = await import("../../web/js/tutor-facts.js");
  const line = "pf|f f f r2.5 f";
  const now = (await replay({ ...a, k: line, c: [51, 47], p: "BB" })).acts.find((x) => x.t === "r").to;
  for (const to of [10, 12.5]) {
    const b = { ...a, k: line, c: [51, 46], p: "BB", a: 2, acts: ["f", "c2.5", "r" + to], f: [0, 0, 100], g: "best" };
    const d = withAnswer(await replay(b), b);
    assert.equal(d.acts.length, 3);
    assert.equal(d.acts[d.did].t, "r");
    assert.equal(!!d.note, to !== now);
  }
  const wrong = { ...a, k: line, c: [20, 1], p: "BB", a: 2, acts: ["f", "c2.5", "r10"], f: [0, 0, 100], g: "best" }; // 7 2 offsuit
  const d = withAnswer(await replay(wrong), wrong);
  assert.equal(d.then, "best");
  assert.match(decisionFacts(d, d.did).join(" "), /was graded Best/);
  // An all-in is never taken for a raise.
  const jam = { ...a, k: "pf|r2 f f f|20", c: [51, 47], p: "SB", a: 2, acts: ["f", "c2", "r16.5"], f: [0, 0, 100], g: "best" };
  const j = withAnswer(await replay(jam), jam);
  assert.ok(!j.acts[j.did].allin);
});
test("the big opens can be dealt at every table the charts are trained for", async () => {
  const { DRILLS } = await import("../../web/js/drills.js");
  for (const seats of [6, 7, 8]) assert.equal((await DRILLS.find((d) => d.id === "big-opens").make({ seats, now: true })).street, 0);
});
