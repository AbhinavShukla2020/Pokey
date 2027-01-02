// What "Solve this flop properly" may be offered for, without solving anything.
import "../core/late-on.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { install, stopWorkers } from "../core/shim.mjs";
install({ library: "bare" });
const { libraryIndex } = await import("../../web/js/tree.js");
const { MORE, planOf, plainFlop, rangesOf, requestOf, ruled, takeMore } = await import("../../web/js/own-flop.js");
const { blank } = await import("../../web/js/hand.js");
const { parse } = await import("../../web/js/cards.js");
const index = await libraryIndex();
const hand = (acts, o = {}) => blank({ n: 6, hero: 1, cards: parse("Kc9c"), board: parse("Kh7s2d4c9h"), acts: acts.split(" "), ...o });
const BTN = "f f f r2.5 f c";
test("a covered hand: turn and river can be judged, the flop is not among them", () => {
  const p = planOf(hand(`${BTN} x b4.1 c x x b5 c`), index);
  assert.equal(p.ok, true, p.why);
  assert.deepEqual(p.can, [9, 11]);
  assert.equal(p.id.split("|")[0], "btn-bb");
});
test("the flop checked through, a half-pot bet on the turn", () => assert.equal(planOf(hand(`${BTN} x x x b2.75 c`), index).ok, true));
for (const [why, acts, o, says] of [
  ["a 3-bet pot", "f f f r2.5 f r11 c x x x x", {}, /raised again/],
  ["a limped pot", "f f f c f x x x x x", {}, /limped/],
  ["a caller in between", "f f r2.5 c f f x x x x", { hero: 5 }, /big blind/],
  ["an open to 5 bb", "f f f r5 f c x x x x", { cur: "" }, /5 bb/],
  ["short stacks", `${BTN} x x x x`, { cur: "", stacks: Array(6).fill(40) }, /40 bb/],
  ["a flop bet of half the pot", `${BTN} x b2.75 c x x`, {}, /50%/],
  ["a hand that ended on the flop", `${BTN} x b4.1 f`, {}, /ended on the flop/],
]) test(`not for ${why}`, () => { const p = planOf(hand(acts, o), index); assert.equal(p.ok, false); assert.match(p.why, says); });
test("the reason is told in the money of the hand: $15 at $2/$5", () => {
  const live = { cur: "$", live: true, sb: 2, bb: 5 };
  const why = planOf(hand("f f f r3 f c x x x x", live), index).why;
  assert.match(why, /\$12\.50\. Here it was \$15,/);
  assert.doesNotMatch(why + planOf(hand(`${BTN} x x x x`, { ...live, stacks: Array(6).fill(40) }), index).why, /\d bb/);
});
test("an odd bet ends it from there on, not before", () => {
  const p = planOf(hand(`${BTN} x x x b2.75 c x b20 c`), index);
  assert.deepEqual([p.can, p.not.map((x) => x.at)], [[8, 10, 11], [13]].map((x) => x), JSON.stringify(p));
});
test("a line that is rare only behind the shifted flop has no mark, and that is the reason told", () => {
  const d = (rare) => ({ kind: "postflop", key: "x|", street: 2, board: [], pot: 10, toCall: 0, history: [], hero: { seat: 0, cards: parse("KcQc") }, exploit: 0.001, seats: [0, 1].map(() => ({ stack: 90, bet: 0, folded: false })), acts: [{ t: "x" }, { t: "b", to: 5 }], freq: [1, 0], ev: [5, 2], view: { rare, stacks: [90, 90], bets: [0, 0], player: 0 } });
  assert.equal(ruled(d(0.06), 0, d(0.06), 0).score, 100);
  assert.equal(ruled(d(0.06), 0, d(0.06), 0).own, undefined);
  assert.match(ruled(d(0.06), 0, d(0.049), 0).own, /seldom takes the line/);
});
/* Raises to 3 bb: ranges of their own, behind a switch. */
const three = (passed) => ({ match: "btn-bb@3", to: 3, line: ["f", "f", "f", "r3", "f", "c"], seats: [1, 5], pot: 6.5, stack: 97, ranges: [Array.from({ length: 169 }, (_, k) => (k % 3 ? 0.5 : 0.01)), Array(169).fill(1)], passed });
const open3 = () => hand("f f f r3 f c x b4.9 c x x b5 c");
test("a raise to 3 bb has no verdict as shipped, whatever a file says", () => {
  assert.equal(MORE.on, false);
  takeMore([three({ ranges: true, rule: true })]);
  assert.equal(planOf(open3(), index).ok, false);
});
test("switched on it takes a pot only when its ranges and the rule have passed, and then its own ranges", async () => {
  MORE.on = true;
  try {
    for (const p of [undefined, {}, { ranges: true }, { rule: true, ranges: false }]) { takeMore([three(p)]); assert.equal(planOf(open3(), index).ok, false, JSON.stringify(p)); }
    takeMore([three({ ranges: true, rule: true })]);
    const p = planOf(open3(), index);
    assert.equal(p.ok, true, p.why);
    assert.equal(p.id.split("|")[0], "btn-bb@3");
    const never = () => assert.fail("the chart was asked");
    const [bb] = await rangesOf(p, open3().board, never);
    assert.deepEqual([...new Set(bb)].sort(), [0, 0.5]);
    const q = await requestOf(p, open3().board, never);
    assert.deepEqual([q.pot, q.stack], [6.5, [97, 97]]);
    assert.equal(planOf(hand(`${BTN} x b4.1 c x x b5 c`), index).id.split("|")[0], "btn-bb"); // the usual size stays what it was
    assert.match(planOf(hand("f f f r5 f c x x x x", { cur: "" }), index).why, /2\.5 bb or 3 bb/);
    assert.match(planOf(hand("f f r3 f f c x x x x", { cur: "" }), index).why, /about 2\.5 bb\. Here it was 3 bb/); // no ranges for that seat
  } finally { MORE.on = false; takeMore([]); }
});
test("the same flop in other suits has one name", () => assert.equal(plainFlop(parse("AhKh2s")).cards.join(), plainFlop(parse("2dKcAc")).cards.join()));
test("how exact it is has no figure behind a flop that this device solved", async () => {
  const [{ exactness }, { exactWords, pack, unpack }] = await Promise.all(["tutor-facts.js", "tutor-spotcard.js"].map((f) => import("../../web/js/" + f)));
  const { NodeView } = await import("../../web/js/tree.js");
  const cards = parse("KcQc");
  const view = new NodeView({ player: 0, street: 2, board: parse("Kh7s2d4c"), pot: 10, bets: [0, 0], stacks: [90, 90], reach: [new Float32Array(1326).fill(1), new Float32Array(1326).fill(1)], acts: [{ t: "x" }, { t: "b", to: 5 }], hands: new Map(), source: "live", exploit: 0.0019 });
  const d = { kind: "postflop", key: "hand|9", street: 2, board: view.board, pot: 10, toCall: 0, history: [], hero: { seat: 0, cards }, exploit: 0.0019, seats: [0, 1].map((i) => ({ name: ["BB", "BTN"][i], stack: 90, bet: 0, folded: false })), acts: view.acts, freq: [1, 0], ev: [5, 2], view };
  assert.match(exactness(d), /within 0\.2% of the pot/);
  assert.match(exactWords(pack(d)), /within 0\.2%/);
  const own = { ...d, behind: true };
  assert.doesNotMatch(exactness(own), /\d%|perfect play/);
  assert.doesNotMatch(exactWords(pack(own)), /\d%|perfect play/);
  assert.doesNotMatch(exactWords(unpack({ t: 1, k: "hand|9", s: 2, c: cards, b: view.board, p: "BB", acts: ["x", "b5"], f: [100, 0], e: [5, 2], pot: 10, a: 0, src: "live", x: 0.0019, bh: 1 })), /\d%|perfect play/);
});
test.after(() => stopWorkers());
