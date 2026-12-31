// Study's step to the next card up or down: which card comes, and every sentence about the change counted again on solved rivers and a turn.
// node --test trainer/test/study/card-step.test.mjs   (SHOW=1 prints the sentences)
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { library } from "../range/flops.mjs";

const { list } = await library();
const [N, P, C, T, K] = await Promise.all(["flop-notes", "study-parts", "cards", "tree", "study-kit"].map((f) => import(`../../web/js/${f}.js`)));
const { stopWorkers } = await import("../core/shim.mjs");
after(stopWorkers);
const card = (s) => C.parse(s)[0];

test("the next card is of the same suit, skips cards that are taken and ends with the suit", () => {
  assert.equal(P.nextCard(card("Ts"), 1, []), card("Js"));
  assert.equal(P.nextCard(card("Ts"), -1, C.parse("9s8s")), card("7s"));
  assert.equal(P.nextCard(card("As"), 1, []), null);
  assert.equal(P.nextCard(card("3d"), -1, C.parse("2d")), null);
  assert.equal(P.cardAt([1, 0, "Td", 0, 1, "2c", 0], 5), 2);
  assert.equal(P.cardAt([1, 0, "Td", 0, 1, "2c", 0], 7), 5);
  assert.equal(P.cardAt([1, 0], 2), -1);
  assert.equal(P.sameAct([{ t: "x" }, { t: "b", to: 5 }, { t: "b", to: 10 }], { t: "b", to: 9 }), 2);
  assert.equal(P.sameAct([{ t: "x" }], { t: "f" }), -1);
});

const names = ["BB", "BTN"];
const pair = async (a, b, cards) => N.cardPair(a, b, cards, [await K.equities(a.reach, a.board), await K.equities(b.reach, b.board)], names);
/** How often the player to act bets or stays in, how often each player has two pair or better: from the solution itself. */
function counted(v) {
  const out = { go: 0, very: [0, 0] };
  let all = 0;
  for (const p of [0, 1]) {
    let n = 0;
    v.reach[p].forEach((w, c) => {
      if (!(w > 0) || C.COMBOS[c].some((y) => v.board.includes(y))) return;
      let m = 0;
      v.reach[1 - p].forEach((x, d) => { if (x > 0 && !C.COMBOS[d].some((y) => C.COMBOS[c].includes(y))) m += x; });
      n += w * m;
      if (C.read(C.COMBOS[c], v.board).group >= 5) out.very[p] += w * m;
      const q = p === v.player && v.at(c);
      if (q) (all += w * m), (out.go += w * m * q.freq.reduce((t, f, i) => t + ("br".includes(v.acts[i].t) || (v.toCall > 0 && v.acts[i].t === "c") ? f : 0), 0));
    });
    out.very[p] /= n;
  }
  out.go /= all;
  return out;
}

test("what is said about two cards is what the two solutions show", async () => {
  // Rivers from the ranges a stored flop is checked through with: a few hundredths of a second each. TURN=1 adds a turn, which takes some seconds; TURN=only leaves out the rivers.
  const x = list.find((y) => y.id.startsWith("btn-bb-") && y.root && y.reply && y.root.mix[0] > 0.5 && (process.env.BOARD ? y.board === process.env.BOARD : true));
  const flop = await T.openFlop(x.id);
  const v = await flop.node([0]);
  const reach = v.reachAfter(0);
  const trees = new Map();
  const treeOf = (board) => {
    const key = C.names(board);
    if (!trees.has(key)) trees.set(key, new T.Tree({ board, pot: v.pot, stacks: v.stacks, ranges: reach.map((r) => r.map((w, c) => (C.COMBOS[c].some((y) => board.includes(y)) ? 0 : w))) }));
    return trees.get(key);
  };
  const free = Array.from({ length: 52 }, (_, c) => c).filter((c) => !v.board.includes(c));
  const turn = process.env.CARD ? card(process.env.CARD) : free.find((c) => C.rank(c) === 5) ?? free[20];
  const on = [...v.board, turn];
  const jobs = [];
  for (let r = card("2c"), n; (n = P.nextCard(r, 1, on)) !== null; r = n) if (!on.includes(r)) for (const end of [[], [0], [0, 1]]) jobs.push([[...on, r], [...on, n], end]);
  if (process.env.TURN) jobs.push([on, [...v.board, P.nextCard(turn, 1, v.board)], []]);
  if (process.env.TURN === "only") jobs.splice(0, jobs.length - 1);
  const ids = {};
  for (const [from, to, end] of jobs) {
    const p = await pair(await treeOf(from).node(end), await treeOf(to).node(end), [from.at(-1), to.at(-1)]);
    const [a, b] = p.sides.map((s) => counted(s.v));
    for (const [s, o] of [[p.sides[0], a], [p.sides[1], b]]) {
      assert.ok(Math.abs(s.go - o.go) < 0.002, `go ${s.go} ${o.go}`);
      const mine = p.b === p.me ? 0 : 1;
      assert.ok(Math.abs(s.very[mine] - o.very[p.me]) < 0.02, `very ${s.very[mine]} ${o.very[p.me]}`);
    }
    for (const k of [null, C.classFrom("KQs"), C.classFrom("88"), C.classFrom("A5s")]) {
      const l = N.cardSays(p, k);
      if (process.env.SHOW) console.log(`\n${C.prettyAll(p.sides[0].v.board)} -> ${p.sides[1].name}, ${p.who} ${p.job}\n` + l.map((y) => `  [${y.id}] ${y.text}${y.figures ? `\n        ${y.figures}` : ""}`).join("\n"));
      for (const y of l) {
        ids[y.id] = (ids[y.id] || 0) + 1;
        assert.doesNotMatch(y.text, /undefined|NaN|null|\.\.|  /);
        if (y.id === "none") assert.ok(l.length === 1 || l[0].id === "hand"), assert.ok(Math.abs(b.go - a.go) < 0.105);
        if (y.id === "card") {
          if (/better card for .*, so /.test(y.text)) assert.ok(y.helps * (b.go - a.go) > 0);
          if (/more often[.,]? ?$|, so .* more often/.test(y.text)) assert.ok(y.helps <= 0 || b.go > a.go);
          for (const [, n, who] of y.text.matchAll(/The (\S+) (?:completes|makes)[^.]*?(BB|BTN) has/g)) { // the player named has such hands more often, and it is why the card helps who it helps
            const z = p.sides.findIndex((q) => q.name === n);
            assert.ok(z >= 0);
            assert.ok(y.helps, y.text); // nobody is named where neither side gains
            if (y.helps) assert.equal(who === p.who ? 1 : -1, z ? y.helps : -y.helps);
          }
          if (y.move) assert.ok(Math.sign(b.go - a.go) === y.move && Math.abs(b.go - a.go) > 0.095);
        }
        if (y.id === "hand" && y.figures) assert.ok(y.text.startsWith(C.className(k)));
      }
    }
  }
  console.log(ids);
  if (process.env.TURN !== "only") assert.ok(ids.card && (ids.none || ids.kind));
});
