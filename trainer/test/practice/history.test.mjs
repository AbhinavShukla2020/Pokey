// node --test trainer/test/practice/history.test.mjs   A stored answer opened again is about the action that was taken.
import "../core/late-on.mjs";
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { install, stopWorkers } from "../core/shim.mjs";
install();
after(stopWorkers);
const { replay, withAnswer } = await import("../../web/js/drills.js");
const { grade, unsureSay } = await import("../../web/js/model.js");
const a = { t: 1, k: "pf|", d: "play", s: 0, c: [51, 47], b: [], p: "UTG", a: 2, acts: ["f", "r2.5", "c1"], f: [0, 100, 0], e: null, g: "mistake", l: null, pot: 1.5, n: "UTG before the flop" };

test("a limp at the table stays a limp, and TSolver's chart, which has none, gives it no verdict", async () => {
  const d = withAnswer(await replay(a), a);
  assert.equal(d.acts[d.did].t, "c");
  assert.equal(d.freq[d.did], 0);
  assert.equal(grade(d, d.did).grade, "unsure");
  assert.equal(grade(d, d.did).gap, "none");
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
  for (const to of [11, 9.5, 12.5]) {
    const b = { ...a, k: line, c: [51, 46], p: "BB", a: 2, acts: ["f", "c2.5", "r" + to], f: [0, 0, 100], g: "best" };
    const d = withAnswer(await replay(b), b);
    assert.equal(d.acts.length, 3);
    assert.equal(d.acts[d.did].t, "r");
    assert.equal(!!d.note, to !== now);
  }
  const wrong = { ...a, k: line, c: [20, 1], p: "BB", a: 2, acts: ["f", "c2.5", "r10"], f: [0, 0, 100], g: "best" }; // 7 2 offsuit
  // By another chart than the one of that day it is not judged anew: it is left out, and why is said.
  const { goneGrade, noLonger } = await import("../../web/js/guessed-answers.js");
  assert.equal(withAnswer(await replay(wrong), wrong).then, undefined);
  assert.ok(noLonger(wrong));
  assert.match(unsureSay(goneGrade(wrong)), /^We now grade by another chart before the flop, and it says something else here/);
  // Where both say that it was wrong, or right, the answer keeps its grade, and a finer step that no longer fits is named.
  const finer = { ...wrong, g: "blunder" };
  const d = withAnswer(await replay(finer), finer);
  assert.equal(d.then, "blunder");
  assert.match(decisionFacts(d, d.did).join(" "), /was graded Blunder/);
  // An all-in is never taken for a raise.
  const jam = { ...a, k: "pf|r2 f f f|20", c: [51, 47], p: "SB", a: 2, acts: ["f", "c2", "r16.5"], f: [0, 0, 100], g: "best" };
  const j = withAnswer(await replay(jam), jam);
  assert.ok(!j.acts[j.did].allin);
});
test("the drill on big opens is closed and says why, at every table", async () => {
  const { DRILLS, drill } = await import("../../web/js/drills.js");
  assert.ok(!DRILLS.some((d) => d.id === "big-opens"));
  assert.match(drill("big-opens").error, /^Closed for now\. Against a raise to more than 3\.5 big blinds/);
});
// Answers as the version of December 26, 2026 stored them, when flops had two bet sizes and rivers all-in only with little behind.
const OLD = {
  flop: {"t":1798398482022,"k":"f:f-c-r5.4-f-f-f-c:100:9d8s6s|0","d":"cbet-ip","s":1,"c":[17,16],"b":[29,27,19],"p":"CO","a":2,"acts":["x","b4.05","b9.22"],"f":[0,22,79],"e":[20.89,21.35,21.37],"g":"best","l":0,"pot":12.3,"n":"CO vs HJ, raised pot","ac":0.01,"off":0.0009,"hd":2},
  river: {"t":1798398504166,"k":"f:f-r2.5-f-c-f-f:100:AhJsTs|1.1.Th.1.1.Qs","d":"river-bet","s":3,"c":[51,46],"b":[50,39,35,34,43],"p":"HJ","a":1,"acts":["x","b7.11","b16.17","b28.02"],"f":[100,0,0,0],"e":[7.88,7.16,4.63,4.19],"g":"mistake","l":0.72,"pot":21.56,"n":"HJ vs BTN, raised pot","off":0.0001,"hd":2},
  other: {"t":1798398527146,"k":"f:f-f-f-r2.5-f-r10-r22-c:100:Jc7d4d|0.1.1.Kd","d":"4bet-pots","s":2,"c":[41,33],"b":[36,21,9,45],"p":"BB","a":1,"acts":["x","b33.37","b66.88!"],"f":[100,0,0],"e":[91.59,89.91,90.17],"g":"mistake","l":1.68,"pot":66.74,"n":"BB vs BTN, 4-bet pot","ac":0.0106,"off":0.0015,"hd":2},
};
test("an old answer opens although the solver has more bet sizes there now, and it is about the size that was bet", async () => {
  for (const x of [OLD.flop, OLD.river]) {
    const d = withAnswer(await replay(x), x);
    assert.ok(d.acts.length > x.acts.length, x.k);
    assert.equal(d.acts[d.did].t + d.acts[d.did].to, x.acts[x.a]);
    assert.ok(Math.abs(d.pot - x.pot) < 0.05);
    assert.ok(d.ev, "nothing was added that the solver does not know");
    await assert.rejects(replay(x, { exact: true }), /other bet sizes/);
  }
});
test("where a bet on the way has another size now, the old answer is about another spot and does not open", async () => {
  await assert.rejects(replay(OLD.other), /other bet sizes/);
});
