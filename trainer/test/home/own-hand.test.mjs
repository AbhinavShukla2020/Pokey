// Run: node --test trainer/test/home/own-hand.test.mjs   A hand the player entered, kept and shown like an imported one; names in plain words.
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { load, stop } from "../tutor/app.mjs";
after(stop);

const H = await load("hand.js");
const P = await load("hhparse.js");
const T = await load("tutor-topics.js");
const S = await load("setup.js");
const { parse } = await load("cards.js");
const base = (o) => H.blank({ n: 8, hero: 7, sb: 1, bb: 2, cards: parse("AhKd"), stacks: Array(8).fill(100), ...o });
const pre = "f f f f f r5 f c".split(" ");

test("to the river without the other cards: every decision is there, the result is not known", () => {
  const hand = base({ board: parse("Ks8c5h2s7d"), acts: [...pre, "x", "b5.5", "c", "x", "x", "x", "b15", "c"] });
  assert.equal(H.problem(hand), "");
  const x = H.toHistory(hand, { id: "one", when: 1 });
  assert.equal(x.net, null);
  assert.deepEqual(x.posts, [{ p: 0, x: 0.5 }, { p: 1, x: 1 }]);
  const back = H.fromHistory(x).hand;
  assert.deepEqual([back.acts, back.board, back.cards, back.live], [hand.acts, hand.board, hand.cards, true]);
  const st = P.states(x);
  assert.equal(st.at(-1).pot, 51.5);
  assert.equal(P.headsUp(x).start(2).pot, 21.5);
});
test("with the other cards, or a fold, the result is known", () => {
  const shown = base({ board: parse("Ks8c5h2s7d"), acts: [...pre, "x", "b5.5", "c", "x", "x", "x", "x"], shown: { 1: parse("QsQd") } });
  assert.ok(H.toHistory(shown, { id: "a" }).net > 8);
  const fold = base({ board: parse("Ks8c5h"), acts: [...pre, "x", "b5.5", "f"] });
  assert.ok(H.toHistory(fold, { id: "b" }).net > 4 && H.toHistory(fold, { id: "b" }).net <= 5.5);
  const lost = base({ board: parse("Ks8c5h"), acts: [...pre, "b5", "f"] });
  assert.equal(H.toHistory(lost, { id: "c" }).net, -5);
});
test("a hand told only halfway is kept, and all-ins stay all-ins", () => {
  const half = base({ board: parse("Ks8c5h"), acts: [...pre, "x"] });
  const x = H.toHistory(half, { id: "d" });
  assert.equal(x.net, null);
  assert.deepEqual(H.fromHistory(x).hand.acts, half.acts);
  const jam = base({ acts: ["f", "f", "f", "f", "f", "a", "f", "c"], board: parse("Ks8c5h2s7d") });
  assert.deepEqual(H.fromHistory(H.toHistory(jam, { id: "e" })).hand.acts, jam.acts);
});
test("a size that was not remembered is named in dollars", () => {
  const hand = base({ board: parse("Ks8c5h"), acts: [...pre, "x", "b5", "c"], unsure: [9, 5] });
  assert.deepEqual(H.unsureWords(hand), ["Your raise before the flop, taken as $10", "Your bet on the flop, taken as $10"]);
  assert.deepEqual(H.fromHistory(H.toHistory({ ...hand, notes: H.unsureWords(hand) }, { id: "f" })).hand.notes.length, 2);
});
test("every idea is found again under its plain name and under the players' word for it", () => {
  for (const t of T.TOPICS) assert.equal(T.topicOf(t.name)?.id, t.id, t.name);
  for (const [term, id] of [["second barrel", "turn-barrel"], ["bluff-catching", "river-call"], ["thin value", "thin-river"], ["range advantage", "advantage"], ["4-bet pots", "four-bet"]]) assert.equal(T.topicOf(term)?.id, id, term);
  for (const t of T.TOPICS) assert.doesNotMatch(t.name, /barrel|c-bet|bluff-catch|3-bet|4-bet|multiway/, t.id);
});
test("the tutor is not told of stakes nobody chose", () => {
  assert.doesNotMatch(S.plays({ stakes: "NL10", seats: 6 }), /NL10/);
  assert.match(S.plays({ game: "online", stakes: "NL10", seats: 6 }), /NL10/);
});
