// Turns and rivers of two players: the hint, the question, what would change the answer, the reasons and every fact the
// tutor is given are held against the solution (post-claims.mjs) on the small stored sample.
import "../core/late-on.mjs"; // looks at kinds of spots that are closed for players now (trust.js), for itself
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";

const dir = fileURLToPath(new URL("./claims/", import.meta.url));
process.env.FLOPS = dir;
const { misnamed, said } = await import("./post-claims.mjs");
const { sample, show } = await import("./claims.mjs");
const { cards: C, stop } = await import("./app.mjs");
after(stop);

test("no sentence about a turn or river is false, and few say nothing", async () => {
  const [bad, empty] = [[], []];
  let [n, all] = [0, 0];
  let k = 0;
  for await (const { d, t } of sample(dir)) {
    if (d.street < 2 || k++ % 4) continue;
    n++;
    for (const x of await said(d, t)) {
      all++;
      if (x.ok === "empty") empty.push(x.text);
      else if (x.ok !== "true") bad.push(`${x.ok}: ${x.text}\n${show(d)}`);
    }
  }
  assert.ok(n > 40 && all > 600, `${n} decisions, ${all} sentences`);
  assert.deepEqual(bad, []);
  assert.ok(empty.length < 0.015 * all, empty.join("\n"));
});

test("a wrong name for the player's hand is found", () => {
  const [hole, board] = [C.parse("Tc6d"), C.parse("3c5h4d4c5s")];
  assert.ok(misnamed("two overcards", hole, board));
  assert.ok(misnamed("ten high", hole, board));
  assert.equal(misnamed(C.read(hole, board).text, hole, board), "");
});
