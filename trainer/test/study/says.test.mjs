// What Study says by itself about a whole range has to be true: every sentence is worked out anew from the solution. A sentence that
// no rule here knows fails too. What it says about one hand is Practice's own text, checked in test/tutor; here only that it is that text.
//   node --test trainer/test/study/says.test.mjs
import "../core/late-on.mjs"; // looks at kinds of spots that are closed for players now (trust.js), for itself
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";

const dir = fileURLToPath(new URL("../tutor/claims/", import.meta.url));
process.env.FLOPS = dir;
const { sample } = await import("../tutor/claims.mjs");
const { cards: C, load, stop, model } = await import("../tutor/app.mjs");
const S = await load("study-say.js");
const seats = await load("seats.js");
const multi = await load("multiway-lib.js");
const { wrong } = await import("./says-rules.mjs");
const { manners } = await load("tutor-check.js");
after(stop);

const seen = { n: 0, street: [0, 0, 0, 0], multi: 0, bad: [], long: [], hands: 0, words: [] };
const take = async (at, street, what) => {
  const x = await S.sayRange(at);
  if (!x) return;
  seen.n++;
  at.multi ? seen.multi++ : seen.street[street]++;
  seen.words.push(x.text.split(" ").length);
  for (const y of await wrong(x.text, at)) seen.bad.push(`${what}\n  ${y}\n  ${x.text}`);
  if (manners(`${x.text} ${x.note || ""}`, { most: 85 }).length) seen.long.push(`${what}: ${manners(x.text, { most: 85 })} ${x.text}`);
};
const kept = [];
let step = 0;
for await (const { a, d } of sample(dir, 2)) {
  const names = d.entry.seats.map((s) => model.seatsOf(d.entry)[s]);
  const at = { v: d.view, tree: d.tree, steps: d.steps, names, history: d.history };
  await take(at, d.street, a.k);
  if (step++ % 6 === 0) kept.push({ at, d });
}
const T = { r: "r2.5" };
for (const n of [6, 8]) for (const l of ["", "f", "f f", "f f f", "f f f f", "r", "f r", "f f r", "f f f r", "f f f r f", "f f f f r", "f f f f c", "f f r f", "f f r f f", "r f f f f", "f r f f f", "f f f r f r11", "f f f r r11 f", "f f r r8 f f", "r r8 f f f f", "f f f f r r8", "f f f r c", "c", "f c f"]) {
  const line = [...Array(n - 6).fill("f"), ...l.split(" ").filter(Boolean).map((t) => T[t] || t)];
  const pf = await seats.openingChart(line, seats.preOpt(100, n));
  await take({ pf, line, stack: 100, players: n }, 0, `${n}: ${l}`);
  if (l === "f f f" || l === "f f f r f") kept.push({ at: { pf, line, stack: 100, players: n }, k: C.classFrom("K9s") });
}
for (const x of (await multi.multiIndex()).slice(0, 12)) {
  const pot = await multi.openPot(x.id);
  const open = pot.streets.map((_, k) => pot.node(k)).filter(Boolean).slice(0, 4);
  for (let n = 0; open.length && n < 14; n++) {
    const v = open.shift();
    await take({ multi: v }, v.street, `${x.id} ${v.key}`);
    v.acts.forEach((_, i) => { const to = v.mix[i] >= 0.05 && v.next(i)?.node; const y = to && pot.node(v.k, to); if (y) open.push(y); });
  }
}

test("no sentence about a range is false or unknown", () => assert.deepEqual(seen.bad.slice(0, 12), []));
test("they cover every street and pots with several players", () => {
  console.log(`${seen.n} ranges: before the flop ${seen.street[0]}, flop ${seen.street[1]}, turn ${seen.street[2]}, river ${seen.street[3]}, several players ${seen.multi}. ${(seen.words.reduce((a, b) => a + b, 0) / seen.n).toFixed(0)} words on average, ${Math.max(...seen.words)} at most`);
  assert.ok(seen.n >= 200 && seen.street.every((x) => x >= 25) && seen.multi >= 25, JSON.stringify(seen.street));
});
test("short, without dashes or emoji", () => assert.deepEqual(seen.long, []));
test("a false sentence is found", async () => {
  const { at } = kept.find((x) => x.at.v && !(x.at.v.toCall > 0));
  for (const x of ["Bet big with a few.", "Your draws mostly fold.", "The dealer likes you.", "Nobody folds so often that this bet makes money even with a hand that can never win."]) assert.equal((await wrong(x, at)).length, 1, x);
});

test("a hand gets Practice's own reason", async () => {
  const { plain } = await load("plain.js");
  let n = 0;
  for (const { at, d, k } of kept) {
    const c = d && C.combo(...d.hero.cards);
    const x = await S.sayHand(at, k ?? C.CLASS[c], c ?? null);
    if (!x) continue;
    n++;
    assert.ok(x.text && x.title, "text");
    assert.doesNotMatch([x.title, x.text, x.change, x.low, x.note].join(" "), /undefined|NaN|\u2014/);
    if (x.uncertain) assert.ok(!x.low && !x.change, "nothing more is made of an answer in doubt");
    if (!d) continue;
    const y = plain(x.d, model.mainOf(x.d));
    assert.equal(x.text, y?.text ?? x.text);
    assert.deepEqual(x.d.ev, d.ev, "the very same decision");
  }
  assert.ok(n > 15, String(n));
});

test("what may be said is read off the solution in one place", async () => {
  const { at, d } = kept.find((x) => x.at.v?.street === 1 && !(x.at.v.rare < 0.05));
  const k = C.classOf(...d.hero.cards);
  const as = (o) => ({ ...at, v: Object.assign(Object.create(at.v), o) });
  assert.equal(S.limitOf(at.v, at.tree), "");
  assert.equal(await S.say(as({ source: "live" }), k), null, "a flop solved on the device: nothing");
  assert.equal(await S.sayRange(as({ source: "live" })), null);
  for (const o of [{ ungraded: true }, { graded: false }, { source: "live", ungraded: true }]) {
    const x = await S.say(as(o), k);
    assert.equal(x.mark, S.NOT_GRADED);
    assert.doesNotMatch(x.text, /\d|cost|EV|mistake|earn|money/, "no costs and no figures");
    assert.ok(!x.low && !x.change);
    const r = await S.sayRange(as(o));
    assert.equal(r.mark, S.NOT_GRADED);
    assert.doesNotMatch(r.text, /makes money/);
  }
  assert.equal((await S.say(as({ unpriced: true }), k)).kind, "set");
});

test("a flop solved with one river size: that a range bets is said, not how much", async () => {
  let [flops, sized] = [0, 0];
  for (const { at } of kept.filter(({ at }) => at.v?.street === 1 && at.v.acts.some((a) => a.t === "b"))) {
    const as = (close) => ({ ...at, v: Object.create(at.v, { close: { value: close } }) });
    const [two, one] = [await S.rangeFacts(as(undefined)), await S.rangeFacts(as(0.01))];
    flops++;
    sized += !!(two.small || two.big);
    assert.ok(!one.small && !one.big);
    assert.doesNotMatch((await S.sayRange(as(0.01)))?.text || "", /\bbet (small|big)\b/i);
  }
  assert.ok(flops > 0, "no flop looked at");
  console.log(`${flops} flops, on ${sized} of them a size would have been named`);
});
