// What the app says about pots with three and more players has to be true: stored pots and one river solved here, sentence by
// sentence, by the rules of multi-claims.mjs. A sentence without a rule there fails too.
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { stop } from "./app.mjs";
import { dice, everyRule, sample, show, truth, verdicts } from "./multi-claims.mjs";
after(stop);

test("no sentence about a multiway pot is false or unknown", async () => {
  const rnd = dice(8);
  const bad = new Set();
  const kinds = new Set();
  let [n, own, rules] = [0, 0, 0];
  for await (const d of sample({ per: 14, seed: 3, live: 1 })) {
    const t = truth(d, rnd);
    n++, (own += d.key.includes("~"));
    const all = await everyRule(d, t);
    rules += all.length;
    for (const x of [...verdicts(d, t), ...all]) kinds.add(x.kind), !x.ok && bad.add(`${x.kind}: ${x.text}\n${show(d)}`);
  }
  assert.deepEqual([...bad], []);
  assert.ok(n > 80 && own > 5, `${n} decisions, ${own} solved here`);
  assert.ok(rules > 1.8 * n, `${rules} rules to choose from for ${n} decisions`);
  for (const k of ["a real gap", "too close", "equity against all", "exact price", "price as a guide", "rule: weak hands fold"]) assert.ok(kinds.has(k), k);
});
