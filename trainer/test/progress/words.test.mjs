// The plain words for a finding: there are some for everything that can be found, and an example is really one of that kind.
import "../core/late-on.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { FINDINGS } from "../../web/js/patterns.js";
import { examples, plainly } from "../../web/js/finding-words.js";
import { flatten } from "../../web/js/leaks.js";
import { day } from "../../web/js/util.js";

const CROWD = ["facing-fold", "facing-call", "facing-raise", "first-check", "first-raise"].flatMap((k) => ["", "-flop", "-turn", "-river"].map((s) => `crowd-${k}${s}`));

test("every finding is said in plain words, with why it costs money", () => {
  for (const id of [...FINDINGS, ...CROWD]) {
    const x = plainly(id);
    assert.ok(x, id);
    for (const t of [x.what, x.why]) assert.match(t, /^[A-Z][^%]*\.$/, `${id}: ${t}`);
    assert.doesNotMatch(`${x.what} ${x.why}`, /undefined|equity|range\b|\bEV\b|\d+%|\.\.|  |always|never fold/, id);
    // How often it happens, and how sure that is, is not for these words to say.
    assert.doesNotMatch(x.what, /too (much|often|many)|proven/, id);
  }
  assert.equal(plainly("something-else"), null);
});

test("an example of a finding is a mistake of that kind, dearest first", () => {
  const at = (o) => ({ k: "btn-bb-Kd8c5h|1", d: "river-call", s: 3, c: [44, 16], b: [46, 24, 13, 0, 5], p: "BB", a: 0, acts: ["f", "c", "r30"], f: [2, 95, 3], e: [0, 3, 1], g: "blunder", l: 3, pot: 18, n: "BB vs BTN, raised pot", ...o });
  const all = flatten([{ start: 1, hands: [at({ t: 1, l: 2.5 }), at({ t: 2 }), at({ t: 3, a: 1, g: "best", l: 0 }), at({ t: 4, a: 2, e: [0, 3, 0.5], l: 2.5 }), at({ t: 5, s: 2, b: [46, 24, 13, 0], l: 9 })] }]);
  assert.deepEqual(examples("facing-fold-river", all).map((h) => h.t), [2, 1]);
  assert.deepEqual(examples("facing-raise-river", all).map((h) => h.t), [4]);
  assert.deepEqual(examples("nothing", all), []);
});

test("that the hands you beat fold is said of a raise only where calling was right", () => {
  const h = (e) => ({ x: ["f", "c", "r"].map((t) => ({ t, to: 30 })), f: [0, 0, 0], e });
  const [call, fold] = [h([0, 3, 1]), h([0, -2, -5])];
  const why = (l) => plainly("facing-raise-river", l).why;
  assert.match(why([call, call]), /^The hands you beat fold/);
  assert.match(why([fold]), /do not fold often enough/);
  assert.doesNotMatch(plainly("facing-raise-turn", [call]).why, /fold/);
  for (const l of [[], [call, fold]]) assert.doesNotMatch(why(l), /fold/);
});

test("all that was played and what the results rest on are two numbers, and Progress says why", async () => {
  const { activity, playedSay } = await import("../../web/js/leaks.js");
  const hand = (g, i) => ({ t: 1e12 + i, k: "x|0", d: "open", s: 0, acts: ["f", "r2.5"], a: 1, f: [0, 100], g });
  const sessions = [{ id: "a", hands: ["best", "mistake", "unsure", "good", "unsure"].map(hand) }];
  const [played, graded] = [Object.values(activity(sessions, day).days)[0], flatten(sessions).length];
  assert.deepEqual([played, graded], [5, 3]);
  assert.equal(playedSay(played, 1, graded), "5 spots on 1 day so far. Your results rest on 3 of them. The other 2 have no grade or were a guess.");
  assert.equal(playedSay(3, 2, 3), "3 spots on 2 days so far.");
  assert.match(playedSay(4, 1, 3), /The other one has no grade or was a guess\./);
});
