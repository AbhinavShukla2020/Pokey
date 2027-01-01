// Hard deals few hands that every simple player gets right, and more exceptions; who gets most hard hands right has that on Adapts too; and a habit turns the mix before there is a sign. Nothing is solved here.
// The counts behind it, with four seeds each: bot/eval/HARDER.md, kind-tell.mjs, choice.mjs.
import "../core/late-on.mjs";
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { install, nested, rng, stopWorkers } from "../core/shim.mjs";
globalThis.pokeyAllSpots = false;
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
install({ library: "bare" });
nested.cores = 2;
Math.random = rng(23);
const [D, H, M, L, P, C] = await Promise.all(["drills", "habits", "model", "leaks", "patterns", "cards"].map((f) => import(`../../web/js/${f}.js`)));
after(stopWorkers);
await D.listsIn;

const share = (l, f) => l.filter(f).length / l.length;
async function deal(id, n, opt) {
  const l = [];
  const avoid = new Set();
  for (let i = 0; i < n; i++) {
    const d = await D.drill(id).make({ level: 3, stored: true, flops: [], ...opt, avoid });
    avoid.add(d.sig);
    l.push(d);
  }
  return l;
}
const kindOf = (d) => L.handKind({ s: d.street, c: d.hero.cards, b: d.board });
/** How often is somebody right who plays what was mostly right with this kind of hand? Learned on one half, asked on the other. */
function knowsKind(l) {
  const half = [l.filter((_, i) => i % 2), l.filter((_, i) => !(i % 2))];
  const most = (from) => {
    const c = {};
    for (const d of from) ((c[kindOf(d)] ??= {})[H.lookOf(d).best] = (c[kindOf(d)][H.lookOf(d).best] || 0) + 1);
    return (d) => Object.entries(c[kindOf(d)] || {}).sort((a, b) => b[1] - a[1])[0]?.[0];
  };
  return half.reduce((t, h, i) => t + h.filter((d) => most(half[1 - i])(d) === H.lookOf(d).best).length, 0) / l.length;
}

for (const [id, dull] of [["river-call", 0.1], ["river-bet", 0.24], ["turn-barrel", 0.18]]) test(`Hard, ${id}: few hands that nobody gets wrong, every one clear, and the kind of hand does not tell`, async () => {
  const l = await deal(id, 110, { hard: true });
  assert.ok(l.every((d) => H.lookOf(d).clear), "a wrong play that is graded wrong, no close ones");
  assert.ok(share(l, (d) => H.lookOf(d).trivial) < dull, String(share(l, (d) => H.lookOf(d).trivial)));
  // The mark in the list is what the decision itself says, and the play of its kind is wrong with it.
  for (const d of l) if (d.pack?.rare) assert.ok(H.isRare(H.usualHere(d.view), H.lookOf(d), d.hero.cards, d.board), d.sig);
  // None is marked as long as they have not passed (bot/eval/HARDER.md): see late-out.test.mjs.
  assert.ok(knowsKind(l) < 0.72, String(knowsKind(l)));
});

test("who gets most hard hands right is dealt them on Adapts too; who does not, is not", async () => {
  // Answers to hard hands of the list, all right or all wrong, after plain ones that were right.
  const l = await deal("river-call", 90, { hard: true });
  const answers = (right) => [{ start: 1, drill: "river-call", hands: l.map((d, i) => {
    const k = H.lookOf(d);
    const wrong = M.byKind(d).find((g) => k.marks[g.kind] === false).i;
    return { ...M.attempt(d, k.hard && !right ? wrong : M.mainOf(d), { sm: 1 }), t: i + 1 };
  }) }];
  assert.equal(D.profile(answers(true)).strong, true);
  assert.equal(D.profile(answers(false)).strong, undefined);
  assert.equal(D.tuned(D.profile(answers(true)), D.drill("river-bet")).strong, true);
  const [some, more] = [[], []]; // in turns, since a hand of the list is dealt once
  for (let i = 0; i < 90; i++) for (const [l, opt] of [[some, {}], [more, { strong: true }]]) l.push(...(await deal(["turn-defence", "turn-probe", "river-call"][i % 3], 1, opt)));
  assert.ok(more.every((d) => !d.picked), "these are no hands of the player's own choice Hard");
  const dull = (x) => share(x, (d) => H.lookOf(d).trivial);
  assert.ok(dull(more) <= dull(some) && dull(more) < 0.1, `${dull(some)} -> ${dull(more)}`);
});

test("who folds rivers that should call turns the mix there after few of them, exceptions or not; who plays well does not, and nothing is told", async () => {
  const rivers = await deal("river-call", 40, {});
  const others = [...(await deal("turn-defence", 25, {})), ...(await deal("turn-barrel", 25, {}))];
  const mixed = [...others.slice(0, 25), ...rivers, ...others.slice(25)];
  const answers = (folds) => mixed.map((d, i) => {
    const k = H.lookOf(d);
    const a = folds && d.drill === "river-call" && k.marks.fold === false && C.read(d.hero.cards, d.board).group < 5 ? d.acts.findIndex((x) => x.t === "f") : M.mainOf(d);
    return { ...M.attempt(d, a, { sm: 1 }), t: i + 1 };
  });
  const flat = (folds) => L.flatten([{ start: 1, drill: "mixed", hands: answers(folds) }]);
  assert.equal(P.hunch(flat(true))?.id, "facing-fold-river");
  assert.equal(P.hunch(flat(false)), null);
  const pr = D.profile([{ start: 1, drill: "mixed", hands: answers(true) }], { leaks: [], signs: [] });
  assert.deepEqual(pr.wanted[0], ["river-call"]);
  assert.deepEqual(pr.tend, {}, "more of these spots, whatever the answer is");
});
