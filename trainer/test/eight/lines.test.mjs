// Tables of seven and eight: the lines dealt, their names, and the check that keeps such drills away until the charts are
// trained for them. Works with the charts of today and with trained ones; `Trained` stands in for charts that are.
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { install, stopWorkers } from "../core/shim.mjs";

install();
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
// TRAINED=1 lets the first seat of a bigger table differ from the second, which is all that the check looks at.
const forced = process.env.TRAINED === "1";
if (forced) {
  const Plain = globalThis.Worker;
  globalThis.Worker = class extends Plain {
    constructor(url) {
      super(url);
      const say = this.w.listeners("message")[0];
      const first = new Set();
      this.w.off("message", say);
      this.w.on("message", (m) => (first.has(m.id) && m.res?.grid && (m.res.grid[0] = m.res.grid[0].map((_, i) => +(i === 0))), say(m)));
      const post = this.postMessage.bind(this);
      this.postMessage = (m) => (m.req?.op === "preflop" && m.req.players > 6 && !m.req.line.length && first.add(m.id), post(m));
    }
  };
}
const S = await import("../../web/js/seats.js");
const M = await import("../../web/js/model.js");
const D = await import("../../web/js/drills.js");
const E = await import("../../web/js/engine.js");
const trained = await D.bigReady();
after(stopWorkers);

test("seats are called as the engine calls them", async () => {
  assert.deepEqual(S.acting(8), ["UTG", "UTG1", "LJ", "HJ", "CO", "BTN", "SB", "BB"]);
  assert.deepEqual(S.acting(7), ["UTG", "LJ", "HJ", "CO", "BTN", "SB", "BB"]);
  assert.deepEqual(S.acting(6), ["UTG", "HJ", "CO", "BTN", "SB", "BB"]);
});

test("a spot's name says its table, and old names still mean six seats", () => {
  assert.equal(M.preKey(["f", "r2.5"]), "pf|f r2.5");
  assert.equal(M.preKey(["f", "r2.5"], 40), "pf|f r2.5|40");
  assert.equal(M.preKey([], 100, 8), "pf||100|8");
  for (const [l, s, n] of [[[], 100, 6], [["f", "c"], 40, 6], [["f"], 100, 8], [["r4", "c"], 60, 7], [["r2.5"], 100, 2]]) assert.deepEqual(M.readPreKey(M.preKey(l, s, n)), { line: l, stack: s, players: n });
  assert.equal(M.readPreKey("some-flop|1.2"), null);
});

/** Plays a planned line through: who is to act, and whether it can happen. */
function walk({ line, n }) {
  const out = new Set();
  const put = Array.from({ length: n }, (_, s) => (s === 0 ? 0.5 : s === 1 ? 1 : 0));
  let cur = 1;
  let s = 2 % n;
  for (const t of line) {
    if (t === "f") out.add(s);
    else if (t === "R") put[s] = cur = cur * 3;
    else assert.ok(t === "c" && put[s] < cur, line.join(" ")), (put[s] = cur);
    do s = (s + 1) % n; while (out.has(s));
  }
  return s;
}
test("every line ends at the seat it is meant for", () => {
  for (const n of [6, 7, 8]) for (const l of S.linesOf(n)) {
    assert.equal((walk(l) - 2 + n) % n, l.hero, `${n}: ${l.line.join(" ")}`);
    assert.ok(l.w > 0 && l.n === n);
  }
});
test("bigger tables have every seat, crowds of limpers and callers, and no line twice", () => {
  for (const n of [7, 8]) {
    const all = S.linesOf(n);
    const of = (f) => all.filter(f);
    // The small blind first in is both an open and blind against blind, as at six.
    assert.equal(new Set(all.map((l) => l.line.join(" "))).size, all.length - 1);
    assert.deepEqual(of((l) => l.spot === "rfi").map((l) => l.hero), [...Array(n - 1).keys()]);
    assert.deepEqual([...new Set(of((l) => l.spot === "vs_limp").map((l) => l.limpers))].sort(), [1, 2, 3, 4, 5]);
    assert.deepEqual([...new Set(of((l) => l.spot === "squeeze").map((l) => l.callers))].sort(), [1, 2, 3, 4]);
    // An open can come from each seat that has another behind it, the small blind's being its own spot.
    assert.equal(of((l) => l.spot === "vs_open").length, ((n - 2) * (n + 1)) / 2);
  }
});
test("a 3-bet from a blind is seen at any table", () => {
  assert.equal(S.blindThreeBet("f f f r2.5 f r10".split(" ")), true);
  assert.equal(S.blindThreeBet("f f f f f r2.5 f r10".split(" "), 8), true);
  assert.equal(S.blindThreeBet("f f r2.5 r8 f f f f".split(" "), 8), false);
  assert.equal(S.blindThreeBet("f r2.5 f f r8".split(" "), 7), false, "the button's");
});

test("a bigger table counts as borrowed while its first two seats play alike", async () => {
  const chart = (a, b) => async (line) => ({ grid: line.length ? b : a });
  const [x, y] = [[[1, 0], [0, 1]], [[1, 0], [0.5, 0.5]]];
  assert.equal(await S.borrowed(8, 100, chart(x, x)), true);
  assert.equal(await S.borrowed(8, 100, chart(x, y)), false);
  assert.equal(await S.borrowed(8, 100, chart(null, null)), true, "no answers at all are not trained ones");
  assert.equal(await S.borrowed(6, 100, chart(x, x)), false);
});

const drillAt = async (id, seats, times = 12) => {
  const out = [];
  let none = 0;
  for (let i = 0; i < times; i++) await D.drill(id).make({ avoid: new Set(out.map((d) => d.sig)), seats }).then((d) => out.push(d), (e) => {
    // Today's charts lack many crowded lines, so a stand-in for trained ones may come up empty now and then. Real ones may not.
    if (!forced || !/No spot/.test(e.message) || ++none > times / 2) throw e;
  });
  return out;
};
test("seven and eight seats are dealt once trained, and never before", async () => {
  if (forced) assert.equal(trained, true);
  assert.equal(S.bigNow(), trained);
  assert.ok(!D.DRILLS.some((d) => d.id === "live-pots"), "closed, trained or not: with limpers or callers in the pot nothing is graded before the flop (bot/eval/PREFLOP-AGREE.md)");
  for (const id of ["open", "bb-defend", "vs-open", "vs-3bet", "blinds"]) for (const n of [7, 8]) for (const d of await drillAt(id, n, 4)) {
    assert.equal(d.seats.length, trained ? n : 6, id);
    assert.equal(d.drill, id);
    const again = await D.replay({ k: d.key, c: d.hero.cards, p: d.seats[d.hero.seat].name, d: id });
    assert.deepEqual([again.seats.length, again.freq, again.line], [d.seats.length, d.freq, d.line], "opened again from its name");
  }
  S.pickSeats(8);
  assert.equal(await S.seatsFor(), trained ? 8 : 6);
  S.pickSeats(null);
  assert.equal(await S.seatsFor(), 6, "nothing chosen: six");
});

test("the drill for live tables", async () => {
  if (!trained) {
    await assert.rejects(() => D.drill("live-pots").make({ avoid: new Set() }));
    return;
  }
  const seen = new Set();
  for (const d of await drillAt("live-pots", undefined, 40)) {
    assert.equal(d.seats.length, 8, "eight even where the player's table has six");
    const raise = d.line.findIndex((t) => t !== "f" && t !== "c");
    const before = d.line.slice(0, raise < 0 ? undefined : raise).filter((t) => t === "c").length;
    if (raise < 0) assert.ok(before >= 2 && before <= 5), seen.add("limps");
    else if (before) seen.add("over limps");
    else assert.equal(d.line[raise], "r4"), assert.ok(d.line.slice(raise).includes("c")), seen.add("big open");
    assert.ok(d.freq.every((x) => x >= 0));
  }
  assert.equal(seen.size, 3);
});

test("a drill of the player's own can name the seats of a bigger table", async () => {
  const spec = { name: "UTG1 opens", street: "preflop", seats: 8, hero: ["utg+1"], spots: ["rfi"] };
  if (!trained) return assert.match(D.validateSpec(spec).error, /no answers of their own/);
  const { spec: s } = D.validateSpec(spec);
  assert.deepEqual([s.seats, s.hero], [8, ["UTG1"]]);
  const d = await D.customDrill(spec).make({ avoid: new Set() });
  assert.deepEqual([d.seats.length, d.seats[d.hero.seat].name, d.line], [8, "UTG1", ["f"]]);
  assert.match(D.validateSpec({ ...spec, seats: 7 }).error, /UTG1|seat/i);
  // Bigger tables may be named after the flop too. A spot from before it still does not go with that, and where no flop of the
  // seat is stored, as here, the reason is the missing pot and not the table (with stored flops: library/plan.test.mjs).
  assert.match(D.validateSpec({ ...spec, street: "flop" }).error, /Preflop spots cannot be combined/);
  assert.match(D.validateSpec({ ...spec, street: "flop", spots: undefined }).error, /no pot like that|No flop like that/);
  const six = D.validateSpec({ ...spec, seats: undefined, hero: ["MP"] }).spec;
  assert.deepEqual([six.seats, six.hero], [undefined, ["HJ"]]);
});

test("no size in a dealt line is far from what the charts know", async () => {
  if (!trained) return;
  for (const d of await drillAt("live-pots", 8, 15)) assert.equal(await E.sizeNote(d.line, { players: 8 }), "", d.line.join(" "));
});

test("charts that contradict themselves all over are not dealt", async () => {
  const { ROUGH, disorder } = await import("../../web/js/tutor-facts.js");
  const pf = await E.preflop(["f", "f", "f"]);
  assert.ok(disorder(pf) < ROUGH, "a common open is clean");
  // Every second kicker folds what its neighbours play: noise.
  const torn = { ...pf, grid: pf.grid.map((q, k) => (q ? pf.acts.map((_, i) => +(i === (k % 13) % 2)) : q)) };
  assert.ok(disorder(torn) > ROUGH);
  for (const id of ["vs-open", "bb-defend"]) for (const d of await drillAt(id, 8, 10)) assert.ok(disorder(d.view) <= ROUGH, d.line.join(" "));
});
