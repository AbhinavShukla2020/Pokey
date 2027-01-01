// The app shows and grades by a flop only when it was solved with the full menu of bet sizes (js/menu.js), wherever it came from.
//   node --test trainer/test/core/full-menu.test.mjs
import "../core/late-on.mjs";
import test, { after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { gunzipSync } from "node:zlib";
import { install, stopWorkers } from "./shim.mjs";
import { entries } from "../../web/js/stored.js";

install();
after(stopWorkers);
globalThis.pokeyOneRiver = true; // the rule for one river size, as if it had passed its test; one test below looks at the other state
const N = await import("../../web/js/menu.js");
const M = await import("../../web/js/model.js");
const T = await import("../../web/js/tree.js");
const P = await import("../../web/js/flop-pool.js");
const D = await import("../../web/js/drills.js");
const { HandSolve, NO_VERDICT } = await import("../../web/js/hand-solve.js");
const { SetTree } = await import("../../web/js/study-lock.js");
const { canSimplify } = await import("../../web/js/study-simple.js");
const { offers } = await import("../../web/js/tutor-whatif.js");
const { blank } = await import("../../web/js/hand.js");
const card = await import("../../web/js/tutor-spotcard.js");
const { parse, COMBOS } = await import("../../web/js/cards.js");
await D.flopsIn;

const ID = "btn-bb4-Kd8c5h";
const raw = (() => { const b = fs.readFileSync(new URL(`../flops/${ID}.bin`, import.meta.url)); return b[0] === 0x1f ? gunzipSync(b) : b; })();
/** The sample flop with another record of its sizes. */
function book(betting) {
  const n = raw.readUInt32LE(0);
  const head = Buffer.from(JSON.stringify({ ...JSON.parse(raw.subarray(4, 4 + n)), betting }));
  const size = Buffer.alloc(4);
  size.writeUInt32LE(head.length);
  const b = Buffer.concat([size, head, raw.subarray(4 + n)]);
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.length);
}
const RICH = { bet: [[0.25, 0.5], [0.5, 1], [0.75]], raise: [[], [0.6], [0.75]] };
const THREE = { bet: [[0.33, 0.75, 1.3], [0.5, 1, 1.5], [0.33, 0.75, 1.3]], raise: [[0.75], [0.75], [0.75]] }; // the files that follow
const TWO = { bet: [[0.25, 0.5], [0.5, 1], [0.75, 1.3]], raise: [[], [0.6], [0.75]] };
const OLD = { bet: [[0.25, 0.5], [0.5], [0.5]], raise: [[], [], []] };

/** The answers of a tree at the first decision, as Practice asks them. */
const asked = (v, i = 0) => {
  const [c, h] = [...v.hands].filter(([c]) => v.reach[v.player][c] > 0.1)[i];
  const seat = (p) => ({ name: p ? "BTN" : "BB", stack: v.stacks[p], bet: v.bets[p], folded: false });
  return { kind: "postflop", key: `${ID}|`, drill: "x", street: 1, title: "x", board: v.board, pot: v.pot, toCall: v.toCall, seats: [seat(0), seat(1)], hero: { seat: v.player, cards: COMBOS[c] }, history: [], acts: v.acts, freq: h.freq, ev: h.ev, view: v };
};

test("a flop is told by the sizes it records, not by where it came from", () => {
  assert.equal(N.simplified(N.recorded(RICH)), false);
  assert.equal(N.simplified(N.MENU), false);
  for (const x of [OLD, undefined, { bet: RICH.bet }, { ...RICH, raise: [[0.75], [], [0.75]] }, { ...RICH, raise: [[0.75], [0.75], []] }, { ...RICH, bet: [[0.33], [0.75], [0.75]] }]) assert.equal(N.simplified(N.recorded(x)), true, JSON.stringify(x));
  for (const s of ["flopBet", "turnBet", "riverBet"]) assert.equal(N.MENU[s].length, 3, s);
});

test("a rich stored flop is graded as before, a simplified one is not, and neither is what follows it", async () => {
  const [rich, old, bare] = await Promise.all([RICH, OLD, undefined].map((b) => new T.Tree(book(b)).node([])));
  for (let i = 0; i < 40; i++) {
    const [a, b, c] = [rich, old, bare].map((v) => asked(v, i));
    a.acts.forEach((_, j) => {
      assert.deepEqual(M.grade(b, j), { grade: "unsure", loss: null, share: null, score: 100 });
      assert.equal(M.grade(c, j).grade, "unsure");
    });
    assert.ok(M.counts(M.grade(a, M.mainOf(a))) || M.noisy(a, M.mainOf(a)));
  }
  assert.ok(rich.simple === undefined && old.simple === true);
  const deal = await new T.Tree(book(OLD));
  deal.limit = undefined;
  const turn = deal.keep("0.0.2s", { ...old, board: [...old.board, ...parse("2s")] }, { player: 0, acts: old.acts, hands: old.hands }, {});
  assert.equal(turn.simple, true, "its turns begin with ranges from that flop");
});

test("a small loss is close: under 1% of the pot with one river size, under 1.5% with three", () => {
  const at = (betting, loss, street = 1) => {
    const close = N.closeUnder(N.recorded(betting));
    return { street, pot: 10, toCall: 0, acts: [{ t: "x" }, { t: "b", to: 5 }], freq: [1, 0], ev: [1, 1 - loss * 10], view: { exploit: 0.001, source: "library", close: close || undefined } };
  };
  assert.equal(M.grade(at(TWO, 0.008), 1).grade, "inaccuracy");
  for (const b of [RICH, THREE]) {
    const g = M.grade(at(b, 0.008), 1);
    assert.equal(g.grade, "unsure");
    assert.ok(Math.abs(g.near - 0.08) < 1e-9, "what it comes out behind is still said");
    assert.equal(M.counts(g), false);
    assert.equal(M.grade(at(b, 0.012), 1).grade, b === RICH ? "inaccuracy" : "unsure");
    assert.equal(M.grade(at(b, 0.02), 1).grade, "inaccuracy");
    assert.equal(M.grade(at(b, 0.05), 1).grade, "mistake");
    assert.equal(M.grade(at(b, 0.2), 1).grade, "blunder");
    assert.equal(M.grade(at(b, 0.2), 0).grade, "best");
  }
  assert.deepEqual([0.008, 0.038, 0.041].map((x) => M.grade(at(RICH, x, 2), 1).grade), ["unsure", "unsure", "mistake"], "a turn goes by its own line, TURN_WRONG");
});

test("sizes are not graded, and a seldom play is never right for losing little", () => {
  const at = (betting, freq, loss) => ({ street: 1, pot: 10, toCall: 0, acts: [{ t: "x" }, { t: "b", to: 3.3 }, { t: "b", to: 7.5 }], freq, ev: loss.map((l) => 1 - l * 10),
    view: { exploit: 0.001, source: "library", close: N.closeUnder(N.recorded(betting)) || undefined } });
  const of = (...x) => [0, 1, 2].map((i) => M.grade(at(...x), i).grade);
  assert.deepEqual(of(TWO, [0.2, 0.8, 0], [0.002, 0, 0.05]), ["good", "best", "mistake"]);
  assert.equal(of(TWO, [1, 0, 0], [0, 0.004, 0.004])[1], "good");
  for (const b of [RICH, THREE]) {
    assert.deepEqual(of(b, [0.2, 0.8, 0], [0.002, 0, 0.05]), ["good", "best", "best"], "a bet of a size the hand never makes is the bet all the same");
    assert.deepEqual(of(b, [0.84, 0.08, 0.08], [0, 0.03, 0.03]), ["best", "good", "good"], "both sizes together come to 15%");
    for (const loss of [0, 0.001, 0.004, 0.0099]) assert.equal(of(b, [1, 0, 0], [0, loss, loss])[1], "unsure", `losing ${loss}`);
    assert.equal(of(b, [1, 0, 0], [0, 0.016, 0.016])[1], "inaccuracy");
  }
  assert.match(M.unsureSay(M.grade(at(RICH, [1, 0, 0], [0, 0, 0]), 1)), /0\.00 bb behind/);
});

test("until the rule has passed its test, such a flop is shown but nothing is graded by it", async () => {
  try {
    for (const on of [false, true]) {
      globalThis.pokeyOneRiver = on;
      const v = await new T.Tree(book(RICH)).node([]);
      const d = asked(v, 0);
      assert.equal(M.counts(M.grade(d, M.mainOf(d))), on);
      assert.equal(N.ungraded(N.recorded(RICH)), !on);
      assert.equal(N.ungraded(N.recorded(TWO)), false);
    }
  } finally {
    globalThis.pokeyOneRiver = true;
  }
});

test("every flop that ships is graded by a line that was measured", () => {
  const list = entries(JSON.parse(fs.readFileSync(new URL("../../web/data/flops/index.json", import.meta.url))));
  assert.ok(list.length > 0);
  assert.deepEqual(list.filter((x) => !N.simplified(N.recorded(x.betting)) && ![N.ONE_RIVER, N.THREE].includes(N.closeUnder(N.recorded(x.betting)))).map((x) => x.id), []);
});

test("a file may name its menu, and three sizes are graded whatever became of the test for one river size", async () => {
  const b = Buffer.from(book(THREE));
  const n = b.readUInt32LE(0);
  const head = Buffer.from(JSON.stringify({ ...JSON.parse(b.subarray(4, 4 + n)), menu: "three" }));
  const size = Buffer.alloc(4);
  size.writeUInt32LE(head.length);
  const all = Buffer.concat([size, head, b.subarray(4 + n)]);
  const v = await new T.Tree(all.buffer.slice(all.byteOffset, all.byteOffset + all.length)).node([]);
  assert.equal(v.close, N.THREE);
  try {
    globalThis.pokeyOneRiver = false;
    assert.equal(N.ungraded(N.recorded(THREE)), false);
    assert.ok(!v.ungraded);
  } finally {
    globalThis.pokeyOneRiver = true;
  }
});

test("a whole range is played only on flops that are graded, and there its sizes are not graded either", async () => {
  const R = await import("../../web/js/range-spots.js");
  const S = await import("../../web/js/range-score.js");
  const entry = (betting) => ({ id: ID, match: "btn-bb4", line: [], root: {}, reply: {}, betting });
  try {
    globalThis.pokeyOneRiver = false;
    assert.deepEqual([RICH, TWO].map((b) => R.usable([entry(b)], true).length), [0, 1]);
  } finally {
    globalThis.pokeyOneRiver = true;
  }
  assert.equal(R.usable([entry(RICH)], true).length, 1);
  const v = await new T.Tree(book(RICH)).node([]);
  const l = S.lineup({ ...asked(v, 0), view: v });
  const bets = l.acts.map((a, i) => (a.t === "b" ? i : -1)).filter((i) => i >= 0);
  assert.ok(bets.length > 1);
  for (const x of l.hands) for (const i of bets) assert.deepEqual(x.marks[i], x.marks[bets[0]], "every size has the mark of the bet");
  assert.ok(l.hands.some((x) => x.marks.some((m) => m.open)));
  const r = S.judge(l, Object.fromEntries(l.hands.map((x) => [x.c, bets.at(-1)])));
  assert.ok(S.findings(l, r).every((f) => !f.size), "and no finding is about a size");
});

test("a card the tutor keeps of a flop spot is graded like the spot", async () => {
  const v = await new T.Tree(book(RICH)).node([]);
  for (let i = 0; i < 40; i++) {
    const d = asked(v, i);
    const q = card.pack(d);
    d.acts.forEach((_, j) => assert.equal(M.grade(card.thin(q), j).grade, M.grade(d, j).grade));
  }
});

test("the list of flops and their files: simplified ones are neither listed nor opened", async () => {
  const was = globalThis.fetch;
  const fresh = await import("../../web/js/tree.js?simplified"); // a module of its own, which has loaded nothing yet
  const list = JSON.parse(fs.readFileSync(new URL("../flops/index.json", import.meta.url)));
  let index = [{ ...list[0], betting: OLD }, { ...list[0], id: "no-record", betting: undefined }, { ...list[0], id: "rich", betting: RICH }];
  globalThis.fetch = async (u) => (/index\.json/.test(String(u)) ? { ok: true, status: 200, json: async () => index } : { ok: true, status: 200, arrayBuffer: async () => book(OLD) });
  try {
    assert.deepEqual((await fresh.libraryIndex()).map((x) => x.id), ["rich"]);
    await assert.rejects(fresh.openFlop("rich"), (e) => e.unsolved && /too few bet sizes/.test(e.message), "the file has the last word");
  } finally {
    globalThis.fetch = was;
  }
});

/** No path may solve a flop: every request that reaches a solver is looked at. */
test("nothing in the app solves a flop for two players, shows one or grades by one", async () => {
  assert.equal(N.deviceFlops(), false);
  const { workers } = await import("./shim.mjs");
  const reach = Array.from({ length: 2 }, () => Float32Array.from(COMBOS, () => 1));
  const flop = (more) => new T.Tree({ ranges: reach, board: parse("Qh7h4c"), pot: 6, stacks: [97, 97], ...more });
  const says = (e) => e.unsolved === true && e.message === N.NOT_STORED;
  await assert.rejects(flop().node([]), says);
  await assert.rejects(flop({ sizes: { flopBet: [0.5], turnBet: [0.5], riverBet: [0.5] } }).node([]), says);
  await assert.rejects(flop({ lean: { foe: 0, bet: 1, fold: 0, raise: 0 } }).node([]), says);

  const lib = await T.openFlop(ID);
  const v = await lib.node([]);
  const set = new SetTree(lib, [], new Map([...v.hands].map(([c, h]) => [c, h.freq])));
  const b = v.acts.findIndex((a) => a.t === "b");
  await assert.rejects(set.node([b]), says, "nor the answer to a play the player has set");
  assert.equal(canSimplify(lib, v), false);
  assert.ok(!(await offers({ ...asked(v), tree: lib, steps: [] })).some((x) => ["seat", "stack"].includes(x.id)));

  // Practice: flops come from the store. One that is not there, or an answer to one, is refused in a sentence.
  const other = await P.entryFor("f f f r2.5 f c".split(" "), 100, "Qh7h4c");
  assert.equal(P.onHand(other), false);
  await assert.rejects(D.fullHand({ entry: other }), (e) => e.unsolved && /^[A-Z].*\.$/.test(e.message));
  await assert.rejects(D.replay({ k: `${other.id}|0`, s: 1, c: parse("AsKs"), d: "cbet-ip", b: other.board, acts: ["x"], a: 0 }));
  assert.equal(await D.stock(D.DRILLS.find((x) => x.id === "cbet-ip"), {}), false);
  assert.throws(() => D.customDrill({ name: "x", street: "flop", pot: ["limped"] }), /No flop like that is solved yet/);

  // A hand of the player's own: no verdict and no numbers on the flop.
  const hand = blank({ n: 6, hero: 5, cards: parse("AhJd"), board: parse("Qh7h4c"), acts: ["f", "f", "f", "r2.5", "f", "c", "x", "b2", "c"] });
  const s = new HandSolve(hand);
  await s.run();
  const mine = s.spots.filter((x) => x.street === 1);
  assert.ok(mine.length > 0);
  for (const x of mine) assert.deepEqual([x.state, x.why, x.g, x.d], ["none", NO_VERDICT, undefined, undefined]);

  for (const w of workers) for (const m of w.sent) if (m.req && ["solve", "solveTo"].includes(m.req.op)) assert.ok(String(m.req.board).length >= 8, `a flop went to the solver: ${m.req.board}`);
});

test("Study's own turn: three bets on every street, and no strategy when it does not get there", { timeout: 200000 }, async () => {
  const reach = Array.from({ length: 2 }, (_, p) => Float32Array.from(COMBOS, (_, c) => ((c + p) % 9 ? 0 : 1)));
  const make = (more) => new T.Tree({ ranges: reach, board: parse("Qh7h4c2s"), pot: 6, stacks: [97, 97], sizes: N.MENU, strict: true, patience: 60000, ...more });
  const v = await make().node([]);
  assert.deepEqual(v.acts.map((a) => (a.to ? Math.round((a.to / v.pot) * 100) : a.t)), ["x", 50, 100, 150]);
  assert.ok(v.exploit <= 0.005);
  await assert.rejects(make({ patience: 1 }).node([]).then((x) => { throw new Error(`shown at ${x.exploit}`); }), (e) => e.unsolved && /did not get this turn solved/.test(e.message));
});

test("from a flop on, later streets use the fuller menu unless the player has chosen", { timeout: 200000 }, async () => {
  globalThis.pokeyDeviceFlops = true;
  try {
    const reach = Array.from({ length: 2 }, (_, p) => Float32Array.from(COMBOS, (_, c) => ((c + p) % 9 ? 0 : 1)));
    const late = { 2: { turnBet: [0.5, 1, 1.5], turnRaise: [0.75], riverBet: [0.75], riverRaise: [0.75] }, 3: { riverBet: [0.33, 0.75, 1.3], riverRaise: [0.75] } };
    const flop = { ranges: reach, board: parse("Qh7h4c"), pot: 6, stacks: [97, 97], sizes: { flopBet: [0.5], flopRaise: [], turnBet: [0.75], turnRaise: [], riverBet: [0.75], riverRaise: [] }, limit: { target: 0.004, maxMs: 60000 } };
    const shares = (v) => v.acts.filter((a) => a.t === "b" && !a.allin).map((a) => Math.round((a.to / v.pot) * 100));
    const [a, b] = [new T.Tree({ ...flop, late }), new T.Tree(flop)];
    assert.ok((await a.node([])).simple, "few sizes of the player's own: shown to the player, never graded");
    assert.deepEqual(shares(await a.node([0, 0, "2s"])), [50, 100, 150]);
    assert.deepEqual(shares(await a.node([0, 0, "2s", 0, 0, "3d"])), [33, 75, 130]);
    await b.node([]);
    assert.deepEqual(shares(await b.node([0, 0, "2s"])), [75]);
  } finally {
    delete globalThis.pokeyDeviceFlops;
  }
});
