// What Endless deals: the choice of streets, the share after the flop, and what happens while nothing is solved. No browser.
import { solved } from "../flops/solved.mjs";
import test, { after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { install, stopWorkers, workers } from "../core/shim.mjs";

install();
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
const store = await import("../../web/js/store.js");
const { CHOICES, choice, endlessMix, fits } = await import("../../web/js/mix.js");
const { DRILLS, drill } = await import("../../web/js/drills.js");
const P = await import("../../web/js/flop-pool.js");
const { attempt } = await import("../../web/js/model.js");
after(stopWorkers);

const want = (c) => store.put("meta", "settings", { ...store.get("meta", "settings"), endless: c });
beforeEach(() => want("both"));

/** Asks for spots the way the feed does: the hands and flops of late are not wanted again. */
function player(mix) {
  const stop = new AbortController();
  const avoid = [];
  const next = async () => {
    const d = await mix.source({ avoid: new Set(avoid.slice(-60)), flops: [], signal: stop.signal, fast: true });
    avoid.push(d.sig);
    return d;
  };
  return { next, stop: () => stop.abort(), many: async (n) => {
    const out = [];
    while (out.length < n) out.push(await next());
    return out;
  } };
}
const solves = () => workers.flatMap((w) => w.sent).filter((m) => m.req?.op === "solveTo").length;

test("the choice is one of three, and Both when nothing or nonsense is stored", () => {
  assert.deepEqual(CHOICES.map((x) => x[0]), ["both", "pre", "post"]);
  for (const [x, y] of [[undefined, "both"], ["river", "both"], ["pre", "pre"], ["post", "post"]]) {
    want(x);
    assert.equal(choice(), y);
  }
  assert.deepEqual([0, 1, 3].map((s) => fits(s, "pre")), [true, false, false]);
  assert.deepEqual([0, 1, 3].map((s) => fits(s, "post")), [false, true, true]);
  assert.ok([0, 1, 3].every((s) => fits(s, "both")));
});

test("Both: about 60 of 100 spots come after the flop, with nothing solved ahead", async () => {
  const p = player(endlessMix());
  const l = await p.many(200);
  const share = l.filter((d) => d.street && !d.instead).length / l.length; // without the places of a drill that had its share of the day (MOST in daily.js)
  assert.ok(share > 0.54 && share < 0.66, String(share));
  assert.ok(l.slice(0, 10).some((d) => d.street) && l.slice(0, 10).some((d) => !d.street));
  p.stop();
});

test("Both leans further to spots after the flop when the player gets those wrong, and never below the aim", async () => {
  const hands = (s, g, d) => Array.from({ length: 60 }, (_, i) => ({ t: i, k: "pf|f f", d, s, c: [51, 46], b: [], p: "CO", a: 0, acts: ["f", "c", "r9"], f: [0, 80, 20], g, l: null, pot: 4 }));
  const shareOf = async (bad) => {
    store.put("sessions", "s1", { start: 1, drill: "mixed", mode: "endless", hands: [...hands(0, bad ? "best" : "blunder", "open"), ...hands(1, bad ? "blunder" : "best", "vs-cbet")] });
    const p = player(endlessMix());
    const l = await p.many(120);
    p.stop();
    store.remove("sessions", "s1");
    return l.filter((d) => d.street).length / l.length;
  };
  const [weakAfter, weakBefore] = [await shareOf(true), await shareOf(false)];
  assert.ok(weakAfter > weakBefore + 0.03, `${weakAfter} against ${weakBefore}`);
  assert.ok(weakAfter < 0.82 && weakBefore > 0.53 && weakBefore < 0.67, `${weakAfter} against ${weakBefore}`);
});

test("Preflop: only spots before the flop, and nothing is solved", async () => {
  want("pre");
  const n = solves();
  const mix = endlessMix();
  const p = player(mix);
  assert.ok((await p.many(40)).every((d) => d.street === 0));
  assert.equal(await mix.ahead(), false);
  assert.equal(solves(), n);
  p.stop();
});

test("Postflop: never a spot before the flop, also not to fill a wait", async () => {
  want("post");
  const mix = endlessMix();
  const p = player(mix);
  const l = await p.many(60);
  assert.ok(l.every((d) => d.street > 0));
  assert.equal(await mix.rescue({}, () => true), null);
  p.stop();
});

test("missed spots that are due follow the choice", async () => {
  const pre = { id: "a", attempt: attempt(await drill("open").make({}), 0) };
  const post = { id: "b", attempt: attempt(await drill("mw-bet").make({}), 0) };
  for (const [c, ids] of [["pre", ["a"]], ["post", ["b"]], ["both", ["a", "b"]]]) {
    want(c);
    const p = player(endlessMix({ due: () => [pre, post] }));
    const back = (await p.many(24)).filter((d) => d.again).map((d) => d.card);
    assert.deepEqual(back.sort(), ids, c);
    p.stop();
  }
});

test("Postflop with no solved flop: says so in a sentence, and Both deals at once", { timeout: 60000 }, async () => {
  const was = [...DRILLS];
  DRILLS.splice(0, DRILLS.length, ...was.filter((d) => !d.street));
  try {
    want("post");
    await assert.rejects(player(endlessMix()).next(), /no solved flop to practise on.*With Mixed/);
    want("both");
    const p = player(endlessMix());
    assert.equal((await p.next()).street, 0);
    p.stop();
    assert.ok(workers.flatMap((w) => w.sent).every((m) => m.req?.op !== "solveTo" || m.req.board.length >= 8));
  } finally {
    DRILLS.splice(0, DRILLS.length, ...was);
  }
});

test("turns and rivers are worked out beforehand on the flops there are", { timeout: 300000 }, async () => {
  await solved("co-btn4");
  want("post");
  const mix = endlessMix();
  const p = player(mix);
  await p.next();
  for (let i = 0; i < 6; i++) await mix.ahead();
  const l = (await p.many(40)).filter((d) => !d.multi);
  assert.ok(l.some((d) => d.street > 1), "a turn or river against one opponent");
  assert.ok(l.every((d) => d.street > 0 && !d.wide));
  assert.ok(new Set(l.map((d) => d.sig)).size === l.length, "never the same hand twice");
  p.stop();
});

test("Both, without a connection: hands before the flop go on when no flop can be fetched", async () => {
  const p = player(endlessMix());
  await p.many(3);
  const [fetched, nav] = [globalThis.fetch, Object.getOwnPropertyDescriptor(globalThis, "navigator")];
  globalThis.fetch = async () => { throw new TypeError("Failed to fetch"); };
  Object.defineProperty(globalThis, "navigator", { value: { onLine: false }, configurable: true });
  try {
    const l = await p.many(12);
    assert.equal(l.length, 12);
    assert.ok(l.some((d) => !d.street));
  } finally {
    globalThis.fetch = fetched;
    if (nav) Object.defineProperty(globalThis, "navigator", { ...nav, configurable: true });
    p.stop();
  }
});
