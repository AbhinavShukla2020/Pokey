// An all-in on a river for more than two and a half pots: one called right is uncertain, one called wrong is graded, and no other play is wrong only because of it.
import "../core/late-on.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import "./shim.mjs";
const load = (f) => import(new URL(`../../web/js/${f}`, import.meta.url));
const M = await load("model.js");
await load("drills.js");
const { parse } = await load("cards.js");
const { explain } = await load("drills.js");
const { gradeOf, pack } = await load("tutor-spotcard.js");
const { decisionFacts } = await load("tutor-facts.js");
const seats = [{ name: "BB", stack: 90, bet: 0 }, { name: "BTN", stack: 90, bet: 0 }];
/** Check, 5, 13 and all-in for 90 into 10. */
const spot = (freq, ev, o = {}) => ({ kind: "postflop", drill: "x", key: "river|", title: "BTN vs BB", street: 3, board: parse("Ks8c5h2s7d"), pot: 10, toCall: 0, seats, hero: { seat: 1, cards: parse("AhKd") }, history: [], acts: [{ t: "x" }, { t: "b", to: 5 }, { t: "b", to: 13 }, { t: "b", to: 90, allin: true }], freq, ev, exploit: 0.0001, view: { exploit: 0.0001, source: "live" }, ...o });
const grades = (d) => d.acts.map((_, i) => M.grade(d, i).grade);

test("which all-ins are meant", () => {
  assert.deepEqual(M.deepOnes(spot([1, 0, 0, 0], [5, 4, 3, 2])), [3]);
  const at = (to, o) => M.deepOnes(spot([1, 0, 0, 0], [5, 4, 3, 2], { acts: [{ t: "x" }, { t: "b", to: 5 }, { t: "b", to: 13 }, { t: "b", to, allin: true }], ...o })).length;
  assert.deepEqual([at(25), at(26), at(90, { street: 2 }), at(90, { limits: [1, 1, 1, 1] })], [0, 1, 0, 0]);
  // Facing 5 into 10: the pot after a call is 20, so more than 50 on top of the 5.
  const face = (to) => M.deepOnes({ ...spot([0, 1, 0], [0, 5, 4]), pot: 15, toCall: 5, seats: [{ stack: 85, bet: 5 }, { stack: 90, bet: 0 }], acts: [{ t: "f" }, { t: "c" }, { t: "r", to, allin: true }] }).length;
  assert.deepEqual([face(54), face(56)], [0, 1]);
});
test("a play is not wrong only because the all-in is better, and stays wrong where another play is", () => {
  const d = spot([0, 0.05, 0.25, 0.7], [6, 8.6, 9, 11]);
  assert.deepEqual(grades(d), ["blunder", "unsure", "good", "unsure"]);
  assert.equal(M.grade(d, 1).anySize, true, "a river size is neither right nor wrong");
  assert.ok(Math.abs(M.grade(d, 0).loss - 3) < 1e-9, "held against the best of the others");
  assert.equal(M.grade(d, 3).deep, true);
  assert.equal(M.grade({ ...d, acts: d.acts.map((a) => ({ ...a, allin: undefined })) }, 2).anySize, true, "an all-in that is not set aside is the usual size");
  assert.match(M.unsureSay(M.grade(d, 3)), /two and a half pots is not settled/);
  // The solver makes the play seldom, and only the all-in is better: neither right nor wrong.
  assert.deepEqual(grades(spot([0, 0, 0.05, 0.95], [6, 8, 9, 11])), ["blunder", "unsure", "unsure", "unsure"]);
});
test("such an all-in called wrong is wrong", () => {
  const d = spot([0.1, 0.9, 0, 0], [8, 9, 8.9, 5]);
  assert.deepEqual([M.grade(d, 3).grade, M.grade(d, 1).grade], ["blunder", "best"], "behind the check as well, so it is no question of size");
  assert.equal(M.grade(spot([1, 0, 0, 0], [9, 7, 6, 3]), 3).grade, "blunder");
  assert.equal(M.deepSay(d, 1), "");
});
test("the words, the tutor and the card go by the same", () => {
  const d = spot([0, 0.05, 0.25, 0.7], [6, 7.6, 9, 11]);
  assert.match(explain(d, 3).join(" "), /goes all-in here too.*does not count either way/);
  assert.match(explain(spot([0, 0, 1, 0], [6, 8, 9, 9]), 3).join(" "), /hardly ever makes this all-in/);
  assert.match(explain(d, 2).join(" "), /does not count against you\. Among the other plays yours is a good one/);
  assert.match(explain(d, 1).join(" "), /Betting is right, and which of the smaller sizes is best cannot be told/);
  assert.match(explain(d, 0).join(" "), /Betting is still better than what you did/);
  assert.match(decisionFacts(d, 0).join(" "), /never call it the right play/);
  const card = JSON.parse(JSON.stringify(pack(d)));
  assert.deepEqual(d.acts.map((_, i) => gradeOf(card, i).grade), grades(d));
  assert.ok(!M.isHint(d) && d.freq[3] === 0.7, "the solution itself stays as it is, for Study to show");
});
