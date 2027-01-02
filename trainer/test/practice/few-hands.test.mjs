// A drill with few hands has its share of a day and no more, in Endless and today's session together; the room goes to others.   node --test trainer/test/practice/few-hands.test.mjs
globalThis.pokeyThrees = "on"; // the drill with few hands is closed now (BLIND_THREES in trust.js); the rules for its share stay tested
import test, { after } from "node:test";
import assert from "node:assert/strict";
globalThis.pokeyAllSpots = false;
const { drills: D, load, stop } = await import("../tutor/app.mjs");
const { seeded } = await import("../tutor/reasons.mjs");
const [Y, X, M, store] = await Promise.all(["daily.js", "mix.js", "model.js", "store.js"].map(load));
await D.flopsIn;
await D.listsIn;
await (await load("bb-exact.js")).loadBB();
after(stop);
const ID = "vs-3bet";
const NOON = new Date(2027, 0, 5, 12).getTime();

test("counted are the answers of today in the mixes, not those of the drill by itself or of yesterday", () => {
  const hands = (n, t, d = ID) => Array.from({ length: n }, () => ({ d, t }));
  const room = (...l) => Y.roomFor(ID, l, NOON);
  assert.equal(room(), 5);
  assert.equal(room({ mode: "endless", hands: hands(2, NOON - 1e6) }, { mode: "daily", hands: hands(1, NOON - 2e6) }), 2);
  assert.equal(room({ mode: "drill", hands: hands(9, NOON - 1e6) }, { mode: "endless", hands: [...hands(9, NOON - 864e5), ...hands(9, NOON, "open")] }), 5);
  assert.equal(room({ mode: "endless", hands: hands(8, NOON) }), 0);
  assert.equal(Y.roomFor("open", []), Infinity);
});

test("today's session has at most three, missed ones with them, and keeps its length", () => {
  const missed = [1, 2].map((i) => ({ id: "c" + i, attempt: { d: ID } }));
  const pr = { ...D.profile([]), boost: { [ID]: 1 } };
  for (let k = 0; k < 60; k++) {
    seeded(k);
    const n = (o, cards = missed) => {
      const { todo } = Y.plan({ ...pr, ...o }, cards, D.DRILLS, D.ALIKE);
      assert.equal(todo.length, Y.SIZE);
      return todo.filter((x) => x.id === ID).length;
    };
    assert.ok(n({}) <= 3 && n({ focus: ID }, []) <= 3);
    assert.ok(n({ room: { [ID]: 1 } }) <= 1);
    assert.equal(n({ room: { [ID]: 0 } }), 0);
  }
  const only = Y.plan(pr, [], D.DRILLS.filter((d) => d.id === ID), D.ALIKE);
  assert.equal(only.todo.length, Y.SIZE, "where there is nothing else it is not held back");
});

test("Endless deals five at most to who misses them most, and the room goes to every street by what is at stake", async () => {
  const d = await D.drill(ID).make({ level: 2, avoid: new Set(), flops: [] });
  const wrong = M.byKind(d).map((g) => g.i).find((i) => ((g) => M.counts(g) && g.score < 60)(M.grade(d, i)));
  const old = { ...M.attempt(d, wrong), t: Date.now() - 3 * 864e5 };
  store.put("sessions", "old", { start: old.t, mode: "drill", drill: ID, hands: Array.from({ length: 30 }, (_, i) => ({ ...old, t: old.t + i })) });
  const mix = X.endlessMix({ due: () => [] });
  const [avoid, flops, seen] = [new Set(), [], []];
  for (let k = 0; k < 150; k++) {
    seeded(k * 7919 + 5);
    const x = await mix.source({ avoid, flops, turns: new Set(), signal: new AbortController().signal });
    if (x.kind === "question") continue;
    avoid.add(x.sig);
    seen.push(x);
  }
  const of = (f) => seen.filter(f).length;
  console.log(`${seen.length} hands, ${of((x) => x.drill === ID)} facing a 3-bet, before the flop ${of((x) => !x.street)}, in the place of another ${[1, 2, 3].map((s) => of((x) => x.instead && x.street === s)).join(", ")} on flop, turn, river`);
  assert.equal(of((x) => x.drill === ID), 5);
  assert.ok(of((x) => x.instead) >= 3 && of((x) => x.instead) < 40);
  assert.ok(of((x) => !x.street) > 0.2 * seen.length, "other hands before the flop still come");
  assert.ok(seen.every((x) => !x.instead || !/^[34]bet|^mw/.test(x.drill)));
});

test("once the hands have run out it is said that they come round again, with the first of them", async () => {
  const avoid = new Set();
  let n = 0;
  for (let k = 0; k < 120 && !n; k++) {
    seeded(k * 7919 + 11);
    const d = await D.drill(ID).make({ level: 2, avoid, flops: [] });
    if (avoid.has(d.sig)) assert.ok(d.before && d.round, "a hand of before, and nothing says so"), n++;
    avoid.add(d.sig);
  }
  assert.equal(n, 1);
});
