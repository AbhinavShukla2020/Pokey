// What is said on flops of 4-bet pots (reraisedPot, threeRules and toCome in web/js/plain.js): the same kinds of sentences as in 3-bet pots, in their own words, and what is true only where
// one or two pots are left behind. Each is true (rules THREE and FOUR in plain-claims.mjs), and the rules find it when it is turned into something false.
//   HANDS=200 SEED=7 node test/tutor/fourbet-words.test.mjs   more hands, others
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { TIPS, dealt, faults, judge, load, seldom, settledPrice, show, stop, texts } from "./dealt-words.mjs";
const { plainPost, sentences } = await import("./plain-claims.mjs");
const { adviceOf, factsOf } = await load("low-stakes.js");
after(stop);

const all = await dealt(["4bet-pots"], +(process.env.HANDS || 60), +(process.env.SEED || 7));
const every = texts(all);
const said = every.filter((x) => x.w.plain);
const OWN = / 4-bet before the flop, so |^But this is not the last bet: one more|^You do not have to raise to get|^A call leaves |^You go on with most of your hands that have a pair|^If you get there, there is not much|^On the turn only|, and only two cards improve your hand: |^Even an? .* on the turn| on the turn puts you ahead|^Most of your hands bet|^A 4-bet before the flop does not|^You have more of the big pairs|called your 4-bet| stay in: with stacks|let it go: short stacks|^All-in is no big raise here|^Even if you make a pair later|^Without a pair or a strong draw you let|^The bet is small for a pot this big|^This call is for all that is left|^If you get there, one more big bet/;
const own = said.flatMap((x) => sentences(x.w.plain.text).filter((s) => OWN.test(s)).map((s) => ({ ...x, s })));

test("only the pot that passed its test is dealt, from both sides, on the flop", () => {
  for (const { d } of all) assert.ok(/^co-btn4-/.test(d.flop) && d.street === 1 && /4-bet pot/.test(d.title), show(d));
  assert.deepEqual([...new Set(all.map(({ d }) => d.seats[d.hero.seat].name))].sort(), ["BTN", "CO"]);
});

test("no sentence is false or unknown", async () => assert.deepEqual((await faults(all)).bad, []));

test("nothing said about such a pot speaks of a 3-bet or a reraise as the last raise", () => {
  const words = (x) => (typeof x === "string" ? [x] : x && typeof x === "object" ? Object.values(x).flatMap(words) : []);
  for (const { d, w } of every) for (const t of words(w)) assert.ok(!/3-bet|reraised before the flop, so|your reraise/i.test(t), `${t}\n${show(d)}`);
  const low = all.map(({ d }) => [d, adviceOf(factsOf(d))]).filter((x) => x[1]);
  for (const [d, a] of low) assert.ok(!/3-bet|reraise/i.test(a.say), `${a.say}\n${show(d)}`);
  console.log(`${low.length} low-stakes notes, ${low.filter(([, a]) => /4-bet/.test(a.say)).length} of them about who 4-bets`);
});

test("most hands hear something about the 4-bet pot, in many different ways", () => {
  const with_ = new Set([...own.map((x) => x.d), ...said.filter((x) => /4-bet/.test(x.w.plain.tip)).map((x) => x.d)]);
  const ways = {};
  for (const x of own) ways[OWN.exec(x.s)[0]] = (ways[OWN.exec(x.s)[0]] || 0) + 1;
  console.log(`${with_.size} of ${all.length}`, ways);
  // Asked for as in threebet-words.test.mjs: less where two plays are close, for there the words on how sure the answer is and the note on low stakes need the room.
  const close = new Set(said.filter((x) => ["lean", "same"].includes(x.w.plain.code)).map((x) => x.d));
  const clear = all.filter((x) => !close.has(x.d));
  const told = clear.filter((x) => with_.has(x.d)).length;
  console.log(`${with_.size} of ${all.length}, ${told} of ${clear.length} where the answer is clear`);
  assert.ok(with_.size >= 0.5 * all.length, `${with_.size} of ${all.length}`);
  assert.ok(told >= 0.6 * clear.length, `${told} of ${clear.length} where the answer is clear`);
  assert.ok(Object.keys(ways).length >= 6);
});

test("an answer stays short", () => {
  for (const { d, w } of said) assert.ok(w.plain.text.length <= 420, `${w.plain.text}\n${show(d)}`);
});

test("turned into something false, the rules find it", () => {
  const ok = (x, text) => plainPost({ text, tip: "" }, x.t, x.d, x.i, { TIPS, judge, seldom, settled: settledPrice }).find((y) => y.text === text)?.ok;
  const TURNS = [
    [/^All-in is no big raise here: a call leaves (?:less than half a pot|only about half a pot) behind\.$/, "All-in is no big raise here: a call leaves only about one pot behind."],
    [/^All-in is no big raise here: a call leaves only about one pot behind\.$/, "All-in is no big raise here: a call leaves only about half a pot behind."],
    [/^Even if you make a pair later, .*$/, "If you get there, one more big bet can still win the whole stack."],
    [/^If you get there, one more big bet can still win the whole stack\.$/, "This call is for all that is left, so there are no later bets to win: only the price counts."],
    [/^This call is for all that is left, .*$/, "If you get there, one more big bet can still win the whole stack."],
    [/^The bet is small for a pot this big, .*$/, "Without a pair or a strong draw you let most hands go here, although the pot is big."],
    [/ 4-bet before the flop, so /, " reraised before the flop, so "], // true of a 3-bet pot only
    [/ 4-bet before the flop, so pocket pairs bigger than your \w+ /, " 4-bet before the flop, so pocket pairs bigger than your aces "],
    [/leaves (?:only about one pot|less than one pot)/, "leaves less than half a pot"],
    [/leaves (?:only about half a pot|less than half a pot)/, "leaves only about one pot"],
    [/^A call leaves (.*) behind, so you go on with .*$/, "You go on with most of your hands that have a pair here, since a call leaves $1 behind."],
    [/^You go on with .* since (a call leaves .* behind)\.$/, (_, y) => `${y[0].toUpperCase()}${y.slice(1)}, so you go on with most of your hands that have a pair.`],
    [/one more bet can (?:take the whole stack|do that)/, "one more big bet can take the whole stack"],
    [/^On the turn only the other two \w+ /, "On the turn only the other two aces "],
    [/^You 4-bet before the flop, so you have (.*) more often than (\w+)\.$/, (_, y, o) => `${o} 4-bet before the flop, so ${o} has ${y} more often than you.`],
    [/stay in: with stacks only about two pots/, "stay in: with stacks only about four pots"],
    [/stay in: with .*$/, "let it go: short stacks are no reason to go on with this hand."],
    [/^A 4-bet before the flop does not .*$/, "Most of your hands bet here, many without a pair too: after your 4-bet you have the better hands on average."],
  ];
  let n = 0;
  for (const x of own) for (const [re, to] of TURNS) {
    if (!re.test(x.s)) continue;
    const text = x.s.replace(re, to);
    n++;
    assert.notEqual(ok(x, text), true, `${text}\n${show(x.d)}`);
  }
  assert.ok(n > 20, `${n} tried`);
});
