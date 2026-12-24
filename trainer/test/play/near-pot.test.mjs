// A stored flop serves pots that are nearly the same: any lone limper, any big open, and deeper stacks. It says so, and the
// very pot goes first.
import test from "node:test";
import assert from "node:assert/strict";
import { install } from "../core/shim.mjs";

install();
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
const bot = await import("../../web/js/playbot.js");
const { act, deal, fromToken } = await import("../../web/js/dealer.js");
const { parse } = await import("../../web/js/cards.js");

const entry = (line, seats, pot, stack) => ({ id: line, line: line.split(" "), seats, board: "Kd8c5h", pot, stack });
const LIMP = entry("f f f c f x", [1, 5], 2.5, 99);
const FIVE = entry("f f f r5 f c", [1, 5], 10.5, 95);
const SMALL = entry("f f f r2.5 f c", [1, 5], 5.5, 97.5);
/** The hand after a line, everybody with `bb` big blinds. */
const at = (line, n = 6, bb = 100) => {
  const h = deal(Array(n).fill(bb * 100));
  line.split(" ").forEach((t) => act(h, fromToken(h, t)));
  h.board = parse("Kh8s5d");
  return h;
};
const id = (h, index) => bot.matchFlop(h, index)?.entry.id;

test("one limper against the big blind is one pot, whoever limped", () => {
  for (const [l, n] of [["f f f c f x", 6], ["c f f f f x", 6], ["f c f f f f f x", 8], ["f f f f f c f x", 8]]) {
    const m = bot.matchFlop(at(l, n), [LIMP]);
    assert.equal(m?.entry, LIMP, l);
    assert.equal(m.near, undefined, l);
    assert.equal(m.seats[0], 1);
  }
  assert.equal(id(at("f f f f c x"), [LIMP]), undefined, "the small blind limps with other hands");
  assert.equal(id(at("f f f c f r6 c"), [LIMP]), undefined);
  assert.equal(id(at("f c c f f x"), [LIMP]), undefined, "three players");
});

test("opens to 4 to 7 bb share a flop, with a note; small ones do not", () => {
  assert.equal(bot.matchFlop(at("f f f r5 f c"), [FIVE]).near, undefined);
  for (const to of [4, 6, 7]) assert.match(bot.matchFlop(at(`f f f r${to} f c`), [FIVE]).near, /^a raise to 5 bb$/, String(to));
  for (const l of ["f f f r2.5 f c", "f f f r3 f c", "f f f r8 f c", "f f r5 f f c", "f f f r5 c f"]) assert.equal(id(at(l), [FIVE]), undefined, l);
  assert.equal(id(at("f f f r5 f c"), [SMALL]), undefined);
  assert.equal(id(at("f f f r3.5 f c"), [FIVE]), undefined, "read by the chart for small opens or on the border");
  assert.equal(id(at("f f f f f r6 f c", 8), [FIVE]), FIVE.id, "a bigger table after two folds");
});

test("deeper stacks up to twice as deep fit after a big open, shorter ones do not", () => {
  assert.match(bot.matchFlop(at("f f f r5 f c", 6, 200), [FIVE]).near, /^95 bb behind$/);
  assert.match(bot.matchFlop(at("f f f r7 f c", 6, 150), [FIVE]).near, /^a raise to 5 bb and 95 bb behind$/);
  assert.match(bot.matchFlop(at("c f f f f x", 6, 200), [LIMP]).near, /^99 bb behind$/);
  assert.equal(id(at("f f f r5 f c", 6, 60), [FIVE]), undefined);
  assert.equal(id(at("f f f r5 f c", 6, 300), [FIVE]), undefined);
  assert.equal(id(at("f f f r2.5 f c", 6, 200), [SMALL]), undefined, "not measured");
});

test("the very pot goes before one like it", () => {
  const six = entry("f f f r6 f c", [1, 5], 12.5, 94);
  assert.equal(id(at("f f f r6 f c"), [FIVE, six]), six.id);
  assert.equal(id(at("f f f r5 f c"), [six, FIVE]), FIVE.id);
});

const EIGHT = { ...entry("f r5 f f f c f f", [3, 7], 11.5, 95), players: 8 }; // UTG1 opens, the button calls
test("the seat before the lojack has flops of its own, for tables of eight and of seven", () => {
  for (const [l, n, seats] of [["f r5 f f f c f f", 8, [3, 7]], ["r5 f f f c f f", 7, [2, 6]]]) {
    const m = bot.matchFlop(at(l, n), [FIVE, EIGHT]);
    assert.equal(m?.entry, EIGHT, l);
    assert.deepEqual(m.seats, seats, l);
    assert.equal(m.near, undefined, l);
  }
  assert.match(bot.matchFlop(at("r6 f f f c f f", 7), [EIGHT]).near, /^a raise to 5 bb$/);
  // Other seats, or somebody before them who did not fold.
  for (const [l, n] of [["r5 f f c f f", 6], ["f f r5 f f c f f", 8], ["r5 f f f f c f f", 8], ["f r5 f f c f f", 7], ["f r5 f f c f f f", 8]]) assert.equal(id(at(l, n), [EIGHT]), undefined, `${l} with ${n}`);
});

test("a pot of six matches as before when flops of eight seats are stored too", () => {
  for (const [l, n] of [["f f f r5 f c", 6], ["f f f f r5 f c", 7], ["f f f f f r5 f c", 8]]) {
    assert.equal(bot.matchFlop(at(l, n), [EIGHT, FIVE])?.entry, FIVE, l);
    assert.deepEqual(bot.matchFlop(at(l, n), [EIGHT, FIVE]), bot.matchFlop(at(l, n), [FIVE]), l);
  }
});

test("a raise over a limper fits others that the same chart answers", () => {
  const over = entry("f f c r5.4 f f c", [4, 5], 12.3, 94.6);
  assert.equal(bot.matchFlop(at("f f c r5.5 f f c"), [over]).near, undefined);
  for (const to of [5, 5.4, 6]) assert.equal(bot.matchFlop(at(`f f c r${to} f f c`), [over])?.near, undefined, String(to));
  assert.match(bot.matchFlop(at("f f c r7 f f c"), [over]).near, /^a raise to 5.4 bb$/);
  assert.equal(id(at("f f c r4 f f c"), [over]), undefined, "the chart for small raises answers it");
  assert.equal(id(at("f c f r5.4 f f c"), [over]), undefined, "another limper");
});
