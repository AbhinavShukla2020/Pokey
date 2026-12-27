// How a board is described (boardSay and flopLabel in cards.js) has to be true and has to read like a sentence: every flop, and many turns and rivers.
import test from "node:test";
import assert from "node:assert/strict";
import { boardSay, flopLabel, parse, rank, suit } from "../../web/js/cards.js";

const say = (t) => boardSay(parse(t));
test("boards as somebody would say them", () => {
  assert.equal(say("Kd8c5h"), "a king-high rainbow flop");
  assert.equal(say("As8c7s"), "an ace-high two-tone flop");
  assert.equal(say("Td9d8c"), "a ten-high two-tone flop with a straight possible");
  assert.equal(say("QdQc5h"), "a paired queen-high rainbow flop");
  assert.equal(say("Kd8d5d"), "a king-high flop of one suit");
  assert.equal(say("6d6c6h"), "three sixes");
  assert.equal(say("Kd8d5d2c"), "king-high, with a flush possible");
  assert.equal(say("Kd8h5d2c"), "king-high, with a flush draw out there");
  assert.equal(say("Qs9s4s4d3h"), "queen-high and paired, with a flush possible");
  assert.equal(say("Qs9s8s7d4h"), "queen-high, with a flush and a straight possible");
  assert.equal(say("Ts9d8c7h2s"), "ten-high, with four cards to a straight");
  assert.equal(say("KsQs8s2s3d"), "king-high, with four spades on it");
  assert.equal(say("6s6d6cKh3d"), "three sixes, a king and a three");
  assert.equal(say("6s6d6c6hAd"), "four sixes and an ace");
  assert.equal(say("KsQs8s2s3s"), "a flush by itself");
  assert.equal(flopLabel(parse("Td9d8d")), "ten-high, one suit, straight possible");
  assert.equal(flopLabel(parse("Ad8c5h")), "ace-high rainbow");
});

const WORDS = ["deuce", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "jack", "queen", "king", "ace"];
/** What is wrong with the words, worked out from the cards alone. */
function fault(b, text) {
  const n = WORDS.map((_, r) => b.filter((c) => rank(c) === r).length);
  const same = [...n].sort((x, y) => y - x);
  const flush = Math.max(...[0, 1, 2, 3].map((s) => b.filter((c) => suit(c) === s).length));
  const at = (r) => (n[(r + 13) % 13] ? 1 : 0); // -1 is the ace played low
  const run = Math.max(...Array.from({ length: 10 }, (_, t) => [0, 1, 2, 3, 4].reduce((x, i) => x + at(t - 1 + i), 0)));
  const is = (re, x) => re.test(text) === x;
  const made = b.length > 3 && (flush === 5 || run === 5 || (same[0] === 3 && same[1] === 2) || same[0] === 4);
  const high = /(\w+)-high/.exec(text);
  if (high && WORDS.indexOf(high[1]) !== Math.max(...b.map(rank))) return "high card";
  if (!is(/\bpaired\b/, same[0] === 2 && same[1] < 2)) return "paired";
  if (/undefined|null|\s\s|,,|,$|\ban? (?:three|four) \w+s\b/.test(text)) return "words";
  if (/\ba (?:ace|eight)|\ban (?!ace|eight)/.test(text)) return "article";
  if (made) return is(/by itself$|^four \w+s(?: and an? \w+)?$/, true) ? "" : "made hand";
  if (!is(/^three \w+s\b/, same[0] === 3) || !is(/two pair/, same[0] === 2 && same[1] === 2)) return "of a kind";
  if (!is(/straight possible/, run === 3) || !is(/four cards to a straight/, run === 4)) return "straight";
  if (b.length === 3) return is(/one suit/, flush === 3) && is(/two-tone/, flush === 2 && same[0] < 3) && is(/rainbow/, flush === 1 && same[0] < 3) ? "" : "suits";
  return is(/a flush (?:possible|and a)/, flush === 3) && is(/four (?:spades|hearts|diamonds|clubs)/, flush === 4) && is(/flush draw/, flush === 2 && b.length === 4) ? "" : "suits";
}
test("every flop is described truly", () => {
  const bad = [];
  let k = 0;
  for (let a = 2; a < 52; a++) for (let b = 1; b < a; b++) for (let c = 0; c < b; c++) {
    k++;
    for (const t of [boardSay([a, b, c])]) if (fault([a, b, c], t)) bad.push(`${fault([a, b, c], t)}: ${t}`);
  }
  assert.equal(k, 22100);
  assert.deepEqual(bad.slice(0, 5), []);
});
test("turns and rivers too", () => {
  let s = 11;
  const r = (n) => (s = (s * 16807) % 2147483647) % n;
  const bad = [];
  for (let i = 0; i < 40000; i++) {
    const deck = Array.from({ length: 52 }, (_, c) => c).filter((c) => i % 3 || suit(c) === 0 || rank(c) < 4); // every third from a short deck, where rare boards are common
    const b = Array.from({ length: 4 + (i % 2) }, () => deck.splice(r(deck.length), 1)[0]);
    const t = boardSay(b);
    if (fault(b, t)) bad.push(`${fault(b, t)}: ${t} ${b}`);
  }
  assert.deepEqual(bad.slice(0, 5), []);
});
