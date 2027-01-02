// The app's explanations after the flop have to be true. A small stored sample of real decisions (test/tutor/claims/, cut out
// of a large one by claims-sample.mjs) is explained again, and every sentence is held against the solution by claims.mjs.
// A sentence that no rule there knows fails too: a new kind of reason needs a check of its own.
import "../core/late-on.mjs"; // its subject is every kind of reason, also where no grade is given now
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";

const dir = fileURLToPath(new URL("./claims/", import.meta.url));
process.env.FLOPS = dir;
const { sample, show, verdicts } = await import("./claims.mjs");
const { cards: C, drills, load, stop } = await import("./app.mjs");
const because = await load("because.js");
const spot = await load("tutor-spot.js");
after(stop);

const seen = { n: 0, kinds: new Map(), bad: [], same: 0, none: 0, street: [0, 0, 0, 0] };
const spots = new Map();
for await (const { a, d, t } of sample(dir, 3)) {
  const { w, r } = await verdicts(d, t);
  seen.n++;
  seen.street[d.street]++;
  spots.set(a.k, d);
  assert.ok(w.lines.length <= 4 && w.lead === 0, show(d));
  for (const x of r) {
    seen.kinds.set(x.kind, (seen.kinds.get(x.kind) || 0) + 1);
    if (x.ok === false) seen.bad.push(`${x.kind}: ${x.text}\n${show(d)}`);
  }
}

test("no sentence is false or unknown", () => assert.deepEqual(seen.bad, []));

test("the sample covers every street and many kinds of reasons", () => {
  assert.ok(seen.n > 120 && seen.street.slice(1).every((x) => x > 15), `${seen.n} decisions, ${seen.street}`);
  for (const k of ["value", "bluff", "price: fold", "price: call", "about the same", "a raise keeps better hands", "neither calls nor folds", "study: value", "study: bluff", "tutor: bluff"]) assert.ok(seen.kinds.get(k) > 0, k);
});

test("most decisions get a reason", () => {
  const none = seen.kinds.get("no single reason") || 0;
  assert.ok(none < 0.08 * seen.n, `${none} of ${seen.n} without one`);
});

test("a false reason is found", async () => {
  const [d] = [...spots.values()].filter((x) => x.toCall > 0 && x.street === 3);
  const { judge, truth, REASONS } = await import("./claims.mjs");
  const t = await truth(d);
  const say = (text) => judge([text], t, d, REASONS)[0].ok;
  assert.equal(say("A raise here is for value: 99% of the hands that stay in are worse than yours."), false);
  assert.equal(say("You win 97% of the time, and the price asks for 3%."), false);
  assert.equal(say("The dealer likes you."), false);
});

test("examples of bluffs and value bets are what they are called", async () => {
  let n = 0;
  for (const d of spots.values()) for (const kind of ["bluff", "value"]) {
    const s = { post: true, view: d.view, steps: d.steps, board: d.board, tree: async () => d.tree };
    const l = await spot.provenHands(s, kind).catch(() => []);
    for (const x of l) assert.equal(await because.aimAt(d.tree, d.view, d.steps, x.cards, x.i), kind, `${C.prettyAll(x.cards)}: ${show(d)}`), n++;
  }
  assert.ok(n > 10, `${n} examples`);
});

test("what would change the answer is worth something", async () => {
  for (const d of spots.values()) assert.doesNotMatch((await drills.flips(d)) || "", /undefined|NaN|\(\)/);
});
