// The big blind against an open: what was played out, in the words of "The numbers" (web/js/defend.js). Folding against calling has a more
// exact list of its own, see test/core/bb-exact.test.mjs.
import "../core/own-chart.mjs";
import "../core/late-on.mjs"; // looks at kinds of spots that are closed for players now (trust.js), for itself
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { load, stop } from "../tutor/app.mjs";
const [E, M, C, W, F, Y, D] = await Promise.all(["engine.js", "model.js", "cards.js", "preflop-why.js", "defend.js", "why.js", "drills.js"].map(load));
const { recordOf, threeBetOf } = await load("bb-exact.js");
after(stop);
const SB = ["f", "f", "f", "f", "r3"]; // its range is partly chance, so it has no values
const LINES = { UTG: ["r2.5", "f", "f", "f", "f"], HJ: ["f", "r2.5", "f", "f", "f"], CO: ["f", "f", "r2.5", "f", "f"], BTN: ["f", "f", "f", "r2.5", "f"] };
const at = async (line, hand, n = 6) => {
  const pf = await E.preflop(line, { players: n });
  const k = C.CLASS ? [...Array(169).keys()].find((x) => C.className(x) === hand) : -1;
  const c = C.classCombos(k)[0];
  return W.weigh(M.preflopDecision(pf, line, [...C.COMBOS[c]].reverse(), { title: "t", drill: "bb-defend" }), { players: n });
};
const act = (d, t) => d.acts.findIndex((a) => a.t === t && !a.allin);

test("every hand of the four spots has its values, for the chart the app has now", async () => {
  for (const line of Object.values(LINES)) for (let k = 0; k < 169; k++) assert.ok((await at(line, C.className(k))).worth, `${line} ${C.className(k)}`);
});
test("against 2 and 3 bb every hand has its values as well, from the list of that size", async () => {
  for (const to of [2, 3]) for (const [s, l] of Object.entries(LINES)) for (let k = 0; k < 169; k += 5) {
    const d = await at(l.map((t) => (t === "r2.5" ? `r${to}` : t)), C.className(k));
    assert.ok(d.worth?.length === d.acts.length && d.worth[0] === 0 && recordOf(d).to === to, `${to} ${s} ${C.className(k)}`);
    d.acts.forEach((a, i) => {
      if (d.worth[i] === null) return;
      const [g, w] = [M.grade(d, i), F.worthWords(d, i)];
      assert.ok(/^Worked out on 24 flops, /.test(w) && !/NaN|undefined|null|2\.5/.test(w), w);
      assert.ok(!/gives up too much/.test(w) || g.score < 100, w);
    });
  }
});
test("a close hand counts either way, a clear loss does not", async () => {
  const k9 = await at(LINES.BTN, "K9o");
  for (const t of ["f", "c"]) assert.equal(M.grade(k9, act(k9, t)).score, 100, `K9o ${t}`);
  const s86 = await at(LINES.BTN, "86s");
  assert.equal(M.grade(s86, act(s86, "c")).score, 100);
  const tens = await at(LINES.BTN, "TT"); // its 3-bet is not ahead of the call unless a 4-bet is called
  assert.ok(M.grade(tens, act(tens, "c")).score === 100 && M.grade(tens, act(tens, "f")).score < 60);
  const jacks = await at(LINES.BTN, "JJ");
  assert.ok(M.grade(jacks, act(jacks, "c")).score < 100 && M.grade(jacks, act(jacks, "f")).score < 60);
  assert.ok(!M.grade(jacks, act(jacks, "c")).close);
  assert.equal(M.grade(jacks, act(jacks, "r")).score, 100);
  const low = await at(LINES.BTN, "72o");
  assert.ok(M.grade(low, act(low, "c")).score < 100);
});
test("the words agree with the grade for every hand and action", async () => {
  for (const line of Object.values(LINES)) for (let k = 0; k < 169; k++) {
    const d = await at(line, C.className(k));
    d.acts.forEach((a, i) => {
      if (d.worth[i] === null) return;
      const g = M.grade(d, i);
      const w = F.worthWords(d, i);
      assert.ok(w && !/NaN|undefined|null/.test(w), w);
      assert.ok(!/gives up too much/.test(w) || !M.counts(g) || g.score < 100, `${C.className(k)} ${a.t}: ${g.grade}, ${w}`);
      if (!recordOf(d) && !threeBetOf(d, i) && M.counts(g) && g.grade !== "best") assert.equal(/gives up too much/.test(w), g.score < 100, `${C.className(k)} ${a.t}: ${g.grade}, ${w}`);
      assert.ok(!(g.grade === "best" && /gives up too much/.test(w)), w);
    });
  }
});
test("the reason does not call a fold too dear where a fold counts as right, nor a loss unknown that was measured", async () => {
  let fine = 0;
  let known = 0;
  for (const line of Object.values(LINES)) for (let k = 0; k < 169; k += 7) {
    const d = await at(line, C.className(k));
    await D.rangeEquity(d);
    const f = act(d, "f");
    d.acts.forEach((a, i) => {
      const w = Y.why(d, i);
      const said = [w.plain?.text, ...w.lines].join(" ");
      if (M.grade(d, f).score >= 100) fine++, assert.doesNotMatch(said, /fold would give up too much/, `${C.className(k)} ${line}`);
      if (/not the reason to fold/.test(said)) known++, assert.doesNotMatch(said, /charts do not say/, `${C.className(k)} ${line}`);
    });
  }
  assert.ok(fine > 30 && known > 5, `${fine} ${known}`);
});
test("nothing is attached where it was not measured", async () => {
  for (const [l, n] of [[["f", "f", "f", "r4", "f"], 6], [["f", "f", "f", "r2.2", "f"], 6], [["f", "f", "f", "r2.5"], 6], [SB, 6],
    [["f", "r2.5", "f", "f", "f", "f", "f"], 8], [["r2.5", "f", "f", "f", "f", "f", "f"], 8], [["r2.5", "f", "f", "f", "f", "f"], 7]]) assert.equal((await at(l, "K9o", n)).worth, undefined, l.join(" "));
});
test("once the extra seats of a bigger table have folded it is the same hand, with the same values", async () => {
  for (const line of Object.values(LINES)) for (const n of [7, 8]) assert.deepEqual((await at([...Array(n - 6).fill("f"), ...line], "K9o", n)).worth, (await at(line, "K9o")).worth);
});
test("where the chart's main answer clearly loses, nothing is graded; against these four openers that never happens", async () => {
  const odd = {};
  for (const [s, line] of Object.entries(LINES)) for (let k = 0; k < 169; k++) if ((await at(line, C.className(k))).unsure === "loses when played out") (odd[s] ??= []).push(C.className(k));
  assert.deepEqual(odd, {});
  for (const h of ["T8s", "TT", "AA", "72o"]) assert.ok(["odd raiser", "alone"].includes((await at(SB, h)).unsure), h); // blind against blind has no grade at all now (trust.js), which is said first
});
