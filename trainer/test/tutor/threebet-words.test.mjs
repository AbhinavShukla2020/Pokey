// What is said on flops of 3-bet pots that a pot raised once does not have (reraisedPot, threeRules and toCome in web/js/plain.js): it is there often enough, true (rules THREE in
// plain-claims.mjs), and the rules find it when it is turned into something false.
//   HANDS=60 SEED=7 node test/tutor/threebet-words.test.mjs   more hands, others
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { TIPS, dealt, faults, judge, seldom, settledPrice, show, stop, texts } from "./dealt-words.mjs";
const { plainPost, sentences } = await import("./plain-claims.mjs");
after(stop);

const all = await dealt(["3bet-pots"], +(process.env.HANDS || 60), +(process.env.SEED || 7));
const said = texts(all).filter((x) => x.w.plain);
const OWN = / reraised before the flop, so |^But this is not the last bet|^You do not have to raise to get|^If you get there, |^Then there is still a lot to win|^A call leaves less than|^On the turn only|, and only two cards improve your hand: |^Even an? .* on the turn| on the turn puts you ahead|^Most of your hands bet|^A reraise before the flop does not|^You have more of the big pairs|called your reraise| stay in: with stacks|let it go: short stacks/;
const own = said.flatMap((x) => sentences(x.w.plain.text).filter((s) => OWN.test(s)).map((s) => ({ ...x, s })));

test("no sentence is false or unknown", async () => assert.deepEqual((await faults(all)).bad, []));

test("most hands hear something about the reraised pot, in many different ways", () => {
  const with_ = new Set([...own.map((x) => x.d), ...said.filter((x) => /3-bet pot|reraised/.test(x.w.plain.tip)).map((x) => x.d)]);
  // Where two plays are close, the words on how sure the answer is come first, and a remark that would push the note on low stakes off a phone is left out. So those hands
  // are asked for less: 54 to 66% of all hands over four wide samples, and clearly more where the answer is clear.
  const close = new Set(said.filter((x) => ["lean", "same"].includes(x.w.plain.code)).map((x) => x.d));
  const clear = all.filter((x) => !close.has(x.d));
  const told = clear.filter((x) => with_.has(x.d)).length;
  console.log(`${with_.size} of ${all.length}, ${told} of ${clear.length} where the answer is clear`);
  assert.ok(with_.size >= 0.5 * all.length, `${with_.size} of ${all.length}`);
  assert.ok(told >= 0.6 * clear.length, `${told} of ${clear.length} where the answer is clear`);
  assert.ok(new Set(own.map((x) => OWN.exec(x.s)[0])).size >= 6);
});

test("an answer stays short", () => {
  for (const { d, w } of said) assert.ok(w.plain.text.length <= 420, `${w.plain.text}\n${show(d)}`);
});

test("turned into something false, the rules find it", () => {
  const ok = (x, text) => plainPost({ text, tip: "" }, x.t, x.d, x.i, { TIPS, judge, seldom, settled: settledPrice }).find((y) => y.text === text)?.ok;
  const TURNS = [
    [/ reraised before the flop, so pocket pairs bigger than your \w+ /, " reraised before the flop, so pocket pairs bigger than your aces "],
    [/two more (bets )?of about (half|two thirds|three quarters) (?:of )?the pot/, (_, b = "", y) => `two more ${b}of about ${y === "half" ? "three quarters of" : "half"} the pot`],
    [/one more bet can (?:take the whole stack|do that)/, "two more bets of about half the pot do that"],
    [/^On the turn only the other two \w+ /, "On the turn only the other two aces "],
    [/^An? (\w+) on the turn puts you ahead (.*), but (an? \w+) does not/, (_, a, y, b) => `${b[0].toUpperCase()}${b.slice(1)} on the turn puts you ahead ${y}, but ${/^[ae]/.test(a) ? "an" : "a"} ${a} does not`],
    [/^You reraised before the flop, so you have (.*) more often than (\w+)\.$/, (_, y, o) => `${o} reraised before the flop, so ${o} has ${y} more often than you.`],
    [/stay in: with stacks only about four pots/, "stay in: with stacks only about eight pots"],
    [/stay in: with .*$/, "let it go: short stacks are no reason to go on with this hand."],
    [/^A reraise before the flop does not .*$/, "Most of your hands bet here, many without a pair too: after your reraise you have the better hands on average."],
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
