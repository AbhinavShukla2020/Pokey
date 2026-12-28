// Places of Study kept by an earlier version of the app: node --test trainer/test/study/saved.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { otherBets } from "../../web/js/menu.js";

test("a kept place whose bets have other sizes now is noticed, as version 7d1999f opened one from a661875", () => {
  assert.equal(otherBets("BB checks, BTN bets 11.1, BB raises to 78, all-in", "BB checks, BTN bets 14.7, BB raises to 78, all-in"), true);
  assert.equal(otherBets("BB bets 3", "BB bets 4"), true);
  assert.equal(otherBets("BB checks, BTN bets 1.8, BB calls, Turn 2\u2663, BB checks, BTN checks, River 3\u2666, BB bets 3", "BB checks, BTN bets 1.8, BB calls, Turn 2\u2663, BB checks, BTN checks, River 3\u2666, BB bets 3"), false);
  assert.equal(otherBets("First decision", ""), false, "nothing was bet");
  assert.equal(otherBets("BB checks, Turn 10\u2663", "BB checks, Turn T\u2663"), false, "cards are no bets");
});
