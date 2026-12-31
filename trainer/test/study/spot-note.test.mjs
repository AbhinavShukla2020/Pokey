// Notes of the player's own on spots in Study. node --test trainer/test/study/spot-note.test.mjs
import test from "node:test";
import assert from "node:assert/strict";

const kept = new Map();
globalThis.localStorage = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => void kept.set(k, String(v)), removeItem: (k) => void kept.delete(k), key: (i) => [...kept.keys()][i] ?? null, get length() { return kept.size; } };
const N = await import("../../web/js/spot-note.js");
const spot = (key, group) => ({ key, group, name: "A name", sub: "A decision", opts: { mode: "flops", id: group, steps: [0] } });

test("a note is there again for its own spot, and only there", () => {
  N.saveNote(spot("a|0", "a"), "  Check the weak pairs.  ");
  N.saveNote(spot("a|0.1", "a"), "<b>Fold</b> the gutshots");
  N.saveNote(spot("b|0", "b"), "Another flop");
  assert.equal(N.noteOf("a|0").text, "Check the weak pairs.");
  assert.equal(N.noteOf("a|0.1").text, "<b>Fold</b> the gutshots", "kept as it was written; the page shows it as text");
  assert.equal(N.noteOf("a|1"), null);
  assert.deepEqual(N.spotNotes("a").map((x) => x.key).sort(), ["a|0", "a|0.1"]);
  assert.equal(N.spotNotes().length, 3);
  assert.deepEqual(N.spotNotes("b")[0].opts, { mode: "flops", id: "b", steps: [0] });
});
test("changing one keeps one, an empty one is gone, a long one is cut", () => {
  N.saveNote(spot("a|0", "a"), "New words");
  assert.equal(N.spotNotes("a").length, 2);
  N.saveNote(spot("a|0", "a"), "   ");
  assert.equal(N.noteOf("a|0"), null);
  N.saveNote(spot("a|0", "a"), "x".repeat(5000));
  assert.equal(N.noteOf("a|0").text.length, N.MOST);
});
