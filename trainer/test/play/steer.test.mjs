// Which hands a table deals (js/play-steer.js): judged pots, special tables, and nothing changed that the player could notice.
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { cards as C, load as app, stop } from "../tutor/app.mjs";
import { load } from "./engine.mjs";
import { run } from "./judged.mjs";
after(stop);
const call = await load();
const S = await app("play-steer.js");
const D = await app("dealer.js");
const pre = (h) => h.log.filter((e) => e.street === 0);
const whole = (h) => new Set([...h.holes.flat(), ...h.deck]).size === h.n * 2 + 5;

test("judged hands: one raise, one caller, no card twice, and most decisions after the flop can be judged", async () => {
  let many = 0;
  const c = await run(call, { kind: "mix", judged: true }, { hands: 150, ms: 25, seed: 5, each: (g) => {
    assert.ok(whole(g.h), "a card is there twice");
    if (g.h.log.some((e) => e.street === 1) && !pre(g.h).some((e) => e.p === g.hero && e.t === "f")) many = Math.max(many, new Set(g.h.log.filter((e) => e.street === 1).map((e) => e.p)).size);
  } });
  assert.ok(many <= 2, `${many} players on a flop`);
  const late = [1, 2, 3].reduce((q, i) => [q[0] + c.street[i][0], q[1] + c.street[i][1]], [0, 0]);
  assert.ok(late[0] / late[1] > 0.5, String(late)); // about 7 in 10 over many hands, 1 in 4 without steering (judged.mjs);
});

test("each special table brings up its situation", async () => {
  await run(call, { kind: "mix", only: "bb" }, { hands: 25, ms: 25, seed: 2, each: ({ h, hero }) => {
    const up = pre(h).find((e) => e.t !== "f");
    assert.ok(hero === 1 && up.t === "r" && (up.p === 0 || up.p >= 4), JSON.stringify(pre(h)));
  } });
  await run(call, { kind: "mix", only: "button" }, { hands: 6, ms: 25, seed: 3, each: ({ h, hero }) => assert.equal(hero, h.n - 1) });
  let [first, again] = [0, 0];
  await run(call, { kind: "mix", only: "threebet" }, { hands: 40, ms: 25, seed: 4, each: ({ h, hero }) => {
    const ups = pre(h).filter((e) => e.t === "r");
    if (ups[0]?.p === hero) first++, (again += ups.length > 1);
    assert.ok(whole(h));
  } });
  assert.ok(first > 5 && again >= first * 0.8, `${again} of ${first} opens were raised again`);
});

test("a solved flop never holds a card of the two in the pot, and an unsolved pot keeps its own", () => {
  const hole = ["2c2d", "AhKh", "3c3d", "4c4d", "5c5d", "QsQd"];
  const deck = [...hole.flatMap((t) => C.parse(t)), ...C.parse("7c8c9cTcJc")];
  const play = (words) => { const h = D.deal(Array(6).fill(10000), { deck: [...deck] }); words.forEach((w) => D.act(h, D.fromToken(h, w))); return h; };
  const entry = { id: "a", line: "f f f r2.5 f c".split(" "), seats: [1, 5], stack: 97.5, pot: 5.5, board: "Kh2c2d", w: 1 };
  for (let k = 0; k < 40; k++) {
    const h = play("f f f r2.5 f c".split(" "));
    assert.ok(S.pickFlop(h, [entry]));
    assert.deepEqual(h.board.map((c) => c >> 2), [11, 0, 0]);
    assert.ok(whole(h) && !h.board.some((c) => [...h.holes[1], ...h.holes[5]].includes(c)));
    assert.deepEqual(h.holes[1], C.parse("AhKh"), "the player's cards stay");
  }
  const h = play("f f r2.5 f f c".split(" "));
  assert.equal(S.pickFlop(h, [entry]), false);
  assert.deepEqual(h.board, C.parse("7c8c9c"));
});

test("on a stored flop the buttons are its own sizes, and a bot is kept to them and out of bets the solver never makes", async () => {
  const T = await app("tree.js");
  const B = await app("playbot.js");
  const index = await T.libraryIndex();
  const hole = ["2c2d", "AhKh", "3c3d", "4c4d", "5c5d", "QsQd"];
  const deck = [...hole.flatMap((t) => C.parse(t)), ...C.parse("7c8c9cTcJc")];
  const h = D.deal(Array(6).fill(10000), { deck });
  "f f f r2.5 f c".split(" ").forEach((w) => D.act(h, D.fromToken(h, w)));
  assert.ok(S.pickFlop(h, index, () => 0.4));
  const m = B.matchFlop(h, index);
  const lib = { m, tree: await T.openFlop(m.entry.id) };
  const pot = D.pot(h);
  assert.deepEqual((await S.flopSizes(h, lib)).map((x) => Math.round((100 * x) / pot)), [33, 75, 130]);
  assert.equal(await S.flopWord(h, lib, "x"), "x");
  const root = await lib.tree.node([]);
  const share = root.acts.map((_, i) => m.entry.root.mix[i]);
  const i = root.acts.findIndex((a) => a.t === "b");
  const did = await S.flopWord(h, lib, "b" + (pot * 0.4) / 100);
  assert.equal(did, share[i] < 0.05 ? "x" : `b${root.acts[i].to}`, "40% of the pot becomes 33%, or a check where hardly any hand leads");
  D.act(h, "x");
  const next = await lib.tree.node([root.acts.findIndex((a) => a.t === "x")]);
  const bet = await S.flopWord(h, lib, "b" + (pot * 0.5) / 100);
  assert.ok(["x", ...next.acts.filter((a) => a.to).map((a) => "b" + Math.round(a.to * 100) / 100)].includes(bet), bet);
});
