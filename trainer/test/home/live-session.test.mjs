// Run: node --test trainer/test/home/live-session.test.mjs   The warm-up before a live session, hands that wait while it runs, and what is said after it.
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { load, stop } from "../tutor/app.mjs";
after(stop);

const store = await load("store.js");
const N = await load("notes.js");
const W = await load("warmup.js");
const A = await load("live-after.js");
const O = await load("own-hands.js");
const { DRILLS, ALIKE, profile } = await load("drills.js");
const HOUR = 36e5;
const clear = () => store.all("meta").forEach((d) => store.remove("meta", d.id));
const drills = DRILLS.filter((d) => d.available !== false);

test("ten hands, the first ones before the flop, and the player's own mistakes among them", () => {
  const own = drills.find((d) => d.street > 0);
  let more = 0;
  for (let i = 0; i < 30; i++) {
    const { todo, why } = W.warmPlan(profile([]), [], drills, ALIKE, [{ drill: own.id }]);
    assert.equal(todo.length, W.HANDS);
    assert.ok(todo.slice(0, 2).every((x) => !drills.find((d) => d.id === x.id).street));
    assert.ok(todo.every((x) => x.t === "drill" && drills.some((d) => d.id === x.id)));
    more += todo.filter((x) => x.id === own.id).length;
    for (const w of why.filter((x) => x.id === own.id)) assert.match(w.text, /your own hands/);
  }
  assert.ok(more >= 30, `${more} of 300`);
});
test("a warm-up that was left goes on, and one from this morning does not", () => {
  clear();
  assert.equal(W.warmLeft(), null);
  W.begin({ todo: [{ t: "drill", id: "open" }, { t: "drill", id: "bb-defend" }], why: [] });
  W.tick([{ t: "drill", id: "bb-defend" }]);
  assert.equal(W.warmLeft().todo.length, 1);
  assert.equal(W.warmLeft(Date.now() + 3 * HOUR), null);
  assert.equal(W.warmed(), 0);
  W.tick([]);
  assert.ok(W.warmed() > 0 && !W.warmLeft());
});
test("buy-ins one by one, and an older version's sum is believed over them", () => {
  clear();
  const id = N.saveSession({ start: Date.now(), sb: 1, bb: 2, n: 8, in: 200 });
  const s = () => N.sessions()[0];
  N.rebuy(s(), 300);
  assert.deepEqual([s().in, s().buys], [500, [200, 300]]);
  N.rebuy(s());
  N.rebuy(s());
  assert.deepEqual([s().in, s().id], [200, id], "the first one stays");
  N.saveSession({ ...s(), in: 350 });
  assert.equal(N.buysOf(s()), null);
});
test("a hand of the running session has no grade until the session has ended", async () => {
  clear();
  const id = N.saveSession({ start: Date.now(), sb: 1, bb: 2, n: 6, in: 200 });
  const x = { site: "Mine", id: "1", when: 1, session: id, cur: "$", sb: 1, bb: 2, n: 6, hero: 3, cards: [0, 5], board: [], stacks: [100, 100, 100, 100, 100, 100], net: 0, acts: [{ p: 0, s: 0, t: "f" }, { p: 1, s: 0, t: "f" }, { p: 2, s: 0, t: "f" }, { p: 3, s: 0, t: "f" }] };
  assert.equal(N.held(x), true);
  assert.deepEqual(await O.grades(x), []);
  assert.equal((await O.ownLeaks([x])).hands, 0);
  N.saveSession({ ...N.sessions()[0], end: Date.now(), out: 0 });
  assert.equal(N.held(x), false);
  assert.equal(N.held({ ...x, session: undefined }), false);
});
test("money and play are said apart, and luck is called luck", () => {
  const s = { start: 0, end: 4 * HOUR, sb: 1, bb: 2, n: 8, in: 200, out: 320 };
  assert.match(A.luckSay(s), /by about \$200, up or down.*Yours is within that\. One session says nothing/);
  assert.match(A.luckSay({ ...s, out: 550 }), /every third session/);
  assert.equal(A.luckSay({ ...s, end: undefined, out: undefined }), "");
  assert.doesNotMatch(A.luckSay(s), /an hour|per hour/);
  assert.equal(A.handSay({ n: 2, bad: { grade: "mistake" } }, 40), "A mistake, and lucky to win");
  assert.equal(A.handSay({ n: 2, bad: null }, -90), "No mistake found, lost anyway");
  assert.equal(A.handSay({ n: 1, bad: null }, 10, true), "No mistake so far");
  assert.equal(A.handSay({ n: 0, bad: null }, 10), "Not graded");
  assert.match(A.playSay({ n: 5, wrong: 2 }), /^2 of 5 graded decisions were wrong\..*not how you played all night/);
  assert.match(A.playSay({ n: 1, wrong: 1 }), /^The one graded decision was wrong/);
});
