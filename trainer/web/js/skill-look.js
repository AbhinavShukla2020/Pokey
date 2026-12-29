// What a hand looks like at first sight, for the skill test (skill-test.js): what a few simple players would do who go by their own cards and a rule of
// thumb, never by the board, the bet or the other player's range. A hand is plain when their rules find the right play, and it deceives when they do not. No page, no solver.
import { rank, read, suit } from "./cards.js";

const has = (r, ...k) => r.draws.some((x) => k.includes(x.k));
/** After the flop. s: {pair, top, two, draw, thin, ace} at first sight; `bet`: somebody has bet. */
const AFTER = [
  (s, bet) => (bet ? (s.pair || s.draw ? "call" : "fold") : s.top ? "raise" : "check"), // bets top pair, calls with a pair or a draw
  (s, bet) => (bet ? (s.two ? "raise" : s.pair || s.draw || s.thin || s.ace ? "call" : "fold") : s.pair ? "raise" : "check"), // never folds a pair
  (s, bet) => (bet ? (s.two ? "raise" : s.top || s.draw ? "call" : "fold") : s.top || s.draw ? "raise" : "check"), // folds without a good pair
  (s, bet, raiser, street) => (bet ? (s.pair || s.draw ? "call" : "fold") : s.two || (raiser && street === 1) ? "raise" : "check"), // bets every flop, then gives up
];
/** Before the flop, the same from every seat: what looks good, only strong hands, anything suited or high. */
const BEFORE = [
  (h) => h.pair || (h.x === 12 && (h.suited || h.y >= 7)) || (h.suited ? h.y >= 8 || (h.x - h.y === 1 && h.y >= 3) : h.y >= 8 && h.x >= 10),
  (h) => (h.pair ? h.x >= 5 : h.x === 12 ? h.y >= (h.suited ? 8 : 9) : h.x === 11 && h.y === 10),
  (h) => h.pair || h.x === 12 || h.y >= 7 || (h.suited ? h.x >= 9 || (h.x - h.y <= 3 && h.y >= 2) : h.x - h.y === 1 && h.y >= 3),
];
/** The kinds of play these players choose. x: {cards, board, bet: is there a bet or raise to answer, raiser: raised last before the flop} */
export function firstSight({ cards, board = [], bet, raiser }) {
  if (!board.length) {
    const [x, y] = cards.map(rank).sort((a, b) => b - a);
    const h = { x, y, pair: x === y, suited: suit(cards[0]) === suit(cards[1]) };
    const big = h.pair ? x >= 10 : x === 12 && y === 11;
    return BEFORE.map((f) => (!f(h) ? "fold" : bet && !big ? "call" : "raise"));
  }
  const r = read(cards, board);
  const s = { two: r.group >= 5, top: r.group >= 4 || r.cat === "top pair", pair: r.group >= 2, draw: has(r, "flush draw", "straight draw"), thin: has(r, "gutshot"), ace: r.group === 1 && r.cat === "ace high" };
  return AFTER.map((f) => f(s, bet, raiser, board.length - 2));
}
