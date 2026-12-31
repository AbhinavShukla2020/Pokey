// "Every turn card" on one flop: the files against the solver's figures, and every sentence counted again. EVERY=n takes one flop in n; TURNS=folder also holds single hands against the solver's own files.
// node --test trainer/test/study/next.test.mjs
import test, { after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { gunzipSync } from "node:zlib";
import { library } from "../range/flops.mjs";

const { list } = await library();
const [N, C, T, S] = await Promise.all(["next-card", "cards", "turns", "range-score"].map((f) => import(`../../web/js/${f}.js`)));
const { stopWorkers } = await import("../core/shim.mjs");
after(stopWorkers);
const web = new URL("../../web/data/next/", import.meta.url);
const read = (f) => JSON.parse(fs.readFileSync(new URL(`${f}.json`, web)));
const index = read("index").pots;
const EVERY = +process.env.EVERY || 6;
const full = Object.fromEntries(Object.keys(index).map((m) => [m, JSON.parse(gunzipSync(fs.readFileSync(new URL(`../../turns-full/${m}.json.gz`, import.meta.url))))]));
const near = (a, b, d, what) => assert.ok(Math.abs(a - b) <= d, `${what}: ${a} and ${b}`);
const avg = (l, f, w = () => 1) => { let [s, n] = [0, 0]; for (const x of l) (s += w(x) * f(x)), (n += w(x)); return s / n; };
const parts = Object.fromEntries(Object.entries(index).map(([m, l]) => [m, Object.assign({}, ...Array.from({ length: Math.ceil(l.length / N.PART) }, (_, i) => read(`${m}-${i + 1}`)))]));
const flops = Object.entries(index).flatMap(([m, l]) => l.map((b) => ({ m, b, x: list.find((y) => y.id === `${m}-${b}`) }))).filter((_, i) => i % EVERY === 0);
const lines = function* () { for (const { m, b, x } of flops) for (const [key, [eq, ...l]] of Object.entries(parts[m][b].lines)) yield { m, b, x, key, flop: C.parse(b), line: { eq: eq / 1000, cards: N.unpack(C.parse(b), l) } }; };

test("every flop with solved turns is there, belongs to the app's own solution and has 49 cards with the solver's figures", () => {
  for (const m of Object.keys(full)) assert.deepEqual([...index[m]].sort(), Object.keys(full[m]).filter((b) => Object.keys(full[m][b].lines).length).sort());
  for (const [m, l] of Object.entries(index)) for (const b of l) assert.equal(parts[m][b].is, N.sealOf(list.find((y) => y.id === `${m}-${b}`)), `${m}-${b}`);
  for (const { m, b, key, line } of lines()) {
    assert.equal(line.cards.length, 49);
    assert.equal(new Set(line.cards.map((o) => o.c)).size, 49);
    for (const [name, l] of Object.entries(full[m][b].lines[key].cards)) {
      const o = line.cards.find((y) => y.c === C.parse(name)[0]);
      near(o.eq, l[2] / 1000, 0.0011, name), near(o.bet, 1 - l[4] / 1000, 0.0021, name), near(o.lead, l[3] / 1000, 0.0011, name);
      assert.equal(o.like, l[0]);
      assert.equal(o.kind, T.cardKind(o.c, C.parse(b)));
    }
  }
});

test("a hand on a card in another suit is the same hand with the suits changed", () => {
  let n = 0;
  for (const { line, flop } of lines()) {
    const like = N.suitsLike(flop);
    if (new Set(like).size === 4) continue;
    for (const a of line.cards) for (const b of line.cards) if (a.c < b.c && C.rank(a.c) === C.rank(b.c) && like[C.suit(a.c)] === like[C.suit(b.c)]) for (let i = n % 7; i < 1326; i += 7) {
      const [s, t] = [C.suit(a.c), C.suit(b.c)];
      const h = C.COMBOS[i].map((c) => (C.suit(c) === s ? c - s + t : C.suit(c) === t ? c - t + s : c));
      assert.equal(a.at(i), b.at(C.combo(...h))), n++;
    }
    if (n > 20000) break;
  }
  assert.ok(n > 1000);
});

test("what is said about both ranges is what the figures show", () => {
  let said = 0;
  for (const { m, b, key, line } of lines()) {
    const id = `${m} ${b} ${key}`;
    const s = N.rangeSays(line, { who: "WHO", foe: "FOE" });
    const best = [], worst = [];
    for (const [k] of T.CARDS) {
      const l = line.cards.filter((o) => o.kind === k);
      if (!l.length) continue;
      const up = avg(l, (o) => o.eq) - line.eq;
      const agree = l.filter((o) => o.eq !== line.eq && (o.eq > line.eq) === (up > 0)).length / l.length;
      if (Math.abs(up) >= 0.015 && agree >= 0.75) (up > 0 ? best : worst).push(k);
    }
    const shown = (side) => s.list.filter((x) => x.side === side).map((x) => x.id);
    assert.equal(shown(1).length, Math.min(2, best.length), id), assert.equal(shown(-1).length, Math.min(2, worst.length), id);
    assert.ok(shown(1).every((k) => best.includes(k)) && shown(-1).every((k) => worst.includes(k)), id);
    assert.equal(/Best for WHO/.test(s.head), best.length > 0, id), assert.equal(/Best for FOE/.test(s.head), worst.length > 0, id);
    for (const x of s.list.filter((y) => y.side)) {
      const [l, o] = [line.cards.filter((y) => y.kind === x.id), line.cards.filter((y) => y.kind !== x.id)];
      const bet = (q) => avg(q.filter((y) => y.lead <= 0.95), (y) => y.bet, (y) => 1 - y.lead);
      const d = bet(l) - bet(o);
      if (/more often there/.test(x.text)) assert.ok(d >= 0.0799, id);
      else if (/less often there/.test(x.text)) assert.ok(d <= -0.0799, id);
      else if (/about as often/.test(x.text)) assert.ok(Math.abs(d) < 0.0801, id);
      const me = x.side > 0 ? 0 : 1;
      for (const [w, f] of [["two pair", "strong"], ["top pair", "pairs"]]) for (const [q, seat] of ["WHO", "FOE"].entries()) {
        const gain = (p) => avg(l, (y) => y[f][p]) - avg(o, (y) => y[f][p]);
        if (x.text.includes(`${seat} has ${w} or better more often`)) assert.ok(q === me && gain(q) > 0.0099 && gain(q) > gain(1 - q), id);
        if (x.text.includes(`${seat} has ${w} or better less often`)) assert.ok(q !== me && gain(q) < -0.0099 && gain(q) < gain(1 - q), id);
      }
      if (/stays ahead/.test(x.text)) assert.ok(line.eq > 0.5 && avg(l, (y) => y.eq) > 0.5, id);
      said++;
    }
    assert.equal(s.list.some((x) => x.id === "lead"), line.cards.some((y) => y.lead >= 0.2), id);
  }
  assert.ok(said > flops.length / 2, `${said}`);
});

test("what is said about one hand is what it does", () => {
  let said = 0;
  let turn = 0;
  for (const { m, b, key, line, flop } of lines()) {
    turn++;
    for (let i = turn % 29; i < 1326; i += 29) {
      const id = `${m} ${b} ${key} ${C.names(C.COMBOS[i])}`;
      // Shares made up, one for each card: the sentences have to follow them.
      const share = new Map(line.cards.map((o) => [o.c, ((o.c * 37 + i) % 100) / 100]));
      const h = N.handOn(line, i, flop, { who: "WHO", foe: "FOE", share, before: 0.5 });
      const own = line.cards.filter((o) => o.lead <= 0.95 && o.at(i) !== null);
      if (!h) { assert.equal(own.length, 0, id); continue; }
      const [bets, checks] = [own.filter((o) => o.at(i) > 0.64).map((o) => o.c), own.filter((o) => o.at(i) < 0.36).map((o) => o.c)];
      assert.deepEqual(h.n, { bet: bets.length, check: checks.length, both: own.length - bets.length - checks.length }, id);
      if (h.usual !== "both") assert.ok(h.n[h.usual] >= own.length / 2, id);
      const up = (l) => [...l].sort((x, y) => x - y);
      const listed = (p) => up(h.changes.filter((g) => g.play === p).flatMap((g) => g.cards.map((o) => o.x.c)));
      assert.deepEqual(listed("bet"), h.usual === "bet" ? [] : up(bets), id), assert.deepEqual(listed("check"), h.usual === "check" ? [] : up(checks), id);
      for (const g of h.changes) {
        const s = avg(g.cards, (o) => share.get(o.x.c));
        assert.equal(/wins more often/.test(g.text), s - 0.5 >= 0.04, id), assert.equal(/wins less often/.test(g.text), s - 0.5 <= -0.04, id);
        if (/bluff/.test(g.text)) assert.ok(g.play === "bet" && s <= 0.4, id);
        if (/for value/.test(g.text)) assert.ok(g.play === "bet" && s >= 0.6, id);
        for (const o of g.cards) {
          const now = C.read(C.COMBOS[i], [...flop, o.x.c]);
          if (g.id === "big") assert.ok(now.group >= 6, id);
          if (g.id === "flush") assert.ok(now.cat !== "flush" && [0, 1, 2, 3].some((q) => [...flop, o.x.c].filter((c) => C.suit(c) === q).length > 2), id);
          if (g.id === "passed") assert.ok(C.rank(o.x.c) > Math.max(...flop.map(C.rank)) && now.group < 4, id);
          if (g.id === "counted") assert.ok(C.read(C.COMBOS[i], flop).group === 5 && now.group < 5, id);
          if (g.id === "draw") assert.ok(now.draws.some((q) => /^(flush|straight) draw$/.test(q.k)), id);
          if (g.id === "top") assert.ok(now.cat === "top pair", `${id} ${C.name(o.x.c)}`);
        }
        said++;
      }
    }
  }
  assert.ok(said > 100, `${said}`);
});

test("single hands against the solver's own files", { skip: !process.env.TURNS }, async () => {
  const { solved } = await import("../../turns.mjs");
  const { Tree } = await import("../../web/js/tree.js");
  const by = new Map(list.map((x) => [x.id, x]));
  let n = 0;
  const all = [...lines()];
  for (const { m, b, key, line } of all.filter((_, i) => i % Math.ceil(all.length / 12) === 0)) {
    const f = solved(process.env.TURNS, `${m}-${b}.bin`, by).b;
    const t = new Tree(f.buffer.slice(f.byteOffset, f.byteOffset + f.length));
    for (const o of line.cards.filter((y) => C.suit(y.c) === N.suitsLike(C.parse(b))[C.suit(y.c)]).filter((_, i) => i % 6 === 0)) {
      const v = await t.node([...key.split(".").map(Number), C.name(o.c), 0]);
      const w = S.dealt(v);
      for (let k = 0; k < 169; k++) for (const g of N.groupsOf(k, v.board)) {
        const l = g.combos.filter((c) => v.at(c) && w[c] > 0);
        for (const c of g.combos) if (!l.length) assert.equal(o.at(c), null); else near(o.at(c), avg(l, (y) => 1 - v.at(y).freq[0], (y) => w[y]), 0.0715, `${m} ${b} ${key} ${C.name(o.c)} ${C.names(C.COMBOS[c])}`), n++;
      }
    }
  }
  assert.ok(n > 1000);
});
