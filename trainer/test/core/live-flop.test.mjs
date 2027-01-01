// A flop solved on the device is graded no finer for having been solved further than those of Practice, wherever it is graded.
//   node --test trainer/test/core/live-flop.test.mjs
import "../core/late-on.mjs";
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { install, stopWorkers } from "./shim.mjs";
install();
after(stopWorkers);
const load = (f) => import(`../../web/js/${f}`);
const M = await load("model.js");
const { Tree, NodeView } = await load("tree.js");
const { combo, parse } = await load("cards.js");

const FAR = 0.0014; // how far a flop is solved outside Practice
const own = parse("AhKd");
const me = combo(...own);
const foe = combo(...parse("QhQd"));
const reach = () => [me, foe].map((c) => Float32Array.from({ length: 1326 }, (_, i) => +(i === c)));
/** Checking is 0.1 bb of 11 behind betting: 0.9% of the pot. */
const node = (o = {}) => new NodeView({
  player: 0, street: 1, board: parse("Ks8c5h"), pot: 11, bets: [0, 0], stacks: [95, 95], reach: reach(), acts: [{ t: "x" }, { t: "b", to: 6 }],
  hands: new Map([[me, { freq: [0, 1], ev: [1, 1.1] }]]), source: "live", exploit: FAR, rare: 1, ...o,
});
const board = (street) => parse("Ks8c5h2s3d").slice(0, street + 2);

test("the margin: a live flop counts as 0.5% off at least, everything else goes by its own distance", () => {
  const at = (o) => M.margin({ street: o.street ?? 1, pot: 11, view: node({ ...o, board: board(o.street ?? 1) }) });
  assert.equal(at({}), 0.0175);
  assert.equal(at({ exploit: 0.005 }), 0.0175, "as in Practice");
  assert.equal(at({ exploit: 0.01 }), 0.035, "a worse one keeps its wider margin");
  assert.equal(at({ source: "library" }), 0.005, "a stored flop");
  assert.equal(at({ source: "library", exploit: 0.003 }), 3.5 * 0.003);
  assert.equal(at({ street: 2, exploit: 0.002 }), 0.015, "a turn");
  assert.equal(at({ street: 3, exploit: 0.0005 }), 0.015, "a river, by the same line");
  assert.equal(M.margin({ street: 1, pot: 11, limits: [0.11], view: node() }), 0.01, "three players or more have limits of their own");
});

test("Study: the quiz on a flop solved here, and on one from the library", async () => {
  const { postDealer } = await load("study-quiz.js");
  const deal = (source) => postDealer(node({ source }), ["BB", "BTN"], "Your solve", "")();
  assert.equal(M.grade(deal("live"), 0).grade, "unsure");
  assert.equal(M.grade(deal("live"), 1).score, 100);
  assert.equal(M.grade(deal("library"), 0).grade, "inaccuracy");
});

test("an answer is stored with the true distance and the margin used, and is read back the same", async () => {
  const { postDealer } = await load("study-quiz.js");
  const { withAnswer } = await load("drills.js");
  const { pack, gradeOf, answered } = await load("tutor-spotcard.js");
  for (const [source, grade, ac] of [["live", "unsure", 0.0175], ["library", "inaccuracy", undefined]]) {
    const d = postDealer(node({ source }), ["BB", "BTN"], "Your solve", "k")();
    const a = JSON.parse(JSON.stringify(M.attempt(d, 0)));
    assert.deepEqual([a.g, a.off, a.ac], [grade, FAR, ac], source);
    assert.equal(M.tooFine(a), false, "it is a new answer");
    assert.equal(withAnswer(d, a).then, undefined, "dealt again it has the same grade");
    const card = JSON.parse(JSON.stringify(pack(d)));
    assert.equal(gradeOf(card, 0).grade, grade, `a ${source} card`);
    assert.deepEqual([answered(card, 0).g, answered(card, 0).off, answered(card, 0).ac], [grade, FAR, ac]);
  }
  const d = postDealer(node(), ["BB", "BTN"], "Your solve", "k")();
  assert.equal(withAnswer(d, { ...M.attempt(d, 0), g: "inaccuracy" }).then, "inaccuracy", "one marked by the finer margin says what it was");
});

test("a hand brought to the tutor: its flop is not solved here, and says so", async (t) => {
  const { HandSolve, NO_VERDICT } = await load("hand-solve.js");
  const { blank } = await load("hand.js");
  const real = Tree.prototype.node;
  t.after(() => (Tree.prototype.node = real));
  let asked = 0;
  Tree.prototype.node = async function () {
    asked = this.board.length;
    return node();
  };
  const hand = blank({ n: 6, hero: 5, cards: own, board: board(1), acts: ["f", "f", "f", "r5", "f", "c", "x", "x"] }); // the player is on the button and checks behind
  const s = new HandSolve(hand, () => {}, { call: async () => ({ ranges: { 1: [[foe, 1]], 5: [[me, 1]] } }) });
  await s.run();
  const [check] = s.spots.filter((x) => x.street === 1);
  assert.equal(asked, 0);
  assert.deepEqual([check.state, check.why, check.g], ["none", NO_VERDICT, undefined]);
});

test("Play and the hand history solve no flop at all", async () => {
  const { canSolve } = await load("playbot.js");
  const g = (street) => ({ hero: 0, h: { done: false, street, folded: [false, false, true], stack: [90, 90, 100], log: [] } });
  assert.deepEqual([1, 2, 3].map((s) => canSolve(g(s))), [false, true, true]);
});

test("a flop that the engine solved here says that it did, where that is allowed (menu.js)", async (t) => {
  globalThis.pokeyDeviceFlops = true;
  t.after(() => delete globalThis.pokeyDeviceFlops);
  const some = (l) => Float32Array.from({ length: 1326 }, (_, i) => +l.some((x) => combo(...parse(x)) === i));
  const tree = new Tree({ ranges: [some(["AhKd", "QhJh", "7c7d"]), some(["QhQd", "AcJc", "9d8d"])], board: board(1), pot: 11, stacks: [20, 20], limit: { target: 0.005, maxMs: 20000 } });
  const v = await tree.node([]);
  assert.deepEqual([v.source, v.street], ["live", 1]);
  assert.ok(v.exploit <= 0.005);
  assert.equal(M.margin({ street: 1, view: v }), 0.0175);
  // All-in at any depth is for rivers. With 90 bb behind 11 a flop has none, with or without sizes of its own.
  const deep = await new Tree({ ranges: [some(["AhKd", "QhJh", "7c7d"]), some(["QhQd", "AcJc", "9d8d"])], board: board(1), pot: 11, stacks: [90, 90], limit: { target: 0.005, maxMs: 20000 } }).node([]);
  assert.deepEqual(deep.acts.map((a) => !!a.allin), deep.acts.map(() => false));
});
