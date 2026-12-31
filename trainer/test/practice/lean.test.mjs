// Whoever always bets the flop scores well without looking at a card (habits.mjs). Simulated players on spots dealt as Practice deals them: who always bets or
// always checks is told so and praised nowhere, who plays like the solver is told nothing, and no grade is another one than before.
// node --test trainer/test/practice/lean.test.mjs
import test, { after } from "node:test";
import assert from "node:assert/strict";
globalThis.pokeyAllSpots = false;
const { rng } = await import("../core/shim.mjs");
const real = Math.random;
Math.random = rng(21);
const { load, stop } = await import("../tutor/app.mjs");
const [D, M, L, K, S, N] = await Promise.all(["drills", "model", "lean", "leaks", "skills", "coach-notes"].map((f) => load(f + ".js")));
after(stop);
await D.flopsIn;
const deals = [];
for (let i = 0; i < 260; i++) deals.push(await D.drill("cbet-ip").make({ level: 1 + (i % 3), avoid: new Set(deals.slice(-200).map((d) => d.sig)), flops: deals.slice(-8).map((d) => d.flop) }));
Math.random = real;
const r = rng(4);
const up = (d) => d.acts.map((_, i) => i).filter((i) => d.acts[i].t !== "x");
const mix = (d) => { let t = r(); const i = d.freq.findIndex((f) => (t -= f) < 0); return i < 0 ? 0 : i; };
const players = {
  bets: (d) => up(d)[Math.floor(r() * up(d).length)], checks: (d) => d.acts.findIndex((a) => a.t === "x"), mixes: mix,
  best: (d) => d.freq.indexOf(Math.max(...d.freq)), slips: (d) => (r() < 0.15 ? Math.floor(r() * d.acts.length) : mix(d)),
};
/** A run of n spots by such a player: [{d, i, g, a}]. */
const run = (who, n, from = Math.floor(r() * deals.length)) => Array.from({ length: n }, (_, k) => { const d = deals[(from + k) % deals.length]; const i = players[who](d); return { d, i, g: M.grade(d, i), a: { ...M.attempt(d, i), t: 1e12 + k * 1e4 } }; });
const sessions = (l) => [{ id: "x", start: 1e12, drill: "cbet-ip", mode: "drill", hands: l.map((e) => e.a) }];

test("always betting and always checking are told within thirty hands", () => {
  for (const who of ["bets", "checks"]) {
    let told = 0;
    for (let k = 0; k < 100; k++) {
      const l = L.leanOf(run(who, 30).map((e) => e.a));
      if (l) told++, assert.equal(l.act, who === "bets" ? "bet" : "check");
    }
    assert.ok(told >= 97, `${who}: ${told}`);
    assert.equal(L.leanOf(run(who, 19).map((e) => e.a)), null, "too few hands to say it");
  }
});
test("who plays like the solver, with or without slips, is told nothing, looked at after every hand", () => {
  for (const who of ["mixes", "best", "slips"]) {
    let told = 0;
    for (let k = 0; k < 150; k++) {
      const l = run(who, 60).map((e) => e.a);
      for (let n = 20; n <= 60; n++) if (L.leanOf(l.slice(0, n))) { told++; break; }
    }
    assert.ok(told <= (who === "slips" ? 2 : 0), `${who}: ${told} of 150`); // over many other deals 3 of 1,200 runs with slips are told
  }
});
test("bets without a grade are counted, answers of the app's own doubt and pots with more players are not", () => {
  const l = run("bets", 60, 0).map((e) => e.a);
  assert.ok(run("bets", deals.length, 0).some((e) => e.a.g === "unsure"));
  assert.equal(L.betCount(l).n, 60);
  assert.equal(L.freeOnes(l.map((a) => ({ ...a, hint: 1 }))).length + L.freeOnes(l.map((a) => ({ ...a, np: 3 }))).length + L.freeOnes(l.map((a) => ({ ...a, guess: true }))).length, 0);
  assert.equal(L.freeOnes([{ ...l[0], acts: ["f", "c", "r9"] }, { ...l[0], s: 0 }]).length, 0);
});
test("the words hold the true counts, and say that a score does not show it only when it does not", () => {
  for (const who of ["bets", "checks"]) for (let k = 0; k < 20; k++) {
    const e = run(who, 40);
    const l = L.leanOf(e.map((x) => x.a));
    const s = L.leanSay(l);
    const wrong = e.filter((x) => M.counts(x.g) && x.g.score < 100).length;
    assert.equal(l.wrong, wrong);
    assert.equal(/your score does not show this/.test(s.why), wrong <= 6);
    assert.match(s.count, who === "bets" ? /^You bet all 40 hands\. The solver bets about \d+/ : /^You checked all 40 hands/);
    assert.ok(!/undefined|NaN/.test(Object.values(s).join() + L.leanFact(l) + L.leanWord(l)));
  }
});
test("Progress and the tutor: the lean stands where praise would", () => {
  for (const who of ["bets", "checks", "mixes"]) {
    const e = run(who, 120, 0);
    const a = K.analyse(sessions(e));
    const facts = K.analysisFacts(a).join("\n");
    const every = K.flatten(sessions(e), { all: true });
    const first = S.habits(K.flatten(sessions(e)), every).find((x) => x.street === 1).first;
    const lean = L.leanIn(every);
    const back = N.review(e, lean);
    const run1 = N.runFacts(e, back, lean)[0].join("\n");
    if (who === "mixes") {
      assert.equal(a.lean, null);
      assert.equal(first.off, null);
      assert.ok(!/do not praise/.test(facts + run1) && back.well.length > 0);
    } else {
      assert.ok(a.lean && first.off === (who === "bets" ? "raise" : "check") && first.dir === 1);
      assert.match(facts, /do not praise the score/);
      assert.match(run1, /do not praise the score/);
      assert.ok(!/No bet yet after the flop.*Close enough to the solver/.test(facts) && !/No weakness stands out/.test(facts));
      assert.deepEqual(back.well, []);
    }
  }
});
test("a player who stops always betting is no longer told so", () => {
  assert.equal(L.leanOf([...run("bets", 200, 0), ...run("mixes", 60, 0)].map((e) => e.a)), null);
});
test("the flop bet drill brings hands where a bet, and where a check, is wrong: enough of both, and different ones", () => {
  const wrong = (d, l) => l.every((i) => { const g = M.grade(d, i); return M.counts(g) && g.score < 100; });
  const [bet, check] = [deals.filter((d) => wrong(d, up(d))), deals.filter((d) => wrong(d, [d.acts.findIndex((a) => a.t === "x")]))];
  console.log(`      a bet is wrong in ${bet.length} of ${deals.length}, a check in ${check.length}`);
  assert.ok(bet.length >= 0.1 * deals.length && check.length >= 0.12 * deals.length);
  console.log(`      different ones among them: ${new Set(bet.map((d) => d.sig)).size} and ${new Set(check.map((d) => d.sig)).size}`);
  assert.ok(new Set(bet.map((d) => d.sig)).size >= 0.8 * bet.length);
  assert.ok(deals.every((d) => d.drill === "cbet-ip" && d.street === 1 && !(d.toCall > 0) && !d.acts.some((_, i) => M.doubtful(d, i))));
});

test("never betting the turn is told, though the solver bets only one hand in four there", () => {
  const turn = (n, a) => Array.from({ length: n }, (_, i) => ({ s: 2, k: "f:x:1|0", acts: ["x", "b5"], f: i % 4 ? [100, 0] : [4, 96], a: a(i), g: "best", d: "turn-probe" }));
  const l = L.leanOf(turn(60, () => 0));
  assert.deepEqual([l.act, l.did, l.solver, l.street], ["check", 60, 46, 2]);
  assert.equal(L.leanOf(turn(60, (i) => +!(i % 4))), null, "the solver's own play");
  assert.equal(L.leanOf(turn(60, (i) => +!(i % 8))), null, "too few bets, but not hardly any");
});
test("folds by seat: told from twelve hands each, and called wrong only when that is clear", () => {
  const rows = (seat, n, a, f = 50) => Array.from({ length: n }, (_, i) => ({ seat, a: { acts: ["f", "c", "r9"], f: [f, 100 - f, 0], a: a(i) } }));
  const half = (i) => i % 2;
  assert.deepEqual(L.foldsBySeat([...rows("UTG", 20, half), ...rows("BTN", 11, half)]), [], "one seat alone compares nothing");
  const l = L.foldsBySeat([...rows("UTG", 20, half), ...rows("BTN", 20, () => 0), ...rows("CO", 20, () => 1), ...rows("HJ", 5, half)]);
  assert.deepEqual(l.map((x) => [x.seat, x.n, x.folds, x.solver, x.off]), [["UTG", 20, 10, 10, null], ["CO", 20, 0, 10, "stay"], ["BTN", 20, 20, 10, "fold"]]);
  assert.equal(L.seatsSum(l), "You fold too much against BTN. You fold too little against CO.");
  assert.equal(L.seatsSum(["UTG", "HJ", "BTN"].map((seat) => ({ seat, off: "fold" }))), "You fold too much against UTG, HJ and BTN.");
  assert.match(L.seatsSum(l.slice(0, 1)), /none of these seats/);
});

test("the habit of one run names the hands where it was wrong, and nothing where it was not", () => {
  const a = (x, g = "best", s = 1) => ({ s, acts: ["x", "b2"], a: x, f: g === "best" ? (x ? [10, 90] : [90, 10]) : x ? [95, 5] : [5, 95], g, l: g === "best" ? 0 : 0.3 });
  const l = [a(1), a(1, "mistake"), a(1), a(1, "inaccuracy"), a(1)];
  const x = L.habitOf(l);
  assert.deepEqual([x.act, x.n, x.did, x.better, [...x.at].sort()], ["bet", 5, 5, "check", [1, 3]]);
  assert.equal(L.habitSay(x).head, "You bet every flop; here are the two where checking was better");
  assert.equal(L.habitOf([a(1), a(1), a(1), a(1), a(1)]), null, "always betting where that was right is no fault");
  assert.equal(L.habitOf([a(1, "mistake"), a(0), a(0), a(1, "mistake"), a(0)]), null, "two mistakes are no habit");
  assert.equal(L.habitOf(l.map((y) => ({ ...y, g: "unsure" }))), null, "nothing without a sure answer");
  const c = (g, f) => ({ s: 2, acts: ["f", "c", "r9"], a: 1, f, g, l: 0.5 });
  const y = L.habitOf([c("best", [0, 100, 0]), c("mistake", [100, 0, 0]), c("mistake", [0, 5, 95]), c("best", [0, 90, 10])]);
  assert.equal(L.habitSay(y).head, "You called every time there was a bet on the turn; here are the two where another play was better");
});

test("what to take from a run names no other problem than the habit above it", () => {
  const e = (street, toCall, i, best, loss) => ({ i, g: { grade: loss ? "mistake" : "best", score: loss ? 25 : 100, loss }, a: {}, d: { key: "k", street, toCall, drill: "full-hand", title: "x", pot: 5, board: [], hero: { seat: 0, cards: [0, 1] },
    acts: toCall ? [{ t: "f" }, { t: "c" }, { t: "r", to: 9 }] : [{ t: "x" }, { t: "b", to: 2 }], freq: (toCall ? [0, 1, 2] : [0, 1]).map((k) => +(k === best)) } });
  const run = [e(1, 0, 1, 0, 0.1), e(1, 0, 1, 0, 0.1), e(1, 0, 1, 1, 0), e(2, 2, 1, 0, 9)];
  assert.equal(N.review(run).pattern.id, "facing-c", "left alone the dearest one comes first");
  const p = N.review(run, null, { act: "bet", street: 1, free: true }).pattern;
  assert.deepEqual([p.id, p.n, p.of, p.street], ["first-raise", 2, 3, 1]);
  assert.equal(N.review(run, null, { act: "fold", street: 1, free: false }).pattern, null);
});

test("under a habit the look back tells no idea of its own, and still offers hands on that habit", () => {
  const e = (street, toCall, i, best, loss) => ({ i, g: { grade: loss ? "mistake" : "best", score: loss ? 25 : 100, loss }, a: {}, d: { key: "k", street, toCall, drill: "full-hand", title: "x", pot: 5, board: [], hero: { seat: 0, cards: [0, 1] },
    acts: toCall ? [{ t: "f" }, { t: "c" }, { t: "r", to: 9 }] : [{ t: "x" }, { t: "b", to: 2 }], freq: (toCall ? [0, 1, 2] : [0, 1]).map((k) => +(k === best)) } });
  const run = [e(1, 0, 1, 0, 1), e(1, 0, 1, 0, 1), e(1, 0, 1, 1, 0), e(2, 2, 1, 0, 9)];
  assert.equal(N.review(run).ideas[0].id, "facing-c-f", "left alone the dearest one comes first");
  const r = N.review(run, null, { act: "bet", street: 1, free: true });
  assert.deepEqual([r.ideas, r.both, r.same.id, r.same.n], [[], "", "first-raise", 2]);
  const none = N.review(run, null, { act: "fold", street: 1, free: false });
  assert.deepEqual([none.ideas, none.same], [[], undefined]);
  assert.equal(r.same.most, false, "it is not what cost most here, so that is not said");
  assert.equal(N.review(run.slice(0, 3), null, { act: "bet", street: 1, free: true }).same.most, true);
});
