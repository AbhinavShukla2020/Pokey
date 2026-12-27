// An own hand at a table of 7 or 8 where an early seat played: the ranges come from a general rule, so nothing after the flop is
// graded, the card says why, and the hand can still be walked through. The solver itself is replaced.
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { cards, load, stop } from "./app.mjs";
const { HandSolve, howSure, handFacts, unsure, verdict } = await load("hand-solve.js");
const { endData, playedAsk, stepData } = await load("tutor-played.js");
const { keySpot } = await load("study-hand.js");
const { Tree } = await load("tree.js");
const { blank } = await load("hand.js");
const { combo, parse } = cards;
after(stop);

/** Two players from the flop on, at a table of 8. `early`: the first seat is one of them. */
const eight = (early) => blank({ n: 8, hero: early ? 2 : 7, cards: parse("AhKd"), board: parse("Ks8c5h2s9d"), acts: [...(early ? ["r2.5", "f", "f", "f", "f", "f"] : ["f", "f", "f", "f", "f", "r2.5"]), "f", "c", "x", "b3", "c", "x", "b8", "c", "x", "x"] });
async function played(t, hand) {
  const real = Tree.prototype.node;
  t.after(() => (Tree.prototype.node = real));
  // Whatever the player did is a blunder by this solver, so that a grade would show.
  Tree.prototype.node = async function () {
    return { acts: [{ t: "x" }, { t: "b", to: this.board.length === 3 ? 3 : 8 }], at: () => ({ freq: this.board.length === 5 ? [0, 1] : [1, 0], ev: this.board.length === 5 ? [1, 9] : [9, 1] }), pot: 6, toCall: 0, exploit: 0.002, reach: [] };
  };
  const seat = hand.hero === 2 ? 2 : 5; // six seats are left where two early ones folded
  const call = async (req) => (assert.equal(req.do, "ranges"), { ranges: { 1: [[combo(...parse("QhQd")), 1]], [seat]: [[combo(...hand.cards), 1]] } });
  const s = new HandSolve(hand, () => {}, { call });
  await s.run();
  return s;
}
test("at a table of 8 with an early seat in, nothing after the flop is graded, and the card says why", async (t) => {
  const hand = eight(true);
  const s = await played(t, hand);
  assert.equal(s.spots.find((x) => x.street === 1).state, "none"); // no flop is judged by a solve of its own (js/menu.js)
  const late = s.spots.filter((x) => x.street > 1);
  assert.deepEqual(late.map((x) => [x.state, x.from]), [2, 3].map(() => ["done", "solver"]), late.map((x) => x.why).join());
  for (const x of late) {
    assert.ok(unsure(x));
    assert.doesNotMatch(verdict(x).text, /mistake|blunder|inaccuracy|best|good/i);
    assert.match(howSure(x, hand), /they know tables of up to 6, and at this table of 8 one of the first 2 seats played\. So the ranges come from a general rule\. This is not graded\./);
    const q = await stepData(x, hand, 2, 4);
    assert.deepEqual([q.est, q.loss, q.ev], [1, null, null]);
    assert.match(q.sure, /table of 8 .* not graded/);
  }
  assert.doesNotMatch(handFacts(hand, s).join(" "), /Grade: /);
  assert.equal(keySpot(s.spots), null, "Study does not point at a decision that cost something");
  const e = endData({ versions: [{ hand, solve: s }], turns: [] });
  assert.ok(e.rows.filter((r) => r.est).length === 2 && e.rows.every((r) => r.loss === null) && !e.worst);
  // It can still be walked through to its end.
  const chat = { versions: [{ hand, solve: s }], turns: [] };
  const say = (text) => (chat.turns.push({ role: "user", text }, { role: "assistant", text: playedAsk(text, chat)?.text || "" }), chat.turns.at(-1).text);
  assert.match(say("Walk me through this hand again"), /\[\[played n="1"\]\]/);
  for (const n of [2, 3, 4, "end"]) assert.match(say("Go on"), new RegExp(`n="${n}"`));
});
test("the same table with the early seats folded: only the flop, which is not stored, keeps it from a grade", async (t) => {
  const hand = eight(false);
  const late = (await played(t, hand)).spots.filter((x) => x.street > 1);
  assert.ok(late.every((x) => x.state === "done" && x.hint && !x.bare), late.map((x) => x.why).join());
  assert.equal(verdict(late[0]).text, "Estimate");
  assert.match(howSure(late[0], hand), /not in our library/);
  assert.doesNotMatch(howSure(late[0], hand), /general rule/);
});
