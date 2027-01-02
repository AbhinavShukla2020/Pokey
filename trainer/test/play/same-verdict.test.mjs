// node --test trainer/test/play/same-verdict.test.mjs   A flop bet that is right but too big gets one verdict: in Practice, at the bot table and in My hands.
globalThis.pokeyFlopSizes = { fine: "on", wrong: "on" }; // its subject is "wrong size", which the app does not say now (FLOP_SIZES in trust.js)
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { stop } from "../tutor/app.mjs";
const load = (f) => import(new URL(`../../web/js/${f}`, import.meta.url));
const [{ deal, act, toChips }, C, M, B, T, Z, H, S, L, R, O] = await Promise.all(["dealer.js", "cards.js", "model.js", "playbot.js", "tree.js", "size-mark.js", "hand.js", "hand-solve.js", "leaks.js", "hand-results.js", "own-hands.js"].map(load));

after(stop);

/** BTN raises, BB calls and checks, the player bets the flop: [cards of the button, flop]. */
const ACTS = ["f", "f", "f", "r2.5", "f", "c", "x"];
function table(cards, board, to) {
  const rest = Array.from({ length: 52 }, (_, c) => c).filter((c) => ![...cards, ...board].includes(c));
  const holes = Array.from({ length: 6 }, (_, p) => (p === 5 ? cards : [rest.pop(), rest.pop()]));
  const h = deal(Array(6).fill(10000), { deck: [...holes.flat(), ...board, ...rest] });
  const g = { id: "t", h, hero: 5 };
  for (const t of ACTS) act(h, /^r/.test(t) ? { to: toChips(+t.slice(1)) } : t);
  const x = B.note(g, "b" + to);
  act(h, { to: toChips(to) });
  act(h, "f");
  return { g, x };
}
const spots = [];
for (const e of (await T.libraryIndex()).filter((q) => q.match === "btn-bb").slice(0, 60)) {
  const f = await T.openFlop(e.id);
  const m = { entry: e, board: C.parse(e.board) };
  const v = f && (await f.node([0]).catch(() => null));
  if (!v || v.player !== 1) continue;
  for (const [c, q] of v.hands) {
    const d = { key: `${e.id}|0`, street: 1, pot: v.pot, toCall: v.toCall, acts: v.acts, freq: q.freq, ev: q.ev, view: v };
    const i = d.acts.findIndex((a, j) => a.t === "b" && Z.sizeMark(d, j).mark === "wrong");
    if (i >= 0) { spots.push({ d, i, cards: [...C.COMBOS[c]], board: m.board }); break; }
  }
  if (spots.length > 2) break;
}

test("too big in Practice is too big at the table and in My hands, with the same grade and price", async () => {
  assert.ok(spots.length, "no such bet among these flops");
  for (const { d, i, cards, board } of spots) {
    const want = Z.gradeAnswer(d, i);
    const { g, x } = table(cards, board, d.acts[i].to);
    const m = B.matchFlop(g.h, await T.libraryIndex());
    B.gradeFlop(g, x, await B.walkFlop(g.h, m, await T.openFlop(m.entry.id)), m, T.NodeView);
    assert.deepEqual([x.grade, x.wrongSize, M.labelOf(x), M.toneOf(x)], [want.grade, true, "Wrong size", "warn"], x.why);
    assert.ok(Math.abs(x.loss - want.loss) < 0.02, `${x.loss} against ${want.loss}`);
    const [a] = L.flatten([{ hands: [B.toAttempt(x, "t")] }]);
    assert.deepEqual([a.g, a.score, a.sz], [want.grade, want.score, "w"], "what is kept counts as in Practice");

    const hand = H.blank({ n: 6, hero: 5, cards, board, acts: [...ACTS, "b" + d.acts[i].to, "f"] });
    const s = new S.HandSolve(hand);
    await s.run();
    const y = s.spots.find((q) => q.street === 1);
    assert.equal(y.from, "library", y.why);
    assert.deepEqual([y.g.grade, y.g.score, M.labelOf(y.g)], [want.grade, want.score, "Wrong size"]);
    const said = await R.reason(y.d, y.chosen, y.g);
    assert.match(said.text, /^Betting is right/);
    assert.match(said.text, /smaller|bigger|size/);
  }
});
test("the same flop in other suits gets the same verdict, whatever is played", async () => {
  const other = (c) => (c & ~3) | [2, 0, 3, 1][c & 3];
  for (const { d, cards, board } of spots) for (const [j, a] of d.acts.entries()) {
    if (a.t !== "b") continue;
    const { g, x } = table(cards.map(other), board.map(other), a.to);
    const m = B.matchFlop(g.h, await T.libraryIndex());
    B.gradeFlop(g, x, await B.walkFlop(g.h, m, await T.openFlop(m.entry.id)), m, T.NodeView);
    assert.equal(M.labelOf(x), M.labelOf(Z.gradeAnswer(d, j)), `${d.key} bet ${a.to}`);
  }
});
test("a smaller bet that a stored size stands for gets no word about its size", async () => {
  const { d, i, cards, board } = spots[0];
  const { g, x } = table(cards, board, Math.round(d.acts[i].to * 8.5) / 10);
  const m = B.matchFlop(g.h, await T.libraryIndex());
  B.gradeFlop(g, x, await B.walkFlop(g.h, m, await T.openFlop(m.entry.id)), m, T.NodeView);
  assert.equal(x.wrongSize, undefined);
});
test("kept in My hands: new and old records read the same, and count as one answer in Practice does", async () => {
  const store = await load("store.js");
  store.status.state = "local";
  const { d, i, cards, board } = spots[0];
  const want = Z.gradeAnswer(d, i);
  const x = H.toHistory(H.blank({ n: 6, hero: 5, cards, board, acts: [...ACTS, "b" + d.acts[i].to, "f"] }), { id: "same" });
  const own = H.fromHistory(x).hand;
  const key = O.keyOf(x);
  await new Promise((done) => { const job = R.follow(own, key, () => job?.solve.over && done()); job.solve.run().then(done); });
  const look = async () => {
    const y = R.known(own, key).find((q) => q.street === 1);
    const [a] = L.flatten([{ hands: (await O.answersOf(x)).list.filter((q) => q.s === 1) }]);
    const g = (await O.grades(x)).find((q) => q.street === 1);
    assert.deepEqual([M.labelOf(y.g), y.g.score, a?.score, a?.sz, g.wrongSize, g.grade], ["Wrong size", want.score, want.score, "w", true, want.grade]);
  };
  await look();
  const id = store.all("meta").find((q) => q.kind === "solved");
  const doc = structuredClone(store.get("meta", "hs-" + key.replace(/[^\w-]/g, "")) || id);
  const y = doc.spots.find((q) => q.from === "library" && /^b/.test(q.acts[q.i].t));
  y.g = { grade: "good", loss: 0, share: 0, score: 100 };
  store.put("meta", "hs-" + key.replace(/[^\w-]/g, ""), doc);
  await look();
});
