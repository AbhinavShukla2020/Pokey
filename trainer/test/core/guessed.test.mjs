// Ranges that come from lines the solver was never trained on are a guess: nothing after the flop is graded by them. And a trained
// hand that really is a coin toss keeps its answer.
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { cards as C, engine, load, stop } from "../tutor/app.mjs";
after(stop);
const H = await load("hand.js");
const { HandSolve, howSure, unsure, verdict } = await load("hand-solve.js");
const { stepData } = await load("tutor-played.js");
const bot = await load("playbot.js");
const D = await load("dealer.js");

test("only seats that went on without an answer are named, and only while they are in", async () => {
  const of = async (l) => [...(await engine.guessed(l.split(" ")))];
  assert.deepEqual(await of("c f f f r4 f c"), [2]);
  assert.deepEqual(await of("c f f f r4 f f"), []);
  for (const l of ["f f f r2.5 f c", "f f f r2.5 f r10 c", "f f f f c x", "f f f f c r4 c", "c c f f f x", "f f f r5 f c"]) assert.deepEqual(await of(l), [], l);
});
test("a coin toss that was trained is an answer", async () => {
  const at = async (line, hand) => (await engine.preflop(line)).grid[C.classOf(...C.parse(hand))];
  assert.ok(await at(["f", "f", "f"], "Ah2c"), "A2o on the button, 50 to 50");
  assert.ok(await at(["f", "f", "f", "f", "c"], "9h6c"), "96o in the big blind after a limp");
  assert.equal(await at("c f f f r4 f".split(" "), "AhAc"), null);
});
test("an own hand is not graded after a limp, a raise and a call", async () => {
  const solve = async (acts, hero) => {
    const hand = H.blank({ n: 6, hero, cards: C.parse("AhKc"), board: C.parse("Kd8c5h2s7d"), acts: acts.split(" ") });
    assert.equal(H.problem(hand), "");
    const s = new HandSolve(hand, () => {}, { call: async () => { throw new Error("stop here"); } });
    await s.run();
    return { hand, s };
  };
  const { hand, s } = await solve("c f f f r4 f c x x x b4 c x x", 2);
  const x = s.spots.at(-1);
  assert.equal(s.bare, true);
  // The solver is stood in for: only what is said about its answer is looked at.
  Object.assign(x, { state: "done", from: "solver", exploit: 0.004, bare: true, holds: [], chosen: 0, g: { grade: "blunder", loss: 1, share: 0.2, score: 0 }, d: { ...x.d, acts: [{ t: "x" }, { t: "b", to: 5 }], freq: [0, 1], ev: [1, 2], street: 3, pot: 17, toCall: 0, estimate: true } });
  assert.ok(unsure(x));
  assert.match(howSure(x, hand), /ranges are a guess/);
  assert.notEqual(verdict(x).tone, "bad");
  const q = await stepData(x, hand, 3, 3);
  assert.equal(q.loss, null);
  assert.equal(q.ev, null);
  assert.ok(!(await solve("f f f r2.5 f c x b2 c x x x x", 5)).s.bare);
});
test("nor is one at the table", async () => {
  const play = (line) => {
    const h = D.deal(Array(6).fill(10000), {});
    for (const t of line.split(" ")) D.act(h, /^r/.test(t) ? { to: parseFloat(t.slice(1)) * 100 } : t);
    return h;
  };
  assert.equal(await bot.guessedPot(play("c f f f r4 f c"), engine.preflop), true);
  assert.equal(await bot.guessedPot(play("f f f r2.5 f c"), engine.preflop), false);
});
