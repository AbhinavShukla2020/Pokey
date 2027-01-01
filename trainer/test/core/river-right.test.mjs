// When a river play is called right, wrong or neither (bot/eval/RIVER-RIGHT.md): the two lines, the turns after which nothing is graded, answers from before, and what Practice deals.
import "../core/late-on.mjs";
import test from "node:test";
import assert from "node:assert/strict";
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
const M = await import("../../web/js/model.js");
const { parse } = await import("../../web/js/cards.js");
const { ledKey, noLonger } = await import("../../web/js/guessed-answers.js");
const { pack, gradeOf } = await import("../../web/js/tutor-spotcard.js");

const X = { t: "x" }, B = (to) => ({ t: "b", to }), C = { t: "c" }, R = (to) => ({ t: "r", to });
const turn = (...acts) => acts.map((a, k) => ({ street: 2, p: k % 2, a, mix: 0.5 }));
const spot = (freq, ev, more = {}) => ({
  street: 3, board: parse("Kd8c5h2s9c"), pot: 10, toCall: 0, acts: [X, B(3.3), B(7.5)], freq, ev, key: "k", drill: "river-bet", title: "Test", history: [], trail: turn(X, X),
  hero: { seat: 0, cards: parse("KhQh") }, seats: [{ name: "BB", bet: 0, stack: 90 }, { name: "BTN", bet: 0, stack: 90 }], view: { exploit: 0.0001, rare: 0.5 }, ...more,
});
const of = (d, i) => { const g = M.grade(d, i, { simple: true }); return M.counts(g) ? (g.score === 100 ? "right" : "wrong") : "none"; };

test("right only for a kind of play the hand makes often enough", () => {
  assert.deepEqual([of(spot([0.71, 0.29, 0], [5, 5, 4]), 1), of(spot([0.69, 0.31, 0], [5, 5, 4]), 1)], ["none", "right"]);
  assert.equal(of(spot([0.6, 0.2, 0.2], [5, 5, 5]), 1), "right", "two sizes of a bet count together");
  assert.equal(of(spot([0.98, 0.02, 0], [5, 5, 4]), 1), "none", "level, but hardly ever made");
  assert.equal(of(spot([0.98, 0.02, 0], [5, 5, 4]), 0), "right");
  assert.equal(M.grade(spot([0.71, 0.29, 0], [5, 5, 4]), 1).thin, true);
  assert.match(M.unsureSay(M.grade(spot([0.71, 0.29, 0], [5, 5, 4]), 1)), /only now and then/);
});
test("wrong only from 12% of what is at stake; turns keep their lines", () => {
  assert.deepEqual([of(spot([1, 0, 0], [5, 3.81, 3]), 1), of(spot([1, 0, 0], [5, 3.79, 3]), 1)], ["none", "wrong"]);
  const t = { street: 2, board: parse("Kd8c5h2s"), trail: [] };
  assert.deepEqual([of(spot([1, 0, 0], [5, 4.5, 3], t), 1), of(spot([0.8, 0.2, 0], [5, 5, 4], t), 1)], ["wrong", "right"]);
});
test("no grade after a turn bet of the first player or a raise", () => {
  const way = (...acts) => of(spot([1, 0, 0], [5, 2, 2], { trail: turn(...acts) }), 1);
  assert.deepEqual([way(X, X), way(X, B(5), C), way(B(5), C), way(X, B(5), R(15), C), way(B(5), R(15), C)], ["wrong", "wrong", "none", "none", "none"]);
  const d = spot([1, 0, 0], [5, 2, 2], { trail: turn(B(5), C) });
  assert.match(M.unsureSay(M.grade(d, 1)), /who holds what/);
  assert.equal(M.turnDoubt({ ...d, limits: [1, 1, 1] }), false, "three players have rules of their own");
  assert.equal(M.turnDoubt({ ...d, street: 2 }), false);
  assert.equal(M.turnDoubt({ ...spot([1, 0, 0], [5, 2, 2]), trail: undefined, view: { led: true, rare: 1 } }), true, "a tree says it where the way is not told");
  const flop = [{ street: 1, p: 0, a: B(2), mix: 1 }, { street: 1, p: 1, a: C, mix: 1 }];
  assert.equal(M.turnDoubt({ ...d, trail: [...flop, ...turn(X, X)] }), false, "a bet on the flop is no turn bet");
});
test("own hands and the bot table: told from what was done", () => {
  const did = (...acts) => [{ street: 1, p: 1, t: "b" }, { street: 1, p: 4, t: "c" }, ...acts.map(([p, t]) => ({ street: 2, p, t }))];
  assert.deepEqual([did([1, "x"], [4, "x"]), did([1, "x"], [4, "b"], [1, "c"]), did([1, "b"], [4, "c"]), did([1, "x"], [4, "b"], [1, "r"], [4, "c"]), did()].map(M.ledTurn), [false, false, true, true, false]);
  const d = spot([1, 0, 0], [5, 2, 2], { trail: undefined, led: true });
  assert.deepEqual([of(d, 1), of({ ...d, led: undefined }, 1)], ["none", "wrong"]);
});
test("answers from before: the turn is told from the key", () => {
  const k = (turn) => `btn-bb-9s8s6d|0.2.1.2h.${turn}.Kd.0`;
  assert.deepEqual(["0.0", "0.2.1", "1.1", "3.1", "0.2.2.1", "1.2.1"].map((t) => ledKey(k(t))), [false, false, true, true, true, true]);
  assert.deepEqual(["btn-bb-9s8s6d|1.1.2h.0", "play|Kd8c5h2s9c", "", undefined].map(ledKey), [false, false, false, false]);
  const a = { s: 3, g: "blunder", l: 3, pot: 10, d: "river-bet", off: 0.0001, a: 1, acts: ["x", "b3.3"], f: [100, 0] };
  assert.deepEqual([noLonger({ ...a, k: k("1.1") }), noLonger({ ...a, k: k("0.0") })], [true, false]);
});
test("a card kept in a chat says the same", () => {
  for (const d of [spot([0.71, 0.29, 0], [5, 5, 4]), spot([1, 0, 0], [5, 2, 2]), spot([1, 0, 0], [5, 2, 2], { trail: turn(B(5), C) })]) for (const i of [0, 1])
    assert.equal(gradeOf(JSON.parse(JSON.stringify(pack(d))), i).grade, M.grade(d, i).grade);
});
test("answers from before", () => {
  const a = (o) => ({ s: 3, g: "good", l: 0, pot: 10, k: "x", d: "river-bet", off: 0.0001, ac: 0.12, a: 1, acts: ["x", "b3.3", "b7.5"], f: [80, 10, 10], ...o });
  assert.equal(noLonger(a()), true);
  assert.equal(noLonger(a({ f: [60, 20, 20] })), false);
  assert.equal(noLonger(a({ s: 2 })), false);
  assert.equal(noLonger(a({ np: 3 })), false);
  assert.equal(noLonger(a({ g: "unsure", l: null })), false);
  const good = { grade: "good", loss: 0, share: 0, score: 100 };
  assert.equal(M.counts(M.lateGrade(good, [0.8, 0.2], 1, 3, [X, B(3)])), false);
  assert.equal(M.lateGrade(good, [0.6, 0.4], 1, 3, [X, B(3)]), good);
  assert.equal(M.lateGrade(good, [0.8, 0.2], 1, 2, [X, B(3)]), good);
});
