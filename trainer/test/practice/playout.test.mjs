// The hand before a decision, step by step: it must end where the decision begins and lose no chips on the way.
import test from "node:test";
import assert from "node:assert/strict";
import { pace, playout } from "../../web/js/playout.js";

const names = ["SB", "BB", "UTG", "HJ", "CO", "BTN"];
const seats = (o) => names.map((name, i) => ({ name, stack: 100, bet: 0, folded: true, button: i === 5, hero: false, ...o[name] }));
const river = {
  street: 3, board: [1, 2, 3, 4, 5], pot: 21.5, toCall: 4, hero: { seat: 1, cards: [10, 11] },
  seats: seats({ SB: { stack: 99.5 }, BB: { stack: 94.5, folded: false, hero: true }, BTN: { stack: 90.5, bet: 4, folded: false } }),
  history: ["UTG folds", "HJ folds", "CO folds", "BTN raises to 2.5", "SB folds", "BB calls", "Flop K♦ 8♣ 5♥", "BB checks", "BTN bets 3", "BB calls", "Turn 2♠", "BB checks", "BTN checks", "River 9♥", "BB checks", "BTN bets 4"],
};
river.pot = 5.5 + 6 + 4;

test("every step keeps the chips, and the last one is the decision", () => {
  const l = playout(river);
  const all = (s) => s.pot + s.seats.reduce((x, q) => x + q.stack, 0);
  for (const s of l) assert.ok(Math.abs(all(s) - all(river)) < 0.011, `${s.line}: ${all(s)}`);
  assert.deepEqual(l.at(-1).seats, river.seats);
  assert.equal(l.at(-1).pot, river.pot);
  assert.deepEqual(l.map((s) => s.board.length), [0, 0, 0, 0, 0, 3, 3, 3, 3, 4, 4, 4, 5, 5, 5]);
  assert.deepEqual(l.filter((s) => s.fresh).map((s) => s.fresh), [3, 1, 1]);
  assert.deepEqual(l[1].line, ["UTG folds", "HJ folds", "CO folds"]);
  assert.equal(l[2].seats[5].bet, 2.5);
  assert.equal(l[5].seats[5].bet, 0);
  const [t, quick] = [pace(l), pace(l, "fast")].map((x) => x.reduce((a, y) => a + y, 0));
  assert.ok(t <= 7010 && quick < t * 0.52 && Math.min(...pace(l)) > 150, `${t} and ${quick} ms`);
  assert.deepEqual(l.flatMap((s) => s.line), river.history);
});
test("a hand played on is told only from where it was left", () => {
  const l = playout(river, 10);
  assert.deepEqual(l.flatMap((s) => s.line), river.history.slice(10));
  assert.deepEqual(playout(river, river.history.length), []);
});
test("what cannot be followed is not shown wrongly", () => {
  assert.equal(playout({ ...river, street: 0 }), null);
  assert.equal(playout({ ...river, history: ["Somebody waits"] }), null);
  assert.equal(playout({ ...river, pot: 60 }), null);
  assert.equal(playout({ ...river, history: river.history.slice(0, 9) }), null);
});
