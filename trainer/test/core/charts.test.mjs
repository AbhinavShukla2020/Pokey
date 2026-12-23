// The check of new charts finds what it is there to find, and the mark on 3-bets from the blinds follows the measurement.
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { gapsIn } from "./charts.mjs";
import { install, rawEngine, stopWorkers } from "./shim.mjs";
import { judge } from "../../threebets.mjs";

install();
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
const S = await import("../../web/js/seats.js");
after(stopWorkers);

const K = (hi, lo, s) => ("23456789TJQKA".indexOf(hi) * (s ? 13 : 1) + "23456789TJQKA".indexOf(lo) * (s ? 1 : 13));
/** A chart where everything plays, except the shares given. */
const chart = (play, reach = {}) => ({
  seat: 0, acts: [{ t: "f" }, { t: "r", to: 2.5 }], seats: [{ reach: Array.from({ length: 169 }, (_, k) => reach[k] ?? 1) }],
  grid: Array.from({ length: 169 }, (_, k) => [1 - (play[k] ?? 1), play[k] ?? 1]),
});

test("a hand played less than a clearly worse one is found, with the size of the gap", () => {
  assert.deepEqual(gapsIn(chart({})), []);
  const suited = gapsIn(chart({ [K("K", "J", true)]: 0.22 })).find((g) => g.kind === "suited" || g.k === K("K", "J", true));
  assert.equal(suited.k, K("K", "J", true));
  assert.ok(Math.abs(suited.gap - 0.78) < 1e-9);
  assert.equal(gapsIn(chart({ [K("7", "7")]: 0 }))[0].kind, "pair");
  const only = { [K("A", "8", true)]: 0 }; // under A7s and lower ones it is out of order; under A5s it is not
  assert.equal(gapsIn(chart(only))[0].k, K("A", "8", true));
  const wheel = Object.fromEntries([..."6789TJ"].map((c) => [K("A", c, true), 0]).concat([..."23456789TJ"].map((c) => [K("A", c, false), 0])));
  assert.deepEqual(gapsIn(chart(wheel)).filter((g) => g.kind === "kicker"), [], "a low ace makes straights and may be played alone");
  assert.deepEqual(gapsIn(chart({ [K("7", "7")]: 0 }, { [K("7", "7")]: 0 })), [], "a hand that never gets there is not judged");
});

/** Calls that earn `v[k]` each, on flops that lift or sink them with their equity. */
const rows = (v) => Object.fromEntries(v.map((x, k) => [k, { g: 1, eq: 0.4, at: Array.from({ length: 32 }, (_, f) => {
  const luck = ((f * 7 + k * 3) % 16) / 16 - 0.46875;
  return [f, 4, x + 20 * luck, 0.4 + luck];
}) }]));
test("the weakest calls are what decides, and lucky flops are taken out", () => {
  const good = judge(rows([3, 2, 1, 0.5, 0, 0]));
  assert.ok(Math.abs(good.weak) < 0.01 && Math.abs(good.mean - 6.5 / 6) < 0.01 && good.err < 0.01, JSON.stringify(good));
  assert.ok(judge(rows([5, 4, 3, 2, -3, -3])).weak < -2.9);
});

test("the mark on 3-bets from the blinds stays until these very charts are measured", async () => {
  const line = "f f f r2.5 f r10".split(" ");
  const real = globalThis.fetch;
  const raw = rawEngine();
  const ask = async (l, o) => raw({ op: "preflop", line: l, ...o });
  const spots = await S.blindAnswers(ask);
  assert.deepEqual(spots.map((x) => x.name), ["BTN vs SB, 6 seats", "BTN vs BB, 6 seats", "CO vs SB, 6 seats", "CO vs BB, 6 seats", "BTN vs SB, 8 seats", "BTN vs BB, 8 seats", "CO vs SB, 8 seats", "CO vs BB, 8 seats"]);
  for (const x of spots) assert.ok(S.blindThreeBet(x.line, x.players), x.line.join(" "));
  const print = await S.printOf(ask);
  let n = 0;
  const state = async (file) => {
    globalThis.fetch = async (u) => (String(u).endsWith("threebets.json") ? { ok: !!file, json: async () => file } : real(u));
    const m = await import(`../../web/js/seats.js?${n++}`);
    assert.equal(m.loosely(line), true, "before anything is known");
    return [await m.looseThreeBets(), m.loosely(line), m.loosely("f f r2.5 r8 f f".split(" "))];
  };
  try {
    assert.deepEqual(await state(null), [true, true, false]);
    assert.deepEqual(await state({}), [true, true, false]);
    assert.deepEqual(await state({ loose: false, charts: "other" }), [true, true, false]);
    assert.deepEqual(await state({ loose: true, charts: print }), [true, true, false]);
    assert.deepEqual(await state({ loose: false, charts: print }), [false, false, false]);
  } finally {
    globalThis.fetch = real;
  }
});
