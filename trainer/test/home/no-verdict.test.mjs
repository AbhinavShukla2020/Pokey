// Run: node --test trainer/test/home/no-verdict.test.mjs   What is said about a decision without a verdict, and the list of spots for Study.
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { load, stop } from "../tutor/app.mjs";
after(stop);
const V = await load("no-verdict.js");
const H = await load("hand.js");
const { parse } = await load("cards.js");
const chips = (x) => `$${Math.round(x * 2)}`;
const hand = (o) => H.blank({ n: 8, stacks: Array(8).fill(100), live: true, sb: 1, bb: 2, ...o });

test("the price is exact, and who can still raise is counted", () => {
  // UTG1 opens to 4, cutoff calls, both blinds: four see the flop for 16. The small blind bets 8, the big blind is to act.
  const x = hand({ hero: 1, cards: parse("Kh9c"), board: parse("Kd8c5h"), acts: ["f", "r4", "f", "f", "c", "f", "c", "c", "b8", "c"] });
  const step = H.follow(x).steps[9];
  const f = V.knownOf(step, x.cards);
  assert.deepEqual([f.many, f.facing, f.behind, f.call, f.win], [4, true, 2, 8, 24]);
  assert.equal(f.need, 0.25);
  assert.equal(f.size, 0.5);
  const l = V.factLines(f, chips).join(" ");
  assert.match(l, /You had top pair/);
  assert.match(l, /\$16 to win \$48\. A call has to win 25% of the time if nobody bets again, and two players behind you could still raise/);
  assert.match(l, /With three opponents still in/);
});
test("what beats a hand is counted, not guessed", () => {
  const nuts = V.ahead(parse("AhKh"), parse("QhJhTh"));
  assert.equal(nuts.share, 0);
  // Aces on a dry flop: three sets of three, and three two pairs of nine. Of 1,081 hands.
  const aces = V.ahead(parse("AhAd"), parse("Kd8c3h"));
  assert.equal(Math.round(aces.share * 1081), 9 + 27);
  assert.deepEqual(aces.kinds, ["two pair", "set"]);
});
test("cards that complete a draw", () => {
  assert.deepEqual(V.outsOf(parse("AhTh"), parse("Kh8h3c")), { n: 9, of: 47 });
  assert.deepEqual(V.outsOf(parse("9s8d"), parse("7h6c2sKd")), { n: 8, of: 46 });
  assert.equal(V.outsOf(parse("AhKd"), parse("Qs8c3h")), null);
  assert.equal(V.outsOf(parse("AhTh"), parse("Kh8h3c2d5s")), null, "no card comes after the river");
});
test("rules only where several players or limpers are in, and none of them judges the play", () => {
  const f = (cards, board, o) => ({ street: board.length / 2 - 2, many: 3, facing: false, size: 0, limped: false, read: null, ...o, ...((r) => ({ read: r }))(V.knownOf({ street: 1, seats: [], board: parse(board), actor: 0, toCall: 0, pot: 5 }, parse(cards)).read) });
  assert.equal(V.thumb(f("AhKd", "Kc8s3h", { many: 2 })), "");
  assert.match(V.thumb(f("AhKd", "Kc8s3h", { many: 2, limped: true })), /Nobody showed strength/);
  assert.match(V.thumb(f("7h6d", "KcQs3h", {})), /all fold only 25% of the time/);
  assert.match(V.thumb(f("AhKd", "Kc8s3h", { facing: true, size: 0.9 })), /often a fold/);
  assert.doesNotMatch(V.thumb(f("Kh9c", "Kd8c5h", { facing: true, size: 0.5, many: 4 })), /Middle and small/);
  for (const [c, b] of [["AhKd", "Kc8s3h"], ["8h8d", "Kc8s3h"], ["AhTh", "Kh8h3c"], ["9h7h", "Kh8h3c"], ["6s6d", "Kc8s3h"], ["Jd9c", "Kh8h3c"]])
    for (const facing of [true, false]) for (const size of [0.3, 0.9]) {
      const t = V.thumb(f(c, b, { facing, size }));
      assert.ok(t.length > 20 && !/mistake|correct|wrong|solver/i.test(t), t);
    }
});
test("the list for Study: dearest first, one a hand, three at most, and nothing without a verdict", async () => {
  const L = await load("study-list.js");
  const kept = (id, o) => ({ ...H.toHistory(hand(o), { id, when: 1 }) });
  const list = await L.worthStudy([
    kept("a", { hero: 2, cards: parse("7h2c"), acts: ["r2.5", "f", "f", "f", "f", "f", "f", "f"].slice(0, 8) }), // opens rags under the gun
    kept("b", { hero: 7, cards: parse("AhAd"), acts: ["f", "f", "f", "f", "f", "f"] }), // folds aces on the button
    kept("c", { hero: 7, cards: parse("7h2c"), acts: ["f", "f", "f", "f", "f", "f"] }), // right, and teaches nothing
  ]);
  assert.ok(list.length >= 1 && list.length <= L.MOST);
  assert.ok(list.every((x) => x.wrong && !/c$/.test(x.key)), JSON.stringify(list.map((x) => [x.key, x.text])));
  assert.match(list.find((x) => /b$/.test(x.key)).text, /You folded, the solver mostly raises/);
  let to = null;
  assert.equal(await L.openSpot(list.find((x) => /b$/.test(x.key)), (o) => (to = o)), true);
  assert.equal(to.mode, "preflop");
});
