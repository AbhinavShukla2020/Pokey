// Walking solved hands: stored flops, live turns and rivers, money, ranges and values.
import "../core/late-on.mjs";
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { best, compare, install, rng, stopWorkers, workers } from "./shim.mjs";

install();
const { COMBOS, combo, name, parse } = await import("../../web/js/cards.js");
const T = await import("../../web/js/tree.js");
const E = await import("../../web/js/engine.js");
after(stopWorkers);
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b}`);
const sum = (a) => a.reduce((x, y) => x + y, 0);
// A dozen flops spread over the library, or every one with LIBRARY=full; live solving uses the one with the narrowest ranges.
const all = await T.libraryIndex();
const index = process.env.LIBRARY === "full" ? all : all.filter((x, i) => i % Math.ceil(all.length / 12) === 0 || i === all.length - 1);
const trees = [];
for (const x of index) trees.push(await T.openFlop(x.id));
const small = [...trees].sort((a, b) => a.hands[0].length * a.hands[1].length * (a.stack / a.pot) - b.hands[0].length * b.hands[1].length * (b.stack / b.pot))[0];

/** Weight of the other range that can be dealt alongside a combo. */
function against(reach) {
  const by = new Float64Array(52);
  let all = 0;
  reach.forEach((w, c) => {
    all += w;
    by[COMBOS[c][0]] += w;
    by[COMBOS[c][1]] += w;
  });
  return (c) => all - by[COMBOS[c][0]] - by[COMBOS[c][1]] + reach[c];
}

/** Everything that must hold at one decision, whatever the solver thinks. */
function sane(v, tree, was, at) {
  const money = tree.start.pot + sum(tree.start.stacks);
  near(v.pot + sum(v.stacks), money, 0.03, "chips " + at);
  assert.ok(v.stacks.every((x) => x >= -0.001) && v.bets.every((x) => x >= 0), at);
  assert.equal(v.board.length, v.street + 2);
  assert.equal(new Set(v.board).size, v.board.length, at);
  near(v.toCall, Math.max(0, v.bets[1 - v.player] - v.bets[v.player]), 1e-9, "to call " + at);
  v.reach.forEach((r, p) => r.forEach((x, c) => {
    if (x) assert.ok(!v.board.includes(COMBOS[c][0]) && !v.board.includes(COMBOS[c][1]), `blocked ${c} ${at}`);
    if (was) assert.ok(x <= was[p][c] + 1e-6 && x >= 0, `reach grew ${at}`);
  }));
  near(sum(v.mix), v.combos ? 1 : 0, 0.004, "mix " + at);
  assert.equal(v.acts[0].t, v.toCall > 0.001 ? "f" : "x", at);
  v.acts.forEach((a) => {
    if (a.to === undefined) return;
    assert.ok(a.to > v.bets[1 - v.player] && a.to <= v.bets[v.player] + v.stacks[v.player] + 0.011, `size ${a.to} ${at}`);
    assert.equal(!!a.allin, Math.abs(a.to - v.bets[v.player] - v.stacks[v.player]) < 0.0111, `all-in flag ${at}`);
  });
  for (const [c, h] of v.hands) {
    near(sum(h.freq), 1, 0.004, `frequencies of ${c} ${at}`);
    assert.ok(h.freq.every((f) => f >= 0) && h.freq.length === v.acts.length && h.ev.length === v.acts.length, at);
    h.ev.forEach((e, i) => {
      if (v.acts[i].t === "f") near(e, 0, 0.011, "folding is worth nothing " + at);
      assert.ok(e >= -v.stacks[v.player] - 0.02 && e <= v.pot + v.stacks[1 - v.player] + 0.02, `value ${e} ${at}`);
    });
  }
}

/** The two players' values around one action add up to the pot less rake. */
function addsUp(v, i, next, at) {
  const p = v.player;
  const r = v.reachAfter(i);
  const value = (n, reach, a) => {
    const w = against(reach[1 - n.player]);
    let [x, t] = [0, 0];
    for (const [c, h] of n.hands) {
      const k = reach[n.player][c] * w(c);
      x += k * (a === undefined ? sum(h.freq.map((f, j) => f * h.ev[j])) : h.ev[a]);
      t += k;
    }
    return [x / t, t];
  };
  const m = v.after(i);
  const [mine, weight] = value(v, r, i);
  const [theirs] = value(next, r);
  if (!(weight > 0)) return 0;
  const total = mine + (m.bets[p] - v.bets[p]) + theirs;
  const slack = Math.max(0.3, 0.005 * m.pot); // rounding in what is stored
  const sure = m.pot - Math.abs(m.bets[0] - m.bets[1]); // money that is raked whatever happens
  assert.ok(total >= m.pot - 4 - slack && total <= m.pot - Math.min(4, 0.05 * sure) + slack, `values ${mine} + ${theirs} of ${m.pot} ${at}`);
  return 1;
}

test("library: every file matches the index, its ranges and its money", () => {
  assert.ok(trees.length);
  trees.forEach((t, i) => {
    const x = index[i];
    assert.deepEqual([t.id, t.pot, t.stack, t.line.join()], [x.id, x.pot, x.stack, x.line.join()]);
    assert.equal(t.board.map(name).join(""), x.board);
    const total = sum(t.ev);
    assert.ok(total >= t.pot - 4.01 && total <= t.pot * 0.95 + 0.02, `${t.id} values ${t.ev} in a pot of ${t.pot}`);
    assert.ok(t.exploit < 0.02, `${t.id} is ${t.exploit} from equilibrium`);
  });
});

test("library: every stored decision is sound and values add up", async () => {
  let [n, pairs] = [0, 0];
  for (const t of trees) {
    for (const s of t.stored.values()) {
      const at = `${t.id} ${s.s.join(".")}`;
      const v = await t.node(s.s);
      assert.equal(v.source, "library");
      const up = s.s.length && typeof s.s.at(-1) === "number" ? await t.node(s.s.slice(0, -1)) : null;
      sane(v, t, up?.reach, at);
      if (up) {
        assert.equal(up.next(s.s.at(-1)), "node", at);
        // Frequencies are stored in steps of half a percent, too coarse for ranges that are nearly gone.
        if (up.mix[s.s.at(-1)] > 0.02 && [0, 1].every((p) => sum(v.reach[p]) > 0.02 * sum(t.start.reach[p]))) pairs += addsUp(up, s.s.at(-1), v, at);
      }
      // Hands do not keep choosing something clearly worse, unless the other player hardly ever gets
      // here: the solver learns little about answers to a bet nobody makes.
      const foe = 1 - v.player;
      if (v.combos > 1 && sum(v.reach[foe]) > 0.02 * sum(t.start.reach[foe])) {
        let lost = 0;
        for (const [c, h] of v.hands) lost += v.reach[v.player][c] * (Math.max(...h.ev) - sum(h.freq.map((f, i) => f * h.ev[i])));
        assert.ok(lost / v.combos < 0.03 * v.pot, `loses ${lost / v.combos} in ${v.pot} ${at}`);
      }
      s.mix.forEach((x, i) => near(v.mix[i], x, 0.02, "stored mix " + at));
      if (!s.s.length) near(v.ev, t.ev[0], 0.05, "value at the start " + t.id);
      n++;
    }
  }
  assert.ok(n >= 20 && pairs >= 5, `${n} ${pairs}`);
});

test("random lines run from the flop to showdown", { timeout: 60000 }, async () => {
  const r = rng(31);
  const ends = {};
  // In a small pot with little behind most hands are all in at once, so go on until one gets to the river.
  for (let g = 0; g < 14 || (!ends.show3 && g < 80); g++) {
    const steps = [];
    let was = null;
    let v = await small.node(steps);
    for (;;) {
      const at = `${small.id} ${steps.join(".")}`;
      sane(v, small, was, at);
      // Any action somebody really takes; folds only now and then, so that hands go on.
      const open = v.acts.map((a, i) => i).filter((i) => v.mix[i] > 0.02 && (v.acts[i].t !== "f" || r() < 0.15));
      const i = open.length ? open[r.int(open.length)] : v.mix.indexOf(Math.max(...v.mix));
      const what = v.next(i);
      const m = v.after(i);
      near(m.pot + sum(m.stacks), small.pot + 2 * small.stack, 0.03, "chips after " + at);
      if (what === "fold" || what === "show") {
        ends[what + v.street] = 1 + (ends[what + v.street] || 0);
        if (what === "show" && v.street < 3) assert.ok(Math.min(...m.stacks) < 0.011, at);
        break;
      }
      was = v.reachAfter(i);
      steps.push(i);
      if (what === "card") {
        near(m.bets[0], m.bets[1], 0.011, "bets matched " + at);
        const deck = small.deck(v.board);
        assert.equal(deck.length, 52 - v.board.length);
        steps.push(name(deck[r.int(deck.length)]));
      }
      const w = await small.node(steps);
      if (what === "node") {
        assert.equal(w.player, 1 - v.player, at);
        if (v.mix[i] > 0.05) addsUp(v, i, w, at);
      } else {
        assert.deepEqual([w.player, w.toCall, w.street], [0, 0, v.street + 1], at);
        if (w.value) {
          const total = sum(w.value);
          near(w.ev, w.value[0], 0.02 * w.pot, "average value " + at);
          assert.ok(total >= w.pot - 4.05 && total <= w.pot - Math.min(4, w.pot * 0.05) + 0.05, `values ${w.value} in ${w.pot} ${at}`);
        }
      }
      v = w;
    }
  }
  assert.ok(ends.show3, JSON.stringify(ends));
});

test("a turn solved live agrees with the stored one", { timeout: 60000 }, async () => {
  const turns = (t) => t.nodes.filter((x) => typeof x.s.at(-1) === "string");
  const small = trees.filter((t) => turns(t).length).sort((a, b) => a.hands[0].length * a.hands[1].length - b.hands[0].length * b.hands[1].length)[0];
  const roots = turns(small).slice(0, 3);
  assert.ok(roots.length);
  for (const x of roots) {
    const key = x.s.join(".");
    const t = new T.Tree(small.buf);
    for (const k of [...t.stored.keys()]) if (k.startsWith(key)) t.stored.delete(k);
    const [v, w] = [await small.node(x.s), await t.node(x.s)];
    assert.deepEqual([v.source, w.source], ["library", "live"]);
    assert.ok(w.exploit < 0.03, `exploit ${w.exploit}`);
    near(w.ev, v.ev, 0.04 * v.pot, "value " + key);
    near(w.mix[0], v.mix[0], 0.3, "checks " + key);
  }
});

/* ---------- small games with known answers ---------- */

const reach = (...hands) => {
  const r = new Float32Array(1326);
  hands.forEach(([h, w = 1]) => (r[combo(...parse(h))] = w));
  return r;
};

test("river with no money behind: values are plain equity less rake", async () => {
  const r = rng(41);
  for (let g = 0; g < 5; g++) {
    const board = r.deal(5);
    const ranges = [0, 1].map(() => {
      const a = new Float32Array(1326);
      for (let i = 0; i < 25; i++) a[combo(...r.deal(2, board))] = 1;
      return a;
    });
    const v = await new T.Tree({ board, ranges, pot: 20, stacks: [0, 0] }).node([]);
    let [w, n] = [0, 0];
    ranges[0].forEach((x, a) => x && ranges[1].forEach((y, b) => {
      if (!y || COMBOS[a].some((c) => COMBOS[b].includes(c))) return;
      const c = compare(best([...COMBOS[a], ...board]), best([...COMBOS[b], ...board]));
      w += c > 0 ? 1 : c === 0 ? 0.5 : 0;
      n++;
    }));
    near(v.value[0], (w / n) * 19, 0.03, "out of position");
    near(sum(v.value), 19, 0.01, "pot less 5% rake");
  }
});

test("river with nuts or nothing against a bluff catcher: the textbook answer", async () => {
  // Pot 10, 10 behind, player 0 holds the nuts or air equally often: bet all nuts and half the
  // air (one bluff for two value bets), and get called half the time. Worth 7.5 of the 10.
  const v = await new T.Tree({
    board: parse("2c7d9hJsKs"), ranges: [reach(["QcTh"], ["QdTc"], ["4d3d"], ["4h3h"]), reach(["KcAd"], ["KhAh"])],
    pot: 10, stacks: [10, 10], rake: "none", sizes: { riverBet: [1] },
  }).node([]);
  const jam = v.acts.findIndex((a) => a.to === 10);
  assert.ok(v.acts[jam].allin);
  const f = (h) => v.at(combo(...parse(h))).freq[jam];
  near(f("QcTh"), 1, 0.03, "nuts bet");
  near(f("QdTc"), 1, 0.03, "nuts bet");
  near((f("4d3d") + f("4h3h")) / 2, 0.5, 0.05, "bluffs");
  near(v.value[0], 7.5, 0.1, "value");
});

test("all-in can be bet and raised on a river however deep the stacks are, and always comes last", async () => {
  // Saved hands and links name an action by its place: what was there before all-in was added has to stay where it was.
  const t = new T.Tree({ board: parse("2c7d9hJsKs"), ranges: [reach(["QcTh"], ["AcJd"], ["4d3d"]), reach(["KcAd"], ["9c9d"], ["Tc8c"])], pot: 10, stacks: [90, 90] });
  const first = await t.node([]);
  assert.deepEqual(first.acts.map((a) => a.t + (a.to ?? "")), ["x", "b3.3", "b7.5", "b13", "b90"]);
  assert.ok(first.acts.at(-1).allin);
  const facing = await t.node([2]);
  assert.deepEqual(facing.acts.map((a) => a.t), ["f", "c", "r", "r"]);
  assert.equal(facing.acts.at(-1).to, 90);
});

/* ---------- several requests at once ---------- */

const live = (extra = {}) => new T.Tree({ board: parse("Kd8c5h2s"), ranges: [reach(["AhAd"], ["QhJh"], ["7h6h"], ["KsQs"], ["9d9h"]), reach(["AsKh"], ["ThTc"], ["8d7d"], ["AcQc"], ["6d4d"])], pot: 10, stacks: [30, 30], ...extra });
const solves = () => workers.at(-1).sent.filter((m) => m.req?.op === "solveTo").length;
const out = (p) => p.then(() => "ok", (e) => e.message);

test("a turn looks ahead with two river bets, and offers the same choices as before", async () => {
  const t = live({ stacks: [90, 90] });
  const first = await t.node([]);
  assert.deepEqual(first.acts.map((a) => a.t + (a.to ?? "")), ["x", "b5", "b10", "b15"]);
  assert.deepEqual(workers.at(-1).sent.findLast((m) => m.req?.op === "solveTo").req.sizes, { turnBet: [0.5, 1, 1.5], riverBet: [0.5, 1.3] });
  // A river reached from it is solved again with its own bets.
  const river = await t.node([0, 0, "3d"]);
  assert.deepEqual(river.acts.map((a) => a.t + (a.to ?? "")), ["x", "b3.3", "b7.5", "b13", "b90"]);
});

test("the same decision asked for twice at once is solved once", async () => {
  for (const extra of [{}, { lean: { foe: 1, fold: 1, bet: 0, raise: 0, trust: 0.85, ms: 300 }, pot: 11 }]) {
    const t = live(extra);
    const n = solves();
    const seen = [0, 0];
    const [a, b] = await Promise.all([t.node([], () => seen[0]++), t.node([], () => seen[1]++)]);
    assert.equal(a, b);
    assert.ok(seen[0] && seen[1]);
    assert.equal(solves(), n + 1);
    assert.equal(await t.node([0]), await t.node([0]));
    assert.equal(solves(), n + 1, "the street was read out at once");
  }
});

test("a newer spot wins, and the older one can be asked for again", async () => {
  const wide = () => new T.Tree({ board: parse("Kd8c5h2s"), ranges: [0, 1].map(() => new Float32Array(1326).fill(1)), pot: 10, stacks: [90, 90] });
  const a = wide();
  const old = out(a.node([]));
  const b = live({ pot: 12 });
  const v = await b.node([]);
  assert.equal(await old, "stopped");
  assert.equal(v.pot, 12);
  sane(v, b, null, "newer spot");
  assert.equal(a.cache.size, 0, "nothing half-read is kept");
  const c = live({ pot: 13 });
  await Promise.all([c.node([]), c.node([0])]);
  sane(await c.node([0]), c, null, "after both");
});

test("moving on to another spot and back keeps answers apart", async () => {
  const [a, b] = [live({ pot: 14 }), live({ pot: 24 })];
  const [x, y] = [await a.node([]), await b.node([])];
  assert.deepEqual([x.pot, y.pot], [14, 24]);
  a.cache.delete("0");
  const z = await a.node([0]); // the solver holds b now, so a is solved again
  assert.deepEqual([z.pot, z.player], [14, 1]);
  sane(z, a, x.reach, "back again");
});

test("failures are told, and leave the tree usable", async () => {
  const t = live({ ranges: [reach(["KdKh"]), reach(["AsAh"])] }); // a range that is all on the board
  await assert.rejects(t.node([]), /empty/);
  await assert.rejects(t.node([]), /empty/);
  await assert.rejects(T.openFlop("no-such-flop"), /could not be loaded/);
  await assert.rejects(small.node([0, 0, 0, 0, 0]));
  const u = live({ pot: 15 });
  assert.equal((await u.node([])).pot, 15);
});

test("a flop that is not in the library is solved live where menu.js allows it, and leads on to a live turn", async (t0) => {
  globalThis.pokeyDeviceFlops = true;
  t0.after(() => delete globalThis.pokeyDeviceFlops);
  const hands = [["AsAh", "AdAc", "QsQh", "7s6s", "7h6h"], ["JsJh", "TsTh", "AsKs", "KsQs", "KhQh"]];
  const t = new T.Tree({ board: parse("Kd8c5h"), ranges: hands.map((x) => reach(...x.map((h) => [h]))), pot: 10, stacks: [20, 20], sizes: { flopBet: [0.5], turnBet: [0.5] } });
  let told = 0;
  let v = await t.node([], (p) => (told += p.exploit >= 0));
  assert.ok(told > 0 && v.source === "live" && v.street === 1);
  sane(v, t, null, "root");
  const u = await t.node([0]);
  sane(u, t, v.reach, "after a check");
  assert.equal(u.next(0), "card");
  v = await t.node([0, 0, "2s"]);
  assert.equal(v.street, 2);
  sane(v, t, u.reachAfter(0), "turn");
});

test("classes: reach folded into the chart is an average", () => {
  const r = new Float32Array(1326);
  r[combo(...parse("AhAd"))] = 1;
  r[combo(...parse("AhKh"))] = 1;
  const k = T.toClasses(r);
  near(k[168], 1 / 6, 1e-6, "AA");
  near(k[12 * 13 + 11], 1 / 4, 1e-6, "AKs");
  near(sum([...k]), 1 / 6 + 1 / 4, 1e-6, "nothing else");
});

test("a page left open during an update: a file of a later version is read, and a program error is not shown", async () => {
  const head = { board: "Kd8c5h", betting: { allin: 1, bet: [[0.5], [0.5], [0.5]], raise: [[0.75], [0.75], [0.75]], raises: 2 }, hands: [[0], [1]], weights: [[1000], [1000]], nodes: [], pot: 5, stack: 97, menu: "three", simple: "later", has: 1 };
  const text = new TextEncoder().encode(JSON.stringify(head));
  const buf = new ArrayBuffer(4 + text.length);
  new DataView(buf).setUint32(0, text.length, true);
  new Uint8Array(buf, 4).set(text);
  const t = new T.Tree(buf);
  assert.deepEqual([t.pot, typeof t.has, typeof t.simple], [5, "function", "boolean"]);
  const { troubleSay } = await import("../../web/js/util.js");
  let e;
  try {
    ({ get menu() { return 1; } }).menu = 2;
  } catch (x) {
    e = x;
  }
  assert.ok(e instanceof TypeError);
  assert.match(troubleSay(e), /Load the page again\. Your answers so far are safe/);
  assert.match(troubleSay(new TypeError("Failed to fetch")), /connection/);
  assert.equal(troubleSay(new Error("No spot came up. Try again.")), "No spot came up. Try again.");
});
