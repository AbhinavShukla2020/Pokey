// The plan of the flop library against today's charts: every line leads to a flop with two players, and the app has a name for it.
//   node --test trainer/test/library/plan.test.mjs
import test, { after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { install, stopWorkers } from "../core/shim.mjs";

install();
const { preflop, sizeDoubt } = await import("../../web/js/engine.js");
const { SEATS, seatedAt, seatsOf } = await import("../../web/js/model.js");
const { shape } = await import("../../web/js/hhparse.js");
const P = await import("../../web/js/flop-pool.js");
after(stopWorkers);
const plan = JSON.parse(fs.readFileSync(new URL("../../library.json", import.meta.url)));

/** A stand-in for the sizes of the charts, which the program and index.mjs read from them. */
const sized = (l) => l.replace(/c(.*) L /, "c$1 r5.4 ").replace("L", "r4.2").replace(/r4.2 (.*)R/, "r4.2 $1r21").replace("R", "r2.5").replace("R", "r9").replace("R", "r22");
const entry = async (id) => {
  const m = plan.matches[id];
  return P.entryFor(sized(m.line || m).split(" "), 100, "Kd8c5h", m.players);
};

test("every line of the plan ends in a flop with two players, told apart by name", async () => {
  const names = new Map();
  for (const id of Object.keys(plan.matches)) {
    const e = await entry(id);
    const name = `${e.who}, ${e.pot_type}, ${e.note || ""}`;
    assert.ok(!names.has(name), `${id} and ${names.get(name)} are both "${name}"`);
    names.set(name, id);
  }
});

test("names say the size of a big raise, the 3-bet after it, and the limper", async () => {
  const say = async (id) => ((e) => [e.who, e.pot_type, e.note])(await entry(id));
  assert.deepEqual(await say("btn-bb"), ["BTN vs BB", "raised pot", undefined]);
  assert.deepEqual(await say("btn-bb5"), ["BTN vs BB", "raised pot", "open to 5 bb"]);
  assert.deepEqual(await say("btn-bb34"), ["BTN vs BB", "3-bet pot", "open to 4.2 bb, 3-bet to 21 bb"]);
  assert.deepEqual(await say("utg1-btn5"), ["UTG1 vs BTN", "raised pot", "open to 5 bb"]);
  assert.deepEqual(await say("iso-btn-co"), ["BTN vs CO", "raised pot", "raise to 5.4 bb over a limp"]);
  assert.deepEqual(await say("limper-bb"), ["BB vs BTN", "limped pot", "one limper, from any seat"]);
  assert.deepEqual(await say("limp-bb"), ["SB vs BB", "limped pot", undefined]);
});

test("a flop for eight seats keeps its table: names, options, id and the way back from the id", async () => {
  const e = await entry("utg1-btn5");
  assert.equal(e.players, 8);
  assert.deepEqual(e.seats.map((s) => seatsOf(e)[s]), ["UTG1", "BTN"]);
  assert.deepEqual(P.optAt(e), { players: 8 });
  assert.deepEqual(await P.flopOf(e.id), e);
  assert.equal(P.lineOf(e.id).players, 8);
  const six = await entry("utg-btn5");
  assert.equal(six.players, undefined);
  assert.equal(six.id, "f:r5-f-f-c-f-f:100:Kd8c5h", "names of six seats are as they were");
  assert.deepEqual(P.optAt(six), {});
  assert.deepEqual(await P.flopOf(six.id), six);
});

test("the same hand told at a table of seven has the very same ranges", async () => {
  const eight = await preflop("f r5 f f f c f f".split(" "), { players: 8 });
  const seven = await preflop("r5 f f f c f f".split(" "), { players: 7 });
  for (const s of [2, 6]) assert.deepEqual(seven.seats[s].reach, eight.seats[s + 1].reach, SEATS[7][s]);
  assert.equal(seven.pot, eight.pot);
});

test("a 3-bet after an open to 5 bb is called a rough one, since those answers were trained at 4.2 bb", async (t) => {
  const big = (await preflop(["f", "f", "f"], { big: true })).acts.find((a) => a.t === "r").to;
  if (Math.abs(big - 4.2) > 0.01) return t.skip("these charts have another big open");
  const say = async (l) => (await sizeDoubt(l.split(" ")))?.text || "";
  assert.match(await say("f f f r5 f r25 c"), /raise to 4\.2 bb, not 5 bb/);
  assert.match(await say("f f r5 r15 f f"), /raise to 4\.2 bb, not 5 bb/, "the opener's own answer");
  for (const l of ["f f f r4.2 f r21 c", "f f f r5 f c", "f f f r2.5 f r12.5 c"]) assert.equal(await say(l), "", l);
});

test("a line told at a bigger or a smaller table", () => {
  assert.deepEqual(seatedAt(["f", "r5", "c"], 7, 6), ["r5", "c"]);
  assert.deepEqual(seatedAt(["r5", "c"], 6, 8), ["f", "f", "r5", "c"]);
  assert.equal(seatedAt(["r5", "c"], 7, 6), null);
  assert.equal(shape(["f", "r5", "f"], 8), shape(["r6", "f"], 7));
  assert.notEqual(shape(["r5", "f"], 8), shape(["r5", "f"], 7));
  assert.equal(shape(["f", "f", "r5", "c"], 8), shape(["r5", "c"]));
});

test("drills look through stored flops of six and of eight seats", { timeout: 30000 }, async () => {
  const stored = await Promise.all(Object.keys(plan.matches).map(async (id) => ({ ...(await entry(id)), id: `${id}-Kd8c5h`, live: undefined, match: id })));
  const plain = globalThis.fetch;
  globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
  globalThis.pokeyAllSpots = true;
  globalThis.fetch = async (u, ...o) => (String(u).endsWith("flops/index.json") ? { ok: true, json: async () => stored } : plain(u, ...o));
  try {
    const D = await import("../../web/js/drills.js");
    while (D.flops().length < stored.length) await new Promise((r) => setTimeout(r, 20));
    const found = D.DRILLS.filter((d) => d.street && d.plan && D.onHandFor(d)).map((d) => d.id);
    for (const id of ["cbet-oop", "cbet-ip", "vs-cbet", "3bet-pots"]) assert.ok(found.includes(id), id);
  } finally {
    globalThis.fetch = plain;
  }
});

test("the second seat's pots are dealt at seven and eight seats with that table's names, and never at six", { timeout: 60000 }, async (t) => {
  const D = await import("../../web/js/drills.js"); // with the stored flops of the test before
  const S = await import("../../web/js/seats.js");
  if (!(await S.bigTables())) return t.skip("the charts here do not cover bigger tables");
  const second = D.flops().filter((e) => e.players === 8);
  assert.equal(second.length, 5);
  for (const e of second) {
    const [seven, eight] = [P.tellAt(e, 7), P.tellAt(e, 8)];
    assert.equal(P.tellAt(e, 6), null);
    assert.equal(eight, e);
    assert.equal(seven.who, e.who.replace("UTG1", "UTG"));
    assert.deepEqual([seven.line, seven.seats], [e.line.slice(1), e.seats.map((s) => (s < 2 ? s : s - 1))]);
    assert.equal(P.lineKey(seven), P.lineKey(e), "the same solution serves both");
    assert.deepEqual((await P.flopOf(seven.id)).seats, seven.seats);
  }
  const has = (spec) => D.validateSpec({ name: "x", street: "flop", ...spec });
  assert.ok(has({ hero: ["UTG1"], villain: ["BTN"], seats: 8 }).ok);
  assert.ok(has({ hero: ["UTG"], villain: ["BTN"], seats: 7 }).ok, "the same pot at seven seats");
  assert.ok(has({ hero: ["LJ"], villain: ["BTN"], seats: 8 }).ok, "UTG of six");
  assert.match(has({ hero: ["UTG"], villain: ["BTN"], seats: 8 }).error, /UTG1 and BTN \(raised pot\)/);
  assert.equal(has({ hero: ["UTG"], villain: ["BTN"] }).spec.seats, undefined, "six seats need no word");
  // What each table deals by itself.
  for (const n of [6, 7, 8]) {
    S.pickSeats(n);
    const names = new Set(D.stored("cbet-oop").map((e) => e.who));
    assert.equal(names.has("UTG1 vs BTN"), n === 8, `UTG1 with ${n} seats`);
    assert.equal(D.stored("cbet-oop").some((e) => e.players === 7), n === 7);
    assert.ok(names.has("CO vs BTN"));
  }
  S.pickSeats(null);
});
