// Lines before the flop that the solver was never trained on. The engine sends an even split there, which is no answer: nothing
// may be graded by it, and Study, own hands, the player's review and the tutor's lookups all say that there is none.
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { cards as C, engine, load, model, stop } from "../tutor/app.mjs";
after(stop);
const H = await load("hand.js");
const { HandSolve } = await load("hand-solve.js");
const { stepData } = await load("tutor-played.js");
const { judgePreflop } = await load("hhparse.js");
const { trained } = await load("study-columns.js");
const { spotName } = await load("study-kit.js");
const T = await load("tutor-facts.js");
const seats = await load("seats.js");

const own = async (acts, hero, cards, n = 6) => {
  const hand = H.blank({ n, hero, cards: C.parse(cards), acts: acts.split(" ") });
  assert.equal(H.problem(hand), "");
  const s = new HandSolve(hand, () => {}, { call: async () => { throw new Error("no"); } });
  await s.run();
  return Promise.all(s.spots.map(async (x, i) => ({ x, q: await stepData(x, hand, i + 1, s.spots.length) })));
};

test("limping, being raised and folding aces is not called the best play", async () => {
  for (const [acts, hero] of [["c f f f r4 f f", 2], ["f f f c f r4 f", 5], ["f f c r4 f f f", 4]]) {
    const [limp, fold] = await own(acts, hero, "AsAh");
    assert.equal(fold.x.state, "none", acts);
    assert.match(fold.q.sure, /too rare for the charts/);
    assert.match(limp.q.note, /It has no value for limping/, "and the grade for the limp says what it is worth");
  }
});
test("the same in a hand history, where the small blind's limp still has its chart, but no grade", async () => {
  const hand = (hero, l) => ({ n: 6, hero, stacks: Array(6).fill(100), cards: C.parse("AsAh"), board: [], notes: [], warn: [], posts: [], acts: l.map(([p, t, to]) => ({ s: 0, p, t, ...(to && { to }) })) });
  const utg = await judgePreflop(hand(2, [[2, "c"], [3, "f"], [4, "f"], [5, "f"], [0, "r", 4], [1, "f"], [2, "f"]]), 6, engine.preflop);
  assert.ok(!utg.grade && /too rare/.test(utg.why));
  const sb = await judgePreflop(hand(0, [[2, "f"], [3, "f"], [4, "f"], [5, "f"], [0, "c"], [1, "r", 4], [0, "f"]]), 6, engine.preflop);
  assert.ok(sb.decision.freq && !model.counts(sb.grade) && sb.grade.alone === "blinds");
});
test("every limper, raise and re-raise: an answer where there is one, else none anywhere", async () => {
  for (let l = 0; l < 5; l++) for (const more of [["r4"], ["r4", "r14"], ["r4", "a"]]) {
    const line = [...Array(l).fill("f"), "c", ...Array(4 - l).fill("f"), ...more];
    const pf = await engine.preflop(line);
    const has = pf.grid.some(Boolean);
    assert.equal(trained(pf), has && l === 4, line.join(" "));
    if (l < 4) assert.ok(!has, line.join(" "));
  }
});
test("a raise over a limp is not called an open, nor the limper's raise a 3-bet", () => {
  assert.equal(spotName("f f f f c r4".split(" "), 6), "SB vs BB raise");
  assert.equal(spotName("f f f f c r4 r14".split(" "), 6), "BB vs SB re-raise");
  assert.equal(spotName("f f f r2.5 c r12".split(" "), 6), "BTN vs BB 3-bet");
  assert.equal(spotName("c r4".split(" "), 2), "BTN vs BB raise");
});
test("the tutor is told that there is no answer, not that a hand is folded a third of the time", async () => {
  const tool = T.toolsFor({ kind: "topic" }).find((t) => /preflop/.test(t.name));
  const r = await tool.execute({ line: "c f f f f r4", hand: "AA" });
  assert.doesNotMatch(JSON.stringify(r), /33%/);
});
test("after the flop too: a raised pot that began with a limp is called rougher, a plain one is not", async () => {
  assert.match(T.roughness({ key: "hand|9", street: 1, entry: { line: ["c", "f", "f", "r4", "f", "f", "c"] } }), /limped before the raise/);
  assert.equal(T.roughness({ key: "hand|9", street: 1, entry: { line: ["f", "f", "f", "r2.5", "f", "c"] } }), "");
  assert.match(T.roughness({ key: "hand|9", street: 1, entry: { line: ["f", "f", "f", "f", "c", "x"] } }), /limped pots/);
});
test("a check made on the engine's own charts fits the ones the app reads", async () => {
  const { rawEngine } = await import("./shim.mjs");
  const raw = rawEngine();
  const ask = async (line, o) => raw({ op: "preflop", line, ...o });
  assert.equal(await seats.openPrint(), await seats.openPrint(ask));
  assert.equal(await seats.printOf(), await seats.printOf(ask));
});
