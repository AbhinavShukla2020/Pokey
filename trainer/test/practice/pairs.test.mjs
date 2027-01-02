// The same hand on two flops: what is dealt, and whether what is said about it is true. No browser.
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { nested, rng, stopWorkers } from "../core/shim.mjs";
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
nested.cores = 1;
await import("../tutor/app.mjs");
const P = await import("../../web/js/flop-pairs.js");
const D = await import("../../web/js/drills.js");
const M = await import("../../web/js/model.js");
after(stopWorkers);
await D.flopsIn;

const N = +process.env.PAIRS || 14;
const pairs = [];
test("pairs are found, turned around and not", async () => {
  const random = rng(5);
  for (let k = 0; k < N; k++) pairs.push(await P.pairOf({ random, flip: k % 3 > 0 }));
  assert.equal(pairs.length, N);
});

test("who asks for pairs gets one whatever is drawn first; where no flop is left it ends in a plain sentence", async () => {
  for (let s = 1; s <= 16; s++) assert.equal((await P.pairOf({ random: rng(s) })).length, 2, `seed ${s}`);
  // Every flop has just been seen: a third of them rests, and so does any with the same three ranks.
  const all = D.flops().filter((e) => e.match === "btn-bb").map((e) => e.board);
  const ranks = (b) => [b[0], b[2], b[4]].sort().join("");
  const one = [...new Map(all.map((b) => [ranks(b), b])).values()];
  await P.pairOf({ random: rng(5), flops: one }).then(([x, y]) => { for (const d of [x, y]) assert.ok(d.board.length === 3); }, (e) => assert.match(e.message, /^We found no new pair .*choose another drill\.$/));
});

test("both flops ask about the same two cards, in the same seat, against the same kind of bet", () => {
  for (const [a, b] of pairs) {
    assert.equal(String(a.hero.cards), String(b.hero.cards));
    assert.equal(a.pos, b.pos);
    assert.equal(a.drill, b.drill);
    assert.ok(["vs-cbet", "vs-raise"].includes(a.drill) && a.toCall > 0 && b.toCall > 0);
    assert.notEqual(P.boardName(a.board) + a.board, P.boardName(b.board) + b.board);
    assert.equal(P.seenAs(a.hero.cards, a.board), P.seenAs(b.hero.cards, b.board), "the hand reads the same");
    assert.equal(a.pair, undefined);
    assert.equal(b.pair.first, a);
  }
});

test("each has one sure answer, the opposite one where the pair turns around", () => {
  pairs.forEach(([a, b], k) => {
    const [x, y] = [P.sideOf(a), P.sideOf(b)];
    assert.ok(x && y);
    assert.equal(b.pair.same, x === y);
    assert.equal(b.pair.same, k % 3 === 0);
    for (const d of [a, b]) assert.ok(!d.rough && !d.proxy && M.counts(M.grade(d, M.mainOf(d))));
  });
});

test("the reason is true of the figures, and is most of the difference", async () => {
  for (const [a, b] of pairs) {
    const { same, code, text, rule, made } = b.pair;
    assert.ok(text && rule && !/undefined|NaN|null/.test(text + rule), text);
    assert.ok(!/\d+(\.\d+)?%/.test(text), "no percentages");
    const [p, q] = [await P.partsOf(a), await P.partsOf(b)];
    if (same) {
      for (const x of [p, q]) assert.ok(code === "off" ? x.equity < x.need : x.equity > x.need);
      continue;
    }
    const [x, y] = P.sideOf(a) === "on" ? [p, q] : [q, p];
    if (code === "folds") { assert.ok(x.folds > y.folds); continue; }
    const s = P.shares(x, y);
    const all = x.kept - y.kept;
    assert.ok(Math.abs(s.ahead + s.hold + s.catch + s.later - all) < 0.03, `the parts add up: ${JSON.stringify(s)} ${all}`);
    assert.ok(s[code] >= P.SAY.most * all - 1e-9 && s[code] === Math.max(...Object.values(s)));
    if (made) assert.ok(y.made > x.made);
    if (code === "ahead") assert.ok(x.ahead > y.ahead);
  }
});

test("the drill deals a pair one after the other, and what was seen is not dealt again", async () => {
  const drill = P.pairDrill();
  const a = await drill.make({});
  const b = await drill.make({});
  assert.equal(b.pair.first, a);
  const again = await P.pairOf({ avoid: new Set([a.sig, b.sig]), random: rng(9) });
  assert.ok(![a.sig, b.sig].includes(again[0].sig));
  await assert.rejects(P.pairOf({ signal: AbortSignal.abort() }), /cancelled/);
});

test("a flop that rests is never one of the two, in any suits: another kind of hand comes instead", async () => {
  const random = rng(31);
  const past = [];
  const key = (b) => b.slice(0, 3).map((c) => c >> 2).sort().join();
  const had = [];
  let none = 0;
  for (let k = 0; k < 40; k++) {
    const two = await P.pairOf({ random, flops: past }).catch(() => null);
    if (!two) { none++; continue; }
    for (const d of two) {
      assert.ok(!had.includes(key(d.board)) || key(two[0].board) === key(two[1].board), `${d.flop} again`);
      past.push(d.flop);
    }
    had.push(...two.map((d) => key(d.board)));
  }
  assert.ok(none < 20, `${none} of 40 times there was none left`);
});
