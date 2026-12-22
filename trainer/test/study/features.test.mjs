// What Study works out from a solution: reasons, runouts, one size, quizzes, played hands, ranges. node --test trainer/test/study/features.test.mjs
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { install, stopWorkers } from "../core/shim.mjs";

install();
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
globalThis.document ??= { createElement: () => ({}), documentElement: { dataset: {} }, addEventListener() {} };
globalThis.addEventListener ??= () => {};
globalThis.Node ??= class {};
globalThis.matchMedia ??= () => ({ matches: false, addEventListener() {} });
globalThis.location ??= { hash: "", href: "" };
globalThis.window ??= globalThis;
const at = (f) => import(`../../web/js/${f}.js`);
const [C, T, K, W, R, S, Q, H, P] = await Promise.all(["cards", "tree", "study-kit", "study-why", "study-runouts", "study-simple", "study-quiz", "study-hand", "rangepicker"].map(at));
after(stopWorkers);
const sum = (l) => l.reduce((a, b) => a + b, 0);
const near = (a, b, tol, msg = "") => assert.ok(Math.abs(a - b) <= tol, `${msg} ${a} vs ${b}`);
const range = (t, board) => P.parseRange(t).range.map((w, c) => (C.COMBOS[c].some((x) => board.includes(x)) ? 0 : w));
const spot = (board, more = {}) => {
  const b = C.parse(board);
  return new T.Tree({ board: b, pot: 20, stacks: [60, 60], ranges: [range("22+,A2s+,KTs+,QTs+,ATo+,KJo+", b), range("22+,A8s+,K9s+,QTs+,JTs,T9s,ATo+,KTo+", b)], rake: "none", ...more });
};

test("blockers: what a hand's own cards take out of the other range", () => {
  const foe = new Float32Array(1326);
  const [a, b, c] = ["AsKs", "AhKh", "2c2d"].map((t) => C.combo(...C.parse(t)));
  foe[a] = foe[b] = foe[c] = 1;
  // The part that does something is ace-king; holding the ace of spades removes one of three hands.
  const r = W.partOf([[C.combo(...C.parse("AsQd")), 1]], foe, (x) => (x === c ? 0 : 1));
  near(r.without, 2 / 3, 1e-6);
  near(r.with, 1 / 2, 1e-6);
  assert.equal(r.list.length, 1);
});
test("reasons add up and agree with the solution", async () => {
  const t = await T.openFlop("btn-bb4-Kd8c5h").catch(() => null);
  const tree = t || spot("Kd8c5h2s7d");
  const steps = t ? [0] : [];
  const v = await tree.node(steps);
  const kk = K.members(154).filter((c) => v.reach[v.player][c] > 0 && v.at(c)).map((c) => [c, v.reach[v.player][c]]);
  const r = await W.reasonsFor(tree, v, steps, kk);
  assert.ok(r.bets.length);
  for (const b of r.bets) {
    near(b.fold.with + b.call.with + b.raise.with, 1, 0.02, "folds, calls and raises");
    assert.match(W.purpose(b), /^For value/);
  }
});
test("suits that look alike share a solution, others do not", () => {
  const all = [0, 1].map(() => new Float32Array(1326).fill(1));
  const like = R.likeSuits(all, C.parse("KsKh7d2c"));
  const s = C.parse("KsKh7d2c").map(C.suit);
  assert.equal(like[s[0]], like[s[1]]);
  assert.equal(new Set(like).size, 3);
  const odd = all.map((r) => r.slice());
  odd[0][C.combo(...C.parse("AsQs"))] = 0;
  assert.equal(new Set(R.likeSuits(odd, C.parse("KsKh7d2c"))).size, 4);
});
test("kinds of cards", () => {
  const b = C.parse("Kd8d5h");
  assert.deepEqual(["Ad", "8c", "As", "2s"].map((c) => R.cardKind(C.parse(c)[0], b)), [0, 1, 2, 3]);
});
test("all rivers are solved in one go and can be stopped", async () => {
  const tree = spot("Kd8c5h2s");
  const v = await tree.node([]);
  const x = v.acts.findIndex((a) => a.t === "x");
  await tree.node([x]);
  const job = R.runoutJob(tree, [x, 0], v.board, v.reach);
  assert.equal(R.runoutJob(tree, [x, 0], v.board, v.reach), job);
  let heard = 0;
  job.hear = () => ++heard === 4 && job.stop();
  await job.run();
  assert.ok(job.todo().length > 0 && !job.running, "stopped");
  job.hear = null;
  await job.run();
  assert.equal(job.error, "");
  assert.equal(job.todo().length, 0);
  const f = await job.figures(job.deck[0], 1);
  near(sum(f.mix), 1, 0.01);
  assert.equal(f.acts[0].t, "x", "the player behind, after a check");
});
test("one size: priced against all sizes, within what can be measured", async () => {
  const tree = spot("Kd8c5h2s7d");
  const v = await tree.node([]);
  assert.ok(S.canSimplify(tree, v));
  const job = S.simpleJob(tree, v, []);
  await job.run();
  assert.equal(job.state, "done", job.error);
  assert.equal(job.rows.length, S.sizesAt(v).length);
  for (const r of job.rows) {
    near(r.ev, job.base.ev, 1.5, "one size is not a different game");
    assert.equal(r.acts.filter((a) => a.t === "b" && !a.allin).length, 1);
    assert.ok(S.spotOf(r, "A vs B, raised pot", ["A", "B"]).river.length === 1);
  }
  assert.ok(S.neverMixing(v) >= 0 && S.neverMixing(v) < 0.5);
  assert.ok(!S.measurable(0.01, 0.001, 0.001, 20) && S.measurable(0.05, 0.001, 0.001, 20));
});
test("a quiz deals hands from the range on screen", async () => {
  const tree = spot("Kd8c5h2s7d");
  const v = await tree.node([]);
  const deal = Q.postDealer(v, ["BB", "BTN"], "BTN vs BB, raised pot", "id|");
  for (let i = 0; i < 60; i++) {
    const d = deal();
    const c = Q.comboOf(d);
    assert.ok(v.reach[0][c] > 0);
    near(sum(d.freq), 1, 1e-6);
    assert.equal(d.hero.seat, 0);
    assert.equal(d.key, "id|");
  }
  assert.equal(Q.preDrill(["f", "f", "f"], 6), "open");
  assert.equal(Q.preDrill(["f", "f", "f", "r2.5", "f"], 6), "bb-defend");
  assert.equal(Q.preDrill(["f", "f", "f", "r2.5", "c"], 6), "squeeze");
  assert.equal(Q.preDrill(["f", "f", "f", "r2.5", "f", "r11"], 6), "vs-3bet");
});
test("drill names of the quiz exist in Practice", async () => {
  const { DRILLS } = await at("drills");
  const ids = new Set((Array.isArray(DRILLS) ? DRILLS : Object.values(DRILLS || {})).map((d) => d.id));
  for (const id of ["open", "bb-defend", "vs-open", "vs-3bet", "vs-4bet", "squeeze", "limpers", "cbet-ip", "cbet-oop", "vs-cbet", "vs-raise", "turn-barrel", "turn-defence", "river-bet", "river-call", "3bet-pots", "4bet-pots"]) assert.ok(ids.has(id), id);
});
test("the key decision is the costliest exact one, else the biggest pot", () => {
  const x = (score, loss, pot, from = "live") => ({ state: "done", from, g: { score, loss }, d: { pot } });
  const l = [x(0, 0.4, 5), x(50, 1.2, 9), x(0, 7, 20, "sampled"), x(100, 0.01, 60)];
  assert.equal(H.keySpot(l), l[1]);
  assert.equal(H.keySpot([l[3], x(100, 0, 3)]), l[3]);
  assert.equal(H.keySpot([l[2]]), null);
});
test("a played hand opens where it was decided", () => {
  const hand = { n: 6, hero: 5, cards: C.parse("AhKd"), stacks: [100, 100, 100, 100, 100, 100] };
  assert.deepEqual(H.studyOpts({ state: "done", street: 1, from: "library", d: {}, n: { d: { key: "play-btn-bb4-Kd8c5h|0.2" } } }, hand), { mode: "flops", id: "btn-bb4-Kd8c5h", steps: [0, 2], k: C.classOf(...hand.cards) });
  assert.equal(H.studyOpts({ state: "done", street: 0, from: "chart", d: { line: ["f"] } }, hand).mode, "preflop");
  assert.equal(H.studyOpts({ state: "done", street: 2, from: "sampled", d: {} }, hand), null);
});
test("the strongest hands make a range of the asked size", async () => {
  const l = await P.byStrength();
  assert.equal(l.length, 169);
  assert.equal(C.className(l[0]), "AA");
  assert.equal(C.className(l[168]), "32o");
  for (const q of [0, 0.1, 0.33, 1]) near(sum(Array.from(P.strongest(l, q))), q * 1326, 0.6);
});
test("filters of the library: choices in a group add up, groups narrow down", () => {
  const f = (b, k) => K.fitsFacets(C.parse(b), k);
  assert.ok(f("Kd8c5h", []) && f("Kd8c5h", ["king", "ace"]) && f("Kd8c5h", ["king", "rainbow"]));
  assert.ok(!f("Kd8c5h", ["king", "monotone"]) && !f("Kd8c5h", ["paired"]) && f("8d8c5h", ["paired"]));
});
