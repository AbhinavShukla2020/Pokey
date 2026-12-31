// The story over a question of the tutor: under the gun nobody has folded yet.
import "../core/dom.mjs";
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { cards as C, drills, load, stop } from "./app.mjs";
after(stop);
const S = await load("tutor-spotcard.js");
const says = async (k, p) => S.story(S.pack(await drills.replay({ k, c: C.parse("Kh7c"), p }))).textContent;

test("the first player to act is not told that everyone has folded", async () => {
  assert.equal(await says("pf|", "UTG"), "You act first.");
  assert.equal(await says("pf|f f f", "BTN"), "Everyone folds to you.");
  assert.match(await says("pf|f f f r2.5 f", "BB"), /BTN raises to 2\.5 bb/);
  assert.equal(S.story({ h: [], first: true }).textContent, "You act first.", "a hand of the player's own, which has no such name");
});
