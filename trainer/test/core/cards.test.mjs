// Cards, indexing, the hand reader and board words, against an evaluator of the tests' own.
import test from "node:test";
import assert from "node:assert/strict";
import * as C from "../../web/js/cards.js";
import { best, compare, rawEngine, rng } from "./shim.mjs";

const R = "23456789TJQKA";
const cs = (s) => C.parse(s);
const cell = (row, col) => (12 - row) * 13 + (12 - col); // as in grid.js, which needs a page to load
const say = (h, b) => C.read(cs(h), cs(b));

test("cards: names and parsing", () => {
  for (let c = 0; c < 52; c++) {
    assert.deepEqual(C.parse(C.name(c)), [c]);
    assert.deepEqual(C.parse(C.pretty(c)), [c]);
    assert.equal(C.name(c), R[Math.floor(c / 4)] + "cdhs"[c % 4]);
  }
  assert.deepEqual(C.parse("10h 9S, ac"), [34, 31, 48]);
  assert.deepEqual(C.parse(""), []);
  for (const bad of ["A", "Ax", "1h", "AhAh", "AhK"]) assert.equal(C.parse(bad), null, bad);
  const left = C.deckWithout([0, 51]);
  assert.equal(left.length, 50);
  assert.ok(!left.includes(0) && !left.includes(51));
});

test("combos and classes: 1326 and 169, both ways, same as the engine", () => {
  const seen = new Set();
  const count = Array(169).fill(0);
  for (let a = 0; a < 52; a++) for (let b = 0; b < 52; b++) {
    if (a === b) continue;
    const i = C.combo(a, b);
    assert.equal(i, C.combo(b, a));
    assert.deepEqual(C.COMBOS[i], [Math.min(a, b), Math.max(a, b)]);
    const [ra, rb] = [Math.floor(a / 4), Math.floor(b / 4)];
    const want = ra === rb ? R[ra] + R[ra] : R[Math.max(ra, rb)] + R[Math.min(ra, rb)] + (a % 4 === b % 4 ? "s" : "o");
    assert.equal(C.className(C.classOf(a, b)), want);
    assert.equal(C.CLASS[i], C.classOf(b, a));
    if (a < b) {
      seen.add(i);
      count[C.CLASS[i]]++;
    }
  }
  assert.equal(seen.size, 1326);
  assert.equal(C.COMBOS.length, 1326);
  const names = new Set();
  for (let k = 0; k < 169; k++) {
    assert.equal(count[k], C.classSize(k));
    assert.equal(C.classCombos(k).length, C.classSize(k));
    assert.equal(C.classFrom(C.className(k)), k);
    names.add(C.className(k));
  }
  assert.equal(names.size, 169);
  for (const bad of ["", "A", "1K", "xx"]) assert.equal(C.classFrom(bad), -1);
  assert.equal(C.classFrom("KAo"), C.classFrom("AKo"));
  const e = rawEngine({ preflop: false })({ op: "names" });
  assert.deepEqual(e.classes, Array.from({ length: 169 }, (_, k) => C.className(k)));
  assert.deepEqual(e.combos, C.COMBOS);
});

test("chart cells: aces top left, suited above the diagonal", () => {
  assert.equal(C.className(cell(0, 0)), "AA");
  assert.equal(C.className(cell(0, 1)), "AKs");
  assert.equal(C.className(cell(1, 0)), "AKo");
  assert.equal(C.className(cell(12, 12)), "22");
  assert.equal(C.className(cell(3, 12)), "J2s");
});

/** What the reader must say for one deal, worked out from five-card subsets and simple counting. */
function check(hole, board) {
  const r = C.read(hole, board);
  const at = `${C.names(hole)} on ${C.names(board)}: ${JSON.stringify(r)}`;
  const v = best([...hole, ...board]);
  const rk = (c) => Math.floor(c / 4);
  const [hi, lo] = hole.map(rk).sort((a, b) => b - a);
  const on = (x) => board.filter((c) => rk(c) === x).length;
  const top = Math.max(...board.map(rk));
  const plays = board.length === 5 && compare(v, best(board)) === 0;
  const cat = { "straight flush": 8, quads: 7, "full house": 6, flush: 5, "board flush": 5, straight: 4, set: 3, trips: 3, "board trips": 3 }[r.cat];
  if (v[0] >= 3) assert.equal(cat, v[0], at);
  else {
    assert.equal(cat, undefined, at);
    const mine = [hi, lo].filter((x) => (v[0] === 2 ? v.slice(1, 3) : v[0] === 1 ? v.slice(1, 2) : []).includes(x));
    if (hi === lo) {
      const want = !mine.length ? "underpair" : hi > top ? "overpair" : new Set(board.map(rk).filter((x) => x > hi)).size === 1 ? "second pair" : "underpair";
      assert.equal(r.cat, want, at);
    } else if (mine.length === 2) assert.equal(r.cat, "two pair", at);
    else if (mine.length === 1) {
      const over = new Set(board.map(rk).filter((x) => x > mine[0])).size;
      assert.equal(r.cat, ["top pair", "second pair"][over] || "low pair", at);
    } else assert.ok(r.cat === (hi === 12 ? "ace high" : lo > top && board.length < 5 ? "two overcards" : "no pair"), at);
  }
  // Nobody holds a strong hand by playing the board, except a royal flush or four of a kind.
  if (plays && !(v[0] === 8 && v[1] === 12) && v[0] !== 7) assert.ok(r.group <= 2, at);
  if (r.cat === "set") assert.ok(hi === lo && on(hi) === 1, at);
  if (r.cat === "trips") assert.ok(hi !== lo && (on(hi) === 2 || on(lo) === 2), at);
  if (r.cat === "board trips") assert.ok(!on(hi) && !on(lo), at);
  // Draws: which single cards would make a straight or flush that needs a hole card.
  const has = (k) => r.draws.some((d) => d.k === k);
  if (board.length === 5) assert.equal(r.draws.length, 0, at);
  else if (r.group < 5) {
    const suited = [0, 1, 2, 3].some((s) => [...hole, ...board].filter((c) => c % 4 === s).length === 4 && hole.some((c) => c % 4 === s));
    assert.equal(has("flush draw"), suited, at);
    const ranks = new Set([...hole, ...board].map(rk));
    const run = (set) => [[12, 0, 1, 2, 3], ...Array.from({ length: 9 }, (_, i) => [0, 1, 2, 3, 4].map((d) => i + d))].some((w) => w.every((x) => set.has(x)));
    const outs = v[0] >= 4 ? [] : R.split("").map((_, x) => x).filter((x) => !ranks.has(x) && run(new Set([...ranks, x])) && !run(new Set([...board.map(rk), x])));
    if (v[0] < 4) {
      assert.equal(has("straight draw"), outs.length >= 2, at);
      assert.equal(has("gutshot"), outs.length === 1, at);
    }
  }
}

test("hand reader: 60,000 random hands on flops, turns and rivers", () => {
  const r = rng(11);
  for (let i = 0; i < 60000; i++) {
    const c = r.deal(2 + 3 + (i % 3));
    check(c.slice(0, 2), c.slice(2));
  }
});

test("hand reader: 30,000 hands on crowded boards, where counterfeits happen", () => {
  const r = rng(12);
  for (let i = 0; i < 30000; i++) {
    // Few ranks or few suits make pairs, straights and flushes common.
    const deck = i % 2 ? Array.from({ length: 52 }, (_, c) => c).filter((c) => Math.floor(c / 4) % 13 < 5) : Array.from({ length: 52 }, (_, c) => c).filter((c) => c % 4 === 0 || c < 6);
    const c = [];
    while (c.length < 5 + (i % 3)) {
      const x = deck[r.int(deck.length)];
      if (!c.includes(x)) c.push(x);
    }
    check(c.slice(0, 2), c.slice(2));
  }
});

test("hand reader: named cases", () => {
  const cases = [
    ["AhKd", "Kc8s5h", "top pair", 4, "top pair, top kicker"],
    ["KdQh", "Kc8s5h", "top pair", 4, "top pair, good kicker"],
    ["Kd5h", "Kc9s9hTdAc", "second pair", 3, "second pair, the kicker does not play"],
    ["KdQh", "Kc9s9h4d2c", "top pair", 4, "top pair, good kicker"],
    ["QdQh", "Jc8s5h", "overpair", 4],
    ["9d9h", "Kc8s5h", "second pair", 3],
    ["7c5c", "7d5hKsKd", "second pair", 3], // kings and sevens: the fives no longer count
    ["Ac2d", "KhKs7d7c2h", "ace high", 1],
    ["2c2d", "KhKs7d7cAh", "underpair", 0],
    ["8h2c", "AhKhQhJh9h", "board flush", 2],
    ["Th2c", "AhKhQh4h3h", "flush", 6],
    ["Ah2c", "KhQh7h4h9s", "flush", 8, "the nut flush"],
    ["Ac2d", "KhKsKd7c7h", "full house", 2],
    ["7d2d", "KhKsKd7c7h", "full house", 2],
    ["AcAd", "KhKsKd7c7h", "full house", 7],
    ["Ac5d", "2h3s4d", "straight", 6, "a five-high straight"],
    ["AcKd", "QhJsTd", "straight", 6, "an ace-high straight"],
    ["2c3d", "ThJsQdKcAh", "straight", 2],
    ["Kc2d", "ThJsQd9c8h", "straight", 6],
  ];
  for (const [h, b, cat, group, text] of cases) {
    const r = say(h, b);
    assert.deepEqual([r.cat, r.group], [cat, group], `${h} ${b} ${r.label}`);
    if (text) assert.equal(r.text, text);
  }
  const d = (h, b) => say(h, b).draws.map((x) => x.text).join();
  assert.equal(d("6c5d", "7h8sKd"), "open-ended straight draw");
  assert.equal(d("3c2d", "4h5sKd"), "open-ended straight draw");
  assert.equal(d("6c2d", "7h8sTd"), "gutshot");
  assert.equal(d("9c5d", "7h8sJdKc").includes("open-ended"), false);
  assert.equal(d("8c7d", "4h5sJd9c"), "double gutshot");
  assert.equal(d("9c7d", "5h8s6dKc"), ""); // already a straight
  assert.equal(d("8c6d", "4h7sTdKc"), "double gutshot");
  assert.equal(d("Ac2d", "3h4sKd"), "gutshot");
  assert.equal(d("AcKd", "QhJs2d"), "gutshot");
  assert.equal(d("Ah2h", "Kh7h3s"), "nut flush draw");
  assert.equal(d("Qh2h", "Kh7h3s"), "flush draw");
  assert.equal(d("Qh2h", "KhAh3s"), "nut flush draw");
  assert.equal(d("QhJd", "Kh7h3h9c"), "flush draw,gutshot");
});

test("board words", () => {
  const t = (b) => C.texture(cs(b)).join(", ");
  assert.equal(t("Kd8c5h"), "rainbow, king-high, not connected");
  assert.equal(t("Kd8d5d"), "monotone, king-high, not connected");
  assert.equal(t("Td9d8c"), "two-tone, ten-high, connected");
  assert.equal(t("Ad2c4h"), "rainbow, ace-high, connected");
  assert.equal(t("AdKcTh"), "rainbow, ace-high, connected");
  assert.equal(t("Ad2c3h6s"), "no flush, ace-high, connected");
  assert.equal(t("Ad2c3h5s"), "no flush, ace-high, one card to a straight");
  assert.equal(t("6d7c8h9s"), "no flush, nine-high, one card to a straight");
  assert.equal(t("Kd8d5c2c"), "flush draw out there, king-high, not connected");
  assert.equal(t("Kd8d5d2c"), "flush possible, king-high, not connected");
  assert.equal(t("Kd8d5d2d"), "four to a flush, king-high, not connected");
  assert.equal(t("Kd8d5d2dQd"), "flush on the board, king-high, not connected");
  assert.equal(t("6d7c8h9sTd"), "no flush, ten-high, straight on the board");
  assert.equal(t("KdKc5h"), "rainbow, paired, king-high, not connected");
  assert.deepEqual(C.texture([]), []);
});
