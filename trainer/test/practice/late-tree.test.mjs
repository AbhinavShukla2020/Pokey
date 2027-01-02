// Turns and rivers from other charts than our flops: a tree of their own, the same after a reload, and a flop that is shown without grades.
//   node --test trainer/test/practice/late-tree.test.mjs        The street is one of ours with a label of other charts: what is tested is where it goes.
globalThis.pokeyLate = globalThis.pokeyOpeners = "on";
globalThis.pokeyAllSpots = true;
import test, { after } from "node:test";
import assert from "node:assert/strict";
const { load, stop } = await import("../tutor/app.mjs");
const [D, M, C, R, F, A, S] = await Promise.all(["drills", "model", "cards", "late-ready", "flop-pool", "late-tree", "tutor-spot"].map((f) => load(`${f}.js`)));
after(stop);
await D.flopsIn;
const list = await R.readyList();
const by = new Map(D.flops().map((e) => [e.id, e]));
const x = list.find((y) => y.at.length === 1 && by.has(y.f) && M.seatsOf(by.get(y.f))[by.get(y.f).seats[y.p]] === "BB" && y.best === "call");
const entry = by.get(x.f);
const seat = M.seatsOf(entry)[entry.seats[x.p]];
const shared = await F.openBook(entry);
const streets = (await R.readyStreets(x)).map((s) => ({ ...s, charts: "other" }));
const answer = (o) => ({ k: `${x.f}|${x.steps.join(".")}`, c: [...C.COMBOS[x.c]].reverse(), p: seat, d: x.ids[0], ...o });

test("a street from other charts never gets into the tree of our flop", async () => {
  assert.throws(() => R.give(shared, streets, [0, 1, 2, 3]), /tree of its own/);
  const own = A.ownTree(shared, "other");
  assert.ok(own !== shared && A.ownTree(shared, "other") === own && A.ownTree(shared) === shared);
  R.give(own, streets, [0, 1, 2, 3]);
  const d = await D.replay(answer({ sa: "other" }));
  assert.ok(d.tree === own && d.view.charts === "other" && !d.view.solvedAs);
  assert.ok(!shared.given?.size && ![...shared.cache.keys()].some((k) => /[cdhs]/.test(k)), "nothing of it on our flop");
  assert.equal(M.attempt(d, 0).sa, "other");
  // Played on, by this hand and by one that does not get here: the river stays with these charts.
  const i = d.acts.findIndex((a) => a.t === "c");
  const card = ["2c", "3h", "Ks", "8c"].find((k) => !d.board.map(C.name).includes(k) && !d.hero.cards.map(C.name).includes(k));
  const river = await D.replay(answer({ sa: "other", d: "full-hand", k: `${x.f}|${[...x.steps, i, card].join(".")}` }));
  assert.equal(river.view.charts, "other");
});
test("where the list has our street only, such an answer is not given ours", async () => {
  const own = A.ownTree(shared, "other");
  own.cache.clear();
  own.given = undefined;
  await assert.rejects(D.replay(answer({ sa: "other" })), /no longer has/);
  assert.equal((await D.replay(answer({ sa: 1 }))).view.charts, undefined);
});
test("the flop on the way is shown without a grade, in plain words, and Study is sent to the same tree", async () => {
  const own = A.ownTree(shared, "other");
  R.give(own, streets, [0, 1, 2, 3]);
  const d = await D.replay(answer({ sa: "other" }));
  const flop = await own.node([]);
  assert.equal(flop.ungraded, "way");
  assert.match(M.kindOff({ street: 1, view: flop }), /TSolver's charts/);
  assert.ok(M.doubtful({ street: 1, view: flop, acts: flop.acts, hero: d.hero, freq: [1], ev: [0] }, 0));
  assert.notEqual((await shared.node([])).ungraded, "way");
  const to = await S.studyLink(await S.findSpot({ decision: d }, {}), x.c);
  assert.equal(to.charts, "other");
});
