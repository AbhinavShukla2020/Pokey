// An answer on a turn or river that was solved ahead, opened again later: the same numbers and the same grades, also in other suits and after a reload, or a plain word that it cannot be had.
//   node --test trainer/test/practice/reopened.test.mjs
globalThis.pokeyLate = globalThis.pokeyOpeners = "on";
globalThis.pokeyAllSpots = true;
import test, { after } from "node:test";
import assert from "node:assert/strict";
const { load, stop } = await import("../tutor/app.mjs");
const [D, M, C, R, F, T] = await Promise.all(["drills", "model", "cards", "late-ready", "flop-pool", "tree"].map((f) => load(`${f}.js`)));
after(stop);
await D.flopsIn;
const list = await R.readyList();
const by = new Map(D.flops().map((e) => [e.id, e]));
const clear = (t) => { t.cache.clear(); t.given = undefined; };
let solves = 0;
const own = T.Tree.prototype.solveNow;
T.Tree.prototype.solveNow = async function (key, ...a) { const v = await own.call(this, key, ...a); if (!this.given?.has(key) && v.source === "live") solves++; return v; };
const words = (d) => JSON.stringify([d.pot, d.freq, d.ev, d.acts.map((_, i) => M.grade(d, i))]);
/** Deals a hand of the list, in other suits if asked, and gives the answer as it is stored. */
async function answered(x, entry = by.get(x.f)) {
  const tree = await F.openBook(entry);
  clear(tree);
  const p = F.between(C.parse(by.get(x.f).board), C.parse(entry.board));
  R.give(tree, await R.readyStreets(x), p);
  const t = R.turned(p, x);
  const d = await D.lateDeal(entry, t.steps, t.c, x.ids[0], { why: false });
  return d && { tree, d, a: JSON.parse(JSON.stringify(M.attempt(d, 0))) };
}
const some = list.filter((x, i) => i % 190 === 0 && by.has(x.f));

test("after a reload the numbers and grades are those of the answer, and nothing is solved", async () => {
  let n = 0;
  for (const [i, x] of some.entries()) {
    const was = await answered(x, i % 2 ? F.recolour(by.get(x.f), () => 0.71) : undefined);
    if (!was) continue;
    assert.equal(was.a.sa, 1);
    const { sa, ...old } = was.a; // as answers were kept before
    for (const a of [was.a, old]) {
      clear(was.tree);
      solves = 0;
      assert.equal(words(await D.replay(a)), words(was.d), x.name);
      assert.equal(solves, 0);
    }
    clear(was.tree);
    n++;
  }
  assert.ok(n >= 9, `${n}`);
});
test("what was solved here before does not stay in its place", async () => {
  const x = some.find((y) => y.at.length === 1);
  const { tree, d, a } = await answered(x);
  clear(tree);
  await tree.node(x.steps);
  assert.ok(solves > 0);
  assert.equal(words(await D.replay(a)), words(d));
  clear(tree);
});
test("a street that is gone is said to be gone; nothing is solved in its place", async () => {
  const { tree, a } = await answered(some[0]);
  clear(tree);
  solves = 0;
  const kept = list.splice(0);
  await assert.rejects(D.replay(a), /no longer has/);
  list.push(...kept);
  const same = list.filter((x) => x.f === some[0].f).map((x) => [x, x.n]);
  for (const [x] of same) x.n = 9999;
  await assert.rejects(D.replay(a), (e) => e.lost && /could not be loaded/.test(e.message));
  for (const [x, k] of same) x.n = k;
  assert.equal(solves, 0);
  assert.ok((await D.replay(a)).ev);
  clear(tree);
});
test("a hand played to its end was solved on the way, and is solved again", async () => {
  const x = some.find((y) => y.at.length === 1);
  const { tree, a } = await answered(x);
  clear(tree);
  solves = 0;
  const { sa, ...old } = a;
  await D.replay({ ...old, d: "full-hand" });
  assert.ok(solves > 0);
  clear(tree);
});
