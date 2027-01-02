// Beginner mode (web/js/beginner.js): what is dealt at each step, how the next step comes, and that nothing of it is there with the mode off.
import test, { after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { load, drills as D, model as M, stop } from "../tutor/app.mjs";
import { seeded } from "../tutor/reasons.mjs";
after(stop);
globalThis.pokeyAllSpots = false; // as players have it: only spots the solver is sure of

const store = await load("store.js");
const B = await load("beginner.js");
const { endlessMix } = await load("mix.js");
const { settings, setSetting } = await load("settings.js");
const { plan } = await load("daily.js");
const { opening } = await load("tutor-lead.js");
const { TEACH, taught } = await load("beginner-words.js");
const { keyOf, requestFor } = await load("study-tutor.js");
const { nextUp } = await load("next.js");
const { sureLine } = await load("trust.js");
await D.flopsIn;
store.status.state = "local";

let t = 1;
/** Answers as Practice stores them. */
const play = (l, more) => store.put("sessions", `s${t}`, { start: t, drill: "endless", mode: "endless", hands: l.map(([st, g]) => ({ t: t++, d: "open", s: 0, c: [0, 21], b: [], a: g === "best" || g === "unsure" ? 0 : 1, acts: ["f", "r2.5"], f: [100, 0], k: "pf|", p: "UTG", g, ...(st && { st }), ...more })) });
const wipe = () => { for (const k of ["sessions", "cards", "meta"]) for (const x of store.all(k)) store.remove(k, x.id); };
beforeEach(wipe);
const right = (n, st = 1) => Array(n).fill([st, "best"]);
const wrong = (n, st = 1) => Array(n).fill([st, "mistake"]);

/** Worked out here anew: how far the best kind of play is ahead, of the pot or of what a call can win. */
function lead(d) {
  const by = {};
  d.acts.forEach((a, i) => (by[M.kindOf(a)] = Math.max(by[M.kindOf(a)] ?? -1e9, d.ev[i])));
  const [x, y] = Object.values(by).sort((p, q) => q - p);
  return (x - y) / Math.max(d.toCall > 0 ? M.price(d).win : d.pot, 1);
}
/** Every other kind of play, as it would be graded. */
const others = (d) => { const top = M.kindOf(d.acts[M.mainOf(d)]); return d.acts.flatMap((a, i) => (M.kindOf(a) === top ? [] : [M.grade(d, i, { simple: true })])); };

test("off unless the player turns it on, and off it changes nothing", async () => {
  assert.equal(settings().beginner, false);
  assert.deepEqual([B.isBeginner(), B.narrow(), B.simple(), B.figures()], [false, null, false, true]);
  const opt = { level: 3, tend: "fold", pos: {} };
  assert.equal(B.eased({ id: "open" }, opt), opt, "the options for dealing are the very same");
  assert.equal(B.within(D.DRILLS), D.DRILLS);
  assert.equal(taught("x"), "x");
  setSetting("simple", true);
  setSetting("showEv", false);
  assert.deepEqual([B.simple(), B.figures()], [true, false], "the settings of before count as before");
  const d = await D.drill("open").make({});
  assert.equal(d.step, undefined);
  assert.ok(!("st" in M.attempt(d, 0)), "nothing new is stored with an answer");
  assert.ok(!opening({ decision: d, chosen: 0 }).note.includes("beginner"));
});
test("turning it on and off keeps every other setting", () => {
  store.put("meta", "settings", { theme: "light", game: "live12", simple: true, showEv: false, timer: 10 });
  B.setBeginner(true);
  B.setBeginner(false);
  const { theme, game, simple, showEv, timer, beginner } = store.get("meta", "settings");
  assert.deepEqual({ theme, game, simple, showEv, timer, beginner }, { theme: "light", game: "live12", simple: true, showEv: false, timer: 10, beginner: false });
  // "With sizes" and "with values" are what everybody has. Once touched and put back they must not keep the mode from its simpler buttons.
  store.put("meta", "settings", { simple: false, showEv: true });
  B.setBeginner(true);
  assert.deepEqual([B.simple(), B.figures()], [true, false]);
  setSetting("simple", false); // asked for while the mode is on: that counts
  setSetting("showEv", true);
  assert.deepEqual([B.simple(), B.figures()], [false, true]);
});
test("the next step: 10 right of the last 12, counted from the answers alone", () => {
  B.setBeginner(true);
  const at = (l) => (wipe(), B.setBeginner(true), play(l), B.standing().n);
  assert.equal(at([]), 1);
  assert.equal(at(right(9)), 1);
  assert.equal(at(right(10)), 2);
  assert.equal(at([...right(5), ...wrong(2), ...right(5)]), 2);
  assert.equal(at([...right(5), ...wrong(3), ...right(5)]), 1);
  assert.equal(at([...wrong(30), ...right(10)]), 2, "old mistakes do not hold anybody back");
  assert.equal(at([...right(10), ...right(10)]), 2, "spots of the first step do not count for the second");
  assert.equal(at([...right(10), ...right(10, 2), ...right(10, 3)]), 4);
  assert.equal(at(right(40, 0)), 1, "nor does what was not dealt for a step");
  assert.equal(at([...right(9), [1, "unsure"], [1, "unsure"]]), 1, "nor an answer without a grade");
  assert.equal(at([...right(9), [1, "inaccuracy"]]), 1, "nor a small mistake");
  // Ten right answers on a river, which had grades once, and ten outside the big blind against a raise.
  globalThis.pokeyLate = {}; // as shipped
  for (const x of [{ s: 3, b: [0, 5, 10, 15, 20], k: "btn-bb-Kd8c5h|0.1", acts: ["f", "c"] }, { k: "pf|r2.5", acts: ["f", "c", "r8"], f: [100, 0, 0] }]) {
    at([]);
    play(right(10), x);
    assert.deepEqual([B.standing().n, B.standing().of], [1, 0], `nor an old answer of a spot that has no grades any more: ${x.k}`);
  }
  at([...right(10), ...right(10, 2), ...right(10, 3)]);
  assert.equal(B.narrow(), null, "after the last step nothing is left out");
  assert.equal(B.eased({ id: "open" }, { level: 3 }).level, 2, "but it does not jump to the hardest mix");
});

for (const step of B.STEPS.slice(0, 3)) test(`step ${step.n}: only clear hands, and no play is the answer every time`, async () => {
  let n = 0;
  for (const id of step.drills.filter((x) => ["open", "bb-defend", "vs-cbet"].includes(x))) {
    const by = {};
    let clear = 0;
    for (let i = 0; i < 80; i++) {
      seeded(i * 7919 + step.n);
      const d = await D.drill(id).make({ level: 1, stored: true, clear: step });
      const k = M.kindOf(d.acts[M.mainOf(d)]);
      by[k] = (by[k] || 0) + 1;
      n++;
      if (!d.step) continue;
      clear++;
      const l = others(d);
      const known = l.filter(M.counts);
      assert.ok(M.counts(M.grade(d, M.mainOf(d))) && known.length, d.key);
      assert.ok(known.every((g) => g.score <= (!d.street && step.n === 3 ? 60 : 25)), `${d.key}: ${l.map((g) => g.grade)}`);
      if (d.street || step.n === 1) assert.equal(known.length, l.length, d.key);
      if (d.street) assert.ok(lead(d) >= step.lead - 1e-9 && lead(d) >= 2 * M.margin(d) - 1e-9, `${d.key}: ${lead(d)}`);
      assert.ok(d.street ? D.isSure(M.attempt(d, 0)) : sureLine(d.line, { n: d.seats.length }), "and one the solver is sure of");
    }
    assert.ok(clear >= 78, `${id}: ${clear} of 80 are clear`);
    assert.ok(Object.values(by).every((x) => x <= 60) && Object.keys(by).length > 1, `${id}: ${JSON.stringify(by)}`);
  }
  assert.ok(n >= 160);
});
test("Endless keeps to the step, begins before the flop, and is quick", async () => {
  B.setBeginner(true);
  seeded(11);
  const stopper = new AbortController();
  const mix = endlessMix();
  const l = [];
  const ms = [];
  for (let i = 0; i < 60; i++) {
    const at = performance.now();
    l.push(await mix.source({ avoid: new Set(l.map((d) => d.sig)), flops: [], signal: stopper.signal, fast: true }));
    ms.push(performance.now() - at);
  }
  stopper.abort();
  assert.ok(l.slice(0, 4).every((d) => !d.street), "the first four are before the flop");
  assert.deepEqual([...new Set(l.map((d) => d.drill))].sort(), ["open", "vs-cbet"]);
  assert.ok(l.filter((d) => d.step === 1).length >= 57);
  assert.ok(ms.slice(5).sort((a, b) => a - b)[27] < 60, "half of them within 60 ms");
});
test("the day's session keeps to the step and asks nothing about ranges", () => {
  B.setBeginner(true);
  const pr = D.profile([]);
  const { todo } = plan(pr, [], B.within(D.DRILLS), D.ALIKE, { asks: 0 });
  assert.equal(todo.length, 16);
  assert.deepEqual([...new Set(todo.map((x) => x.id))].sort(), ["open", "vs-cbet"]);
  assert.equal(plan(pr, [], D.DRILLS, D.ALIKE).todo.filter((x) => x.t === "ask").length, 2, "for everybody else as before");
});
test("a drill that no step holds is dealt easy, not refused", async () => {
  B.setBeginner(true);
  const o = B.eased({ id: "cbet-ip" }, { level: 3, tend: "check" });
  assert.deepEqual([o.level, o.clear], [1, undefined]);
  assert.ok((await D.drill("cbet-ip").make({ ...o, stored: true })).acts.length > 1);
});
test("a missed hand comes back as clear as the step, or as itself", async () => {
  B.setBeginner(true);
  for (const id of ["open", "vs-cbet"]) for (let i = 0; i < 12; i++) {
    seeded(i + 100);
    const d = await D.drill(id).make({ level: 1, stored: true, clear: B.STEPS[0] });
    const a = M.attempt(d, 0);
    const again = await D.similar(a, { now: true });
    assert.ok(B.clearHand(again, B.STEPS[0]) || again.key === a.k, `${a.k} and ${again.key}`);
  }
});
test("Claude is told, and an answer written for one player is not shown to the other", async () => {
  const d = await D.drill("open").make({});
  const before = opening({ decision: d, chosen: 0 }).note;
  B.setBeginner(true);
  assert.equal(opening({ decision: d, chosen: 0 }).note, `${before}\n\n${TEACH}`);
  const { Chat } = await load("tutor.js");
  const chat = new Chat({ kind: "topic", title: "Position", facts: [] });
  chat.turns.push({ role: "user", text: "Why?" });
  const first = chat.messages(null)[0].content;
  assert.ok(first.includes(TEACH));
  B.setBeginner(false);
  assert.equal(chat.messages(null)[0].content, first, "a talk that has begun keeps its first message");
  const other = new Chat({ kind: "topic", title: "Position", facts: [] });
  assert.ok(!other.messages(null)[0].content.includes("beginner"));
  assert.match(TEACH, /wrong play is called wrong in the first sentence/);
  // Study: the same place has another key, and its request the same rules with these behind them.
  const { openingChart } = await load("seats.js");
  const at = { pf: await openingChart([], {}), line: [], stack: 100, players: 6 };
  const x = { text: "A few words.", change: "" };
  const ask = async () => [keyOf(at, null, null, x, "NL10"), (await requestFor(at, x)).turns[0].content];
  const [k0, r0] = await ask();
  B.setBeginner(true);
  const [k1, r1] = await ask();
  assert.equal(k1, `${k0}|new`);
  assert.ok(r1.includes(TEACH) && r1.replace(`\n\n${TEACH}`, "") === r0);
});
test("Home leads a new player to the clear hands, and everybody else to the starting check", async () => {
  assert.equal((await nextUp({ make: false })).list[0].id, "check");
  B.setBeginner(true);
  const { list } = await nextUp({ make: false });
  assert.equal(list[0].id, "endless");
  assert.equal(list.filter((x) => x.id === "endless").length, 1);
  assert.ok(!list.some((x) => x.id === "check"));
});
