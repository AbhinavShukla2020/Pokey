// The big blind against a raise to 2 and to 3 bb: every hand against its own list in data/bb-exact.json (bot/eval/BB-SIZES.md), the sizes against each other, the
// words, seven and eight seats, and what becomes of old answers. 2.5 bb has test/core/bb-exact.test.mjs.
//   node --test trainer/test/core/bb-sizes.test.mjs
import "./own-chart.mjs";
import "./late-on.mjs"; // its subject is the lists, every hand of them
import test, { after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { load, stop } from "../tutor/app.mjs";
import { misfits, ofSize, readMarks } from "../../bb-exact.mjs";
const [E, M, C, W, F, Y, D, O, B, G, X] = await Promise.all(["engine.js", "model.js", "cards.js", "preflop-why.js", "defend.js", "why.js", "drills.js", "close-opens.js", "bb-exact.js", "guessed-answers.js", "trust.js"].map(load));
after(stop);
const file = JSON.parse(fs.readFileSync(new URL("../../web/data/bb-exact.json", import.meta.url)));
const table = fs.readFileSync(new URL("../../../bot/eval/bb-sizes-marks.tsv", import.meta.url), "utf8");
const SEATS = ["UTG", "HJ", "CO", "BTN"];
const SIZES = file.sizes.map((z) => z.to);
const K = Object.fromEntries(Array.from({ length: 169 }, (_, k) => [C.className(k), k]));
const line = (s, to, n = 6) => [...Array(n - 6 + SEATS.indexOf(s)).fill("f"), `r${to}`, ...Array(4 - SEATS.indexOf(s)).fill("f")];
const at = async (l, hand, n = 6) => {
  const pf = await E.preflop(l, { players: n, stack: 100 });
  const d = await W.weigh(M.preflopDecision(pf, l, [...C.COMBOS[C.classCombos(K[hand])[0]]].reverse(), { title: "t", drill: "bb-defend" }), { players: n, stack: 100 });
  return { d, pf, own: pf.chart?.[K[hand]] ?? pf.grid[K[hand]] };
};
const i = (d, t) => d.acts.findIndex((a) => a.t === t && !a.allin);
const right = (g) => M.counts(g) && g.score === 100;
// The chart makes it, and our own value has the other one more than 0.05 bb ahead: no grade (behind.test.mjs).
const behind = (g, side, value) => g.behind === (side === "call" ? "fold" : "call") && (side === "call" ? -value : value) > 0.05;
const wrong = (g) => M.counts(g) && g.score < 100;
/** What the solved pots say of the 3-bet, from the file alone (CONTRACT.md). */
const solved = (z, s, h) => {
  const p = z.pots[s][h];
  if (!p) return null;
  const [call, called, , turns] = p.slice(6);
  const feet = [p.slice(0, 3), p.slice(3, 6)];
  const lost = ([v, f, c], x = 0) => -(v + x) > Math.max(f, 0.05) || call - (v + x) > Math.max(c, 0.05);
  const won = ([v, f, c], x) => v + x > Math.max(f, 0.05) && v + x - call > Math.max(c, 0.05);
  const folds = 0.05 * (z.to + 1.5 - called);
  return { behind: !turns && feet.every((q) => lost(q)), firm: !turns && feet.every((q) => lost(q) && lost(q, folds)), ahead: !turns && [0, folds, -folds].every((x) => feet.every((q) => won(q, x))) };
};

test("the lists are there for just the sizes that are asked, for today's charts, and hold every hand", async () => {
  assert.deepEqual([...SIZES, 2.5].sort(), [...X.CHECKED_RAISES].sort());
  for (const z of file.sizes) {
    assert.deepEqual(await misfits(readMarks(ofSize(table, z.to)), E.chartPreflop, C, z.to), []);
    for (const s of SEATS) assert.deepEqual([Object.keys(z.marks[s]).length, Object.keys(z.ups[s]).length], [169, 169]);
    const pf = await E.chartPreflop(line("CO", z.to), { players: 6 });
    assert.equal(pf.acts.find((a) => a.t === "r" && !a.allin).to, 4 * z.to, "the 3-bet that was counted");
  }
});

test("a call never becomes worse when the raise gets smaller, beyond what the values can be off, but with hands that win over half the pot, and no hand goes from a fold to a call", () => {
  const all = [...file.sizes, file].sort((a, b) => a.to - b.to);
  let seen = 0;
  const share = (v, to) => (v + to - 1) / (2 * to + 0.5); // of the pot after a call
  for (const s of SEATS) for (const h in K) for (let a = 0; a < all.length; a++) for (let b = a + 1; b < all.length; b++) {
    const [x, y] = [all[a].marks[s][h], all[b].marks[s][h]];
    if (!x || !y) continue;
    seen++;
    if (!(share(x[1], all[a].to) > 0.5 && share(y[1], all[b].to) > 0.5) && x[0] !== "close" && y[0] !== "close") assert.ok(y[1] - x[1] <= Math.hypot(x[2], y[2]), `${s} ${h}: ${all[a].to} bb ${x[1]}, ${all[b].to} bb ${y[1]}`);
    assert.ok(!(x[0] === "fold" && y[0] === "call"), `${s} ${h}: a fold to ${all[a].to}, a call of ${all[b].to}`);
  }
  assert.ok(seen > 1000);
});

test("a mark that another raiser or the pass before the last turns is close", () => {
  const [head, ...rows] = table.split("\n").filter((l) => l && !l.startsWith("#")).map((l) => l.split("\t"));
  const n = (r, k) => +r[head.indexOf(k)];
  for (const r of rows) {
    const [mark, e] = [r[head.indexOf("mark")], n(r, "method_error_bb")];
    const as = (v) => (v > Math.max(e * 0.97, 0.05) ? "call" : -v > Math.max(e * 0.97, 0.05) ? "fold" : "close"); // their own errors differ a little and are not in the table
    if (mark !== "close") for (const k of ["call_value_bb", "other_raiser_bb", "pass_before_bb"]) assert.ok(n(r, k) > 0 === (mark === "call") && (as(n(r, k)) === mark || Math.abs(n(r, k)) > 0.8 * e), `${r.slice(0, 3)}: ${k}`);
    assert.ok(mark === "close" || Math.abs(n(r, "call_value_bb")) > Math.max(n(r, "error_bb"), 0.05), r.slice(0, 3).join(" "));
    assert.ok(n(r, "error_bb") >= e - 0.001);
  }
  assert.equal(rows.length, 169 * 4 * SIZES.length);
});

test("every hand is graded by the list of its own size, no close one is ever wrong, and seven and eight seats are the same", async () => {
  const count = {};
  for (const z of file.sizes) for (const s of SEATS) for (const h in K) {
    const { d, own } = await at(line(s, z.to), h);
    const [f, c, r] = ["f", "c", "r"].map((t) => M.grade(d, i(d, t)));
    const name = `${z.to} bb ${s} ${h}`;
    const [mark, value, error, , , , , note] = z.marks[s][h];
    const main = own[2] > own[0] && own[2] > own[1] ? "raise" : own[1] > own[0] ? "call" : "fold";
    const v = solved(z, s, h);
    const often = own[2] >= 0.1;
    if (d.unsure) { assert.ok(main === "raise" && ["3-bet in doubt", "loses when played out"].includes(d.unsure), `${name}: ${d.unsure}`); count.unsure = (count.unsure || 0) + 1; continue; }
    assert.ok(d.worth && B.recordOf(d).to === z.to, name);
    // the 3-bet
    if (!often) {
      const want = v?.behind ? "Mistake" : v?.ahead ? "Good" : "Not sure";
      assert.equal(want === "Mistake" ? (wrong(r) && r.loss === null && r.grade !== "blunder" ? "Mistake" : r.grade) : M.labelOf(r), want, `${name}: the 3-bet`);
    } else assert.ok(!wrong(r), `${name}: a 3-bet the chart makes`);
    if (main === "raise" && !(v?.behind && v.firm)) {
      assert.ok(right(r) && !O.openOf(d), name);
      if (mark === "call") assert.ok(wrong(f), `${name}: a fold gives up the call`);
      continue;
    }
    const side = mark === "close" ? main : mark;
    assert.equal(M.kindOf(d.acts[M.mainOf(d)]), side, `${name}: the play to learn`);
    const [mine, other] = side === "call" ? [c, f] : [f, c];
    assert.ok((right(mine) && mine.grade === "best") || (mark === "close" && behind(mine, side, value)), name);
    if (mark === "close" || note) assert.ok(!wrong(other), `${name}: never wrong`);
    else assert.ok(wrong(other) && Math.abs(other.loss - Math.abs(value)) < 1e-9 && Math.abs(value) > Math.max(error, 0.05), `${name}: ${other.grade}`);
    count[mark] = (count[mark] || 0) + 1;
    if (K[h] % 9 === 0) for (const n of [7, 8]) { const x = (await at(line(s, z.to, n), h, n)).d; assert.deepEqual(x.acts.map((_, j) => M.grade(x, j)), d.acts.map((_, j) => M.grade(d, j)), `${name} at ${n}`); }
  }
  assert.ok(count.call > 100 && count.fold > 100 && count.close > 50 && (count.unsure || 0) < 5, JSON.stringify(count));
});

test("where the list goes against the chart, the words name the size and never put the play on the solver", async () => {
  let turned = 0;
  for (const z of file.sizes) for (const s of SEATS) for (const h in K) {
    const { d } = await at(line(s, z.to), h);
    const o = O.openOf(d);
    if (!o?.turned || (K[h] + turned) % 3) { turned += !!o?.turned; continue; }
    turned++;
    await D.rangeEquity(d);
    await W.meetPre(d);
    for (const j of d.acts.keys()) {
      const w = Y.why(d, j);
      const said = [w.plain?.text, ...w.lines, F.worthWords(d, j)].join(" ");
      assert.match(said, new RegExp(`A ${o.side} (?:is|does) (?:probably a little )?better here against a raise to ${z.to} bb.*, even if a chart shows a `), `${z.to} ${s} ${h}`);
      assert.doesNotMatch(said, /\b100%|the solver (?:always|never|calls|folds)|NaN|undefined|2\.5 bb/i, `${z.to} ${s} ${h}: ${said}`);
    }
  }
  assert.ok(turned > 20, `${turned}`);
});

test("sizes without a list have no answer, and 2.5 bb keeps its own", async () => {
  for (const r of ["r2.2", "r2.75", "r3.5"]) for (const h of ["98s", "AA", "72o"]) {
    const { d } = await at(line("CO", r.slice(1)), h);
    assert.equal(B.recordOf(d), null);
    assert.equal(d.unsure, "other size");
    assert.ok(d.acts.every((_, j) => !M.counts(M.grade(d, j)) && !B.threeBetOf(d, j)));
  }
  for (const h in K) { const o = B.recordOf((await at(line("BTN", 2.5), h)).d); if (o) assert.deepEqual([o.to, o.value], [2.5, file.marks.BTN[h][1]]); }
});

test("an old answer to 2 or 3 bb counts only where the list bears its grade out, and a new one always", async () => {
  let [kept, gone] = [0, 0];
  for (const z of file.sizes) for (const h in K) {
    const { d } = await at(line("BTN", z.to), h);
    if (d.unsure) continue;
    for (const j of [0, 1, 2]) {
      const now = M.attempt(d, j);
      assert.ok(!G.otherRaise(now), `${z.to} ${h}`);
      const { fi, ...old } = now;
      for (const g of ["best", "mistake"]) {
        const x = M.grade(d, j);
        const left = G.otherRaise({ ...old, g });
        left ? gone++ : kept++;
        if (!left && x.grade !== "unsure") assert.equal(right(x), g === "best", `${z.to} ${h} ${j} ${g}: ${x.grade}`);
        if (!left) assert.ok(M.counts(x) || x.tied || x.behind, `${z.to} ${h} ${j}`);
      }
    }
  }
  assert.ok(kept > 300 && gone > 300, `${kept} ${gone}`);
  assert.ok(G.otherRaise({ k: M.preKey(line("BTN", 2.2), 100, 6), s: 0, g: "best", a: 0, c: [0, 5], acts: ["f", "c", "r8.8"], f: [84, 0, 16], fi: [0] }), "a size that was never checked");
});

test("the truth checker finds no false, unknown or unproven sentence about these spots (FULL=1: every hand, else every seventh)", async () => {
  const P = await import("../tutor/pre-claims.mjs");
  const bad = [];
  let n = 0;
  for (const z of file.sizes) for (const s of (process.env.SEAT ? [process.env.SEAT] : SEATS)) for (let k = process.env.FULL ? 0 : (z.to + SEATS.indexOf(s)) % 7; k < 169; k += process.env.FULL ? 1 : 7) {
    const { d } = await at(line(s, z.to), C.className(k));
    const { r } = await P.preVerdicts(d, await P.preTruth(d));
    for (const x of r) if (n++, x.ok === false || x.ok === "unproven") bad.push(`${x.kind}: ${x.text}\n${P.showPre(d)}`);
  }
  assert.deepEqual([...new Set(bad)], []);
  assert.ok(n > (process.env.SEAT ? 250 : 1000), `${n}`);
});
