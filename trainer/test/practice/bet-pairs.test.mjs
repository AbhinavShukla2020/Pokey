// The same hand against a small bet and a big one, and which cards on the turn help whom: what is dealt, and whether what is said is true. No browser.
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { nested, rng, stopWorkers } from "../core/shim.mjs";
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
nested.cores = 1;
await import("../tutor/app.mjs");
const [B, F, D, M, T, C, L, S] = await Promise.all(["bet-pairs", "flop-pairs", "drills", "model", "turn-cards", "cards", "plain", "dealer"].map((f) => import(`../../web/js/${f}.js`)));
after(stopWorkers);
await D.flopsIn;

const WANT = [{ turn: true, first: "small" }, { turn: true, first: "big" }, { turn: false, first: "small", side: "on" }, { turn: false, first: "big", side: "off" }, { turn: false, first: "small", side: "off" }, { turn: false, first: "big", side: "on" }];
const pairs = [];
test("every sort of pair is found, with the same hand on the same flop against two sizes", async () => {
  const random = rng(5);
  for (let k = 0; k < 12; k++) pairs.push([WANT[k % 6], ...(await B.betPair({ random, want: WANT[k % 6] }))]);
  for (const [want, a, b] of pairs) {
    assert.equal(String(a.hero.cards), String(b.hero.cards));
    assert.equal(String(a.board), String(b.board));
    assert.equal(a.pos, b.pos);
    assert.ok(a.drill === "vs-cbet" && b.drill === "vs-cbet");
    assert.ok(want.first === "small" ? b.toCall >= 1.4 * a.toCall : a.toCall >= 1.4 * b.toCall);
    assert.equal(b.pair.first, a);
    assert.equal(a.pair, undefined);
    const [x, y] = [F.sideOf(a), F.sideOf(b)];
    assert.ok(x && y, "both answers are sure");
    assert.equal(b.pair.same, x === y);
    assert.equal(b.pair.same, !want.turn);
    if (!want.turn) assert.equal(x, want.side);
    for (const [d, s] of [[a, x], [b, y]]) assert.equal(M.kindOf(d.acts[M.mainOf(d)]), s === "on" ? "call" : "fold");
    for (const d of [a, b]) assert.ok(!d.rough && !d.proxy && M.counts(M.grade(d, M.mainOf(d))));
  }
});

test("what is said about the size is true of the figures", async () => {
  for (const [, a, b] of pairs) {
    const { code, tight, text, rule } = b.pair;
    assert.ok(text && rule && !/undefined|NaN|null|%/.test(text + rule), text);
    const [x, y] = [await F.partsOf(a), await F.partsOf(b)].sort((p, q) => p.d.toCall - q.d.toCall);
    if (code === "price") {
      assert.ok(x.call && x.kept > x.m.need && y.kept < y.m.need);
      assert.ok(Math.abs(x.equity - y.equity) <= 0.06, "wins about equally often against both");
      assert.ok(y.m.need - x.m.need >= 0.5 * (x.kept - x.m.need - (y.kept - y.m.need)), "the price is most of it");
      assert.equal(tight, y.equity >= y.need);
    } else if (code === "off") assert.ok(x.equity < x.need && y.equity < y.need);
    else if (code === "later") assert.ok(x.equity >= x.need && x.kept < x.m.need && y.kept < y.m.need + 0.02);
    else assert.ok(code === "on" && y.equity > y.need + 0.05);
    for (const d of [x.d, y.d]) assert.ok(d.view.player === 0, "the big blind acts first on the turn");
  }
});

test("no simple rule knows the answers", async () => {
  // What is drawn decides it, not what is found: turned around, left open, settled by the first answer.
  const [t, o] = [B.TURNS, (1 - B.TURNS) * B.OPEN];
  const s = 1 - t - o;
  for (const x of [t + o, t + s, o + s]) assert.ok(x <= 0.7, `"call the small one and fold the big one", or "the same again": ${x}`);
});

test("the drill deals both in turn, and can be stopped", async () => {
  const drill = B.betPairDrill();
  const a = await drill.make({ random: rng(2) });
  const b = await drill.make({});
  assert.equal(b.pair.first, a);
  await assert.rejects(B.betPair({ signal: AbortSignal.abort() }), /cancelled/);
});

test("the cards named for the turn do what is said, counted again card by card", async () => {
  let said = 0;
  for (const [, ...two] of pairs) for (const d of two) {
    const x = await T.turnCards(d);
    if (d.acts[M.mainOf(d)].t === "f") { assert.equal(x, null); continue; }
    if (!x) continue;
    const line = T.turnLine(x);
    assert.ok(!/undefined|NaN|null|%/.test(line), line);
    if (!line) continue;
    said++;
    const top = M.mainOf(d);
    const them = (M.isAggro(d.acts[top]) ? d.meet.bets[top].calls : d.meet.theirs).filter(([, w]) => w > 0.002);
    const wins = (board) => {
      let [won, all] = [0, 0];
      const mine = d.hero.cards;
      for (let r = 0; r < 52; r++) {
        if (board.includes(r) || mine.includes(r)) continue;
        const at = S.strength([...mine, ...board, r]);
        for (const [c, w] of them) if (!C.COMBOS[c].some((y) => y === r || board.includes(y))) { won += (w * (1 + Math.sign(at - S.strength([...C.COMBOS[c], ...board, r])))) / 2; all += w; }
      }
      return won / all;
    };
    const suits = ["club", "diamond", "heart", "spade"];
    for (const [l, sign] of [[x.good, 1], [x.bad, -1]]) for (const g of l) {
      const cards = Array.from({ length: 52 }, (_, c) => c).filter((c) => !d.board.includes(c) && !d.hero.cards.includes(c)).filter((c) => {
        const [w, r] = [suits.findIndex((s) => g.name.endsWith(s)), L.RANK.findIndex((s) => g.name.endsWith(s))];
        return w >= 0 ? C.suit(c) === w && (sign > 0 || (!d.hero.cards.some((y) => C.rank(y) === C.rank(c)) && C.read(d.hero.cards, [...d.board, c]).cat !== "straight")) : g.key === "over" ? C.rank(c) > Math.max(...d.hero.cards.map(C.rank).filter((q, i, l) => l[0] === l[1] || d.board.some((z) => C.rank(z) === q))) : C.rank(c) === r;
      });
      assert.ok(cards.length, g.name);
      const now = x.now;
      const mean = cards.map((c) => wins([...d.board, c]) - now).reduce((p, q) => p + q, 0) / cards.length;
      assert.ok(sign * mean > 0.03, `${C.names(d.hero.cards)} on ${C.names(d.board)}: ${g.name} ${mean}`);
      if (g.makes) assert.ok(cards.some((c) => C.read(d.hero.cards, [...d.board, c]).cat === g.makes));
    }
  }
  assert.ok(said >= 4, `${said} told`);
});

test("a flop that rests is never asked about, in any suits", async () => {
  const random = rng(31);
  const key = (b) => b.slice(0, 3).map((c) => c >> 2).sort().join();
  const [past, had] = [[], new Set()];
  for (let k = 0; k < 40; k++) {
    const [a] = await B.betPair({ random, flops: past });
    assert.ok(!had.has(key(a.board)), `${a.flop} again`);
    had.add(key(a.board));
    past.push(a.flop);
  }
});

test("Endless begins some of its pairs with two sizes of a bet, and both hands of a pair come one after the other", async () => {
  const [X, settings] = [await import("../../web/js/mix.js"), await import("../../web/js/settings.js")];
  settings.setSetting("endless", "post");
  const random = rng(11);
  const was = Math.random;
  Math.random = random;
  try {
    const mix = X.endlessMix({ random });
    const signal = new AbortController().signal;
    const [avoid, seen, n] = [new Set(), [], { sizes: 0, flops: 0 }];
    for (let k = 0; k < 160 && !(n.sizes > 0 && n.flops > 0); k++) {
      const d = await mix.source({ avoid, flops: seen, turns: new Set(), signal, fast: false });
      if (d.kind === "question") continue;
      if (d.pair) {
        n[d.pair.sizes ? "sizes" : "flops"]++;
        assert.ok([...avoid].at(-1) === d.pair.first.sig, "right after its first hand");
        assert.ok(d.pair.sizes ? d.drill === "vs-cbet" : ["vs-cbet", "vs-raise"].includes(d.drill));
      }
      avoid.add(d.sig);
      seen.push(d.board.slice(0, 3).map(C.name).join(""));
    }
    assert.ok(n.sizes > 0 && n.flops > 0, JSON.stringify(n));
  } finally { Math.random = was; }
});

test("who gets many wrong still gets hands that somebody misses, facing a flop bet", async () => {
  const H = await import("../../web/js/habits.js");
  const was = Math.random;
  Math.random = rng(4);
  try {
    const [avoid, seen] = [new Set(), []];
    let easy = 0;
    for (let k = 0; k < 120; k++) {
      const d = await D.drill("vs-cbet").make({ level: 1, avoid, flops: seen, wide: false });
      avoid.add(d.sig);
      seen.push(d.board.slice(0, 3).map(C.name).join(""));
      easy += H.lookOf(d).trivial;
    }
    assert.ok(easy < 0.42 * 120 && easy > 0.1 * 120, `${easy} of 120 that no simple player gets wrong (more than half before)`);
  } finally { Math.random = was; }
});
