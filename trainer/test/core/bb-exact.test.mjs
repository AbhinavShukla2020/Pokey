// The big blind against one raise from UTG, the hijack, the cutoff and the button: every hand against the chart and against what was measured
// (trainer/bb-exact.mjs, web/js/bb-exact.js), at six, seven and eight seats, and the spot against the small blind, where nothing is graded.
//   node --test trainer/test/core/bb-exact.test.mjs
import "./own-chart.mjs";
import "./late-on.mjs"; // its subject is the lists, every hand of them
import test, { after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { load, stop } from "../tutor/app.mjs";
import { misfits, LINES, SELDOM, LEAN, readMarks, ofSize } from "../../bb-exact.mjs";
import { famOf } from "../../../bot/eval/ranges-3bb/lib.mjs";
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
/** What the solved pots say of the 3-bet, worked out from the file alone: CONTRACT.md, "3-bets there, judged by solved pots". */
const solved = (s, h) => {
  const p = file.pots[s][h];
  if (!p) return null;
  const [call, called] = [p[6], p[7]];
  const feet = [p.slice(0, 3), p.slice(3, 6)];
  const lost = ([v, f, c], x = 0) => -(v + x) > Math.max(f, 0.05) || call - (v + x) > Math.max(c, 0.05);
  const won = ([v, f, c], x) => v + x > Math.max(f, 0.05) && v + x - call > Math.max(c, 0.05);
  const folds = 0.05 * (4 - called); // 5 points more folds in the place of calls
  return { behind: feet.every((q) => lost(q)), firm: feet.every((q) => lost(q)) && feet.every((q) => lost(q, folds)), leads: feet.every((q) => won(q, 0)), pays: won(feet[0], 0), ahead: [0, folds, -folds].every((x) => feet.every((q) => won(q, x))), trail: Math.max(0, call) - Math.max(feet[0][0], feet[1][0]) };
};
/** Is a 3-bet that the chart makes at least one time in ten no longer judged by the chart? `main`: it is what the chart does most. */
const off = (s, h, main) => { const v = solved(s, h); return file.ups[s][h][5] >= 10 && !!v?.behind && (!main || v.firm); };
/** How many seldom 3-bets get which word, how many of them have no solved pot, and the often made ones that fall behind. */
const COUNTED = { // 148, 7 and 363 in all, 95 without a solved pot
  UTG: [{ Mistake: 22, Good: 3, "Not sure": 111 }, 28],
  HJ: [{ Mistake: 49, Good: 0, "Not sure": 84 }, 24],
  CO: [{ Mistake: 34, Good: 4, "Not sure": 92 }, 23],
  BTN: [{ Mistake: 43, Good: 0, "Not sure": 76 }, 20],
};
const OFF = ["BTN 82s"];
const right = (g) => M.counts(g) && g.score === 100;
// The chart makes it, and our own value has the other one more than 0.05 bb ahead: no grade (behind.test.mjs).
const behind = (g, side, value) => g.behind === (side === "call" ? "fold" : "call") && (side === "call" ? -value : value) > 0.05;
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

test("a mark that the few bet sizes behind it could undo is close, and nothing else is changed", () => {
  const read = (f) => fs.readFileSync(new URL(`../../../bot/eval/${f}`, import.meta.url), "utf8");
  assert.deepEqual(file.lean.by, LEAN);
  const gone = {};
  for (const [to, now, was] of [[2.5, file.marks, readMarks(read("bb-live-marks.tsv"))], ...file.sizes.map((z) => [z.to, z.marks, readMarks(ofSize(read("bb-sizes-marks.tsv"), z.to))])]) {
    gone[to] = 0;
    for (const s in SEATS) for (const [h, r] of Object.entries(now[s])) {
      const old = was[s][h]; // + 0: the table has a -0.000
      assert.deepEqual([r[1], r[2]], [old.value + 0, old.error], `${to} ${s} ${h}: the value stays`);
      const rest = old.value - LEAN[famOf(h)];
      const holds = old.mark === "close" || (old.mark === "call" ? rest : -rest) > Math.max(old.error, 0.05);
      assert.equal(r[0], holds ? old.mark : "close", `${to} ${s} ${h}`);
      if (!holds) gone[to]++, assert.equal(r[7], undefined, `${to} ${s} ${h}: no note on a close one`);
    }
  }
  assert.deepEqual(gone, { 2: 7, 2.5: 19, 3: 16 });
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
    if (off(s, h, main === "raise") && main === "raise") continue; // a test of its own below
    if (main === "raise") {
      assert.equal(M.kindOf(d.acts[M.mainOf(d)]), "raise", name);
      assert.ok(right(up) && !d.freq.words && !O.openOf(d), name);
      if (solved(s, h) && !solved(s, h).ahead) assert.ok(right(call), `${name}: no call is wrong for a 3-bet that is not ahead in solved pots`);
      else if (own[1] >= 0.15) assert.equal(right(call), d.worth[i(d, "r")] - d.worth[i(d, "c")] <= 0.5, `${name}: a call the chart makes too is judged against the 3-bet by the rougher count alone`);
      if (mark === "call") assert.ok(wrong(fold) && fold.loss === null, `${name}: a fold gives up the call at least`);
      continue;
    }
    const tie = mark === "close" || !!note;
    const side = mark === "close" || note === "either" ? main : mark;
    assert.equal(M.kindOf(d.acts[M.mainOf(d)]), side, `${name}: the play to learn`);
    const [mine, other] = side === "call" ? [call, fold] : [fold, call];
    assert.ok((right(mine) && mine.grade === "best") || (tie && behind(mine, side, value)), `${name}: ${side} is best`);
    if (tie) assert.ok(!wrong(other), `${name}: the other one is never wrong`);
    else {
      clear++;
      assert.ok(wrong(other) && Math.abs(other.loss - Math.abs(value)) < 1e-9 && Math.abs(value) > Math.max(error, 0.05) && value > 0 === (side === "call"), `${name}: ${other.grade} ${other.loss} ${r}`);
    }
    // The 3-bet: a seldom one and one that falls behind have tests of their own below; else the chart makes it, and no rough count calls it wrong.
    const j = i(d, "r");
    if (file.ups[s][h][5] < 10 || off(s, h, false)) continue;
    assert.equal(up.grade, own[j] >= Math.max(...own) - 1e-6 ? "best" : "good", `${name}: the 3-bet, which the chart makes`);
    assert.ok(up.loss === null && !up.tied && Math.abs(d.freq[j] - own[j]) < 1e-9, `${name}: a 3-bet has no verdict from the list`);
  }
  assert.ok(clear > 200, `${clear}`);
});

test("AA to QQ and AKs are 3-bets, and calling them is judged as the chart alone would", async () => {
  for (const s in SEATS) for (const h of ["AA", "KK", "QQ", "AKs"]) {
    const { d, own } = await at(against(s), h);
    assert.equal(M.kindOf(d.acts[M.mainOf(d)]), "raise", `${s} ${h}`);
    assert.ok(wrong(M.grade(d, i(d, "f"))));
    const known = !solved(s, h) || solved(s, h).ahead ? F.judged(d, i(d, "c")) : null;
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
  assert.match(said, /A call is better here, and that is well checked, even if a chart shows a fold\./);
  assert.doesNotMatch(Y.why(d, c).plain.text, /mistake|100%/);
  const numbers = F.worthWords(d, f);
  assert.match(numbers, /0\.26 bb more than folding, give or take 0\.15 bb\. That takes good play after the flop for granted\. .*only about 0\.03 bb/);
  assert.match((await H.sideBySide(d, f, c)).verdict, /Calling is worth about 0\.26 bb more than folding/);
  assert.match(T.openFact(O.openOf(d)), /this says nothing about a 3-bet/);
});

// One test for each raiser, because each takes minutes; test/run/jobs.mjs spreads them.
for (const s in SEATS) test(`a 3-bet the chart seldom makes: a mistake or good only where solved pots say so on both footings, and else nobody says, against ${s}`, async () => {
  const n = { Mistake: 0, Good: 0, "Not sure": 0 };
  let bare = 0;
  for (const h in file.ups[s]) {
    if (file.ups[s][h][5] >= 10) continue;
    const { d, own } = await at(against(s), h);
    const j = i(d, "r");
    const name = `${s} ${h}`;
    const g = M.grade(d, j);
    const v = solved(s, h);
    const want = v?.behind ? "Mistake" : v?.ahead ? "Good" : "Not sure";
    n[want]++;
    if (!v) bare++;
    assert.ok(own[j] < 0.1 && g.loss === null, name);
    assert.notEqual(M.kindOf(d.acts[M.mainOf(d)]), "raise", name);
    if (want === "Mistake") assert.ok(M.counts(g) && g.score < 100 && g.grade !== "blunder", `${name}: ${g.grade}`);
    else assert.ok(M.counts(g) === (want === "Good") && M.labelOf(g) === want, `${name}: ${g.grade}, not ${want}`);
    if (Object.values(n).reduce((x, y) => x + y) % 8 === 1 || want === "Good") { // the words take a while; test/tutor/pre-claims.mjs can read them all
      await D.rangeEquity(d);
      await W.meetPre(d);
      const settled = ((r) => (r && r[0] !== "close" && !r[7] ? r : null))(file.marks[s][h]); // call against fold is sure: that is said first
      const [first, ...rest] = Y.why(d, j).plain.text.split(/(?<=\.) /);
      assert.match(first, want === "Mistake" ? /^Raising is a (small )?mistake here\.$|^Raising is probably a mistake here\.$/ : want === "Good" ? /^A 3-bet is a good play here too, even if a chart leaves it out\.$/ : settled ? (settled[0] === "call" ? /^Calling is right here\.$/ : /^Folding is right here\.$/) : v ? /^A 3-bet may be fine here too: nothing shows that it is wrong\.$/ : /^How good a 3-bet is here is not known well enough to call it wrong\.$/, name);
      if (settled && want === "Not sure") assert.equal(rest[0], v ? "Nothing shows that a 3-bet is worse, so it does not count." : "How a 3-bet compares is not known well enough, so it does not count.", name);
      assert.ok(rest.length && !/not a 3-bet/.test(rest.join(" ")), name);
    }
    const numbers = F.worthWords(d, j);
    assert.match(numbers, want === "Mistake" ? /It falls behind by more than that can be off\.$/ : want === "Good" ? /It comes out ahead by more than that can be off\.$/ : v?.leads ? /It comes out ahead, but only while the raiser folds about as often as on our charts\.$/ : v ? /That is not enough to call it right or wrong\.$/ : /That count is too rough to call it wrong\.$/, name);
    assert.ok(!/NaN|undefined|null|All three|give up too much/.test(numbers), `${name}: ${numbers}`);
    if (v) { const p = file.pots[s][h]; const over = Math.max(0, p[6]); assert.ok(numbers.includes(`give or take ${p[over ? 2 : 1].toFixed(2)} bb`) && (Math.abs(p[0] - over) < 0.005 || numbers.includes(`a 3-bet is worth about ${Math.abs(p[0] - over).toFixed(2)} bb ${p[0] > over ? "more" : "less"} than a ${over ? "call" : "fold"}`)), `${name}: ${numbers}`); }
    for (const k of [i(d, "f"), i(d, "c")]) assert.ok(!/All three/.test(F.worthWords(d, k)), `${name}: ${F.worthWords(d, k)}`);
    if (d.freq.words) assert.equal(d.freq.words[j], { Mistake: "worse", Good: "good too", "Not sure": "not sure" }[want], name);
    for (const k of ["f", "c"]) { // set beside another play, the 3-bet is behind it only where that is so on both footings
      const said = (await H.sideBySide(d, i(d, k), j)).verdict;
      if (/falls behind/.test(said)) assert.ok(v?.behind, `${name}: ${said}`);
      if (/good play here too/.test(said)) assert.equal(want, "Good", `${name}: ${said}`);
    }
    // At seven and eight seats, with a table that has folded in front, it is the same spot.
    if (K[h] % 9 === 0) for (const seats of [7, 8]) assert.deepEqual(M.grade((await at(against(s, seats), h, seats)).d, j), g, `${name} at ${seats}`);
  }
  assert.deepEqual([n, bare], COUNTED[s]);
});

test("a 3-bet the chart makes at least one time in ten is never called wrong, and not right where it falls behind", async () => {
  const hit = [];
  for (const s in SEATS) for (const h in file.ups[s]) {
    if (file.ups[s][h][5] < 10) continue;
    const { d, pf, own } = await at(against(s), h);
    const [f, c, j] = ["f", "c", "r"].map((t) => i(d, t));
    const name = `${s} ${h}`;
    const g = M.grade(d, j);
    const chartMain = own[j] >= Math.max(...own) - 1e-9;
    if (!off(s, h, chartMain)) {
      if (chartMain) assert.equal(M.labelOf(g), "Best", `${name}: the 3-bet stays the play to learn`);
      assert.equal(B.threeBetOf(d, j), null, name);
      continue;
    }
    hit.push(name);
    assert.ok(!M.counts(g) && M.labelOf(g) === "Not sure", `${name}: ${g.grade}`);
    const main = M.mainOf(d);
    const r = file.marks[s][h];
    if (chartMain && !(r && r[0] !== "close" && !r[7])) { assert.equal(d.unsure, "3-bet in doubt", name); continue; }
    assert.notEqual(main, j, name);
    if (chartMain) {
      assert.equal(M.kindOf(d.acts[main]), r[0], name);
      assert.ok(right(M.grade(d, main)) && wrong(M.grade(d, r[0] === "call" ? f : c)), name);
      assert.equal(d.freq.words[j], "not sure");
      assert.equal(d.freq[j], 0, "it has no share as a play to learn");
    }
    await D.rangeEquity(d);
    await W.meetPre(d);
    assert.match(Y.why(d, j).plain.text, /^A 3-bet probably earns less here, but that is not sure enough to call it wrong\./, name);
    assert.match(F.worthWords(d, j), /so we do not call it wrong\.$/, name);
    for (const k of [f, c]) assert.doesNotMatch((await H.sideBySide(d, k, j)).verdict, /is better: a 3-bet|clearly/, name);
    assert.ok(pf.ups[K[h]], `${name}: Study says so too`);
    for (const seats of [7, 8]) assert.deepEqual(M.grade((await at(against(s, seats), h, seats)).d, j), g, `${name} at ${seats}`);
  }
  assert.deepEqual(hit, OFF);
});

test("where the 3-bet is the chart's play and is neither ahead nor behind in solved pots, it and the call are both right, and that is said", async () => {
  const level = [];
  for (const s in SEATS) for (const h in file.pots[s]) {
    const { d, own } = await at(against(s), h);
    const [f, c, j] = ["f", "c", "r"].map((t) => i(d, t));
    const [v, r] = [solved(s, h), file.marks[s][h]];
    const say = B.levelOf(d);
    const is = own[j] > Math.max(own[f], own[c]) && !v.ahead && !off(s, h, true) && r?.[0] === "call" && !r[7];
    assert.equal(!!say, is, `${s} ${h}: ${say}`);
    if (!is) continue;
    level.push(`${s} ${h}`);
    assert.match(say, v.behind ? /^A call probably does a little better than a 3-bet here, but that hangs on how often the raiser folds/ : v.leads ? /^A 3-bet probably does a little better than a call here, but that hangs/ : v.pays ? /only if you also play well against a 4-bet/ : /too close to tell apart/, `${s} ${h}`);
    assert.ok(right(M.grade(d, c)) && right(M.grade(d, j)) && !right(M.grade(d, f)), `${s} ${h}`);
    await D.rangeEquity(d);
    await W.meetPre(d);
    for (const k of [c, j]) assert.ok(Y.why(d, k).plain.text.endsWith(say), `${s} ${h}: ${Y.why(d, k).plain.text}`);
    assert.ok(!Y.why(d, f).plain.text.includes(say));
    assert.ok(T.decisionFacts ? T.decisionFacts(d, c).join(" ").includes(say) : true);
  }
  assert.ok(level.includes("CO TT") && level.includes("CO 65s"), level.join(", "));
  assert.equal(B.levelOf((await at(against("CO"), "TT")).d), "A 3-bet and a call are too close to tell apart here, so neither is wrong.");
});

test("65s against the cutoff: the chart's 3-bet is the play to learn again, and the call is not wrong", async () => {
  const { d } = await at(against("CO"), "65s");
  const [f, c, j] = ["f", "c", "r"].map((t) => i(d, t));
  assert.equal(M.mainOf(d), j);
  assert.deepEqual([f, c, j].map((k) => M.labelOf(M.grade(d, k))), ["Mistake", "Good", "Best"]);
  assert.equal(O.openOf(d), null);
});

test("what follows for a hand whose 3-bet is the chart's play, by what the solved pots say", () => {
  const raise = { side: "raise", mark: "call" };
  const rough = [-0.6, 0.3, 0.2, 0.2, 0.1, 60];
  const pot = (v, called = -4) => [v, 0.2, 0.2, v, 0.2, 0.2, 0.3, called, 24];
  const far = B.sortUp(rough, pot(-0.9));
  assert.ok(far.often && far.behind.any && far.firm && !far.wrong && !far.good);
  assert.equal(B.settle(raise, far).side, "call");
  for (const o of [{ ...raise, mark: "close" }, { ...raise, weakly: true }]) assert.equal(B.settle(o, far), o, "stays without a play");
  const near = B.sortUp(rough, pot(-0.1)); // behind, but not with 5 points more folds
  assert.ok(near.behind.any && !near.firm);
  assert.equal(B.settle(raise, near), raise);
  assert.ok(!B.sortUp(rough).behind.any, "no solved pot: the rough count alone speaks against nothing");
  const seldom = [...rough.slice(0, 5), 3];
  assert.deepEqual([pot(-0.9), pot(-0.1), pot(0.3), pot(0.4), pot(1.2), undefined].map((p) => { const t = B.sortUp(seldom, p); return [t.wrong, t.good]; }), [[true, false], [true, false], [false, false], [false, false], [false, true], [false, false]]);
  assert.ok(!B.sortUp(seldom, [...pot(-0.9).slice(0, 3), 0.3, 0.2, 0.2, 0.3, -4, 24]).wrong, "one footing is not enough");
});
test("without a clear mark for call against fold such a spot is in doubt from the start, and nothing in it is graded", async () => {
  // A hand the chart 3-bets now and then, and whose 3-bet falls behind.
  const [s, h] = Object.keys(SEATS).flatMap((x) => Object.keys(file.ups[x]).map((y) => [x, y])).find(([x, y]) => off(x, y, false) && file.ups[x][y][5] < 34) ?? [];
  if (!s) return;
  const { d } = await at(against(s), h);
  const j = i(d, "r");
  const e = { ...d, unsure: undefined, freq: d.acts.map((_, k) => (k === j ? 0.62 : k === i(d, "c") ? 0.38 : 0)) }; // as if the chart mostly did it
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
      assert.match(said, o.from ? /as far as we can tell, even if a chart shows a 3-bet\./ : /A (?:call|fold) is .*even if a chart shows a (?:call|fold)\./, `${s} ${h}`);
    }
    assert.ok(o.from ? own[2] > Math.max(own[0], own[1]) : (o.side === "call") !== own[1] > own[0]);
  }
  assert.equal(turned, 15); // the 20 named by the check less 96s and 85s against UTG, which stay with the chart as "either", and less J3s against CO, T2s and 95s against BTN, which are close for the few bet sizes (LEAN)
});

test("96s and 85s against UTG: the chart folds, our own count has the call ahead, and neither is right or wrong", async () => {
  for (const h of ["96s", "85s"]) {
    const d = (await at(against("UTG"), h)).d;
    await D.rangeEquity(d);
    await W.meetPre(d);
    for (const t of ["f", "c"]) assert.equal(M.labelOf(M.grade(d, i(d, t))), "Not sure", `${h} ${t}`);
    assert.equal(M.grade(d, i(d, "f")).behind, "call");
    await D.rangeEquity(d);
    await W.meetPre(d);
    assert.match(Y.why(d, i(d, "f")).plain.text, /^Not sure: our chart folds this hand here, but our own count puts a call ahead, so it is neither right nor wrong\.$/);
    assert.match(Y.why(d, i(d, "c")).plain.text, /^Not sure: a fold is the usual play, but our own count puts a call ahead\./);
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
  for (const [line, n, stack] of [[["r2.2", "f", "f", "f", "f"], 6, 100], [["r2.5", "c", "f", "f", "f"], 6, 100], [["f", "r2.5", "f", "f"], 6, 100], [["r2.5", "f", "f", "f", "f", "f"], 7, 100], [against("BTN"), 6, 50]]) {
    const { d } = await at(line, "98s", n, stack);
    assert.equal(B.recordOf(d), null, line.join(" "));
    assert.ok(!d.freq.words);
  }
});

test("against the small blind's raise nothing is graded, and one sentence says why", async () => {
  for (const n of [6, 7, 8]) for (const h of n === 6 ? Object.keys(K) : ["99", "42s", "T8s"]) {
    const { d } = await at([...Array(n - 6).fill("f"), ...SB], h, n);
    d.acts.forEach((_, j) => { const g = M.grade(d, j); assert.ok(!M.counts(g) && M.labelOf(g) === "Not graded", `${h} ${j}`); });
    if (h === "99" || h === "T8s" || h === "42s") {
      await D.rangeEquity(d);
      await W.meetPre(d);
      assert.match(Y.why(d, 0).plain.text, /Blind against blind before the flop, our charts are only a rough guide\..*So nothing is graded here\./);
      assert.equal(F.worthWords(d, 0), "");
    }
  }
});

test("\"Better: call or raise\" names no 3-bet that its own button calls not checked", async () => {
  let left = 0;
  for (const to of [2, 2.5, 3]) for (const s in SEATS) {
    const line = against(s).map((t) => (t === "r2.5" ? `r${to}` : t));
    const pf = await E.preflop(line, { players: 6 });
    for (const h in K) {
      const d = M.preflopDecision(pf, line, C.COMBOS[C.classCombos(K[h])[0]], {});
      const [fold, up] = [i(d, "f"), i(d, "r")];
      if (d.freq.words?.[up] !== O.UNCHECKED || !wrong(M.grade(d, fold))) continue;
      assert.ok(!M.betterThan(d, fold).includes(up), `${s} ${to} ${h}`);
      if (d.freq[up] >= 0.15 && right(M.grade(d, up))) left++;
    }
  }
  assert.ok(left > 0, "there are such hands");
  console.log(`${left} hands had such a 3-bet beside the call`);
});
