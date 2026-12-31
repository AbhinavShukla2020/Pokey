// What the app says about pots with three and more players has to be true: stored pots and one river solved here, sentence by
// sentence, by the rules of multi-claims.mjs. A sentence without a rule there fails too.
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { stop } from "./app.mjs";
import { dice, everyRule, priceTrap, sample, show, truth, verdicts } from "./multi-claims.mjs";
after(stop);

test("no sentence about a multiway pot is false or unknown", async () => {
  const rnd = dice(8);
  const bad = new Set();
  const kinds = new Set();
  let [n, own, rules] = [0, 0, 0];
  // The river solved here goes by rounds, not by the clock: the same solution every time, also on a busy computer. Seeds 6 and 12 once had
  // a hand on the very line between a mistake and too close to call, and words that did not follow the grade.
  const all = async function* () {
    yield* sample({ per: 14, seed: 3, live: 1, rounds: 200 });
    for (const seed of [6, 12]) for await (const d of sample({ per: 14, seed, live: 1, rounds: 200 })) if (d.key.includes("~")) yield d;
  };
  for await (const d of all()) {
    const t = truth(d, rnd);
    n++, (own += d.key.includes("~"));
    const all = await everyRule(d, t);
    rules += all.length;
    for (const x of [...verdicts(d, t), ...all]) kinds.add(x.kind), !x.ok && bad.add(`${x.kind}: ${x.text}\n${show(d)}`);
  }
  assert.deepEqual([...bad], []);
  assert.ok(n > 80 && own > 5, `${n} decisions, ${own} solved here`);
  assert.ok(rules > 1.8 * n, `${rules} rules to choose from for ${n} decisions`);
  for (const k of ["a real gap", "too rough", "too close", "equity against all", "exact price", "price as a guide", "rule: weak hands fold",
    "plain: uncertain", "plain: too close", "plain: seldom ahead", "plain: ahead of all of them", "plain: who goes on", "plain: what the bettor has", "plain: slip: raised"]) assert.ok(kinds.has(k), k);
  assert.ok([...kinds.keys()].some((k) => /slip, thought/.test(k)), "the idea behind a wrong choice is answered");
});

test("a river check in a crowd comes with a reason, and the reason is true", async (t0) => {
  const { load } = await import("./app.mjs");
  const { why } = await load("why.js");
  const D = await load("drills.js");
  const rnd = dice(4);
  const was = Math.random;
  Math.random = dice(17); // the same hands every time
  t0.after(() => (Math.random = was));
  const kinds = new Set();
  let [n, thin] = [0, 0];
  for (const id of ["mw-bet", "mw-limp", "mw-late"]) for (let k = 0, avoid = new Set(); k < 25; k++) {
    const d = await D.drill(id).make({ level: 2, avoid });
    avoid.add(d.sig);
    const top = d.ev.indexOf(Math.max(...d.ev));
    if (d.acts[top].t !== "x") continue;
    n++, (thin += /no single reason/.test(why(d, top).plain.text));
    for (const x of verdicts(d, truth(d, rnd))) kinds.add(x.kind), assert.ok(x.ok, `${x.kind}: ${x.text}\n${show(d)}`);
  }
  assert.ok(n > 15, `${n} checks`);
  assert.ok(thin <= 0.12 * n, `${thin} of ${n} without a reason`); // where nothing holds, it says so
  assert.ok(kinds.has("plain: the better half beats it") || kinds.has("plain: a free showdown"));
});

test("with bets to come, more equity than the price is never given as a reason to call where calling loses", async (t0) => {
  const { load } = await import("./app.mjs");
  const { why } = await load("why.js");
  const drill = (await load("drills.js")).drill("mw-face");
  const rnd = dice(5);
  let [open, traps] = [0, 0];
  // Such hands are found on turns. The stored ones stand in here for those solved on the device, whether or not they are graded today.
  const row = (await load("multiway-lib.js")).DOUBT.stored[2];
  const was = { ...row };
  t0.after(() => Object.assign(row, was));
  Object.assign(row, { 3: 0.05, 4: 0.05 });
  // Such hands are rare among those that are graded, so go on until one has come up.
  for (let n = 0; n < 250 || (!traps && n < 3000); n++) {
    const d = await drill.make({ level: 3 });
    const t = truth(d, rnd);
    const w = why(d, 0);
    const all = [...w.lines, w.tip].join(" ");
    if (!t.over) open++, assert.doesNotMatch(all, /exact|ends the betting|win at least/, show(d));
    if (priceTrap(d, t)) traps++, assert.match(all, /So a call loses .* although the hand wins more often than the price asks/, show(d));
  }
  assert.ok(open > 100 && traps > 0, `${traps} of ${open}`);
});

test("an action the solution hardly looked at is not called close", async () => {
  const { load } = await import("./app.mjs");
  const { why } = await load("multiway.js");
  let n = 0;
  for await (const d of sample({ per: 4, seed: 5, live: 0 })) {
    const i = d.acts.findIndex((a, k) => a.t === "r" && !a.allin && d.ev[k] < Math.max(...d.ev) - 0.5);
    if (i < 0 || d.multi.node.doubt === null) continue;
    const said = why({ ...d, limits: d.limits.map((l, k) => (d.acts[k].t === "r" ? Infinity : l)) }, i).lines.join(" ");
    assert.doesNotMatch(said, /Too close to call/);
    assert.match(said, /^This solution hardly looked at raising, so it cannot be judged\. Its rough estimate is \S+ bb, against \S+ for \w+\./);
    n++;
  }
  assert.ok(n > 0);
});

test("a loss right at the limit is too close to call, for the words as for the grade", async () => {
  const { load, model } = await import("./app.mjs");
  const { judge } = await load("multiway-lib.js");
  const { verdict } = await load("honest.js");
  const { drills } = await import("./app.mjs");
  await drills.flopsIn;
  for (const loss of [0.4, 0.1 + 0.2, 0.30000000000000004]) assert.equal(judge([3, 3 - loss], [0, 0.3], 1).sure, loss === 0.4);
  // Three plays: each size just over the line of its own, and betting taken as one within it. It is betting that is wrong, not the size.
  const d = await drills.drill("mw-bet").make({ level: 2 });
  const two = { ...d, toCall: 0, acts: [{ t: "x" }, { t: "b", to: 2.5 }, { t: "b", to: 5.6 }], freq: [1, 0, 0], ev: [4.38, 3.89, 3.69], limits: [0.45, 0.47, 0.5], open: undefined, usual: undefined };
  assert.ok([1, 2].every((i) => model.counts(model.grade(two, i)) && model.grade(two, i).score < 100), "both sizes are graded as wrong");
  assert.equal(model.grade(two, 1, { simple: true }).score, 100, "betting as one is not");
  for (const i of [1, 2]) assert.equal(verdict(two, i), "Betting is a mistake here.");
});
