// An own hand after the flop is answered with the bets that were really made: half the pot asks for 25%, not for the 30% of the nearest usual size.
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { cards, load, model, stop } from "./app.mjs";
const { HandSolve } = await load("hand-solve.js");
const { blank } = await load("hand.js");
const { NodeView, Tree } = await load("tree.js");
const { studyOpts } = await load("study-hand.js");
const { MENU } = await load("menu.js");
const { combo, parse } = cards;
after(stop);
globalThis.pokeyDeviceFlops = true; // the app answers no flop from a solve of its own today (js/menu.js), but the sizes it would ask for stay checked

/** Plays the hand through a stand-in for the solver that offers exactly the sizes it was asked for. Returns the solve and the trees used. */
async function run(t, hand) {
  const real = Tree.prototype.node;
  t.after(() => (Tree.prototype.node = real));
  const trees = new Set();
  const all = new Map(cards.COMBOS.map((_, c) => [c, 0]));
  Tree.prototype.node = async function (steps) {
    if (this.stored.size) return real.call(this, steps);
    trees.add(this);
    let v = null;
    for (const s of [null, ...steps]) {
      if (typeof s === "string") { v.street++; v.board = [...v.board, parse(s)[0]]; v.bets = [0, 0]; v.p = 0; continue; }
      if (s === null) v = { street: this.board.length - 2, board: this.board, pot: this.start.pot, stacks: [...this.start.stacks], bets: [0, 0], p: 0 };
      else {
        const a = v.acts[s];
        const to = a.t === "c" ? v.bets[1 - v.p] : a.to ?? v.bets[v.p];
        const add = to - v.bets[v.p];
        v = { ...v, pot: v.pot + add, stacks: v.stacks.map((x, q) => (q === v.p ? x - add : x)), bets: v.bets.map((x, q) => (q === v.p ? to : x)), p: 1 - v.p };
      }
      const z = (v.street > 1 && this.late?.[v.street]) || this.sizes || {};
      const bets = z[["", "flopBet", "turnBet", "riverBet"][v.street]] || (v.street === 1 ? [0.33, 0.75] : [0.5, 1]);
      const call = v.bets[1 - v.p] - v.bets[v.p];
      v.acts = call > 0 ? [{ t: "f" }, { t: "c" }] : [{ t: "x" }, ...bets.map((b) => ({ t: "b", to: Math.round(b * v.pot * 100) / 100 }))];
    }
    const q = v.acts.map(() => 1 / v.acts.length);
    return new NodeView({ player: v.p, street: v.street, board: v.board, pot: v.pot, bets: v.bets, stacks: v.stacks, acts: v.acts, reach: this.start.reach, exploit: 0.002, hands: new Map([...all.keys()].map((c) => [c, { freq: q, ev: q.map(() => 1) }])) });
  };
  const live = hand.acts.length && [1, 5];
  const call = async (req) => (assert.equal(req.do, "ranges"), { ranges: Object.fromEntries(live.map((p) => [p, [[combo(...parse(p === 1 ? "9h8h" : "QsQd")), 1]]])) });
  const s = new HandSolve(hand, () => {}, { call });
  await s.run();
  return { s, trees: [...trees] };
}
const btn = (board, acts, hero = 1) => blank({ n: 6, hero, cards: parse(hero === 1 ? "9h8h" : "QsQd"), board: parse(board), acts: ["f", "f", "f", "r2.5", "f", "c", ...acts] });

test("the price of a flop bet is the one that was paid", async (t) => {
  for (const [bet, need] of [[2.75, 0.25], [5.5, 1 / 3], [3.6, 0.283]]) {
    const { s, trees } = await run(t, btn("Td7c2s", ["x", "b" + bet, "c"]));
    const x = s.spots.find((y) => y.street === 1 && y.step.toCall > 0);
    assert.equal(x.state, "done", x.why);
    assert.ok(Math.abs(x.d.toCall - x.step.toCall) < 0.03, `${bet} to call, answered as ${x.d.toCall}`);
    assert.ok(Math.abs(model.price(x.d).need - need) < 0.005, `needs ${model.price(x.d).need}`);
    assert.ok(trees[0].sizes.flopBet.length === 2, "a phone has room for two");
  }
});
test("the next street begins with the real pot and its own sizes", async (t) => {
  const { s } = await run(t, btn("Td7c2s5hKd", ["x", "b2.75", "c", "x", "b6.6", "c", "x", "b10", "c"]));
  for (const x of s.spots.filter((y) => y.street)) {
    assert.equal(x.state, "done", x.why);
    assert.ok(Math.abs(x.d.pot - x.step.pot) < 0.15 && Math.abs(x.d.toCall - x.step.toCall) < 0.15, `street ${x.street}: pot ${x.d.pot} and ${x.step.pot}, to call ${x.d.toCall} and ${x.step.toCall}`);
  }
  // Study shows the same bets, not "none".
  const { spot } = studyOpts(s.spots.find((y) => y.street === 1), s.hand);
  assert.ok(spot.flop.includes(0.5) && spot.turn.includes(0.6) && spot.river.length > 1 && spot.flopRaise.length, JSON.stringify([spot.flop, spot.turn, spot.river]));
});
test("a flop where nobody bet keeps the usual sizes", async (t) => {
  const { trees } = await run(t, btn("Td7c2s", ["x", "x"]));
  assert.deepEqual(trees[0].sizes, MENU);
});

test("an open of a size the charts do not know is said on every street, once", async (t) => {
  const { sizeDoubt } = await load("engine.js");
  const hand = (to) => blank({ n: 6, hero: 1, cards: parse("9h8h"), board: parse("Td7c2s5h"), acts: ["f", "f", "f", "r" + to, "f", "c", "x", "b5", "c", "x", "b9", "c"] });
  const { text } = await sizeDoubt(["f", "f", "f", "r6", "f"], {});
  assert.match(text, /not trained on a raise to 6 bb/);
  const { s } = await run(t, hand(6));
  assert.ok(s.spots.length > 3);
  for (const x of s.spots) {
    assert.equal(x.state, "done", x.why);
    assert.equal(x.d.doubt, text, `street ${x.street}`);
    assert.equal(x.why.split(text).length, 2, `street ${x.street}: ${x.why}`);
  }
  for (const x of (await run(t, hand(2.5))).s.spots) assert.ok(!x.d.doubt && !/trained/.test(x.why || ""), x.why);
});
test("Play says it after the flop too, once, and only under a graded answer", async () => {
  const bot = await load("playbot.js");
  const { preflop } = await load("engine.js");
  const h = (to) => ({ start: Array(6).fill(10000), log: ["f", "f", "f", "r", "f", "c"].map((x, i) => ({ street: 0, t: x, ...(x === "r" && { to }) })) });
  const text = await bot.sizeStory(h(600), preflop);
  assert.match(text, /not trained on a raise to 6 bb/);
  assert.equal(await bot.sizeStory(h(250), preflop), "");
  const x = { street: 2, state: "graded", why: "", d: {} };
  assert.equal(bot.withDoubt(bot.withDoubt(x, text), text).why, text);
  assert.equal(x.d.doubt, text);
  assert.equal(bot.withDoubt({ street: 2, state: "none", why: "no", d: {} }, text).why, "no");
});
