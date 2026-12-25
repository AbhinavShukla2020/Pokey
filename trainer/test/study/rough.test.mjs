// What Study owns up to on a chart: hands that may as well be opened as folded, calls outside the big blind, and seats that only borrow
// the six-handed chart. Also what the setup says of the player's table. node --test trainer/test/study/rough.test.mjs
import test, { after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { load, stop } from "../tutor/app.mjs";
const [N, E, S, M, C, P, U] = await Promise.all(["close-opens.js", "engine.js", "seats.js", "model.js", "cards.js", "tutor-facts.js", "setup.js"].map(load));
after(stop);
const file = JSON.parse(fs.readFileSync(new URL("../../web/data/close-opens.json", import.meta.url)));
const f = (n) => Array(n).fill("f");
const conf = (players, stack = 100) => ({ players, stack });
const named = (m) => new Map([...m].map(([k, v]) => [C.className(k), v]));

test("a chart marks the hands that were measured to be close, and only where they were", async () => {
  await N.closeOpens();
  for (const [n, folds] of [[6, 0], [6, 3], [8, 2]]) {
    const pf = await E.preflop(f(folds), conf(n));
    const even = named(N.evenHands(pf, f(folds), conf(n)));
    const by = file.marks[n - 1 - folds];
    assert.ok(even.size > 10, `${n} seats, ${folds} folds: ${even.size}`);
    for (const [name, how] of even) {
      assert.equal(how, Math.abs(by[name]) <= 0.05 ? "even" : "near", name);
      const q = pf.grid.find((_, k) => C.className(k) === name);
      assert.ok(q.every((x) => Math.round(x * 100) > 0), `${name} is played both ways in the chart`);
    }
    // The same hands Practice leaves ungraded, for a choice against the chart.
    for (const [name] of even) {
      const k = pf.grid.findIndex((_, i) => C.className(i) === name);
      const i = pf.grid[k][0] < 0.5 ? 0 : 1;
      if (pf.grid[k][i] >= 0.5) continue;
      const cards = C.COMBOS[C.CLASS.indexOf(k)];
      assert.ok(N.tooClose({ key: M.preKey(f(folds), 100, n), line: f(folds), acts: pf.acts, freq: pf.grid[k], hero: { cards } }, i), name);
    }
  }
  const at = async (line, c) => N.evenHands(await E.preflop(line, c), line, c).size;
  assert.equal(await at([], conf(8)), 0, "the first seat of eight was not measured");
  assert.equal(await at(["f"], conf(8)), 0);
  assert.equal(await at([], conf(6, 40)), 0, "nor were other stacks");
  assert.equal(await at(["f", "f", "r2.5"], conf(6)), 0, "nor answers to a raise");
  assert.match(N.evenSay(C.CLASS[0], "even"), /^Either way is fine/);
  assert.doesNotMatch(N.evenSay(C.CLASS[0], "near"), /fine/);
});

test("calls of one raise are called rough outside the big blind, and nowhere else", async () => {
  const rough = async (line, players = 6) => P.roughCalls(await E.preflop(line, conf(players)), line);
  for (const l of [["r2.5"], ["f", "f", "r2.5"], ["f", "f", "f", "r2.5"]]) assert.ok(await rough(l), l.join(" "));
  assert.ok(await rough(["f", "f", "r2.5", "f"], 8));
  for (const l of [[], ["f", "f", "f"], ["f", "f", "f", "r2.5", "f"], ["f", "f", "r2.5", "c"], ["c"]]) assert.ok(!(await rough(l)), l.join(" "));
  assert.ok(!(await rough(["r2.5"], 2)), "heads-up it is the big blind that calls");
});

test("the seats before the lojack are told that the chart is six-handed", () => {
  const at = (line, n, me, foe = null) => (S.beforeLojack(line, n) ? S.tighter(line, M.SEATS[n], M.SEATS[n].indexOf(me), foe && M.SEATS[n].indexOf(foe)) : "");
  assert.equal(at([], 8, "UTG"), "Six-handed chart, play tighter here. It is made for five players behind UTG, not 7.");
  assert.equal(at(["f"], 8, M.SEATS[8][3]), `Six-handed chart, play tighter here. It is made for five players behind ${M.SEATS[8][3]}, not 6.`);
  assert.match(at([], 7, "UTG"), /not 6\.$/);
  assert.match(at(["r2.5", "f", "f"], 8, "HJ", "UTG"), /At eight seats UTG raises with fewer hands/);
  assert.match(at(["r2.5", "f", "f", "f", "f", "r8", "f", "f"], 8, "UTG", "BTN"), /one is in the pot/);
  assert.equal(at(["f", "f"], 8, "LJ"), "", "with those folded it fits");
  assert.equal(at([], 6, "UTG"), "");
});

test("the setup promises what Practice deals", () => {
  const live = { stakes: "live $1/$2", seats: 8, money: true, opens: 4 };
  assert.equal(U.said(live, { sure: true, trained: false }), "Practice deals 8 seats, amounts in dollars, 1 bb is $2, opens of 2 to 3 bb");
  assert.match(U.said(live, { sure: false, trained: false }), /^Practice deals 6 seats.*opens of 4 to 5 bb$/);
  assert.match(U.said(live, { sure: false, trained: true }), /^Practice deals 8 seats.*opens of 4 to 5 bb$/);
});
