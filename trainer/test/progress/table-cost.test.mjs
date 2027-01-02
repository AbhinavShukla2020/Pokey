// Run: node --test trainer/test/progress/table-cost.test.mjs   What a mistake costs at a table: measured prices, how often a spot comes up, hard hands apart.
import "../core/own-chart.mjs";
import "../core/late-on.mjs"; // looks at kinds of spots that are closed for players now (trust.js), for itself
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { cards as C, load, stop } from "../tutor/app.mjs";
after(stop);
const K = await load("close-opens.js");
await K.closeOpens();
const X = await load("table-cost.js");
const { RATES } = await load("table-rates.js");
const L = await load("leaks.js");
const { recordOf } = await load("bb-exact.js");
const PRE = { t: 1, k: "pf|f f f r2.5 f", d: "bb-defend", s: 0, b: [], p: "BB", acts: ["f", "c", "r11"], f: [1, 98, 1], e: null, l: null, pot: 4, n: "BB vs BTN" };
const pre = (c, a, g, o) => ({ ...PRE, c: C.parse(c), a, g, ...o });
const flat = (l) => L.flatten([{ start: 1, hands: l }]);
/** A hand the big blind clearly calls, and one it clearly folds, by the list itself. */
const R = "AKQJT98765432";
const names = [...R].flatMap((x, i) => [...R].slice(i + 1).flatMap((y) => [`${x}h${y}h`, `${x}h${y}c`]));
const all = names.map((c) => [c, recordOf(pre(c, 0, "best"))]).filter(([, o]) => o?.how === "clear" && !o.turned);
const call = all.find(([, o]) => o.side === "call");
const fold = all.find(([, o]) => o.side === "fold");

test("before the flop a mistake costs the measured value of a call against a fold", () => {
  const [bad] = flat([pre(call[0], 0, "mistake")]);
  assert.equal(X.priceOf(bad, "pre").loss, Math.abs(call[1].value));
  const [loose] = flat([pre(fold[0], 1, "mistake")]);
  assert.equal(X.priceOf(loose, "pre").loss, Math.abs(fold[1].value));
  assert.equal(X.priceOf(flat([pre(call[0], 1, "best")])[0], "pre").loss, 0);
});
test("what was not measured has no price", () => {
  for (const [what, h] of [["a 3-bet", pre(fold[0], 2, "mistake")], ["a 3-bet instead of a call", pre(call[0], 2, "mistake")], ["an open of another size", pre(call[0], 0, "mistake", { opened: 5 })],]) assert.equal(X.priceOf(flat([h])[0], "pre"), null, what);
  // Against 4 bb, and outside the big blind, nothing has a grade (trust.js), so no such answer is counted at all.
  for (const h of [pre(call[0], 0, "mistake", { k: "pf|f f f r4 f" }), pre(call[0], 0, "mistake", { k: "pf|f f r2.5", p: "BTN" })]) assert.equal(flat([h]).length, 0);
});
// 15% of the pot: over the line from which a seldom river play is wrong (lateLine in model.js).
const late = (o) => ({ t: 1, k: "btn-bb-Kd8c5h|0.1.1.Ts.0", d: "river-call", s: 3, c: C.parse("Ac4c"), b: C.parse("Kd8c5hTs2d"), p: "BB", a: 0, acts: ["f", "c"], f: [2, 98], e: [0, 3], g: "blunder", l: 3, off: 1e-4, pot: 20, n: "BTN vs BB, raised pot", ...o });
test("a finding is counted by how often its spots come up, not by how often they were dealt", () => {
  const right = (n, h) => Array.from({ length: n }, () => ({ ...h, a: 1, g: "best", l: 0 }));
  const cost = (l) => { const x = flat(l); return X.tableCost(x, (y) => y, () => "raised").of(x.filter((h) => h.lost)); };
  const [few, many] = [cost([...right(15, late()), ...Array(5).fill(late())]), cost([...right(150, late()), ...Array(50).fill(late())])];
  assert.equal(few.per100, many.per100, "ten times the drill, the same share of mistakes, the same cost");
  const cell = X.priceOf(flat([late()])[0], "raised").cell;
  assert.ok(Math.abs(few.per100 - (RATES[cell] * 5 * 3) / 20) < 0.01);
  assert.equal(cost([late()]).per100, Math.round((100 * RATES[cell] * 3) / 10) / 100, "one unlucky hand is held against ten");
  assert.equal(X.priceOf(flat([late()])[0], "multi"), null, "three or more players: how often is not known");
});
test("hard hands and those without a price are told apart", () => {
  const x = flat([...Array(12).fill(late({ c: C.parse("KhKc") })), late({ c: C.parse("KhKc"), hc: 1 }), late({ l: null, e: null })]);
  const c = X.tableCost(x, L.averaged, () => "raised").of(x);
  assert.deepEqual([c.hard + c.n, c.open], [13, 1]);
  assert.ok(c.hard >= 1);
});
test("rates: every kind of spot is there, and fewer hands get further", () => {
  const all = (k) => Object.entries(RATES).filter(([c]) => c.startsWith(k)).reduce((t, [, v]) => t + v, 0);
  for (const s of ["0open", "0bb", "0vs3bet", "1o|raised", "1f|raised", "2o|raised", "2f|raised", "3o|raised", "3f|raised", "1f|3bet"]) assert.ok(all(s) > 0, s);
  assert.ok(all("1") > all("2") && all("2") > all("3"));
  assert.ok(all("0open") < 100 && all("0bb") < 100 / 6);
});
test("a habit before the flop can lead the list, ahead of a dearer mistake in a rarer spot", () => {
  const calls = all.filter(([, o]) => o.side === "call" && o.value > 0.25);
  let t = 0;
  const hands = [];
  for (let i = 0; i < 160; i++) {
    const [c] = calls[i % calls.length];
    hands.push(pre(c, i % 5 < 2 ? 0 : 1, i % 5 < 2 ? "mistake" : "best", { t: ++t }));
    hands.push(late({ t: ++t, c: C.parse("KhKc"), ...(i % 5 < 2 ? {} : { a: 1, g: "best", l: 0 }) }));
  }
  const a = L.analyse([{ start: 1, hands }]);
  const list = [...a.leaks, ...a.signs].map((l) => [l.id, l.gave.per100]);
  assert.ok(a.leaks[0]?.focus.street === 0, JSON.stringify(list));
  assert.equal(a.before.n, 160);
});
