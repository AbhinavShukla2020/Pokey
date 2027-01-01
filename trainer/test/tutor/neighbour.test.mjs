// The hand next to the player's own (web/js/neighbour.js): named only where the solution is sure of both, and a wrong name or a wrong play is caught by the checkers.
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
process.env.FLOPS ??= fileURLToPath(new URL("./claims/", import.meta.url));
const { load, model, stop } = await import("./app.mjs");
const { deal } = await import("./reasons.mjs");
const { nextHolds } = await import("./plain-claims.mjs");
const { truth } = await import("./claims.mjs");
const { nextSay } = await load("plain.js");
const { why } = await load("why.js");
after(stop);
const found = [];
let all = 0;
for await (const { d } of deal(+process.env.PER || 6, +process.env.SEED || 7)) if (d.street && !d.multi) { all++; const say = nextSay(d); if (say) found.push({ d, say }); }

test("every hand named does what is said of it, and the same words with another hand or the other play are caught", async () => {
  assert.ok(found.length >= 5, `${found.length} of ${all}`);
  let caught = 0;
  for (const { d, say } of found) {
    const t = await truth(d);
    assert.equal(nextHolds(say, t, d), true, `${d.hero.cards} ${d.board}: ${say}`);
    const turned = /a fold here/.test(say) ? say.replace(/a fold here/, "only close here") : /only close/.test(say) ? say.replace(/only close/, "a fold") : say.replace(/(stay in|bet)/, (x) => (x === "bet" ? "stay in" : "bet"));
    if (turned !== say) { assert.equal(nextHolds(turned, t, d), false, turned); caught++; }
    assert.equal(nextHolds(say.replace(/\b[2-9TJQKA]{2}\b/, "72"), t, d) && !say.includes("72"), false);
  }
  assert.ok(caught >= 3);
});
test("where there is room, the line stands in the answer", () => {
  const shown = found.filter(({ d, say }) => why(d, model.mainOf(d)).plain?.text.includes(say));
  assert.ok(shown.length >= 0.3 * found.length, `${shown.length} of ${found.length}`);
});
