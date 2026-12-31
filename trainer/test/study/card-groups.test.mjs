// The next cards by kind and the sentence on them, counted again: equity alone on a flop, all rivers solved after two lines of a turn.
// node --test trainer/test/study/card-groups.test.mjs   (SHOW=1 prints)
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { load, stop } from "../tutor/app.mjs";

const [G, C, T, M, P, R, U, X, N, E] = await Promise.all(["card-groups", "cards", "tree", "model", "study-parts", "study-runouts", "turns", "range-score", "flop-notes", "engine"].map((f) => load(`${f}.js`)));
const list = await T.libraryIndex();
after(stop);
const near = (a, b, by, t) => assert.ok(Math.abs(a - b) < by, `${t}: ${a} ${b}`);

/** One card the slow way: every pair of hands dealt. */
function slow(reach, board, c, p) {
  const on = [...board, c];
  const l = reach.map((r) => Array.from(r, (w, i) => [i, w]).filter(([i, w]) => w > 0 && !C.COMBOS[i].some((y) => on.includes(y))).map(([i, w]) => [i, w, X.kindOn(C.COMBOS[i], on)]));
  let all = 0;
  const very = [0, 0], strong = [0, 0];
  for (const [i, w, k] of l[p]) for (const [j, x, q] of l[1 - p]) {
    if (C.COMBOS[i].some((y) => C.COMBOS[j].includes(y))) continue;
    all += w * x;
    [k, q].forEach((z, n) => { if (["big", "set", "two"].includes(z)) very[n] += w * x; if (["big", "set", "two", "over", "top"].includes(z)) strong[n] += w * x; });
  }
  return { w: all, very: very.map((x) => x / all), strong: strong.map((x) => x / all) };
}

test("cards by kind and the sentence on them are what the solutions show", async () => {
  const seen = {};
  for (const [id, flopLine, turn] of [["btn-bb-Kh8s7s", [0, 0], "2h"], ["utg-bb-Jh7s4s", [0, 0], "Qd"]]) {
    const x = list.find((y) => y.id === id);
    const names = x.seats.map((s) => M.seatsOf(x)[s]);
    const tree = await T.openFlop(id);
    const flop = await tree.node([0]);
    const spots = [{ v: flop, reach: flop.reach, plays: null }];
    const t = await tree.node([...flopLine, turn]);
    await tree.node([...flopLine, turn, 0]);
    spots.push({ v: t, reach: t.reach, plays: null });
    const steps = [...flopLine, turn, 0, 0];
    const last = await tree.node(steps.slice(0, -1));
    const reach = P.reachAfter(last, 0);
    const job = R.runoutJob(tree, steps, t.board, t.reach);
    await job.run();
    assert.equal(job.todo().length, 0);
    for (const p of [0, 1]) {
      const plays = new Map();
      for (const c of tree.deck(t.board)) plays.set(c, await job.figures(c, p));
      spots.push({ v: t, reach, plays, only: p });
      if (p === 0) spots.push({ v: t, reach, plays: new Map([...plays].slice(0, 20)), only: p, part: true });
    }
    for (const { v, reach: r, plays, only, part } of spots) for (const p of only === undefined ? [0, 1] : [only]) {
      const shifts = await P.cardShifts(r, v.board, () => true);
      const d = await G.cardFigures({ reach: r, board: v.board, shifts, p, plays });
      assert.equal(d.cards.length, 52 - v.board.length);
      assert.equal(d.solved, !!plays && !part);
      for (const o of d.cards.filter((_, i) => i % 17 === 3)) {
        const s = slow(r, v.board, o.c, p);
        near(o.w / s.w, 1, 0.001, "weight");
        for (const f of ["very", "strong"]) for (const i of [0, 1]) near(o[f][i], s[f][i], 0.002, f);
      }
      const l = G.groupCards(d);
      near(l.reduce((a, g) => a + g.share, 0), 1, 1e-6, "all cards are in a group");
      assert.equal(l.reduce((a, g) => a + g.cards.length, 0), d.cards.length);
      const avg = (m, f, w = (y) => y.w) => m.reduce((a, y) => a + w(y) * f(y), 0) / m.reduce((a, y) => a + w(y), 0);
      const of = (id2, inside) => d.cards.filter((y) => (U.cardKind(y.c, v.board) === id2) === inside);
      const says = G.groupSays(d, { who: names[p], foe: names[1 - p], street: v.board.length === 3 ? "turn" : "river" });
      if (process.env.SHOW) console.log(`${C.prettyAll(v.board)} ${names[p]} ${plays ? (part ? "part" : "play") : "equity"}: [${says.id}] ${says.text} ${says.why || ""} ${says.figures || ""}\n   ${l.map((g) => `${g.name} ${Math.round(g.share * 100)}% up ${(g.up * 100).toFixed(1)} bet ${g.bet === null ? "-" : (g.bet * 100).toFixed(0)} (${g.moves})`).join(" | ")}`);
      seen[says.id] = (seen[says.id] || 0) + 1;
      const whole = `${says.text} ${says.why || ""} ${says.figures || ""}`;
      assert.doesNotMatch(whole, /undefined|NaN|null|\.\.|  \S/);
      assert.equal(["plan", "same", "rare"].includes(says.id), !!plays && !part, "of the plan only when every card is solved");
      const bets = (m) => { const k = m.filter((y) => y.bet !== null); return k.length ? avg(k, (y) => y.bet, (y) => y.w * y.open) : null; };
      if (says.id === "same") for (const g of l) { const [a, b] = [bets(of(g.id, true)), bets(of(g.id, false))]; const k = of(g.id, true).filter((y) => y.bet !== null); const same = k.filter((y) => (y.bet - b) * (a - b) > 0).length; assert.ok(Math.abs(a - b) < (k.length < 3 ? 0.2 : 0.1) || same < 0.75 * k.length, g.id); }
      // "Most" only where no other figure on the screen stands further off; one that does is spoken of.
      const off = (id2) => { const m = of(id2, true); if (["plan", "same"].includes(says.id)) { const [y, z] = [bets(m), bets(of(id2, false))]; return y === null || z === null ? 0 : Math.abs(y - z); } return Math.abs(avg(m, (y) => y.eq) - d.eq); };
      if (says.id !== "rare") { const mine = says.group ? Math.round(off(says.group) * 100) : 0;
        const past = l.filter((g) => g.id !== says.group && off(g.id) >= (["plan", "same"].includes(says.id) ? 0.1 : 0.02) && Math.round(off(g.id) * 100) > mine).sort((y, z) => off(z.id) - off(y.id))[0];
        assert.equal(!!says.other, !!past, whole); assert.equal(/ most\b/.test(says.text), !!says.group && !past, whole); if (past) assert.ok(says.other.toLowerCase().startsWith(past.inside) && says.why.includes(says.other), whole); }
      if (!says.group) continue;
      const [a, b] = [of(says.group, true), of(says.group, false)];
      const up = avg(a, (y) => y.eq) - d.eq;
      if (says.id === "plan") {
        const [m, n] = [bets(a), bets(b)];
        assert.ok(Math.abs(m - n) >= 0.0999 && says.text.includes(`bets ${N.some(m)} there and ${N.some(n)} on the other`), says.text);
        if (/ So \S+ bets more\./.test(says.why)) assert.ok(m > n && up >= 0.02);
        if (/ So \S+ slows down\./.test(says.why)) assert.ok(m < n && up <= -0.02);
        if (/^Still|Still /.test(says.why)) assert.ok((m - n) * up < 0);
        if (/helps neither/.test(says.why)) assert.ok(Math.abs(up) < 0.02 || a.filter((y) => (y.eq - d.eq) * up > 0).length < 0.75 * a.length);
      } else assert.ok(Math.abs(up) >= 0.0199);
      const good = /good for (\S+?)[:,]/.exec(says.why);
      if (good) {
        assert.equal(good[1], up > 0 ? names[p] : names[1 - p]);
        if (says.f) { const i = up > 0 ? 0 : 1; const e = (m) => avg(m, (y) => y[says.f][i]) - avg(m, (y) => y[says.f][1 - i]); assert.ok(e(a) - e(b) >= (says.f === "very" ? 0.03 : 0.04) - 1e-6); 
          const pcs = [0, 1].map((k) => [avg(a, (y) => y[says.f][k]), avg(b, (y) => y[says.f][k])]);
          const m = /: (\S+) has .*? (more|less) often there, (\d+)% against (\d+)% on the other cards, (\S+) (\d+)% against (\d+)%/.exec(says.why);
          const k = m[1] === names[p] ? 0 : 1;
          assert.deepEqual([m[3], m[4], m[6], m[7]].map(Number), [...pcs[k], ...pcs[1 - k]].map((y) => Math.round(y * 100)));
          assert.ok(m[5] !== m[1] && (m[2] === "more") === pcs[k][0] > pcs[k][1] && (m[2] === "more") === (good[1] === m[1])); }
      }
    }
  }
  console.log(seen);
});
