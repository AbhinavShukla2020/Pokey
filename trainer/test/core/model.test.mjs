// Actions, decisions and grades; small helpers; what the chart and the table draw.
import "./own-chart.mjs";
import "../core/late-on.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import "./dom.mjs";
import { rawEngine } from "./shim.mjs";
import * as M from "../../web/js/model.js";
import * as U from "../../web/js/util.js";
import { cellClass, mixBars, mixFill, preflopCells, rangeGrid } from "../../web/js/grid.js";
import { pokerTable } from "../../web/js/table.js";
import { CLASS, classFrom, className, parse } from "../../web/js/cards.js";

const call = rawEngine();
const near = (a, b, tol, msg = "") => assert.ok(Math.abs(a - b) <= tol, `${msg} ${a} vs ${b}`);
const g = (freq, ev, i, pot = 10, street = 1) => M.grade({ freq, ev, pot, street }, i);

test("grades with values: the loss as a share of the pot decides", () => {
  const at = (loss) => g([1, 0], [5, 5 - loss], 1).grade; // pot 10
  assert.deepEqual([0, 0.049, 0.051, 0.249, 0.251, 0.79, 0.81, 9].map(at), ["good", "good", "inaccuracy", "inaccuracy", "mistake", "mistake", "blunder", "blunder"]);
  const x = g([1, 0], [5, 4], 1);
  assert.deepEqual([x.loss, x.share, x.score], [1, 0.1, 0]);
  assert.deepEqual(g([1, 0], [5, 4], 0), { grade: "best", loss: 0, share: 0, score: 100 });
});

test("grades: ties, mixes and noise are never held against the player", () => {
  assert.deepEqual([0, 1].map((i) => g([0.5, 0.5], [3, 3], i).grade), ["best", "best"]);
  assert.equal(g([0.97, 0.03], [3, 3], 1).score, 100, "rare but worth the same");
  assert.equal(g([0.8, 0.2], [3, 1], 1).grade, "good", "mixed in a fifth of the time");
  assert.equal(g([0.9, 0.1], [3, 1], 1).grade, "blunder");
  // The usual action, though the values say another one is better: right, but not called best.
  assert.equal(g([0.6, 0.4], [3, 3.5], 0).grade, "good");
  assert.equal(g([1, 0], [0, -3], 0).loss, 0, "never negative");
  assert.equal(g([0, 1], [-1, -1.02], 0).grade, "good", "negative values");
});

test("grades: never finer than the solution, and close choices say so", () => {
  const d = (loss, exploit, freq = [1, 0]) => ({ freq, ev: [5, 5 - loss], pot: 10, street: 1, view: { exploit } });
  assert.equal(M.grade(d(0.15, 0.002), 1).grade, "inaccuracy");
  assert.equal(M.grade(d(0.15, 0.02), 1).grade, "good", "1.5% of the pot means nothing at 2% accuracy");
  assert.equal(M.grade(d(0.35, 0.02), 1).grade, "unsure", "on a flop one action can be off by 3.5 times that");
  assert.equal(M.grade(d(0.75, 0.02), 1).grade, "inaccuracy");
  assert.deepEqual([1, 2, 3].map((street) => M.margin({ street, exploit: 0.01 })), [0.035, 0.07, 0.07]);
  assert.equal(M.margin({ street: 3, exploit: 0.0005 }), M.LATE_LINE);
  assert.equal(M.grade(d(3, 0.02), 1).grade, "blunder");
  assert.deepEqual([0, 1].map((i) => M.grade(d(0.03, 0), i).close), [true, true]);
  assert.deepEqual([0, 1].map((i) => M.grade(d(1, 0), i).close), [undefined, undefined]);
  assert.equal(M.grade({ freq: [0.6, 0.4], ev: null, pot: 4, street: 0 }, 1).close, true);
  assert.equal(M.attempt({ ...d(0.15, 0.02), acts: [{ t: "x" }, { t: "b", to: 3 }], hero: { seat: 0, cards: [1, 2] }, seats: [{ name: "BB" }], board: [3, 7, 11] }, 1).ac, 0.07);
});

test("grades without sizes: the kind of action decides", () => {
  const d = { acts: [{ t: "x" }, { t: "b", to: 3 }, { t: "b", to: 7 }], freq: [0.4, 0.05, 0.55], ev: [2, 1, 3], pot: 10, street: 1 };
  assert.deepEqual(M.byKind(d).map((x) => [x.kind, x.all, x.i]), [["check", [0], 0], ["raise", [1, 2], 2]]);
  assert.equal(M.grade(d, 1).score, 0);
  assert.equal(M.grade(d, 1, { simple: true }).grade, "best");
  assert.equal(M.grade({ ...d, freq: [0.02, 0.05, 0.93] }, 0, { simple: true }).grade, "blunder");
});

test("grades: tiny pots are not blown up", () => {
  assert.equal(g([1, 0], [0.1, 0.05], 1, 0.2).share, 0.05);
  assert.equal(g([1, 0], [0.1, 0.02], 1, 1.5, 0).share, 0.08 / 5, "before the flop, against 5 bb at least");
});

test("grades without values: how often the solver does it", () => {
  const f = (freq, i) => g(freq, null, i);
  assert.deepEqual(f([1, 0], 0), { grade: "best", loss: null, share: null, score: 100 });
  assert.equal(f([0.85, 0.15], 1).grade, "good");
  assert.equal(f([0.86, 0.14], 1).grade, "inaccuracy");
  assert.equal(f([0.96, 0.04], 1).grade, "inaccuracy");
  assert.equal(f([0.965, 0.035], 1).grade, "mistake");
  assert.equal(f([1, 0], 1).grade, "mistake");
  assert.equal(f([0.6, 0.4, 0], 2).grade, "mistake");
  assert.ok(["best", "good", "inaccuracy", "mistake", "blunder"].every((x, i, l) => !i || M.worse(l[i - 1], x) < 0));
});

test("labels", () => {
  const l = M.actLabel;
  assert.deepEqual([l({ t: "f" }), l({ t: "x" }), l({ t: "c", to: 2.5 })], ["Fold", "Check", "Call"]);
  assert.equal(l({ t: "b", to: 3.3 }, { pot: 10 }), "Bet 33%");
  assert.equal(l({ t: "b", to: 3.3 }), "Bet 3.3");
  assert.equal(l({ t: "r", to: 2.5 }), "Raise to 2.5");
  assert.equal(l({ t: "r", to: 2.5 }, { short: true }), "Raise");
  assert.equal(l({ t: "r", to: 100, allin: true }), "All-in 100");
  assert.equal(l({ t: "b", to: 100, allin: true }, { pot: 50, short: true }), "All-in");
  assert.equal(M.actSay("BTN", { t: "r", to: 100, allin: true }), "BTN raises to 100, all-in");
  assert.equal(M.actSay("BB", { t: "x" }), "BB checks");
  const acts = [{ t: "x" }, { t: "b", to: 3 }, { t: "b", to: 7 }, { t: "b", to: 90, allin: true }];
  assert.deepEqual(acts.map((a) => M.actColor(a, acts)), ["var(--call)", "var(--bet1)", "var(--bet2)", "var(--jam)"]);
  for (const n of [2, 3, 4, 5, 6]) {
    assert.equal(M.SEATS[n].length, n);
    assert.deepEqual([...M.order(n)].sort(), Array.from({ length: n }, (_, i) => i));
    // The engine asks the seats in the order the app names them.
    const line = [];
    for (const seat of M.order(n).slice(0, -1)) {
      assert.equal(call({ op: "preflop", line, players: n }).seat, seat);
      line.push("f");
    }
  }
});

test("a preflop decision and its record", () => {
  const line = ["f", "f", "f", "r2.5", "f"];
  const pf = call({ op: "preflop", line });
  const cards = parse("AhQd");
  const d = M.preflopDecision(pf, line, cards, { drill: "x", title: "BB vs BTN" });
  assert.deepEqual([d.pot, d.toCall, d.street, d.hero.seat, d.key], [4, 1.5, 0, 1, "pf|f f f r2.5 f"]);
  assert.deepEqual(d.history, ["UTG folds", "HJ folds", "CO folds", "BTN raises to 2.5", "SB folds"]);
  assert.deepEqual(d.seats.map((s) => [s.name, s.stack, s.bet, s.folded, s.button, s.hero]), [
    ["SB", 99.5, 0.5, true, false, false], ["BB", 99, 1, false, false, true], ["UTG", 100, 0, true, false, false],
    ["HJ", 100, 0, true, false, false], ["CO", 100, 0, true, false, false], ["BTN", 97.5, 2.5, false, true, false]]);
  assert.deepEqual(d.freq, pf.grid[classFrom("AQo")]);
  const a = M.attempt(d, 1);
  assert.deepEqual([a.k, a.d, a.p, a.a, a.l, a.pot], [d.key, "x", "BB", 1, null, 4]);
  a.acts.map(M.readAct).forEach((x, i) => {
    assert.equal(x.t, d.acts[i].t);
    assert.equal(x.allin, !!d.acts[i].allin);
    if (d.acts[i].to !== undefined) assert.equal(x.to, d.acts[i].to);
  });
  assert.deepEqual(M.readAct("r100!"), { t: "r", to: 100, allin: true });
  const mix = M.preflopMix(call({ op: "preflop", line: [] }));
  near(mix.mix.reduce((x, y) => x + y), 1, 0.002);
  near(mix.combos, 1326, 0.01);
  near(M.preflopMix(pf).combos, 1326, 0.01, "the big blind still has everything");
});

test("action values, where they exist, fit the strategy", () => {
  const w = JSON.parse(fs.readFileSync(new URL("../../web/data/worth.json", import.meta.url)));
  let [n, off] = [0, 0];
  for (const [k, rows] of Object.entries(w)) {
    const [players, stack, line] = k.split("|");
    const pf = call({ op: "preflop", line: line ? line.split(" ") : [], players: +players, stack: +stack });
    assert.equal(pf.acts.length, rows.length, k);
    rows.forEach((r, i) => {
      assert.ok(r.length === 169 && r.every(Number.isInteger), k);
      if (pf.acts[i].t === "f") assert.ok(r.every((x) => x === 0), "folding is worth nothing " + k);
    });
    pf.grid.forEach((q, c) => {
      if (!q || pf.seats[pf.seat].reach[c] < 0.05) return;
      n++;
      const ev = rows.map((r) => r[c] / 100);
      off += Math.max(...ev) - ev[q.indexOf(Math.max(...q))] > 0.08 * Math.max(5, pf.pot);
    });
  }
  assert.ok(off <= n * 0.02, `the usual action looks like a blunder for ${off} of ${n} hands`);
});

test("helpers", () => {
  assert.deepEqual([5.5, 12, 0.25, 19.999, 20.04, -0, -0.001, 1 / 3, 101.25].map(U.bb), ["5.5", "12", "0.25", "20", "20", "0", "0", "0.33", "101.3"]);
  assert.deepEqual([U.signed(1.5), U.signed(-1.5), U.signed(0)], ["+1.50", "\u22121.50", "0.00"]);
  assert.equal(U.pct(0.256), "26%");
  const n = [0, 0, 0];
  for (let i = 0; i < 30000; i++) n[U.draw([0.2, 0, 0.8])]++;
  assert.equal(n[1], 0);
  near(n[0] / 30000, 0.2, 0.02);
  assert.equal(U.draw([0, 0, 1]), 2);
  assert.equal(U.day(new Date(2026, 0, 5, 23, 59).getTime()), "2026-01-05");
  assert.equal(new Set(Array.from({ length: 2000 }, U.uid)).size, 2000);
  assert.ok(/^[\w-]+$/.test(U.uid()));
  // Text is never read as HTML.
  const md = U.markdown("# Hi\n**bold** <img src=x onerror=alert(1)>\n- one\n- two\n\n| a | b |\n|---|---|\n| 1 | 2 |");
  assert.deepEqual(md.children.map((x) => x.localName), ["h4", "p", "ul", "div"]);
  assert.equal(md.children[1].textContent, "bold <img src=x onerror=alert(1)>");
  assert.equal(md.children[2].children.length, 2);
});

test("chart: 169 cells in the usual order, coloured by share", () => {
  const seen = new Set();
  for (let r = 0; r < 13; r++) for (let c = 0; c < 13; c++) seen.add(cellClass(r, c));
  assert.equal(seen.size, 169);
  const acts = [{ t: "f" }, { t: "c", to: 2.5 }, { t: "r", to: 9 }];
  assert.equal(mixFill([0.5, 0.25, 0.25], acts), "linear-gradient(90deg, var(--bet1) 0.0% 25.0%,var(--call) 25.0% 50.0%,var(--fold) 50.0% 100.0%)");
  assert.equal(mixFill([0, 0, 0], acts), "linear-gradient(90deg, transparent 0.0% 100%)");
  const pf = call({ op: "preflop", line: ["f", "f"] });
  const grid = rangeGrid({ cells: preflopCells(pf) });
  assert.equal(grid.children.length, 169);
  assert.deepEqual([0, 1, 13, 168].map((i) => grid.children[i].children[1].textContent), ["AA", "AKs", "AKo", "22"]);
  grid.children.forEach((b) => assert.equal(className(+b.dataset.k), b.children[1].textContent));
  assert.match(grid.children[0].attrs["aria-label"], /^AA: Fold \d+%, Raise to 2.5 \d+%$/);
  const bars = mixBars(acts, [0.5, 0.25, 0.25], { ev: [0, 1.2, 1.2] });
  assert.deepEqual(bars.children.map((r) => r.all("top").length), [0, 1, 1]);
  assert.equal(bars.children[1].textContent, "Call25%1.20 bb");
});

test("table: the player at the bottom, the next seat to act on their left", () => {
  const line = ["f", "f", "r2.5"];
  const pf = call({ op: "preflop", line });
  const el = pokerTable(M.preflopDecision(pf, line, parse("AhQd")));
  const seats = el.all("seat");
  assert.equal(seats.length, 6);
  const at = (i) => [parseFloat(seats[i].style.vals.left), parseFloat(seats[i].style.vals.top)];
  near(at(5)[0], 50, 1e-6, "button is the player");
  assert.ok(at(5)[1] > 85);
  assert.ok(at(0)[0] < 50 && at(0)[1] > 50, "small blind, next clockwise, at the lower left");
  assert.ok(at(4)[0] > 50, "cutoff on the right");
  assert.ok(seats[2].className.includes("out") && !seats[4].className.includes("out"));
  assert.deepEqual(el.all("bet").map((b) => b.textContent), ["0.5", "1", "2.5"]);
  assert.match(el.all("pot")[0].textContent, /^Pot 4$/);
  assert.equal(CLASS.length, 1326);
});

test("the price of a call leaves out what the caller cannot win", () => {
  const seat = (stack, bet, hero) => ({ stack, bet, hero });
  // 20 in the middle, a bet of 60, and 30 behind: 30 wins 50, not 80.
  const short = { pot: 80, toCall: 30, seats: [seat(30, 0, true), seat(40, 60)], hero: { seat: 0 } };
  assert.equal(M.price(short).win, 50);
  assert.equal(M.price(short).need, 0.375);
  // The same with a side pot between two others.
  const side = { pot: 140, toCall: 30, seats: [seat(30, 0, true), seat(40, 60), seat(0, 60)], hero: { seat: 0 } };
  assert.equal(M.price(side).win, 80);
  // With enough behind nothing changes, and money already put in on this street counts.
  assert.equal(M.price({ pot: 21, toCall: 7, seats: [seat(90, 3, true), seat(90, 10)], hero: { seat: 0 } }).need, 0.25);
  assert.equal(M.price({ pot: 9, toCall: 0, seats: [seat(9, 0, true), seat(9, 0)], hero: { seat: 0 } }).need, 0);
});
test("a loss is measured against what the player can win, not against chips above their stack", () => {
  const seat = (stack, bet) => ({ stack, bet, folded: false });
  // 10 bb in the middle, an all-in of 100 against 10 bb behind: 20 bb can be won, not 110.
  const d = { street: 3, pot: 110, toCall: 10, hero: { seat: 0 }, seats: [seat(10, 0), seat(0, 100)], freq: [0, 1], ev: [0, 3], acts: [{ t: "f" }, { t: "c" }] };
  assert.equal(M.grade(d, 0).share, 0.15);
  assert.equal(M.grade(d, 0).grade, "blunder");
});

test("the margin after the flop goes with how far the app solves each street", async () => {
  const { LIMIT } = await import("../../web/js/flop-pool.js");
  const { LATE } = await import("../../web/js/tree.js");
  // Measured in these pairs, against far finer solves. Whoever changes a target or a factor has to measure the other again: a flop solved
  // on to 0.15% with the factor of 0.5% marks five times as many right answers wrong. On a river the half percent that every margin has at
  // least decides since it is solved to 0.01%; measured with that in tree.js.
  assert.deepEqual([[LIMIT.target, M.SPREAD[1]], [LATE.turn.target, M.SPREAD[2]], [LATE.river.target, M.SPREAD[3]]], [[0.005, 3.5], [0.002, 7], [0.0001, 7]]);
});

test("a label reads right after \"to\"", () => {
  assert.deepEqual([{ t: "f" }, { t: "r", to: 2.5 }, { t: "r", to: 100, allin: true }].map((a) => M.toDo(M.actLabel(a))), ["fold", "raise to 2.5", "go all-in 100"]);
});

test("beside a wrong answer every play is named that would have been right", () => {
  const acts = [{ t: "f" }, { t: "c", to: 1 }, { t: "r", to: 2.5 }];
  const at = (freq, i, more = {}) => M.betterThan({ acts, freq, ev: null, pot: 1.5, street: 0, ...more }, i);
  assert.deepEqual(at([0.51, 0, 0.49], 1), [0, 2], "fifty-fives under the gun: fold or raise, only the limp is wrong");
  assert.deepEqual(at([0.95, 0, 0.05], 1), [0]);
  const bets = { acts: [{ t: "x" }, { t: "b", to: 3 }, { t: "b", to: 7 }, { t: "b", to: 13 }], pot: 10, street: 1 };
  assert.deepEqual(at([0.6, 0.4, 0, 0], 3, { ...bets, ev: [5, 5, 4.5, 3] }), [0, 1], "another size of the same play");
  assert.deepEqual(M.betterThan({ ...bets, freq: [0.6, 0.4, 0, 0], ev: [5, 5, 4.5, 3] }, 3, { simple: true }), [0], "without sizes a bet is not better than a bet");
});
