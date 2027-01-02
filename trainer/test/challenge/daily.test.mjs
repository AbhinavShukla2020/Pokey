// The lists of the daily challenge: sound, without a hand twice, and opened from what is stored. node --test trainer/test/challenge/daily.test.mjs   (DAYS=42 opens every day, else the first)
import test, { after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
globalThis.pokeyAllSpots = false;
const { load, stop } = await import("../tutor/app.mjs");
const [C, D, R] = [await load("challenge.js"), await load("challenge-deal.js"), await load("late-ready.js")];
const { workers } = await import("../core/shim.mjs");
const solves = () => workers.reduce((n, w) => n + w.sent.filter((m) => m.req?.op === "solveTo").length, 0);
after(stop);
const DIR = new URL("../../web/data/day/", import.meta.url);
const { days } = JSON.parse(fs.readFileSync(new URL("index.json", DIR), "utf8"));
const read = (d) => JSON.parse(fs.readFileSync(new URL(`${d}.json`, DIR), "utf8"));

/** The last day that had begun when turns, rivers and the flops of three openers lost their grades, and on the next day TSolver's chart became the standard before the flop. What began stays as it was; the app leaves those hands out. */
const BEGAN = "2027-01-02";

test("every day has ten hands that no other day has, and each turn and river comes with its answer", () => {
  assert.ok(days.length);
  const seen = new Set();
  for (const d of days) {
    const x = read(d);
    const { hands, what } = C.unpack(x.code);
    assert.deepEqual([x.day, what, hands.length], [d, "all", 10]);
    for (const [q, h] of hands.entries()) {
      assert.ok(!seen.has(h.k + h.c), `${d}: ${h.k}`);
      seen.add(h.k + h.c);
      assert.equal(!!x.streets[q]?.length, h.k.startsWith("f:") && /[shdc]/.test(h.k.split("|")[1]), `${d}, hand ${q + 1}`);
    }
  }
});
test("a day opens on the device as it was written, and nothing is solved for it", { timeout: 600000 }, async () => {
  for (const d of days.filter((x) => x > BEGAN).slice(0, +process.env.DAYS || 1)) {
    const x = read(d);
    for (const [q, h] of C.unpack(x.code).hands.entries()) assert.ok(await D.openHand(h, { streets: x.streets[q]?.map(R.readStreet) }), `${d}, hand ${q + 1}: ${h.k}`);
  }
  assert.equal(solves(), 0);
  const x = read(days[0]);
  const P = await load("flop-pool.js");
  const h = C.unpack(x.code).hands.find((_, q) => x.streets[q]);
  Object.assign(await P.openBook(await P.flopOf(h.k.split("|")[0])), { given: undefined, cache: new Map() });
  // That day is from before turns and rivers lost their grades: it opens only with them switched on.
  const was = [globalThis.pokeyLate, globalThis.pokeyOpeners];
  [globalThis.pokeyLate, globalThis.pokeyOpeners] = ["on", "on"];
  try { await D.openHand(h); } finally { [globalThis.pokeyLate, globalThis.pokeyOpeners] = was; }
  assert.ok(solves() > 0, "without the stored street it is solved, so the count above means something");
});
test("every hand of every day still to come has its grade by the rules the page goes by today", { timeout: 900000 }, async () => {
  const was = [globalThis.pokeyLate, globalThis.pokeyOpeners];
  [globalThis.pokeyLate, globalThis.pokeyOpeners] = [{}, {}];
  try {
    const gone = [];
    const to = days.filter((d) => d > BEGAN);
    for (const d of to) {
      const x = read(d);
      const { hands } = C.unpack(x.code);
      for (const [q, h] of hands.entries()) if (!(await D.openHand(h, { streets: x.streets[q]?.map(R.readStreet) }))) gone.push(`${d}, hand ${q + 1}: ${h.k}`);
      const first = hands.filter((h) => h.k.startsWith("pf")).length;
      if (first < 3 || first > 7) gone.push(`${d}: ${first} before the flop`);
    }
    assert.ok(to.length > 100);
    assert.deepEqual(gone, []);
  } finally {
    [globalThis.pokeyLate, globalThis.pokeyOpeners] = was;
  }
});
test("no flop twice within two weeks, in any suits, and at most six of ten in one kind of pot after the flop", async () => {
  const { canon } = await load("flop-pool.js");
  const last = new Map();
  const bad = [];
  for (const d of days.filter((x) => x > BEGAN)) {
    const on = C.unpack(read(d).code).hands.filter((h) => h.k.startsWith("f:")).map((h) => h.k.split("|")[0].split(":"));
    const pots = {};
    for (const x of on) {
      const b = canon(x.at(-1));
      const at = new Date(`${d}T12:00`).getTime();
      if (at - (last.get(b) ?? -Infinity) < 13.5 * 864e5) bad.push(`${d}: ${x.at(-1)} again`);
      last.set(b, at);
      pots[x[1]] = (pots[x[1]] || 0) + 1;
    }
    if (Math.max(0, ...Object.values(pots)) > 6) bad.push(`${d}: ${JSON.stringify(pots)}`);
  }
  assert.deepEqual(bad, []);
  const big = days.filter((x) => x > BEGAN).filter((d) => C.unpack(read(d).code).hands.some((h) => /^[34]bet-pots$/.test(h.d))).length;
  assert.ok(big > 0.9 * days.filter((x) => x > BEGAN).length, `a 3-bet or 4-bet pot on ${big} days`);
});
test("the app finds a day by its date, and a day that was never written is none", async () => {
  const x = await D.tenOf(days[0]);
  assert.deepEqual([x.day, x.hands.length], [days[0], 10]);
  assert.equal(await D.tenOf("2099-01-01"), null);
});
test("a hand that has lost its clear answer is left out and nothing breaks: no grade, no point, for nobody", async () => {
  const x = read(days[0]);
  const { hands } = C.unpack(x.code);
  const q = hands.findIndex((h, i) => x.streets[i]);
  // As if the grades had moved: the stored fingerprint is not the one of today.
  assert.equal(await D.openHand({ ...hands[q], m: "000000" }, { streets: x.streets[q].map(R.readStreet) }), null);
  const ks = [{ kind: "fold", cost: 0 }, { kind: "call", cost: 0.1 }];
  const mine = hands.map((_, i) => (i === q ? { q: i, out: true } : { q: i, ks, did: 0, hard: false }));
  const c = C.compare(mine, "ffffffffff");
  assert.deepEqual([c.left, c.plain, c.rows[q].out, C.picksOf(mine)[q]], [9, { n: 9, mine: 9, theirs: 9 }, true, "-"]);
  assert.match(C.shareText(days[0], C.compare(mine, null), ""), /9 of 9 right/);
});
test("a run keeps the hands it was begun with when the list of its day was written again", async () => {
  const [a, b] = [await D.tenOf(days[0]), await D.tenOf(days[1])];
  assert.equal(await D.tenFor({ day: days[0], code: a.code }), a);
  const old = await D.tenFor({ day: days[0], code: b.code });
  assert.deepEqual(old.hands, b.hands);
  assert.ok(old.hands.every((_, q) => old.streets(q) === undefined), "no street of other hands");
});
test("the text to send says how it went and nothing about the hands", () => {
  const ks = [{ kind: "fold", cost: 0 }, { kind: "call", cost: 0.1 }];
  const hands = Array.from({ length: 10 }, (_, q) => (q === 9 ? { q, out: true } : { q, ks, did: q % 3 ? 0 : 1, hard: q > 6 }));
  assert.equal(C.shareText("2027-01-05", C.compare(hands, null), ""), "Pokey, daily challenge of 5 January 2027\n6 of 9 right. Plain hands 4 of 7, hard hands 2 of 2.\n○ ● ● ○ ● ● ○ ■ ■ –\n● ■ right, ○ □ wrong, squares are hard hands");
});
