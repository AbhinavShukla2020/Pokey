// The built-in words under stored flops with two players, as Practice deals them: every sentence after every answer is held against the solution.
//   HANDS=20 SEED=5 node test/tutor/flop-words.test.mjs   more hands per drill, others
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { beatable, dealt, faults, show, stop, texts } from "./dealt-words.mjs";
after(stop);

const all = await dealt(["cbet-ip", "cbet-oop", "vs-cbet", "vs-raise", "draws", "3bet-pots", "4bet-pots"], +(process.env.HANDS || 8), +(process.env.SEED || 5));
const said = texts(all);

test("no sentence under a stored flop is false or unknown", async () => {
  const { n, bad } = await faults(all);
  assert.ok(all.length > 40 && n > 500, `${all.length} hands, ${n} sentences`);
  assert.deepEqual(bad, []);
});

test("'almost all' is not said of a hand that nothing beats", () => {
  assert.deepEqual(said.filter(({ d, t, w }) => t.beats > 0.98 && /almost all of|nearly always the best one here/.test(w.plain?.text) && !beatable(d)).map((x) => `${x.w.plain.text}\n${show(x.d)}`), []);
});
