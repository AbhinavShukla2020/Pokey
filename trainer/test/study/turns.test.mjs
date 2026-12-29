// "Turn cards" in Study: the figures against a turn solved anew, the averages counted another way, and every sentence against a rule of its own.
// node --test trainer/test/study/turns.test.mjs
import test, { after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import { library } from "../range/flops.mjs";

const { list } = await library();
const at = (f) => import(`../../web/js/${f}.js`);
const [T, C, R, S, G] = await Promise.all(["turns", "cards", "tree", "range-score", "facing"].map(at));
const { figures } = await import("../../turns.mjs");
const { weigh } = await import("../../flop-set.mjs");
const { stopWorkers } = await import("../core/shim.mjs");
after(stopWorkers);
const web = new URL("../../web/data/turns/", import.meta.url), whole = new URL("../../turns-full/", import.meta.url);
const read = (f) => JSON.parse(fs.readFileSync(new URL(`${f}.json`, web)));
const index = read("index");
// Every figure, as the solver's files gave it; the page gets less (digest() and cardFiles()).
const file = { lines: index.lines, pots: Object.fromEntries(Object.keys(index.pots).map((m) => [m, JSON.parse(gunzipSync(fs.readFileSync(new URL(`${m}.json.gz`, whole))))])) };
const sum = (l) => l.reduce((a, b) => a + b, 0);
const pots = Object.keys(file.pots);
const views = pots.flatMap((m) => T.linesOf(file, m).map((l) => ({ m, l })));

test("what a turn card does to a flop", () => {
  const kind = (flop, card) => T.cardKind(C.parse(card)[0], C.parse(flop));
  for (const [flop, card, is] of [
    ["Kd8c5h", "Ac", "over"], ["Kd8c5h", "8d", "pair"], ["Kd8c5h", "7s", "straight"], ["Kd8c5h", "2s", "blank"], ["Kd8c5h", "Qs", "blank"], ["Kd8c5h", "9s", "blank"], ["Kd8c5h", "6s", "straight"], ["JdTc4h", "Qs", "straight"], ["9d8h6h", "Ts", "straight"],
    ["Jh7s4s", "2s", "flush"], ["Jh7s4s", "Js", "flush"], ["Jh7s4s", "Jd", "pair"], ["Jh7s4s", "Kd", "over"], ["AcQd2d", "3s", "blank"], ["AcQd2d", "Ts", "blank"], ["AcQd2d", "Ks", "blank"], ["AcJsTs", "Kd", "straight"], ["AcQd2d", "9s", "blank"], ["Qc8c5c", "2c", "flush"],
    ["8c5s3h", "Ac", "over"], ["6s3c2c", "4h", "straight"], ["9d8h6h", "Jc", "over"],
  ]) assert.equal(kind(flop, card), is, `${flop} ${card}`);
  // A straight card, tried out: two different pairs of ranks or more make a straight with it and had none before.
  const straight = (cs) => { const r = new Set(cs.map(C.rank)); return [-1, ...Array(9).keys()].some((l) => [0, 1, 2, 3, 4].every((i) => r.has(l + i < 0 ? 12 : l + i))); };
  for (const { l } of views) for (const f of l.flops) for (const x of f.list) {
    if (x.kind === "flush" || x.kind === "pair") continue;
    const board = [...f.cards, x.c];
    const ways = new Set(C.COMBOS.filter((h) => h.every((c) => !board.includes(c)) && straight([...h, ...board]) && !straight([...h, ...f.cards])).map((h) => h.map(C.rank).join()));
    const can = ways.size > 1;
    assert.equal(x.kind === "straight", can, `${f.board} ${x.name}`);
  }
});

test("only flops the app has, with all 49 cards, a line only where it is really taken, and honest weights", () => {
  assert.ok(pots.length);
  assert.deepEqual(index.pots, Object.fromEntries(pots.map((m) => [m, Object.keys(file.pots[m]).length])));
  for (const m of pots) {
    assert.deepEqual(Object.values(file.pots[m]).map((x) => x.w), weigh(Object.keys(file.pots[m])).map((w) => Math.round(w * 1e4) / 1e4));
    for (const [flop, x] of Object.entries(file.pots[m])) {
      const own = list.find((y) => y.id === `${m}-${flop}`);
      assert.ok(own, `${m}-${flop}`);
      for (const { key, bet } of file.lines) {
        const [, i, call] = key.split(".").map(Number);
        const real = own.root.mix[0] >= 0.05 && own.reply.mix[i] >= 0.05 && (call === undefined || own.face[`0.${i}`][1] >= 0.05);
        assert.equal(!!x.lines[key], real, `${m} ${flop} ${key}`);
        if (!real) continue;
        assert.equal(bet, i ? Math.round((own.reply.acts[i].to / own.pot) * 100) : 0);
        assert.equal(sum(Object.values(x.lines[key].cards).map((l) => l[0])), 49);
        for (const [c, l] of Object.entries(x.lines[key].cards)) {
          assert.equal(l.length, 14 + 2 * S.KINDS.length);
          assert.ok(Math.abs(sum(l.slice(4, 8)) - 1000) <= 2 && Math.abs(sum(S.KINDS.map((_, k) => l[14 + 2 * k])) - 1000) <= 15, `${flop} ${key} ${c}`);
          // What the hands do adds up to what the range does, but for this: a share of the range (`mix` in tree.js) counts every hand alike, the kinds of hands count one as often as it is dealt
          // against the other range. Worked out for all 29,909 cards of December 2026: that makes up to 3.1 points, rounding and the up to 1% of hands
          // too seldom for the solver to keep up to 0.8. Nothing else is left.
          assert.ok(Math.abs(sum(S.KINDS.map((_, k) => (l[14 + 2 * k] * l[15 + 2 * k]) / 100)) - (1000 - l[4])) < 42 || l[3] > 950, `${flop} ${key} ${c}`);
        }
      }
    }
  }
});

test("the page gets what the figures say, and nothing once a flop has been solved again", async () => {
  const had = globalThis.fetch;
  const asked = [];
  globalThis.fetch = async (u) => { asked.push(path.basename(String(u))); return { ok: fs.existsSync(u), json: async () => JSON.parse(fs.readFileSync(u)) }; };
  // Each share is rounded to a thousandth, so the four of a card add up to 0.998 to 1.002, and here checking is what the three bets leave. The page shows steps of 0.05.
  const near = (a, b, what) => assert.ok(Math.abs(a - b) < 0.0035, `${what}: ${a} ${b}`);
  try {
    for (const m of pots) {
      const now = list.filter((x) => x.match === m);
      const d = await T.load(m, now);
      const ls = T.linesOf(file, m);
      assert.deepEqual(d.lines.map((l) => l.key), ls.map((l) => l.key));
      for (const [i, l] of ls.entries()) {
        const p = d.lines[i];
        assert.equal(p.of, Object.keys(file.pots[m]).length);
        assert.deepEqual(p.flops.map((f) => f.board), l.flops.map((f) => f.board));
        const plain = (k) => k.map((x) => `${x.kind} ${x.id} ${x.more} ${x.same} ${x.n} ${x.up}`);
        assert.deepEqual(plain(p.lessons), plain(T.lessons(l.flops)));
        assert.equal(!!p.all, l.flops.length >= G.FEW.all);
        for (const id of ["", ...T.CARDS.map(([k]) => k)]) {
          const fits = id ? T.isKind(id) : undefined;
          const [a, b] = [p.all && (id ? p.kinds[id] : p.all), p.all && T.average(l.flops, fits)];
          assert.equal(!!a, !!b);
          if (a) { near(a.bet, b.bet, "bet"); near(a.up, b.up, "up"); assert.deepEqual([a.flops, a.cards], [b.flops, b.cards]); a.hands.forEach((h, k) => h.n && near(h.a, b.hands[k].a, h.id)); a.ans.forEach((h, k) => h && near(h.f, b.ans[k].f, "folds")); }
          l.flops.forEach((f, k) => { const [x, y] = [p.flops[k].rows[id], T.cardsOf(f, fits)]; assert.equal(!!x, !!y); if (x) { near(x.bet, y.bet, f.board); assert.equal(x.n, y.n); } });
        }
      }
      for (const board of [d.boards[0], d.boards[Math.floor(d.boards.length / 2)], d.boards.at(-1)]) {
        const cards = await T.cardsFor(d, board);
        for (const l of ls) {
          const f = l.flops.find((x) => x.board === board);
          assert.equal(!!cards[l.key], !!f);
          if (f) f.list.forEach((x, k) => { const y = cards[l.key][k]; assert.deepEqual([y.c, y.kind, y.known], [x.c, x.kind, x.known]); x.mix.forEach((v, n) => near(v, y.mix[n], board)); });
        }
      }
      assert.equal(await T.load(m, now.slice(1).concat({ ...now[0], reply: { ...now[0].reply, ev: now[0].reply.ev + 0.001 } })), Object.keys(file.pots[m]).includes(now[0].id.split("-").at(-1)) ? null : assert.fail("choose another flop"));
      assert.equal(await T.load(m, []), null);
    }
  } finally { globalThis.fetch = had; }
  assert.ok(asked.length === new Set(asked).size, "no file is fetched twice");
});

test("a turn opened in Study shows the same play", async () => {
  // One card of each pot, on a flop of one suit or with few hands, so that it is solved in seconds.
  for (const m of pots) {
    const flop = Object.keys(file.pots[m]).sort((a, b) => new Set(C.parse(a).map(C.suit)).size - new Set(C.parse(b).map(C.suit)).size)[0];
    const line = file.lines.filter(({ key }) => file.pots[m][flop].lines[key]).at(-1).key;
    const [card, l] = Object.entries(file.pots[m][flop].lines[line].cards)[7];
    const v = await (await R.openFlop(`${m}-${flop}`)).node([...line.split(".").map(Number), card, 0]);
    assert.equal(v.source, "live");
    assert.deepEqual(v.acts.map((a) => (a.to ? Math.round((a.to / v.pot) * 100) : 0)), [0, 50, 100, 150]);
    // How often it bets is the same; between two sizes worth the same to 0.2% of the pot the two programs may choose a little differently (2.5 points on 7h6h3h 6c).
    v.mix.forEach((x, i) => assert.ok(Math.abs(x - l[4 + i] / 1000) < (i ? 0.05 : 0.02), `${m} ${flop} ${card}: ${x} ${l[4 + i]}`));
  }
});

test("averages: every flop and card as often as it is dealt, none from too few flops", () => {
  for (const { m, l } of views) for (const id of [null, ...T.CARDS.map(([k]) => k)]) {
    const o = T.average(l.flops, id ? T.isKind(id) : undefined);
    const rows = l.flops.flatMap((f) => { const all = sum(f.list.map((x) => x.w)); return f.list.filter((x) => (!id || x.kind === id) && x.known).map((x) => ({ x, f, w: (f.w * x.w) / all })); });
    const n = new Set(rows.map((r) => r.f)).size;
    if (!o) { assert.ok(n < G.FEW.kind, `${m} ${l.key} ${id}`); continue; }
    assert.ok(n >= G.FEW.kind && o.flops === n);
    // Flop by flop first, then the flops: written out once more.
    let [bet, all] = [0, 0];
    for (const f of l.flops) {
      const mine = rows.filter((r) => r.f === f);
      if (!mine.length) continue;
      const w = sum(mine.map((r) => r.w));
      const seen = sum(mine.map((r) => r.w * (1 - r.x.lead)));
      bet += w * (sum(mine.map((r) => r.w * (1 - r.x.lead) * (1 - r.x.mix[0]))) / seen);
      all += w;
    }
    assert.ok(Math.abs(o.bet - bet / all) < 1e-3, `${m} ${l.key} ${id}: ${o.bet} ${bet / all}`);
    assert.ok(Math.abs(sum(o.mix) - 1) < 0.003);
    for (const a of o.ans) if (a) assert.ok(a.n >= G.FEW.kind && Math.abs(a.f + a.c + a.r - 1) < 1e-9);
    for (const k of o.hands) assert.ok(k.n ? k.n >= G.FEW.kind : k.a === undefined);
  }
});

test("every sentence is true flop by flop", () => {
  let said = 0;
  for (const { m, l } of views) {
    const ls = T.lessons(l.flops);
    if (l.flops.length < G.FEW.all) assert.deepEqual(ls, []);
    const words = T.sentences(ls, { who: "BTN", foe: "BB", again: l.bet > 0 });
    assert.equal(words.length, ls.length);
    words.forEach((w) => assert.ok(w.head && w.text && !/undefined|NaN|null/.test(w.head + w.text), w.text));
    for (const x of ls) {
      said++;
      const flops = l.flops.map((f) => ({ f, a: f.list.filter((y) => y.known && (!x.id || y.kind === x.id)), b: f.list.filter((y) => y.known && x.id && y.kind !== x.id) }));
      if (x.id) {
        const of = { bet: (y) => 1 - y.mix[0], lead: (y) => y.lead, up: (y) => y.eq };
        const plain = (k, key) => sum(k.map((y) => y.w * of[key](y))) / sum(k.map((y) => y.w));
        const both = flops.filter(({ a, b }) => a.length && b.length);
        const same = (key, more) => both.filter(({ a, b }) => plain(a, key) > plain(b, key) === more).length;
        // Plain averages here, without what the big blind does before: one flop may fall the other way for that.
        assert.ok(both.length >= 8 && same(x.kind, x.more) >= T.nearly(both.length) - Math.max(1, 0.05 * both.length), `${m} ${l.key} ${x.kind} ${x.id}`);
        // "Hardly" is said only of what is hardly done.
        if (/hardly/.test(words[ls.indexOf(x)].head)) assert.ok(sum(both.map(({ f, a }) => f.w * plain(a, "lead"))) / sum(both.map(({ f }) => f.w)) < 0.07, words[ls.indexOf(x)].head);
        if (x.up !== null) assert.ok(same("up", x.up) >= T.nearly(both.length) - 1, `${m} ${l.key} ${x.id} equity`);
      } else {
        const over = (f, ids) => { const k = f.list.filter((y) => y.known).flatMap((y) => ids.filter((i) => y.hands[i]).map((i) => [y.w * y.hands[i].w, y.hands[i].a])); return k.length ? sum(k.map(([w, a]) => w * a)) / sum(k.map(([w]) => w)) : null; };
        const [hi, lo] = { made: [["big", "set", "two"], ["mid", "low"]], middle: [["high", "air"], ["mid", "low"]], draws: [["flush", "straight", "gut"], ["high", "air"]] }[x.kind];
        const k = l.flops.map((f) => [over(f, hi), over(f, lo)]).filter(([a, b]) => a !== null && b !== null);
        assert.ok(k.filter(([a, b]) => a > b).length >= T.nearly(k.length) - Math.max(1, 0.05 * k.length) && x.n === k.length, `${m} ${l.key} ${x.kind}`);
      }
    }
  }
  assert.ok(said > 0);
});

test("with the cards dealt out at random hardly anything is said", () => {
  let z = 7;
  const rnd = () => { z = (z * 48271) % 2147483647; return z / 2147483647; };
  let n = 0;
  const TIMES = 40;
  for (let t = 0; t < TIMES; t++) for (const { l } of views) {
    const flops = l.flops.map((f) => { const k = f.list.map((x) => x.kind); for (let i = k.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [k[i], k[j]] = [k[j], k[i]]; } return { ...f, list: f.list.map((x, i) => ({ ...x, kind: k[i] })) }; });
    n += T.lessons(flops).filter((x) => x.id).length;
  }
  // The same for the kinds of hands: on every card each kind bets as often as some other kind does.
  let k = 0;
  for (let t = 0; t < TIMES; t++) for (const { l } of views) {
    const flops = l.flops.map((f) => ({ ...f, list: f.list.map((x) => {
      const ids = Object.keys(x.hands), a = ids.map((i) => x.hands[i].a);
      for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
      return { ...x, hands: Object.fromEntries(ids.map((i, j) => [i, { ...x.hands[i], a: a[j] }])) };
    }) }));
    k += T.lessons(flops).filter((x) => !x.id).length;
  }
  const real = sum(views.map(({ l }) => T.lessons(l.flops).length));
  console.log(`sentences over all ${views.length} views: ${real}; by chance ${(n / TIMES).toFixed(2)} about cards and ${(k / TIMES).toFixed(2)} about hands`);
  assert.ok(n / TIMES < 0.5 && k / TIMES < 0.5);
});

test("a folder without solved turns is refused", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "turns-"));
  try {
    const id = `${pots[0]}-${Object.keys(file.pots[pots[0]])[0]}.bin`;
    fs.copyFileSync(new URL(`../../web/data/flops/${id}`, import.meta.url), path.join(dir, id));
    await assert.rejects(figures(dir), /not solved the way the app does it/);
  } finally {
    fs.rmSync(dir, { recursive: true });
  }
});
