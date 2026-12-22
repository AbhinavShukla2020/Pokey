// The instant explanations, on real chart spots and a stored flop. node --test trainer/test/tutor/why.test.mjs
import test, { after } from "node:test";
import assert from "node:assert/strict";
import "../core/dom.mjs";
import { install, stopWorkers } from "../core/shim.mjs";

install();
globalThis.addEventListener ??= () => {};
const { parse, combo, names, COMBOS } = await import("../../web/js/cards.js");
const { preflopDecision, isAggro } = await import("../../web/js/model.js");
const { preflop } = await import("../../web/js/engine.js");
const { libraryIndex, openFlop } = await import("../../web/js/tree.js");
const { rangeEquity } = await import("../../web/js/drills.js");
const { hint, quiz, why, tip } = await import("../../web/js/why.js");
after(stopWorkers);

const pre = async (line, cards) => preflopDecision(await preflop(line, { players: 6 }), line, parse(cards), { title: "t", drill: "x" });
const post = async (cards) => {
  const ix = (await libraryIndex())[0];
  const view = await (await openFlop(ix.id)).node([]);
  if (!cards) cards = names(COMBOS[view.hands.map ? view.hands[9][0] : [...view.hands.keys()][9]]);
  const x = view.at(combo(...parse(cards)));
  if (!x) return post(); // not a hand of this range, in whichever flop the library lists first
  return { key: ix.id + cards, title: "t", street: 1, board: parse(ix.board), pot: view.pot, toCall: 0, history: [], seats: [{ name: "BB", stack: ix.stack, bet: 0 }, { name: "BTN", stack: ix.stack, bet: 0, button: true }], hero: { seat: 0, cards: parse(cards) }, acts: view.acts, view, freq: x.freq, ev: x.ev };
};
const spots = [
  ["open", () => pre(["f", "f"], "AhTd")], ["defend", () => pre(["f", "f", "f", "r2.5", "f"], "Ah5h")], ["3-bet", () => pre(["f", "f", "f", "r2.5", "f", "r11"], "KhQh")], ["flop", () => post("AhKh")], ["any hand of the range", () => post()],
];
for (const [name, make] of spots) test(name, async () => {
  const d = await make();
  await rangeEquity(d);
  for (let i = 0; i < d.acts.length; i++) {
    const w = why(d, i);
    assert.ok(w.lines.length >= 1 && w.lines.length <= 4 && w.tip.length < 200);
    for (const t of [...w.lines, w.tip]) assert.doesNotMatch(t, /NaN|undefined|\u2014|null/);
  }
  const q = quiz(d);
  if (q) {
    assert.ok(q.options.length === 3 && new Set(q.options).size === 3 && q.right >= 0 && q.right < 3, JSON.stringify(q));
    assert.doesNotMatch(q.after, /NaN|undefined/);
  }
  const t = hint(d);
  assert.doesNotMatch(t, /NaN|undefined|solver|should|best|correct|\bfold(s|ing)? (is|here)/);
  const top = d.acts[d.freq.indexOf(Math.max(...d.freq))];
  assert.doesNotMatch(t, new RegExp(`\\b${isAggro(top) ? "raise to|raising" : "calling|checking"}\\b`));
  if (process.env.SHOW) console.log(name, why(d, 0), tip(d), q, t);
});

/* ---------- the idea fits the decision ---------- */

const { reasonFaults } = await import("./reason-faults.mjs");
const { rangeEquity: eq } = await import("../../web/js/drills.js");
const { decision, cards, load } = await import("./app.mjs");
const { outOfOrder } = await load("tutor-facts.js");
const { chartFamily } = await load("tutor-facts.js");

// Lines from every kind of preflop spot, each with hands from the top, the edge and the bottom of the chart.
const LINES = ["", "f f f", "f f f f", "f f f r2.5 f", "r2.5 f f f f", "f f f f r3", "f f r2.5 f", "f f f r2.5 f r11", "f r2.5 f r8 f f", "f f f r2.5 f r11 r24", "c f f", "c c f f f", "f r2.5 c f f", "r2.5 f f c f", "f f r2|20", "f f f f c"];
const HANDS = ["AhAd", "7c7d", "2c2d", "AhKd", "Ad5d", "AcJd", "KsJs", "Kh7c", "Kc9d", "QhTh", "JcTc", "Td8c", "9d5d", "7h6h", "5h4h", "8c3d"];
for (const line of LINES) test(`preflop reasons fit: ${line || "first to act"}`, async () => {
  let n = 0;
  for (const h of HANDS) {
    const d = await decision(`pf|${line}`, h).catch(() => null);
    if (!d) continue;
    await eq(d);
    const w = why(d, d.freq.indexOf(Math.max(...d.freq)));
    assert.deepEqual(reasonFaults(d, w), [], `${h}: ${w.lines.join(" ")} / ${w.tip}`);
    n++;
  }
  assert.ok(n >= 8, `only ${n} hands`);
});
// The flop that ships with the app, on to a turn and a river.
const PLACES = ["", "0", "0.1", "0.2", "1", "0.1.1.Qs", "0.1.1.Qs.0", "0.1.1.2s.0.1", "0.0.7c", "0.1.1.2s.0.1.1.3h.0", "0.1.1.2s.0.1.1.3h.0.1"];
for (const at of PLACES) test(`postflop reasons fit: ${at || "first to act"}`, async () => {
  let n = 0;
  for (const h of ["AhKh", "KhQh", "AsAh", "8d6d", "AcQc", "AsTs", "JsJh", "9s6s", "QsTs", "Kc8h", "7d7h", "JcTc"]) {
    const d = await decision(`btn-bb4-Kd8c5h|${at}`, h).catch(() => null);
    if (!d || d.proxy) continue;
    await eq(d);
    const w = why(d, d.freq.indexOf(Math.max(...d.freq)));
    assert.deepEqual(reasonFaults(d, w), [], `${h}: ${w.lines.join(" ")} / ${w.tip}`);
    n++;
  }
  assert.ok(n >= 2, `only ${n} hands`);
});

test("the checks find an idea that does not fit", async () => {
  const d = await decision("btn-bb4-Kd8c5h|0.1", "AsQh");
  await eq(d);
  const w = why(d, 0);
  const with_ = (tip, re) => assert.ok(reasonFaults(d, { ...w, tip }).some((x) => re.test(x)), tip);
  with_("When the solver mixes, both choices are fine for the money.", /equal that are not/);
  with_("With a draw, add up the price and the cards that help.", /draw this hand/);
  with_("A middling pair calls to beat bluffs.", /pair this hand|go on/);
  const p = await decision("pf|f f f r2.5 f", "Kh7c");
  await eq(p);
  assert.ok(reasonFaults(p, { ...why(p, 0), tip: "From BB against BTN's raise, offsuit king-high hands continue down to K7o and mostly fold below that." }).length);
});

test("a hand where the chart contradicts itself is called uncertain, not explained", async () => {
  // Made by hand, since better trained charts have fewer of these: jack-ten suited folds while jack-nine suited calls.
  const real = await decision("pf|r2.5 f f c f", "JcTc");
  const all = (i) => real.acts.map((_, j) => +(i === j));
  const [jt, j9] = [cards.classOf(...cards.parse("JcTc")), cards.classOf(...cards.parse("Jc9c"))];
  const d = { ...real, freq: all(0), view: { ...real.view, grid: real.view.grid.map((q, k) => (k === jt ? all(0) : k === j9 ? all(1) : q)) } };
  assert.notEqual(outOfOrder(d.view, cards.classOf(...d.hero.cards)), null);
  assert.match(why(d, 0).lines.join(" "), /uncertain/);
  const ok = await decision("pf|f f f r2.5 f", "Ad5d");
  assert.equal(outOfOrder(ok.view, cards.classOf(...ok.hero.cards)), null);
  assert.ok(chartFamily(ok).list.length > 8);
});

test("two pair the board makes ordinary is neither strong nor nothing", async () => {
  // 6-5 on K-8-5 with a six on the turn, facing a bet; its equity is set low by hand to reach the wording.
  const d = await decision("btn-bb4-Kd8c5h|0.1.1.6s.0.1", "8d6d");
  for (const f of [[1, 0, 0], [0, 1, 0], [0, 0, 1]]) {
    const x = { ...d, eq: { hand: 0.4, range: 0.4 }, freq: d.acts.map((_, i) => f[i] || 0), ev: null };
    const w = why(x, 0);
    assert.doesNotMatch(w.tip, /without a pair|no pair|nothing|bluff raise/, w.tip);
  }
});
