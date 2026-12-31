// The custom solver's "What happened before?" (js/study-story.js) against the walk through a hand (js/tree.js), and the words that explain themselves (js/word-notes.js).
//   node --test trainer/test/study/story.test.mjs
import test, { after as end } from "node:test";
import assert from "node:assert/strict";
import { install, stopWorkers } from "../core/shim.mjs";
install({ library: "bare" });
end(stopWorkers);
const { COMBOS, combo, name, parse } = await import("../../web/js/cards.js");
const { libraryIndex } = await import("../../web/js/tree.js");
const S = await import("../../web/js/study-story.js");
const W = await import("../../web/js/word-notes.js");

const ix = await libraryIndex();
const x = ix.find((y) => y.match === "btn-bb" && y.board === "Ks8c3d");
const spot = (board, o) => ({ line: x.line, conf: { players: 6, stack: 100 }, board: parse(board), base: { pot: x.pot, stacks: [x.stack, x.stack] }, ...o });

test("only a stored flop of the same hand is taken", () => {
  assert.equal(S.storedFlop(ix, spot("Ks8c3dJh")).id, x.id);
  assert.equal(S.storedFlop(ix, spot("Kh8d3sJc")).id, x.id, "the same flop in other suits");
  assert.equal(S.storedFlop(ix, spot("Ks8s3dJh"))?.id === x.id, false, "two of one suit are another flop");
  assert.equal(S.storedFlop(ix, spot("Ks8c3d")), null, "a flop alone has no past");
  assert.equal(S.storedFlop(ix, spot("Ks8c3dJh", { base: { pot: 10.5, stacks: [95, 95] } }))?.id === x.id, false, "another open is another hand");
  assert.equal(S.storedFlop(ix, spot("Ks8c3dJh", { line: undefined })), null);
});

test("pot, stacks and hands are those of the walk, in the suits on the table", async () => {
  for (const board of ["Ks8c3dJh", "Kh8d3sJc"]) {
    const s = spot(board);
    const st = await S.openStory(x, s);
    const all = await S.lines(st.tree);
    assert.ok(all.length >= 8);
    assert.ok(all.reduce((a, y) => a + y.share, 0) < 1, "the rest is folds");
    const to = (c) => (c & ~3) | st.perm[c & 3];
    assert.deepEqual(parse(x.board).map(to).sort(), s.board.slice(0, 3).sort());
    assert.equal(to(parse(st.card(s.board[3]))[0]), s.board[3], "the turn card is handed to the walk in its own suits");
    for (const l of all) {
      const v = await st.tree.node(l.steps.slice(0, -1));
      const m = v.after(l.steps.at(-1));
      const now = await S.after(st, l.steps);
      assert.ok(Math.abs(now.pot + now.stacks[0] + now.stacks[1] - x.pot - 2 * x.stack) < 0.02, "no chip is lost");
      assert.ok(Math.abs(now.pot - m.pot) < 0.02 && Math.abs(now.stacks[0] - now.stacks[1]) < 0.02);
      v.reachAfter(l.steps.at(-1)).forEach((r, p) => r.forEach((w, c) => {
        const [a, b] = COMBOS[c].map(to);
        assert.equal(now.ranges[p][combo(a, b)], w);
      }));
    }
  }
});

test("the past in words", async () => {
  const st = await S.openStory(x, spot("Ks8c3dJh"));
  const all = await S.lines(st.tree);
  const say = all.map((l) => l.words(["BB", "BTN"]));
  assert.equal(new Set(say).size, say.length, "no two choices read the same");
  assert.ok(say.includes("Nobody bet"));
  assert.ok(say.includes("BTN bet a third of the pot, BB called"), say.join(" | "));
  assert.ok(say.some((t) => /^BTN bet .*, BB raised to [\d.]+ bb, BTN called$/.test(t)));
  // What the solver never does leaves nobody with hands: it is shown, and cannot be chosen.
  assert.ok(all.some((l) => l.none) && all.every((l) => !l.none || l.rare));
  assert.ok(!all.find((l) => l.words(["BB", "BTN"]) === "Nobody bet").none);
  assert.ok(all.slice(1).every((l, i) => l.share <= all[i].share), "the commonest first");
});

test("words: once a page, a few of them, each with a meaning", () => {
  const seen = new Set();
  const t = "BTN bets 5.5 bb with a wide range. The range of BB has more equity, and equity counts. CO, HJ and SB fold.";
  const parts = W.cut(t, seen);
  assert.equal(parts.map((p) => p.word || p).join(""), t, "the text stays as it is");
  assert.deepEqual(parts.filter((p) => p.word).map((p) => p.word), ["BTN", "bb", "range", "BB", "equity"]);
  assert.ok(!W.cut("The range again", seen).some((p) => p.word));
  for (const w of ["range", "bb", "BTN", "CO", "HJ", "UTG", "SB", "BB", "3-bet", "equity", "blocker", "thin value", "rainbow", "two-tone", "stack to pot", "SPR", "EV", "limp", "combos"]) {
    const [p] = W.cut(w);
    assert.ok(p.word && p.term.text.length > 15, w);
  }
  assert.ok(!/seat/.test(W.meaning("bb").text) && /seat/.test(W.meaning("BB").text));
  assert.ok(!W.cut("Co-op, so and combat, a set, an open window").some((p) => p.word));
});
