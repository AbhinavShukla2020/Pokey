// The library as it was built: the set of flops stands for all flops, the index tells the truth about the files, and the
// way on from every matchup's flop to a turn solved on the device starts with the right ranges, pot and stacks.
//   node --test trainer/test/library/*.test.mjs       LIBRARY=full  opens every file instead of one per matchup
import test, { after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { gzipSync } from "node:zlib";
import { install, stopWorkers, workers } from "../core/shim.mjs";
import { allFlops, shares, weigh } from "../../flop-set.mjs";

install({ library: "bare" });
const { COMBOS, CLASS, name, parse } = await import("../../web/js/cards.js");
const { preflop } = await import("../../web/js/engine.js");
const T = await import("../../web/js/tree.js");
const P = await import("../../web/js/flop-pool.js");
after(stopWorkers);

const plan = JSON.parse(fs.readFileSync(new URL("../../library.json", import.meta.url)));
const dir = new URL("../../web/data/flops/", import.meta.url);
const index = (await T.libraryIndex()).filter((x) => x.w); // all but the sample flop
const matches = [...new Set(index.map((x) => x.match))];
const full = process.env.LIBRARY === "full";
const some = full ? index : matches.map((m) => index.find((x) => x.match === m));
const sum = (a) => a.reduce((x, y) => x + y, 0);
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} and ${b}`);

test("the flops are different ones, and their weights match the shares of all 22,100", () => {
  assert.equal(allFlops().length, 1755);
  assert.equal(sum(allFlops().map((x) => x.n)), 22100);
  assert.equal(new Set(plan.flops.map(P.canon)).size, plan.flops.length);
  for (const n of [6, 12, 18, 24, 36]) {
    const l = plan.flops.slice(0, n);
    const w = weigh(l);
    near(sum(w), 1, 1e-9, "weights");
    assert.ok(Math.min(...w) >= 0.249 / n);
    for (const [k, [all, set]] of Object.entries(shares(l, w))) near(set, all, n < 12 ? 0.06 : 0.02, `${k} in ${n} flops`);
  }
});

test("every matchup of the plan can be dealt, and every step names one", async () => {
  for (const s of plan.steps) {
    assert.ok(s.flops <= plan.flops.length);
    for (const m of s.matches) assert.ok(plan.matches[m], m);
  }
  const named = new Set(plan.steps.flatMap((s) => s.matches));
  for (const m of Object.keys(plan.matches)) assert.ok(named.has(m), `${m} is in no step`);
});

test("a packed flop opens like a plain one", async () => {
  const raw = fs.readFileSync(new URL("../flops/btn-bb4-Kd8c5h.bin", import.meta.url));
  const plain = globalThis.fetch;
  const ab = (b) => b.buffer.slice(b.byteOffset, b.byteOffset + b.length);
  globalThis.fetch = async (u) => ({ ok: true, arrayBuffer: async () => ab(String(u).includes("packed") ? gzipSync(raw) : raw) });
  try {
    const [a, b] = [await T.openFlop("packed"), await T.openFlop("plain")];
    assert.deepEqual((await a.node([0])).mix, (await b.node([0])).mix);
  } finally {
    globalThis.fetch = plain;
  }
});

test("the index is small, complete and weighted", { skip: !index.length }, async () => {
  assert.ok(fs.statSync(new URL("index.json", dir)).size < 700e3); // our own server; the hosted copy has a list half as long (listText)
  for (const m of matches) {
    const l = index.filter((x) => x.match === m);
    near(sum(l.map((x) => x.w)), 1, 0.002, m);
    assert.equal(new Set(l.map(P.lineKey)).size, 1, `${m} has one line`);
  }
  for (const x of index) {
    assert.ok(fs.statSync(new URL(x.id + ".bin", dir)).size < 3e6, x.id);
    assert.ok(x.exploit <= 0.01, `${x.id} is ${x.exploit} from perfect play`);
  }
  // Practice names its own flops the same way, so both kinds end up in one list.
  for (const m of P.MATCHUPS) {
    const line = await P.lineFor(m);
    const e = line && index.find((x) => x.line.join() === line.join());
    if (e) assert.deepEqual([e.seats, e.pot_type], [m.seats, m.pot_type], m.match);
  }
});

test("ranges, pot and stacks of every file are those of the line before the flop", { skip: !index.length }, async () => {
  for (const x of index) {
    const [t, pf] = [await T.openFlop(x.id), await preflop(x.line, P.optAt(x))];
    assert.ok(pf.over && pf.known, x.id);
    near(t.start.pot, pf.pot, 0.011, x.id);
    near(t.start.stacks[0], Math.min(...x.seats.map((s) => pf.seats[s].stack)), 0.011, x.id);
    x.seats.forEach((s, p) => t.start.reach[p].forEach((w, c) => {
      const before = COMBOS[c].some((k) => t.board.includes(k)) ? 0 : pf.seats[s].reach[CLASS[c]];
      if (Math.abs(before - 0.06) < 1e-5 && w === 0) return; // exactly on the line below which a hand is left out: either is right
      near(w, before < 0.06 - 1e-5 ? 0 : before, 0.0011, `${x.id} seat ${s} combo ${c}`);
    }));
  }
});

/** The likeliest line that closes the flop betting with money behind, found from the stored numbers alone. */
async function toTurn(t) {
  let best = null;
  const go = async (steps, chance) => {
    if (!t.has(steps) || chance < 0.02) return;
    const v = await t.node(steps);
    for (let i = 0; i < v.acts.length; i++) {
      const [next, c] = [v.next(i), chance * v.mix[i]];
      if (next === "node") await go([...steps, i], c);
      if (next === "card" && (!best || c > best.c)) best = { steps: [...steps, i], c };
    }
  };
  await go([], 1);
  return best?.steps;
}

test("a turn solved on the device starts where the flop line ended, for every matchup", { skip: !index.length, timeout: 30 * 60e3 }, async () => {
  for (const x of some) {
    const t = await T.openFlop(x.id);
    const line = await toTurn(t);
    assert.ok(line, `${x.id} never gets to a turn`);
    // A card whose turn is stored where there is one, so that the two solutions can be compared.
    const key = line.join(".") + ".";
    const kept = [...t.stored.keys()].filter((k) => k.startsWith(key) && /^[2-9TJQKA][cdhs]$/.test(k.slice(key.length))).map((k) => k.slice(key.length));
    const card = kept.at(-1) || name(t.deck(t.board)[17]);
    const steps = [...line, card];

    // Ranges by hand, straight from the file: the start times every frequency on the way.
    const want = t.start.reach.map((r) => Float64Array.from(r));
    let [pot, bets] = [t.start.pot, [0, 0]];
    for (let k = 0; k < line.length; k++) {
      const s = t.stored.get(line.slice(0, k).join("."));
      const n = t.unpack(s);
      const a = s.acts[line[k]];
      if (a.t === "c") bets[s.p] = bets[1 - s.p];
      if (a.to) bets[s.p] = a.to;
      want[s.p].forEach((w, c) => w && (want[s.p][c] = w * (n.hands.get(c)?.freq[line[k]] ?? 0)));
    }
    near(bets[0], bets[1], 1e-9, x.id);
    pot += bets[0] + bets[1];
    const [dealt] = parse(card);
    want.forEach((r) => r.forEach((w, c) => COMBOS[c].includes(dealt) && (r[c] = 0)));

    const live = new T.Tree(t.buf);
    for (const k of [...live.stored.keys()]) if (k.startsWith(steps.join("."))) live.stored.delete(k);
    const v = await live.node(steps);
    const at = `${x.id} ${steps.join(".")}`;
    assert.deepEqual([v.source, v.player, v.street, v.toCall], ["live", 0, 2, 0], at);
    near(v.pot, pot, 0.011, `pot ${at}`);
    near(v.stacks[0], t.start.stacks[0] - bets[0], 0.011, `stack ${at}`);
    want.forEach((r, p) => r.forEach((w, c) => near(v.reach[p][c], w, 1e-5, `range ${p} combo ${c} ${at}`)));
    // And that is what the solver was asked.
    const req = workers.flatMap((w) => w.sent).filter((m) => m.req?.op === "solveTo").at(-1).req;
    assert.equal(req.board, x.board + card);
    near(req.pot, pot, 0.011, `asked pot ${at}`);
    want.forEach((r, p) => {
      const [top, got] = [Math.max(...r), new Map(req.ranges[p])];
      r.forEach((w, c) => near(got.get(c) || 0, w / top, 0.011, `asked range ${p} combo ${c} ${at}`));
    });
    assert.ok(v.exploit < 0.03, `${at} is ${v.exploit} from perfect play`);
    if (kept.length) {
      const s = await t.node(steps);
      assert.equal(s.source, "library");
      near(s.ev, v.ev, 0.04 * v.pot, `value stored and live ${at}`);
    }
  }
});
