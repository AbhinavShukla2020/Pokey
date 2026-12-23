// First in, a hand has one answer: Practice, Play and the player's own hands take the same one of the two opening charts, and the
// one for big opens counts for folds only where opens are big and the chart has passed its check.
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { openFaults } from "./charts.mjs";
import { install, rawEngine, stopWorkers } from "./shim.mjs";

install();
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
globalThis.addEventListener ??= () => {};
const raw = rawEngine();
const ask = async (line, o) => raw({ op: "preflop", line, ...o });
// The check has passed for six seats, on the charts of today.
const real = globalThis.fetch;
let file = {};
globalThis.fetch = async (u) => (String(u).endsWith("bigopens.json") ? { ok: true, json: async () => file } : real(u));
const S = await import("../../web/js/seats.js");
file = { charts: await S.openPrint(ask), tables: [6] };
const store = await import("../../web/js/store.js");
const D = await import("../../web/js/drills.js");
const bot = await import("../../web/js/playbot.js");
const { judgePreflop } = await import("../../web/js/hhparse.js");
const { act, deal } = await import("../../web/js/dealer.js");
const { parse } = await import("../../web/js/cards.js");
const { sum } = await import("../../web/js/util.js");
after(stopWorkers);

const table = (opens) => store.put("meta", "settings", { opens });
const raise = (pf) => pf.acts.find((a) => a.t === "r" && !a.allin).to;
const line = ["f", "f", "f"];

test("a fold is held against the big chart only at a table with big opens, deep enough, and checked", async () => {
  const [usual, big] = [raise(await ask(line)), raise(await ask(line, { big: true }))];
  assert.ok(big > usual * 1.4);
  const at = async (opt, to) => raise(await S.openingChart(line, opt, to, ask));
  table(0);
  assert.equal(await at({}), usual);
  assert.equal(await at({}, 5), big);
  table(5);
  assert.equal(await at({}), big);
  assert.equal(await at({ stacks: Array(6).fill(150) }), big);
  assert.equal(await at({}, 2.5), usual, "a small raise is still a small raise");
  assert.equal(await at({ stack: 60 }), usual, "short stacks open small");
  assert.equal(raise(await S.openingChart(line, { players: 8 }, 0, ask)), raise(await ask(line, { players: 8 })), "eight seats have not passed");
  const facing = ["f", "f", "r5"];
  assert.deepEqual((await S.openingChart(facing, {}, 0, ask)).acts, (await ask(facing)).acts);
});

test("a check made on other charts counts for nothing", async () => {
  const good = file;
  try {
    for (const bad of [{}, { charts: "abc", tables: [6] }, { charts: good.charts, tables: [] }]) {
      file = bad;
      const m = await import(`../../web/js/seats.js?${JSON.stringify(bad)}`);
      assert.equal((await m.bigOpens()).size, 0);
    }
  } finally {
    file = good;
  }
});

test("Practice, Play and own hands answer from one chart, and a fold opens again on the chart it was graded by", async () => {
  const drill = D.DRILLS.find((d) => d.id === "open");
  const cards = parse("Kh9d");
  const fold = async () => {
    const h = deal(Array(6).fill(10000));
    line.forEach((t) => act(h, t));
    h.holes[5] = cards;
    const g = { h, hero: 5 };
    const x = bot.note(g, "f");
    act(h, "f");
    await bot.gradePreflop(g, x, ask);
    return x.d;
  };
  const own = async () => (await judgePreflop({ n: 6, hero: 5, stacks: Array(6).fill(100), cards, acts: [2, 3, 4, 5].map((p) => ({ s: 0, p, t: "f" })), board: [], notes: [], warn: [], posts: [] }, 3, ask)).decision;
  for (const opens of [0, 4, 5]) {
    table(opens);
    const want = raise(await ask(line, opens ? { big: true } : {}));
    const [p, o] = [await fold(), await own()];
    assert.equal(raise(p), want, `Play, opens ${opens}`);
    assert.equal(raise(o), want, `own hands, opens ${opens}`);
    let d;
    do d = await drill.make({ seats: 6, now: true });
    while (d.stackSize !== 100 || d.line.length !== 3);
    assert.equal(raise(d), want, `Practice, opens ${opens}`);
    // Whatever the table is set to later, the old answer is shown on its own chart.
    const kept = { k: d.key, c: d.hero.cards, acts: d.acts.map((a) => (a.to ? a.t + a.to : a.t)), a: 0, d: "open" };
    table(opens ? 0 : 5);
    const again = await D.replay(kept);
    assert.equal(raise(again), want);
    again.freq.forEach((f, i) => assert.ok(Math.abs(f - d.freq[i]) < 1e-6));
  }
});

test("with a checked chart, a hand that only the small raise plays is folded without a doubt; the other way round stays uncertain", async () => {
  const { weigh } = await import("../../web/js/preflop-why.js");
  const { preflopDecision } = await import("../../web/js/model.js");
  const { COMBOS, CLASS } = await import("../../web/js/cards.js");
  table(5);
  let tighter = 0;
  let looser = 0;
  for (let i = 0; i < 5; i++) {
    const l = Array(i).fill("f");
    const pf = await S.openingChart(l, {}, 0, ask);
    const plays = (v, k) => 1 - v.grid[k][v.acts.findIndex((a) => a.t === "f")] / sum(v.grid[k]);
    for (let k = 0; k < 169; k++) {
      const gap = plays(pf, k) - plays(pf.other, k);
      if (Math.abs(gap) < 0.5) continue;
      const d = await weigh(preflopDecision(pf, l, COMBOS[CLASS.indexOf(k)], {}), {});
      if (gap < 0) tighter++, assert.notEqual(d.unsure, "sizes disagree");
      else looser++, assert.equal(d.unsure, "sizes disagree");
    }
  }
  assert.ok(tighter > 0, `${tighter} ${looser}`);
});

test("the check names what is wrong with a chart for big opens", () => {
  const chart = (to, play) => ({ known: true, seat: 0, acts: [{ t: "f" }, { t: "r", to }], seats: [{ reach: Array(169).fill(1) }], grid: Array.from({ length: 169 }, (_, k) => [1 - play(k), play(k)]) });
  const seat = (n, i, big, usual = () => 1) => ({ n, line: Array(i).fill("f"), usual: chart(2.5, usual), big: chart(4.2, big) });
  assert.deepEqual([...openFaults([[seat(6, 0, () => 1), seat(6, 1, () => 1)]])], [[6, []]]);
  const pairs = (k) => (k % 14 ? 1 : k === 8 * 14 ? 0 : 1); // folds TT and plays 99
  const bad = openFaults([[seat(6, 0, pairs), seat(7, 0, () => 1, () => 0.5), seat(8, 0, (k) => (k === 168 ? 0 : 1))]]);
  assert.match(bad.get(6).join(), /TT 0% under /);
  assert.match(bad.get(7).join(), /more hands/);
  assert.match(bad.get(8).join(), /AA folds/);
});

test("flops solved for practice start from the opens of the player's table, but only where all spots are dealt", { timeout: 240e3 }, async () => {
  const P = await import("../../web/js/flop-pool.js");
  const m = P.MATCHUPS.find((x) => x.match === "btn-bb");
  assert.deepEqual(await P.lineFor(m, 100, 5), ["f", "f", "f", "r5", "f", "c"]);
  const e = await P.entryFor(await P.lineFor(m, 100, 5), 100, "Kd8c5h");
  assert.deepEqual([e.note, e.pot, e.stack], ["open to 5 bb", 10.5, 95]);
  assert.equal((await P.entryFor(await P.lineFor(m), 100, "Kd8c5h")).note, undefined);
  assert.deepEqual([["f", "c", "r6"], ["f", "r2.5"], ["r5"], ["f", "a"]].map(P.openOf), [0, 2.5, 5, 0]);
  const drill = D.DRILLS.find((d) => d.id === "cbet-ip");
  const solve = async (all) => {
    globalThis.pokeyAllSpots = all;
    store.put("meta", "settings", { opens: 5, allSpots: all });
    const was = new Set(P.kept().map((x) => x.id));
    assert.equal(await D.stock(drill, {}, 1), true);
    return P.openOf(P.kept().find((x) => !was.has(x.id)).line);
  };
  try {
    assert.ok((await solve(false)) < 3, "only sure spots");
    assert.equal(await solve(true), 5);
  } finally {
    globalThis.pokeyAllSpots = true;
  }
});
