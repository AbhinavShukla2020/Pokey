// A flop with a turn that the player has had does not come again while the flop has other turns. By chance alone 7 in 100 of a thousand turn and river questions did
// (bot/eval/later-streets-deal.mjs), and the flops of a pot with few of them most of all.
import "../core/late-on.mjs";
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { install, nested, stopWorkers } from "../core/shim.mjs";
install();
nested.cores = 2;
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
const D = await import("../../web/js/drills.js");
const { names } = await import("../../web/js/cards.js");
after(stopWorkers);
await D.flopsIn;

const turns4 = D.customDrill({ name: "turns", pot: ["4bet"], street: "turn" }); // small pots, so that a turn takes no time
/** The rank a name of turnName() adds to its flop. */
const added = (k) => [...k.slice(6)].filter((_, i) => i % 2 === 0).reduce((l, r) => (l.includes(r) ? l.toSpliced(l.indexOf(r), 1) : [...l, r]), [k[0], k[2], k[4]])[0];
const dealt = (d) => names(d.board);

test("a name is the same in all suits, and another one for another flop, turn or order of the two", () => {
  assert.equal(D.turnName("Kd8c5h2s"), D.turnName("Ks8h5d2c"));
  assert.equal(D.turnName("Kd8c5h2s"), D.turnName("Kd8c5h2s9d"), "whatever the river is");
  assert.notEqual(D.turnName("Kd8c5h2s"), D.turnName("Kd8c5h2d"));
  assert.notEqual(D.turnName("Kd8c5h2s"), D.turnName("Kd8c2s5h"), "the flop is another one");
});

test("of the turns only one kind is new: that kind comes, and never an old one", async () => {
  // What is dealt counts as had from then on, so a flop may run out of threes: only then may an old turn come.
  const had = new Set();
  for (let i = 0; i < 6; i++) {
    const d = await turns4.make({ turns: { size: 1, has: (k) => added(k) !== "3" } });
    const [b, k] = [dealt(d), D.turnName(dealt(d))];
    assert.equal(k.length, 14);
    const left = [..."shdc"].filter((x) => !b.slice(0, 6).includes(`3${x}`)).map((x) => D.turnName(`${b.slice(0, 6)}3${x}`)).filter((x) => !had.has(x));
    assert.ok(added(k) === "3" || (i && !left.length), b);
    had.add(k);
  }
});

test("every turn was there before: one comes all the same", async () => {
  const d = await turns4.make({ turns: { size: 1, has: () => true } });
  assert.equal(d.street, 2);
});
