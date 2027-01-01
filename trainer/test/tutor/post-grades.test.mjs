// After the flop the grade, the reason and the figures must tell the same story, and turns and rivers must be solved well enough to grade by.
import "../core/late-on.mjs"; // its subject is every kind of reason, also where no grade is given now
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
    assert.equal(same, g.score === 100 && M.counts(g), `pot ${pot}, ${gap / 100} bb behind, exploit ${exploit}: ${g.grade}, but the text says ${because(d, 1).lead}`);
    assert.equal(/^This is close/.test(D.explain(d, 1)[0]), same, D.explain(d, 1)[0]);
    n += same;
  }
  assert.ok(n > 20);
});
test("after the flop a loss the solution can be off by is neither right nor wrong, in the grade, the text, the record and the card", async () => {
  const { pack, gradeOf, costWords, answered } = await A.load("tutor-spotcard.js");
  const seen = { good: 0, unsure: 0, wrong: 0 };
  const settled = { 2: 0, 3: 0 }; // without a grade, though the solution is surer than that
  for (const [street, exploit] of [[1, 0.0045], [1, 0.02], [2, 0.002], [2, 0.01], [3, 0.0005], [3, 0.0025]]) for (let gap = 1; gap < 160; gap++) {
    const d = { ...spot([5, Math.round(500 - gap) / 100, 1], undefined, 10, exploit), street, view: { exploit, source: "live" }, history: [], key: "k", drill: "x", title: "t" };
    d.board = C.parse(["", "Kd8c5h", "Kd8c5h2s", "Kd8c5h2s3c"][street]);
    const g = M.grade(d, 1);
    const loss = gap / 100 / 10;
    const off = Math.max(M.lateLine(street), [0, 3.5, 7, 7][street] * Math.max(exploit, street === 1 ? 0.005 : 0)); // a flop solved here counts as 0.5% off at least
    if (Math.abs(loss - Math.max(0.005, exploit)) < 1e-9 || Math.abs(loss - Math.max(0.005, off)) < 1e-9) continue; // on the very line rounding decides
    const want = street === 1 && loss < Math.max(0.005, exploit) ? "good" : loss < off ? "unsure" : "wrong";
    const say = `street ${street}, exploit ${exploit}, ${gap / 100} bb behind: ${g.grade}, ${because(d, 1).lead}`;
    assert.equal(g.grade === "unsure" ? "unsure" : g.score === 100 ? "good" : "wrong", want, say);
    assert.equal(because(d, 1).code === "same", want === "good", say);
    // On a turn or river the solution can be off by less than it takes for a mistake. In between other ranges or more bet sizes are the reason, and nothing may call the two close.
    const own = Math.max(street > 1 ? 0.015 : 0.005, [0, 3.5, 7, 7][street] * Math.max(exploit, street === 1 ? 0.005 : 0));
    if (Math.abs(loss - own) < 1e-9) continue;
    const open = want === "unsure" && loss > own;
    assert.equal(/less than this solution can be off/.test(because(d, 1).lead), want === "unsure" && !open, say);
    assert.equal(/Other ranges or more bet sizes could change that, so /.test(because(d, 1).lead), open, say);
    assert.equal(/this close/.test(because(d, 1).tip), want === "unsure" && !open, because(d, 1).tip);
    assert.equal(/^Too close to count/.test(D.explain(d, 1)[0]), want === "unsure" && !open, D.explain(d, 1)[0]);
    assert.equal(/^No grade, because other ranges or more bet sizes/.test(D.explain(d, 1)[0]), open, D.explain(d, 1)[0]);
    assert.equal(M.counts(g), want !== "unsure");
    const card = JSON.parse(JSON.stringify(pack(d)));
    assert.equal(gradeOf(card, 1).grade, g.grade, "the card says the same: " + say);
    if (want === "unsure") assert.match(costWords(card, 1), new RegExp(`${(gap / 100).toFixed(2).replace(".", "\\.")} bb behind, ${open ? "which other ranges or more bet sizes could change" : "less than this solution can be off"}, so this does not count$`));
    for (const a of [M.attempt(d, 1), answered(card, 1)]) assert.deepEqual([a.g, a.off, a.l === null], [g.grade, exploit, want === "unsure"]);
    assert.equal(M.grade(d, 0).score, 100, "the solver's own play stays right");
    seen[want]++;
    if (open) settled[street]++;
  }
  assert.ok(settled[2] > 15 && settled[3] > 15, JSON.stringify(settled));
  assert.ok(Object.values(seen).every((n) => n > 15), JSON.stringify(seen));
});
test("old answers after the flop that cost less than their solution could be off count for nothing", async () => {
  const { noLonger } = await A.load("guessed-answers.js");
  const old = (o) => ({ s: 2, g: "inaccuracy", l: 0.3, pot: 10, k: "x", d: "turn-probe", ...o });
  assert.equal(noLonger(old()), true); // 3% of the pot, by a solve to 0.5%
  assert.equal(noLonger(old({ l: 0.4 })), false);
  assert.equal(noLonger(old({ s: 3 })), false); // rivers were solved to 0.15%
  assert.equal(noLonger(old({ s: 3, l: 0.1 })), true);
  assert.equal(noLonger(old({ l: 0.4, ac: 0.01 })), true); // a device that stopped at 1%
  assert.equal(noLonger(old({ s: 1, l: 0.1 })), true); // flops were solved to 0.5%, and are off by less for it
  for (const o of [{ s: 1 }, { off: 0.002 }, { g: "good" }, { g: "best", l: 0 }, { l: null }, { k: "mw|x" }, { np: 3 }]) assert.equal(noLonger(old(o)), false, JSON.stringify(o));
});
test("another size that is graded good is not called the wrong size", () => {
  for (let gap = 1; gap < 30; gap++) {
    const d = spot([1, 5, Math.round(500 - gap) / 100], [0.02, 0.98, 0]);
    d.meet.bets = { 1: { a: d.acts[1], aim: "value", beats: 0.7, fold: 0.2, risk: 1.81, need: 0.25, eq: 0.6, size: 0.33 }, 2: { a: d.acts[2], aim: "value", beats: 0.5, fold: 0.4, risk: 4.12, need: 0.43, eq: 0.5, size: 0.75 } };
    assert.equal(because(d, 2).code === "size", M.grade(d, 2).score < 100, `${gap / 100} bb behind: ${M.grade(d, 2).grade}, ${because(d, 2).lead}`);
  }
});
test("turns and rivers are solved to 0.2% and to 0.01% of the pot", { timeout: 120000 }, async () => {
  const range = (...hands) => { const r = new Float32Array(1326); C.COMBOS.forEach((_, c) => hands.includes(C.className(C.CLASS[c])) && (r[c] = 1)); return r; };
  const ranges = [range("AQs", "KQs", "QJs", "JJ", "TT", "99", "87s", "A5s", "KJs"), range("AKo", "AQo", "KQo", "QQ", "AA", "JTs", "98s", "A4s", "T9s")];
  const turn = await new Tree({ ranges, board: C.parse("Qs6s5d2h"), pot: 23, stacks: [89, 89] }).node([]);
  assert.ok(turn.exploit <= 0.002, `turn ${turn.exploit}`);
  const river = await new Tree({ ranges, board: C.parse("Qs6s5d2hJd"), pot: 23, stacks: [89, 89] }).node([]);
  assert.ok(river.exploit <= 0.0001, `river ${river.exploit}`);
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
          if (!L.judge(d.ev, d.limits, i).sure) return; // as large as the limit, up to rounding, is not over it
          const said = MW.why(d, i).lines[0];
          n[over > 2 ? "far" : "near"]++;
          assert.match(said, over > 2 ? /so the gap is real\.$/ : /so the gap is very likely real, though not for certain\.$/, `${over.toFixed(2)} times the limit: ${said}`);
        });
      }
    }
  }
  assert.ok(n.near > 50 && n.far > 50, JSON.stringify(n));
});
