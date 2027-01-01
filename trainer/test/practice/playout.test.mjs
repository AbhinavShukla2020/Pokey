// The hand before a decision, step by step: it must end where the decision begins and lose no chips on the way.
import "../core/late-on.mjs";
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
  assert.ok(t <= 8010 && quick < t * 0.52 && Math.min(...pace(l)) > 150, `${t} and ${quick} ms`);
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
test("what is told rounded does not change when the question comes, and the pot only when somebody pays", () => {
  // Bets are 3.37 and 7.87 in the solution and told as 3.4 and 7.9; the pot before the flop is 5.47 there and 5.5 by the lines.
  const d = { ...river, street: 1, board: [1, 2, 3], history: [...river.history.slice(0, 7), "BB bets 3.4", "BTN raises to 7.9", "BB calls"].slice(0, 9), pot: 5.47 + 3.37 + 7.87,
    seats: seats({ SB: { stack: 99.5 }, BB: { stack: 94.13, bet: 3.37, folded: false, hero: true }, BTN: { stack: 89.63, bet: 7.87, folded: false } }) };
  const l = playout(d);
  assert.deepEqual(l.at(-1).seats.map((s) => [s.bet, s.stack]), d.seats.map((s) => [s.bet, s.stack]));
  assert.equal(l.at(-2).seats[1].bet, 3.37);
  l.slice(1).forEach((s, k) => s.fresh && assert.equal(s.pot, l[k].pot, `${s.line}: the cards change no pot`));
  assert.equal(l.find((s) => s.fresh).pot, 5.47);
});
test("more time for more players, and an action can always be read", () => {
  const three = { ...river, seats: seats({ SB: { stack: 90.5, folded: false }, BB: { stack: 90.5, folded: false, hero: true }, BTN: { stack: 90.5, bet: 4, folded: false } }), pot: 24.5, // 2.5, 3 and nothing on the turn from each, and the bet
    history: ["UTG folds", "HJ folds", "CO folds", "BTN raises to 2.5", "SB calls", "BB calls", "Flop K♦ 8♣ 5♥", "SB checks", "BB checks", "BTN bets 3", "SB calls", "BB calls", "Turn 2♠", "SB checks", "BB checks", "BTN checks", "River 9♥", "SB checks", "BB checks", "BTN bets 4"] };
  three.pot = 7.5 + 9 + 4;
  three.seats[0].stack = three.seats[1].stack = 94.5;
  const l = playout(three);
  const [t, two] = [pace(l), pace(playout(river))].map((x) => x.reduce((a, y) => a + y, 0));
  assert.ok(t > two && t <= 12010, `${t} and ${two} ms`);
  assert.ok(Math.min(...pace(l).filter((_, k) => l[k].line.length)) >= 300);
  l.forEach((s, k) => s.line.length && !/folds/.test(s.line[0]) && assert.ok(pace(l)[k] >= 600, `${s.line}: ${pace(l)[k]} ms`));
});
