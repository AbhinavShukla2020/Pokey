// The stored multiway pots and everything read from them.   node --test "trainer/test/multiway/*.test.mjs"
// Runs on the real library in web/data/multi, so it also checks a freshly built one.
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { load, stop } from "../tutor/app.mjs";

const L = await load("multiway-lib.js");
const D = await load("drills.js");
const M = await load("model.js");
const W = await load("why.js");
const C = await load("cards.js");
const Live = await load("multiway-live.js");
const { MULTI_LESSONS } = await load("multiway-lessons.js");
const { LESSONS, PARTS } = await load("lessons.js");
after(stop);
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} against ${b}`);
const ix = await L.multiIndex();

test("every stored pot adds up", async () => {
  assert.ok(ix.length >= 8, "a sample library");
  for (const e of ix) {
    const pot = await L.openPot(e.id);
    assert.equal(pot.streets[0].board, e.board);
    for (const s of pot.streets) for (const x of s.nodes) {
      const v = pot.node(s.k, x.s);
      const at = `${e.id} ${v.key}`;
      assert.ok(v.live.length >= 2 && v.in[v.p], at);
      near(v.eq.reduce((t, y) => t + (y ?? 0), 0), 1, 0.01, `${at} equities`);
      near(v.mix.reduce((t, y) => t + y, 0), 1, 0.01, `${at} mix`);
      near(v.toCall, Math.min(v.stacks[v.p], Math.max(...v.bets) - v.bets[v.p]), 0.011, `${at} price`);
      const mix = v.acts.map(() => 0);
      let tot = 0;
      for (const [c, h] of v.hands) {
        near(h.freq.reduce((t, y) => t + y, 0), 1, 1e-6, `${at} shares of a hand`);
        assert.ok(h.eq === null || (h.eq >= 0 && h.eq <= 1), at);
        const f = v.acts.findIndex((a) => a.t === "f");
        if (f >= 0) near(h.ev[f], 0, 1e-6, `${at} folding is worth nothing`);
        // Nobody can win more than all chips in play or lose more than their own stack.
        assert.ok(h.ev.every((y) => y >= -v.stacks[v.p] - 0.02 && y <= v.pot + v.stacks.reduce((t, z) => t + z, 0)), at);
        const w = v.reach[v.p][c];
        tot += w;
        h.freq.forEach((y, i) => (mix[i] += w * y));
      }
      if (v.odds > 0.02) mix.forEach((y, i) => near(y / tot, v.mix[i], 0.02, `${at} average of the hands`));
      if (x.s.length) {
        const up = pot.node(s.k, x.s.slice(0, -1));
        const a = up.acts[x.s.at(-1)];
        near(v.pot, up.pot + (a.t === "c" ? up.toCall : a.to ? a.to - up.bets[up.p] : 0), 0.011, `${at} pot`);
      }
      assert.ok(v.behind.every((q) => v.in[q] && q !== v.p), at);
    }
  }
});

test("later streets follow a line that was played", async () => {
  for (const e of ix) {
    const pot = await L.openPot(e.id);
    for (const s of pot.streets.slice(1)) {
      const t = pot.trail(s.k, []);
      assert.equal(t.at(-1).card, s.cards.at(-1));
      assert.ok(pot.has(s.from[0], s.from[1].slice(0, -1)), `${e.id} street ${s.k}`);
      const h = L.history(pot, s.k, []);
      assert.ok(h.includes(`Flop ${C.prettyAll(pot.cards)}`) && h.some((y) => /^Turn /.test(y)));
    }
  }
});

test("an answer is wrong only when it costs clearly more than the solution can be off", async () => {
  const d = { street: 1, pot: 10, freq: [0.02, 0.98], ev: [1, 1.5], limits: [0.6, 0.05], acts: [{ t: "x" }, { t: "b", to: 5 }] };
  assert.equal(M.grade(d, 0).score, 100);
  assert.equal(M.grade(d, 0).close, true);
  assert.ok(M.grade({ ...d, limits: [0.3, 0.05] }, 0).score < 60);
  assert.ok(M.grade({ ...d, limits: undefined }, 0).score < 60, "heads-up spots are graded as before");
  assert.ok(L.margin(0.2, 0.05) >= 0.5 - 1e-9 && L.margin(0, 0) === 0.05);
});

for (const x of D.DRILLS.filter((y) => y.multi)) test(`drill ${x.id} deals sound spots`, async () => {
  const seen = new Set();
  let answered = 0;
  for (let i = 0; i < 40; i++) {
    const d = await x.make({ avoid: seen });
    assert.ok(!seen.has(d.sig));
    seen.add(d.sig);
    assert.ok(d.seats.filter((s) => !s.folded).length >= 3, "three players");
    assert.equal(d.seats[d.hero.seat].hero, true);
    const g = d.acts.map((_, k) => M.grade(d, k));
    assert.ok(g.some((y) => y.score === 100));
    g.forEach((y, k) => {
      if (y.score < 100) assert.ok(y.loss > d.limits[k], "wrong only beyond the margin");
      if (d.freq[k] >= 0.15) assert.equal(y.score, 100, `${d.key} calls the solver's own play wrong`);
      const w = W.why(d, k);
      const said = [...w.lines, w.tip, W.hint(d), ...D.rangeSummary(d)].join("\n");
      assert.ok(!/NaN|undefined|null|Infinity/.test(said), said);
    });
    if (g.some((y) => y.score < 100)) answered++;
    const a = JSON.parse(JSON.stringify(M.attempt(d, 0)));
    const again = await D.replay(a);
    assert.deepEqual(again.freq, d.freq);
    assert.equal(again.key, d.key);
    const like = await D.similar(a, {});
    assert.ok(like.multi);
  }
  assert.ok(answered >= 15, `only ${answered} of 40 spots have a wrong answer`);
});

test("lessons: in the course once, and their questions can be answered", async () => {
  assert.equal(new Set(LESSONS.map((l) => l.id)).size, LESSONS.length);
  assert.deepEqual(PARTS.flatMap((p) => p.ids), LESSONS.map((l) => l.id));
  for (const l of MULTI_LESSONS) {
    for (const b of l.body) if (b.live) assert.ok(b.live === "crowd" || b.live === "shared" || Live.MULTI_LIVE[b.live], b.live);
    for (const c of l.checks) if (c.solver) {
      const q = await Live.multiQuestion(c.solver);
      assert.ok(q.good.some(Boolean) && !/NaN|undefined/.test(q.why), q.why);
      console.log(l.id, c.solver.hand, q.why);
    } else assert.ok(c.a[c.ok] && c.why);
    assert.ok(l.drills.some((d) => D.DRILLS.some((x) => x.id === d)), `${l.id} leads to a drill`);
  }
  assert.ok((await Live.versions("btn-sb-bb")).length > 0);
});
