// The app's explanations before the flop have to be true, with today's charts and whatever charts come next. Real decisions at
// tables of 2, 6, 7 and 8 are explained, and pre-claims.mjs holds every sentence against the charts and against equity.
// What only values can show is left unsaid while data/worth.json is empty, and said as soon as it has the line.
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { cards as C, decision, drills, engine, facts, load, model, stop } from "./app.mjs";

// Made-up values for one line, handed to the app the way data/worth.json hands over real ones.
const LINE = "f f f r2.5 f";
const plain = globalThis.fetch;
globalThis.fetch = async (u) => {
  if (!String(u).endsWith("worth.json")) return plain(u);
  const row = (x) => Array(169).fill(x);
  return { ok: true, json: async () => ({ [`6|100|${LINE}`]: [row(0), row(80), row(-50)] }) };
};
const { dice, judgePre, oddOnes, preSample, preTruth, preVerdicts, showPre, valued } = await import("./pre-claims.mjs");
const { LINES } = await import("./pre-rules.mjs");
const { told, forget } = await load("told.js");
const { why } = await load("why.js");
after(stop);

const NEED_VALUES = /\bbb ahead\b|\bbb apart\b|worth about the same|call (loses|earns) [\d.]+ bb/;

test("no sentence is false, unknown or without proof, and what is out of order is not explained", async () => {
  const bad = [];
  const spots = new Set();
  const tables = new Set();
  let n = 0;
  for await (const { spot, d } of preSample({ lines: 1, hands: 2, seed: 5 })) {
    const t = await preTruth(d);
    const { w, r } = await preVerdicts(d, t);
    n++, spots.add(spot), tables.add(d.seats.length);
    for (const x of r) if (x.ok === false || x.ok === "unproven") bad.push(`${x.kind}: ${x.text}\n${showPre(d)}`);
    if (!d.ev) assert.doesNotMatch(w.lines.join(" "), NEED_VALUES, showPre(d));
    assert.ok(w.lines.length <= 4 && w.lines.every((l) => l && !/undefined|NaN/.test(l)) && (w.tip || ["noise", "standard"].includes(w.plain.code)), showPre(d)); // where TSolver's chart settles nothing there is no rule
  }
  assert.deepEqual(bad, []);
  assert.ok(n > 40 && tables.size === 4, `${n} decisions`);
  for (const k of ["rfi", "vs_open", "vs_3bet", "vs_4bet", "vs_limp", "squeeze", "bvb"]) assert.ok(spots.has(k), k);
});

/** By our own charts: TSolver's brings no values, and none of ours is shown beside it. */
const own = (t) => { globalThis.pokeyTsolver = "off"; t.after(() => delete globalThis.pokeyTsolver); };
test("values are used as soon as the data has them", async (t) => {
  own(t);
  const d = await decision("pf|" + LINE, "KhTh");
  assert.ok(d.ev, "values arrive with the chart");
  await drills.rangeEquity(d);
  const w = why(d, d.freq.indexOf(Math.max(...d.freq)));
  assert.doesNotMatch(w.lines.join(" "), /charts do not say/);
  const none = await decision("pf|f f f r2.5 f|100|8", "KhTh");
  assert.equal(none.ev, null);
});

/** A real decision with an answer and values of our own. */
async function made(hole, freq, ev, worth) {
  const real = Object.assign(await decision("pf|" + LINE, hole), { worth });
  const pad = (l) => real.acts.map((_, i) => l[i] ?? 0);
  const k = C.classOf(...real.hero.cards);
  // The whole family plays the same way, so that nothing is out of order.
  const d = { ...real, freq: pad(freq), ev: ev && pad(ev), view: { ...real.view, grid: real.view.grid.map((q) => q && pad(freq)) } };
  d.view.grid[k] = d.freq;
  const t = await preTruth(d);
  const { r, w } = await preVerdicts(d, t);
  assert.deepEqual(r.filter((x) => x.ok === false && !/line on the chart|how many go on/.test(x.kind)).map((x) => x.text), []);
  return { w, d, t };
}
test("each sentence that needs values says what they say", async (t) => {
  own(t);
  assert.match((await made("Kh7c", [1, 0, 0], [0, -0.4, -1])).w.lines[0], /call loses 0\.40 bb/);
  assert.match((await made("7h2c", [0, 1, 0], [0, 0.03, -1])).w.lines[0], /worth about the same here, 0\.03 bb/);
  assert.match((await made("Kh7c", [1, 0, 0], [0, 0.5, -1])).w.lines[0], /uncertain.*calling comes out 0\.50 bb ahead/);
  assert.match((await made("Kh7c", [1, 0, 0], null)).w.lines[0], /charts do not say/);
  // Played out by itself (defend.js), the loss is known and told below the numbers.
  assert.doesNotMatch((await made("Kh7c", [1, 0, 0], null, [0, -0.6, -1.5])).w.lines[0], /charts do not say/);
});

test("with values for every line, nothing false is said either", async (t) => {
  own(t);
  const rnd = dice(3);
  const kinds = new Set();
  const bad = [];
  for await (const { d: real } of preSample({ tables: [2, 6, 8], lines: 1, hands: 2, seed: 9 })) {
    const d = valued(real, rnd);
    const { r } = await preVerdicts(d, await preTruth(d));
    for (const x of r) kinds.add(x.kind), (x.ok === false || x.ok === "unproven") && bad.push(`${x.kind}: ${x.text}\n${showPre(d)}`);
    assert.doesNotMatch(why(d, 0).lines.join(" "), /charts do not say/);
  }
  assert.deepEqual(bad, []);
  assert.ok(["values against the chart: uncertain", "values: about the same", "values: worth"].every((k) => kinds.has(k)), [...kinds].join(", "));
});

test("a false sentence is found", async () => {
  const d = await decision("pf|f f f r2.5 f|100|8", "KhTh");
  const t = await preTruth(d);
  const say = async (x) => (await judgePre(x, t, d, LINES)).ok;
  assert.equal(await say("You have 91% equity against BTN's range, and the price asks for 5%."), false);
  assert.equal(await say("Everyone folds 99% of the time, and a raise needs 3% to pay for itself. So the folds alone pay for it."), false);
  assert.equal(await say("Folding and calling are worth about the same here, 0.01 bb apart when the hand is played out many times."), false);
  assert.equal(await say("Suited cards are lucky."), false);
});

test("the app and the check agree on what is out of order", async () => {
  for (const line of [[], ["r2.5"], ["r2.5", "r7.5", "f", "f", "f", "f"], ["r2.5", "c", "f", "f"]]) {
    const pf = await engine.preflop(line);
    for (let k = 0; k < 169; k++) if (pf.grid?.[k] && pf.seats[pf.seat].reach[k] >= 0.1) assert.equal(facts.outOfOrder(pf, k) !== null, oddOnes(pf, k).length > 0, `${line.join(" ")} ${C.className(k)}`);
  }
});

test("the reasons are not worked out for somebody who has moved on, and still can be later", async () => {
  const d = await decision("pf|f f r2.5 f", "AhTh");
  await drills.rangeEquity(d, () => false);
  assert.equal(d.meet, undefined);
  await drills.rangeEquity(d);
  assert.ok(d.meet?.raise);
});

test("heads-up the button acts last after the flop", async () => {
  const { reasons } = await load("tutor-why.js");
  const d = await decision("pf|r2.5|100|2", "KhTd");
  assert.match((await reasons(d)).lines.join(" "), /act first against BTN/);
});

test("of rules that fit equally well, the one not read for longest is given", () => {
  forget();
  const l = [["a", "A"], ["b", "B"]];
  const d = {};
  assert.equal(told(d, "x", l)[0], "a");
  assert.equal(told(d, "x", l)[0], "a", "the same decision keeps its rule");
  assert.deepEqual([{}, {}, {}].map((x) => told(x, "x", l)[0]), ["b", "a", "b"]);
  assert.equal(told({}, "x", [l[1]])[0], "b", "a rule is repeated when it is the only one that fits");
  assert.deepEqual(told({}, "x", []), ["", ""]);
  const e = {};
  assert.equal(told(e, "x", [l[1]], 3)[1], "", "an addition stays away when it was read a moment ago");
  assert.equal(told(e, "x", l, 3)[1], "", "and does not come back for the same decision");
  forget();
});
