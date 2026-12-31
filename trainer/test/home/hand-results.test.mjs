// What the solver found out about a kept hand, remembered, and amounts in chips a live table has.
import test from "node:test";
import assert from "node:assert/strict";
import "../core/shim.mjs";
const load = (f) => import(new URL(`../../web/js/${f}`, import.meta.url));
const store = await load("store.js");
store.status.state = "local";
const { catchUp, catching, follow, forget, known, short, stopCatching } = await load("hand-results.js");
const { inChips, wholeDollars, writer } = await load("table-money.js");
const { blank, inChipsOf } = await load("hand.js");
const { howSure, optionWord, verdict } = await load("hand-solve.js");
const { parse } = await load("cards.js");

const hand = blank({ n: 6, hero: 5, cards: parse("AhKd"), board: parse("Ks8c5h2s"), acts: ["f", "f", "f", "r5", "f", "c", "x", "x", "x", "x"] }); // on the flop itself a solve says nothing (menu.js)
const wait = async (f) => { for (let i = 0; i < 400 && !f(); i++) await new Promise((r) => setTimeout(r, 5)); assert.ok(f(), "it came"); };

test("a hand is worked out once and remembered, with the same words and grade", async (t) => {
  const { Tree } = await load("tree.js");
  const real = Tree.prototype.node;
  t.after(() => (Tree.prototype.node = real));
  let solves = 0;
  const acts = [{ t: "x" }, { t: "b", to: 5.5 }];
  Tree.prototype.node = async function () {
    solves++;
    return { street: 2, player: 1, acts, pot: 10.5, toCall: 0, exploit: 0.001, source: "live", rare: 1, stacks: [95, 95], bets: [0, 0], reach: [[], []], at: () => ({ freq: [0.1, 0.9], ev: [6, 7.5] }) };
  };
  const { combo } = await load("cards.js");
  const opt = { call: async () => ({ ranges: { 1: [[combo(...parse("QhQd")), 1]], 5: [[combo(...hand.cards), 1]] } }) };
  let heard = 0;
  const a = follow(hand, "Entered by you1", () => (assert.ok(a.solve, "no news before the caller has the solve"), heard++), opt);
  assert.equal(follow(hand, "Entered by you1", () => heard++, opt).solve, a.solve, "opened again while it goes on, it is the same work");
  await wait(() => a.solve.over);
  const x = a.solve.spots.find((y) => y.street === 2);
  assert.equal(x.state, "done", x.why);
  assert.ok(heard > 0 && solves > 0);
  const doc = store.get("meta", "hs-Enteredbyyou1");
  assert.ok(JSON.stringify(doc).length < 1500, "short enough to sync");
  assert.deepEqual(doc.spots.map((s) => s.at), [x.at]);

  const n = solves;
  follow({ ...hand, cards: parse("AsAd") }, "other", () => {}, opt); // another hand takes over
  await new Promise((r) => setTimeout(r, 50));
  const m = solves;
  const b = follow(structuredClone(hand), "Entered by you1", () => {}, opt);
  await wait(() => b.solve.over);
  const y = b.solve.spots.find((z) => z.street === 2);
  assert.equal(solves, m, "nothing is solved again");
  assert.ok(m >= n);
  assert.deepEqual([y.g, verdict(y), howSure(y, hand), y.chosen, y.d.freq, y.d.ev], [x.g, verdict(x), howSure(x, hand), x.chosen, x.d.freq, x.d.ev]);
  // A hand that was corrected is another hand.
  const c = follow({ ...hand, acts: ["f", "f", "f", "r4", "f", "c", "x", "x", "x", "x"] }, "Entered by you1", () => {}, opt);
  await wait(() => c.solve.over);
  assert.ok(solves > m);
  forget(["Entered by you1"]);
  assert.equal(store.get("meta", "hs-Enteredbyyou1"), undefined);
});

test("many hands are worked out one behind the other, and one that is opened goes first", async (t) => {
  const { Tree } = await load("tree.js");
  const { combo } = await load("cards.js");
  const real = Tree.prototype.node;
  t.after(() => (Tree.prototype.node = real));
  Tree.prototype.node = async function () {
    await new Promise((r) => setTimeout(r, 20));
    return { street: 2, player: 1, acts: [{ t: "x" }, { t: "b", to: 5.5 }], pot: 10.5, toCall: 0, exploit: 0.001, source: "live", rare: 1, stacks: [95, 95], bets: [0, 0], reach: [[], []], at: () => ({ freq: [0.1, 0.9], ev: [6, 7.5] }) };
  };
  const like = (cards) => ({ ...hand, cards: parse(cards) });
  const list = ["AsKc", "QsQh", "KhQh", "8h8d"].map((c, i) => ({ hand: like(c), key: "many" + i }));
  const opt = { call: async () => ({ ranges: { 1: [[combo(...parse("JhJd")), 1]], 5: list.map((x) => [combo(...x.hand.cards), 1]) } }) };
  let heard = 0;
  catchUp(list, () => heard++, opt);
  assert.equal(catching().left, 4);
  await wait(() => known(list[0].hand, "many0")?.over);
  // The third is opened while the second is on its way: it comes first, and none is lost.
  const open = follow(list[2].hand, "many2", () => {}, opt);
  await wait(() => open.solve.over);
  assert.ok(!known(list[3].hand, "many3"));
  open.leave();
  await wait(() => !catching());
  for (const x of list) assert.deepEqual([known(x.hand, x.key).over, known(x.hand, x.key).length], [true, 1], x.key);
  assert.ok(heard >= 4);
  forget(list.map((x) => x.key));
  const more = list.map((x, i) => ({ hand: { ...x.hand, board: parse("Ts8c5h2s") }, key: "more" + i })); // not known from before
  catchUp(more, () => {}, opt);
  await wait(() => known(more[0].hand, "more0")?.over);
  stopCatching();
  await new Promise((r) => setTimeout(r, 150));
  assert.equal(catching(), null);
  assert.ok(!known(more[3].hand, "more3"), "stopped is stopped");
});

test("an estimate is remembered as one", () => {
  const x = { at: 6, from: "sampled", chosen: 0, g: null, spread: 0.05, players: 3, equity: 0.4123456, need: null, why: "", d: { pot: 5, toCall: 0, acts: [{ t: "x" }], freq: [1], ev: null, estimate: true } };
  const y = JSON.parse(JSON.stringify(short(x)));
  assert.deepEqual([y.est, y.e, y.equity, y.players], [1, null, 0.4123, 3]);
});

test("a live table has no cents, what a decision is worth does", () => {
  const live = { live: true, sb: 1, bb: 2 };
  assert.ok(wholeDollars(live) && !wholeDollars({ ...live, live: false }) && !wholeDollars({ live: true, sb: 0.5, bb: 1 }));
  assert.deepEqual([4.2, 0.5, 1.5, 0.2, 0, 100].map((x) => inChips(x, live)), [8, 1, 3, 1, 0, 200]);
  assert.deepEqual([0.5, 1.5, 3, 99.6].map((x) => inChips(x, { sb: 2, bb: 5 })), [2, 7, 15, 498], "the blinds as the table posts them");
  const w = writer(2, null, live);
  assert.deepEqual([w.num(4.2), w.chips(1.81), w.act({ t: "r", to: 4.2 }), w.act({ t: "a", to: 97.3, allin: true })], ["$8", "$4", "Raise to $8", "All-in $195"]);
  assert.equal(w.say(0.05), "$0.10");
  assert.equal(w.text("BTN raises to 4.2 bb, you call 3.2. The pot is 8.9 bb. Folding costs 0.35 bb, calling is worth 1.50 bb, 0.24 more than raising."), "BTN raises to $8, you call $6. The pot is $18. Folding costs $0.70, calling is worth $3, $0.48 more than raising.");
  assert.equal(w.text("a bet is worth 7.3 bb"), "a bet is worth $14.60");
  assert.equal(writer(0.1).num(4.2), "$0.42", "online cents stay");
});

test("in a live hand the solver's sizes are chips too, and what the player told stays", async () => {
  const { money } = await load("hand.js");
  assert.equal(inChipsOf(hand, 4.2), "$8");
  assert.equal(optionWord(hand, { t: "r", to: 4.2 }), "raise to $8");
  assert.equal(optionWord(hand, { t: "b", to: 3.75 }, money), "bet $7.50");
  assert.equal(optionWord({ ...hand, live: false }, { t: "r", to: 4.2 }), "raise to $8.40");
});

test("verdicts behind a flop that a computer solved stay when the phone looks at the hand later", async () => {
  const { join, sameRules } = await load("join.js");
  const doc = (at, v, spots) => ({ kind: "solved", v, of: "h", at, over: true, spots });
  const computer = doc(10, "3|charts-1.json", [{ at: 3, from: "library" }, { at: 9, from: "own", g: 1 }]);
  const phone = doc(20, "3|", [{ at: 3, from: "library" }, { at: 9, from: "solver", hint: true }]);
  for (const both of [join("meta/hs-x", computer, phone), join("meta/hs-x", phone, computer)]) {
    assert.deepEqual(both.spots.map((s) => s.from), ["library", "own"]);
    assert.equal(both.at, 21);
    assert.equal(join("meta/hs-x", both, phone), null, "and it does not go back and forth");
    assert.equal(join("meta/hs-x", both, computer), null);
  }
  assert.equal(join("meta/hs-x", phone, { ...computer, v: "2|charts-1.json" }), null, "not with older rules");
  assert.equal(join("meta/hs-x", phone, { ...computer, of: "another" }), null, "not of a hand that was corrected");
  assert.deepEqual([["3|a,b", "3|a,b"], ["3|", "3|a,b"], ["3|a", "3|b"], ["3|", "4|"]].map(([a, b]) => sameRules(a, b)), [true, true, false, false]);
});
