// Which questions on a flop come next (web/js/choose-flop.js), with the switch FLOP_CHOICE on: no habit gets through, no lesson again and again, none without a grade.
//   node --test test/practice/choosing-flops.test.mjs
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { install, stopWorkers } from "../core/shim.mjs";

install();
globalThis.pokeyAllSpots = false;
const F = await import("../../web/js/choose-flop.js");
const D = await import("../../web/js/drills.js");
after(stopWorkers);

test("a type says what each habit gets right", () => {
  const by = (t) => Object.fromEntries(F.HABITS[F.readType(t).facing ? "facing" : "own"].map((h, i) => [h.id, F.rightBy(t)[i]]));
  assert.equal(by("pair:r0x1")["bets any pair"], false);
  assert.equal(by("pair:r0x1")["bets top pair"], true);
  assert.equal(by("air+draw:c?f0r1")["calls with a pair or a draw"], null, "no grade is neither right nor wrong");
});

test("the weights hold every habit near its limit, where there are hands for it", () => {
  const supply = { "air:c0f1r0": 900, "pair:c1f0r0": 900, "pair:c0f1r0": 300, "air+draw:c1f0r0": 400, "air+draw:c0f1r0": 90, "top:c0f0r1": 200, "top:c1f0r0": 500, "air:c0f0r1": 200, "ace:c1f0r0": 200, "ace:c0f1r0": 300 };
  const w = F.weigh(supply, { most: 0.55 });
  assert.ok(Math.abs(Object.values(w).reduce((a, b) => a + b) - 1) < 1e-6);
  F.HABITS.facing.forEach((h, i) => { const yes = Object.keys(w).reduce((a, t) => a + (F.rightBy(t)[i] ? w[t] : 0), 0); assert.ok(yes < 0.6, `${h.id}: ${yes}`); });
});

test("in the app: hands with a grade, no lesson twice in a row all the time, and no habit right in more than two of three", async () => {
  await D.listsIn;
  globalThis.pokeyFlopChoice = "on";
  let seed = 5;
  const was = Math.random;
  Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  try {
    for (const id of ["cbet-ip", "vs-cbet"]) {
      const [avoid, types] = [[], []];
      for (let i = 0; i < 120; i++) {
        const d = await D.drill(id).make({ stored: true, wide: false, level: 2, avoid: new Set(avoid), flops: [] });
        const t = F.typeOf(d.look, d.hero.cards, d.board);
        assert.ok(t, `${d.sig} has a grade`);
        assert.ok(!avoid.includes(d.sig));
        avoid.push(d.sig), types.push(t);
      }
      assert.ok(types.filter((t, i) => i && F.lessonOf(t) === F.lessonOf(types[i - 1])).length < 12);
      const n = F.HABITS[id === "cbet-ip" ? "own" : "facing"].map((h, i) => { const l = types.map((t) => F.rightBy(t)[i]).filter((x) => x !== null); return [h.id, l.filter(Boolean).length / l.length]; });
      for (const [h, x] of n) assert.ok(x < 0.67, `${id}, ${h}: ${x}`);
    }
  } finally {
    Math.random = was;
    delete globalThis.pokeyFlopChoice;
  }
});
