// The computed reasons, against answers worked out another way.   node --test "trainer/test/tutor/*.test.mjs"
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { cards as C, decision, engine, facts, load, model, stop } from "./app.mjs";
import { best, compare, rng } from "../core/shim.mjs";

const { reasons, manyway, openFacts } = await load("tutor-why.js");
after(stop);
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) < tol, `${what}: ${a} against ${b}`);
const pairs = (r, dead) => [...r].map((w, c) => [c, Math.min(1, w)]).filter(([c, w]) => w > 0.002 && !C.COMBOS[c].some((x) => dead.includes(x)));
/** What is said of the two best plays: the gap, or that there is none to name where the kind of decision has no grade (4-bet pots since 1 January 2027). */
const gap = (d) => (model.kindOff(d) ? /^With the starting hands we assume, .* So name no gap/ : /^Margin:/);
const total = (l) => l.reduce((s, x) => s + x[1], 0);

test("a bet on a stored flop: folds, equity when called and who is ahead", async () => {
  const d = await decision("btn-bb4-Kd8c5h|0", "AcQs");
  const { data, lines } = await reasons(d, 1);
  const foe = pairs(d.view.reach[0], [...d.hero.cards, ...d.board]);
  const mine = best([...d.hero.cards, ...d.board]);
  const beats = total(foe.map(([c, w]) => [c, (w * (1 + Math.sign(compare(mine, best([...C.COMBOS[c], ...d.board]))))) / 2])) / total(foe); // a tie counts half
  near(data.beats, beats, 1e-3, "ahead now");
  for (const o of data.options) {
    const n = await d.tree.node([...d.steps, o.i]);
    const f = n.acts.findIndex((a) => a.t === "f");
    const stay = foe.map(([c, w]) => [c, w * (1 - n.at(c).freq[f])]).filter((x) => x[1] > 0.002);
    near(o.fold, 1 - total(stay) / total(foe), 0.01, "folds");
    const e = await engine.equity({ a: [[C.combo(...d.hero.cards), 1]], b: stay, board: C.names(d.board) });
    near(o.equity, e.equity, 0.01, "equity against what continues");
  }
  assert.ok(lines.some((l) => gap(d).test(l)), lines.join("\n"));
  assert.ok(lines.every((l) => !/NaN|undefined|null|Infinity/.test(l)), lines.join("\n"));
});

test("facing a bet: price and what a call is worth", async () => {
  const d = await decision("btn-bb4-Kd8c5h|0.1", "AsQh");
  const { data } = await reasons(d, 1);
  near(data.call.need, 12.12 / (60.62 + 12.12), 1e-3, "price");
  near(data.call.kept, (d.ev[1] + d.toCall) / (d.pot + d.toCall), 1e-9, "kept");
});

test("before the flop: equity, the cut-off and no EV claims", async () => {
  const d = await decision("pf|f f f r2.5 f", "Kh7c");
  const { data, lines } = await reasons(d, 1);
  near(data.equity, (await engine.equity({ a: [[C.combo(...d.hero.cards), 1]], b: Array.from(d.view.seats[5].reach) })).equity, 0.01, "equity");
  assert.match(lines[0], /offsuit Kx/);
  assert.ok(lines.every((l) => !/NaN|undefined|worth \d/.test(l)));
});

test("a raise into two players is priced against both folding", async () => {
  const d = await decision("pf|f r2.5 c f f", "AsKd");
  const { data, lines } = await reasons(d, 1);
  assert.ok(data.steal < data.raise.fold - 0.1, `${data.steal} against ${data.raise.fold}`);
  assert.ok(lines.some((l) => /everyone folds/.test(l)));
});

test("a line the charts never reached is left out", async () => {
  const { lines } = await reasons(await decision("pf|f f r2.5 r8 f f", "KhQh"), 0);
  assert.ok(!lines.some((l) => /folds 0% of the time/.test(l)), lines.join("\n"));
});

test("behind when called is not called a value bet", async () => {
  const { lines } = await reasons(await decision("btn-bb4-Kd8c5h|0", "JsJh"), 0);
  assert.ok(!lines.some((l) => /value bet: it has only/.test(l)) && lines.some((l) => /is (mainly protection: .* had \d+% equity|hard to name: \d+% of what continues)/.test(l)), lines.join("\n"));
});

test("a bet the solver makes is never called useless", async () => {
  const d = await decision("btn-bb4-Kd8c5h|0.1.1.Qs.0", "AcKc");
  const { lines } = await reasons(d, 0);
  assert.ok(d.freq[0] < 0.1 && !lines.some((l) => /of little use/.test(l)), lines.join("\n"));
});

test("a limper the solver never is gets called an assumption", async () => {
  const l = (await facts.gather(await decision("pf|c f f", "KsJs"), 2)).join("\n");
  assert.match(l, /never limps from UTG/);
  assert.doesNotMatch((await facts.gather(await decision("pf|f f f f c", "KsJs"), 1)).join("\n"), /never limps/);
});

test("the pot after a call is worked out", async () => {
  const d = await decision("btn-bb4-Kd8c5h|0", "AcKc");
  const { lines } = await reasons(d, 1);
  const n = await d.tree.node([...d.steps, 1]);
  const c = n.after(n.acts.findIndex((a) => a.t === "c"));
  assert.ok(lines.some((l) => l.includes(`the pot is ${Math.round(c.pot * 10) / 10} bb with ${Math.round(Math.min(...c.stacks) * 10) / 10} bb behind`)), `${c.pot} ${c.stacks}\n${lines.join("\n")}`);
});

test("several players: one opponent agrees with the engine, two are harder than one", async () => {
  const me = C.parse("AhQd");
  const board = C.parse("Qs8s5c");
  const any = C.COMBOS.map((_, c) => [c, 1]);
  const one = manyway(me, [any], board, 20000, rng(1));
  near(one, (await engine.equity({ a: [[C.combo(...me), 1]], b: any.filter(([c]) => !C.COMBOS[c].some((x) => [...me, ...board].includes(x))), board: "Qs8s5c" })).equity, 0.015, "equity");
  assert.ok(manyway(me, [any, any], board, 8000, rng(2)) < one - 0.05);
});

test("an unsolved spot gets ranges, price and an honest label", async () => {
  const seats = ["SB", "BB", "UTG", "HJ", "CO", "BTN"].map((name, i) => ({ name, stack: 97.5, bet: 0, folded: ![0, 1, 5].includes(i) }));
  const d = { street: 1, board: C.parse("Qs8s5c"), pot: 7.5, toCall: 0, seats, hero: { seat: 5, cards: C.parse("AhQd") }, history: [] };
  const l = (await openFacts(d, { stacks: Array(6).fill(100), log: "f f f r2.5 c c Qs8s5c x x".split(" ") })).join("\n");
  assert.match(l, /Estimated range of SB/);
  assert.match(l, /Against both opponents/);
  assert.match(l, /multiway solver/);
});

test("the tutor is told the reasons once, without the plainer lines they replace", async () => {
  const d = await decision("btn-bb4-Kd8c5h|0.1", "AsQh");
  const l = await facts.gather(d, 1);
  assert.equal(l.filter((x) => /whole range here/.test(x)).length, 1);
  assert.ok(!l.some((x) => /stops a bet with nothing/.test(x)));
  assert.ok(l.some((x) => gap(d).test(x)));
});
