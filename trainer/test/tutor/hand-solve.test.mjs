// A brought hand, solved street by street. The solver itself is replaced: only the order of the work is looked at.
//   node --test trainer/test/tutor/hand-solve.test.mjs
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { install, stopWorkers } from "../core/shim.mjs";
install();
after(stopWorkers);
const { HandSolve, NO_VERDICT } = await import("../../web/js/hand-solve.js");
const { Tree } = await import("../../web/js/tree.js");
const { blank } = await import("../../web/js/hand.js");
const { combo, parse } = await import("../../web/js/cards.js");

test("a flop bet the solver never makes does not cost the grade of the turn", async (t) => {
  const real = Tree.prototype.node;
  t.after(() => (Tree.prototype.node = real));
  // Solved from the flop on, the hand is gone once it has bet; solved from the turn on, it is there.
  Tree.prototype.node = async function (steps) {
    const cards = steps.filter((x) => typeof x === "string").length;
    const last = steps.findLastIndex((x) => typeof x === "string");
    const bets = steps.slice(last + 1).length; // actions on this street
    const acts = bets === 2 ? [{ t: "f" }, { t: "c" }] : [{ t: "x" }, { t: "b", to: 6 }];
    const gone = this.board.length === 3 && cards > 0;
    return { acts: bets === 2 ? [{ t: "f" }, { t: "c" }] : acts, at: () => (gone ? null : { freq: [0.5, 0.5], ev: [1, 1.2] }), pot: 11, toCall: 0, exploit: 0.002, reach: [] };
  };
  const hand = blank({ n: 6, hero: 5, cards: parse("AhKd"), board: parse("Ks8c5h2s"), acts: ["f", "f", "f", "r5", "f", "c", "x", "b6", "c", "x", "b6"] });
  const me = combo(...hand.cards);
  const call = async (req) => {
    assert.equal(req.do, "ranges");
    return { ranges: { 1: [[combo(...parse("QhQd")), 1]], 5: [[me, 1]] } };
  };
  const s = new HandSolve(hand, () => {}, { call });
  await s.run();
  const [flop, turn] = s.spots.filter((x) => x.street);
  assert.deepEqual([flop.state, flop.why], ["none", NO_VERDICT]); // no flop is judged by a solve of its own (js/menu.js)
  assert.equal(turn.state, "done", turn.why);
  assert.equal(turn.from, "solver");
});
