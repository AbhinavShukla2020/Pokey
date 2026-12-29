// Run: node --test trainer/test/play/words.test.mjs   What the table says: actions, "since you last acted", results, statistics.
import test from "node:test";
import assert from "node:assert/strict";
import { act, deal } from "../../web/js/dealer.js";
import { asYou, entered, lifetime, outcome, since, solverDoes, told, worthALook } from "../../web/js/playbot.js";
import { parse } from "../../web/js/cards.js";

const FULL = [...Array(52).keys()];
/** Deal with chosen cards first, the rest behind them. */
const table = (n, first = [], stack = 10000) => deal(Array(n).fill(stack), { deck: [...first, ...FULL.filter((c) => !first.includes(c))] });
const play = (h, ...as) => (as.forEach((a) => act(h, typeof a === "number" ? { to: a } : a)), h);

test("actions are told in words", () => {
  // Six seats: SB 0, BB 1, UTG 2, HJ 3, CO 4, BTN 5.
  const h = play(table(6), "f", "f", 250, 800, "f", "f", 2000, "c");
  assert.deepEqual(told(h), ["folds", "folds", "opens to 2.5 bb", "3-bets to 8 bb", "folds", "folds", "4-bets to 20 bb", "calls"]);
  play(h, 2075, "c");
  assert.equal(told(h).at(-2), "bets 20.8 bb, 50% of the pot");
  assert.equal(asYou(told(h).at(-2)), "bet 20.8 bb, 50% of the pot");
  assert.equal(asYou("3-bets to 8 bb"), "3-bet to 8 bb");
});
test("limps and a raise over them", () => {
  const h = play(table(6), "c", "c", 500, "f", "f", "f");
  assert.deepEqual(told(h).slice(0, 3), ["limps", "limps", "raises to 5 bb"]);
});
test("since the player last acted", () => {
  const h = table(6);
  assert.equal(since(h, 2), "You are first to act.");
  play(h, "f");
  assert.equal(since(h, 3), "Everyone before you folds.");
  play(h, "c", "c", "f", "f");
  assert.equal(since(h, 1), "HJ and CO limp.");
  play(h, "x");
  assert.equal(since(h, 1), "You are first to act on the flop.");
  play(h, 300, "c", "c");
  assert.equal(since(h, 1), "HJ and CO call. You are first to act on the turn.");
  play(h, "x", 400);
  assert.equal(since(h, 1), "HJ bets 4 bb, 32% of the pot.");
});
const NAME = (p) => `cards ${p}`;
test("results: win, loss, split and no showdown", () => {
  const walk = play(table(2), "f"); // seat 1 is the button and small blind
  assert.equal(outcome(walk, 0, NAME), "Everyone else folds. You take the pot.");
  assert.equal(outcome(walk, 1, NAME), "BB takes the pot, nobody calls.");
  const down = (first) => play(table(2, first), "c", "x", "x", "x", "x", "x", "x", "x");
  const win = down([...parse("AsAd"), ...parse("7c2d"), ...parse("KhQs9d4c3h")]);
  assert.match(outcome(win, 0, NAME), /^You win with cards 0\. \S+ has cards 1\.$/);
  assert.match(outcome(win, 1, NAME), /^BB wins with cards 0\. You have cards 1\.$/);
  const split = down([...parse("2s3d"), ...parse("2c3h"), ...parse("AhKsQdJcTh")]);
  assert.match(outcome(split, 0, NAME), /^You and \S+ split the pot with cards 0\.$/);
});
test("a side pot is named", () => {
  const first = [...parse("QsQd"), ...parse("7c2d"), ...parse("AsAd"), ...parse("Kh9s8d4c3h")];
  const h = deal([10000, 10000, 2000], { deck: [...first, ...FULL.filter((c) => !first.includes(c))] });
  play(h, 2000, 10000, "c");
  assert.ok(h.done);
  assert.equal(outcome(h, 0, NAME), "BTN wins the main pot with cards 2. You win the side pot with cards 0.");
});
test("hands played and raised", () => {
  const h = play(table(6), "f", "c", 400, "f", "f", "f", "c");
  assert.deepEqual([2, 3, 4, 1].map((p) => entered(h, p)), [{ vp: 0, pf: 0 }, { vp: 1, pf: 0 }, { vp: 1, pf: 1 }, { vp: 0, pf: 0 }]);
});
test("all tables so far, with older sessions that kept no swings", () => {
  assert.equal(lifetime([{ hands: [] }]), null);
  const l = lifetime([{ play: { hands: 100, won: 50, sq: 40000 } }, { play: { hands: 100, won: -20 } }]);
  assert.equal(l.hands, 200);
  assert.equal(l.won, 30);
  assert.equal(l.sq, 48100);
  assert.ok(Math.abs(l.rate - 15) < 1e-9 && l.swing > 100, "the range of luck is told with it");
});
test("close decisions are never among those worth another look", () => {
  const x = (grade, loss, state = "graded") => ({ grade, loss, state });
  const hands = [{ g: { notes: [x("good", 0.1), x("mistake", 1), x("inaccuracy", 0.2)] } }, { g: { notes: [x("blunder", 4), x("mistake", 2), x(undefined, 9, "none")] } }];
  assert.deepEqual(worthALook(hands).map((o) => o.x.loss), [4, 2, 1]);
});

test("what the solver does: all sizes count as one play, and a second play it makes often is named", () => {
  const say = (a) => ({ f: "Fold", c: "Call", x: "Check", b: `Bet ${a.to}`, r: `Raise to ${a.to}` })[a.t];
  assert.equal(solverDoes({ acts: [{ t: "f" }, { t: "c" }, { t: "r", to: 2.5 }], freq: [0.51, 0, 0.49] }, say), "The solver mixes: fold 51%, raise to 2.5 49%.");
  assert.equal(solverDoes({ acts: [{ t: "f" }, { t: "r", to: 2.5 }], freq: [1, 0] }, say), "The solver's main play: fold, 100% of the time.");
  assert.equal(solverDoes({ acts: [{ t: "x" }, { t: "b", to: 3 }, { t: "b", to: 7 }], freq: [0.1, 0.5, 0.4] }, say), "The solver's main play: bet 3 or another size, 90% of the time.");
});
