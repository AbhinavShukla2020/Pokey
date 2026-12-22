// The hand a player brings to the tutor: rules, words, what-ifs. node --test trainer/test/tutor/hand.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { parse, prettyAll } from "../../web/js/cards.js";
import { actions, assemble, blank, fit, follow, fromHistory, money, moveSeat, problem, readCards, says, seatOf, stakesOf, vary } from "../../web/js/hand.js";
import { readHands } from "../../web/js/hhparse.js";

const base = (o = {}) => blank({ n: 6, hero: 5, cards: parse("AhKd"), sb: 1, bb: 2, board: parse("Kd8c5h".replace("Kd", "Ks") + "2s"), acts: ["f", "f", "f", "r2.5", "f", "c", "x", "b2", "c", "x", "b6", "f"], ...o });

test("a hand is followed street by street", () => {
  const h = base();
  assert.equal(problem(h), "");
  const f = follow(h);
  assert.equal(f.steps.length, 13);
  assert.equal(f.steps[6].street, 1);
  assert.equal(f.steps[6].board.length, 3);
  assert.equal(f.steps[6].pot, 5.5);
  assert.equal(f.steps[9].board.length, 4);
  assert.ok(f.over);
  assert.deepEqual(actions(h).filter((a) => a.mine).map((a) => says(h, a.act)), ["raises to $5", "bets $4", "bets $12"]);
});
test("missing cards and illegal actions are said in words", () => {
  assert.equal(follow(base({ board: [], acts: ["f", "f", "f", "r2.5", "f", "c"] })).need, 1);
  assert.match(problem(base({ acts: ["x"] })), /UTG, preflop: There was a bet/);
  assert.match(problem(base({ acts: ["r1.2"] })), /size is not allowed/);
  assert.match(problem(base({ cards: parse("KsKd") })), /twice/);
  assert.match(problem(base({ cards: null })), /two cards/);
  assert.match(problem({ n: 9, stacks: [] }), /2 to 8/);
});
test("only legal options are offered", () => {
  const l = follow(base({ acts: ["f", "f", "f"], board: [] })).legal;
  assert.deepEqual([l.seat, l.canFold, l.toCall, l.minTo, l.maxTo], [5, true, 1, 2, 100]);
  assert.equal(follow(base({ acts: ["f", "f", "f", "r2.5", "f", "c"] })).legal.canFold, false);
});
test("money survives rounding at $1/$3 and small stakes", () => {
  const h = blank({ sb: 1, bb: 3 });
  assert.equal(money(h, 7 / 3), "$7");
  assert.equal(money(h, Math.round((7 / 3) * 100) / 100), "$7");
  assert.equal(money({ ...h, sb: 0.05, bb: 0.1 }, 2.5), "$0.25");
  assert.equal(stakesOf(h), "$1/$3 live");
  assert.equal(problem({ ...h, cards: parse("AhKh"), acts: ["r2", "f", "f", "f", "f", "f"] }), "");
});
test("Claude's description becomes a hand; people left out fold or check", () => {
  const h = assemble({ players: 8, stakes: { sb: 1, bb: 2, currency: "$", live: true }, unit: "$", hero: "BTN", cards: "AKs", stacks: { all: 300 }, board: "Kd8c5h2s",
    actions: [{ street: "preflop", seat: "UTG+1", action: "raise", to: 10 }, { street: "preflop", seat: "BTN", action: "call" }, { street: "preflop", seat: "BB", action: "call" },
      { street: "flop", seat: "UTG1", action: "bet", to: 15 }, { street: "flop", seat: "BTN", action: "call" }, { street: "turn", seat: "UTG1", action: "check" }] }, parse);
  assert.equal(problem(h), "");
  assert.deepEqual(h.acts, ["f", "r5", "f", "f", "f", "c", "f", "c", "x", "b7.5", "c", "f", "x"]);
  assert.ok(h.notes.includes("Suits of your cards"));
  assert.ok(h.notes.some((x) => /BB checks on the flop/.test(x)) && h.notes.some((x) => /BB folds on the flop/.test(x)), h.notes.join());
  assert.equal(follow(h).legal.seat, 7);
});
test("bad descriptions come back as words", () => {
  const go = (x) => assemble({ players: 6, hero: "BTN", cards: "AhKd", ...x }, parse);
  assert.throws(() => go({ hero: "MOON" }), /no seat "MOON"/);
  assert.throws(() => go({ cards: "ZZ" }), /two cards/);
  assert.throws(() => go({ board: "Ah2c3d" }), /twice/);
  assert.throws(() => go({ actions: [{ seat: "CO", action: "raise" }] }), /no size/);
  assert.throws(() => go({ actions: [{ seat: "SB", action: "raise", to: 3 }] }), /player's turn/);
  assert.throws(() => go({ actions: [{ seat: "BTN", action: "raise", to: 3 }, { seat: "BB", action: "call" }, { street: "flop", seat: "BB", action: "bet", to: 3 }] }), /flop cards are missing/);
  assert.throws(() => go({ players: 10 }), /2 to 8/);
});
test("seat names as people say them", () => {
  assert.equal(seatOf(6, "button"), 5);
  assert.equal(seatOf(6, "LJ"), 2);
  assert.equal(seatOf(8, "UTG+1"), 3);
  assert.equal(seatOf(2, "SB"), 1);
  assert.equal(seatOf(6, "x"), -1);
  assert.equal(readCards("A5s", parse, parse("Ac5c")).cards.length, 2);
  assert.ok(!readCards("A5s", parse, parse("Ac5c")).cards.some((c) => parse("Ac5c").includes(c)));
});
test("what if: card, size, stack, seat", () => {
  const h = base();
  const t = vary(h, { turn: parse("5s")[0] });
  assert.equal(prettyAll([t.hand.board[3]]), "5\u2660");
  assert.equal(t.hand.acts.length, 12);
  const s = vary(h, { act: { at: 7, word: "b5" } });
  assert.match(s.label, /BTN bets \$10/);
  assert.ok(s.hand.acts.length >= 9);
  const folded = vary(h, { act: { at: 8, word: "f" } });
  assert.equal(folded.hand.board.length, 3);
  assert.equal(folded.dropped, 3);
  assert.throws(() => vary(h, { turn: h.cards[0] }), /already in the hand/);
  assert.throws(() => vary(h, { act: { at: 7, word: "b0.2" } }), /size/);
  assert.throws(() => vary(h, {}), /Nothing/);
  const m = moveSeat(h, 0);
  assert.equal(problem(m), "");
  assert.equal(m.hero, 0);
  assert.equal(actions(m).filter((a) => a.mine)[0].act.t, "r");
  assert.equal(fit(m).dropped, 0);
});
test("a pasted hand, also with eight players", () => {
  const seat = (i, n) => `Seat ${i}: ${n} ($200 in chips)`;
  const text = ["PokerStars Hand #1: Hold'em No Limit ($1/$2 USD) - 2026/01/02 10:00:00 ET", "Table 'X' 9-max Seat #1 is the button", ...["a", "b", "c", "d", "e", "g", "i", "me"].map((n, i) => seat(i + 1, n)),
    "b: posts small blind $1", "c: posts big blind $2", "*** HOLE CARDS ***", "Dealt to me [Ah Kd]", "d: folds", "e: folds", "g: folds", "i: folds", "me: raises $4 to $6", "a: folds", "b: folds", "c: calls $4",
    "*** FLOP *** [Ks 8c 5h]", "c: checks", "me: bets $5", "c: folds", "Uncalled bet ($5) returned to me", "me collected $13 from pot", "*** SUMMARY ***"].join("\n");
  assert.equal(readHands(text).hands.length, 0);
  const r = readHands(text, 8);
  assert.equal(r.hands.length, 1, JSON.stringify(r.skipped));
  const { hand } = fromHistory(r.hands[0]);
  assert.equal(problem(hand), "");
  assert.equal(stakesOf(hand), "$1/$2 online");
  assert.match(fromHistory({ ...r.hands[0], notes: ["ante"] }).error, /ante/);
});
test("answers from guessed starting ranges say so", async () => {
  const { howSure } = await import("../../web/js/hand-solve.js");
  const x = { state: "done", from: "solver", exploit: 0.01 };
  assert.doesNotMatch(howSure(x), /rougher/);
  assert.match(howSure({ ...x, rough: true }), /charts do not cover how this hand began/);
});
