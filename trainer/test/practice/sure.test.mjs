// Practice kept to the spots the solver is sure of (web/js/trust.js): what is let in, and that nothing else is ever dealt.
import "../core/own-chart.mjs";
import "../core/late-on.mjs"; // looks at kinds of spots that are closed for players now (trust.js), for itself
import test, { after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
globalThis.pokeyAllSpots = false;
process.env.LISTED = "1";
const { load, stop } = await import("../tutor/app.mjs");
const T = await load("trust.js");
const D = await load("drills.js");
const L = await load("late-drills.js");
const S = await load("store.js");
const { isOdd } = { isOdd: (await load("model.js")).doubtful };
after(stop);
const yes = (l, o) => assert.ok(T.sureLine(l.split(" ").filter(Boolean), o), l);
const no = (l, o) => assert.ok(!T.sureLine(l.split(" ").filter(Boolean), o), l || "UTG");

test("opens and the big blind's answer to one raise are in, everything rarer is out", () => {
  ["", "f", "f f", "f f f", "f f f r2.5 f", "R f f f f", "f f R f f"].forEach((l) => yes(l));
  // A raise faced from another seat: what most calls are worth there cannot be told yet.
  ["r2.5", "f f R", "f f f r2.5", "r2.5 f f"].forEach((l) => no(l));
  // the small blind, limps, 3-bets, callers in between, big opens, all-ins
  ["f f f f", "c", "f f c f", "f f f r2.5 f r11", "r2.5 c", "r2.5 f f c f", "f f f r4.2 f", "f f f a f", "f f f f r3"].forEach((l) => no(l));
  // The big blind's answers were checked for 2, 2.5 and 3 bb, each by itself; the charts answer every small raise in the very same way.
  ["f f f r2 f", "f f f r3 f", "r3 f f f f", "f r2 f f f"].forEach((l) => yes(l));
  ["f f f r2.2 f", "f f f r2.75 f", "r2.2 f f f f", "f f r3.5 f f"].forEach((l) => no(l));
  no("f f", { stack: 40 });
  // Bigger tables: the same lines once the extra seats have folded (test/eight/same.test.mjs), and nothing while one of those is in or to act.
  yes("f f", { n: 8 });
  no("f", { n: 8 });
  no("", { n: 7 });
  no("r2.5 f f f f f f", { n: 8 });
});
test("after the flop: a raise from a seat whose flops have grades (FLOP_OPENERS), and only the big blind called", () => {
  [["btn", "f f f r2.5 f c"], ["utg", "r2.5 f f f f c"], ["hj", "f r2.5 f f f c"], ["co", "f f R f f c"]].forEach(([who, l]) => (T.openerShut(who) ? no : yes)(l, { flop: true }));
  ["r2.5 f f c f f", "f f R c f f", "f f f f r3 c", "f f f f c x", "f f f r2.5 c f", "f f f r2.5 f r11 c", "r2.5 f f c f c", "f f f r2.5 f"].forEach((l) => no(l, { flop: true }));
  no("f f f r2.5 f c", { flop: true, stack: 60 });
});
test("an answer on any flop of the library counts just where the line before the flop is sure", async () => {
  const { matches } = JSON.parse(fs.readFileSync(new URL("../../library.json", import.meta.url)));
  const six = Object.entries(matches).filter(([, l]) => typeof l === "string");
  const sure = six.filter(([, l]) => T.sureLine(l.split(" "), { flop: true })).map(([m]) => m);
  for (const [m] of six) assert.equal(D.isSure({ k: `${m}-Kd8c5h|0`, s: 1 }), sure.includes(m), m);
  assert.deepEqual(sure.sort(), ["btn", "co", "hj", "utg"].filter((w) => !T.openerShut(w)).map((w) => `${w}-bb`));
  // Somebody else called, or there was a 3-bet: stored, and dealt only where every kind of spot is asked for.
  for (const m of ["co-btn", "hj-btn", "utg-btn", "hj-co", "utg-co", "utg-hj", "btn-sb", "co-sb", "hj-sb", "utg-sb", "hj-btn3", "utg-btn3", "utg-co3", "utg-hj3", "utg-sb3", "hj-bb3", "utg-bb3"]) assert.ok(matches[m] && !sure.includes(m), m);
});
test("the list has only such drills, and all of them deal nothing else", async () => {
  const late = L.LATE_DRILLS.map((d) => d.id).filter((id) => T.SURE.has(id)); // sure too, in a list of their own: the day and Endless do not deal them by themselves
  assert.deepEqual([...D.DRILLS.map((d) => d.id), ...late].sort(), [...T.SURE].sort());
  for (const d of D.DRILLS.filter((x) => !x.street)) for (let i = 0; i < 40; i++) {
    const x = await d.make({ wide: false });
    assert.ok(T.sureLine(x.line, { n: x.seats.length, stack: x.stackSize }), `${d.id}: ${x.key}`);
    assert.ok(!isOdd(x), x.key);
    assert.ok(D.isSure({ k: x.key, c: x.hero.cards, acts: x.acts }), x.key); // of the 3-bets only some hands are sure
  }
});
test("the big blind against a raise that was never checked: not dealt, not graded, and old answers count for nothing", async () => {
  const [{ parse }, M, G] = await Promise.all(["cards.js", "model.js", "guessed-answers.js"].map(load));
  const deal = D.DRILLS.find((d) => d.id === "bb-defend");
  const dealt = {};
  for (let i = 0; i < 120; i++) { const d = await deal.make({ wide: false }); const r = d.line.find((t) => t !== "f"); dealt[r] = (dealt[r] || 0) + 1; assert.ok(!d.unsure && d.worth, d.key); }
  assert.deepEqual(Object.keys(dealt).sort(), ["r2", "r2.5", "r3"], JSON.stringify(dealt));
  assert.ok(Object.values(dealt).every((n) => n > 10), JSON.stringify(dealt));
  for (const [r, n, ok] of [["r2", 6, true], ["r2.2", 6], ["r3", 6, true], ["r3.5", 6], ["r2.2", 8], ["r3", 8, true], ["r2.5", 6, true], ["r2.5", 8, true]]) {
    const k = M.preKey([...Array(n - 6).fill("f"), r, "f", "f", "f", "f"], 100, n);
    const d = await D.replay({ k, c: parse("AsTh"), d: "bb-defend" });
    d.acts.forEach((_, i) => ok || assert.ok(!M.counts(M.grade(d, i)), `${k} ${i}`));
    assert.equal(d.unsure === "other size", !ok, k);
    if (ok) assert.ok(d.acts.some((_, i) => M.counts(M.grade(d, i))), `${k}: nothing is graded`); // not each play: one that our own value has behind is no longer called right (test/core/behind.test.mjs)
    // An answer from before the lists for 2 and 3 bb counts only if they bear its grade out (all of it: test/core/bb-sizes.test.mjs). Folding ATo is wrong at none of them. At 2.5 bb an old "right" goes only where our own value has another play ahead (behind() in guessed-answers.js).
    for (const g of ["best", "mistake"]) assert.equal(G.noLonger({ k, s: 0, g, a: 0, c: d.hero.cards, b: [], acts: d.acts.map((a) => a.t + (a.to ?? "")), f: [84, 0, 16] }), r === "r2.5" ? g === "best" && !!M.grade(d, 0, { simple: true }).behind : !ok || (M.grade(d, 0).score < 100) !== (g === "mistake"), `${k} ${g}`);
  }
});
test("missed spots of other kinds wait", () => {
  assert.ok(!D.isSure({ k: "mw|abc|1" }));
  assert.ok(!D.isSure({ k: "pf|f f f r2.5 f r11" }));
  assert.ok(!D.isSure({ k: "pf|f f|40" }) && !D.isSure({ k: "pf|f|100|8" }) && D.isSure({ k: "pf|f f|100|8" }));
  assert.ok(D.isSure({ k: "f:f-f-f-r2.5-f-c:100:Kd8c5h|0.1" }));
  assert.ok(!D.isSure({ k: "f:f-f-f-r2.5-f-r11-c:100:Kd8c5h|0.1" }) && !D.isSure({ k: "f:f-f-f-r2.5-f-c:60:Kd8c5h|0.1" }));
});
test("with all spots chosen everything is back", () => {
  S.put("meta", "settings", { allSpots: true });
  D.offer();
  assert.ok(D.DRILLS.length > T.SURE.size && D.DRILLS.some((d) => d.multi));
  S.put("meta", "settings", { allSpots: false });
  D.offer();
  assert.equal(D.DRILLS.length, T.SURE.size - L.LATE_DRILLS.filter((d) => T.SURE.has(d.id)).length);
});
