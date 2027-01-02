// Patterns in the player's own hands: what counts, that each hand counts once, and what is said before there is one.
import "../core/late-on.mjs"; // its made-up answers are turns and rivers, looked at here with their grades
import test from "node:test";
import assert from "node:assert/strict";
import "../core/shim.mjs";
const load = (f) => import(new URL(`../../web/js/${f}`, import.meta.url));
const store = await load("store.js");
store.status.state = "local";
await load("drills.js");
const { CASES, answersOf, moreHands, patternsIn, solvable, waiting, worst } = await load("own-hands.js");
const { known, short } = await load("hand-results.js");
const { blank, fromHistory, toHistory } = await load("hand.js");
const { howSure, howSureAll } = await load("hand-solve.js");
const { parse } = await load("cards.js");

/** One answer of a hand, as answersOf() gives it. `fold`: folded a hand that has to call. */
const turn = (i, fold, o = {}) => ({ t: 1000 + i, own: `Entered by you${i}`, at: 8, k: `hand|8`, d: "own", s: 2, c: [44, 16], b: [46, 24, 13, 0], p: "BB", a: fold ? 0 : 1, acts: ["f", "c", "r30"], f: [2, 95, 3], e: [0, 2, 1], g: fold ? "blunder" : "best", l: fold ? 2 : 0, pot: 18, tc: 9, off: 0.001, n: "BB vs CO, raised pot", ...o });
const check = (i) => turn(i, false, { a: 0, acts: ["x", "b9"], f: [96, 4], e: [3, 2], at: 6, s: 1, b: [46, 24, 13], tc: 0 });
const hands = (n, folds) => Array.from({ length: n }, (_, i) => [turn(i, folds(i)), check(i)]).flat();

test("a mistake made again and again is found, with its hands, and a few are not", () => {
  const { leaks } = patternsIn(hands(60, (i) => i % 2 === 0));
  const l = leaks.find((x) => /^facing-fold/.test(x.id));
  assert.ok(l, "found");
  assert.equal(l.hands.length, 30);
  assert.equal(new Set(l.hands.map((x) => x.key)).size, 30);
  assert.equal(patternsIn(hands(4, () => true)).leaks.length, 0, "four hands prove nothing");
  assert.equal(patternsIn(hands(60, () => false)).leaks.length, 0);
});

test("the same hand many times over is one case", () => {
  const one = hands(60, (i) => i % 2 === 0).map((h) => ({ ...h, own: h.g === "best" ? h.own : "Entered by you0" }));
  assert.deepEqual(patternsIn(one).leaks, []);
  assert.ok(CASES >= 5);
});

test("how many more hands it takes is known only where something points somewhere", () => {
  const few = hands(12, (i) => i % 2 === 0);
  const { all, leaks } = patternsIn(few);
  assert.equal(leaks.length, 0);
  const more = moreHands(all, 12);
  assert.ok(more >= 5 && more % 5 === 0, String(more));
  assert.ok(patternsIn(hands(12 + 2 * more, (i) => i % 2 === 0)).leaks.length > 0, "and by then it shows");
  assert.equal(moreHands(patternsIn(hands(12, () => false)).all, 12), null);
  assert.equal(moreHands([], 0), null);
});

const hand = blank({ n: 6, hero: 5, cards: parse("AhKd"), board: parse("Ks8c5h2d"), acts: ["f", "f", "f", "r5", "f", "c", "x", "b6", "c", "x", "b12", "f"], live: true, sb: 1, bb: 2, cur: "$" });
const spot = (at, g, o = {}) => ({ at, from: "solver", chosen: 0, g: { grade: g, score: g === "best" ? 100 : 0, loss: g === "best" ? 0 : 2 }, exploit: 0.001, why: "", said: { text: "You are ahead.", tip: "Bet good hands." }, d: { pot: 20, toCall: 6, acts: [{ t: "f" }, { t: "c", to: 6 }], freq: [0.02, 0.98], ev: [0, 2], exploit: 0.001, street: 1 }, ...o });
const put = (x, spots, more) => {
  const h = fromHistory(x).hand;
  const id = "hs-" + (x.site + x.id).replace(/[^\w-]/g, "");
  store.put("meta", id, { kind: "solved", v: "3|", of: JSON.stringify([h.n, h.hero, h.cards, h.board, h.acts, h.stacks.map((q) => Math.round(q * 100))]), spots: spots.map(short), ...more });
};

const FLOP = { from: "library" };
test("only what is graded and certain counts", async () => {
  const x = toHistory(hand, { id: "7", when: 5 });
  put(x, [spot(7, "blunder", FLOP), spot(10, "mistake", { from: "sampled", players: 3 })], { over: true });
  const h = fromHistory(x).hand;
  assert.equal(known(h, "Entered by you7").length, 2);
  assert.equal(known(h, "Entered by you7")[0].said.text, "You are ahead.", "the reason is remembered");
  const after = async (y) => (await answersOf(y)).list.filter((a) => a.s);
  assert.deepEqual((await after(x)).map((a) => [a.at, a.s, a.g, a.own, a.d, a.n]), [[7, 1, "blunder", "Entered by you7", "own", "BTN vs BB, raised pot"]]);
  put(x, [spot(7, "blunder", FLOP), spot(10, "unsure")], {});
  assert.equal((await after(x)).length, 1, "a grade in doubt does not count");
  put(x, [spot(7, "blunder", FLOP), spot(10, "mistake")], {});
  assert.equal((await after(x)).length, 2, "after a stored flop the turn counts");
  put(x, [spot(10, "mistake")], {});
  assert.equal((await after(x)).length, 0, "after one that is not stored it does not");
  put(x, [spot(7, "blunder", FLOP), spot(10, "mistake")], {});
  assert.deepEqual((await after({ ...x, unsure: ["BTN's bet on the turn, taken as $24"] })).map((a) => a.s), [1], "nothing from a guessed size on");
  assert.equal((await after({ ...x, unsure: ["The suit of your K, taken as diamonds"] })).length, 2);
});

test("the worst decision of a hand, and which hands can still be worked out", () => {
  assert.equal(worst([{ at: 1, street: 0, grade: "best" }, { at: 8, street: 1, grade: "mistake", loss: 1 }, { at: 9, street: 2, grade: "mistake", loss: 2 }]).at, 9);
  assert.equal(worst([]), null);
  const x = toHistory(hand, { id: "8" });
  assert.ok(solvable(x));
  assert.equal(waiting([x]).length, 1);
  put(x, [spot(7, "best")], { over: true });
  assert.equal(waiting([x]).length, 0);
  // Three saw the flop and nobody folded: nothing there is ever graded.
  assert.ok(!solvable(toHistory(blank({ ...hand, acts: ["f", "f", "f", "r5", "c", "c", "x", "x", "x"] }), { id: "9" })));
});

test("how exact it is, said once for the whole hand", () => {
  const s = (street, o) => ({ street, state: "done", from: "solver", exploit: 0.0004, ...o });
  const t = howSureAll([s(1, {}), s(2, { exploit: 0.0001 })], hand);
  assert.match(t, /^Solved for two players, less than 0\.1% of the pot away from perfect play/);
  assert.equal(t.match(/perfect play/g).length, 1);
  assert.match(howSure(s(1, { exploit: 0.004 }), hand), /within 0\.4% of the pot of perfect play/);
  const mix = howSureAll([s(1, { from: "sampled", players: 3 }), s(2, {}), s(3, {})], hand);
  assert.match(mix, /The turn and river: solved for two players.*The flop: an estimate, because no exact solution exists with 3 players/);
  assert.doesNotMatch(mix, /0\.0%/);
  assert.equal(howSureAll([], hand), "");
});
