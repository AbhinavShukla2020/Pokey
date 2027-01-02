// Before the flop a play that our own chart makes less than 3% of the time is never called right (unplayed() in close-opens.js), and where our own count puts such a play ahead by more than its error
// the whole hand has no grade (isOut() in bb-exact.js). Every line of the lists is walked, so a kind that gets its grades back later is held to the same.
//   node --test trainer/test/core/unplayed.test.mjs
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { install, stopWorkers } from "./shim.mjs";
globalThis.pokeyTsolver = "off"; // about our own chart, which has the say again should TSolver's be taken back (trust.js)
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
install({ library: "bare" });
const [S, M, C, D, B, O, F, G, A, T] = await Promise.all(["seats", "model", "cards", "drills", "bb-exact", "close-opens", "defend", "guessed-answers", "apart", "trust"].map((f) => import(`../../web/js/${f}.js`)));
await O.closeOpens();
await B.loadBB();
after(stopWorkers);

const SEATS = ["UTG", "HJ", "CO", "BTN"];
const key = (n, stack, l) => `${n} ${stack} ${l.join(" ")}`;
const lines = new Map(); // every line of the lists at six and eight seats and at a short stack, and the big blind against each size
for (const n of [6, 8]) for (const l of S.linesOf(n)) for (const stack of n === 6 ? [100, 40] : [100]) lines.set(key(n, stack, l.line), [n, stack, l.line]);
for (const n of [6, 8]) for (const to of ["r2", "r2.5", "r3"]) for (let i = 0; i < 4; i++) { const l = [...Array(n - 6 + i).fill("f"), to, ...Array(4 - i).fill("f")]; lines.set(key(n, 100, l), [n, 100, l]); }
const taken = []; // plays that have no grade for this reason
const gone = {}; // hands left out by our own count
let [graded, right, spots] = [0, 0, 0];
for (const [n, stack, line] of lines.values()) {
  const pf = await S.openingChart(line, S.preOpt(stack, n)).catch(() => null);
  if (!pf?.grid || pf.over) continue;
  let any = false;
  for (let k = 0; k < 169; k++) {
    const d = pf.grid[k] && (await D.preflopSpot(pf, line, stack, C.COMBOS[C.classCombos(k)[0]], "test"));
    if (!d) continue;
    const row = (pf.chart || pf.grid)[k];
    const name = `${line.join(" ")} ${C.className(k)}`;
    const out = !d.street && stack === 100 && B.isOut(line, n, k) && !A.isApart(line, n, k);
    if (out && n === 6) (gone[line.join(" ")] ??= []).push(C.className(k));
    for (const x of M.byKind(d)) for (const simple of [false, true]) {
      const g = M.grade(d, x.i, { simple });
      const share = x.all.reduce((t, j) => t + row[j], 0);
      assert.equal(O.unplayed(d, x.i), !d.ev && share < B.NEVER, `${name} ${x.kind}`);
      if (g.unplayed && simple && n === 6) taken.push({ d, i: x.i, name: `${name} ${x.kind}` });
      if (!M.counts(g)) continue;
      any = true;
      graded++;
      assert.ok(!out, `${name}: left out, and ${x.kind} has a grade`);
      if (g.score < 100) continue;
      right++;
      assert.ok(d.ev || share >= B.NEVER, `${name}: ${x.kind} is called right, and our chart makes it ${(100 * share).toFixed(1)}% of the time`);
    }
  }
  spots += any;
}

test("no play that our chart makes less than 3% of the time is called right, in any graded spot", () => {
  assert.ok(spots >= 32 && graded > 9000 && right > 5000, `${spots} spots, ${graded} grades, ${right} right`);
  assert.ok(taken.length >= 20, `${taken.length} plays lost a grade to this`);
  for (const h of ["A2o", "43o", "75o", "Q8o", "94s"]) assert.ok(taken.some((x) => x.name === `f f f r2.5 f ${h} call`), h);
});
test("it says that the chart does not play it, and never that both are fine; the chart's own play keeps its grade", async () => {
  let kept = 0;
  for (const { d, i, name } of taken) {
    const g = M.grade(d, i, { simple: true });
    assert.equal(M.labelOf(g), "Not sure", name);
    assert.match(M.unsureSay(g), /our chart does not play this/i);
    assert.ok(!M.fineOf(d).includes(i), name);
    const full = await F.attachWorth(d);
    for (const x of M.byKind(full)) assert.doesNotMatch(F.worthWords(full, x.i), /(?:both|All three) are fine/, name);
    assert.doesNotMatch(O.closeness(d, i)?.say || "", /Either way is fine|good play here too/, name);
    if (M.counts(M.grade(d, M.mainOf(d), { simple: true }))) kept++;
  }
  assert.ok(kept > taken.length / 2, `${kept} of ${taken.length}`);
});
test("an old answer that was called right there counts for nothing; one that was called wrong, and the other play, are as before", () => {
  for (const { d, i, name } of taken) {
    const a = M.attempt(d, i, { sm: 1 });
    for (const g of ["best", "good"]) assert.ok(G.noLonger({ ...a, g }), name);
    assert.ok(G.goneGrade({ ...a, g: "good" }).unplayed, name);
    assert.ok(!G.noLonger({ ...a, g: "mistake" }), name);
    const top = M.mainOf(d);
    if (M.counts(M.grade(d, top, { simple: true }))) assert.ok(!G.noLonger({ ...M.attempt(d, top, { sm: 1 }), g: "best" }), `${name}: the chart's own play`);
  }
});
test("the hands that our own count turns against a chart that never plays so have no grade, old or new, and are not dealt", async () => {
  const at = (to, i) => (gone[[...Array(i).fill("f"), to, ...Array(4 - i).fill("f")].join(" ")] || []).sort().join(" ");
  assert.equal(at("r2.5", 2), "88 99 A5s JTs");
  assert.equal(at("r2.5", 0), "88 96s 99");
  assert.equal(Object.values(gone).flat().length, 23);
  for (const [line, hands] of Object.entries(gone)) for (const h of hands) {
    const l = line.split(" ");
    const pf = await S.openingChart(l, S.preOpt(100, 6));
    const d = await D.preflopSpot(pf, l, 100, C.COMBOS[C.classCombos([...Array(169).keys()].find((k) => C.className(k) === h))[0]], "test");
    assert.ok(!B.mayDeal(d) && M.doubtful(d), `${line} ${h}`);
    for (const x of M.byKind(d)) assert.ok(G.noLonger({ ...M.attempt(d, x.i, { sm: 1 }), g: "best" }), `${line} ${h} ${x.kind}`);
  }
  for (const n of [6, 8]) for (const s of await D.bookOfPre(n)) s.hands.forEach((l, k) => { if (l) assert.ok(!B.isOut(s.line, n, k), `${s.line.join(" ")} ${C.className(k)}`); });
});
test("Q9o against the button is out whole", () => {
  const k = [...Array(169).keys()].find((x) => C.className(x) === "Q9o");
  for (const to of ["r2", "r2.5", "r3"]) assert.ok(B.isOut(["f", "f", "f", to, "f"], 6, k));
});
