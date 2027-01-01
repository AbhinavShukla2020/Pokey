// An answer with a wrong size says at once what this size meets with this hand, and nobody is said to have bet a pair to make the others fold. A close choice between a bet and something quieter says
// what speaks for each. And a rule that stood there in the last days is left out, unless the answer was wrong.
//   HANDS=60 SEED=9 node test/tutor/size-and-sides.test.mjs   more hands, others
import "../core/late-on.mjs";
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { C, TIPS, dealt, drills, judge, load, seldom, settledPrice, show, stop, texts, truth, verdicts } from "./dealt-words.mjs";
const { plainPost } = await import("./plain-claims.mjs");
const { counts, grade, isAggro, mainOf } = await load("model.js");
const { forget, restsRule } = await load("told.js");
const { meetLow } = await load("low-stakes.js");
after(stop);

const N = +process.env.HANDS || 30;
const SEED = +process.env.SEED || 71;
const ok = (x, text, tip = "") => plainPost({ text, tip }, x.t, x.d, x.i, { TIPS, judge, seldom, settled: settledPrice }).find((y) => y.text === (tip || text))?.ok;
const sentences = (t) => t.split(/(?<=\.) (?=[A-Z])/);
const SIDE = /^For a (bet|raise|check|call|fold): (.*)\.$/;
const wrong = (x) => ((g) => counts(g) && g.score < 100)(grade(x.d, x.i));
const seen = { spots: 0, untrue: [], sizes: 0, bare: [], kept: [], turned: 0, something: 0, motive: [], close: 0, two: 0, one: [], swapped: [] };

/** A wrong size: what it meets comes first, and turned round it is found. */
function sizeOf(x) {
  const say = x.w.plain.text;
  if (!/^This size is a mistake here(?:: |\. (?:A|Another) )/.test(say)) return;
  seen.sizes++;
  const s = sentences(say)[0];
  if (!/^This size is a mistake here: /.test(s)) return seen.bare.push(`${say}\n${show(x.d)}`);
  if (!ok(x, s)) seen.untrue.push(s);
  for (const [a, b] of [["this big", "this small"], ["this small", "this big"], ["mostly better hands", "about half of the hands that"], [/about half of the hands that (call|stay in after) (.*) beat you/, "mostly better hands $1 $2"]]) {
    const y = s.replace(a, b);
    if (y !== s) seen.turned++, ok(x, y) && seen.kept.push(`${y}\n${show(x.d)}`);
  }
}
/** A hand that has something is not bet to make them fold. */
function motiveOf(x) {
  const r = C.read(x.d.hero.cards, x.d.board);
  if (!(x.d.meet.beats >= 0.41 || (r.group >= 2 && !/on the board|the board's|counterfeited/.test(r.text))) || !isAggro(x.d.acts[x.i]) || !wrong(x)) return;
  seen.something++;
  if (/to make \S+ fold|so that \S+ folds|has to work .* to pay by itself/.test(x.w.plain.text)) seen.motive.push(`${x.w.plain.text}\n${show(x.d)}`);
}
/** Close: both sides or neither, and what speaks for one does not speak for the other. */
function sidesOf(x) {
  if (x.i !== mainOf(x.d) || !["same", "lean"].includes(x.w.plain.code)) return;
  seen.close++;
  const l = sentences(x.w.plain.text).map((s) => SIDE.exec(s)).filter(Boolean);
  if (!l.length) return;
  if (l.length !== 2 || l.filter((m) => /bet|raise/.test(m[1])).length !== 1) return seen.one.push(x.w.plain.text);
  seen.two++;
  const [a, b] = l;
  for (const s of [`For a ${a[1]}: ${b[2]}.`, `For a ${b[1]}: ${a[2]}.`]) if (ok(x, s)) seen.swapped.push(`${s}\n${show(x.d)}`);
}
async function look(d, t) {
  seen.spots++;
  for (const x of (await verdicts(d, t)).r) if (x.ok === false) seen.untrue.push(`${x.kind}: ${x.text}\n${show(d)}`);
  for (const x of texts([{ d, t }])) if (x.w.plain) sizeOf(x), motiveOf(x), sidesOf(x);
}

for (const { d, t } of await dealt(["cbet-ip", "vs-cbet"], N, SEED)) await look(d, t);
// Hands played out as the solver plays them: on the turn and river a wrong size is the commonest mistake there is. Each is looked at and let go, for together they fill the memory.
for (let k = 0, flops = []; k < N; k++) {
  const hand = await drills.fullHand({ flops: flops.slice(-40) });
  for (let s = hand.state; !s.over; s = await hand.act(mainOf(s.decision))) {
    const d = s.decision;
    if (d.street === 1) flops.push(C.names(d.board));
    if (d.street < 2) continue;
    await drills.rangeEquity(d);
    await meetLow(d);
    const t = await truth(d);
    if (t) await look(d, t);
  }
  hand.stop();
}
console.log(`${seen.spots} spots, ${seen.sizes} wrong sizes, ${seen.sizes - seen.bare.length} say what it meets; ${seen.close} close, ${seen.two} with both sides`);

test("no sentence is false or unknown", () => assert.deepEqual(seen.untrue, []));
test("a wrong size: what it meets comes first, and turned round it is found", () => {
  assert.ok(seen.sizes >= N / 5, `${seen.sizes} wrong sizes`);
  assert.ok(seen.bare.length <= 0.2 * seen.sizes, `${seen.bare.length} of ${seen.sizes}\n${seen.bare.join("\n")}`);
  assert.deepEqual(seen.kept, []);
  assert.ok(seen.turned >= seen.sizes / 3, `${seen.turned}`);
});
test("a hand that has something is not bet to make them fold", () => {
  assert.ok(seen.something >= N, `${seen.something}`);
  assert.deepEqual(seen.motive, []);
});
test("close: both sides or neither, and each only where it is true", () => {
  assert.deepEqual(seen.one, []);
  assert.ok(seen.two >= seen.close / 3, `${seen.two} of ${seen.close}`);
  assert.deepEqual(seen.swapped, []);
});

test("a rule rests for three days, a mistake brings it back, and the same hand keeps what it showed", () => {
  forget();
  const [rule, day] = ["Before you bet a good hand, name three worse ones.", 864e5];
  const hand = (k) => ({ key: k, hero: { cards: [1, 2] } });
  const first = hand("a");
  assert.equal(restsRule(first, rule, false, 10 * day), false);
  assert.equal(restsRule(first, rule, false, 11 * day), false, "drawn again");
  assert.equal(restsRule(hand("a"), rule, false, 11 * day), false, "the same hand, opened again");
  assert.equal(restsRule(hand("b"), rule, false, 12 * day), true);
  assert.equal(restsRule(hand("c"), rule, true, 12.5 * day), false, "a wrong answer");
  assert.equal(restsRule(hand("d"), rule, false, 15 * day), true, "three days from the last time it stood there");
  assert.equal(restsRule(hand("e"), rule, false, 15.6 * day), false);
  assert.equal(restsRule(hand("f"), "Another rule.", false, 15.6 * day), false);
  assert.equal(restsRule(hand("g"), "", false), false);
  forget();
});
