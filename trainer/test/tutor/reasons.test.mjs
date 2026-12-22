// The instant explanations, on real chart spots and a stored flop. node --test trainer/test/tutor/why.test.mjs
import test, { after } from "node:test";
import assert from "node:assert/strict";
import "../core/dom.mjs";
import { install, stopWorkers } from "../core/shim.mjs";

install();
globalThis.addEventListener ??= () => {};
const { parse, combo, names, COMBOS } = await import("../../web/js/cards.js");
const { preflopDecision, isAggro } = await import("../../web/js/model.js");
const { preflop } = await import("../../web/js/engine.js");
const { libraryIndex, openFlop } = await import("../../web/js/tree.js");
const { rangeEquity } = await import("../../web/js/drills.js");
const { hint, quiz, why, tip } = await import("../../web/js/why.js");
after(stopWorkers);

const pre = async (line, cards) => preflopDecision(await preflop(line, { players: 6 }), line, parse(cards), { title: "t", drill: "x" });
const post = async (cards) => {
  const ix = (await libraryIndex())[0];
  const view = await (await openFlop(ix.id)).node([]);
  if (!cards) cards = names(COMBOS[view.hands.map ? view.hands[9][0] : [...view.hands.keys()][9]]);
  const x = view.at(combo(...parse(cards)));
  return { key: ix.id + cards, title: "t", street: 1, board: parse(ix.board), pot: view.pot, toCall: 0, history: [], seats: [{ name: "BB", stack: ix.stack, bet: 0 }, { name: "BTN", stack: ix.stack, bet: 0, button: true }], hero: { seat: 0, cards: parse(cards) }, acts: view.acts, view, freq: x.freq, ev: x.ev };
};
const spots = [
  ["open", () => pre(["f", "f"], "AhTd")], ["defend", () => pre(["f", "f", "f", "r2.5", "f"], "Ah5h")], ["3-bet", () => pre(["f", "f", "f", "r2.5", "f", "r11"], "KhQh")], ["flop", () => post("AhKh")], ["any hand of the range", () => post()],
];
for (const [name, make] of spots) test(name, async () => {
  const d = await make();
  await rangeEquity(d);
  for (let i = 0; i < d.acts.length; i++) {
    const w = why(d, i);
    assert.ok(w.lines.length >= 1 && w.lines.length <= 4 && w.tip.length < 200);
    for (const t of [...w.lines, w.tip]) assert.doesNotMatch(t, /NaN|undefined|\u2014|null/);
  }
  const q = quiz(d);
  if (q) {
    assert.ok(q.options.length === 3 && new Set(q.options).size === 3 && q.right >= 0 && q.right < 3, JSON.stringify(q));
    assert.doesNotMatch(q.after, /NaN|undefined/);
  }
  const t = hint(d);
  assert.doesNotMatch(t, /NaN|undefined|solver|should|best|correct|\bfold(s|ing)? (is|here)/);
  const top = d.acts[d.freq.indexOf(Math.max(...d.freq))];
  assert.doesNotMatch(t, new RegExp(`\\b${isAggro(top) ? "raise to|raising" : "calling|checking"}\\b`));
  if (process.env.SHOW) console.log(name, why(d, 0), tip(d), q, t);
});
