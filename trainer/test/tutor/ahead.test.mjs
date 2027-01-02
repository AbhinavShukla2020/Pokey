// The rest of a hand, one thing changed, and one opponent against more: every figure the tutor gives is worked out here a second
// time. Cards are solved again by the app's ordinary solver (tree.js), which shares nothing with runout-solver.js but the engine.
// ahead-ledger.json lists every kind of sentence these cards can say; one that is not in it fails, so nothing new goes unchecked.
import "../core/late-on.mjs"; // looks at kinds of spots that are closed for players now (trust.js), for itself
import test, { after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { fileURLToPath } from "node:url";

process.env.FLOPS = fileURLToPath(new URL("./claims/", import.meta.url));
const { sample, show } = await import("./claims.mjs");
const { cards: C, drills, engine, load, model, stop } = await import("./app.mjs");
const A = await load("tutor-ahead.js");
const W = await load("tutor-whatif.js");
const V = await load("tutor-versus.js");
const F = await load("tutor-ahead-facts.js");
const { cardSay } = await load("tutor-ahead-card.js");
const { Tree } = await load("tree.js");
const M = await load("multiway-lib.js");
const { strength } = await load("dealer.js");
// The spots are looked for before the first test begins, and node then counts the file as over too early for this alone, so the workers
// are not stopped before that search is done: the last test stops them as well.
let found = false;
after(() => found && stop());

const LEDGER = JSON.parse(fs.readFileSync(new URL("./ahead-ledger.json", import.meta.url)));
const sum = (l) => l.reduce((a, b) => a + b, 0);
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} against ${b}`);
const figs = (t) => [...t.matchAll(/(under )?(\d+(?:\.\d+)?)%/g)].map((m) => (m[1] ? 0.005 : m[2] / 100));
const hand = (d) => d.hero.cards.map(C.name).join("");
const has = (c, cs) => C.COMBOS[c].some((x) => cs.includes(x));

/* ---------- words for a set of cards, read back ---------- */

const RANK = { two: 0, three: 1, four: 2, five: 3, six: 4, seven: 5, eight: 6, nine: 7, ten: 8, jack: 9, queen: 10, king: 11, ace: 12 };
const SUIT = { club: 0, diamond: 1, heart: 2, spade: 3 };
/** The cards some words name, out of those that can come: {cards, more: how many are only counted}. */
function readWords(text, deck) {
  if (text === "any card") return { cards: new Set(deck), more: 0 };
  const every = /^any card except (?!any )(.*)$/.exec(text);
  const t = every ? every[1] : text;
  const others = /,? and (\d+) others$/.exec(t);
  const u = others ? t.slice(0, others.index) : t;
  const but = /(?:, but| that is) no (club|diamond|heart|spade)$/.exec(u);
  const out = new Set();
  let more = others ? +others[1] : 0;
  let any = false;
  const not = [];
  const plain = u.replace(/ \(not ([^)]*)\)/g, (_, l) => (not.push(...l.split(" or ").map((x) => deck.find((c) => `the ${C.pretty(c)}` === x) ?? assert.fail(`no such card: ${x}`))), ""));
  for (const part of plain.replace(/(?:, but| that is) no \w+$/, "").split(/, | or (?!higher|lower)/)) {
    const p = part.trim();
    let m;
    if (/^any /.test(p) || (every && SUIT[p.replace("a ", "")] !== undefined) || (any && SUIT[p] !== undefined)) (any = true), deck.filter((c) => C.suit(c) === SUIT[p.replace(/^(any|a) /, "")]).forEach((c) => out.add(c));
    else if ((m = /^the (.+)$/.exec(p))) out.add(deck.find((c) => C.pretty(c) === m[1]) ?? assert.fail(`no such card: ${p}`));
    else if ((m = /^(\d+) single cards$/.exec(p))) more += +m[1];
    else {
      m = /^an? (\w+)(?: (or higher|or lower)| up to an? (\w+))?$/.exec(p) || assert.fail(`cannot read: ${p}`);
      const [lo, hi] = [m[2] === "or lower" ? 0 : RANK[m[1]], m[2] === "or higher" ? 12 : m[3] ? RANK[m[3]] : RANK[m[1]]];
      assert.ok(hi !== undefined && lo !== undefined, p);
      deck.filter((c) => C.rank(c) >= lo && C.rank(c) <= hi && !(but && C.suit(c) === SUIT[but[1]])).forEach((c) => out.add(c));
    }
  }
  not.forEach((c) => out.delete(c));
  return every ? { cards: new Set(deck.filter((c) => !out.has(c))), more: -more } : { cards: out, more };
}
const same = (words, list, deck, what) => {
  const r = readWords(words, deck);
  const want = new Set(list);
  if (r.more >= 0) assert.ok([...r.cards].every((c) => want.has(c)), `${what}: "${words}" names a card that is not one`);
  else assert.ok([...want].every((c) => r.cards.has(c)), `${what}: "${words}"`);
  assert.equal(r.cards.size + r.more, want.size, `${what}: "${words}"`);
};

test("words for cards name exactly those cards", () => {
  let x = 5;
  const rnd = () => (x = (x * 16807) % 2147483647) / 2147483647;
  for (let go = 0; go < 400; go++) {
    const dead = new Set(Array.from({ length: 5 }, () => Math.floor(rnd() * 52)));
    const deck = Array.from({ length: 52 }, (_, c) => c).filter((c) => !dead.has(c));
    const [s, lo, hi, no] = [Math.floor(rnd() * 6), Math.floor(rnd() * 13), Math.floor(rnd() * 13), Math.floor(rnd() * 8)];
    const list = deck.filter((c) => (C.suit(c) === s || (C.rank(c) >= lo && C.rank(c) <= hi) || rnd() < 0.04) && C.suit(c) !== no);
    if (list.length) same(A.cardWords(list, deck), list, deck, "made up");
  }
});

test("a suit but for one card is said as such, and most of the deck by what is left out", () => {
  const [k, deck] = [(t) => C.parse(t), (t) => Array.from({ length: 52 }, (_, c) => c).filter((c) => !C.parse(t).includes(c))];
  const set = deck("3s3cQs7d3d"); // a set on two diamonds: the flush hurts, but the queen of diamonds makes a full house
  assert.equal(A.cardWords(set.filter((c) => C.suit(c) === 1 && c !== k("Qd")[0]), set), "any diamond (not the Q♦)");
  const oesd = deck("6c4cTs8c7d");
  assert.equal(A.cardWords(oesd.filter((c) => C.suit(c) !== 0 && ![2, 3, 7].includes(C.rank(c))), oesd), "any card except a club, a nine, a five or a four");
});

/* ---------- which spots ---------- */

const spots = [];
{
  const seen = new Set();
  for await (const { d } of sample(process.env.FLOPS, 1)) {
    const k = `${d.key}|${model.mainOf(d)}`;
    if (d.street > 2 || seen.has(k) || !A.aheadOf(d)) continue;
    seen.add(k);
    spots.push(d);
  }
  found = true;
}
/** The spot after the solver's action and a call, walked by hand in the stored tree: {board, pot, stacks, ranges}. */
async function rest(d) {
  const i = model.mainOf(d);
  let [v, j] = [d.view, i];
  if (v.next(i) === "node") {
    v = await d.tree.node([...d.steps, i]);
    j = v.acts.findIndex((a) => a.t === (model.isAggro(d.acts[i]) ? "c" : "x"));
  }
  const m = v.after(j);
  const put = Math.min(...m.bets);
  return { me: d.view.player, pot: m.pot - sum(m.bets.map((b) => b - put)), stacks: m.stacks.map((s, p) => s + m.bets[p] - put), ranges: v.reachAfter(j) };
}

/* ---------- the plan ---------- */

const said = [];
const plans = [];
test("the chance to win on every card is the engine's, against the hands that go on", async () => {
  assert.ok(spots.length > 12, `${spots.length} spots`);
  let n = 0;
  for (const d of spots) {
    const a = A.aheadOf(d);
    if (!(await a.chances())) continue;
    n++;
    const r = await rest(d);
    const deck = Array.from({ length: 52 }, (_, c) => c).filter((c) => !d.board.includes(c) && !d.hero.cards.includes(c));
    assert.deepEqual([...a.deck].sort(), [...deck].sort());
    const eq = async (board) => {
      const b = [];
      const top = Math.max(...r.ranges[1 - r.me]); // weights count against the commonest hand
      r.ranges[1 - r.me].forEach((x, c) => ((w) => w > 0.002 && !has(c, board) && !has(c, d.hero.cards) && b.push([c, w]))(x / top));
      return (await engine.equity({ a: [[C.combo(...d.hero.cards), 1]], b, board: board.map(C.name).join("") })).equity;
    };
    near(a.now, await eq(d.board), 0.015, show(d));
    for (const c of [deck[3], deck[17], deck[30]]) near(a.at(c).eq, await eq([...d.board, c]), 0.012, `${show(d)} ${C.name(c)}`);
    const lines = a.lines();
    said.push(...lines.map((l) => l.text));
    assert.ok(!lines.some((l) => ["plan", "streets", "bets", "facing"].includes(l.id)), "nothing is said about bets before the cards are solved");
    const by = (id) => lines.find((l) => l.id === id)?.text;
    const [g, b] = [deck.filter((c) => a.at(c).d >= A.MOVES), deck.filter((c) => a.at(c).d <= -A.MOVES)];
    assert.equal(!!by("good"), g.length > 0);
    assert.equal(!!by("bad"), b.length > 0);
    if (g.length) same(/cards: (.*)\.$/.exec(by("good"))[1], g, deck, show(d));
    if (b.length) same(/cards: (.*)\.$/.exec(by("bad"))[1], b, deck, show(d));
    const flat = /^The other (\d+)/.exec(by("flat") || "");
    if (flat) assert.equal(+flat[1], deck.length - g.length - b.length);
  }
  assert.ok(n > 8, `${n} with something to plan`);
});

/** One hand on one card, by the ordinary solver: the turn, and for `rivers` every river after a bet and a call. */
async function byTree(d, card, { rivers }) {
  const r = await rest(d);
  const board = [...d.board, card];
  const tree = new Tree({ ranges: r.ranges.map((x) => x.map((w, c) => (has(c, [card]) ? 0 : w))), board, pot: r.pot, stacks: r.stacks, rake: d.tree.rake, sizes: d.tree.sizes, fine: { target: 0.012, maxMs: 30000 } });
  const c = C.combo(...d.hero.cards);
  const open = async (at) => {
    const v = await tree.node(at);
    const x = v.player === r.me ? at : [...at, v.acts.findIndex((a) => a.t === "x")];
    return [await tree.node(x), x];
  };
  const [v, at] = await open([]);
  const h = v.at(c);
  const bet = sum(h.freq.filter((_, i) => model.isAggro(v.acts[i])));
  let river = null;
  if (rivers && bet > 0.3) {
    const j = v.acts.map((_, i) => i).filter((i) => model.isAggro(v.acts[i])).sort((x, y) => h.freq[y] - h.freq[x])[0];
    const n = await tree.node([...at, j]);
    const call = n.acts.findIndex((a) => a.t === "c");
    if (n.next(call) === "card") {
      const l = [];
      for (const k of tree.deck(board).filter((k) => !d.hero.cards.includes(k))) {
        const [w] = await open([...at, j, call, C.name(k)]);
        const q = w.at(c);
        if (q) l.push(sum(q.freq.filter((_, i) => model.isAggro(w.acts[i]))));
      }
      river = sum(l) / l.length;
    }
  }
  return { bet, river, view: v };
}

test("what is done on a card is what the ordinary solver does there", async () => {
  // A few whole plans. Two solutions of one card may differ for a hand that is close, so single cards get some room and the average little.
  const l = [];
  for (const d of spots) if (l.length < 4 && d.street === 1 && !l.some((x) => x.key === d.key)) {
    const a = A.aheadOf(d);
    if (!(await a.chances())) continue;
    l.push(d);
    assert.ok(await a.solve({ waited: true }), `${show(d)} ${a.error}`);
    plans.push([d, a]);
    const deck = a.deck.filter((c) => a.at(c).own && !a.at(c).own.none);
    const some = deck.filter((_, i) => i % 6 === 1);
    let off = 0;
    for (const [i, c] of some.entries()) {
      const t = await byTree(d, c, { rivers: i === 2 });
      off += Math.abs(t.bet - a.at(c).own.bet) / some.length;
      if (t.river !== null && a.at(c).own.afterBet) near(a.at(c).own.afterBet.bet, t.river, 0.22, `${show(d)}, rivers after ${C.name(c)}`);
    }
    assert.ok(off < 0.09, `${show(d)}: bets on a card are ${off.toFixed(3)} off on average`);
  }
  assert.ok(plans.length > 2);
});

test("each sentence of a plan holds for the cards under it", async () => {
  // A turn as well, where the rivers are the cards to come.
  for (const d of spots) if (d.street === 2 && plans.filter(([x]) => x.street === 2).length < 3) {
    const a = A.aheadOf(d);
    if ((await a.chances()) && (await a.solve({ waited: true }))) plans.push([d, a]);
  }
  assert.ok(plans.some(([d]) => d.street === 2));
  for (const [d, a] of plans) {
    const lines = a.lines();
    said.push(...lines.map((l) => l.text), ...a.deck.map((c) => cardSay(a, c)), A.aheadExact(a));
    const by = (id) => lines.find((l) => l.id === id)?.text;
    const r = await rest(d);
    // Every card as often as it comes: the opponent holds it in some of their hands.
    const least = 0.002 * Math.max(...r.ranges[1 - r.me]);
    const w = (c) => { let t = 0; r.ranges[1 - r.me].forEach((x, k) => x > least && !has(k, [c, ...d.hero.cards]) && !has(k, d.board) && (t += x)); return t; };
    const l = a.deck.filter((c) => !a.at(c).own.none).map((c) => ({ c, w: w(c), ...a.at(c).own }));
    const mean = (f) => sum(l.map((x) => x.w * f(x))) / sum(l.map((x) => x.w));
    const first = mean((x) => x.bet);
    const more = mean((x) => x.bet * (1 + (x.afterBet?.bet || 0)) + (1 - x.bet) * (x.afterCheck?.bet || 0));
    const s = a.sums();
    near(s.first, first, 0.004, "first");
    near(s.more, more, 0.006, "more");
    const val = mean((x) => x.bet * ((x.value ? 1 : 0) + (x.afterBet ? x.afterBet.bet * x.afterBet.value : 0)) + (1 - x.bet) * (x.afterCheck ? x.afterCheck.bet * x.afterCheck.value : 0));
    if (more > 0.05) near(s.value, val / more, 0.02, "share for value");
    const plan = by("plan");
    if (/for value/.test(plan)) assert.ok(/partly/.test(plan) ? s.value > 0.3 && s.value < 0.7 : s.value >= 0.7, plan);
    if (/, mostly to make them fold/.test(plan)) assert.ok(s.value <= 0.3, plan);
    if (d.street === 1) {
      const n = /two more/.test(plan) ? [1.5, 9] : /one more/.test(plan) ? [0.8, 1.5] : /once more on some/.test(plan) ? [0.35, 0.8] : [0, 0.35];
      assert.ok(more >= n[0] - 0.01 && more <= n[1] + 0.01, `${plan} ${more}`);
      if (by("streets")) near(+/hand ([\d.]+) more/.exec(by("streets"))[1], more, 0.06, by("streets"));
      if (/^Check from here/.test(plan) && s.stays !== null) assert.ok(/mostly go on/.test(plan) ? s.stays >= 0.65 : /mostly fold/.test(plan) ? s.stays <= 0.35 : s.stays > 0.35 && s.stays < 0.65, plan);
    } else if (by("streets")) near(figs(by("streets"))[0], first, 0.006, by("streets"));
    const m = /on (\d+) of (\d+) cards: (.*)\.$/.exec(by("bets") || "");
    if (m) {
      const on = l.filter((x) => x.bet >= 0.5).map((x) => x.c);
      assert.deepEqual([+m[1], +m[2]], [on.length, a.deck.length]);
      same(m[3], on, a.deck, show(d));
    }
    const f = by("facing");
    if (f) {
      const q = l.filter((x) => x.facing);
      const often = sum(q.map((x) => x.w * x.facing.often));
      near(figs(f)[0], sum(q.map((x) => x.w * x.facing.often * (1 - x.facing.fold))) / often, 0.006, f);
      const on = /mostly on (.*)\.$/.exec(f);
      const out = /mostly folds on (.*)\.$/.exec(f);
      if (on) same(on[1], q.filter((x) => x.facing.fold < 0.5).map((x) => x.c), a.deck, show(d));
      if (out) same(out[1], q.filter((x) => x.facing.fold >= 0.5).map((x) => x.c), a.deck, show(d));
    }
    // One card at a time.
    for (const c of a.deck.filter((_, i) => i % 5 === 0)) {
      const t = cardSay(a, c);
      const x = a.at(c);
      near(figs(t)[0], x.eq, 0.006, t);
      if (/The solver bets/.test(t)) near(+/bets (\d+)% of the time/.exec(t)[1] / 100, x.own.bet, 0.006, t);
      if (/After a call/.test(t)) near(+/bets (\d+)% of rivers/.exec(t)[1] / 100, x.own.afterBet.bet, 0.006, t);
      if (/Facing a bet/.test(t)) near(+/folds (\d+)%\.$/.exec(t)[1] / 100, x.own.facing.fold, 0.006, t);
    }
    near(figs(A.aheadExact(a))[0], Math.max(...l.map((x) => x.exploit)), 0.0006, "how exact");
  }
});

test("a bet for value is one that worse hands call", async () => {
  let n = 0;
  for (const [d, a] of plans) if (d.street === 2) for (const c of a.deck) {
    const o = a.at(c).own;
    if (o.none || o.value === null || o.bet < 0.3 || n > 14) continue;
    const t = await byTree(d, c, {});
    const v = t.view;
    const h = v.at(C.combo(...d.hero.cards));
    const j = v.acts.map((_, i) => i).filter((i) => model.isAggro(v.acts[i])).sort((x, y) => h.freq[y] - h.freq[x])[0];
    const foe = 1 - v.player;
    const tree = t.view;
    assert.ok(tree.next(j) === "node");
    n++;
    // The hands that do not fold, counted from a fresh solution. Near one half either word is fair.
    const pow = strength([...d.hero.cards, ...d.board, c]);
    const all = [...v.reach[foe]].map((w, k) => [k, w]).filter(([k, w]) => w > 0 && !has(k, [...d.hero.cards, ...d.board, c]));
    const beaten = sum(all.map(([k, w]) => w * (pow > strength([...C.COMBOS[k], ...d.board, c]) ? 1 : 0))) / sum(all.map(([, w]) => w));
    // Better hands call more often than worse ones, so a bet for value beats at least half of everything.
    if (o.value) assert.ok(beaten > 0.45, `${show(d)} ${C.name(c)} ${beaten}`);
  }
  assert.ok(n > 3, String(n));
});

/* ---------- one thing changed ---------- */

test("one thing changed: both sides are the solver's, and only one thing differs", async () => {
  const kinds = {};
  for (const d of spots.filter((_, i) => i % 2 === 0)) for (const { id } of await W.offers(d)) {
    if ((kinds[id] || 0) > (["seat", "stack"].includes(id) ? 2 : 7)) continue;
    const x = await W.change(d, id).catch((e) => (e.constructor.name === "Gone" ? null : assert.fail(e.stack)));
    if (!x) continue;
    kinds[id] = (kinds[id] || 0) + 1;
    const [a, b] = x.sides;
    said.push(x.words, x.verdict, x.exact, ...(x.moved ? [x.moved.text] : []));
    assert.deepEqual(a.freq, d.freq);
    const [r0, r1] = [d.hero.cards, b.cards].map((l) => [...l].sort((p, q) => q - p));
    if (id === "kicker") {
      assert.equal(r1.filter((c) => r0.includes(c)).length, 1, x.words);
      const [p, q] = [r0.find((c) => !r1.includes(c)), r1.find((c) => !r0.includes(c))];
      assert.equal(C.suit(p), C.suit(q));
      assert.equal(x.words, `${C.pretty(p)} becomes ${C.pretty(q)}.`);
      assert.equal(C.read(r0, d.board).cat, C.read(r1, d.board).cat);
    } else if (id === "suit") assert.deepEqual(r1.map(C.rank), r0.map(C.rank));
    else assert.deepEqual(r1, r0);
    if (id === "kicker" || id === "suit") d.view.at(C.combo(...b.cards)).freq.forEach((f, i) => near(f, b.freq[i], 1e-9, "stored"));
    if (id === "size") {
      const up = await d.tree.node(d.steps.slice(0, -1));
      const to = +/to ([\d.]+) bb instead/.exec(x.words)?.[1] || up.acts.find((y) => y.allin)?.to;
      const i = up.acts.findIndex((y) => Math.abs((y.to || 0) - to) < 0.06);
      const v = await d.tree.node([...d.steps.slice(0, -1), i]);
      v.at(C.combo(...d.hero.cards)).freq.forEach((f, k) => near(f, b.freq[k], 1e-9, x.words));
    }
    if (id === "seat") {
      assert.equal(b.d.view.player, 1 - d.view.player);
      near(b.pot, d.pot, 0.02 * d.pot + (d.toCall > 0 ? 0.4 * d.pot : 0), "pot");
    }
    if (id === "stack") {
      const was = d.view.stacks[d.view.player] + (d.view.bets[d.view.player] || 0);
      const is = b.d.view.stacks[b.d.view.player] + (b.d.view.bets[b.d.view.player] || 0);
      assert.ok([0.5, 2].some((t) => Math.abs(is - t * was) < 0.02), `${was} ${is}`);
    }
    // The figures in the verdict are those of the two mixes.
    const by = (s) => s.acts.reduce((o, y, i) => ((o[model.isAggro(y) ? "up" : y.t] = (o[model.isAggro(y) ? "up" : y.t] || 0) + s.freq[i]), o), {});
    const top = (o) => Object.entries(o).sort((p, q) => q[1] - p[1])[0];
    const [m, n] = [by(a), by(b)];
    const f = figs(x.verdict);
    near(f[0], top(m)[1], 0.006, x.verdict);
    near(f[1], top(m)[0] === top(n)[0] ? n[top(m)[0]] : top(n)[1], 0.006, x.verdict);
    assert.equal(/answer changes|worth about the same each/.test(x.verdict), top(m)[0] !== top(n)[0], x.verdict);
    assert.ok(!(/answer changes/.test(x.verdict) && /about the same/.test(x.verdict)), x.verdict);
    // And the measured rows, by the engine once more.
    for (const s of x.sides) {
      const v = s.d.view;
      const foe = [...v.reach[1 - v.player]].map((w, c, l) => [c, w / Math.max(...l)]).filter(([c, w]) => w > 0.002 && !has(c, [...s.cards, ...s.board]));
      const eq = s.rows.find((y) => y.id === "equity");
      near(eq.x, (await engine.equity({ a: [[C.combo(...s.cards), 1]], b: foe, board: s.board.map(C.name).join("") })).equity, 0.012, "chance to win");
      assert.equal(eq.text, `${Math.round(eq.x * 100)}%`);
      const spr = s.rows.find((y) => y.id === "spr");
      near(+spr.text, Math.min(...v.stacks) / s.pot, 0.051, "stack to pot");
    }
  }
  for (const k of ["kicker", "suit", "size", "seat", "stack"]) assert.ok(kinds[k] > 1, `${k}: ${kinds[k]}`);
});

/* ---------- more opponents ---------- */

const many = [["mw|btn-sb-bb-9s8s6d|0.0.0", "AhTh"], ["mw|btn-sb-bb-Kd8c5h|0.0.0", "KhTh"], ["mw|co-btn-bb-Kd8c5h|0.0", "AsKh"], ["mw|utg-btn-bb-Kd8c5h|0.0", "AsKh"], ["mw|limp4-Kd8c5h|0.0.0.1", "Ac8s"], ["mw|limp3-Kd8c5h|0", "Kh9h"]];
const crowd = async () => (await Promise.all(many.map(([k, c]) => drills.replay({ k, c: C.parse(c) }).catch(() => null)))).filter(Boolean);
test("one opponent against more: shares counted again from the two stored pots, and the pot is named when it is another one", async () => {
  const l = await crowd();
  assert.ok(l.length > 4);
  for (const d of l) {
    const v = await V.versus(d);
    said.push(...v.lines.map((x) => x.text), v.exact, ...(v.note ? [v.note] : []));
    assert.equal(!v.note, v.own);
    assert.doesNotMatch(v.note, /flop figures/, "the player is on the flop");
    if (!v.own) {
      const river = await V.versus({ ...d, street: 3 });
      assert.match(river.note, /These are flop figures, and you are on the river\.$/);
      said.push(river.note);
    }
    if (v.own) assert.equal(v.places.many, d.multi.node);
    assert.equal(v.places.one.name, v.places.many.name);
    assert.deepEqual(v.places.one.from.cards, v.places.many.from.cards);
    assert.equal(v.places.one.live.length, 2);
    assert.match(v.exact, /rough/);
    const cut = (n, ok, act) => {
      let [x, y] = [0, 0];
      for (const [c, h] of n.hands) {
        const w = n.reach[n.p][c];
        if (w < 0.002 || !ok(c, n)) continue;
        y += w;
        x += w * sum(h.freq.filter((_, i) => act(n.acts[i])));
      }
      return x / y;
    };
    const { one, many } = v.places;
    const act = v.facing ? (a) => a.t === "f" : model.isAggro;
    const line = (id) => v.lines.find((x) => x.id === id)?.text;
    const head = figs(line(v.facing ? "fold" : "bet"));
    near(head[0], cut(many, () => true, act), 0.006, "more players");
    near(head[1], cut(one, () => true, act), 0.006, "one");
    if (line("bluff")) {
      const air = (c, n) => M.kindOf(c, n.board) === "air";
      const f = figs(line("bluff"));
      near(f[0], cut(many, air, act), 0.006, line("bluff"));
      near(f[1], cut(one, air, act), 0.006, line("bluff"));
      assert.equal(/fewer bluffs/.test(line("bluff")), cut(many, air, act) < cut(one, air, act) - 0.03);
    }
    if (line("strong")) {
      const good = (n) => {
        let [x, y] = [0, 0];
        for (const [c, h] of n.hands) {
          const w = n.reach[n.p][c] * sum(h.freq.filter((_, i) => model.isAggro(n.acts[i])));
          y += w;
          if (["strong", "top"].includes(M.kindOf(c, n.board))) x += w;
        }
        return x / y;
      };
      near(figs(line("strong"))[0], good(many), 0.006, line("strong"));
      near(figs(line("strong"))[1], good(one), 0.006, line("strong"));
    }
    for (const x of v.draws) {
      // A straight draw has eight cards or so that help, a gutshot four: counted by dealing the next card.
      for (const [n, want] of [[one, x.one], [many, x.many]]) {
        let [t, y] = [0, 0];
        for (const [c, h] of n.hands) {
          const w = n.reach[n.p][c];
          if (w <= 0.002 || h.eq === null) continue;
          const cs = C.COMBOS[c];
          const r = C.read(cs, n.board);
          if (r.group >= 2) continue;
          const fd = [0, 1, 2, 3].find((s) => [...cs, ...n.board].filter((k) => C.suit(k) === s).length === 4 && cs.some((k) => C.suit(k) === s));
          const best = fd === undefined ? null : Math.max(...Array.from({ length: 13 }, (_, k) => k).filter((k) => !n.board.includes(k * 4 + fd)));
          const kind = fd !== undefined ? (cs.some((k) => C.suit(k) === fd && C.rank(k) === best) ? "nut" : "flush") : r.draws.some((q) => q.k === "straight draw") ? "open" : r.draws.some((q) => q.k === "gutshot") ? "gut" : null;
          if (kind !== x.id) continue;
          y += w;
          t += w * h.eq;
        }
        near(want, t / y, 0.003, x.label);
      }
      assert.ok(line("draws").includes(`${x.label} ${Math.round(x.many * 100)}% instead of ${Math.round(x.one * 100)}%`), line("draws"));
    }
    if (line("worst")) assert.ok(line("worst").includes(v.draws.reduce((p, q) => (q.kept < p.kept ? q : p)).label));
  }
});

test("where the solution is in doubt there is neither a plan nor a change to try", async () => {
  assert.ok(spots.length);
  for (const d of spots) {
    if (model.doubtful(d, model.mainOf(d))) assert.deepEqual(await W.offers(d), []);
    assert.deepEqual(await W.offers({ ...d, rough: true }), []);
    assert.equal(A.aheadOf({ ...d, rough: true }), null);
    const bad = { ...d, ev: d.ev.map((v, i) => (i === model.mainOf(d) ? v - 5 * d.pot : v)) }; // the solver's own choice is worth less than another
    assert.ok(model.doubtful(bad, model.mainOf(bad)));
    assert.deepEqual(await W.offers(bad), []);
    assert.equal(A.aheadOf(bad), null);
  }
});

test("a flop dealt in other suits finds the same hand in the stored pot", async () => {
  const orders = [0, 1, 2, 3].flatMap((a) => [0, 1, 2, 3].flatMap((b) => [0, 1, 2, 3].map((c) => [a, b, c, 6 - a - b - c]))).filter((l) => new Set(l).size === 4);
  assert.equal(orders.length, 24);
  const turn = (l, o) => l.map((c) => (c & ~3) | o[c & 3]);
  // What a hand is on a board, whatever its suits are called: ranks, what it has made, its draws, how many of each suit it shares.
  const is = (h, b) => { const r = C.read(h, b); return JSON.stringify([h.map(C.rank), r.cat, r.draws.map((x) => x.k), h.map((c) => b.filter((x) => C.suit(x) === C.suit(c)).map(C.rank)), C.suit(h[0]) === C.suit(h[1])]); };
  let n = 0;
  for (const x of (await M.multiIndex()).filter((y) => y.solo)) {
    const pot = await M.openPot(x.id);
    const v = pot.node(0);
    for (const o of orders) for (const h of [...v.hands.keys()].filter((c) => v.reach[v.p][c] > 0.01).slice(0, 400).filter((_, i) => i % 7 === 0)) {
      const own = [...C.COMBOS[h]];
      const mine = W.cardsIn(pot, { board: turn(pot.cards, o), hero: { cards: turn(own, o) } });
      assert.ok(!mine.some((c) => pot.cards.includes(c)));
      assert.equal(is(mine, pot.cards), is(own, pot.cards));
      n++;
    }
    assert.equal(W.cardsIn(pot, { board: C.parse("2c2d2h"), hero: { cards: C.parse("AsKs") } }), null, "another flop");
  }
  assert.ok(n > 1000, String(n));
});

test("with more players the plan gives no number of bets, and one change is never called an answer where nothing is graded", async () => {
  for (const d of await crowd()) {
    const a = A.aheadOf(d);
    if (a && (await a.chances())) {
      assert.equal(await a.solve({ waited: true }), false);
      const l = a.lines();
      said.push(...l.map((x) => x.text), A.aheadExact(a));
      assert.ok(!l.some((x) => ["plan", "streets", "bets", "facing"].includes(x.id)));
      assert.match(A.aheadExact(a), /no plan for betting/);
    }
    for (const { id } of await W.offers(d)) {
      const x = await W.change(d, id).catch(() => null);
      if (!x) continue;
      said.push(x.words, x.verdict, x.exact, ...(x.moved ? [x.moved.text] : []));
      assert.match(x.exact, /rough/);
      assert.equal(x.why, "", "no reason is given where none can be proven");
    }
  }
});

/* ---------- what Claude is told ---------- */

test("the facts of a question hold the new figures, and the lookups give what the cards show", async () => {
  const [d, a] = plans[0];
  const l = await F.aheadFacts(d);
  assert.match(l[0], /^The cards to come, /);
  assert.ok(a.lines().every((x) => l[0].includes(x.text)), l[0]);
  assert.ok(l.some((x) => /^What if, /.test(x)));
  const r = await F.restOfHand(d);
  assert.deepEqual(r.plan, a.lines().map((x) => x.text));
  assert.equal((await F.restOfHand(d, C.name(a.deck[4]))).says, cardSay(a, a.deck[4]));
  await assert.rejects(F.restOfHand(d, C.name(d.board[0])), /no card that can still come/);
  // A spot whose cards are not solved says so, and names no number of streets.
  const fresh = spots.find((x) => x.street === 1 && !A.aheadOf(x).solved && A.aheadOf(x).ready);
  const f = await F.aheadFacts(fresh);
  assert.match(f[0], /has not been worked out yet: ask rest_of_hand first/);
  assert.doesNotMatch(f[0], /Plan |more times on average/);
  const m = (await crowd())[0];
  const g = await F.aheadFacts(m);
  assert.match(g[0], /give no number of streets/);
  assert.match(g.at(-1), /^Measured on .* Both solutions are rough/);
  assert.match((await F.oneChange(m, "player")).how_sure, /rough/);
  assert.match((await F.oneChange(m, "seat")).result, /do not guess/);
  // They are in the first message of a chat, and the lookups are there.
  const { tutor } = await import("./app.mjs");
  const chat = new tutor.Chat({ kind: "decision", decision: d, chosen: 0 });
  await chat.prepare();
  assert.ok(chat.facts.some((x) => x.startsWith("The cards to come, ")));
  const names = chat.toolList(null).map((t) => t.name);
  assert.ok(names.includes("rest_of_hand") && names.includes("change_one_thing"), names.join());
});

test("every sentence is in the ledger, and every line of the ledger is said", async () => {
  await stop();
  if (process.env.SAID) fs.writeFileSync(process.env.SAID, JSON.stringify(said));
  const all = [...new Set(said.flatMap((t) => t.split(/(?<=[.!?]) (?=[A-Z])/)))];
  const rules = Object.entries(LEDGER).map(([k, how]) => ({ k, how, re: new RegExp(`^${k.split("#").map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join(".+?")}$`), n: 0 }));
  const lost = [];
  for (const t of all) {
    const r = rules.find((x) => x.re.test(t));
    r ? r.n++ : lost.push(t);
  }
  assert.deepEqual(lost.slice(0, 12), [], `${lost.length} sentences are not in ahead-ledger.json`);
  assert.deepEqual(rules.filter((x) => !x.n && !/^rare/.test(x.how)).map((x) => x.k), [], "never said");
  for (const r of rules) assert.match(r.how, /^(rare, )?(checked|rule|words): /, r.k);
});
