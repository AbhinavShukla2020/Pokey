// What the app says a player has, against the engine's own evaluation (strength() of the dealer, which a test in
// test/play holds to the engine). Every kind of board, the ones with a pair, two pair, three or four of a kind, a
// straight, a flush or a full house of their own above all.
import "../core/late-on.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import "./dom.mjs";
import { rng } from "./shim.mjs";
import * as C from "../../web/js/cards.js";
import { strength } from "../../web/js/dealer.js";

const KIND = 2 ** 26;
const kindOf = (cards) => Math.floor(strength(cards) / KIND); // 0 high card .. 8 straight flush
const WORDS = ["deuce", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "jack", "queen", "king", "ace"];
const rand = rng(11);
const deal = (n, dead = []) => rand.deal(n, dead);

/** The kind of hand a text claims, 0..8. */
function claims(t) {
  const first = [[/straight flush/, 8], [/^four \w+s\b/, 7], [/full house/, 6], [/flush/, 5], [/straight/, 4], [/^three \w+s\b|^trip |^a set/, 3], [/^two pair/, 2], [/pair|^pocket/, 1]];
  return first.find(([re]) => re.test(t))?.[1] ?? 0;
}

/** Every rule for one deal. Returns the text. */
function check(hole, board) {
  const r = C.read(hole, board);
  const at = `${C.names(hole)} on ${C.names(board)}: ${r.label}`;
  const river = board.length === 5;
  const all = kindOf([...hole, ...board]);
  const own = kindOf(board);
  const said = claims(r.text);
  const [hi] = hole.map(C.rank).sort((a, b) => b - a);
  if (river) {
    assert.doesNotMatch(r.label, /overcard|draw|gutshot/, at);
    assert.notEqual(r.cat, "two overcards", at);
    assert.deepEqual(r.draws, [], at);
  }
  // A pair of the player's own is named by itself, though the board may add another one to it.
  if (/ on the board/.test(r.text) || all > 2) assert.equal(said, all, at);
  else if (all === 2) assert.ok(said === 2 || own === 1 || own === 2, at);
  else if (all === 1) assert.ok(said === 1 || (own === 1 && !river), at);
  else assert.equal(said, 0, at);
  const adds = strength([...hole, ...board]) !== strength(board);
  if (river && !adds) {
    assert.ok(/, all on the board$|^the board's|counterfeited by the board$|^a straight flush$/.test(r.text), at);
  } else if (river) assert.doesNotMatch(r.text, /all on the board|^the board's/, at);
  // The same kind as the board shows and nothing better: only a kicker, and the right one.
  const k = / on the board and an? (\w+) kicker$/.exec(r.text);
  if (k) {
    assert.equal(k[1], WORDS[hi], at);
    assert.equal(all, own, at);
    assert.ok(adds, at);
    // Any lower card in its place makes a weaker hand: this card is one of the five.
  }
  if (river && all === own && adds && [0, 1, 2, 3, 7].includes(all)) {
    const paired = hole.some((c) => board.some((b) => C.rank(b) === C.rank(c))) || C.rank(hole[0]) === C.rank(hole[1]);
    if (!paired) assert.ok(k || (all === 0 && r.text === `${WORDS[hi]} high` && hi > Math.max(...board.map(C.rank))), at);
  }
  // A kicker is said not to play just where the hand is as good without it.
  const pair = river && /^(top|second) pair, /.test(r.text) && [...hole].sort((a, b) => C.rank(b) - C.rank(a)).find((c) => board.some((b) => C.rank(b) === C.rank(c)));
  if (typeof pair === "number") assert.equal(/the kicker does not play/.test(r.text), strength([pair, ...board]) === strength([...hole, ...board]), at);
  return r.text;
}

const make = {
  "any board": () => deal(5),
  "a pair": () => { const x = rand.int(13); return [x * 4, x * 4 + 1, ...deal(3, [0, 1, 2, 3].map((s) => x * 4 + s))]; },
  "two pair": () => { const [x, y] = deal(2).map(C.rank); return x === y ? null : [x * 4, x * 4 + 2, y * 4 + 1, y * 4 + 2, ...deal(1, [0, 1, 2, 3].flatMap((s) => [x * 4 + s, y * 4 + s]))]; },
  "three of a kind": () => { const x = rand.int(13); return [x * 4, x * 4 + 1, x * 4 + 3, ...deal(2, [0, 1, 2, 3].map((s) => x * 4 + s))]; },
  "a straight": () => { const x = rand.int(10); return [0, 1, 2, 3, 4].map((i) => ((x + i + 12) % 13) * 4 + rand.int(4)); },
  "a flush": () => { const s = rand.int(4); return deal(5, Array.from({ length: 52 }, (_, c) => c).filter((c) => C.suit(c) !== s)); },
  "a full house": () => { const [x, y] = deal(2).map(C.rank); return x === y ? null : [x * 4, x * 4 + 1, x * 4 + 2, y * 4, y * 4 + 3]; },
  "four of a kind": () => { const x = rand.int(13); return [0, 1, 2, 3].map((s) => x * 4 + s).concat(deal(1, [0, 1, 2, 3].map((s) => x * 4 + s))); },
};

test("the example from the play table", () => {
  assert.equal(C.read(C.parse("Tc6d"), C.parse("3c5h4d4c5s")).label, "two pair on the board and a ten kicker");
  assert.equal(C.read(C.parse("3h2d"), C.parse("KcKhQdQc5s")).label, "two pair, all on the board");
  assert.equal(C.read(C.parse("KcTd"), C.parse("Ah9s5d3c2h")).label, "ace high on the board and a king kicker");
  assert.equal(C.read(C.parse("KcTd"), C.parse("9s5d3c")).label, "two overcards");
});

for (const [name, board] of Object.entries(make)) test(`what the player has, on boards with ${name}`, () => {
  const seen = new Set();
  for (let i = 0; i < 1500; i++) {
    const b = board();
    if (!b || new Set(b).size < 5) continue;
    for (const n of [3, 4, 5]) for (let j = 0; j < 4; j++) seen.add(check(deal(2, b), b.slice(0, n)));
  }
  assert.ok(seen.size > 5, [...seen].join("; "));
});

test("a group of hands is not called by a pair or a draw it does not have", () => {
  const nm = (g, b) => C.groupName(g, C.parse(b));
  assert.equal(nm(2, "5h6d7c8s9h"), "Plays the board");
  assert.equal(nm(2, "5h6d7c8s"), "Weak pair");
  assert.equal(nm(2, "AhKh7h4h2h"), "Plays the board");
  assert.equal(nm(1, "7h7d7c"), "Only a kicker");
  assert.equal(nm(1, "5h6d7cJsKh"), "Ace high or high cards");
  assert.equal(nm(4, "7h7d7c7s2h"), "Only a kicker");
});
