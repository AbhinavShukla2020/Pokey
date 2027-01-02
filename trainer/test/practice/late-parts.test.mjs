// Turns and rivers by parts (LATE_PARTS in trust.js): with "off" nothing there has a grade, whoever deals it, and nothing that chooses for the player deals it.   node --test trainer/test/practice/late-parts.test.mjs
import test, { after } from "node:test";
import assert from "node:assert/strict";
const OFF = { turn: "off", open: "off", facing: "off" };
globalThis.pokeyLate = OFF;
globalThis.pokeyAllSpots = false;
const { drills: D, load, stop } = await import("../tutor/app.mjs");
const [T, M, W, L, G, H, K, B, C, X, Y, F, Q, WH, store, P, TF] = await Promise.all(["trust", "model", "why", "leaks", "guessed-answers", "habits", "check", "beginner", "challenge-deal", "mix", "daily", "two-flop", "lesson-spots", "whole-hand", "store", "tutor-plan", "tutor-facts"].map((f) => load(f + ".js")));
await D.flopsIn;
await D.listsIn;
after(stop);
const LATE = ["turn-barrel", "turn-defence", "turn-probe", "turn-again", "how-much", "river-bet", "river-bluff", "river-thin", "river-call", "river-catch"];
const all = async (job) => { globalThis.pokeyAllSpots = true; D.offer(); try { return await job(); } finally { globalThis.pokeyAllSpots = false; D.offer(); } };

test("every part is off until its grades have passed", () => {
  assert.deepEqual({ ...T.LATE_PARTS }, OFF);
  assert.deepEqual([T.partOf(1, true), T.partOf(2, true), T.partOf(2, false), T.partOf(3, false), T.partOf(3, true)], [null, "turnFacing", "turn", "open", "facing"]);
  assert.ok(!T.lateShut(0, true) && !T.lateShut(1, false));
});

test("each part is closed by itself", () => {
  for (const part of Object.keys(OFF)) {
    globalThis.pokeyLate = { turn: "on", open: "on", facing: "on", [part]: "off" };
    assert.deepEqual([[2, true], [2, false], [3, false], [3, true]].filter(([s, f]) => T.lateShut(s, f)).map(([s, f]) => T.partOf(s, f)), { turn: ["turnFacing", "turn"], open: ["open"], facing: ["facing"] }[part]);
    assert.deepEqual(LATE.filter(T.drillShut), LATE.filter((id) => T.drillPart(id).replace("turnFacing", "turn") === part)); // turns facing a bet go with turns here
    assert.match(T.lateBack(), { turn: /checking turns again/, open: /rivers with no bet/, facing: /rivers facing a bet/ }[part]);
  }
  globalThis.pokeyLate = "on";
  assert.equal(T.lateBack(), "");
  globalThis.pokeyLate = OFF;
  assert.match(T.lateBack(), /^We are checking turns and rivers again\. They come back when their grades hold\.$/);
});

test("who keeps to the sure spots is dealt none of them, and the drills say why", () => {
  for (const id of LATE) {
    const d = D.drill(id);
    assert.ok(!T.SURE.has(id), id);
    assert.equal(d.available, false, id);
    assert.equal(d.error, T.lateBack());
    assert.ok(![...D.DRILLS, ...D.byName(), ...D.lateDrills()].includes(d), id);
  }
  assert.ok(!D.DRILLS.some((d) => d.plan?.street.some((s) => s > 1)), "draws and check-raises are on the flop alone");
  assert.ok(["open", "bb-defend", "cbet-ip", "vs-cbet", "vs-raise", "draws"].every((id) => D.DRILLS.some((d) => d.id === id)));
  for (const street of ["turn", "river"]) for (const facing of ["check", "bet", undefined]) {
    const { spec } = D.validateSpec({ name: "x", street, pot: "raised", ...(facing && { facing }) });
    assert.equal(D.sureOf(spec), "none");
    assert.match(D.sureSays("none", spec), /without a grade/);
  }
  assert.notEqual(D.sureOf(D.validateSpec({ name: "x", street: "flop", pot: "raised" }).spec), "none");
});

test("who asks for every kind of spot gets them, clear hands as before, and no play has a grade", { timeout: 300000 }, () => all(async () => {
  let n = 0;
  for (const id of LATE.filter((x) => x !== "how-much" && x !== "river-thin")) { // the first asks for a size, which has no grade either, so it stays closed; the second has only hands solved ahead, which are not here
    const d0 = D.drill(id);
    assert.ok(d0.available, id);
    for (let k = 0; k < 2; k++) {
      const d = await d0.make({ level: 2, avoid: new Set() });
      assert.ok(d.street > 1 && M.isLate(d), id);
      assert.ok(H.lookOf(d).clear, "still chosen by what our own solution says");
      for (let i = 0; i < d.acts.length; i++) for (const simple of [false, true]) {
        const g = M.grade(d, i, { simple });
        assert.ok(!M.counts(g) && g.late && !g.size && !g.anySize && !g.wrongSize, id);
        assert.equal(M.labelOf(g), "Not graded");
      }
      assert.equal(M.attempt(d, 0).g, "unsure");
      assert.ok(!D.isSure(M.attempt(d, 0)));
      await D.rangeEquity(d);
      const w = W.why(d, 0, {}).plain?.text || "";
      assert.match(w, /are being checked again, so nothing is graded here/);
      assert.doesNotMatch(w, /\b(mistake|wrong|is right|too loose|too tight)\b/i);
      assert.match(TF.decisionFacts(d, 0).join(" "), /NO GRADE FOR THIS KIND OF DECISION.*are being checked again/);
      n++;
    }
  }
  assert.equal(D.drill("how-much").available, false);
  assert.equal(n, 16);
}));

test("with the switch on for tests the same kind of hand has its grade, so it is the switch that takes it away", () => all(async () => {
  const d = await D.drill("turn-barrel").make({ level: 2, avoid: new Set() });
  assert.ok(d.acts.every((_, i) => !M.counts(M.grade(d, i))));
  globalThis.pokeyLate = "on";
  try { assert.ok(d.acts.some((_, i) => M.counts(M.grade(d, i, { simple: true })))); } finally { globalThis.pokeyLate = OFF; }
}));

test("old answers count for nothing, neither for nor against; those on the flop and with several players stay", () => {
  const old = (x) => ({ t: 1, k: "btn-bb-Kd8c5h|0.1.1.2s", d: "turn-barrel", s: 2, c: [51, 46], b: [45, 24, 14, 3], p: "BTN", a: 0, acts: ["x", "b5"], f: [0, 100], g: "mistake", l: 1, ac: 0.3, off: 0.001, pot: 10, n: "BTN vs BB, raised pot", ...x });
  const river = { s: 3, b: [45, 24, 14, 3, 7], k: "btn-bb-Kd8c5h|0.1.1.2s.0.0.3h" };
  for (const a of [old({}), old({ acts: ["f", "c5"], d: "turn-defence" }), old(river), old({ ...river, acts: ["f", "c5"] })]) {
    assert.ok(G.noLonger(a) && !D.isSure(a));
    assert.equal(L.flatten([{ hands: [a, { ...a, g: "best", l: 0, a: 1 }] }]).length, 0);
  }
  assert.ok(!G.lateGone(old({ s: 1, b: [45, 24, 14] })) && !G.lateGone(old({ k: "mw|x|y" })) && !G.lateGone(old({ np: 3 })));
});

test("Endless, on Hard too, and today's session: full, and no turn or river", { timeout: 300000 }, async () => {
  for (const hard of [false, true]) {
    store.put("meta", "settings", { ...store.get("meta", "settings"), hardness: hard ? "hard" : "adapts" });
    const mix = X.endlessMix();
    const [stop, avoid, flops] = [new AbortController(), new Set(), []];
    let after = 0;
    for (let k = 0; k < 60; k++) {
      const d = await mix.source({ avoid, flops, signal: stop.signal, fast: true });
      avoid.add(d.sig);
      if (d.flop) flops.push(d.flop);
      if (d.kind === "question" && d.type === "which") assert.ok(!(d.street > 1));
      assert.ok(!(d.street > 1) || d.multi, `${d.drill} ${d.street}`);
      after += d.street > 0;
    }
    assert.ok(after > 20 && after < 52, `${after} of 60 after the flop`);
    stop.abort();
  }
  store.put("meta", "settings", { ...store.get("meta", "settings"), hardness: "adapts" });
  const { todo } = Y.plan(D.profile([], null), [], D.DRILLS, D.ALIKE);
  assert.equal(todo.length, Y.SIZE);
  assert.ok(todo.every((x) => x.t === "ask" || !T.drillShut(x.id)));
  for (let k = 0; k < 400; k++) assert.ok(!T.drillShut(F.flopNow("post", Math.random) || ""));
});

test("3-bet pots do not fill the gap with the same few flops: three a day, and a flop rests until three in four of the others have come", async () => {
  const { MOST, roomFor } = Y;
  const now = Date.now();
  const had = (n) => [{ mode: "endless", hands: Array.from({ length: n }, () => ({ d: "3bet-pots", t: now })) }];
  assert.deepEqual([0, 2, 3, 9].map((n) => roomFor("3bet-pots", had(n), now)), [3, 1, 0, 0]);
  assert.ok(MOST["3bet-pots"].session < 3 && MOST["4bet-pots"].day === 1);
  const flops = [];
  const back = [];
  for (let k = 0; k < 40; k++) {
    const d = await D.drill("3bet-pots").make({ level: 2, avoid: new Set(), flops });
    const name = D.turnName(d.flop.slice(-6)).slice(0, 6);
    const at = flops.map((f) => D.turnName(f.slice(-6)).slice(0, 6)).lastIndexOf(name);
    if (at >= 0) back.push(flops.length - at);
    flops.push(d.flop);
  }
  assert.ok(back.every((n) => n > 15), `a flop was back after ${Math.min(...back)} others`); // five days at three a day, at the very least
});

test("the steps for beginners, the starting check, the challenge and the week's plan have something to ask without them", async () => {
  for (const s of B.STEPS.filter((x) => x.drills)) for (const id of s.drills) assert.ok(T.SURE.has(id), `${s.n} ${id}`);
  for (const step of B.STEPS.slice(1, 3)) {
    const marks = { fold: 0, call: 0, check: 0, raise: 0 };
    for (let k = 0; k < 180; k++) {
      const d = await D.drill(step.drills[k % step.drills.length]).make({ level: 1, clear: step, avoid: new Set() });
      if (B.clearHand(d, step)) marks[M.kindOf(d.acts[M.mainOf(d)])]++;
    }
    const n = Object.values(marks).reduce((a, b) => a + b);
    assert.ok(n > 120 && Math.max(...Object.values(marks)) < 0.65 * n, `${step.n}: ${JSON.stringify(marks)}`); // nobody gets on, ten of twelve right, with one answer to everything
  }
  assert.equal(K.SPOTS.length, 8);
  for (const x of K.SPOTS) {
    const q = await Q.nextQuestion(x.from, { kinds: {} });
    assert.ok(q.d.street < 2 && T.SURE.has(x.drill), x.name);
  }
  assert.ok(!C.hasLate() && Object.values(C.MAKE).every((l) => l.length === 10 && l.every((s) => s === "pre" || s === "flop" || s === "big")));
  assert.ok((await C.dealTen("all", {})).every(({ d }) => d.street < 2));
  const plan = P.makePlan({ analysis: L.analyse([]), sessions: [], drills: new Set(D.DRILLS.map((d) => d.id)), byName: new Set(D.byName().map((d) => d.id)), closers: new Map(), whole: true });
  assert.ok(plan.steps.every((s) => !T.drillShut(s.drill || "") && !(s.kind === "range" && s.street === 2)));
});

test("a hand played out still goes to the river; only the flop has a grade after the flop", { timeout: 300000 }, async () => {
  const seen = { 1: 0, 2: 0, 3: 0 };
  for (let go = 0; go < 60 && seen[3] < 3; go++) {
    const x = await WH.dealWhole();
    while (x.state.decision) {
      const d = x.state.decision;
      if (d.street) seen[d.street]++;
      if (d.street > 1) assert.ok(d.acts.every((_, i) => !M.counts(M.grade(d, i))));
      const calm = d.street ? d.acts.findIndex((a, i) => (a.t === "x" || a.t === "c") && d.view.mix[i] > 0.1) : -1;
      await x.act(calm >= 0 ? calm : M.mainOf(d));
    }
    x.stop();
  }
  assert.ok(seen[1] && seen[2] && seen[3], JSON.stringify(seen));
});
