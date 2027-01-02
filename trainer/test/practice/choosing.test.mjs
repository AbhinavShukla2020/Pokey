// Which hands before the flop are asked once TSolver's charts are the standard (web/js/choose.js): hands worth asking, both answers from every seat, none learned by heart, none without a grade.
//   node --test test/practice/choosing.test.mjs
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { install, stopWorkers } from "../core/shim.mjs";

install();
globalThis.pokeyAllSpots = false;
const D = await import("../../web/js/drills.js");
const { grade } = await import("../../web/js/model.js");
const { verdict } = await import("../../web/js/honest.js");
const { PRE_HABITS, nextPre, sorted } = await import("../../web/js/choose.js");
const { sayings } = await import("../../web/js/habits.js");
const { COMBOS, classCombos, className, rank } = await import("../../web/js/cards.js");
const { lately } = await import("../../web/js/pre-sheet.js");
after(stopWorkers);

const seeded = (seed = 7) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
/** A made-up chart: a hand is played when its points reach what the seat asks. Close to that it has no single answer. */
const points = (k) => { const [a, b] = COMBOS[classCombos(k)[0]].map(rank).sort((x, y) => y - x); const suited = className(k).endsWith("s"); return a === b ? 16 + 2 * a : a * 1.4 + b + (suited ? 4 : 0) - Math.min(4, a - b) * 0.7; };
const page = (seat, order, need, to = 0) => {
  const kinds = to ? ["fold", "call", "raise"] : ["fold", "raise"];
  const hands = Array.from({ length: 169 }, (_, k) => {
    const far = points(k) - need;
    if (Math.abs(far) < 0.5) return { clear: false, marks: Object.fromEntries(kinds.map((x) => [x, true])) };
    const best = far < 0 ? "fold" : to && far < 9 ? "call" : "raise";
    const say = sayings({ street: 0, board: [], hero: { cards: COMBOS[classCombos(k)[0]], seat: 0 }, acts: kinds.map((x) => ({ t: x === "fold" ? "f" : x === "call" ? "c" : "r", to: 9 })), toCall: 1, line: [], seats: Array(6).fill({}), view: { raises: to ? 1 : 0 } });
    const marks = Object.fromEntries(kinds.map((x) => [x, x === best]));
    return { clear: true, best, marks, say, plain: marks[say[0].kind], trivial: say.every((x) => marks[x.kind]) };
  });
  return { key: `${seat}${to}`, seat, to, order, hands };
};
const OPENS = [page("UTG", 0, 15.5), page("HJ", 1, 14.5), page("CO", 2, 13), page("BTN", 3, 9)];
const run = (pages, n, opt = {}) => { const [rnd, past, out] = [seeded(), [], []]; for (let i = 0; i < n; i++) { const q = nextPre(pages, { rnd, past: opt.once ? past : past.slice(-300), ...opt }); if (!q || q.through) break; past.push(`${q.page.key}:${q.k}`); out.push({ ...q, l: q.page.hands[q.k] }); } return out; };
const share = (l, f) => l.filter(f).length / l.length;

test("only hands with a right and a wrong play are asked", () => {
  assert.ok(OPENS.some((p) => p.hands.some((l) => !l.clear)), "the chart has hands without one answer");
  for (const level of [1, 2, 3]) assert.ok(run(OPENS, 400, { level }).every((q) => q.l.clear));
});

test("on level 1 more hands that go by looks, above it about half, and both answers stay worth giving", () => {
  const by = [1, 2, 3].map((level) => share(run(OPENS, 400, { level }), (q) => q.l.plain));
  assert.ok(by[0] > by[1] + 0.05 && by[1] < 0.56 && by[2] < 0.56, by.join()); // from level 2 on near half, which is the least there can be for two answers
  const l = run(OPENS, 600);
  for (const p of OPENS) {
    const mine = l.filter((q) => q.page === p);
    assert.ok(mine.length >= 20, `${p.seat} comes up`);
    const up = share(mine, (q) => q.l.best === "raise");
    assert.ok(up > 0.25 && up < 0.8, `${p.seat}: raise is right in ${up}`);
  }
});

test("no hard hand first in comes more than three times in 300", () => {
  const l = run(OPENS, 700);
  for (let i = 0; i + 300 <= l.length; i += 20) {
    const m = new Map();
    for (const q of l.slice(i, i + 300)) if (q.kind === "trap") m.set(q.page.key + q.k, (m.get(q.page.key + q.k) || 0) + 1);
    assert.ok(Math.max(...m.values()) <= 3);
  }
});

test("Hard: no small slips, no hand twice, and it ends when the hard hands do, or sooner against a raise, where one habit would get the rest right", () => {
  const slips = OPENS.map((p) => ({ ...p, hands: p.hands.map((l, k) => (l.clear && k % 3 === 0 ? { ...l, slip: true } : l)) }));
  const l = run(slips, 5000, { hard: true, once: true });
  assert.ok(l.length > 10 && l.length < 676);
  assert.ok(l.every((q) => !q.l.slip && (!q.l.trivial || q.l.best === "fold")));
  assert.equal(new Set(l.map((q) => q.page.key + q.k)).size, l.length);
  const hard = sorted(slips).filter((q) => q.kind === "trap" && !q.l.slip).length;
  const last = l.slice(-60);
  const through = Math.max(...PRE_HABITS(l[0].l.marks).map((h) => share(last, (q) => q.l.marks[h.play(COMBOS[classCombos(q.k)[0]], q.page.seat)])));
  assert.ok(l.filter((q) => q.kind === "trap").length === hard || through > 0.62, `${hard} hard hands, the best habit ${through}`);
});

test("a small slip comes less often than a hand that costs something", () => {
  const all = OPENS.map((p) => ({ ...p, hands: p.hands.map((l, k) => (l.clear && k % 2 ? { ...l, slip: true } : l)) }));
  const has = sorted(all).filter((q) => q.kind !== "plain");
  assert.ok(share(run(all, 400), (q) => q.l.slip) < 0.85 * share(has, (q) => q.l.slip));
});

test("the big blind: calling everything is no way through, nor is folding", () => {
  const l = run([page("CO", 2, 14, 2.5), page("BTN", 3, 11, 2.5)], 400);
  for (const k of ["fold", "call", "raise"]) assert.ok(share(l, (q) => q.l.marks[k]) < 0.65, k);
});

/** The best that one way to play gets, over these questions: by the two cards alone, or by the seat alone. */
const through = (l) => PRE_HABITS(l[0].marks).map((h, i) => [l.filter((x) => typeof x.by[i] === "boolean"), i, h.id]).filter(([m]) => m.length > l.length / 2).map(([m, i, id]) => [share(m, (x) => x.by[i]), id]).sort((a, b) => b[0] - a[0])[0];
test("in the app: no way to play by the cards or the seat alone gets more than 62% right, first in, in the big blind and against a 3-bet, on levels 2 and 3", { timeout: 200000 }, async () => {
  const was = Math.random;
  Math.random = seeded(11);
  try {
    for (const id of ["open", "bb-defend", "vs-3bet"]) for (const level of [2, 3]) {
      const [l, seen] = [[], []];
      for (let i = 0; i < 300; i++) {
        const d = await D.drill(id).make({ stored: true, wide: false, level, avoid: lately(seen), before: [] });
        seen.push(d.sig);
        const t = d.key.split("|")[1].split(" ");
        const seat = id === "bb-defend" ? ["UTG", "HJ", "CO", "BTN", "SB"][t.findIndex((x) => x[0] === "r")] : d.seats[d.hero.seat].name;
        l.push({ marks: d.look.marks, by: PRE_HABITS(d.look.marks).map((h) => d.look.marks[h.play(d.hero.cards, seat)] ?? null) });
      }
      const [x, who] = through(l);
      assert.ok(x < 0.62, `${id}, level ${level}: ${who} ${x}`);
    }
  } finally {
    Math.random = was;
  }
});

test("Hard in the big blind: folds that tempt stand beside the hands to play, only clear ones that cost something, and no habit gets more than 62% right", { timeout: 200000 }, async () => {
  const was = Math.random;
  Math.random = seeded(7);
  try {
    const [l, seen] = [[], []];
    for (let i = 0; i < 80; i++) {
      const d = await D.drill("bb-defend").make({ stored: true, wide: false, level: 2, hard: true, avoid: lately(seen), before: [] }).catch((e) => { if (!e.spent) throw e; });
      if (!d) break;
      seen.push(d.sig);
      const seat = ["UTG", "HJ", "CO", "BTN", "SB"][d.key.split("|")[1].split(" ").findIndex((x) => x[0] === "r")];
      const by = PRE_HABITS(d.look.marks).map((h) => d.look.marks[h.play(d.hero.cards, seat)] ?? null);
      l.push({ d, marks: d.look.marks, by, tempts: d.look.best === "fold" && PRE_HABITS(d.look.marks).slice(1, 9).filter((h, i) => h.id !== "calls any two" && by[i + 1] === false).length });
    }
    assert.ok(l.length > 60, `${l.length}`);
    assert.ok(l.every(({ d }) => d.look.clear && !d.look.slip), "none that is close");
    const [x, who] = through(l);
    assert.ok(x < 0.62, `${who} ${x}`);
    const folds = l.filter(({ d }) => d.look.best === "fold");
    assert.ok(share(folds, (q) => q.tempts >= 2) > 0.5, `${share(folds, (q) => q.tempts >= 2)} of the folds tempt`);
  } finally {
    Math.random = was;
  }
});

test("Hard first in: the one exception for small slips is a fold that the chart never opens; raises stay half of it, and no habit gets more than 64% right", { timeout: 200000 }, async () => {
  const was = Math.random;
  Math.random = seeded(7);
  try {
    const [l, seen] = [[], []];
    for (let i = 0; i < 60; i++) {
      const d = await D.drill("open").make({ stored: true, wide: false, level: 2, hard: true, avoid: lately(seen), before: [] }).catch((e) => { if (!e.spent) throw e; });
      if (!d) break;
      seen.push(d.sig);
      l.push({ d, marks: d.look.marks, by: PRE_HABITS(d.look.marks).map((h) => d.look.marks[h.play(d.hero.cards, d.seats[d.hero.seat].name)] ?? null) });
    }
    assert.ok(l.length > 45, `${l.length}`);
    const slips = l.filter(({ d }) => d.look.slip);
    assert.ok(slips.length > 5 && slips.length <= l.length / 2, `${slips.length} of ${l.length}`);
    for (const { d } of slips) {
      const up = d.acts.findIndex((a) => a.t === "r");
      assert.ok(d.look.best === "fold" && d.look.never && d.freq[up] < 0.0005, d.sig);
      assert.equal(grade(d, up).grade, "slip", "never a mistake");
      assert.match(verdict(d, up), /^The chart always folds this hand here\. Raising is only a small slip here: by our own count it costs about 0\.0\d bb each time\.$/);
    }
    assert.ok(share(l, ({ d }) => d.look.marks.raise === true) > 0.4, "raises stay");
    const [x, who] = through(l);
    assert.ok(x < 0.64, `${who} ${x}`);
  } finally {
    Math.random = was;
  }
});

test("nothing to ask: null", () => {
  assert.equal(nextPre([]), null);
  assert.equal(nextPre([{ ...OPENS[0], hands: OPENS[0].hands.map(() => null) }]), null);
});

test("in the app, with the switch on: hands with a grade from the book, and none twice within 40", async () => {
  globalThis.pokeyTsolver = "on";
  try {
    for (const id of ["open", "bb-defend"]) {
      const seen = [];
      for (let i = 0; i < 40; i++) {
        const d = await D.drill(id).make({ stored: true, wide: false, level: 2, avoid: lately(seen), before: [] });
        assert.ok(d.look.clear, d.sig);
        assert.equal(d.drill, id);
        assert.ok(!seen.includes(d.sig), `${d.sig} again`);
        assert.ok(!d.round);
        seen.push(d.sig);
      }
    }
    const pr = { drills: {}, street: {}, boost: {} };
    const two = D.DRILLS.filter((d) => ["open", "bb-defend"].includes(d.id));
    const T = await import("../../web/js/trust.js");
    assert.deepEqual(two.map(T.weightOf), [0.65, 1.3]);
    const first = share(Array.from({ length: 1500 }, () => D.choose(pr, [], two)), (d) => d.id === "open");
    assert.ok(Math.abs(first - 1 / 3) < 0.05, `first in: ${first}`);
  } finally {
    delete globalThis.pokeyTsolver;
  }
});
