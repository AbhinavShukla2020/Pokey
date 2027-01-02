// Pots that are graded only where several solutions agree (agree.js): the grade, the words of Practice, its rule, the paint of costs and the words of Study all go by the same verdict. Held against each other
// for hands of a 3-bet pot and of the 4-bet pot: with the verdicts, without them, on turns and rivers after such a flop, where the verdicts belong to another solve, and in the pots that failed the test.
import "../core/late-on.mjs"; // its subject is graded turns and rivers, also while none are graded
import test, { after } from "node:test";
import assert from "node:assert/strict";
const { cards: C, drills: D, load, model: M, stop } = await import("./app.mjs");
const [G, T, S, K] = await Promise.all(["agree", "tree", "study-say", "study-cost"].map((f) => load(`${f}.js`)));
const { why } = await load("why.js");
const { meetLow } = await load("low-stakes.js");
after(stop);
await D.flopsIn;
await G.agreeIn();
const OPEN = /^Other good preflop ranges could change this answer\. So take it as uncertain\./;
const names = (e) => e.seats.map((s) => M.seatsOf(e)[s]);

/** Every play of some hands at a decision. Returns how many had which kind of answer. */
async function compare(e, tree, steps) {
  const v = await tree.node(steps);
  const n = { graded: 0, split: 0, ranges: 0, other: 0 };
  const top = Math.max(...v.reach[v.player]);
  const hands = [...v.hands.keys()].filter((c) => v.reach[v.player][c] > 0.06 * top).filter((_, x, l) => x % Math.ceil(l.length / 14) === 0);
  const history = [...M.lineSays?.(e.line) || [], `Flop ${C.prettyAll(v.board.slice(0, 3))}`];
  const at = { v, tree, steps, names: names(e), history, title: `${names(e)[v.player]} vs ${names(e)[1 - v.player]}, ${e.pot_type}` };
  const cost = K.costs(v, { sure: true, tree, names: names(e) });
  const later = M.turnDoubt({ street: v.street, view: v }) ? M.TURN_SAYS : M.AGREE_SAY; // a bet by the first player on the turn is the nearer reason on the river
  const gate = K.costGate(v, { sure: true, tree });
  if (v.ungraded === "later") assert.equal((await S.sayRange(at)).mark, later);
  for (const c of hands) {
    const study = await S.sayHand(at, C.CLASS[c], c);
    const d = study.d;
    await meetLow(d);
    for (const i of d.acts.keys()) {
      const g = M.grade(d, i);
      const w = why(d, i);
      const show = `${e.id} ${steps.join(".")} ${C.names(d.hero.cards)} ${M.actLabel(d.acts[i])}: ${g.grade} ${JSON.stringify(g)}\n${w.lines[0]}\n${w.plain?.text}\n${w.tip}\n${cost(c, i).why}`;
      const split = g.split === true;
      n[M.counts(g) ? "graded" : split ? "split" : g.ranges === true ? "ranges" : "other"]++;
      assert.deepEqual([OPEN.test(w.lines[0]), OPEN.test(w.plain.text)], [split, split], show);
      assert.equal(split, M.unagreed(d, i) && !M.offLine(d), show);
      if (split) assert.ok(!M.counts(g) && /^When a solution is not sure of itself/.test(w.tip) && /^Other good preflop ranges/.test(M.unsureSay(g)), show);
      if (g.ranges === true) assert.ok(/other good (?:preflop )?ranges could change that|depends on exactly which hands you both have/i.test(w.plain.text) && /Other good preflop ranges could change that/.test(w.lines[0]), show);
      if (M.counts(g)) assert.ok(!/uncertain/.test(w.lines[0] + w.plain.text), show);
      const x = cost(c, i);
      if (!M.counts(g)) assert.equal(x.step, null, show);
      if ((split || g.ranges === true) && !gate && !/hardly ever makes this play/.test(x.why)) assert.equal(x.why, M.AGREE_SAY, show);
      if (v.ungraded === "later") assert.equal(x.why, later, show);
      if (later === M.TURN_SAYS && !M.offLine(d)) assert.ok(g.led && w.lines[0].startsWith(M.TURN_SAYS) && /^After this turn/.test(w.plain.text), show);
      if (i === M.mainOf(d)) { if (split) assert.equal(study.text, w.plain.text, show); assert.equal(OPEN.test(study.text), split, show); assert.equal(study.uncertain, split || /uncertain|no sure answer/.test(w.plain.text), show); }
    }
  }
  return n;
}
const card = (board, k) => Array.from({ length: 52 }, (_, c) => C.names([c])).filter((x) => !board.includes(x))[k];
const sum = (l) => l.reduce((a, b) => ({ graded: a.graded + b.graded, split: a.split + b.split, ranges: a.ranges + b.ranges, other: a.other + b.other }));
const bare = async (id) => { const t = await T.openFlop(id); return new T.Tree(t.buf); };
const book = JSON.parse((await import("node:fs")).readFileSync(new URL("../../web/data/agree.json", import.meta.url)));

for (const [pot, match] of [["3-bet pot", "btn-bb3"], ["4-bet pot", "co-btn4"]]) {
  const list = D.flops().filter((e) => e.match === match && G.hasAgreed(e.id)).slice(0, 4);
  test(`${pot}, with the verdicts: graded, split and "other ranges" alike everywhere`, async () => {
    const all = [];
    for (const e of list) { const t = await T.openFlop(e.id); assert.ok(t.agreed); for (const s of [[], [0], [1]]) all.push(await compare(e, t, s)); }
    const n = sum(all);
    console.log(pot, JSON.stringify(n));
    assert.ok(n.graded > 200 && n.split > 20 && n.ranges > 5, JSON.stringify(n));
  });
  test(`${pot}, the verdicts not there: nothing speaks of them`, async () => {
    for (const e of list.slice(0, 2)) { const t = await bare(e.id); assert.ok(!t.agreed); for (const s of [[], [1]]) { const n = await compare(e, t, s); assert.ok(n.graded > 20 && !n.split, JSON.stringify(n)); } }
  });
  test(`${pot}, verdicts made from another solve: no grade at all, and the reason is said`, async () => {
    const e = list[0];
    G.useAgreed({ flops: { [e.id]: { ...book.flops[e.id], sum: 1 } } });
    const t = G.withAgreed(await bare(e.id), e.id);
    G.useAgreed(book);
    for (const s of [[], [1]]) { const n = await compare(e, t, s); assert.ok(!n.graded && n.split > 10, JSON.stringify(n)); }
  });
  test(`${pot}, turn and river after such a flop: no grade, and the same reason everywhere`, { timeout: 300000 }, async () => {
    const e = list[1];
    const t = await T.openFlop(e.id);
    // The way the solver goes most often, street by street, to an all-in or a showdown at the latest.
    const s = [];
    for (const k of [3, 30]) {
      for (;;) {
        const v = await t.node(s);
        const i = v.mix.map((x, j) => [["f"].includes(v.acts[j].t) || v.acts[j].allin ? -1 : x, j]).sort((x, y) => y[0] - x[0])[0][1];
        s.push(i);
        if (v.next(i) !== "node") break;
      }
      s.push(card(e.board, k));
      const n = await compare(e, t, s); assert.ok(!n.graded && n.split + n.other > 20 && n.split > 0, `${s} ${JSON.stringify(n)}`); }
    const turn = s.findIndex((x) => typeof x === "string") + 1;
    const v = await t.node(s.slice(0, turn));
    const bet = v.acts.findIndex((x) => x.t === "b");
    const to = [...s.slice(0, turn), bet];
    const call = (await t.node(to)).acts.findIndex((x) => x.t === "c");
    const led = await compare(e, t, [...to, call, card(e.board, 30)]);
    assert.ok(!led.graded && !led.split, `led ${JSON.stringify(led)}`);
  });
}
for (const match of ["btn-bb4", "co-btn3"]) test(`${match}, which failed the test: no verdicts, and nothing speaks of them`, async () => {
  const e = D.flops().find((x) => x.match === match);
  assert.ok(!G.hasAgreed(e.id));
  const t = await T.openFlop(e.id);
  for (const s of [[], [0]]) { const n = await compare(e, t, s); assert.ok(!n.split, JSON.stringify(n)); }
});
