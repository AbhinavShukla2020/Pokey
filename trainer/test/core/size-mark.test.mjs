// Play and size of a bet, each with its own verdict (web/js/size-mark.js): what is marked, what it counts for, and what is kept.
import "../core/late-on.mjs";
import test from "node:test";
import assert from "node:assert/strict";
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
const { attempt, counts, grade, labelOf, toneOf, unsureSay } = await import("../../web/js/model.js");
const { gradeAnswer, markOfStored, scoreOf, sizeKept, sizeMark, sizeOpen, sizesOf, tooWhat, wrongSize } = await import("../../web/js/size-mark.js");
const { noLonger } = await import("../../web/js/guessed-answers.js");
const { flatten } = await import("../../web/js/leaks.js");
const { THREE } = await import("../../web/js/menu.js");
const { decisionFacts } = await import("../../web/js/tutor-facts.js");
const { parse } = await import("../../web/js/cards.js");

const spot = (freq, ev, more = {}) => ({
  street: 2, board: parse("Kd8c5h2s"), pot: 10, toCall: 0, acts: [{ t: "x" }, { t: "b", to: 3.3 }, { t: "b", to: 7.5 }, { t: "b", to: 13 }], freq, ev, key: "f:test", drill: "river-bet", title: "Test", history: [], line: [],
  hero: { seat: 0, cards: parse("KhQh") }, seats: [{ name: "BTN", bet: 0, stack: 90 }, { name: "BB", bet: 0, stack: 90 }], view: { exploit: 0.001, mix: [0.4, 0.2, 0.2, 0.2], close: 0.01 }, ...more,
});
const kept = (d, i) => { const g = gradeAnswer(d, i); return JSON.parse(JSON.stringify({ ...attempt(d, i, sizeKept(d, i, g)) })); };

test("a right bet of a wrong size: neither right nor a blunder", () => {
  const d = spot([0, 1, 0, 0], [4, 6, 5.6, 4.6]);
  assert.deepEqual(sizesOf(d, 1), [1, 2, 3]);
  assert.equal(sizeMark(d, 1).mark, "fine");
  const m = sizeMark(d, 3);
  assert.deepEqual([m.mark, m.best, Math.round(m.loss * 10), tooWhat(d, 3, m)], ["wrong", 1, 14, "big"]);
  const [g, was] = [gradeAnswer(d, 3), grade(d, 3)];
  assert.equal(g.grade, was.grade);
  assert.ok(was.score < 100 && g.score === Math.round(50 + was.score / 2), "half for the play");
  assert.ok(g.score >= 50 && g.score < 100);
  assert.deepEqual([toneOf(g), labelOf(g), wrongSize(g)], ["warn", "Wrong size", true]);
});
test("a wrong play has no word on its size, and no size counts without sizes", () => {
  const d = spot([1, 0, 0, 0], [6, 4, 3, 2]);
  assert.equal(gradeAnswer(d, 2).size, undefined);
  assert.deepEqual(gradeAnswer(d, 2), grade(d, 2));
  const b = spot([0, 1, 0, 0], [4, 6, 5.6, 4.6]);
  assert.equal(gradeAnswer(b, 3, { simple: true }).score, 100);
});
test("flops: only a bet that is far too big is wrong, and only where the rule was tested", () => {
  const flop = (more) => spot([0, 0.9, 0.1, 0], [4, 6, 5.9, 5], { street: 1, board: parse("Kd8c5h"), key: "btn-bb-Kd8c5h|0", view: { exploit: 0.001, close: THREE, source: "library" }, ...more });
  const none = { mark: "unsure", best: null, loss: null };
  const d = flop({});
  assert.deepEqual([sizeMark(d, 1).mark, sizeMark(d, 3)], ["fine", none], "only fine, as it ships");
  globalThis.pokeyFlopSizes = { wrong: "on", fine: "on" }; // what "wrong" does, for the day it comes back
  assert.equal(sizeMark(d, 1).mark, "fine");
  assert.deepEqual(sizeMark(d, 2), none);
  const g = gradeAnswer(d, 3);
  assert.deepEqual([g.size.mark, g.size.best, tooWhat(d, 3, g.size), labelOf(g)], ["wrong", 1, "big", "Wrong size"]);
  assert.ok(g.score >= 50 && g.score < 100);
  assert.equal(scoreOf(kept(d, 3)), g.score, "kept with its points");
  assert.match(decisionFacts(d, 3).join(" "), /clearly too big for this hand, about 1\.00 bb behind/);
  assert.doesNotMatch(decisionFacts(d, 2).join(" "), /too big/);
  assert.deepEqual(sizeMark(flop({ key: "btn-sb3-Kd8c5h|0" }), 3), none, "another pot");
  globalThis.pokeyFlopSizes = { wrong: "off", fine: "off" };
  assert.deepEqual(sizeMark(d, 3), none, "and nothing with the switch off");
  delete globalThis.pokeyFlopSizes;
});
test("kept answers, new and old, have the same points as on the day", () => {
  const d = spot([0, 1, 0, 0], [4, 6, 5.6, 4.6]);
  for (const i of [0, 1, 2, 3]) {
    const [g, a] = [gradeAnswer(d, i), kept(d, i)];
    assert.equal(scoreOf(a), g.score, `new ${i}`);
    const { sz, sb, sl, pg, ...old } = a;
    assert.equal(scoreOf(old), g.score, `old ${i}`);
    if (sz === "w") assert.equal(markOfStored(old).best, sb);
    const [h] = flatten([{ start: 1, hands: [{ ...a, t: 1 }] }]);
    assert.equal(h?.score, g.score);
  }
  assert.equal(attempt(d, 3).g, kept(d, 3).g, "the grade in the file is the old one");
});
test("a size that nobody bets: wrong, without an amount", () => {
  const d = spot([0, 1, 0, 0], [4, 6, 5.6, 4.6]);
  const k = sizeKept(d, 3, { grade: "mistake", size: { mark: "wrong", best: 1, loss: null, never: true } });
  assert.deepEqual(k, { sz: "w", pg: "mistake", sb: 1, sn: 1 });
  const a = { ...attempt(d, 3, k), t: 1 };
  assert.equal(markOfStored(a).never, true);
  assert.ok(scoreOf(a) >= 50 && scoreOf(a) < 100);
  assert.equal(flatten([{ start: 1, hands: [a] }])[0].l, null);
});
test("turns: the measured lines, and what has no mark", () => {
  const mark = (freq, ev, i, more) => sizeMark(spot(freq, ev, more), i).mark;
  assert.equal(mark([0, 1, 0, 0], [4, 6, 5.62, 4.6], 2), "unsure", "3.8% of the pot behind");
  assert.equal(mark([0, 1, 0, 0], [4, 6, 5.58, 4.6], 2), "wrong", "4.2% behind");
  assert.equal(mark([0, 0.5, 0.5, 0], [4, 6, 5.99, 4.6], 2), "fine", "half of its bets");
  assert.equal(mark([0, 0.8, 0.2, 0], [4, 6, 5.99, 4.6], 2), "unsure", "a fifth of its bets");
  assert.equal(mark([0, 1, 0, 0], [4, 6, 5.9, 4.6], 1), "fine", "all of its bets");
  assert.equal(mark([0, 1, 0, 0], [4, 6, 5.6, 4.6], 3, { acts: [{ t: "c" }, { t: "r", to: 9 }, { t: "r", to: 14 }, { t: "r", to: 20 }], toCall: 3 }), "unsure", "a raise");
  assert.equal(sizeMark(spot([0, 1, 0, 0], [4, 6, 5.6, 4.6], { view: { exploit: 0.001, mix: [0.5, 0.5, 0, 0] } }), 3).never, true);
  const bare = sizeMark(spot([0, 1, 0, 0], [4, 6, 5.6, 4.6], { view: { exploit: 0.001 } }), 3);
  assert.deepEqual([bare.mark, bare.never], ["wrong", undefined], "a stored answer knows nothing of the range");
});
test("rivers: no size mark, and the answer is as good as the play", () => {
  const d = spot([0, 1, 0, 0], [4, 6, 5.6, 4.6], { street: 3, board: parse("Kd8c5h2s9c") });
  for (const i of [1, 2, 3]) assert.deepEqual([sizeMark(d, i).mark, sizeMark(d, i).best, gradeAnswer(d, i).score], ["unsure", null, 100]);
});
test("grade() itself: another size of a river bet is neither right nor wrong, betting or not is judged as before", () => {
  const river = { street: 3, board: parse("Kd8c5h2s7d") };
  const d = spot([0, 1, 0, 0], [4, 6, 5.6, 4.6], river);
  assert.equal(grade(d, 1).score, 100, "the usual size");
  for (const i of [2, 3]) assert.ok(grade(d, i).anySize && grade(d, i).loss === null);
  assert.ok(counts(grade(d, 0)) && grade(d, 0).score < 60, "a check that loses 20% of the pot");
  assert.ok(counts(grade(spot([1, 0, 0, 0], [6, 4, 3, 2], river), 2)), "a bet that should be a check");
  // The bet is right and this very size earns less than a check: nothing says "right".
  const low = spot([0, 1, 0, 0], [5, 6, 5.6, 2], river);
  const u = gradeAnswer(low, 3);
  assert.deepEqual([u.grade, u.loss, u.under, u.size, labelOf(u), counts(u)], ["unsure", null, "bet", undefined, "Not graded", false]);
  assert.match(unsureSay(u), /^A bet is right here, but this size earns less than a check/);
  assert.equal(flatten([{ start: 1, hands: [{ ...kept(low, 3), t: 1 }] }]).length, 0);
  assert.equal(flatten([{ start: 1, hands: [{ ...kept(low, 3), sz: "u", pg: "best", t: 1 }] }]).length, 0, "kept as right for a day");
  assert.equal(gradeAnswer(low, 2).score, 100, "above the check, the play is right and the size open");
  // Whether to bet is in doubt, 5% behind a check. A size far behind the check is wrong as a play, as before.
  const near = spot([1, 0, 0, 0], [6, 5.5, 4, 2], river);
  assert.ok(!counts(grade(near, 1)) && !grade(near, 1).anySize);
  assert.ok(counts(grade(near, 3)) && grade(near, 3).score < 60);
  const turn = { ...d, street: 2, board: parse("Kd8c5h2s"), view: { exploit: 0.001, mix: [0.4, 0.2, 0.2, 0.2] } };
  assert.ok(counts(grade(turn, 3)) && grade(turn, 3).score < 100, "a turn size 14% behind");
  // An answer from the bot table, stored with a grade for its size.
  const a = { ...attempt(d, 3), g: "blunder", l: 1.4, d: "play", k: "play|f", x: { rg: 1 } };
  assert.ok(sizeOpen(a) && noLonger(a));
  assert.ok(!sizeOpen({ ...a, a: 0 }));
});
