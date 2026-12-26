// The big blind against one raise from UTG, the hijack, the cutoff and the button: every hand against the chart and against what was measured
// (trainer/bb-exact.mjs, web/js/bb-exact.js), at six, seven and eight seats, and the spot against the small blind, where nothing is graded.
//   node --test trainer/test/core/bb-exact.test.mjs
import test, { after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { load, stop } from "../tutor/app.mjs";
import { misfits, LINES, SELDOM } from "../../bb-exact.mjs";
const [E, M, C, W, F, Y, D, S, O, B, H, T] = await Promise.all(["engine.js", "model.js", "cards.js", "preflop-why.js", "defend.js", "why.js", "drills.js", "seats.js", "close-opens.js", "bb-exact.js", "tutor-choices.js", "tutor-facts.js"].map(load));
after(stop);
const file = JSON.parse(fs.readFileSync(new URL("../../web/data/bb-exact.json", import.meta.url)));
const SEATS = { UTG: 0, HJ: 1, CO: 2, BTN: 3 };
const against = (s, n = 6) => [...Array(n - 6 + SEATS[s]).fill("f"), "r2.5", ...Array(4 - SEATS[s]).fill("f")];
const SB = ["f", "f", "f", "f", "r3"];
const K = Object.fromEntries(Array.from({ length: 169 }, (_, k) => [C.className(k), k]));
const at = async (line, hand, n = 6, stack = 100) => {
  const pf = await E.preflop(line, { players: n, stack });
  const d = await W.weigh(M.preflopDecision(pf, line, [...C.COMBOS[C.classCombos(K[hand])[0]]].reverse(), { title: "t", drill: "bb-defend" }), { players: n, stack });
  return { d, pf, own: pf.chart?.[K[hand]] ?? pf.grid[K[hand]] };
};
const i = (d, t) => d.acts.findIndex((a) => a.t === t && !a.allin);
/** Does the 3-bet fall behind the fold or the call by more than that can be off? Worked out from the file alone. */
const behind = (s, h) => {
  const [up, e, call, exact, ce] = file.ups[s][h];
  return -up > Math.max(e, 0.05) || Math.min(call, exact) - up > Math.max(Math.hypot(e, ce), 0.05);
};
const right = (g) => M.counts(g) && g.score === 100;
const wrong = (g) => M.counts(g) && g.score < 100;

test("the list was made for the charts the app has", async () => {
  assert.equal(file.charts, await S.openPrint());
  assert.deepEqual(Object.keys(LINES), Object.keys(SEATS));
  for (const s in SEATS) {
    const pf = await E.chartPreflop(against(s), { players: 6 });
    for (const [h, r] of Object.entries(file.marks[s])) [4, 5, 6].forEach((x, j) => assert.ok(Math.abs(r[x] - 100 * pf.grid[K[h]][j]) < 0.6, `${s} ${h}: ${r} ${[...pf.grid[K[h]]]}`));
  }
  assert.equal(typeof misfits, "function");
  for (const s in SEATS) {
    const pf = await E.chartPreflop(against(s), { players: 6 });
    const j = pf.acts.findIndex((a) => a.t === "r" && !a.allin);
    assert.equal(pf.acts[j].to, 10);
    for (const h in K) {
      const [x, u] = [pf.grid[K[h]][j], file.ups[s][h]];
      assert.equal(u[5] < 10, x < SELDOM, `${s} ${h}: 3-bet ${x}`);
      assert.ok(Math.abs(u[5] - 100 * x) <= 0.1 && u[1] > 0 && u[4] > 0, `${s} ${h}`);
      if (file.marks[s][h]) assert.deepEqual([u[3], u[4], u[2]], file.marks[s][h].slice(1, 4), `${s} ${h}: one value of the call`);
    }
  }
});

test("every hand is graded by what a call was measured to earn over a fold, and no close one is ever wrong", async () => {
  let clear = 0;
  for (const s in SEATS) for (const h in K) {
    const { d, own } = await at(against(s), h);
    const [fold, call, up] = ["f", "c", "r"].map((t) => M.grade(d, i(d, t)));
    const name = `${s} ${h}`;
    const r = file.marks[s][h];
    const main = own[2] > own[0] && own[2] > own[1] ? "raise" : own[1] > own[0] ? "call" : "fold";
    assert.ok(!d.unsure, `${name} has an answer`);
    if (!r) { assert.ok(own[0] >= 0.795 || main === "raise", `${name} was left out as a fold`); assert.ok(!d.freq.words && !O.openOf(d)); continue; }
    const [mark, value, error, , , , , note] = r;
    if (main === "raise" && behind(s, h)) continue; // a test of its own below
    if (main === "raise") {
      assert.equal(M.kindOf(d.acts[M.mainOf(d)]), "raise", name);
      assert.ok(right(up) && !d.freq.words && !O.openOf(d), name);
      if (own[1] >= 0.15) assert.equal(right(call), d.worth[i(d, "r")] - d.worth[i(d, "c")] <= 0.5, `${name}: a call the chart makes too is judged against the 3-bet by the rougher count alone`);
      if (mark === "call") assert.ok(wrong(fold) && fold.loss === null, `${name}: a fold gives up the call at least`);
      continue;
    }
    const tie = mark === "close" || !!note;
    const side = mark === "close" || note === "either" ? main : mark;
    assert.equal(M.kindOf(d.acts[M.mainOf(d)]), side, `${name}: the play to learn`);
    const [mine, other] = side === "call" ? [call, fold] : [fold, call];
    assert.ok(right(mine) && mine.grade === "best", `${name}: ${side} is best`);
    if (tie) assert.ok(!wrong(other), `${name}: the other one is never wrong`);
    else {
      clear++;
      assert.ok(wrong(other) && Math.abs(other.loss - Math.abs(value)) < 1e-9 && Math.abs(value) > Math.max(error, 0.05) && value > 0 === (side === "call"), `${name}: ${other.grade} ${other.loss} ${r}`);
    }
    // The 3-bet: a seldom one and one that falls behind have tests of their own below; else what it was before, by its share and by the rougher count.
    const j = i(d, "r");
    if (file.ups[s][h][5] < 10 || behind(s, h)) continue;
    const raw = own[j] >= Math.max(...own) - 1e-6 ? "best" : own[j] >= 0.15 ? "good" : own[j] >= 0.04 ? "inaccuracy" : "mistake";
    const known = F.judged(d, j);
    assert.equal(up.grade, known && raw !== "best" ? (known.fine ? "good" : known.loss <= 2 * known.slack ? "inaccuracy" : "mistake") : raw, `${name}: the 3-bet`);
    assert.ok(up.loss === null && !up.tied && Math.abs(d.freq[j] - own[j]) < 1e-9, `${name}: a 3-bet has no verdict from the list`);
  }
  assert.ok(clear > 200, `${clear}`);
});

test("AA to QQ and AKs are 3-bets, and calling them is judged as the chart alone would", async () => {
  for (const s in SEATS) for (const h of ["AA", "KK", "QQ", "AKs"]) {
    const { d, own } = await at(against(s), h);
    assert.equal(M.kindOf(d.acts[M.mainOf(d)]), "raise", `${s} ${h}`);
    assert.ok(wrong(M.grade(d, i(d, "f"))));
    const known = F.judged(d, i(d, "c"));
    if (known) assert.equal(known.fine, d.worth[i(d, "r")] - d.worth[i(d, "c")] <= 0.5, `${s} ${h}: only the 3-bet can make the call wrong`);
  }
});

test("98s against UTG: a call, a fold is a mistake, and the words say why and on what it depends", async () => {
  const { d } = await at(against("UTG"), "98s");
  const [f, c, r] = ["f", "c", "r"].map((t) => i(d, t));
  assert.equal(M.mainOf(d), c);
  assert.equal(M.grade(d, c).grade, "best");
  assert.equal(M.labelOf(M.grade(d, f)), "Mistake");
  assert.equal(M.grade(d, f).loss, file.marks.UTG["98s"][1]);
  assert.equal(M.labelOf(M.grade(d, r)), "Not sure");
  assert.deepEqual([...d.freq.words], ["", "better", "not sure"]);
  await D.rangeEquity(d);
  await W.meetPre(d);
  const said = Y.why(d, f).plain.text;
  assert.match(said, /^Folding is a mistake here\./);
  assert.match(said, /the call only pays if you play well after the flop\./);
  assert.match(said, /Our chart folds this 60% of the time, but a more exact check found the call better\./);
  assert.doesNotMatch(Y.why(d, c).plain.text, /mistake|100%/);
  const numbers = F.worthWords(d, f);
  assert.match(numbers, /0\.26 bb more than folding, give or take 0\.15 bb\. That takes good play after the flop for granted\. .*only about 0\.03 bb/);
  assert.match((await H.sideBySide(d, f, c)).verdict, /Calling is worth about 0\.26 bb more than folding/);
  assert.match(T.openFact(O.openOf(d)), /a 3-bet was only counted roughly/);
});

test("a 3-bet the chart seldom makes is a mistake where it falls behind by more than that can be off, and else nobody says", async () => {
  const n = { wrong: 0, unsure: 0 };
  for (const s in SEATS) for (const h in file.ups[s]) {
    if (file.ups[s][h][5] >= 10) continue;
    const { d, own } = await at(against(s), h);
    const j = i(d, "r");
    const name = `${s} ${h}`;
    const g = M.grade(d, j);
    // Worked out here once more from the file alone.
    const [up, e, call, exact, ce] = file.ups[s][h];
    const c = Math.min(call, exact);
    const wrong = behind(s, h);
    assert.equal(wrong, -up > Math.max(e, 0.05) || c - up > Math.max(Math.sqrt(e ** 2 + ce ** 2), 0.05), name);
    n[wrong ? "wrong" : "unsure"]++;
    assert.ok(own[j] < 0.1 && g.loss === null, name);
    assert.notEqual(M.kindOf(d.acts[M.mainOf(d)]), "raise", name);
    if (wrong) assert.ok(M.counts(g) && g.score < 100 && g.grade !== "blunder", `${name}: ${g.grade}`);
    else assert.ok(!M.counts(g) && M.labelOf(g) === "Not sure", `${name}: ${g.grade}`);
    if ((n.wrong + n.unsure) % 8 === 0) { // the words take a while; test/tutor/pre-claims.mjs can read them all
      await D.rangeEquity(d);
      await W.meetPre(d);
      const [first, ...rest] = Y.why(d, j).plain.text.split(/(?<=\.) /);
      assert.match(first, wrong ? /^Raising is a mistake here\.$/ : /^Our chart (never|seldom) 3-bets this hand, but we could not check a 3-bet well enough to call it wrong\.$/, name);
      assert.ok(rest.length && !/not a 3-bet/.test(rest.join(" ")), name);
    }
    const numbers = F.worthWords(d, j);
    assert.match(numbers, wrong ? /It falls behind by more than that can be off\.$/ : /That is too rough to call it wrong\.$/, name);
    assert.ok(numbers.includes(`give or take ${e.toFixed(2)} bb`) && !/NaN|undefined|null|All three|give up too much/.test(numbers), `${name}: ${numbers}`);
    for (const k of [i(d, "f"), i(d, "c")]) assert.ok(!/All three|gives up too much here\. A 3-bet .* wrong\.$/.test(F.worthWords(d, k)) || M.grade(d, k).score < 100, `${name}: ${F.worthWords(d, k)}`);
    if (d.freq.words) assert.equal(d.freq.words[j], wrong ? "worse" : "not sure", name);
    const v = (await H.sideBySide(d, i(d, "f"), j)).verdict;
    if (/falls behind/.test(v)) assert.ok(-up > e, `${name}: ${v}`);
    // At seven and eight seats, with a table that has folded in front, it is the same spot.
    if (K[h] % 9 === 0) for (const seats of [7, 8]) assert.deepEqual(M.grade((await at(against(s, seats), h, seats)).d, j), g, `${name} at ${seats}`);
  }
  assert.deepEqual(n, { wrong: 312, unsure: 206 });
});

test("a 3-bet the chart makes at least one time in ten is never called wrong for the count, and never right where it falls behind", async () => {
  const hit = [];
  for (const s in SEATS) for (const h in file.ups[s]) {
    if (file.ups[s][h][5] < 10 || !behind(s, h)) continue;
    const { d, pf, own } = await at(against(s), h);
    const [f, c, j] = ["f", "c", "r"].map((t) => i(d, t));
    const name = `${s} ${h}`;
    const g = M.grade(d, j);
    hit.push(name);
    assert.ok(own[j] >= 0.1 && !M.counts(g) && M.labelOf(g) === "Not sure", `${name}: ${g.grade}`);
    // The recommended play is one of the other two, and only a clear mark puts it in the place of a 3-bet.
    const main = M.mainOf(d);
    assert.notEqual(main, j, name);
    if (own[j] >= Math.max(...own)) {
      const r = file.marks[s][h];
      assert.ok(r[0] !== "close" && !r[7], name);
      assert.equal(M.kindOf(d.acts[main]), r[0], name);
      assert.ok(right(M.grade(d, main)) && wrong(M.grade(d, r[0] === "call" ? f : c)), name);
      assert.equal(d.freq.words[j], "not sure");
      assert.equal(d.freq[j], 0, "it has no share as a play to learn");
    } else assert.equal(main, own[c] > own[f] ? c : f, name);
    await D.rangeEquity(d);
    await W.meetPre(d);
    assert.match(Y.why(d, j).plain.text, /^Our chart (mostly 3-bets this hand|3-bets this hand now and then), but by a rough count of our own that falls behind, so we call it neither right nor wrong\./, name);
    assert.match(F.worthWords(d, j), /so we call it neither right nor wrong\.$/, name);
    for (const k of [f, c]) assert.doesNotMatch((await H.sideBySide(d, k, j)).verdict, /is better: a 3-bet|clearly/, name);
    assert.ok(pf.ups[K[h]], `${name}: Study says so too`);
    for (const seats of [7, 8]) assert.deepEqual(M.grade((await at(against(s, seats), h, seats)).d, j), g, `${name} at ${seats}`);
  }
  assert.deepEqual(hit, ["UTG A3o", "UTG 95s", "HJ 32s", "CO 43s", "CO 65s", "BTN 82s"]);
});

test("65s against the cutoff: a call, and it is said what the chart does and on what that rests", async () => {
  const { d } = await at(against("CO"), "65s");
  const [f, c, j] = ["f", "c", "r"].map((t) => i(d, t));
  assert.deepEqual([f, c, j].map((k) => M.labelOf(M.grade(d, k))), ["Mistake", "Best", "Not sure"]);
  await D.rangeEquity(d);
  await W.meetPre(d);
  assert.match(Y.why(d, c).plain.text, /Our chart 3-bets this 62% of the time, but by a rough count of our own a call does better\./);
  assert.equal(O.byCheck(d), "By our own count");
  assert.match(T.openFact(O.openOf(d)), /say that the chart alone would 3-bet/);
});

test("without a clear mark for call against fold a 3-bet that falls behind leaves the whole spot in doubt", () => {
  const raise = { side: "raise", mark: "call" };
  const off = B.sortUp([-0.6, 0.3, 0.2, 0.2, 0.1, 60]);
  assert.ok(off.often && !off.wrong);
  assert.equal(B.sortUp([0.1, 0.3, 0.2, 0.2, 0.1, 60]), null, "not behind: judged as before");
  assert.equal(B.settle(raise, off).side, "call");
  for (const o of [{ ...raise, mark: "close" }, { ...raise, weakly: true }]) assert.equal(B.settle(o, off), o, "stays without a play");
  assert.equal(B.settle(raise, null), raise);
  assert.equal(B.sortBB(["call", 0.2, 0.15, 0.1, 10, 30, 60, "borderline"]).weakly, true);
});
test("such a spot is in doubt from the start, and nothing in it is graded", async () => {
  const { d } = await at(against("CO"), "65s");
  const j = i(d, "r");
  const e = { ...d, unsure: undefined, freq: d.acts.map((_, k) => (k === j ? 0.62 : k === i(d, "c") ? 0.38 : 0)) }; // as if nothing had been put in the place of the chart's row
  assert.ok(B.noPlay(e, j));
  F.doubtSmallBlind(e);
  assert.equal(e.unsure, "3-bet in doubt");
  assert.ok(e.acts.every((_, k) => !M.counts(M.grade(e, k))) && M.doubtful(e));
  await D.rangeEquity(e);
  await W.meetPre(e);
  assert.match(Y.why(e, j).plain?.text || Y.why(e, j).lines.join(" "), /uncertain/);
});

test("another size of 3-bet, another depth and a line with a caller keep the old judgement", async () => {
  const { d } = await at(against("CO"), "65o");
  assert.ok(B.threeBetOf(d, i(d, "r")));
  assert.equal(B.threeBetOf({ ...d, acts: d.acts.map((a) => (a.t === "r" ? { ...a, to: 13 } : a)) }, i(d, "r")), null);
  assert.equal(B.threeBetOf({ ...d, opened: true }, i(d, "r")), null);
  assert.equal(B.threeBetOf(d, i(d, "c")), null);
  for (const [line, stack] of [[["f", "f", "r2.5", "c", "f"], 100], [against("CO"), 50], [SB, 100]]) { const x = (await at(line, "65o", 6, stack)).d; assert.ok(x.acts.every((_, k) => B.threeBetOf(x, k) === null), line.join(" ")); }
});

test("a stored 3-bet keeps its grade, and an old blame that no longer holds is called so", async () => {
  const { d } = await at(against("HJ"), "T9o");
  const a = M.attempt(d, i(d, "r"));
  assert.equal(O.nearWord({ ...a, g: "mistake" }, a.a), "not measured well enough to call wrong");
  assert.equal(O.nearWord(M.attempt((await at(against("CO"), "72o")).d, 2), 2), "");
});

test("the play against the chart is never given a share, and never put on the solver", async () => {
  let turned = 0;
  for (const s in SEATS) for (const h in file.marks[s]) {
    const { d, own } = await at(against(s), h);
    const o = O.openOf(d);
    if (!o?.turned) continue;
    turned++;
    await D.rangeEquity(d);
    await W.meetPre(d);
    for (const j of d.acts.keys()) {
      const w = Y.why(d, j);
      const said = [w.plain?.text, ...w.lines].join(" ");
      assert.doesNotMatch(said, /\b100%|the solver (?:always|never|calls|folds)|every time with/i, `${s} ${h}: ${said}`);
      assert.match(said, o.from ? /Our chart 3-bets this/ : /Our chart (?:call|fold)s this/, `${s} ${h}`);
    }
    assert.ok(o.from ? own[2] > Math.max(own[0], own[1]) : (o.side === "call") !== own[1] > own[0]);
  }
  assert.equal(turned, 19); // 65s against CO, whose 3-bet falls behind, and the 20 named by the check less 96s and 85s against UTG, which stay with the chart as "either"
});

test("96s and 85s against UTG: either", async () => {
  for (const h of ["96s", "85s"]) {
    const { d } = await at(against("UTG"), h);
    assert.equal(M.kindOf(d.acts[M.mainOf(d)]), "fold");
    assert.equal(M.labelOf(M.grade(d, i(d, "c"))), "Close");
  }
});

test("at seven and eight seats, once the extra ones have folded, it is the same answer", async () => {
  for (const s in SEATS) for (const h of ["98s", "KTo", "Q3s", "96s", "22", "AA", "72o", "A9o", "T2s"]) {
    const six = (await at(against(s), h)).d;
    for (const n of [7, 8]) {
      const { d } = await at(against(s, n), h, n);
      assert.deepEqual([...d.freq], [...six.freq], `${s} ${h} ${n}`);
      assert.deepEqual(d.acts.map((_, j) => M.grade(d, j)), six.acts.map((_, j) => M.grade(six, j)), `${s} ${h} ${n}`);
    }
  }
});

test("other sizes, depths and seats are left to the chart", async () => {
  for (const [line, n, stack] of [[["r2", "f", "f", "f", "f"], 6, 100], [["r2.5", "c", "f", "f", "f"], 6, 100], [["f", "r2.5", "f", "f"], 6, 100], [["r2.5", "f", "f", "f", "f", "f"], 7, 100], [against("BTN"), 6, 50]]) {
    const { d } = await at(line, "98s", n, stack);
    assert.equal(B.recordOf(d), null, line.join(" "));
    assert.ok(!d.freq.words);
  }
});

test("against the small blind's raise nothing is graded, and one sentence says why", async () => {
  for (const n of [6, 7, 8]) for (const h of n === 6 ? Object.keys(K) : ["99", "42s", "T8s"]) {
    const { d } = await at([...Array(n - 6).fill("f"), ...SB], h, n);
    d.acts.forEach((_, j) => { const g = M.grade(d, j); assert.ok(!M.counts(g) && M.labelOf(g) === "Uncertain", `${h} ${j}`); });
    if (h === "99" || h === "T8s" || h === "42s") {
      await D.rangeEquity(d);
      await W.meetPre(d);
      assert.match(Y.why(d, 0).plain.text, /Our small blind raises an odd mix of hands, so take the chart as a rough guide\./);
      assert.equal(F.worthWords(d, 0), "");
    }
  }
});
