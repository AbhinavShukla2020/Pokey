// The built-in words under hands of turns and rivers solved ahead (web/data/late), the ones Practice deals most: every sentence after every answer is held against the stored solution
// (claims.mjs, plain-claims.mjs), and each kind of false sentence once found there stays out.
//   HANDS=20 SEED=5 node test/tutor/late-words.test.mjs   more hands per drill, others
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { rng } from "../core/shim.mjs";
globalThis.pokeyAllSpots = false;
const { TIPS, judge, seldom, settledPrice, show, truth, verdicts } = await import("./claims.mjs");
const { plainPost } = await import("./plain-claims.mjs");
const { cards: C, drills, load, stop } = await import("./app.mjs");
const { why } = await load("why.js");
const { lowStakes, meetLow } = await load("low-stakes.js");
after(stop);
Math.random = rng(+(process.env.SEED || 5));
await drills.flopsIn;

const all = [];
for (const id of ["turn-barrel", "turn-defence", "turn-probe", "turn-again", "river-call", "river-bet", "river-catch", "river-bluff"]) {
  const [avoid, flops] = [new Set(), []];
  for (let k = 0; k < +(process.env.HANDS || 8); k++) {
    const d = await drills.drill(id).make({ level: 2, avoid, flops });
    if (!d?.ready) break; // the ready ones of this drill are used up
    avoid.add(d.sig), flops.push(C.names(d.board.slice(0, 3)));
    await drills.rangeEquity(d);
    await meetLow?.(d);
    const t = await truth(d);
    if (t) all.push({ id, d, t });
  }
}
const know = { TIPS, judge, seldom, settled: settledPrice };
const texts = all.flatMap((x) => x.d.acts.map((_, i) => ({ ...x, i, w: why(x.d, i, {}) })));
const faults = (list, f) => list.filter(f).map((x) => `${x.w.plain?.text}\n${show(x.d)}`);

test("no sentence under a ready hand is false or unknown", async () => {
  const bad = [];
  let n = 0;
  for (const { d, t } of all) for (const x of (await verdicts(d, t)).r) n++, x.ok === false && bad.push(`${x.kind}: ${x.text}\n${show(d)}`);
  console.log(`${all.length} hands, ${n} sentences, ${bad.length} false or unknown`);
  assert.ok(all.length > 40 && n > 500, `${all.length} hands, ${n} sentences`);
  assert.deepEqual([...new Set(bad)], []);
});

test("'almost all' is not said of a hand that nothing beats", () => {
  assert.deepEqual(faults(texts, ({ d, t, w }) => /almost all of|nearly always the best one here/.test(w.plain?.text) && t.beats > 0.98 && C.COMBOS.every((h) => h.some((c) => [...d.hero.cards, ...d.board].includes(c)) || !beaten(d, h))), []);
});
const { strength } = await load("dealer.js");
const beaten = (d, h) => strength([...h, ...d.board]) > strength([...d.hero.cards, ...d.board]);

test("the rules find each kind of false sentence that was here", () => {
  const say = (x, text) => plainPost({ text, tip: "" }, x.t, x.d, x.t.at, know)[0].ok;
  const foe = (d) => d.seats.find((s, i) => !s.folded && i !== d.hero.seat).name;
  const checks = all.filter(({ t }) => t.does === "x");
  for (const x of all) if (C.COMBOS.some((h) => !h.some((c) => [...x.d.hero.cards, ...x.d.board].includes(c)) && beaten(x.d, h))) assert.equal(say(x, `No hand beats ${C.read(x.d.hero.cards, x.d.board).text} ${x.d.street === 3 ? "here" : "right now"}.`), false);
  // "Mostly" asks for more than half and a bit.
  for (const x of checks) if (x.t.check && !(x.t.check.beats > 0.54)) assert.equal(say(x, `Let ${foe(x.d)} do the betting: after a check it bets often enough, and mostly with worse hands.`), false);
});

test("pocket pairs that are ahead are not called lower ones", () => assert.deepEqual(texts.filter((x) => /lower pocket pairs/.test(x.w.lines.join(" "))).map((x) => show(x.d)), []));

test("the low-stakes word fits: no fold against a small bet, no value bet that most calls beat", () => {
  for (const { d, i } of texts) {
    const l = lowStakes(d, i, {});
    if (!l) continue;
    if (/A big .* bet is rarely a bluff/.test(l.text)) assert.ok(d.toCall / (d.pot - d.toCall) > 0.6, `${l.text}\n${show(d)}`);
    if (/no need to be sly|bet .* for value/.test(l.text)) assert.ok(d.meet.beats > 0.45, `${l.text}\n${show(d)}`);
  }
});
