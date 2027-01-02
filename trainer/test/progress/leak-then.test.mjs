// Leaks then and now (js/leak-then.js): what is called smaller or larger, what is not, and that old answers count by the rules of today.
//   node --test trainer/test/progress/leak-then.test.mjs   (PLAYERS=n for more simulated players)
import "../core/late-on.mjs"; // looks at kinds of spots that are closed for players now (trust.js), for itself
import test from "node:test";
import assert from "node:assert/strict";
import { stopWorkers } from "../core/shim.mjs";
import { DAY, WHO, flatten, live } from "./players.mjs";
import { poolOf } from "./run.mjs";
import { loadApp } from "./the-app.mjs";
const { LATELY, comparable, thenNow, thenSay } = await import("../../web/js/leak-then.js");
const { analyse } = await import("../../web/js/leaks.js");
const { lateLine } = await import("../../web/js/model.js");
const pool = await poolOf();
const app = await loadApp();
test.after(stopWorkers);

const NOW = Date.UTC(2026, 11, 31);
/** One answer facing a turn bet; `fold`: wrong, by `share` of the pot. */
const turn = (t, fold, share = 0.2, o = {}) => ({ t, k: "x|1", d: "turn-defence", s: 2, c: [44, 16], b: [46, 24, 13, 0], n: "BB vs BTN, raised pot", p: "BB", a: fold ? 0 : 1, acts: ["f", "c", "r30"], f: [2, 95, 3], e: [0, 10 * share, 0], pot: 10, tc: 4, g: fold ? "blunder" : "best", l: fold ? 10 * share : 0, ...o });
const run = (n, from, wrong, share, o) => Array.from({ length: n }, (_, i) => turn(NOW - from * DAY + i * 6e4, i % 10 < wrong, share, o));
const flat = (l) => flatten([{ start: 1, hands: l }]);
const ID = "facing-fold-turn";

test("smaller, larger, no clear change and too early are told apart", () => {
  const say = (l) => { const x = thenNow(ID, flat(l), NOW); return x.why ? `${x.say} ${x.why}` : x.say; };
  assert.equal(say([...run(60, 50, 7), ...run(50, 10, 1)]), "smaller");
  assert.equal(say([...run(60, 50, 1), ...run(50, 10, 7)]), "larger");
  assert.equal(say([...run(60, 50, 5), ...run(50, 10, 4)]), "same");
  assert.equal(say([...run(60, 50, 7), ...run(12, 10, 0)]), "early now");
  assert.equal(say(run(40, 10, 7)), "early before");
  assert.equal(say(run(60, 10, 7)), "same", "with nothing from before three weeks, the later half against the earlier one");
  assert.equal(say([...run(60, 50, 7, 0.4), ...run(50, 10, 1, 0.1)]), "early unlike", "cheap mistakes are not held against dear ones");
  assert.equal(thenNow("no such thing", [], NOW), null);
});

test("old answers count by the rules of today", () => {
  const under = lateLine(2) * 0.8; // called wrong once, without a grade today
  const old = run(60, 50, 7, under, { ac: 0.005 });
  assert.equal(flat(old).filter((h) => h.lost > 0).length, 0);
  assert.notEqual(thenNow(ID, flat([...old, ...run(50, 10, 1)]), NOW).say, "smaller", "so they cannot make a leak look smaller");
});

test("own hands: undated ones and the two sources are not mixed", () => {
  const l = [...run(5, 50, 1).map((h) => ({ ...h, own: "Entered by you1" })), ...run(9, 10, 1).map((h) => ({ ...h, own: "PokerStars7" })), { ...turn(3, true), own: "PokerStars8" }];
  const c = comparable(l);
  assert.equal(c.length, 9);
  assert.ok(c.every((h) => h.own === "PokerStars7"));
});

test("the words claim no more than was found", () => {
  const x = (say, why, now, before) => thenSay({ id: ID }, { say, why, now, before, need: 5 });
  const all = [x("smaller", null, { n: 50, o: 5 }, { n: 60, o: 40 }), x("larger", null, { n: 50, o: 35 }, { n: 60, o: 6 }), x("same", null, { n: 50, o: 20 }, { n: 60, o: 30 }), x("early", "now", { n: 20, o: 5 }, { n: 60, o: 40 }), x("early", "before", { n: 50, o: 5 }, { n: 6, o: 4 }), x("early", "unlike", { n: 50, o: 5 }, { n: 60, o: 40 })];
  all.forEach((s, i) => { assert.equal(/that is sure/.test(s.head), i < 2); assert.ok(s.next && !/%|\u2014/.test(s.head + s.text + s.next)); });
  assert.doesNotMatch(x("smaller", null, { n: 50, o: 30 }, { n: 60, o: 30 }).text, /\d/, "counts that point the other way are not shown");
});

test("simulated players: those who change nothing are seldom told of a change", () => {
  const n = +process.env.PLAYERS || 4;
  const tell = { players: 0, looks: 0, smaller: 0, larger: 0, same: 0, early: 0, fooled: [] };
  // Looked at every week from the fourth to the tenth, so each of them has several chances to be told something by luck.
  const names = Object.keys(WHO).filter((k) => (process.env.NAMES ? k.startsWith(process.env.NAMES) : WHO[k].habit && !WHO[k].mood));
  for (let i = +process.env.FROM || 0; i < (+process.env.FROM || 0) + n; i++) {
    const name = names[i % names.length];
    const told = new Set();
    let had = false;
    live(WHO[name], { pool, app: app(), seed: 900 + i * 17, days: 70, perDay: 30, each: 7, look({ day, t, sessions }) {
      if (day < 27) return;
      const all = flatten(sessions);
      for (const l of analyse(sessions).leaks) { const x = thenNow(l.id, all, t); had = true; tell.looks++; tell[x.say]++; if (/smaller|larger/.test(x.say)) told.add(`${name}: ${l.id} ${x.say} ${x.now.o}/${x.now.n} ${x.before.o}/${x.before.n}`); }
    } });
    tell.players += had;
    if (told.size) tell.fooled.push([...told].join("; "));
    if (process.env.SHOW) console.log(i, name, had, [...told].join("; "));
  }
  console.log(JSON.stringify(tell, null, 1));
  assert.ok(tell.players >= n / 4, "leaks were found");
  if (!process.env.NAMES) assert.ok(tell.fooled.length <= Math.max(1, 0.05 * tell.players));
});
