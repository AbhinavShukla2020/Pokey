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
