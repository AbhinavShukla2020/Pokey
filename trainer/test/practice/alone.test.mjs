// Before the flop, the kinds whose grades rested on our chart alone have none: small blind first in, blind against blind, other 3-bets, 4-bets, a cold answer to a 3-bet, a table of two, stacks far from 100 bb (bot/eval/PREFLOP-ALONE.md).
// And what is measured or agreed on keeps its grade.   node --test trainer/test/practice/alone.test.mjs
import "../core/own-chart.mjs";
import test, { after } from "node:test";
import assert from "node:assert/strict";
globalThis.pokeyAllSpots = true; // also for who asks for every kind of spot
const { drills: D, load, stop } = await import("../tutor/app.mjs");
const [T, M, S, E, P, W, L, G, R, C, F, Q, K, V, N, B] = await Promise.all(["trust", "model", "seats", "engine", "preflop-why", "why", "leaks", "guessed-answers", "playbot", "cards", "tutor-facts", "lesson-spots", "check", "play-review", "dealer", "bb-exact"].map((f) => load(f + ".js")));
after(stop);
await B.loadBB();
const words = (l) => l.split(" ").filter(Boolean);
const cardsOf = (h) => C.COMBOS[C.COMBOS.findIndex((c) => C.className(C.classOf(...c)) === h)];
const HANDS = ["AA", "AKs", "QQ", "AQo", "77", "KJo", "A5s", "T8s", "K7o", "72o"];
/** The line with the chart's own sizes. */
async function sized(line, opt) {
  const out = [];
  for (const t of line) out.push(t === "R" ? ((a) => (a ? "r" + a.to : "a"))((await E.preflop(out, opt)).acts.find((a) => a.t === "r" && !a.allin)) : t);
  return out;
}
async function decisions(line, { stack = 100, players = 6 } = {}) {
  const opt = S.preOpt(stack, players);
  const l = await sized(line, opt);
  const pf = await S.openingChart(l, opt);
  const out = [];
  if (pf.over || !pf.known) return out;
  for (const h of HANDS) if (pf.grid[C.classOf(...cardsOf(h))]) out.push([h, await P.weigh(M.preflopDecision(pf, l, cardsOf(h)), opt)]);
  return out;
}

test("which decisions are meant", () => {
  const is = (l, kind, n = 6, stack = 100) => assert.equal(T.aloneIn(words(l), n, stack), kind, `${l} at ${n}, ${stack}`);
  for (const l of ["", "f", "f f f", "f f f r2.5 f", "r2.5 f f f f", "f f f r3.5 f"]) is(l, null);
  for (const l of ["r2.5", "f f f r2.5", "f f r2", "r5 f", "f f f a"]) is(l, "one");
  for (const l of ["f f f r4 f", "r5 f f f f", "f f f a f"]) is(l, "big");
  for (const [l, n] of [["", 3], ["f", 4], ["", 5], ["r2.5 f", 3], ["f r2.5 f", 4], ["r2.5 f f f", 5]]) is(l, "few", n);
  is("r2.5", "one", 3);
  for (const [l, n] of [["", 7], ["", 8], ["f", 8], ["r2.5 f f f f f", 7], ["f r2.5 f f f f f", 8]]) is(l, "early", n);
  for (const [l, n] of [["f", 7], ["f f", 8], ["f r2.5 f f f f", 7], ["f f f f f r2.5 f", 8]]) is(l, null, n);
  is("f f f f", "small"); is("f", "small", 3); is("f f f f f f", "small", 8);
  for (const l of ["f f f f c", "f f f f r3", "f f f f r3 r9", "f f f f c r4", "f f f f r3 r9 r22", "f f f f a"]) is(l, "blinds");
  for (const l of ["r2.5 r8 f f f f", "f f f r2.5 f r13", "f f r2.5 r7.5 f f", "f f f r2.5 f r10", "f f f r2.5 r10 f", "f f f R R f"]) is(l, "three");
  globalThis.pokeyThrees = "on";
  try { for (const l of ["f f f r2.5 f r10", "f f f r2.5 r10 f", "f f f R R f"]) is(l, null); } finally { delete globalThis.pokeyThrees; }
  for (const l of ["r2.5 r8", "f f f r2.5 r10"]) is(l, "cold");
  for (const l of ["f f f r2.5 f r10 r24", "r2.5 r8 r20", "f f f r2.5 f r10 r24 a"]) is(l, "four");
  for (const l of ["", "c", "r2.5", "r2.5 r10"]) is(l, "two", 2);
  for (const s of [20, 40, 60, 65, 150, 200]) is("", "depth", 6, s);
  for (const s of [66, 100, 140]) is("", null, 6, s);
  // By seat, small blind first: what the player can win or lose counts.
  is("", null, 6, [100, 100, 100, 250, 100, 30]);
  is("f f f", "depth", 6, [100, 100, 100, 100, 100, 30]);
  is("f f f r2.5 f", "depth", 6, [100, 100, 100, 100, 100, 30]);
});

test("no play of these kinds has a grade, whatever the hand, and the words call nothing right or wrong", async () => {
  const of = (s) => S.linesOf(6).filter((l) => l.spot === s).map((l) => l.line);
  const cases = [
    ["small", [words("f f f f")]], ["blinds", of("bvb").filter((l) => l.length > 4 && !(l.length === 5 && l[4] === "R"))], ["four", of("vs_4bet")],
    ["three", of("vs_3bet")], ["one", ["R", "f f R", "f f f R", "R f"].map(words)], ["big", ["f f f r4 f", "r5 f f f f"].map(words)], ["few", ["", "R f f f"].map(words), { players: 5 }], ["early", ["", "f", "R f f f f f f"].map(words), { players: 8 }], ["cold", ["R R", "f f f R R", "f R f R", "R f f f R"].map(words)],
    ["two", ["", "c", "R", "R R", "c R", "R R R"].map(words), { players: 2 }],
    ...[20, 40, 60, 150, 200].map((stack) => ["depth", ["", "f f f", "f f f R f", "f f f R f R"].map(words), { stack }]),
  ];
  let n = 0;
  for (const [kind, lines, opt] of cases) for (const [at, line] of lines.entries()) for (const [h, d] of await decisions(line, opt)) {
    d.acts.forEach((_, i) => {
      for (const simple of [false, true]) { const g = M.grade(d, i, { simple }); assert.ok(!M.counts(g) && g.alone === kind, `${kind}: ${line.join(" ")} ${h}`); assert.equal(M.labelOf(g), "Not graded"); }
      assert.equal(M.attempt(d, i).g, "unsure");
      n++;
    });
    if (at < 3 && (h === "AQo" || h === "77")) { // the words need equities, which take seconds
      await D.rangeEquity(d);
      const w = W.why(d, 0, {}).plain?.text || "";
      assert.match(w, /rough guide/, `${line.join(" ")} ${h}: ${w}`);
      assert.doesNotMatch(w, /\b(mistake|wrong|is right|too loose|too tight)\b/i);
      assert.match(F.roughness(d), /nothing is graded/);
    }
  }
  assert.ok(n > 900, String(n));
});

const some = async (line, opt) => { let n = 0; for (const [, d] of await decisions(words(line), opt)) n += d.acts.filter((_, i) => M.counts(M.grade(d, i))).length; return n; };
test("first in from every seat but the small blind keeps its grades", async () => {
  for (const l of ["", "f", "f f", "f f f"]) assert.ok((await some(l)) >= 12, l);
  for (const l of ["f f", "f f f f f"]) assert.ok((await some(l, { players: 8 })) >= 12, `8 seats, ${l}`);
});
test("the big blind against one raise keeps its grades", async () => {
  for (const l of ["R f f f f", "f R f f f", "f f R f f", "f f f R f", "f f f r2 f", "f f f r3 f"]) assert.ok((await some(l)) >= 8, `${l}: ${await some(l)}`);
});
test("the measured hands against a 3-bet have no grade and no word of a check now, and theirs again when the switch is turned", async () => {
  const look = async (line, h) => { const l = words(line); return P.weigh(M.preflopDecision(await S.openingChart(l, {}), l, cardsOf(h)), {}); };
  for (const [line, hands] of [["f f f r2.5 f r10", ["AQs", "77", "J7s"]], ["f f f r2.5 r10 f", ["AQs", "77", "97s"]], ["f f r2.5 r7.5 f f", ["AQs", "77", "TT"]]]) for (const h of hands) {
    const d = await look(line, h);
    assert.ok(d.acts.every((_, i) => !M.counts(M.grade(d, i))) && M.aloneOf(d) === "three" && !B.mayDeal(d) && !B.recordOf(d), `${line} ${h}`);
    if (/^(J7s|97s)$/.test(h)) continue; // their row on the chart is another one with the list, and the charts are kept from before
    globalThis.pokeyThrees = "on";
    try { const e = await look(line, h); assert.ok(B.recordOf(e)?.three && e.acts.some((_, i) => M.counts(M.grade(e, i))), `on: ${line} ${h}`); } finally { delete globalThis.pokeyThrees; }
  }
});

test("the drills of such hands are closed and say why; the others deal none of them", async () => {
  for (const [id, kind] of [["blinds", "blinds"], ["vs-4bet", "four"], ["short", "depth"], ["vs-open", "one"], ["big-opens", "big"], ["vs-3bet", "three"]]) {
    const d = D.drill(id);
    assert.equal(d.available, false);
    assert.equal(d.error, T.aloneShut(kind));
    assert.ok(![...D.DRILLS, ...D.byName()].includes(d));
  }
  for (const id of ["open", "bb-defend"]) {
    assert.ok(D.drill(id).available, id);
    for (let k = 0; k < 12; k++) { const d = await D.drill(id).make({ level: 2, avoid: new Set() }); assert.ok(!M.aloneOf(d) && !M.isSeveral(d) && !B.againstSmallBlind(d.line, 6, 100), `${id}: ${d.key}`); }
  }
  const shut = (o) => D.validateSpec({ name: "x", street: "preflop", ...o }).error;
  assert.equal(shut({ spots: ["vs_4bet"] }), T.aloneShut("four"));
  assert.equal(shut({ spots: ["bvb"] }), T.aloneShut("blinds"));
  assert.equal(shut({ spots: ["rfi"], hero: ["SB"] }), T.aloneShut("small"));
  assert.equal(shut({ spots: ["vs_3bet"], hero: ["CO"] }), T.aloneShut("three"));
  assert.equal(shut({ spots: ["vs_3bet"], hero: ["BTN"] }), T.aloneShut("three"));
  assert.equal(shut({ spots: ["vs_open"], hero: ["BTN"] }), T.aloneShut("one"));
  assert.equal(shut({ seats: 8, spots: ["rfi"], hero: ["UTG"] }), T.aloneShut("early"));
  assert.equal(shut({ stacks: [20, 40] }), T.aloneShut("depth"));
  assert.deepEqual(D.validateSpec({ name: "x", street: "preflop", stacks: [100, 40] }).spec.stacks, [100]);
});
test("at seven and eight seats only seats that have grades are dealt (by our own charts most are CO and BTN; TSolver's: standard.test.mjs)", async () => {
  const was = globalThis.pokeyAllSpots;
  try {
    for (const all of [true, false]) for (const seats of [7, 8]) {
      globalThis.pokeyAllSpots = all;
      const d = D.customDrill({ name: "x", street: "preflop", seats, spots: ["rfi"] });
      const seen = new Set();
      for (let k = 0; k < 25; k++) {
        const x = await d.make({ level: 2, avoid: new Set() });
        assert.equal(x.seats.length, seats);
        assert.ok(x.acts.some((_, i) => M.counts(M.grade(x, i))), x.key);
        seen.add(x.seats[x.hero.seat].name);
      }
      assert.ok(seen.size >= 2 && ![...seen].some((s) => ["SB", ...M.SEATS[seats].slice(2, seats - 4)].includes(s)), [...seen].join());
    }
  } finally { globalThis.pokeyAllSpots = was; }
});
test("what an ordinary player is dealt before the flop was graded before and still is", () => {
  for (const n of [6, 7, 8]) for (const l of S.linesOf(n).filter((x) => T.sureLine(x.line, { n }))) assert.ok(T.canGrade(l.line, n) && !T.aloneIn(l.line, n), l.line.join(" "));
});

test("Play: no grade, the reason at the decision, and the session says it once", async () => {
  const play = async (n, acts, hero, did, hole) => {
    const h = N.deal(Array(n).fill(10000), { deck: undefined });
    h.holes[hero] = cardsOf(hole);
    for (const a of acts) N.act(h, a[0] === "r" ? { to: Math.round(100 * a.slice(1)) } : a);
    const g = { h, hero };
    return R.gradePreflop(g, R.note(g, did), E.preflop);
  };
  for (const [n, acts, hero, kind] of [[6, words("f f f f"), 0, "small"], [2, [], 1, "two"], [6, words("f f f f r3 r9"), 0, "blinds"]]) {
    const x = await play(n, acts, hero, "f", "AQo");
    assert.deepEqual([x.state, x.grade, x.alone, M.labelOf(x), x.why], ["graded", "unsure", kind, "Not graded", T.aloneSay(kind)]);
  }
  const x = await play(6, words("f f f"), 5, "r2.5", "AQo");
  assert.ok(M.counts(x.grade) && !x.alone);
  const t = { hands: 30, won: 3, graded: 0, ungraded: 31, rough: 31, by: {}, evLost: 0 };
  assert.match(V.sessionOf(t, null).play, /^None of your decisions could be judged/);
  assert.match(V.leftSay(t), /^31 decisions got no grade\. Before the flop we grade opening raises from any seat but the small blind, and the big blind against one usual raise, .*only a rough guide\.$/);
  assert.match(V.leftSay({ ...t, rough: 0 }), /^31 decisions got no grade\. Turns, rivers and many flops get no grade/);
});

test("Study's chart and the walk through an own hand say it for the stacks too, not only for the line", () => {
  const say = (line, stack, players = 6) => F.roughness({ k: "hand", s: 0, entry: { line: words(line), players, stack } });
  for (const stack of [20, 40, 200, Array(6).fill(40)]) assert.match(say("f f f", stack), /^With stacks much shorter or deeper than 100 big blinds.*nothing is graded here/, `${stack}`);
  for (const stack of [100, undefined, Array(6).fill(100)]) assert.equal(say("f f f", stack), "");
  assert.match(say("", 100, 2), /^At a table of two/);
});

test("old answers of these kinds count for nothing any more, others stay", () => {
  const old = (k, g = "mistake") => ({ t: 1, k, d: "blinds", s: 0, c: [51, 46], b: [], p: "SB", a: 0, acts: ["f", "c1", "r3"], f: [0, 10, 90], g, l: null, pot: 1.5, n: "SB first in" });
  for (const k of ["pf|f f f f", "pf|f f f f c", "pf|f f f r2.5 f r10 r24", "pf|f f f|40", "pf||100|2", "pf|f f f r2.5", "pf|f f f r2.5 f r10", "pf||100|8", "pf||100|5", "pf|f f f r4 f"]) { assert.ok(G.noLonger(old(k)), k); assert.equal(L.flatten([{ hands: [old(k), old(k, "best")] }]).length, 0); }
  for (const k of ["pf|f f", "pf|f f f r2.5 f", "pf|f f|100|8"]) assert.ok(!G.noLonger(old(k)), k);
  const s = [{ start: 1, play: { n: 6, kind: "x", hands: 5 }, hands: [{ ...old("pf|f f f f"), d: "play" }, { ...old("pf|f f"), d: "play" }] }];
  const base = { hands: 5, graded: 2, mistakes: 2, ungraded: 0, evLost: 0, by: { mistake: 2 } };
  for (const clean of [5, 6]) { const t = R.cleaned({ ...base, clean }, s, { n: 6, kind: "x" }); assert.deepEqual([t.graded, t.mistakes, t.ungraded, t.rough], [1, 1, 1, 1]); }
});

test("the starting check and every lesson still ask something that is graded", async () => {
  const { LESSONS } = await load("lessons.js");
  for (const x of [...K.SPOTS, ...LESSONS.filter((l) => l.prove).map((l) => ({ name: l.name, from: l.prove }))]) {
    const pre = x.from.filter((y) => y.line !== undefined);
    if (pre.length) assert.ok(pre.every((y) => T.canGrade(words(y.line), 6)), `${x.name}: ${pre.map((y) => y.line)}`);
    assert.ok(await Q.nextQuestion(x.from, { kinds: {} }), x.name);
  }
});
