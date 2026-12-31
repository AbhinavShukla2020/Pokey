// The paint of "Cost of a mistake" in Study is Practice's own grade and nothing else: a colour only where grade() has one, no price for a bet nobody makes, nothing in pots Practice is not sure of.
// node --test trainer/test/study/cost.test.mjs   (SHOW=1 prints what the page would say)
import test, { after } from "node:test";
import assert from "node:assert/strict";
globalThis.pokeyAllSpots = false;
const { load, stop } = await import("../tutor/app.mjs");
const [D, K, M, S, T] = await Promise.all(["drills", "study-cost", "model", "study-say", "tree"].map((f) => load(`${f}.js`)));
after(stop);
await D.flopsIn;
const names = ["BB", "BTN"], STEP = { best: 0, good: 0, inaccuracy: 1, mistake: 2, blunder: 3 };
const list = D.flops().filter((e) => e.match === "btn-bb" && !e.live && D.sureEntry(e)).filter((_, i) => i % 97 === 0).slice(0, 6);

test("every colour is a grade of Practice, and every grade without a colour has its reason", async () => {
  const n = [0, 0, 0, 0, 0]; let rare = 0;
  for (const e of list) {
    const tree = await T.openFlop(e.id);
    for (const steps of [[], [0], [0, 1], [0, 2]]) {
      const v = await tree.node(steps).catch(() => null);
      if (!v?.hands) continue;
      const at = K.costs(v, { sure: true, tree, names }), top = Math.max(...v.reach[v.player]);
      for (const c of v.hands.keys()) v.acts.forEach((a, i) => {
        if (!(v.reach[v.player][c] > 0)) return;
        const x = at(c, i), g = M.grade(S.postDecision({ v, names, tree, steps }, c), i);
        n[x.step ?? 4]++;
        if (x.step === null) assert.ok(x.why.length > 20);
        else {
          assert.ok(M.counts(g), "a colour without a grade");
          assert.equal(x.step, STEP[g.grade]);
          assert.ok(v.reach[v.player][c] > top * 0.06);
          assert.ok(!x.step || x.loss > 0);
        }
        const often = M.isAggro(a) ? v.acts.reduce((t, b, j) => t + ((M.roughSizes({ street: v.street, view: v }) ? M.isAggro(b) : j === i) ? v.mix[j] : 0), 0) : 1;
        if (often < K.RARELY) assert.equal(x.step, null), rare++;
      });
      if (process.env.SHOW) v.acts.forEach((a, i) => console.log(e.board, steps.join(".") || "-", M.actLabel(a, { pot: v.pot }), (v.mix[i] * 100).toFixed(1), "|", K.costSay(v, i, at, M.actLabel(a, { pot: v.pot })).text));
    }
  }
  console.log("nothing, small, clear, big, not sure:", n.join(" "), "of them for a bet hardly ever made:", rare);
  assert.ok(n.every((x) => x > 0), n.join(" "));
});

test("nothing is priced in a pot Practice is not sure of, after a set strategy, or on a line hardly ever taken", async () => {
  const tree = await T.openFlop(list[0].id), v = await tree.node([]);
  const none = (o, w = v) => { const at = K.costs(w, { names, tree, sure: true, ...o }); for (const c of w.hands.keys()) w.acts.forEach((_, i) => assert.equal(at(c, i).step, null)); };
  none({ sure: false });
  none({ sure: undefined });
  none({ tree: Object.assign(Object.create(tree), { lock: ["x"] }) });
  none({ tree: Object.assign(Object.create(tree), { ungraded: true }) });
  const like = (x) => Object.assign(Object.create(v), x);
  none({}, like({ rare: 0.01 }));
  none({}, like({ hint: true }));
  none({}, like({ street: 3, led: true }));
  // Sizes that have no grade are not offered apart.
  for (const e of list) {
    const t = await T.openFlop(e.id), w = await t.node([0]), l = K.plays(w);
    assert.equal(l.length, M.roughSizes({ street: 1, view: w }) ? new Set(w.acts.map(M.kindOf)).size : w.acts.length);
  }
  assert.ok(D.flops().filter((e) => !D.sureEntry(e)).length > 0);
});

test("a square shows its parts: the dearest first, stripes for what is not sure, words for who cannot see it", () => {
  const c = K.costCell([[1, { step: 3 }], [1, { step: 0 }], [2, { step: null }]]);
  assert.match(c.fill, /^linear-gradient\(90deg, var\(--cost-3\) 0\.0% 25\.0%,var\(--cost-0\) 25\.0% 50\.0%,transparent 50\.0% 100\.0%\), var\(--cost-none\)$/);
  assert.equal(c.title, "costs big 25%, costs nothing 25%, not sure 50%");
  assert.ok(c.pale && !K.costCell([[1, { step: 2 }]]).pale);
  assert.ok(!/cost-[0-3]/.test(K.costCell([[1, { step: null }]]).fill));
});
