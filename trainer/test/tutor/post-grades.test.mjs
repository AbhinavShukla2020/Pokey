// After the flop the grade, the reason and the figures must tell the same story, and turns and rivers must be solved well enough to grade by.
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { nested } from "../core/shim.mjs";
import * as A from "./app.mjs";
nested.helpers = false;
const { cards: C, model: M, drills: D } = A;
const { because } = await A.load("because.js");
const { Tree } = await A.load("tree.js");
after(A.stop);

/** A check or a bet with a hand in the middle. `ev`: [check, bet a third, bet 75%]. */
const spot = (ev, freq = [0.98, 0.02, 0], pot = 5.5, exploit = 0.005) => ({
  street: 1, board: C.parse("Kd8c5h"), pot, toCall: 0, acts: [{ t: "x" }, { t: "b", to: 1.81 }, { t: "b", to: 4.12 }], ev, freq, exploit,
  seats: [{ name: "BB", stack: 97, bet: 0, hero: true }, { name: "BTN", stack: 97, bet: 0 }], hero: { seat: 0, cards: C.parse("Qh8h") },
  meet: { foe: "BTN", bets: {}, equity: 0.6, need: null, river: false, worse: () => [], better: () => [] },
});
test("a choice the text calls about the same is never graded an inaccuracy", () => {
  let n = 0;
  for (const pot of [2, 2.5, 5.5, 10.5, 23]) for (const exploit of [0, 0.005, 0.009]) for (let gap = 1; gap < 60; gap++) {
    const d = spot([5, Math.round(500 - gap) / 100, 1], undefined, pot, exploit);
    const same = because(d, 1).code === "same";
    const g = M.grade(d, 1);
    assert.equal(same, g.score === 100, `pot ${pot}, ${gap / 100} bb behind, exploit ${exploit}: ${g.grade}, but the text says ${because(d, 1).lead}`);
    assert.equal(/^This is close/.test(D.explain(d, 1)[0]), same, D.explain(d, 1)[0]);
    n += same;
  }
  assert.ok(n > 20);
});
test("another size that is graded good is not called the wrong size", () => {
  for (let gap = 1; gap < 30; gap++) {
    const d = spot([1, 5, Math.round(500 - gap) / 100], [0.02, 0.98, 0]);
    d.meet.bets = { 1: { a: d.acts[1], aim: "value", beats: 0.7, fold: 0.2, risk: 1.81, need: 0.25, eq: 0.6, size: 0.33 }, 2: { a: d.acts[2], aim: "value", beats: 0.5, fold: 0.4, risk: 4.12, need: 0.43, eq: 0.5, size: 0.75 } };
    assert.equal(because(d, 2).code === "size", M.grade(d, 2).score < 100, `${gap / 100} bb behind: ${M.grade(d, 2).grade}, ${because(d, 2).lead}`);
  }
});
test("turns and rivers are solved to half a percent and to 0.15% of the pot", { timeout: 120000 }, async () => {
  const range = (...hands) => { const r = new Float32Array(1326); C.COMBOS.forEach((_, c) => hands.includes(C.className(C.CLASS[c])) && (r[c] = 1)); return r; };
  const ranges = [range("AQs", "KQs", "QJs", "JJ", "TT", "99", "87s", "A5s", "KJs"), range("AKo", "AQo", "KQo", "QQ", "AA", "JTs", "98s", "A4s", "T9s")];
  const turn = await new Tree({ ranges, board: C.parse("Qs6s5d2h"), pot: 23, stacks: [89, 89] }).node([]);
  assert.ok(turn.exploit <= 0.005, `turn ${turn.exploit}`);
  const river = await new Tree({ ranges, board: C.parse("Qs6s5d2hJd"), pot: 23, stacks: [89, 89] }).node([]);
  assert.ok(river.exploit <= 0.0015, `river ${river.exploit}`);
});
test("with three or more players a loss just over what the solution can tell is not called certain", async () => {
  const L = await A.load("multiway-lib.js");
  const MW = await A.load("multiway.js");
  const n = { near: 0, far: 0 };
  for (const e of (await L.multiIndex()).filter((x) => x.live > 2)) {
    const pot = await L.openPot(e.id);
    for (const s of pot.streets) if (s.cards.length > 3) for (const x of s.nodes.slice(0, 6)) {
      const v = pot.node(s.k, x.s)?.priced();
      if (!v || v.doubt === null || v.live.length < 3) continue;
      for (const [c, h] of [...v.hands].slice(0, 300)) {
        if (!MW.sound(v, h)) continue;
        const d = MW.decision(v, [...C.COMBOS[c]].reverse());
        d.acts.forEach((_, i) => {
          const over = (Math.max(...d.ev) - d.ev[i]) / d.limits[i];
          if (!(over > 1)) return;
          const said = MW.why(d, i).lines[0];
          n[over > 2 ? "far" : "near"]++;
          assert.match(said, over > 2 ? /so the gap is real\.$/ : /so the gap is very likely real, though not for certain\.$/, `${over.toFixed(2)} times the limit: ${said}`);
        });
      }
    }
  }
  assert.ok(n.near > 50 && n.far > 50, JSON.stringify(n));
});
