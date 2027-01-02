// The WebAssembly engine: equities against plain enumeration, preflop betting against an
// independent rules model, bad input, and the worker that wraps it.
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { best, compare, install, nested, rawEngine, rng, stopWorkers, workers } from "./shim.mjs";

install();
const C = await import("../../web/js/cards.js");
const E = await import("../../web/js/engine.js");
after(stopWorkers);
const call = rawEngine();
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b}`);

/* ---------- equity ---------- */

/** Equity of weighted combos a against b by dealing every card that can come. */
function enumerate(a, b, board, dead = []) {
  let [w, n] = [0, 0];
  const each = new Map();
  for (const [x, wx] of a) for (const [y, wy] of b) {
    const used = [...C.COMBOS[x], ...C.COMBOS[y], ...board];
    if (new Set(used).size < used.length || used.some((c) => dead.includes(c))) continue;
    const deck = Array.from({ length: 52 }, (_, c) => c).filter((c) => !used.includes(c) && !dead.includes(c));
    let [u, k] = [0, 0];
    const run = (at, extra) => {
      if (board.length + extra.length === 5) {
        const full = [...board, ...extra];
        const c = compare(best([...C.COMBOS[x], ...full]), best([...C.COMBOS[y], ...full]));
        u += c > 0 ? 1 : c === 0 ? 0.5 : 0;
        k++;
        return;
      }
      for (let i = at; i < deck.length; i++) run(i + 1, [...extra, deck[i]]);
    };
    run(0, []);
    w += wx * wy * u;
    n += wx * wy * k;
    const s = each.get(x) || [0, 0];
    each.set(x, [s[0] + wy * u, s[1] + wy * k]);
  }
  return { eq: w / n, each };
}
const some = (r, n, dead) => {
  const out = new Map();
  while (out.size < n) {
    const [x, y] = r.deal(2, dead);
    out.set(C.combo(x, y), Math.round(r() * 90 + 10) / 100);
  }
  return [...out];
};
const text = (cs) => cs.map(C.name).join("");

test("equity: rivers and turns match plain enumeration, in total and per combo", () => {
  const r = rng(5);
  for (let i = 0; i < 40; i++) {
    const board = r.deal(i % 2 ? 5 : 4);
    const size = i % 2 ? 40 : 5;
    const [a, b] = [some(r, size, board), some(r, size, board)];
    if (i % 5 === 0) b[0] = [a[0][0], 0.7]; // the same two cards in both ranges
    const dead = i % 4 === 0 ? r.deal(2, board) : [];
    const got = call({ op: "equity", a, b, board: text(board), dead: text(dead), combos: true });
    const want = enumerate(a, [...new Map(b)], board, dead);
    if (!want.each.size) continue;
    near(got.equity, want.eq, 1e-5, "total " + text(board));
    for (const [c, e] of got.combos) near(e, want.each.get(c)[0] / want.each.get(c)[1], 0.0006, "combo " + c);
  }
});

test("equity: flops are exact for small ranges and close for big ones", () => {
  const r = rng(6);
  for (let i = 0; i < 6; i++) {
    const board = r.deal(3);
    const [a, b] = [some(r, 2, board), some(r, 2, board)];
    const want = enumerate(a, b, board);
    if (want.each.size) near(call({ op: "equity", a, b, board: text(board) }).equity, want.eq, 1e-5, text(board));
  }
  // The two sides of a sampled answer agree with each other.
  const big = { a: "22+,A2+,KT+,QTs+,JTs", b: "77+,ATs+,AJo+,KQs", board: "Td9h4h" };
  const x = call({ op: "equity", ...big }).equity;
  const y = call({ op: "equity", ...big, a: big.b, b: big.a }).equity;
  near(x + y, 1, 1e-4, "both sides");
});

test("equity: well-known preflop match-ups", () => {
  for (const [a, b, want] of [["AA", "KK", 0.8195], ["AKs", "QQ", 0.4605], ["AKo", "QQ", 0.4324], ["AKo", "22", 0.4736], ["AhKh", "AsKs", 0.5], ["AA", "random", 0.852], ["72o", "random", 0.3458], ["AsAh", "7c2d", 0.8824]]) {
    near(call({ op: "equity", a, b }).equity, want, 0.013, `${a} v ${b}`);
  }
});

test("equity: ranges as text, as 169 weights and as pairs give one answer", () => {
  const w = Array(169).fill(0);
  w[C.classFrom("AKs")] = 0.5;
  w[C.classFrom("77")] = 1;
  const pairs = C.COMBOS.map((_, i) => [i, w[C.CLASS[i]]]).filter((x) => x[1]);
  const board = "Kd8c5h2s";
  const [x, y, z] = ["AKs:0.5, 77", w, pairs].map((a) => call({ op: "equity", a, b: "QQ+,KQ", board }).equity);
  near(x, y, 1e-9, "text and weights");
  near(x, z, 1e-9, "text and pairs");
});

/* ---------- preflop ---------- */

/** No-limit betting before the flop, written from the rules. Money in cents of a big blind. */
class Table {
  constructor(stacks, strict = true) {
    this.strict = strict;
    const n = (this.n = stacks.length);
    this.stack = stacks.map((x) => Math.round(x * 100));
    this.bet = Array(n).fill(0);
    this.folded = Array(n).fill(false);
    this.fresh = Array(n).fill(true); // may still raise
    this.high = 100;
    this.step = 100;
    this.pay(n === 2 ? 1 : 0, 50);
    this.pay(n === 2 ? 0 : 1, 100);
    this.turn = n === 2 ? 1 : 2;
    this.over = false;
    this.raised = false;
    this.pending = new Set([...this.stack.keys()].filter((p) => this.stack[p] > 0));
    this.find(this.turn);
  }
  pay(p, x) {
    const y = Math.min(x, this.stack[p]);
    this.stack[p] -= y;
    this.bet[p] += y;
  }
  can(p) {
    return !this.folded[p] && this.stack[p] > 0;
  }
  find(from) {
    const seats = [...this.stack.keys()];
    if (seats.filter((p) => !this.folded[p]).length === 1) return (this.over = true);
    for (let k = 0; k < this.n; k++) {
      const p = (from + k) % this.n;
      if (!this.can(p) || !this.pending.has(p)) continue;
      const alone = !seats.some((q) => q !== p && this.can(q));
      if (alone && this.bet[p] >= Math.max(...seats.filter((q) => q !== p && !this.folded[q]).map((q) => this.bet[q]))) continue;
      this.turn = p;
      return;
    }
    this.over = true;
  }
  get call() {
    return Math.min(this.stack[this.turn], Math.max(0, this.high - this.bet[this.turn]));
  }
  get max() {
    return this.bet[this.turn] + this.stack[this.turn];
  }
  get min() {
    return Math.min(this.max, this.high + this.step);
  }
  get mayRaise() {
    const p = this.turn;
    return this.fresh[p] && this.max > this.high && [...this.stack.keys()].some((q) => q !== p && this.can(q));
  }
  act(a) {
    const p = this.turn;
    if (a === "f") this.folded[p] = true;
    else if (a === "c") this.pay(p, this.call);
    else {
      const full = a - this.high >= this.step || (!this.strict && !this.raised);
      this.step = Math.max(this.step, a - this.high);
      this.pay(p, a - this.bet[p]);
      this.high = a;
      this.raised = true;
      for (let q = 0; q < this.n; q++) {
        if (q === p || !this.can(q)) continue;
        this.pending.add(q);
        if (full) this.fresh[q] = true;
      }
    }
    this.fresh[p] = false;
    this.pending.delete(p);
    this.find((p + 1) % this.n);
  }
}

test("preflop: 1,500 random hands follow the rules of betting", () => {
  const r = rng(21);
  let [decisions, allins, limps, unequal, missing] = [0, 0, 0, 0, 0];
  for (let it = 0; it < 1500; it++) {
    const n = 2 + r.int(5);
    const base = [100, 100, 40, 20, 200, 12][r.int(6)];
    const odd = r() < 0.4;
    const stacks = Array.from({ length: n }, () => (odd ? Math.round((1 + r() * 150) * 100) / 100 : base));
    const t = new Table(stacks);
    const line = [];
    for (;;) {
      const s = call({ op: "preflop", line, ...(odd ? { stacks } : { players: n, stack: base }) });
      const at = `${JSON.stringify(stacks)} ${line.join(" ")}`;
      assert.equal(s.error, undefined, at);
      assert.equal(s.over, t.over, "over " + at);
      const total = s.pot + s.seats.reduce((x, q) => x + q.stack, 0);
      near(total, stacks.reduce((x, y) => x + y), 1e-6, "chips " + at);
      const allin = t.stack.map((x) => x === 0);
      if (t.over && t.folded.filter((x) => !x).length > 1) {
        // Uncalled chips go back once the betting is over.
        const top = t.bet.indexOf(Math.max(...t.bet));
        const back = t.bet[top] - Math.max(...t.bet.filter((_, p) => p !== top));
        t.bet[top] -= back;
        t.stack[top] += back;
      }
      s.seats.forEach((q, p) => {
        near(q.stack, t.stack[p] / 100, 1e-6, `stack ${p} ${at}`);
        near(q.in, t.bet[p] / 100, 1e-6, `in ${p} ${at}`);
        assert.equal(q.folded, t.folded[p], at);
        assert.equal(q.allin, allin[p], `allin ${p} ${at}`);
        assert.ok(q.reach.length === 169 && q.reach.every((x) => x >= 0 && x <= 1), at);
      });
      assert.equal(s.log.length, line.length);
      if (t.over) break;
      decisions++;
      unequal += odd;
      assert.equal(s.seat, t.turn, "turn " + at);
      near(s.toCall, t.call / 100, 1e-6, "to call " + at);
      near(s.maxTo, t.max / 100, 1e-6, "max " + at);
      if (t.mayRaise) near(s.minTo, t.min / 100, 1e-6, "min " + at);
      // The menu holds only legal actions, and every hand's frequencies add up.
      for (const a of s.acts) {
        if (a.t === "f") assert.ok(t.call > 0, at);
        else if (a.t === "r") assert.ok(t.mayRaise && a.to * 100 >= t.min - 0.01 && a.to * 100 <= t.max + 0.01, `raise ${a.to} ${at}`);
        else assert.ok(a.t === (t.call > 0 ? "c" : "x") && Math.abs(a.to * 100 - t.bet[t.turn] - t.call) < 0.01, at);
        if (a.t === "r") assert.equal(a.allin, Math.abs(a.to * 100 - t.max) < 0.01, at);
      }
      assert.equal(s.grid.length, 169);
      for (const q of s.grid) {
        if (!q) missing++;
        else {
          assert.equal(q.length, s.acts.length, at);
          near(q.reduce((x, y) => x + y), 1, 0.0031, "frequencies " + at);
        }
      }
      const roll = r();
      let a;
      if (roll < 0.35 && t.call) a = "f";
      else if (roll < 0.75 || !t.mayRaise) a = "c";
      else if (roll < 0.82) a = t.max;
      else a = Math.min(t.max, t.min + r.int(4) * 37);
      if (a === "c" && t.high === 100 && t.call) limps++;
      if (a === t.max) allins++;
      line.push(a === "f" ? "f" : a === "c" ? (t.call ? "c" : "x") : a === t.max ? "a" : "r" + a / 100);
      t.act(a);
    }
  }
  assert.ok(decisions > 3000 && allins > 200 && limps > 200 && unequal > 500, `${decisions} ${allins} ${limps} ${unequal}`);
});

test("preflop: standard lines", () => {
  const p = (line, o) => call({ op: "preflop", line: line ? line.split(" ") : [], ...o });
  let s = p("");
  assert.deepEqual([s.pot, s.toCall, s.minTo, s.maxTo, s.seat], [1.5, 1, 2, 100, 2]);
  assert.ok(!s.acts.some((a) => a.t === "c"), "no open limp offered");
  const aces = s.grid[C.classFrom("AA")];
  assert.ok(aces[aces.length - 1] > 0.95);
  assert.ok(s.grid[C.classFrom("72o")][0] > 0.95);
  s = p("f f f r2.5 f");
  assert.deepEqual([s.pot, s.toCall, s.minTo, s.seat], [4, 1.5, 4, 1]);
  s = p("f f f r2.5 f c");
  assert.deepEqual([s.over, s.pot, s.seats[5].stack, s.seats[1].stack], [true, 5.5, 97.5, 97.5]);
  s = p("f f f f f");
  assert.deepEqual([s.over, s.pot], [true, 1.5]);
  s = p("f f f f c");
  assert.deepEqual([s.over, s.toCall, s.seat, s.acts[0].t], [false, 0, 1, "x"]);
  s = p("", { players: 2 });
  assert.deepEqual([s.seat, s.toCall, s.pot], [1, 0.5, 1.5]);
});

test("preflop: a first all-in for less than a full raise does not reopen the betting to a limper", () => {
  const stacks = [100, 100, 100, 1.5];
  const line = ["c", "a", "c", "c"];
  const t = new Table(stacks, true);
  ["c", 150, "c", "c"].forEach((a) => t.act(a));
  const s = call({ op: "preflop", line, stacks });
  assert.deepEqual([s.seat, s.toCall, t.mayRaise], [2, 0.5, false]);
  assert.ok(!s.acts.some((a) => a.t === "r"), JSON.stringify(s.acts));
});

/* ---------- bad input ---------- */

const solve = { op: "solve", board: "Kd8c5h2s", pot: 10, stack: 20, ranges: ["AA,KK,QQ", "JJ,TT,99"] };
test("bad input gives an error and the engine goes on", () => {
  const bad = [
    "", "{", "null", {}, { op: "x" },
    { op: "preflop", line: ["zz"] }, { op: "preflop", line: [5] }, { op: "preflop", players: 1 }, { op: "preflop", players: 10 }, { op: "preflop", stack: 0 }, { op: "preflop", stacks: [] },
    { op: "preflop", line: ["f", "f", "f", "f", "f", "f"] },
    { op: "equity" }, { op: "equity", a: "", b: "KK" }, { op: "equity", a: "AAA", b: "KK" }, { op: "equity", a: "AA:2", b: "KK" }, { op: "equity", a: [[5000, 1]], b: "KK" },
    { op: "equity", a: "AA", b: "KK", board: "KdKd2c" }, { op: "equity", a: "AA", b: "KK", board: "Kd8" }, { op: "equity", a: "é", b: "KK" },
    { op: "more" }, { op: "node", steps: [] }, { op: "exploit" },
    { ...solve, board: "Kd8c" }, { ...solve, pot: 0 }, { ...solve, ranges: null }, { ...solve, ranges: ["", "KK"] }, { ...solve, ranges: ["AhKh", "AhKh"] },
  ];
  for (const q of bad) assert.equal(typeof call(q).error, "string", JSON.stringify(q));
  near(call({ op: "equity", a: "AA", b: "KK" }).equity, 0.82, 0.013, "still works");
});

/* ---------- the worker ---------- */

test("worker: a request that crashes the engine fails, and the next one works", async () => {
  // Known crashes of the Rust side; see the report. If they are fixed there, any error text will do.
  for (const q of [{ a: "A  h", b: "KK" }, { a: "AA", b: "KK", board: "2c3c4c5c6c7c" }]) {
    await assert.rejects(E.equity(q));
    near((await E.equity({ a: "AA", b: "KK" })).equity, 0.82, 0.013, "after a crash");
  }
  await assert.rejects(E.preflop([], { players: 1e12 }));
  assert.equal((await E.preflop([])).pot, 1.5);
  await assert.rejects(E.preflop(["zz"]));
  assert.equal(await E.preflop([]), await E.preflop([]), "answers are kept");
});

const spot = { board: "Kd8c5h2s", pot: 10, stack: 20, ranges: ["AA,KK,QQ,AK", "JJ,TT,99,KQ"], target: 0.01, maxMs: 6000 };
test("solving: the same spot asked for twice is solved once", async () => {
  const seen = [0, 0];
  const [a, b] = await Promise.all([0, 1].map((i) => E.solveSpot("same", spot, () => seen[i]++)));
  assert.equal(a, b);
  assert.ok(a.exploit <= 0.01 && seen[0] && seen[1]);
  assert.equal(await E.solveSpot("same", spot), a);
  assert.equal(workers.at(-1).sent.filter((m) => m.req?.op === "solveTo").length, 1);
});

test("solving: a newer spot stops older ones, including those still waiting", async () => {
  const hard = { ...spot, ranges: ["random", "random"], target: 0, maxMs: 20000 };
  const t0 = performance.now();
  const old = ["one", "two", "three"].map((k) => E.solveSpot(k, hard).then(() => "solved", (e) => e.message));
  const last = E.solveSpot("last", spot);
  assert.deepEqual(await Promise.all(old), ["stopped", "stopped", "stopped"]);
  assert.ok((await last).exploit <= 0.01);
  assert.equal(E.live.key, "last");
  assert.equal((await E.solvedNode([])).player, 0);
  assert.ok(performance.now() - t0 < 10000, "old spots were not worked through");
});

test("solving: going back to a stopped spot, stopping by hand, and failing", async () => {
  const hard = { ...spot, ranges: ["random", "random"], target: 0, maxMs: 20000 };
  const out = (p) => p.then(() => "solved", (e) => e.message);
  let going;
  const started = new Promise((k) => (going = k));
  const a = out(E.solveSpot("a", hard, going));
  await started;
  const b = out(E.solveSpot("b", hard));
  const again = E.solveSpot("a", spot);
  assert.deepEqual([await a, await b], ["stopped", "stopped"]);
  assert.ok((await again).exploit <= 0.01);
  const c = out(E.solveSpot("c", hard));
  E.stopSolve();
  const c2 = E.solveSpot("c", spot);
  assert.equal(await c, "stopped");
  await c2;
  assert.match(await out(E.solveSpot("bad", { ...spot, ranges: ["", "KK"] })), /empty/);
  await E.solveSpot("bad", spot); // a failed spot can be asked for again
  await assert.rejects(E.solvedNode([99])); // crashes the engine
  assert.ok((await E.solveSpot("bad", spot)).iters > 0);
  assert.equal((await E.solvedNode([])).player, 0);
});

test("odd requests give an error or a sane answer, never a crash", () => {
  const no = (req) => assert.ok(call(req).error, JSON.stringify(req));
  no({ op: "equity", a: "A  h", b: "KK" });
  no({ op: "equity", a: "AhAh", b: "KK" });
  no({ op: "equity", a: "AA", b: "KK", board: "2c3c4c5c6c7c" });
  no({ op: "equity", a: "AhKh", b: "AhQd" });
  no({ op: "preflop", line: [], players: 1e12 });
  assert.ok(!call(solve).error);
  no({ op: "node", steps: [""] });
  no({ op: "node", steps: [99] });
  no({ op: "node", steps: [1e18] });
  assert.ok(!call({ op: "more", iters: 1, ms: -5 }).error);
  assert.ok(!call({ op: "more", iters: 1, ms: 1e30 }).error);
});

test("preflop: chips nobody called are not in the final pot", () => {
  const s = call({ op: "preflop", line: ["a", "c"], stacks: [20, 100] });
  assert.deepEqual([s.over, s.pot, s.seats[0].stack + s.seats[1].stack], [true, 40, 80]);
});

test("solving: a flop, live, close to a known answer", () => {
  // AA and air against kings on a board that cannot change much: the values must add up to the pot.
  const flop = { op: "solve", board: "Kd8c5h", pot: 10, stack: 20, ranges: ["AA,KK,QQ,76s", "JJ,TT,99,AKs,KQs"], rake: "none" };
  const info = call(flop);
  assert.ok(info.mb > 0 && info.mb < 300);
  const r = call({ op: "more", iters: 150, ms: 60000 });
  assert.ok(r.iters === 150 && r.exploit >= 0 && r.exploit < 0.02, JSON.stringify(r));
  near(r.ev[0] + r.ev[1], 10, 0.1, "values");
  const n = call({ op: "node", steps: [] });
  assert.equal(n.player, 0);
  assert.deepEqual(n.put, [0, 0]);
  assert.equal(n.acts[0].t, "x");
  for (const [, w, f, ev] of n.hands) {
    assert.ok(w > 0 && f.length === n.acts.length && ev.length === n.acts.length);
    near(f.reduce((a, b) => a + b, 0), 1, 0.004, "frequencies");
  }
  assert.equal(call({ op: "node", steps: [0] }).player, 1);
  for (const steps of [[0, 0], [0, 0, "2s"], ["2s"], [99], [1e18]]) assert.equal(typeof call({ op: "node", steps }).error, "string", JSON.stringify(steps));
  assert.equal(typeof call({ op: "exploit" }).error, "string");
  assert.equal(typeof call({ ...flop, maxMb: 1 }).error, "string");
  assert.ok(!call(solve).error && !call({ op: "more", iters: 1 }).error, "turns still work afterwards");
});

test("a raise size the strategy does not know is owned up to", async () => {
  const say = (l, o) => E.sizeNote(l.split(" "), o);
  assert.equal(await say("f f f r2.5 f r11 c"), "");
  assert.equal(await say("f f f r2.5 f r11 r24 c"), "");
  assert.equal(await say("f f r4.2 f f f"), "", "big opens are trained as well");
  assert.equal(await say("f f f f f"), "");
  // The big blind's 3-bet was trained at 10 bb, and in newer charts at 12.5 as well.
  assert.match(await say("f f f r2.5 f r17 c"), /raise to 17 bb .* as (10|12\.5)\. .* fewer hands/);
  assert.match(await say("f f f r2.5 f r6"), /raise to 6 bb .* more hands/);
  assert.equal(await say("f f f r2.5 f r10", { players: 6, stack: 100 }), "");
});

test("folding a bit more against a bigger raise than the trained one is no mistake", async (t) => {
  globalThis.pokeyTsolver = "off"; // a rule for our own charts
  t.after(() => delete globalThis.pokeyTsolver);
  const M = await import("../../web/js/model.js");
  const at = "f f f r2.5 f".split(" ");
  const own = (await E.preflop(at, {})).acts.find((a) => a.t === "r").to; // 10, or 12.5 in newer charts
  const line = [...at, "r" + own * 1.35];
  const pf = await E.preflop(line, {});
  // The rule is asked as if the line were one that has grades: against a 3-bet of this size nothing is graded (trust.js).
  const as = (k) => ({ ...M.preflopDecision(pf, line, C.COMBOS[C.classCombos(k)[0]]), line: ["f", "f"], key: "pf|f f" });
  const k = pf.grid.findIndex((q, k) => q && q[0] < 0.02 && q[1] > 0.9 && M.counts(M.grade(as(k), 0))); // a hand that always calls against the trained size, and none of those left out first in (apart.js)
  assert.ok(k >= 0);
  const d = as(k);
  assert.equal(M.grade(d, 0).score, 25);
  const doubt = await E.sizeDoubt(line);
  assert.equal(doubt.lean, "tight");
  assert.equal(M.grade({ ...d, lean: doubt.lean }, 0).grade, "inaccuracy");
  assert.equal(M.grade({ ...d, lean: doubt.lean }, 1).grade, "best");
  assert.equal(M.grade({ ...d, lean: "loose" }, 0).score, 25);
});

/* ---------- a flop shared between workers ---------- */

test("flop: helpers change the time, not the answer, and are not needed", async () => {
  const req = { op: "solveTo", board: "Td9d4h", pot: 20, stack: 50, ranges: ["99+,AJs+,KQs,76s", "88+,ATs+,AQo,KQs,JTs"], target: 0.004, maxMs: 60000 };
  const out = {};
  for (const helpers of [false, true, "broken"]) {
    nested.helpers = helpers;
    const w = E.start({});
    let told = 0;
    const r = await w.call(req, () => told++);
    const n = await w.call({ op: "node", steps: [] });
    out[helpers] = { r, n };
    assert.ok(told > 0 && r.exploit <= req.target, `${helpers}: ${JSON.stringify(r)}`);
    // Another spot after that, and stopping, work too.
    const again = w.call({ ...req, board: "Kd8c5h", target: 0 }, () => w.stop());
    await assert.rejects(again, /stopped/);
    assert.equal((await w.call({ ...req, board: "Kd8c5h", target: 0.05 })).estimate, true);
  }
  nested.helpers = true;
  for (const k of ["true", "broken"]) {
    // Each solve stops somewhere under its target, sooner or later depending on how busy the computer is.
    [0, 1].forEach((p) => near(out[k].r.ev[p], out.false.r.ev[p], req.target * req.pot, `${k}: value of player ${p}`));
    const mix = (o) => o.n.acts.map((_, a) => o.n.hands.reduce((t, h) => t + h[1] * h[2][a], 0) / o.n.hands.reduce((t, h) => t + h[1], 0));
    mix(out[k]).forEach((x, a) => near(x, mix(out.false)[a], 0.05, `${k}: action ${a}`));
  }
});

test("values count good play after the action, whatever the solution itself does there", () => {
  const board = C.parse("Kd8c5h2s3d");
  // Few rounds, so that the solution still plays badly in places, as it does for actions a hand never takes.
  call({ op: "solve", board: "Kd8c5h2s3d", pot: 10, stack: 30, ranges: ["AK,KQ,88,A8s,QJs,T9s,76s", "AA,KJ,K9s,99,A5s,JTs,64s"], rake: "none" });
  call({ op: "more", iters: 8, ms: 60000 });
  const at = (steps) => call({ op: "node", steps });
  const root = at([]);
  const foe = at([0]); // after a check the other player checks behind, or bets, and then the hand does its best
  const after = foe.acts.map((a, k) => (a.t === "x" ? null : new Map(at([0, k]).hands.map(([c, , f, ev]) => [c, { best: Math.max(...ev), own: ev.reduce((s, x, i) => s + x * f[i], 0) }]))));
  const met = (c, o) => !C.COMBOS[c].some((x) => C.COMBOS[o].includes(x));
  let apart = 0;
  for (const [c, , , ev] of root.hands) {
    let [w, good, own] = [0, 0, 0];
    for (const [o, r, f] of foe.hands) if (met(c, o)) {
      w += r;
      const x = compare(best([...C.COMBOS[c], ...board]), best([...C.COMBOS[o], ...board]));
      f.forEach((p, k) => {
        const [a, b] = after[k] ? [after[k].get(c).best, after[k].get(c).own] : Array(2).fill(x > 0 ? 10 : x ? 0 : 5);
        good += r * p * a;
        own += r * p * b;
      });
    }
    near(ev[0], good / w, 0.04, `checking ${C.name(C.COMBOS[c][0])}${C.name(C.COMBOS[c][1])}`);
    apart = Math.max(apart, (good - own) / w);
  }
  assert.ok(apart > 0.2, `the solution's own play has to be worse somewhere for this to test anything: ${apart}`);
});
