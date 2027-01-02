// "Your own spots again": what is dealt, that nothing is judged anew, and what is said.
import "../core/late-on.mjs"; // looks at kinds of spots that are closed for players now (trust.js), for itself
import test from "node:test";
import assert from "node:assert/strict";
import "../core/shim.mjs";
const load = (f) => import(new URL(`../../web/js/${f}`, import.meta.url));
const store = await load("store.js");
store.status.state = "local";
await load("drills.js");
const { REST, ROUND, beside, dealable, roundOf, sumUp, verdictOn } = await load("own-again.js");
const { known } = await load("hand-results.js");
const { blank, fromHistory, toHistory } = await load("hand.js");
const { parse } = await load("cards.js");

const cards = ["KhQd", "QhJh", "KsTs", "AhTd", "Jh9h", "AdQs", "KhJs", "Ts9s", "Ah9h", "QsTs"];
const make = (i, bad, o = {}) => {
  const hand = { ...blank({ n: 6, sb: 1, bb: 2, live: true }), hero: 1, cards: parse(cards[i % 10]), board: parse("Jc8d5c2d"), acts: ["f", "f", "r5", "f", "f", "c", "x", "b5", "c", "x", "b14", bad ? "f" : "c"] };
  const x = toHistory(hand, { id: "a" + i, when: Date.now() - i * 1e6 });
  const h = fromHistory(x).hand;
  const at = 11;
  store.put("meta", "hs-Enteredbyyoua" + i, { kind: "solved", v: `3|${(globalThis.pokeyData?.tables || []).map((f) => String(f).slice(-24)).join(",")}`, over: true, of: JSON.stringify([h.n, h.hero, h.cards, h.board, h.acts, h.stacks.map((q) => Math.round(q * 100))]),
    spots: [{ at: 6, from: "library", i: 0, g: { grade: "best", score: 100, loss: 0, share: 0 }, pot: 5.5, call: 0, acts: [{ t: "x" }, { t: "b", to: 4 }], f: [1, 0], e: [2, 1.9], m: 0.03, exploit: 0.001, why: "" }, { at, from: "solver", i: bad ? 0 : 1, g: bad ? { grade: "blunder", score: 0, loss: 3, share: 0.15 } : { grade: "best", score: 100, loss: 0, share: 0 }, pot: 12.5, call: 7, acts: [{ t: "f" }, { t: "c", to: 7 }, { t: "r", to: 25 }], f: [0.02, 0.95, 0.03], e: [0, 3, 0.5], m: 0.015, exploit: 0.0002, why: "", said: { text: "You are ahead.", tip: "" }, ...o }] });
  assert.ok(known(h, "Entered by youa" + i), "the kept answer is read");
  return x;
};
const post = (l) => l.filter((x) => x.street === 2);

test("a kept decision is dealt again with its own grade", async () => {
  const l = post(await dealable([make(0, true), make(1, false)]));
  assert.equal(l.length, 2);
  const [bad, good] = [l.find((x) => !x.right), l.find((x) => x.right)];
  assert.deepEqual(verdictOn(bad, "fold"), { v: "wrong", same: true });
  assert.equal(verdictOn(bad, "call").v, "right");
  assert.equal(verdictOn(good, "fold").v, "wrong");
  assert.equal(bad.step.board.length, 4);
  assert.equal(bad.step.toCall > 0, true);
});
test("nothing without a safe grade is dealt", async () => {
  assert.equal(post(await dealable([make(2, true, { from: "own" })])).length, 0, "a flop solved here has its own rule");
  assert.equal(post(await dealable([make(3, true, { hint: true })])).length, 0, "an estimate");
  assert.equal(post(await dealable([make(4, true, { i: 1 })])).length, 0, "the rules say something else than the grade");
  assert.equal(post(await dealable([make(5, false, { f: [0.5, 0.5, 0], e: [1, 1, 0.99] })])).length, 0, "nothing is wrong there");
});
test("hands against bots are not dealt, and one entered twice comes once", async () => {
  const [bad, good] = [make(6, true), make(7, false)];
  const bots = { ...bad, site: "Against bots" }; // kept only where something went wrong: it would give the answer away
  store.put("meta", "hs-Againstbotsa6", store.get("meta", "hs-Enteredbyyoua6"));
  assert.ok(known(fromHistory(bots).hand, "Against botsa6"), "it has an answer that could be dealt");
  assert.equal(post(await dealable([bots])).length, 0);
  const twice = { ...good, id: "b7" };
  store.put("meta", "hs-Enteredbyyoub7", store.get("meta", "hs-Enteredbyyoua7"));
  assert.equal(post(await dealable([good, twice])).length, 1);
});
test("a kept answer without a grade says that other ranges could change it only where the solution can tell the loss", () => {
  const near = (loss, m) => { const x = make(8, true, { g: { grade: "unsure", loss: null, share: null, score: 100, near: loss }, m }); return known(fromHistory(x).hand, "Entered by youa8").find((y) => y.street === 2).g.ranges; };
  assert.equal(near(0.3, 0.035), undefined, "2.4% of the pot, with a solution that can be off by 3.5%");
  assert.equal(near(0.3, 0.015), "late");
});
test("a round mixes wrong with right, one spot a hand, and rests what was answered", async () => {
  const all = post(await dealable(Array.from({ length: 10 }, (_, i) => make(i, i < 6))));
  const l = roundOf(all);
  assert.ok(l.length <= ROUND && l.length >= 8);
  assert.ok(Math.abs(l.filter((x) => x.right).length - l.filter((x) => !x.right).length) <= 1);
  assert.equal(new Set(l.map((x) => x.key)).size, l.length);
  assert.equal(roundOf(all.filter((x) => !x.right)).length, 0, "only mistakes would give the answer away");
  const now = Date.now();
  const seen = Object.fromEntries(all.map((x) => [x.id, [now - 2 * 864e5, x.right ? 1 : 0]]));
  assert.equal(roundOf(all, seen).length, 0);
  assert.ok(roundOf(all, seen, { now: now + REST.right }).length > 0);
});
test("the words fit the answer", async () => {
  const x = post(await dealable([make(0, true)]))[0];
  assert.match(beside(x, "fold", "wrong"), /still is/);
  assert.match(beside(x, "call", "right"), /better play/);
  assert.match(beside(x, "raise", "open"), /neither way/);
  assert.equal(sumUp([{ x, v: "right" }, { x: { ...x, right: true }, v: "wrong" }, { x, v: "open" }]).head, "1 of 2 right");
  const none = sumUp([{ x, v: "open" }, { x, v: "open" }]);
  assert.doesNotMatch(none.head + none.text, /\d|right|wrong/, "never 0 of 0");
});
