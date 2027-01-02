// node --test trainer/test/quickfire/   Thousands of questions per game, checked by other means.
import test from "node:test";
import assert from "node:assert/strict";
import { call, cmp, env, mulberry, slow } from "./engine.mjs";
import { GAMES, make, score, strength, category, nextLevel, paintScore, betsReady } from "../../web/js/quickfire-games.js";
import { Tree } from "../../web/js/tree.js";
import { entry, madeUp } from "./madeup.mjs";
import { classFrom, className } from "../../web/js/cards.js";

const all = (n) => Array.from({ length: n }, (_, i) => i);
async function each(id, n, f, extra) {
  const e = { ...env(1000 + n), ...extra };
  const recent = [];
  for (let i = 0; i < n; i++) {
    const q = await make(id, (i % 5) + 1, e, recent);
    // Shape every question must have.
    assert.equal(q.game, id);
    assert.ok(q.ask && q.why && q.key, JSON.stringify(q));
    const words = [q.ask, q.note, q.why, q.tip].filter(Boolean).join(" ");
    assert.doesNotMatch(words, /undefined|NaN|null|Infinity|\u2014/, words);
    if (q.kind === "choice") {
      assert.ok(q.options[q.answer], words);
      const seen = q.options.map((o) => (o.text ?? "") + (o.cards ?? ""));
      assert.equal(new Set(seen).size, seen.length, "two options are the same: " + seen);
      assert.ok(score(q, q.answer).ok);
      if (!q.either) q.options.forEach((_, j) => assert.equal(score(q, j).ok, j === q.answer));
    }
    if (q.kind === "pad") assert.ok(Number.isInteger(q.answer) && q.answer >= 0 && q.answer <= 20, words);
    const cards = [...(q.board || []), ...(q.hands || []).flatMap((h) => h.cards)];
    assert.equal(new Set(cards).size, cards.length, "a card appears twice");
    await f(q, i);
  }
}
const rest = (cards) => all(52).filter((c) => !cards.includes(c));

test("the evaluator agrees with a slow one", () => {
  const rng = mulberry(5);
  const hand = () => {
    const d = all(52);
    return all(7).map(() => d.splice(Math.floor(rng() * d.length), 1)[0]);
  };
  for (let i = 0; i < 20000; i++) {
    // Half the time share five cards, so close hands come up often.
    const a = hand();
    let b = hand();
    if (i % 2) b = [...a.slice(0, 5), ...rest(a).sort(() => rng() - 0.5).slice(0, 2)];
    const [x, y] = [slow(a), slow(b)];
    assert.equal(category(strength(a)), x[0]);
    assert.equal(Math.sign(strength(a) - strength(b)), Math.sign(cmp(x, y)), `${a} / ${b}`);
  }
});

test("equity: engine answers match dealing every card out", async () => {
  const w = (n) => n;
  let ranges = 0;
  await each("equity", 3000, (q, i) => {
    assert.ok(q.answer >= 0 && q.answer <= 100);
    const me = q.hands[0].cards;
    const seen = [...me, ...q.board];
    const foes = [];
    if (q.hands[1]) foes.push([q.hands[1].cards, 1]);
    else {
      ranges++;
      if (q.board.length === 3 && i % 25) return; // the big ones are slow, so a sample of them
      const left = rest(seen);
      left.forEach((a, x) => left.slice(0, x).forEach((b) => {
        const s = "23456789TJQKA";
        const [hi, lo] = a >> 2 >= b >> 2 ? [a, b] : [b, a];
        const k = classFrom(s[hi >> 2] + s[lo >> 2] + (a % 4 === b % 4 ? "s" : "o"));
        if (q.range.weights[k] > 1e-3) foes.push([[a, b], q.range.weights[k]]);
      }));
    }
    let win = 0;
    let n = 0;
    const deck = rest(seen);
    const run = (b) => {
      const mine = strength([...me, ...b]);
      for (const [h, x] of foes) {
        if (b.includes(h[0]) || b.includes(h[1])) continue;
        const v = strength([...h, ...b]);
        n += w(x);
        win += v < mine ? x : v === mine ? x / 2 : 0;
      }
    };
    if (q.board.length === 4) deck.forEach((c) => run([...q.board, c]));
    else deck.forEach((c, x) => deck.slice(0, x).forEach((d) => run([...q.board, c, d])));
    assert.ok(Math.abs((win / n) * 100 - q.answer) < 0.01, `${(win / n) * 100} against ${q.answer}`);
    assert.ok(score(q, q.answer).ok && !score(q, q.answer + q.within + 1).ok);
  });
  assert.ok(ranges > 1000);
});

test("pot odds: each answer makes the bet or call worth exactly zero", async () => {
  const spots = [0, 0, 0, 0];
  await each("odds", 6000, (q) => {
    const nums = (q.key.match(/[\d.]+/g) || []).map(Number);
    const kind = q.key.split(" ")[0];
    const [pot, bet] = nums;
    let x = q.exact;
    if (kind === "need") assert.ok(Math.abs(x * (pot + bet) - (1 - x) * bet) < 1e-9);
    if (kind === "bluff") assert.ok(Math.abs(x * pot - (1 - x) * bet) < 1e-9);
    if (kind === "mdf") assert.ok(Math.abs((1 - x) * pot - x * bet) < 1e-9);
    if (kind === "raise") {
      const [p, first, to] = nums;
      assert.ok(to >= 2 * first);
      assert.ok(Math.abs(x * (p + first + to) - (1 - x) * (to - first)) < 1e-9);
    }
    if (kind === "call") {
      const eq = nums[2] / 100;
      const ev = eq * (pot + bet) - (1 - eq) * bet;
      assert.equal(q.answer, ev > 0 ? 1 : 0);
      assert.ok(q.gap >= 3, "too close to call: " + q.gap);
    } else {
      const v = q.options.map((o) => o.value);
      assert.equal(v[q.answer], Math.round(x * 100));
      v.forEach((y, i) => i !== q.answer && assert.ok(Math.abs(y - x * 100) >= 2.5));
      spots[q.answer]++;
    }
  });
  spots.forEach((n) => assert.ok(n > 300, "the right answer hides in one place: " + spots));
});

test("outs: a slow evaluator finds the same cards", async () => {
  const got = new Set();
  await each("outs", 3000, (q) => {
    const [me, foe] = q.hands.map((h) => h.cards);
    assert.ok(cmp(slow([...me, ...q.board]), slow([...foe, ...q.board])) < 0, "you must be behind");
    const outs = [];
    for (const c of rest([...me, ...foe, ...q.board])) {
      const d = cmp(slow([...me, ...q.board, c]), slow([...foe, ...q.board, c]));
      assert.notEqual(d, 0, "a card that ties has no clear count");
      if (d > 0) outs.push(c);
    }
    assert.equal(outs.length, q.answer);
    assert.deepEqual([...q.outs].sort((a, b) => a - b), outs);
    assert.ok(q.dirty.every((c) => !outs.includes(c)));
    got.add(q.answer);
  });
  assert.ok(got.size >= 12, "counts vary: " + [...got]);
});

test("read the board: one right option each time", async () => {
  const seen = {};
  const spread = {};
  await each("board", 2500, (q) => {
    const kind = q.key[0];
    seen[kind] = (seen[kind] || 0) + 1;
    const b = q.board;
    (spread[kind] ??= new Set()).add(q.answer);
    const left = rest(b);
    const pairs = () => left.flatMap((x, i) => left.slice(0, i).map((y) => [x, y]));
    if (kind === "a") {
      const v = q.options.map((o) => slow([...o.cards, ...b]));
      v.forEach((x, i) => i !== q.answer && assert.ok(cmp(v[q.answer], x) > 0));
      assert.equal(new Set([...b, ...q.options.flatMap((o) => o.cards)]).size, b.length + 6);
    } else if (kind === "n" || kind === "b") {
      let top = null;
      for (const p of pairs()) {
        const v = slow([...p, ...b]);
        if (!top || cmp(v, top) > 0) top = v;
      }
      if (kind === "b") assert.equal(q.options[q.answer].text, { 8: "Straight flush", 7: "Four of a kind", 5: "Flush", 4: "Straight", 3: "Three of a kind" }[top[0]]);
      else q.options.forEach((o, i) => assert.equal(cmp(slow([...o.cards, ...b]), top) === 0, i === q.answer));
    } else if (kind === "p") {
      const ps = pairs();
      const five = (cs) => {
        const r = new Set(cs.map((c) => c >> 2));
        return ["2345A", "23456", "34567", "45678", "56789", "6789T", "789TJ", "89TJQ", "9TJQK", "TJQKA"].some((s) => [...s].every((x) => r.has("23456789TJQKA".indexOf(x))));
      };
      const st = ps.some((p) => five([...p, ...b]));
      const fl = ps.some((p) => [0, 1, 2, 3].some((s) => [...p, ...b].filter((c) => c % 4 === s).length >= 5));
      assert.equal(q.answer, (st ? 1 : 0) + (fl ? 2 : 0));
    } else {
      const names = new Set(pairs().filter((p) => [4, 8].includes(slow([...p, ...b])[0])).map((p) => p.map((c) => c >> 2).sort((x, y) => x - y).join()));
      assert.equal(names.size, q.answer);
    }
  });
  assert.deepEqual(Object.keys(seen).sort(), ["a", "b", "c", "n", "p"]);
  Object.values(spread).forEach((s) => assert.ok(s.size >= 3));
});

test("combos: listing every hand gives the same count", async () => {
  await each("combos", 5000, (q) => {
    const left = rest([...q.board, ...q.hands[0].cards]);
    let n = 0;
    left.forEach((a, i) => left.slice(0, i).forEach((b) => {
      if (q.suited !== undefined) return void (n += a % 4 === q.suited && b % 4 === q.suited ? 1 : 0);
      for (const w of q.wants) {
        const rs = [a >> 2, b >> 2].sort((x, y) => y - x);
        if (rs[0] === w.hi && rs[1] === w.lo && (w.how === "pair" || w.how === "any" || (w.how === "s") === (a % 4 === b % 4))) n++;
      }
    }));
    assert.equal(q.kind === "pad" ? q.answer : q.options[q.answer].value, n, q.ask);
  });
});

test("range recall: matches the strategy, and mixed hands are fine either way", async () => {
  let mixed = 0;
  let plays = 0;
  await each("ranges", 4000, (q) => {
    const before = { 2: 0, 3: 1, 4: 2, 5: 3, 0: 4 }[q.seat];
    const pf = call({ op: "preflop", line: Array(before).fill("f"), players: 6, stack: 100 });
    assert.equal(pf.seat, q.seat);
    assert.equal(pf.acts[0].t, "f");
    const play = 1 - pf.grid[q.cls][0];
    assert.ok(Math.abs(play - q.freq) < 1e-9);
    assert.ok(q.ask.includes(className(q.cls)));
    const s = "23456789TJQKA";
    const [a, b] = q.hands[0].cards;
    assert.equal(s[a >> 2] + s[b >> 2] + (a >> 2 === b >> 2 ? "" : a % 4 === b % 4 ? "s" : "o"), className(q.cls));
    if (play > 0.15 && play < 0.85) {
      mixed++;
      assert.ok(score(q, 0).ok && score(q, 1).ok);
    } else {
      assert.ok(score(q, play > 0.5 ? 1 : 0).ok && !score(q, play > 0.5 ? 0 : 1).ok);
      plays += play > 0.5 ? 1 : 0;
    }
  });
  assert.ok(mixed > 50 && mixed < 700, "mixed " + mixed);
  assert.ok(plays > 1400 && plays < 2500, "plays " + plays);
});

test("painting: a perfect chart scores 100, and errors cost what they should", async () => {
  await each("paint", 1000, (q, i) => {
    const right = new Set(all(169).filter((k) => q.freq[k] >= 0.5));
    assert.equal(paintScore(q.freq, right).score, 100);
    assert.ok(score(q, right).ok);
    assert.ok(!score(q, new Set()).ok && !score(q, new Set(all(169))).ok);
    const rng = mulberry(i);
    const p = new Set(all(169).filter(() => rng() < 0.5));
    let [hit, any] = [0, 0];
    for (const k of all(169)) {
      const n = className(k);
      const w = (n.length === 2 ? 6 : n[2] === "s" ? 4 : 12) * Math.abs(q.freq[k] - (1 - q.freq[k]));
      const [x, y] = [right.has(k), p.has(k)];
      if (x && y) hit += w;
      if (x || y) any += w;
    }
    assert.ok(Math.abs(paintScore(q.freq, p).score - (100 * hit) / any) < 1e-6);
  });
});

async function checkBets(n, extra) {
  const e = { ...env(9), ...extra };
  await each("bets", n, async (q) => {
    const tree = await e.openFlop(q.spot.id);
    const node = await tree.node(q.spot.steps);
    if (q.spot.steps.length) assert.ok((await tree.node([])).mix[q.spot.steps[0]] >= 0.05, "a line the solver hardly takes");
    const [x, y] = q.spot.combos.map((c) => {
      const h = node.at(c);
      const up = node.acts.map((a) => "br".includes(a.t));
      const best = (w) => Math.max(...h.ev.filter((_, i) => up[i] === w));
      return { f: h.freq.reduce((s, z, i) => s + (up[i] ? z : 0), 0), d: best(true) - best(false) };
    });
    const [hi, lo] = q.answer === 0 ? [x, y] : [y, x];
    assert.ok(hi.f - lo.f >= 0.45, `${hi.f} ${lo.f}`);
    if (hi.f >= 0.5) assert.ok(hi.d >= -0.021);
    if (lo.f < 0.5) assert.ok(lo.d <= 0.021);
  }, extra);
}
test("which hand bets more: a clear gap that the values agree with (made-up flop)", async () => {
  const b = madeUp();
  const tree = new Tree(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
  const extra = { flops: async () => [entry], openFlop: async () => tree };
  assert.equal(await betsReady({ ...env(1), ...extra }), true);
  await checkBets(2000, extra);
});
test("which hand bets more: the solved library", async (t) => {
  if (!(await betsReady(env(9)))) return t.skip("no solved flop has a clear pair yet");
  await checkBets(1000);
});

test("no flop data hides the game instead of failing", async () => {
  assert.equal(await betsReady({ ...env(1), flops: async () => [] }), false);
  assert.equal(await betsReady({ ...env(1), flops: async () => { throw new Error("offline"); } }), false);
});

test("difficulty moves with the answers and stays in range", () => {
  let l = 1;
  for (let i = 0; i < 40; i++) l = nextLevel(l, true);
  assert.equal(l, 5);
  for (let i = 0; i < 40; i++) l = nextLevel(l, false);
  assert.equal(l, 1);
  assert.equal(new Set(GAMES.map((g) => g.id)).size, GAMES.length);
});

test("range recall: the red button says what it does, in plain words", async () => {
  const seen = {};
  await each("ranges", 1500, (q) => {
    const pf = call({ op: "preflop", line: Array({ 2: 0, 3: 1, 4: 2, 5: 3, 0: 4 }[q.seat]).fill("f"), players: 6, stack: 100 });
    const does = pf.acts.some((a) => a.t === "c") ? "Call or raise" : "Raise";
    assert.deepEqual(q.options.map((o) => o.text), ["Fold", does]);
    assert.ok(!/\bopen/i.test(q.ask) && q.ask.includes(does.toLowerCase()), q.ask);
    assert.equal(new Set(q.options.map((o) => o.key)).size, 2);
    seen[does] = 1;
  });
  assert.deepEqual(Object.keys(seen), ["Raise"], "the small blind is not asked: its chart is too rough (bot/eval/PREFLOP-ALONE.md)");
  // Whatever stands before a seat: a raise of somebody's open is a raise, never "Open".
  const { upWord } = await import("../../web/js/quickfire-games.js");
  for (const line of [["f", "f", "f", "r2.5", "f"], ["r2.5"], ["f", "f", "r2.5", "f", "f"]]) assert.match(upWord(call({ op: "preflop", line, players: 6, stack: 100 })), /^(Call or raise|Raise)$/);
});

test("a long run does not ask the same question twice in a row, in the game with five ranges to paint either", async () => {
  for (const g of GAMES.filter((x) => !x.flops)) {
    let last = "";
    await each(g.id, 100, (q) => (assert.notEqual(q.key, last, `${g.id}: ${q.ask}`), (last = q.key)));
  }
});
