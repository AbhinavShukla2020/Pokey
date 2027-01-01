// Before the flop, once somebody limped or called a raise, no answer has a grade: not in Practice, Play, Study, own hands or the tutor (bot/eval/PREFLOP-AGREE.md).   node --test trainer/test/practice/several-in.test.mjs
import test, { after } from "node:test";
import assert from "node:assert/strict";
globalThis.pokeyAllSpots = true; // also for who asks for every kind of spot
const { drills: D, load, stop } = await import("../tutor/app.mjs");
const [T, M, S, E, P, W, L, G, R, C, F, K, Q] = await Promise.all(["trust", "model", "seats", "engine", "preflop-why", "why", "leaks", "guessed-answers", "playbot", "cards", "tutor-facts", "check", "lesson-spots"].map((f) => load(f + ".js")));
after(stop);

test("which decisions are meant", () => {
  const is = (l, n) => T.severalIn(l.split(" ").filter(Boolean), n);
  for (const l of ["c", "c f f", "f f c f f", "r2.5 c", "f f f r2.5 c", "f f r2.5 f c r12", "c f f f f r4", "R c f f"]) assert.ok(is(l), l);
  for (const l of ["", "f f", "f f f r2.5 f", "f f f r2.5 f r10", "f f f f c", "f f f f c r3", "f f f f r3"]) assert.ok(!is(l), l || "first in");
  assert.ok(is("f f c f f f", 8) && !is("f f f f f f c", 8));
});

test("no play has a grade in any such line of the lists, whatever the hand, and the words call nothing right or wrong", async () => {
  let n = 0;
  for (const seats of [6, 8]) for (const l of S.linesOf(seats).filter((x) => ["vs_limp", "squeeze", "vs_iso"].includes(x.spot)).filter((_, i) => seats === 6 || i % 12 === 0)) {
    const line = [];
    for (const t of l.line) line.push(t === "R" ? "r" + (await E.preflop(line, { players: seats })).acts.find((a) => a.t === "r" && !a.allin).to : t);
    const pf = await E.preflop(line, { players: seats });
    for (const h of ["AA", "AKs", "77", "KJo", "T8s", "72o"]) {
      const k = C.CLASS.findIndex ? pf.grid.findIndex((_, i) => C.className(i) === h) : -1;
      if (!pf.grid[k]) continue;
      const d = await P.weigh(M.preflopDecision(pf, line, C.COMBOS[C.COMBOS.findIndex((c) => C.classOf(...c) === k)]));
      d.acts.forEach((_, i) => {
        for (const simple of [false, true]) { const g = M.grade(d, i, { simple }); assert.ok(!M.counts(g) && g.several, `${line.join(" ")} ${h}`); assert.equal(M.labelOf(g), "Not graded"); }
        assert.equal(M.attempt(d, i).g, "unsure");
        n++;
      });
      if (n % 40 < 3) {
        await D.rangeEquity(d);
        const w = W.why(d, 0, {}).plain?.text || "";
        assert.match(w, /rough guide/, w);
        assert.doesNotMatch(w, /\b(mistake|wrong|is right|too loose|too tight)\b/i);
        assert.match(F.roughness(d), /nothing is graded/);
      }
    }
  }
  assert.ok(n > 900, String(n));
});

test("what stays graded: the same seats without a caller", async () => {
  const line = ["f", "f", "f", "r2.5", "f"];
  const pf = await E.preflop(line);
  const d = await P.weigh(M.preflopDecision(pf, line, C.COMBOS[C.COMBOS.findIndex((c) => C.className(C.classOf(...c)) === "AKs")]));
  assert.ok(d.acts.some((_, i) => M.counts(M.grade(d, i))));
});

test("the drills of such hands are closed and say why; a drill of the player's own leaves them out", async () => {
  for (const id of ["limpers", "squeeze", "live-pots"]) {
    const d = D.drill(id);
    assert.equal(d.available, false);
    assert.equal(d.error, T.SEVERAL_SHUT);
    assert.ok(![...D.DRILLS, ...D.byName()].includes(d));
  }
  for (const spots of [["squeeze"], ["vs_limp"], ["squeeze", "vs_limp"]]) assert.equal(D.validateSpec({ name: "x", street: "preflop", spots }).error, T.SEVERAL_SHUT);
  const mine = D.customDrill({ name: "x", street: "preflop", hero: ["BB"] });
  for (let k = 0; k < 25; k++) assert.ok(!T.severalIn((await mine.make({ level: 2, avoid: new Set() })).line));
});

test("old answers of that kind count for nothing any more, others stay", () => {
  const old = (k, g = "mistake") => ({ t: 1, k, d: "limpers", s: 0, c: [51, 46], b: [], p: "BTN", a: 0, acts: ["f", "c1", "r4.5"], f: [0, 10, 90], g, l: null, pot: 2.5, n: "BTN vs UTG limp" });
  for (const k of ["pf|c f f", "pf|r2.5 c f", "pf|f f c f f f|100|8"]) { assert.ok(G.noLonger(old(k))); assert.equal(L.flatten([{ hands: [old(k), old(k, "best")] }]).length, 0); }
  assert.ok(!G.noLonger(old("pf|f f")) && !G.noLonger(old("pf|f f f f c")));
  // A table's totals lose them once.
  const s = [{ start: 1, play: { n: 6, kind: "x", hands: 5 }, hands: [{ ...old("pf|c f f"), d: "play" }, { ...old("pf|f f"), d: "play" }] }];
  const t = R.cleaned({ hands: 5, graded: 2, mistakes: 2, ungraded: 0, evLost: 0, by: { mistake: 2 }, clean: 5 }, s, { n: 6, kind: "x" });
  assert.deepEqual([t.graded, t.mistakes, t.ungraded], [1, 1, 1]);
});

test("the starting check and the lesson on limps still ask something that is graded", async () => {
  for (const x of [...K.SPOTS, { from: (await load("lessons.js")).LESSONS.find((l) => l.drills?.includes("limpers")).prove }]) {
    assert.ok(!x.from.some((y) => y.line !== undefined && T.severalIn(y.line.split(" "))));
    assert.ok(await Q.nextQuestion(x.from, { kinds: {} }), x.name);
  }
});
