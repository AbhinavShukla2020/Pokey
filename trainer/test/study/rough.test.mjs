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

test("a chart marks a tie as one, and nothing else", async (t) => {
  globalThis.pokeyTsolver = "off"; // the ties were measured on our own chart
  t.after(() => delete globalThis.pokeyTsolver);
  for (const [n, folds] of [[6, 0], [6, 3], [8, 2], [7, 4]]) {
    const pf = await E.preflop(f(folds), conf(n));
    const by = file.marks[n - 1 - folds];
    const grey = pf.measured.filter(N.eitherWay);
    if (n - 1 - folds === 2) assert.ok(grey.length > 3, `${n} seats, ${folds} folds: ${grey.length}`); // the button: the first seat has none left since more of its hands are out (apart.js)
    for (const o of pf.measured) {
      const name = C.className(o.k);
      const [mark, value, error] = by[name];
      const says = N.openSay(o);
      if (error > 0.05) assert.doesNotMatch(says, /ither way|next to nothing/, `${name}: too rough for a tie`);
      if (!N.eitherWay(o)) assert.doesNotMatch(says, /ither way/, name);
      else assert.ok(mark === "close" && error <= 0.05 && Math.abs(value) <= Math.max(0.02, error) && pf.grid[o.k].every((x) => x > 0.005), name);
      assert.equal(!!N.turnedSay(o), o.turned, name);
    }
  }
  const at = async (line, c) => !!(await E.preflop(line, c)).measured;
  for (const [l, c, why] of [[[], conf(8), "the first seat of eight"], [["f"], conf(8), "the second"], [[], conf(6, 40), "other stacks"], [["f", "f", "r2.5"], conf(6), "answers to a raise"], [f(4), conf(6), "the small blind"]]) assert.ok(!(await at(l, c)), `${why}: not measured`);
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
