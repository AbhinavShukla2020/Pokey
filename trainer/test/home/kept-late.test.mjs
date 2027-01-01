// A hand of the player's own, worked out while turns and rivers still had grades: what was kept is shown without them, wherever its solution came from.
import test from "node:test";
import assert from "node:assert/strict";
import "../core/shim.mjs";
const load = (f) => import(new URL(`../../web/js/${f}`, import.meta.url));
const store = await load("store.js");
store.status.state = "local";
const { forget, follow: work, known } = await load("hand-results.js");
const { counts } = await load("model.js");
const { blank, follow } = await load("hand.js");
const { parse } = await load("cards.js");
const { ruled } = await load("own-flop.js");

const say = { grade: "blunder", loss: 2, share: 0.2, score: 0 };
const hand = blank({ n: 6, hero: 5, cards: parse("AhKd"), board: parse("Ks8c5h2s3d"), acts: ["f", "f", "f", "r2.5", "f", "c", "x", "b2", "c", "x", "b5", "c", "x", "b9", "c"] });

test("verdicts kept from before are not shown on a turn or river without grades", async () => {
  work(hand, "k", () => {}, { call: async () => { throw new Error("not here"); } });
  for (let i = 0; i < 200 && !store.get("meta", "hs-k"); i++) await new Promise((r) => setTimeout(r, 5));
  const doc = store.get("meta", "hs-k");
  const mine = follow(hand).steps.map((s, at) => ({ s, at })).filter(({ s }) => s.act?.p === 5 && s.street > 0);
  for (const from of ["own", "solver", "library"]) for (const e of [[3, 1], null]) {
    store.put("meta", "hs-k", { ...doc, over: true, spots: mine.map(({ s, at }) => ({ at, from: s.street === 1 ? "library" : from, i: 1, g: say, pot: s.pot, call: 0, acts: [{ t: "x" }, { t: "b", to: s.street * 3 }], m: 0.001, f: [0.99, 0.01], e, said: { text: "Betting is a mistake.", tip: "" } })) });
    const look = () => known(hand, "k").map((x) => [x.street, counts(x.g), !!x.said]);
    assert.deepEqual(look(), [[1, true, true], [2, false, false], [3, false, false]], `${from} ${e}`);
    globalThis.pokeyLate = "on";
    try { assert.deepEqual(look()[1], [2, true, true], "it is the switch that takes them away"); } finally { delete globalThis.pokeyLate; }
  }
  forget(["k"]);
});
test("a flop solved on this device gives no verdict there either, and not with another reason", () => {
  const d = { kind: "postflop", street: 2, pot: 20, toCall: 0, acts: [{ t: "x" }, { t: "b", to: 10 }], freq: [1, 0], ev: [9, 1], view: { mix: [0.5, 0.5] } };
  const g = ruled(d, 1, d, 1);
  assert.ok(!counts(g) && !g.own);
});
