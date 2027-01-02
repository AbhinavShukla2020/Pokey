// A habit is named after the spots it rests on and no wider: answers made up so that all mistakes lie in one kind of pot or on one street. The title, the count and the drills follow.
import test from "node:test";
import assert from "node:assert/strict";
import "../core/dom.mjs";
const { patterns } = await import("../../web/js/patterns.js");

const X = [{ t: "f" }, { t: "c", to: 5 }, { t: "b", to: 15 }];
let t = 0;
/** A bet faced where calling is right. `wrong`: it was folded. */
const answer = (s, k, n, wrong) => ({ t: ++t, s, k, n, d: "x", p: "BB", b: [], c: [0, 5], x: X, f: [2, 95, 3], e: [0, 1.5, 0.2], ac: 0.01, pot: 10, tc: 5, a: wrong ? 0 : 1, kind: wrong ? "fold" : "call", g: wrong ? "mistake" : "best", l: wrong ? 1.5 : 0, lost: wrong ? 0.6 : 0, score: wrong ? 40 : 100 });
const many = (n, f) => Array.from({ length: n }, (_, i) => f(i));
const fine = () => many(300, () => answer(1, "btn-bb-Kd8c5h|0", "BTN vs BB", false));
const name = (l) => patterns(l).found.map((p) => p);

test("rivers with three or more players alone: the title says so, and the drill is theirs", () => {
  const [p] = name([...fine(), ...many(40, (i) => answer(3, "mw|utg-btn-bb-Kd8c5h|0", "UTG, BTN and BB", i % 2 === 0))]);
  assert.equal(p.id, "crowd-facing-fold-river");
  assert.equal(p.title, "Folding too much to bets on the river with three or more players in");
  assert.equal(p.topic, "multiway");
  assert.ok(!p.drill && !p.drills.includes("river-call"));
  assert.deepEqual([p.seen.you, p.seen.of], [20, 40]);
});
test("too few of them: no habit is named", () => {
  assert.deepEqual(name([...fine(), ...many(16, (i) => answer(3, "mw|utg-btn-bb-Kd8c5h|0", "UTG, BTN and BB", i % 4 !== 0))]), []);
});
test("one street alone is named, and so is a 3-bet pot", () => {
  assert.equal(name([...fine(), ...many(60, (i) => answer(1, "btn-bb-Kd8c5h|0", "BTN vs BB", i % 2 === 0))])[0].title, "Folding too much to bets on the flop");
  const [p] = name([...fine(), ...many(60, (i) => answer(1, "btn-bb3-Kd8c5h|0", "BTN vs BB, 3-bet pot", i % 2 === 0))]);
  assert.match(p.title, /on the flop in 3-bet pots$|in 3-bet pots on the flop$/);
  assert.deepEqual(p.drills, ["3bet-pots"]);
});
test("mistakes in several kinds of pots keep the wide name", () => {
  const l = [...fine(), ...many(60, (i) => answer(i % 4 < 2 ? 1 : 3, i % 4 < 2 ? "btn-bb-Kd8c5h|0" : "mw|utg-btn-bb-Kd8c5h|0", i % 4 < 2 ? "BTN vs BB" : "UTG, BTN and BB", i % 2 === 0))];
  assert.ok(name(l).every((p) => p.falls.length > 0 && (p.title === "Folding too much to bets" || / (flop|players in)$/.test(p.title))), name(l).map((p) => p.title).join());
});
