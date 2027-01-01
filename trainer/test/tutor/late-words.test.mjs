// The built-in words under hands of turns and rivers solved ahead (web/data/late), the ones Practice deals most: every sentence after every answer is held against the stored solution
// (claims.mjs, plain-claims.mjs), and each kind of false sentence once found there stays out.
//   HANDS=20 SEED=5 node test/tutor/late-words.test.mjs   more hands per drill, others
import "../core/late-on.mjs";
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { C, TIPS, beatable, dealt, faults, judge, load, seldom, settledPrice, show, stop, texts } from "./dealt-words.mjs";
const { plainPost } = await import("./plain-claims.mjs");
const { lowStakes } = await load("low-stakes.js");
after(stop);

const all = await dealt(["turn-barrel", "turn-defence", "turn-probe", "turn-again", "river-call", "river-bet", "river-catch", "river-bluff"], +(process.env.HANDS || 8), +(process.env.SEED || 5));
const know = { TIPS, judge, seldom, settled: settledPrice };
const said = texts(all);

test("no sentence under a ready hand is false or unknown", async () => {
  const { n, bad } = await faults(all);
  assert.ok(all.length > 40 && n > 500, `${all.length} hands, ${n} sentences`);
  assert.deepEqual(bad, []);
});

test("'almost all' is not said of a hand that nothing beats", () => {
  assert.deepEqual(said.filter(({ d, t, w }) => t.beats > 0.98 && /almost all of|nearly always the best one here/.test(w.plain?.text) && !beatable(d)).map((x) => `${x.w.plain.text}\n${show(x.d)}`), []);
});

test("the rules find each kind of false sentence that was here", () => {
  const say = (x, text) => plainPost({ text, tip: "" }, x.t, x.d, x.t.at, know)[0].ok;
  const foe = (d) => d.seats.find((s, i) => !s.folded && i !== d.hero.seat).name;
  const checks = all.filter(({ t }) => t.does === "x");
  for (const x of all) if (beatable(x.d)) assert.equal(say(x, `No hand beats your ${C.read(x.d.hero.cards, x.d.board).cat} ${x.d.street === 3 ? "here" : "right now"}.`), false);
  // "Mostly" asks for more than half and a bit.
  for (const x of checks) if (x.t.check && !(x.t.check.beats > 0.54)) assert.equal(say(x, `Let ${foe(x.d)} do the betting: after a check it bets often enough, and mostly with worse hands.`), false);
});

test("where calling and folding against the next raise are worth the same, nothing is said of which hands that raise pay and which cost", async () => {
  const { moved } = await load("why-parts.js");
  // One hand pair against a raise: worse and better hands raise again, and the player's own answer to that is a toss-up (`even`) or is not.
  const part = (v, even) => ({ p: [0, 0, 1, 1], v: [0, 0, ...v], ...(even && { even }) });
  const p = (v, even) => ({ foe: [[1, 0.25], [2, 0.25], [3, 0.25], [4, 0.25]], side: [1, -1, 1, -1], ev: [0, 0], said: [0, 0], pot: 10, mix: [0.5, 0.5], acts: [{ loose: 0, by: { call: { p: [1, 1, 0, 0], v: [8, -2, 0, 0] }, raise: part(v, even) } }, { loose: 0, by: { end: { p: [1, 1, 1, 1], v: [0, 0, 0, 0] } } }] });
  for (const v of [[9, -15], [-3, -3]]) { // called, or folded: the same sum, and the opposite sentence
    const x = p(v, false);
    x.ev[0] = x.said[0] = 0.25 * (8 - 2 + v[0] + v[1]);
    assert.equal(moved(x, 0, 1).parts.find((y) => y.reply === "raise" && y.side === 1).sum > 0, v[0] > 0);
    x.acts[0].by.raise.even = true;
    assert.equal(moved(x, 0, 1), null);
  }
});

test("pocket pairs that are ahead are not called lower ones", () => assert.deepEqual(said.filter((x) => /lower pocket pairs/.test(x.w.lines.join(" "))).map((x) => show(x.d)), []));

test("the low-stakes word fits: no fold against a small bet, no value bet that most calls beat", () => {
  for (const { d, i } of said) {
    const l = lowStakes(d, i, {});
    if (!l) continue;
    if (/A big .* bet is rarely a bluff/.test(l.text)) assert.ok(d.toCall / (d.pot - d.toCall) > 0.6, `${l.text}\n${show(d)}`);
    if (/no need to be sly|bet .* for value/.test(l.text)) assert.ok(d.meet.beats > 0.45, `${l.text}\n${show(d)}`);
  }
});
