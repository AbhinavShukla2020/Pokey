// The reliable spots at seven and eight seats are the six-handed ones: once the extra first seats have folded, every chart and every range
// on the way is the same, number for number. Practice deals them for that reason alone (web/js/trust.js), so when this fails after a
// change of charts, sureLine() has to go back to six seats.
//   node --test trainer/test/eight/same.test.mjs
// What it cannot show: whether the cards that the extra seats folded matter. The charts are made without them at any table.
import test, { after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { pathToFileURL } from "node:url";
import { gunzipSync } from "node:zlib";
import { install, rawEngine, stopWorkers } from "../core/shim.mjs";
import { solved } from "../flops/solved.mjs";
import { entries } from "../../web/js/stored.js";
globalThis.pokeyAllSpots = false;
globalThis.pokeyOpeners = "on"; // the pots after a raise from UTG, HJ and CO have no flop grades today (FLOP_OPENERS in trust.js); that they are the same at every table is asked all the same
// PREFLOP, ENGINE and FLOPS: other charts and stored flops, to see whether the spots stay reliable with them.
install({ data: { ...(process.env.PREFLOP && { "preflop.bin": process.env.PREFLOP }), ...(process.env.ENGINE && { "engine.wasm": process.env.ENGINE }) } });
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
const js = (f) => import(`../../web/js/${f}`);
const { Tree } = await js("tree.js");
const [T, S, M, P, D, C, E, W, N] = await Promise.all(["trust.js", "seats.js", "model.js", "flop-pool.js", "drills.js", "cards.js", "engine.js", "preflop-why.js", "close-opens.js"].map(js));
after(stopWorkers);
const raw = rawEngine();
const ask = (line, n) => raw({ op: "preflop", line, ...(n !== 6 && { players: n }) });
const f = (k) => Array(k).fill("f");

/** An answer at a table of n with the seats that six do not have taken out. */
function seenAtSix(x, n) {
  const extra = n - 6;
  const at = (s) => (s < 2 ? s : s - extra);
  assert.ok(x.log.slice(0, extra).every((l, i) => l.a.t === "f" && l.seat === i + 2), "the extra seats have folded");
  assert.ok(x.seats.slice(2, 2 + extra).every((s) => s.folded && s.in === 0 && s.stack === 100), "and put nothing in");
  return { ...x, ...(x.seat >= 0 && { seat: at(x.seat) }), seats: x.seats.filter((_, s) => s < 2 || s >= 2 + extra), log: x.log.slice(extra).map((l) => ({ ...l, seat: at(l.seat) })) };
}
const token = (a) => (a.allin ? "a" : a.t === "r" ? "r" + a.to : a.t);
/** The opens Practice deals others (drills.js), and the chart's own. */
const OPENS = ["r2", "r2.2", "r2.5", "r3"];

test("the reliable lines of a bigger table are those of six with the extra seats folded, and no others", () => {
  const sure = (n) => S.linesOf(n).filter((l) => T.sureLine(l.line, { n })).map((l) => l.line.join(" ")).sort();
  // Four opens, the answers of the big blind and of the button to them, and the opener's answers to a 3-bet from either: what TSolver's chart grades.
  assert.deepEqual(sure(6), ["", "f", "f f", "f f f", "R f f f f", "f R f f f", "f f R f f", "f f f R f", "R f f", "f R f", "f f R", "R f f f f R", "f R f f f R", "f f R f f R", "f f f R f R", "R f f R f f", "f R f R f f", "f f R R f f"].sort());
  for (const n of [7, 8]) assert.deepEqual(sure(n), sure(6).map((l) => [...f(n - 6), l].join(" ").trim()).sort());
  // Nothing from a seat that six do not have, also while it is still to act.
  for (const [n, l] of [[8, ""], [8, "f"], [7, ""], [8, "r2.5 f f f f f f"], [8, "f r2.5 f f f f f"], [7, "r2.5 f f f f f"], [8, "c f"], [8, "f c f"], [8, "f f f f f f"], [9, "f f f"], [5, ""]]) {
    assert.ok(!T.sureLine(l.split(" ").filter(Boolean), { n }), `${n}: ${l}`);
  }
  for (const l of ["r2.5 f f f f f f c", "f r2.5 f f f f f c", "f f f f f f r3 c"]) assert.ok(!T.sureLine(l.split(" "), { n: 8, flop: true }), l);
  assert.ok(!T.sureLine(f(3), { n: 8, stack: 60 }));
});

test("every chart from a reliable open on, and every range it leaves, is the six-handed one: all lines with one opener and at most one caller", () => {
  let [charts, flops] = [0, 0];
  const walk = (line, calls) => {
    const six = ask(line, 6);
    for (const n of [7, 8]) {
      const own = ask([...f(n - 6), ...line], n);
      assert.deepStrictEqual(seenAtSix(own, n), six, `${n} seats: ${line.join(" ")}`);
    }
    if (six.over || !six.acts) return void flops++;
    assert.equal(six.grid.length, 169);
    charts++;
    const first = line.every((t) => t === "f");
    if (first && line.length > 3) return; // a reliable pot is opened before the small blind
    const next = first ? ["f", ...new Set([...OPENS, ...six.acts.filter((a) => a.t === "r").map(token)])] : six.acts.map(token);
    for (const t of next) if (t !== "c" || calls < 1) walk([...line, t], calls + (t === "c" && line.at(-1)?.[0] !== "a"));
  };
  walk([], 0);
  assert.ok(charts > 500 && flops > 100, `${charts} charts, ${flops} ends`);
  console.log(`     ${charts} charts and ${flops} ends of the betting, each at 7 and at 8 seats`);
});

test("the comparison can fail: one fold too few and the charts are others", async () => {
  const grid = (line, n) => JSON.stringify(ask(line, n).grid);
  for (const n of [7, 8]) for (const i of [1, 2, 3]) assert.notEqual(grid(f(n - 6 + i - 1), n), grid(f(i), 6), `${n}: ${i}`);
  // Trained charts for bigger tables have answers of their own for the extra seats. Those of today only repeat the six-handed ones there.
  if (await S.bigTables()) for (const [l, n] of [[[], 7], [[], 8], [["f"], 8]]) assert.notEqual(grid(l, n), grid([], 6), `${n}: ${l}`);
});

for (const by of ["on", "off"]) test(`grades, doubts and what an answer is worth are the same, for every hand and every choice (TSolver's chart ${by})`, { timeout: 300000 }, async (t) => {
  globalThis.pokeyTsolver = by; // off: our own charts
  t.after(() => delete globalThis.pokeyTsolver);
  await N.closeOpens();
  let [worth, close, n0] = [0, 0, 0];
  const lines = [f(0), f(1), f(2), f(3), ...[0, 1, 2, 3].flatMap((i) => ["r2.5", "r3"].map((o) => [...f(i), o, ...f(4 - i)])), [...f(3), "r2.5", "f", "r10"], [...f(3), "r2.5", "r10", "f"], [...f(3), "r2.5", "f", "r11"], ["f", "f", "r2.5"], ["r2.5", "f", "f"], ["f", "f", "r2.5", "r8.5", "f", "f"]];
  for (const line of lines) {
    const all = [];
    for (const n of [6, 7, 8]) {
      const l = [...f(n - 6), ...line];
      const opt = S.preOpt(100, n);
      const pf = await S.openingChart(l, opt);
      all.push(await Promise.all(C.CLASS && Array.from({ length: 169 }, async (_, k) => {
        if (!pf.grid[k]) return null;
        const d = await W.weigh(M.preflopDecision(pf, l, [...C.COMBOS[C.classCombos(k)[0]]].reverse()), opt);
        const says = d.acts.map((_, i) => [M.grade(d, i), M.doubtful(d, i), N.closeness(d, i)]);
        if (d.worth) worth++;
        if (says.some((x) => x[2])) close++;
        n0++;
        return { freq: d.freq, worth: d.worth, unsure: d.unsure, pot: d.pot, toCall: d.toCall, says };
      })));
    }
    assert.deepEqual(all[1], all[0], `7 seats: ${line.join(" ")}`);
    assert.deepEqual(all[2], all[0], `8 seats: ${line.join(" ")}`);
  }
  // How many values and close opens there are depends on the charts they were measured on; close-opens.test.mjs and defend.test.mjs watch that.
  assert.ok(worth > 0 === (by === "off") && n0 > 5000);
  console.log(`     ${n0 / 3} hands, ${worth / 3} of them with values, ${close / 3} with a close open`);
});

test("pots after the flop: the same ranges, pot and stacks, so the same solution", async () => {
  const sure = P.MATCHUPS.filter((m) => T.sureLine(m.plan, { flop: true }));
  assert.deepEqual(sure.map((m) => m.match), ["btn-bb", "co-bb", "hj-bb", "utg-bb"]);
  for (const m of sure) {
    const six = await P.entryFor(await P.lineFor(m), 100, "Kd8c5h");
    const pf = await E.preflop(six.line);
    for (const n of [7, 8]) {
      const told = P.tellAt(six, n);
      const own = await P.entryFor(told.line, 100, "Kd8c5h", n);
      for (const k of ["who", "pot_type", "line", "seats", "players", "pot", "stack", "id"]) assert.deepEqual(told[k], own[k], `${m.match} ${n} ${k}`);
      const big = await E.preflop(told.line, { players: n });
      told.seats.forEach((s, p) => assert.deepEqual([...big.seats[s].reach], [...pf.seats[six.seats[p]].reach], m.match));
      assert.equal(P.lineKey(told), P.lineKey(six), "kept under one name");
      assert.ok(T.sureLine(told.line, { n, flop: true }) && D.isSure({ k: told.id + "|0" }));
    }
  }
});

test("stored flops were solved with the ranges that reliable pots have at every table", async (t) => {
  const dir = process.env.FLOPS ? pathToFileURL(process.env.FLOPS + "/") : new URL("../../web/data/flops/", import.meta.url);
  const list = entries(JSON.parse(fs.readFileSync(new URL("index.json", dir)))).filter((e) => T.sureLine(e.line, { n: e.players || 6, flop: true, stack: e.depth || 100 }));
  if (!list.length) return t.skip("no reliable pot is stored here: they are solved on the device, from the ranges above");
  console.log(`     ${list.length} stored flops`);
  for (const e of list) {
    let b = fs.readFileSync(new URL(e.id + ".bin", dir));
    if (b[0] === 0x1f && b[1] === 0x8b) b = gunzipSync(b);
    const tree = new Tree(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
    const board = C.parse(e.board);
    for (const n of [6, 7, 8]) {
      const x = P.tellAt(e, n);
      const pf = await E.preflop(x.line, { ...(n !== 6 && { players: n }) });
      tree.start.reach.forEach((r, p) => r.forEach((w, c) => {
        const want = C.COMBOS[c].some((y) => board.includes(y)) ? 0 : pf.seats[x.seats[p]].reach[C.CLASS[c]];
        // The library leaves out hands that hardly ever get there.
        assert.ok(Math.abs(w - want) < 0.003 || (w === 0 && want < 0.06), `${e.id}, ${n} seats, ${C.COMBOS[c].map(C.name).join("")}: ${w} for ${want}`);
      }));
    }
  }
});

test("a flop solved at one table is used at the others, with the same answers", { timeout: 200000 }, async () => {
  await solved("btn-bb"); // the library does the same for the app
  const six = await D.replay({ k: "f:f-f-f-r2.5-f-c:100:Kd8c5h|0", c: C.parse("KsQs"), p: "BTN" });
  assert.equal(P.kept().length, 1);
  for (const n of [7, 8]) {
    const d = await D.replay({ k: `f:${"f-".repeat(n - 6)}f-f-f-r2.5-f-c:100x${n}:Kd8c5h|0`, c: C.parse("KsQs"), p: "BTN" });
    assert.deepEqual([d.freq, d.ev, d.pot, d.toCall, d.title], [six.freq, six.ev, six.pot, six.toCall, six.title]);
    assert.deepEqual([d.seats.length, d.seats[d.hero.seat].name, d.seats.filter((s) => s.folded).length], [n, "BTN", n - 2]);
    assert.deepEqual(d.acts.map((_, i) => M.grade(d, i)), six.acts.map((_, i) => M.grade(six, i)));
  }
  assert.equal(P.kept().length, 1, "nothing was solved twice");
});

test("Practice deals them at the player's table, and nothing else", { timeout: 200000 }, async () => {
  await D.bigReady(); // whether or not the charts are trained for the extra seats
  for (const n of [8, 7, 6]) {
    S.pickSeats(n);
    const names = new Set();
    for (const id of ["open", "bb-defend", "cbet-ip", "vs-cbet"]) for (let i = 0; i < (id.includes("cbet") ? 4 : 40); i++) {
      // The flop solved above serves every table, so no other is needed.
      const d = await D.drill(id).make({ wide: false, stored: true });
      assert.equal(d.seats.length, n, `${id} at ${n}`);
      assert.ok(D.isSure({ k: d.key, c: d.hero.cards }), d.key);
      assert.ok(d.seats.slice(2, n - 4).every((s) => s.folded && !s.hero), d.key);
      names.add(d.seats[d.hero.seat].name);
    }
    assert.deepEqual([...names].sort(), n === 6 ? ["BB", "BTN", "CO", "HJ", "UTG"] : ["BB", "BTN", "CO", "HJ", "LJ"]);
    const lead = await D.leadUp(D.drill("river-bet")).make({});
    assert.equal(lead.seats.length, n, "on the way to a flop too");
  }
  S.pickSeats(null);
});
