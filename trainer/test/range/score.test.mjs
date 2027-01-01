// Whole ranges judged by the value they give up: node --test trainer/test/range/score.test.mjs   With FLOPS=<folder with id.bin and index.json> on some of those flops as well.
import "../core/late-on.mjs";
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { library } from "./flops.mjs";

const { list, base } = await library(process.env.FLOPS);
const S = await import("../../web/js/range-score.js");
const P = await import("../../web/js/range-spots.js");
const { explain, codesOf, WHY } = await import("../../web/js/range-words.js");
const { Tree, openFlop } = await import("../../web/js/tree.js");
const { stored } = await import("../../web/js/stored.js");
const { COMBOS, CLASS, combo, name, parse } = await import("../../web/js/cards.js");
const { RARE, SEATS, grade, isAggro, kindOf } = await import("../../web/js/model.js");
const { stopWorkers } = await import("../core/shim.mjs");
after(stopWorkers);

const some = process.env.FLOPS ? list.filter((_, i) => i % 61 === 0) : list;
const places = some.flatMap((e) => S.spotsOf(e, RARE).map((s) => ({ e, s })));
const best = (x) => x.freq.indexOf(Math.max(...x.freq));
const paintBy = (l, f) => Object.fromEntries(l.hands.map((x) => [x.c, f(x)]));

/* a decision made by hand: AsKs, 7h7d and QcJc on Kd8c5h, against AhKh and 6s6c */
const act = [{ t: "x" }, { t: "b", to: 5 }, { t: "b", to: 10 }];
function made(hands, acts = act, extra = {}) {
  const reach = [new Float32Array(1326), new Float32Array(1326)];
  const c = (t) => combo(...parse(t));
  for (const [t, , , w = 1] of hands) reach[0][c(t)] = w;
  for (const t of ["AhKh", "6s6c"]) reach[1][c(t)] = 1;
  const board = parse("Kd8c5h");
  const view = { source: "library", street: 1, player: 0, board, reach, acts, pot: 10, exploit: 0.001, rare: 1, mix: acts.map(() => 1 / acts.length), hands: new Map(hands.map(([t, freq, ev]) => [c(t), { freq, ev }])), at(k) { return this.hands.get(k) || null; }, ...extra };
  return { d: { street: 1, board, pot: 10, toCall: 0, view, acts, exploit: 0.001, hero: { seat: 1, cards: [] }, seats: SEATS[6].map((n) => ({ name: n, stack: 95, bet: 0, folded: false })) }, c };
}

test("value given up, each hand as often as it is dealt", () => {
  const { d, c } = made([["AsKs", [0, 1, 0], [6, 8, 7]], ["7h7d", [1, 0, 0], [4, 3, 2]]]);
  const l = S.lineup(d);
  // Both hands of the other range fit beside either of them.
  assert.deepEqual(l.hands.map((x) => x.w), [0.5, 0.5]);
  const r = S.judge(l, { [c("AsKs")]: 0, [c("7h7d")]: 2 });
  assert.ok(Math.abs(r.lost - (0.5 * 2 + 0.5 * 2) / 10) < 1e-9, String(r.lost));
  assert.equal(r.right, 0);
  assert.equal(S.judge(l, { [c("AsKs")]: 1, [c("7h7d")]: 0 }).lost, 0);
});
test("a hand left blank checks, or folds against a bet", () => {
  const { d, c } = made([["AsKs", [0, 1, 0], [6, 8, 7]]]);
  const l = S.lineup(d);
  assert.equal(S.judge(l, { [c("AsKs")]: -1 }).lost, S.judge(l, { [c("AsKs")]: 0 }).lost);
  const f = made([["AsKs", [0, 1], [0, 3]]], [{ t: "f" }, { t: "c" }]);
  f.d.toCall = 3;
  assert.equal(S.lineup(f.d).rest, 0);
});
test("mixed and near-indifferent hands are right either way", () => {
  const { d, c } = made([["AsKs", [0.5, 0.3, 0.2], [8, 8.01, 7.99]], ["QcJc", [1, 0, 0], [3, 2.97, 1]]]);
  const l = S.lineup(d);
  for (const i of [0, 1, 2]) assert.equal(l.hands.find((x) => x.c === c("AsKs")).marks[i].wrong, false);
  const q = l.hands.find((x) => x.c === c("QcJc")).marks;
  assert.deepEqual(q.map((m) => m.wrong), [false, false, true]); // 0.3% of the pot is not a mistake, though the solver never bets it
  assert.equal(q[1].loss, 0);
});
test("what the solution cannot settle counts neither way", () => {
  // The solver nearly always checks, yet a bet comes out far ahead in the same solution.
  const { d, c } = made([["AsKs", [1, 0, 0], [5, 7, 5]], ["7h7d", [1, 0, 0], [4, 3, 2]]]);
  const r = S.judge(S.lineup(d), { [c("AsKs")]: 1, [c("7h7d")]: 0 });
  assert.equal(r.lost, 0);
  assert.ok(Math.abs(r.open - 0.5) < 1e-9 && Math.abs(r.right - 0.5) < 1e-9);
});
test("a turn: a right bet of a size that cannot be judged is right, as in Practice", () => {
  // Betting is clearly right, and the two sizes are worth nearly the same.
  const turn = made([["AsKs", [0, 0.9, 0.1], [2, 6, 5.8]]], act, { source: "live", street: 2, board: parse("Kd8c5h2s") });
  Object.assign(turn.d, { street: 2, board: turn.d.view.board });
  assert.equal(grade(S.withHand(turn.d, turn.c("AsKs")), 2).grade, "unsure", "neither right nor wrong by itself");
  const l = S.lineup(turn.d);
  const r = S.judge(l, { [turn.c("AsKs")]: 2 });
  assert.deepEqual([r.right, r.open, r.wrong, r.lost], [1, 0, 0, 0]);
  assert.equal(S.judge(l, { [turn.c("AsKs")]: 0 }).wrong, 1);
});
test("blocked cards", () => {
  // AsKh shares a card with AhKh of the other range, so it is dealt half as often as 7h7d. A hand with a card of the board is not dealt at all.
  const { d, c } = made([["AsKh", [1, 0, 0], [5, 4, 3]], ["7h7d", [1, 0, 0], [4, 3, 2]], ["Kd2d", [1, 0, 0], [4, 3, 2]]]);
  const l = S.lineup(d);
  const w = new Map(l.hands.map((x) => [x.c, x.w]));
  assert.ok(Math.abs(w.get(c("AsKh")) - 1 / 3) < 1e-6 && Math.abs(w.get(c("7h7d")) - 2 / 3) < 1e-6);
  assert.equal(w.has(c("Kd2d")), false);
});
test("only stored flops", () => {
  const { d } = made([["AsKs", [1, 0, 0], [5, 4, 3]]], act, { source: "live" });
  assert.throws(() => S.lineup(d), /stored/);
  assert.deepEqual(P.usable([{ ...list[0], live: true }], true), []);
});
test("every hand has one kind", () => {
  const on = (h, b) => S.kindOn(parse(h), parse(b));
  for (const [h, b, k] of [["AsKs", "Kd8c5h", "top"], ["Kc2c", "Kd8c5h", "topweak"], ["8s7s", "Kd8c5h", "mid"], ["7h7d", "Kd8c5h", "low"], ["9h9d", "Kd8c5h", "mid"], ["5s4s", "Kd8c5h", "low"], ["AhAs", "Kd8c5h", "over"], ["8h8d", "Kd8c5h", "set"], ["Ks8s", "Kd8c5h", "two"],
    ["7s6s", "Kd8c5h", "straight"], ["Ah2h", "KhQc5h", "flush"], ["JsTd", "Ks9c2d", "gut"], ["As2d", "Kd8c6h", "high"], ["Js2d", "Kd8c6h", "air"], ["AhQh", "Kh8h5h", "big"]]) assert.equal(on(h, b), k, `${h} on ${b}`);
});

test("the solver's own play loses nothing, on every stored decision", async () => {
  for (const { e, s } of places) {
    const l = S.lineup(await base(e, s.steps));
    const r = S.judge(l, paintBy(l, best));
    assert.ok(r.lost < 1e-9, `${e.id} ${s.steps}: ${r.lost}`);
    assert.ok(Math.abs(r.right + r.wrong + r.open - 1) < 1e-6);
    // The worst range loses at least as much as any one action.
    const worst = S.judge(l, paintBy(l, (x) => x.marks.reduce((m, y, i) => (y.loss > x.marks[m].loss ? i : m), 0)));
    assert.ok(worst.lost >= S.blind(l).lost - 1e-12);
  }
});
test("suits can be renamed without changing anything", async () => {
  const perm = [2, 0, 3, 1];
  const turn = (c) => (c & ~3) | perm[c & 3];
  for (const { e, s } of places.slice(0, 12)) {
    const d = await base(e, s.steps);
    const buf = await stored("flops", e.id, async () => list);
    const n = new DataView(buf).getUint32(0, true);
    const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n)));
    head.board = parse(head.board).map(turn).map(name).join("");
    head.hands = head.hands.map((l) => l.map((c) => combo(...COMBOS[c].map(turn))));
    head.nodes = head.nodes.filter((x) => x.s.every((y) => typeof y === "number"));
    const text = new TextEncoder().encode(JSON.stringify(head));
    const b2 = new Uint8Array(4 + text.length + buf.byteLength - 4 - n);
    new DataView(b2.buffer).setUint32(0, text.length, true);
    b2.set(text, 4), b2.set(new Uint8Array(buf, 4 + n), 4 + text.length);
    const view = await new Tree(b2.buffer).node(s.steps);
    const [a, b] = [S.lineup(d), S.lineup({ ...d, view, board: view.board })];
    const other = new Map(b.hands.map((x) => [x.c, x]));
    // A range painted by kind of hand means the same after the change, and so does one painted on the grid.
    for (const x of a.hands) assert.equal(other.get(combo(...COMBOS[x.c].map(turn))).kind, x.kind);
    for (const f of [(x) => CLASS[x.c] % a.acts.length, (x) => S.KINDS.findIndex(([k]) => k === x.kind) % a.acts.length]) {
      const [r, q] = [S.judge(a, paintBy(a, f)), S.judge(b, paintBy(b, f))];
      assert.ok(Math.abs(r.lost - q.lost) < 1e-9 && Math.abs(r.wrong - q.wrong) < 1e-9);
      assert.deepEqual(S.findings(a, r).map((y) => [y.kind, y.from, y.to]), S.findings(b, q).map((y) => [y.kind, y.from, y.to]));
    }
  }
});
test("the sizes come from the file", async () => {
  for (const { e, s } of places) {
    const d = await base(e, s.steps);
    const node = (await openFlop(e.id)).stored.get(s.steps.join("."));
    assert.deepEqual(d.acts.map((a) => [a.t, a.to]), node.acts.map((a) => [a.t, a.to]));
    assert.equal(S.lineup(d).hands[0].marks.length, node.acts.length);
  }
});

test("every reason holds for most of the hands it is said of", async () => {
  let said = 0;
  for (const { e, s } of places.slice(0, 40)) {
    const l = S.lineup(await base(e, s.steps));
    const up = l.acts.findIndex(isAggro);
    for (const f of [() => l.rest, () => (up < 0 ? 1 : up), (x) => (/set|two|over|top/.test(x.kind) ? l.rest : up < 0 ? 1 : up)]) {
      const r = S.judge(l, paintBy(l, f));
      const all = await explain(l, r, "BB");
      assert.ok(all.length <= 3);
      for (const x of all) {
        said++;
        assert.ok(x.hands.every((y) => y.wrong && kindOf(l.acts[y.i]) === x.from), "a hand that was not wrong");
        assert.ok(!/undefined|NaN|\d%/.test(x.title + x.why), x.title + x.why);
        if (x.code === "none" || x.code === "size") continue;
        assert.ok(WHY[x.to][x.code]);
        for (const k of x.kinds) {
          const g = S.findings(l, r, 6).find((y) => y.kind === k && y.from === x.from && y.to === x.to);
          const looked = await codesOf(l, g);
          assert.ok(looked.filter((y) => y.code === x.code).length * 2 > looked.length);
          // Said again from the figures: a draw or a pair that should have gone on wins more often than the price, and so on.
          for (const { d, code } of looked.filter((y) => y.code === x.code)) {
            const m = d.meet;
            if (code === "pays") assert.ok(m.equity > m.need);
            if (code === "later") assert.ok(m.equity >= m.need && m.kept < m.equity);
            if (code === "price" && x.to === "fold") assert.ok(m.equity < m.need);
          }
        }
      }
    }
  }
  assert.ok(said > 0);
});

test("dealing", () => {
  const all = P.usable(list, true);
  const past = [];
  for (let i = 0; i < 12; i++) {
    const x = P.deal(all, { past });
    assert.ok(x.s.facing === null || x.s.often >= RARE);
    if (P.jobs(all).length > 12) assert.ok(!past.includes(P.keyOf(x)), "dealt twice");
    past.push(P.keyOf(x));
    const y = P.similarTo(all, x, past);
    if (y) assert.ok(y.e.id !== x.e.id && y.e.match === x.e.match && P.jobOf(y.e, y.s) === P.jobOf(x.e, x.s));
  }
  assert.equal(P.deal([]), null);
});

test("without sizes a bet is right when one of its sizes is, and both halves of a mixed hand are judged", () => {
  const { d, c } = made([["AsKs", [0, 1, 0], [4, 8, 6]], ["7h7d", [1, 0, 0], [6, 3, 2]]]);
  const l = S.plain(S.lineup(d));
  assert.deepEqual(l.acts.map((a) => a.t), ["x", "b"]);
  assert.deepEqual(l.mix, [0, 1]);
  assert.equal(S.judge(l, { [c("AsKs")]: 1, [c("7h7d")]: 0 }).lost, 0);
  const r = S.judge(l, { [c("AsKs")]: S.MIX, [c("7h7d")]: S.MIX });
  assert.ok(Math.abs(r.lost - (0.25 * 4 + 0.25 * 3) / 10) < 1e-9, String(r.lost));
  assert.deepEqual([r.right, r.wrong, r.mix], [0.5, 0.5, [0.5, 0.5]]);
  assert.ok(r.hands.every((x) => x.half));
  assert.ok(S.beside(l, r).every((k) => k.say === "off"));
  assert.ok(S.beside(l, S.judge(l, { [c("AsKs")]: 1, [c("7h7d")]: 0 })).every((k) => k.say === "right" && k.lost === 0));
});
test("a kind whose plays are worth the same gets no fault", () => {
  const { d, c } = made([["AsKs", [0.5, 0.5, 0], [8, 8, 7.9]]]);
  const l = S.plain(S.lineup(d));
  for (const i of [0, 1, S.MIX]) assert.match(S.beside(l, S.judge(l, { [c("AsKs")]: i }))[0].say, /right|either/);
});
