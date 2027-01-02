// What a session at the table taught (js/play-after.js), and the pots a bot leads to (js/play-steer.js).
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { cards as C, load as app, stop } from "../tutor/app.mjs";
import { load } from "./engine.mjs";
import { run } from "./judged.mjs";
after(stop);
const call = await load();
const A = await app("play-after.js");
const S = await app("play-steer.js");
const D = await app("dealer.js");
const M = await app("model.js");
const T = await app("tree.js");
const drill = async (x) => ({ id: x.street ? "late" : "early", name: "N" });

test("the dearest decisions come first, an unknown cost is null, and a few hands prove no habit", async () => {
  const hands = [];
  await run(call, { kind: "mix", judged: true }, { hands: 60, ms: 25, seed: 9, each: (g) => hands.push({ no: hands.length + 1, g, net: 0 }) });
  // Play some of them wrong: the kind of play the solver makes least.
  let made = 0;
  for (const { g } of hands) for (const x of g.notes) if (x.state === "graded" && x.d?.freq?.length && x.i !== undefined && x.street < 2) {
    const i = x.d.freq.reduce((b, f, k) => (f < x.d.freq[b] ? k : b), 0);
    const y = M.grade(x.d, i);
    if (made < 4 && M.counts(y.grade) && M.GRADES[y.grade].score < 50) made++, Object.assign(x, { i, grade: y.grade, loss: y.loss });
  } else if (x.street > 1) x.state = "none";
  assert.ok(made > 1);
  const r = await A.taught(hands, drill);
  assert.ok(r.top.length > 1 && r.top.length <= 3);
  const c = r.top.map((q) => q.cost ?? -1);
  assert.deepEqual(c, [...c].sort((a, b) => b - a));
  assert.ok(r.top.every((q) => q.cost === null || q.cost > 0));
  assert.ok(r.drill.n >= 1 && r.drill.of >= r.drill.n);
  assert.ok(r.drill.n >= 5 || !r.drill.sure);
  assert.match(A.drillSay({ n: 2, of: 3, sure: false }), /prove no habit/);
  assert.deepEqual(await A.taught([], drill), { top: [], drill: null });
});

test("a bot takes the way to a stored pot only with a hand that plays it anyway", async () => {
  const index = await T.libraryIndex();
  const deal = (bb) => {
    const h = D.deal(Array(6).fill(10000), { deck: [...["2c2d", bb, "3c3d", "4c4d", "5c5d", "QsQd"].flatMap((t) => C.parse(t)), ...C.parse("7c8c9cTcJc")] });
    "f f f f c".split(" ").forEach((w) => D.act(h, D.fromToken(h, w)));
    return h;
  };
  const go = (bb, share) => S.steered({ h: deal(bb), hero: 0, plan: { a: 0, b: 0 }, kinds: Array(6).fill("balanced") }, 1, {
    index, bot: async () => "x", guess: async () => false,
    chart: async () => ({ acts: [{ t: "x" }, { t: "r", to: 4.2 }], grid: new Proxy({}, { get: () => [1 - share, share] }) }),
  });
  assert.equal(await go("AhKh", 0.5), "r5.4", "a raise that is good, in the size that is stored");
  assert.equal(await go("AhKh", 0.1), "x", "a hand that checks goes on checking");
  assert.ok(!S.storedNext(deal("AhKh"), index, "x") && S.storedNext(deal("AhKh"), index, "r5.4"));
});

test("mistakes without a price: two of one kind are not shown while there is another kind", async () => {
  const d = (seat, cards) => ({ street: 0, key: seat === "BB" ? "pf|f f f r2.5 f" : "pf|", title: `${seat} before the flop`, board: [], pot: 1.5, toCall: 1, acts: [{ t: "f" }, { t: "r", to: seat === "BB" ? 11 : 2.5 }], freq: [1, 0], ev: null, hero: { seat: 0, cards: C.parse(cards) }, seats: [{ name: seat }] });
  const x = (seat, cards, i = 1) => ({ at: 0, street: 0, state: "graded", grade: "mistake", loss: null, i, did: i ? "r2.5" : "f", d: d(seat, cards) });
  const hands = [x("UTG", "Kc7d"), x("UTG", "Qc7d"), x("UTG", "Jc7d"), x("BB", "AcAd", 0)].map((n, no) => ({ no, net: 0, g: { id: "g" + no, notes: [n] } }));
  const { top } = await A.taught(hands, async (n) => ({ id: n.d.title, name: "N" }));
  assert.deepEqual(top.map((q) => q.r.no), [0, 3, 1]);
  assert.ok(top.every((q) => q.cost === null));
});
