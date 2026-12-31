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
  for (const d of days.slice(0, +process.env.DAYS || 1)) {
    const x = read(d);
    for (const [q, h] of C.unpack(x.code).hands.entries()) assert.ok(await D.openHand(h, { streets: x.streets[q]?.map(R.readStreet) }), `${d}, hand ${q + 1}: ${h.k}`);
  }
  assert.equal(solves(), 0);
  const x = read(days[0]);
  const P = await load("flop-pool.js");
  const h = C.unpack(x.code).hands.find((_, q) => x.streets[q]);
  Object.assign(await P.openBook(await P.flopOf(h.k.split("|")[0])), { given: undefined, cache: new Map() });
  await D.openHand(h);
  assert.ok(solves() > 0, "without the stored street it is solved, so the count above means something");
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
