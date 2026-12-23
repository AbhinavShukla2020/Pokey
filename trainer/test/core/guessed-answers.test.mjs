// Past answers from the bot table that were graded by an even split nobody trained count for nothing, with the turns and rivers of
// the same hand. They stay stored. A real coin toss and everything else counts as before.
import test from "node:test";
import assert from "node:assert/strict";
import { activity, analyse, flatten } from "../../web/js/leaks.js";
import { preKey } from "../../web/js/model.js";
import { day } from "../../web/js/util.js";

let t = Date.now() - 1e6;
const at = (hand, line, f, more = {}) => ({ t: (t += 1000), d: "play", k: preKey(line.split(" ").filter(Boolean)), s: 0, c: [51, 46], b: [], p: "UTG", a: 0, acts: ["f", "c", "r12", "r100!"].slice(0, f.length), f, g: "best", l: null, pot: 6, n: "UTG vs BB, raised pot", x: { hand, line: line.split(" "), did: "f" }, ...more });
const later = (hand, s, n = "UTG vs BB, raised pot", more = {}) => ({ t: (t += 1000), d: "play", k: "play|Kd8c5h2s", s, c: [51, 46], b: [45, 24, 13, 0], p: "UTG", a: 0, acts: ["x", "b4"], f: [20, 80], e: [1, 2], g: "blunder", l: 1, pot: 9, n, x: { hand }, ...more });
const kept = (hands, o) => flatten([{ start: 1, mode: "play", hands }], o);

test("the even split after a limp and a raise is out, with that hand's turn and river; nothing is deleted", () => {
  const hands = [at("h1", "c f f f r4 f", [33, 33, 33]), later("h1", 1), later("h1", 2), later("h1", 3), later("h2", 2)];
  const was = JSON.stringify(hands);
  assert.deepEqual(kept(hands).map((a) => [a.x && a.k, a.s, a.t]), [hands[1], hands[4]].map((a) => [a.k, a.s, a.t]), "a stored flop was solved from trained ranges and stays");
  assert.equal(JSON.stringify(hands), was);
  assert.deepEqual(kept(hands, { all: true }).map((a) => !!a.guess), [true, false, true, true, false]);
  assert.equal(Object.values(activity([{ hands }], day).days)[0], 5, "a day played stays a day played");
  assert.equal(analyse([{ start: 1, hands: hands.slice(0, 1) }]).hands, 0);
});
test("the hand's answers may lie in two sessions", () => {
  const l = flatten([{ start: 1, hands: [at("h3", "f f c r4 f f", [25, 25, 25, 25])] }, { start: 2, hands: [later("h3", 2)] }]);
  assert.equal(l.length, 0);
});
test("two even shares count unless somebody limped before the raise", () => {
  for (const [line, f, n] of [["f f f", [50, 50], 1], ["", [50, 50], 1], ["f f f f c", [50, 50], 1], ["f f f f c r4 r14", [50, 50], 1], ["c f f f r40 f", [50, 50], 0], ["c f f f r4 f", [33, 34, 33], 1], ["f f f r2.5 f", [33, 33, 33], 0]])
    assert.equal(kept([at("h4", line, f)]).length, n, `${line} ${f}`);
});
test("a limper who called the player's raise: their range was a guess as well", () => {
  const raise = at("h5", "c f f f", [0, 0, 100], { p: "SB" });
  assert.deepEqual(kept([raise, later("h5", 2, "SB vs UTG, raised pot")]).map((a) => a.s), [0]);
  assert.equal(kept([raise, later("h5", 2, "SB vs BB, raised pot")]).length, 2);
  assert.equal(kept([at("h6", "c f f f c", [0, 100]), later("h6", 2, "BB vs UTG, limped pot")]).length, 2, "a limped pot was trained");
});
test("only the bot table is meant", () => {
  assert.equal(kept([at("h7", "c f f f r4 f", [33, 33, 33], { d: "limpers" })]).length, 1);
});
