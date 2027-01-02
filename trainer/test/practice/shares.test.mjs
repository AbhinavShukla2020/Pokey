// Stored flops are dealt as often as real cards bring them: the list says how much each stands for (`w`, flop-set.mjs), whichever kinds were solved more often.
// The list here is made up, with far too many paired and one-suit flops, so that nothing hangs on what ships. No flop is opened: which one is asked for first is all.
import "../core/late-on.mjs"; // looks at kinds of spots that are closed for players now (trust.js), for itself
import test, { after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { install, stopWorkers } from "../core/shim.mjs";
import { allFlops, weigh } from "../../flop-set.mjs";

globalThis.pokeyAllSpots = true;
install();
const real = globalThis.fetch;
const [sample] = JSON.parse(fs.readFileSync(new URL("../flops/index.json", import.meta.url)));
const { name, parse } = await import("../../web/js/cards.js");
const PLAN = JSON.parse(fs.readFileSync(new URL("../../library.json", import.meta.url)));

const KINDS = {
  paired: (c) => new Set(c.map((x) => x >> 2)).size < 3,
  "one suit": (c) => new Set(c.map((x) => x & 3)).size === 1,
  "two suits": (c) => new Set(c.map((x) => x & 3)).size === 2,
};
const kinds = (board) => Object.keys(KINDS).filter((k) => KINDS[k](parse(board)));
/** The same numbers every time. */
const seeded = (a) => () => {
  a = (a + 0x6d2b79f5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
};
// The first 24 flops of the plan, which stand for all, and 14 more of each kind that real cards bring seldom: so the library grew.
const rng = seeded(5);
const mixed = allFlops().map((x) => [rng(), x.b.map(name).join("")]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
const some = (n, f) => mixed.filter(f).slice(0, n);
const plan = PLAN.flops.slice(0, 24);
const boards = [...plan, ...["one suit", "paired"].flatMap((k) => some(14, (b) => kinds(b).includes(k) && !plan.includes(b)))];
const w = weigh(boards);
const POTS = { "btn-bb": ["BTN vs BB", "raised pot", 5], "co-bb": ["CO vs BB", "raised pot", 4], "btn-bb3": ["BTN vs BB", "3-bet pot", 5] };
const lined = (match) => PLAN.matches[match].split(" ").map((x) => (x === "R" ? "r" : x));
const { preflop } = await import("../../web/js/engine.js");
/** The line of a pot with the raises of the charts, as index.mjs writes it. */
async function lineOf(match) {
  const line = [];
  for (const x of lined(match)) line.push(x === "r" ? "r" + (await preflop(line)).acts.find((a) => a.t === "r").to : x);
  return line;
}
const index = [];
for (const [match, [who, pot_type, seat]] of Object.entries(POTS)) {
  const line = await lineOf(match);
  boards.forEach((board, i) => index.push({ ...sample, id: `${match}-${board}`, match, who, pot_type, line, seats: [1, seat], board, w: w[i] }));
}
index.push({ ...sample, w: 0 }, ...boards.slice(24, 29).map((board, i) => ({ ...sample, id: `btn-bb4-${board}`, board, w: 0.2 }))); // the sample beside five others of its pot

let asked = null;
globalThis.fetch = async (u, ...o) => {
  if (/flops\/index\.json/.test(String(u))) return { ok: true, status: 200, json: async () => structuredClone(index) };
  const m = /data\/flops\/([^/]+)\.bin/.exec(String(u));
  if (!m) return real(u, ...o);
  asked?.(m[1]);
  return { ok: true, status: 200, arrayBuffer: async () => { throw new Error("not opened here"); } };
};
const D = await import("../../web/js/drills.js");
const R = await import("../../web/js/range-spots.js");
const T = await import("../../web/js/tree.js");
after(stopWorkers);
await T.libraryIndex();

const random = Math.random;
/** Which flop is asked for first by `f({signal, flops})`. */
async function first(f, flops) {
  const stop = new AbortController();
  let id = null;
  asked = (x) => ((id ??= x), stop.abort());
  await f({ signal: stop.signal, flops, now: true }).catch((e) => id || assert.fail(e));
  asked = null;
  return id;
}
/** `n` draws of one pot; with `avoid` the latest flops are to be passed over, as in Practice. */
async function draws(f, n, avoid = 0) {
  const out = [];
  while (out.length < n) {
    const id = await first(f, avoid ? out.slice(-avoid) : []);
    assert.ok(id, "a flop was asked for");
    out.push(id);
  }
  return out;
}
const boardOf = (id) => id.slice(id.lastIndexOf("-") + 1);
function matches(ids, what, off = 0.03) {
  for (const k of Object.keys(KINDS)) {
    const want = boards.reduce((s, b, i) => s + (kinds(b).includes(k) ? w[i] : 0), 0);
    const got = ids.filter((id) => kinds(boardOf(id)).includes(k)).length / ids.length;
    const even = boards.filter((b) => kinds(b).includes(k)).length / boards.length;
    console.log(`     ${what}: ${k} ${(100 * got).toFixed(1)}% of ${ids.length}, by the weights ${(100 * want).toFixed(1)}%, if dealt evenly ${(100 * even).toFixed(1)}%`);
    assert.ok(Math.abs(got - want) <= off, `${what}: ${k} ${got} and ${want}`);
  }
}
const SPEC = { "btn-bb": ["BTN", "raised"], "co-bb": ["CO", "raised"], "btn-bb3": ["BTN", "3bet"], "btn-bb4": ["BTN", "4bet"] };
/** One pot, asked for as a custom drill is. */
const pot = (match, more) => (opt) => D.customDrill({ name: "t", street: "flop", hero: [SPEC[match][0]], villain: ["BB"], pot: SPEC[match][1], ...more }, "t", { everything: true }).make(opt);
const N = 3000;
// How many of the latest flops are passed over: practice.js takes 8 in drills, or a third of all flops where that is fewer, and a third of all in whole
// hands; range-practice.js the 60 ranges it keeps.
const LATEST = Math.min(8, Math.floor(index.length / 3));
const THIRD = Math.floor(index.length / 3);

for (const match of Object.keys(POTS)) test(`${match}: the flops of a drill come by their weights, also when the latest are passed over`, async () => {
  Math.random = seeded(1);
  try {
    matches(await draws(pot(match), N), match);
    const l = await draws(pot(match), N, LATEST);
    matches(l, `${match}, the latest 8 passed over`);
    assert.ok(l.every((id, i) => !l.slice(Math.max(0, i - 8), i).includes(id)), "none of the latest 8 again");
  } finally {
    Math.random = random;
  }
});
test("a drill of Practice itself does the same", async () => {
  Math.random = seeded(2);
  globalThis.pokeyFlopChoice = "off"; // that list knows the flops that ship, not the made-up ones here, and for players all those after one raise are from one pot: "every pot with graded flops is dealt" in choosing-flops.test.mjs
  try {
    const l = await draws((o) => D.drill("vs-cbet").make(o), N, LATEST);
    assert.ok(new Set(l.map((x) => x.slice(0, x.lastIndexOf("-")))).size > 1, "several pots");
    matches(l, "facing a flop bet");
  } finally {
    delete globalThis.pokeyFlopChoice;
    Math.random = random;
  }
});
test("and with everything dealt in a sitting named, as Practice does now", async () => {
  Math.random = seeded(6);
  try {
    for (const match of Object.keys(POTS)) {
      const l = await draws(pot(match), N, 100);
      matches(l, `${match}, the latest 100 named`);
      const [bs, rest] = [l.map(boardOf), Math.floor(boards.length / 3)];
      assert.ok(bs.every((b, i) => !bs.slice(Math.max(0, i - rest), i).includes(b)), `none of the latest ${rest} again`);
    }
  } finally {
    Math.random = random;
  }
});
test("whole hands too", async () => {
  Math.random = seeded(3);
  try {
    const l = (await draws((o) => D.fullHand(o), 4 * N, THIRD)).filter((x) => !x.startsWith("btn-bb4"));
    matches(l, "whole hands");
  } finally {
    Math.random = random;
  }
});
test("and whole ranges, within what is decided there", () => {
  const list = index.filter((e) => e.match !== "btn-bb4"); // any pot, as the page begins
  const jobs = R.jobs(list);
  assert.ok(jobs.length >= list.length);
  const past = [];
  const rnd = seeded(4);
  const l = Array.from({ length: N }, () => {
    const x = R.deal(list, { past: past.slice(-60), random: rnd });
    past.push(R.keyOf(x));
    return x.e.id;
  });
  matches(l, "whole ranges");
});
test("a flop without a weight waits until there is no other, seen or not", async () => {
  const { byShare } = await import("../../web/js/flop-pool.js");
  const [a, b, none] = [{ board: "Ah7d2c", w: 0.1 }, { board: "Kh7d2c", w: 0.9 }, { board: "Kd8c5h" }];
  const rnd = seeded(6);
  for (let i = 0; i < 200; i++) {
    assert.notEqual(byShare([a, b, none], { random: rnd }), none);
    assert.equal(byShare([a, b, none], { fresh: (x) => x !== b, random: rnd }), a, "a fresh one before a seen one");
    assert.notEqual(byShare([a, b, none], { fresh: (x) => x === none, random: rnd }), none, "a seen one before one without a weight");
  }
  assert.equal(byShare([none], { fresh: () => false }), none);
  Math.random = seeded(7);
  try {
    const l = await draws(pot("btn-bb4"), 300, LATEST);
    assert.ok(!l.includes(sample.id));
    assert.equal(await first(pot("btn-bb4", { texture: "rainbow" })), sample.id, "the others have one suit");
  } finally {
    Math.random = random;
  }
});
