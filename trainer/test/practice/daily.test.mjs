// The daily session's plan and its lesson, and questions about whole ranges. No browser.
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { rng, stopWorkers } from "../core/shim.mjs";

process.env.FLOPS = fileURLToPath(new URL("../tutor/claims/", import.meta.url)); // a library with more than one pot in it
await import("../tutor/app.mjs");
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
const { SIZE, arrange, handSum, oneThing, plan } = await import("../../web/js/daily.js");
const { questionOf, record } = await import("../../web/js/range-questions.js");
const D = await import("../../web/js/drills.js");
const { COMBOS } = await import("../../web/js/cards.js");
const { libraryIndex, openFlop } = await import("../../web/js/tree.js");
after(stopWorkers);

const empty = D.profile([]);
const answer = (d, g, over = {}) => ({ t: 1, k: "pf|f f", d, s: 0, c: [51, 46], b: [], p: "CO", a: 0, acts: ["f", "c", "r9"], f: [0, 80, 20], g, l: null, pot: 4, n: d, ...over });

test("a plan has the right length and mostly spots after the flop", () => {
  const random = rng(3);
  for (let i = 0; i < 50; i++) {
    const { todo, why } = plan(empty, [], D.DRILLS, D.ALIKE, { random });
    assert.equal(todo.length, SIZE);
    assert.equal(todo.filter((x) => x.t === "ask").length, 2);
    const fresh = todo.filter((x) => x.t === "drill");
    assert.ok(fresh.filter((x) => D.drill(x.id).street > 0).length >= fresh.length / 2);
    assert.equal(why.length, 3);
    assert.ok(new Set(fresh.map((x) => x.id)).size >= 4);
  }
});

test("missed ideas come back, at most two of a kind and five in all", () => {
  const cards = [...Array(6).fill("bb-defend"), "open", "open", "vs-3bet", "limpers", "squeeze"].map((d, i) => ({ id: "c" + i, attempt: { d } }));
  const { todo } = plan(empty, cards, D.DRILLS, D.ALIKE, { random: rng(1) });
  const back = todo.filter((x) => x.t === "card");
  assert.equal(back.length, 5);
  assert.equal(back.filter((x) => x.id === "bb-defend").length, 2);
  assert.equal(todo.length, SIZE);
});

test("what costs the player most is practised most", () => {
  const hands = [...Array(30).fill(answer("turn-defence", "blunder")), ...Array(30).fill(answer("cbet-ip", "best")), ...Array(30).fill(answer("vs-cbet", "best"))];
  const pr = D.profile([{ hands }]);
  const { todo, why } = plan(pr, [], D.DRILLS, D.ALIKE, { random: rng(2) });
  const n = (id) => todo.filter((x) => x.id === id).length;
  assert.equal(why[0].id, "turn-defence");
  assert.match(why[0].text, /You score 0 out of 100/);
  assert.ok(n("turn-defence") > n("cbet-ip"));
});

test("the same spot does not come twice in a row when there is a choice", () => {
  const items = ["a", "a", "a", "b", "b", "c", "c", "d"].map((id) => ({ t: "drill", id }));
  let twice = 0;
  const random = rng(5);
  for (let i = 0; i < 200; i++) {
    const l = arrange(items, [["a", "b"]], random);
    assert.equal(l.length, 8);
    twice += l.some((x, j) => j && x.id === l[j - 1].id);
  }
  assert.ok(twice < 50, `${twice} of 200`);
});

test("one thing to work on", () => {
  const l = [...Array(3).fill({ ...answer("bb-defend", "mistake"), score: 25 }), { ...answer("bb-defend", "best"), score: 100 }, { ...answer("open", "inaccuracy"), score: 60 }];
  const one = oneThing(l, D.DRILLS);
  assert.equal(one.drill, "bb-defend");
  assert.equal(one.text, "3 of 4 went wrong, every time because you folded where the solver mostly calls.");
  assert.equal(oneThing([{ ...answer("open", "best"), score: 100 }], D.DRILLS), null);
  assert.match(oneThing([{ ...answer("x", "mistake", { a: 2, acts: ["x", "b3", "b9"], f: [10, 80, 0], s: 1, l: 0.6 }), score: 25 }], []).text, /^You picked a size .* cost about 0.60 bb/);
  // Betting in two sizes 60% of the time is what the solver mostly does, although a check is the largest single share.
  assert.match(oneThing([{ ...answer("x", "mistake", { a: 0, acts: ["x", "b3", "b9"], f: [40, 30, 30], s: 1, l: 2.054 }), score: 25 }], []).text, /^You checked where the solver mostly bets\. That cost about 2\.05 bb\.$/);
  // Two misses of two kinds: no reason may be given for both.
  const two = [answer("open", "mistake", { a: 0, acts: ["f", "r2.5"], f: [0, 100] }), answer("open", "mistake", { a: 1, acts: ["f", "c", "r3"], f: [100, 0, 0] })].map((a) => ({ ...a, score: 25 }));
  assert.equal(oneThing(two, D.DRILLS).text, "2 of 2 went wrong, each in a different way.");
});

test("a whole hand is summed up for what was graded only", () => {
  const worst = { street: "flop", did: "fold", best: "call", loss: 7.37 };
  assert.equal(handSum({ all: 2, graded: 2, lost: 7.37, worst }).text, "You chose to fold, the solver mostly chooses to call. That cost about 7.37 bb. Nothing else in this hand cost anything.");
  assert.match(handSum({ all: 2, graded: 2, lost: 8, worst }).text, /That cost about 7\.37 bb of the 8\.00 bb given up in this hand\.$/);
  assert.equal(handSum({ all: 4, graded: 2, lost: 0 }).text, "Every graded decision was as good as the solver's.");
  assert.equal(handSum({ all: 2, graded: 2, lost: 0 }).text, "Every decision was as good as the solver's.");
  assert.equal(handSum({ all: 2, graded: 0, lost: 0 }).title, "Nothing was graded");
});

test("pots with a 3-bet from a blind are recognised in old answers", () => {
  const wide = (k) => D.isWide({ k });
  assert.deepEqual(["pf|f f f r2.5 f r11", "pf|f f f r2.5 f", "f:f-f-f-r2.5-r11-f-c:100:Kd8c5h|0", "f:f-f-r2.5-r8-f-f-c:100:Kd8c5h|0", "btn-bb4-Kd8c5h|1"].map(wide), [true, false, true, false, true]);
});

test("questions about ranges say what the numbers say", async () => {
  const [lib] = await libraryIndex();
  const view = await (await openFlop(lib.id)).node([]);
  const seats = ["SB", "BB", "UTG", "HJ", "CO", "BTN"].map((name, i) => ({ name, folded: !lib.seats.includes(i) }));
  const d = { key: "k", title: "t", view, acts: view.acts, board: view.board, pot: view.pot, toCall: 0, seats, hero: { seat: lib.seats[0], cards: [] }, history: [], exploit: 0.003 };
  const often = questionOf(d, { type: "often" });
  const bets = view.mix.slice(1).reduce((a, b) => a + b, 0);
  assert.ok(bets < 0.15 && often.right === 0 && often.ok.includes(0));
  const strong = questionOf(d, { type: "strong" });
  assert.ok(strong.ok.includes(strong.right) && strong.options.length === 3);
  // A made-up node where the hands that bluff are known.
  const node = { ...view, at: () => null, hands: new Map([...view.hands].map(([c, x]) => [c, { ...x, freq: x.freq.map((_, i) => (i === (COMBOS[c][0] % 2) ? 1 : 0)) }])) };
  const bluff = questionOf({ ...d, view: node }, { type: "bluff", random: rng(4) });
  if (bluff) {
    assert.equal(bluff.options.length, 4);
    bluff.options.forEach((o, i) => assert.equal(Math.min(...o.cards) % 2 === 1, i === bluff.right));
  }
  const r = record(often, 3, 900);
  assert.deepEqual([r.y, r.a, r.r, r.ok, r.p], ["often", 3, 0, 0, seats[lib.seats[0]].name]);
  // Before the flop, from the chart.
  const p = await D.drill("open").make({});
  const q = questionOf(p, { type: "often" });
  assert.match(q.ask, /raise here/);
  assert.equal(questionOf(p, { type: "bluff" }), null);
});
test("the biggest loss of a hand is said in plain words, before the flop too", () => {
  const w = (street) => handSum({ all: 3, graded: 3, lost: 0.12, worst: { street, did: "raise", best: "fold", loss: 0.12 } }).title;
  assert.equal(w("preflop"), "Most lost before the flop");
  assert.equal(w("turn"), "Most lost on the turn");
});
