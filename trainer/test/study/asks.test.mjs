// When Study asks Claude for a fuller explanation, and when it does not. A pretend clock and a pretend Claude: nothing is ever sent.
//   node --test trainer/test/study/asks.test.mjs
import "../core/late-on.mjs"; // looks at kinds of spots that are closed for players now (trust.js), for itself
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";

process.env.FLOPS = fileURLToPath(new URL("../tutor/claims/", import.meta.url));
const { sample } = await import("../tutor/claims.mjs");
const { cards: C, load, stop, model } = await import("../tutor/app.mjs");
const T = await load("study-tutor.js");
const S = await load("study-say.js");
after(async () => { await stop(); setTimeout(() => process.exit(), 500); }); // a helper of the engine that nobody waits for any more would keep it open

const tick = async () => { for (let i = 0; i < 12; i++) await null; };
function world(o = {}) {
  const w = { t: 0, timers: [], asked: [], said: [], full: true, awake: true, rests: false, ready: true, noted: [], box: {}, day: 0, ...o };
  w.memory = T.memory({ getItem: (k) => w.box[k] ?? null, setItem: (k, v) => (w.box[k] = v) }, () => w.day * 864e5 + 1e12);
  w.teller = T.teller({
    ask: (turns, { signal }) => new Promise((yes, no) => { const me = { turns, signal, yes: (text, more) => yes({ text, ...more }), no }; w.asked.push(me); signal.addEventListener("abort", () => no({ code: "cancelled" })); }),
    ready: async () => w.ready, full: () => w.full, resting: () => w.rests, noted: (e) => w.noted.push(e?.code), awake: () => w.awake, memory: w.memory,
    wait: (f, ms) => { const x = { f, at: w.t + ms }; w.timers.push(x); return x; }, clear: (x) => (w.timers = w.timers.filter((y) => y !== x)),
  });
  w.pass = async (ms) => { w.t += ms; const due = w.timers.filter((x) => x.at <= w.t); w.timers = w.timers.filter((x) => x.at > w.t); due.forEach((x) => x.f()); await tick(); };
  w.look = (key, bad = []) => w.teller.look(key && { key, make: async () => ({ turns: [{ role: "user", content: key }], check: () => bad }) }, (x) => w.said.push([key, x.state, x.text]));
  return w;
}

// All spots before the first test: a wait between tests ends the file early, and the rest would never run.
const spots = [];
for await (const { a, d } of sample(process.env.FLOPS, 23)) {
  const names = d.entry.seats.map((s) => model.seatsOf(d.entry)[s]);
  const at = { v: d.view, tree: d.tree, steps: d.steps, names, title: "A pot", history: d.history };
  const x = await S.sayHand(at, C.classOf(...d.hero.cards), C.combo(...d.hero.cards));
  if (x && !x.uncertain) spots.push({ a, d, at, x });
}

test("only after a second and a half on one spot", async () => {
  const w = world();
  w.look("a");
  await w.pass(1400);
  assert.equal(w.asked.length, 0);
  await w.pass(100);
  assert.equal(w.asked.length, 1);
  w.asked[0].yes("Because.");
  await tick();
  assert.deepEqual(w.said, [["a", "asking", undefined], ["a", "done", "Because."]]);
});
test("clicking through asks nothing", async () => {
  const w = world();
  for (const k of "abcdefgh") { w.look(k); await w.pass(600); }
  assert.equal(w.asked.length, 0);
});
test("moving on gives the request up, and the next waits until it has let go", async () => {
  const w = world();
  w.look("a");
  await w.pass(1500);
  w.look("b");
  assert.equal(w.asked[0].signal.aborted, true);
  await w.pass(1500);
  assert.equal(w.asked.length, 2);
  w.asked[1].yes("B.");
  await tick();
  assert.ok(!w.said.some(([k, s]) => k === "a" && s === "done"));
  assert.deepEqual(w.noted, [undefined], "a cancelled request is no failure");
});
test("one at a time", async () => {
  const w = world();
  let open = 0, most = 0;
  const t = T.teller({ ask: (_, { signal }) => { most = Math.max(most, ++open); return new Promise((yes, no) => signal.addEventListener("abort", () => queueMicrotask(() => (open--, no({ code: "cancelled" }))))); }, ready: async () => true, full: () => true, resting: () => false, noted() {}, awake: () => true, memory: w.memory, wait: (f) => (w.timers.push({ f, at: 0 }), w.timers.at(-1)), clear: (x) => (w.timers = w.timers.filter((y) => y !== x)) });
  for (const k of "abcd") { t.look({ key: k, make: async () => ({ turns: [], check: () => [] }) }, () => {}); await w.pass(0); }
  assert.equal(most, 1);
});
test("the same spot and hand is not paid for twice, also after the page was opened again", async () => {
  const w = world();
  w.look("a");
  await w.pass(1500);
  w.asked[0].yes("Because.");
  await tick();
  w.look("b");
  w.look("a");
  await w.pass(5000);
  assert.equal(w.asked.length, 1);
  assert.deepEqual(w.said.at(-1), ["a", "done", "Because."]);
  const again = world({ box: w.box });
  again.look("a");
  await again.pass(5000);
  assert.equal(again.asked.length, 0);
  assert.deepEqual(again.said, [["a", "done", "Because."]]);
});
test("drawn anew while it waits or asks: neither starts over", async () => {
  const w = world();
  w.look("a");
  await w.pass(1000);
  w.look("a");
  await w.pass(500);
  assert.equal(w.asked.length, 1);
  w.look("a");
  assert.equal(w.asked[0].signal.aborted, false);
  w.asked[0].yes("Because.");
  await tick();
  w.look("a");
  await w.pass(3000);
  assert.equal(w.asked.length, 1);
  assert.equal(w.said.at(-1)[1], "done");
});
test("not while the page is hidden or offline, but after", async () => {
  const w = world({ awake: false });
  w.look("a");
  await w.pass(3000);
  assert.equal(w.asked.length, 0);
  w.awake = true;
  w.teller.wake();
  await w.pass(1400);
  assert.equal(w.asked.length, 0, "a second and a half from then on");
  await w.pass(100);
  assert.equal(w.asked.length, 1);
});
test("Short and Off ask nothing and show nothing kept from Claude", async () => {
  const w = world({ full: false });
  w.memory.put("a", "Kept.");
  w.look("a");
  w.look("b");
  await w.pass(5000);
  assert.deepEqual([w.asked.length, w.said.length], [0, 0]);
});
test("none while Claude rests or is not there, and no message", async () => {
  for (const o of [{ rests: true }, { ready: false }]) {
    const w = world(o);
    w.look("a");
    await w.pass(1500);
    assert.equal(w.asked.length, 0);
    assert.deepEqual(w.said, [["a", "none", undefined]]);
  }
});
test("a limit of its own for each day", async () => {
  const w = world();
  for (let i = 0; i < T.DAILY + 5; i++) { w.look(`k${i}`); await w.pass(1500); w.asked.at(-1).yes("Because."); await tick(); }
  assert.equal(w.asked.length, T.DAILY);
  w.day = 1;
  w.look("tomorrow");
  await w.pass(1500);
  assert.equal(w.asked.length, T.DAILY + 1);
});
test("a failure leaves the app's words, is counted, and is tried again later", async () => {
  const w = world();
  w.look("a");
  await w.pass(1500);
  w.asked[0].no({ code: "rate_limited" });
  await tick();
  assert.deepEqual([w.noted, w.said.at(-1)], [["rate_limited"], ["a", "none", undefined]]);
  w.look("b");
  w.look("a");
  await w.pass(1500);
  assert.equal(w.asked.length, 2);
});
test("an answer that does not pass, or is cut off, is never shown and not paid for again", async () => {
  for (const [bad, more] of [[["figure: 93%"], {}], [[], { truncated: true }]]) {
    const w = world();
    w.look("a", bad);
    await w.pass(1500);
    w.asked[0].yes("You win 93%.", more);
    await tick();
    w.look("b");
    w.look("a");
    await w.pass(1500);
    assert.equal(w.asked.length, 1);
    assert.ok(!w.said.some((x) => x[1] === "done"));
  }
});
test("what is kept: the newest, and nothing from an older request", () => {
  const w = world();
  for (let i = 0; i < T.KEEP + 5; i++) w.memory.put(`k${i}`, "x");
  assert.equal(w.memory.get("k0"), undefined);
  assert.equal(w.memory.get(`k${T.KEEP + 4}`), "x");
  const box = Object.keys(w.box)[0];
  w.box[box] = w.box[box].replace(`"v":${T.VERSION}`, `"v":${T.VERSION - 1}`);
  assert.equal(world({ box: w.box }).memory.get(`k${T.KEEP + 4}`), undefined);
  const none = T.memory({ getItem() { throw 1; }, setItem() { throw 1; } });
  none.put("a", "x");
  assert.equal(none.get("a"), "x", "a device that keeps nothing");
});

test("the key: another hand, solution or stakes is another one", () => {
  const { at, x } = spots[0];
  const k = T.keyOf(at, 5, 7, x, "NL10");
  assert.equal(k, T.keyOf(at, 5, 7, x, "NL10"));
  const v = Object.assign(Object.create(at.v), { mix: [...at.v.mix].map((y) => (y > 0.5 ? y - 0.1 : y + 0.1)) });
  for (const other of [T.keyOf(at, 6, 7, x, "NL10"), T.keyOf(at, 5, 8, x, "NL10"), T.keyOf(at, 5, 7, x, "NL50"), T.keyOf({ ...at, v }, 5, 7, x, "NL10"), T.keyOf({ ...at, tree: { lean: {} } }, 5, 7, x, "NL10")]) assert.notEqual(other, k);
});
test("the request holds the facts, and what comes back is held against them", async () => {
  let [size, caught] = [0, 0];
  for (const { at, x, d } of spots) {
    const topic = async () => ({ facts: [`Board ${C.prettyAll(d.board)}.`, `Solver, whole range: ${d.acts.map((a, i) => `${model.actLabel(a, { pot: d.pot })} ${(d.view.mix[i] * 100).toFixed(1)}%`).join(", ")}.`] });
    const { turns, check } = await T.requestFor(at, x, topic);
    assert.equal(turns.length, 1);
    size += turns[0].content.length;
    assert.ok(turns[0].content.includes(x.text) && turns[0].content.includes("Whole range") === false);
    assert.doesNotMatch(turns[0].content, /undefined|NaN|\[object/);
    assert.deepEqual(check(x.text), [], `the app's own words pass: ${x.text}`);
    caught += check("You win 93.7% of the time here.").length > 0;
    assert.ok(check("Your \u2014 hand is good.").length);
  }
  assert.ok(caught > 0.8 * spots.length, `an invented figure is found ${caught} times of ${spots.length}`);
  const { check } = await T.requestFor(spots[0].at, spots[0].x, async () => ({ facts: ["Hands that call: QQ+, A5s-A2s."] }));
  assert.deepEqual(T.strangers("KK and A4s call, but J9s does not.", "Hands that call: QQ+, A5s-A2s."), ["J9s"]);
  assert.ok(check("Think of J9s and T4o.").length);
  console.log(`${spots.length} requests, about ${Math.round(size / spots.length / 4)} tokens each without Study's own lines on the range`);
});

test("a flop solved with one river size: Claude is told that its bet sizes are not reliable", async () => {
  const { at, x } = spots.find((y) => y.at.v?.street === 1);
  const as = (close) => ({ ...at, v: Object.create(at.v, { close: { value: close } }) });
  const ask = async (close) => (await T.requestFor(as(close), { ...x, d: null }, async () => ({ facts: ["Board."] }))).turns[0].content;
  assert.ok((await ask(0.01)).includes(model.SIZES_SAY));
  assert.ok(!(await ask(undefined)).includes(model.SIZES_SAY));
});
