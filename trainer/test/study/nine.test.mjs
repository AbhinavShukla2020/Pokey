// The first seats of a table of seven or eight show TSolver's opening chart, named as its own and never graded, and nothing answers an open from there.   node --test trainer/test/study/nine.test.mjs
import test, { after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { drills, load, stop } from "../tutor/app.mjs";
const [X, E, M, C, T, P, S] = await Promise.all(["nine.js", "engine.js", "model.js", "cards.js", "tutor-facts.js", "tutor-spot.js", "study-columns.js"].map(load));
after(stop);
const web = new URL("../../web/", import.meta.url);
const file = JSON.parse(fs.readFileSync(new URL("data/tsolver-nine.json", web)));
const FIRST = [[8, [], "7", "UTG1"], [8, ["f"], "6", "UTG2"], [7, [], "6", "UTG2"]];
const shown = async (line, players, more = {}) => X.inPlace(await E.preflop(line, { players, stack: 100, ...more }), line, { players, stack: 100, ...more });
const k = (h) => Array.from({ length: 169 }, (_, i) => C.className(i)).indexOf(h);

test("each of the first seats has the chart with as many players behind, hand by hand", async () => {
  for (const [n, line, behind, seat] of FIRST) {
    const pf = await shown(line, n), by = new Map(file.behind[behind].open.split(",").map((x) => x.split(":")));
    assert.equal(pf.nine.seat, seat);
    assert.equal(n - 1 - line.length, +behind);
    let sum = 0;
    for (let i = 0; i < 169; i++) {
      const h = C.className(i), want = by.has(h) ? +(by.get(h) ?? 1) : 0;
      assert.ok(Math.abs(pf.grid[i][1] - want) < 1e-9 && Math.abs(pf.grid[i][0] + want - 1) < 1e-9, h);
      sum += want * C.classSize(i);
    }
    assert.equal([...by.keys()].filter((h) => k(h) < 0).length, 0, "no hand that is none");
    assert.ok(Math.abs(pf.nine.share - sum / 1326) < 1e-9 && pf.nine.share > 0.12 && pf.nine.share < 0.155, `${seat}: ${pf.nine.share}`);
    const own = M.preflopMix(await E.preflop(line, { players: n })).mix[1];
    assert.ok(own > pf.nine.share + 0.02, "tighter than our own chart of six seats");
    assert.ok(S.trained(pf) && !pf.measured && !pf.worth, "no value and no check of ours is laid over it");
  }
});

test("it says whose it is and what it assumes, and never that a play is right", async () => {
  for (const [n, line] of FIRST) {
    const { nine, grid } = await shown(line, n);
    const say = X.nineSay(nine);
    for (const w of [/^TSolver's chart, not ours/, /nine seats/, /0\.6 big blinds/, /only one caller/, /nothing here is graded|nothing is graded here/]) assert.match(say, w);
    for (const t of [say, X.nineWhy(nine), ...[0, 50, 168].map((i) => X.nineWhy(nine, C.className(i), grid[i][1])), X.NO_CHART]) assert.doesNotMatch(t, /\b(correct|mistake|right play|wrong|undefined|NaN)\b|—/, t);
  }
  assert.match(X.nineWhy((await shown([], 8)).nine), /about one hand in eight .*Seven players/);
  assert.match(X.nineWhy((await shown([], 7)).nine), /about one hand in seven .*Six players/);
});

test("every other seat, table and stack keeps its own chart", async () => {
  for (const [line, n, more] of [[[], 6], [["f", "f"], 8], [["f"], 7], [["f", "f", "r2.5"], 8], [["f", "f", "f", "f", "r2.5"], 8], [[], 2], [[], 8, { stack: 40 }], [[], 7, { stack: 200 }]]) {
    const pf = await E.preflop(line, { players: n, stack: 100, ...more });
    assert.equal(await X.inPlace(pf, line, { players: n, stack: 100, ...more }), pf, `${n} ${line.join(" ")}`);
  }
  const pf = await E.preflop([], { players: 8 });
  assert.equal(await X.inPlace(pf, [], { players: 8, stacks: [100, 100, 60, 100, 100, 100, 100, 100] }), pf, "stacks that differ");
});

test("after an open or a limp from there no chart is shown and no range is told", async () => {
  for (const [line, n] of [[["r2.5"], 8], [["f", "r2.5"], 8], [["r2.5", "f", "f"], 7], [["c"], 8], [["r2.5", "f", "f", "f", "f", "f", "f"], 8], [["f", "r2.5", "f", "r7.5", "f", "f", "f", "f"], 8]]) {
    const pf = await shown(line, n);
    assert.ok(pf.noChart && !pf.nine && !S.trained(pf) && pf.grid.every((q) => q === null), line.join(" "));
  }
  const over = await shown(["r2.5", "f", "f", "f", "f", "f", "f", "c"], 8);
  assert.ok(over.over && over.noChart);
});

test("nobody is graded there, just as before", async () => {
  for (const [n, line] of FIRST) {
    const pf = await E.preflop(line, { players: n });
    assert.ok(!pf.nine, "the engine's own answer is untouched");
    for (const h of ["AA", "A2s", "72o", "88"]) {
      const d = await drills.preflopSpot(pf, line, 100, C.COMBOS[C.COMBOS.findIndex((c) => C.classOf(...c) === k(h))], "x");
      assert.equal(M.aloneOf(d), "early");
      d.acts.forEach((_, i) => assert.ok(!M.counts(M.grade(d, i)), `${h} ${i}`));
    }
  }
  // Only Study's chart and what the tutor looks up may know this file.
  const users = fs.readdirSync(new URL("js/", web)).filter((f) => f !== "nine.js" && /nine\.js|tsolver-nine/.test(fs.readFileSync(new URL("js/" + f, web), "utf8")));
  assert.deepEqual(users.sort(), ["study-preflop.js", "tutor-facts.js", "tutor-spot.js"]);
});

test("the tutor is told whose chart it is, and that nothing answers the open", async () => {
  const tools = T.toolsFor({ kind: "topic", place: { line: [], players: 8, stack: 100 } }, { seats: 8 });
  const look = tools.find((t) => t.name === "preflop_lookup");
  const a = await look.execute({ line: "", hand: "A2s", players: 8 });
  assert.match(a.note, /^TSolver's chart, not ours.*Never call a play here correct/);
  assert.doesNotMatch(a.note, /borrows its 6-max/);
  assert.ok(a.not_graded);
  assert.match(JSON.stringify(a.hand.plays), /[Ff]old[^,]*100/);
  const b = await look.execute({ line: "r2.5", players: 8 });
  assert.ok(b.result.startsWith(X.NO_CHART) && !b.whole_range_plays && !b.hand && !b.ranges);
  const c = await look.execute({ line: "r2.5 f f f f f f c", players: 8 });
  assert.ok(c.result.startsWith(X.NO_CHART) && !c.ranges);
  const ctx = { place: { line: [], players: 8, stack: 100 } };
  assert.match(P.crowdSay(await P.findSpot(ctx, {})), /^TSolver's chart, not ours/);
  await assert.rejects(P.findSpot(ctx, { then: "raise" }), (e) => e instanceof P.Gone && e.message === X.NO_CHART);
  assert.match(P.crowdSay(await P.findSpot({ place: { line: ["f", "f"], players: 8, stack: 100 } }, {})), /^Chart: TSolver, six players/); // two folds on it is the chart of six
});
