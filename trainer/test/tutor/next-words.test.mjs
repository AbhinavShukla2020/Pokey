// Where the play ends: the hand next to the player's own is never cut for want of room, "more bets are coming" says who bets again and which cards help, and against a 3-bet the
// answer names a measured hand next to it. Each of these is found when it is turned into something false.
//   HANDS=40 SEED=9 node test/tutor/next-words.test.mjs   more hands, others
import "../core/late-on.mjs"; // looks at kinds of spots that are closed for players now (trust.js), for itself
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { decision } from "./app.mjs";
import { C, TIPS, asTheyCome, dealt, drills, faults, judge, load, seldom, settledPrice, show, stop, texts } from "./dealt-words.mjs";
const { plainPost, plainPre, sentences } = await import("./plain-claims.mjs");
const { preTruth, preVerdicts } = await import("./pre-claims.mjs");
const { loadBB } = await load("bb-exact.js");
const { nextSay } = await load("plain.js");
const { mainOf } = await load("model.js");
after(stop);

const N = +process.env.HANDS || 20;
const ids = ["vs-cbet", "4bet-pots", "3bet-pots"];
// As they come, for how often something is said, and as Practice chooses them: nothing may be false in either.
const flops = [...(await asTheyCome(ids, N, +process.env.SEED || 21)), ...(await dealt(ids, N, +process.env.SEED || 21))];
await loadBB();
const before = [];
const avoid = new Set();
for (let k = 0; k < 4 * N; k++) {
  const d = await drills.drill("vs-3bet").make({ level: 2, avoid, flops: [] }).catch(() => null);
  if (!d) break; // the kinds of hands there are have all been dealt
  avoid.add(d.sig);
  await drills.rangeEquity(d);
  const t = await preTruth(d);
  if (t) before.push({ id: "vs-3bet", d, t });
}
const said = texts([...flops, ...before]).filter((x) => x.w.plain);
const main = said.filter((x) => x.i === mainOf(x.d));
const ok = (x, text) => (x.d.street ? plainPost({ text, tip: "" }, x.t, x.d, x.i, { TIPS, judge, seldom, settled: settledPrice }) : plainPre({ text, tip: "" }, x.t, x.d, x.i)).find((y) => y.text === text)?.ok;

test("no sentence is false or unknown", async () => {
  assert.deepEqual((await faults(flops)).bad, []);
  const bad = [];
  for (const { d, t } of before) for (const x of ((y) => y.r || y)(await preVerdicts(d, t))) if (x.ok === false) bad.push(`${x.kind}: ${x.text}\n${d.key} ${C.names(d.hero.cards)}`);
  assert.deepEqual(bad, []);
});

test("a hand next to the player's own is always named where there is one", () => {
  const due = main.filter((x) => x.d.street && nextSay(x.d) && !["size", "only", "noise"].includes(x.w.plain.code) && !/uncertain/.test(x.w.plain.text));
  assert.ok(due.length >= N / 2, `${due.length}`);
  for (const x of due) assert.ok(x.w.plain.text.includes(nextSay(x.d)), `${nextSay(x.d)}\n${x.w.plain.text}\n${show(x.d)}`);
});

test("a hand with the price that is beaten by more bets hears where the play ends or who bets again, whatever was chosen", () => {
  const l = said.filter((x) => x.w.plain.code === "later" && x.d.toCall > 0 && x.d.acts[x.i].t !== "r");
  assert.ok(l.length >= 3, `${l.length}`);
  for (const x of l) assert.match(x.w.plain.text.replace(/^\S+ is a (?:big )?mistake here\. /, ""), / here\.| here: it also beats| can bet again on the | can still pass you| cannot stand many| put all the money in, and you act | turn (?:puts|leaves) you | give you a set/, `${x.w.plain.text}\n${show(x.d)}`);
});

test("no rule is given that only says there is none", () => {
  for (const x of said) assert.doesNotMatch(x.w.plain.tip, /^(?:When a solution is not sure|Not every choice has|Where two choices are this close)/, x.d.key);
});

test("an answer fits a phone", () => { for (const x of said) assert.ok(x.w.plain.text.length <= 420, `${x.w.plain.text}\n${x.d.key}`); });

test("who bets again and which cards help: the wrong number, rank or hands are found", () => {
  const l = said.flatMap((x) => sentences(x.w.plain.text).filter((s) => /can bet again on the/.test(s)).map((s) => ({ ...x, s })));
  assert.ok(l.length >= 3, `${l.length}`);
  let caught = 0;
  for (const x of l) {
    assert.equal(ok(x, x.s), true, x.s);
    for (const [re, to] of [[/only two cards improve/, "only five cards improve"], [/only five cards improve/, "only six cards improve"], [/only six cards improve/, "only five cards improve"], [/again on the turn/, "again on the river"], [/like \S+ (or|can)/, "like 32 $1"]]) {
      const y = x.s.replace(re, to);
      if (y !== x.s) { assert.notEqual(ok(x, y), true, y); caught++; }
    }
  }
  assert.ok(caught >= 3, `${caught}`);
});

test("against a 3-bet the next hand is one that was measured, and the other play is found", async (t) => {
  // By our own chart, where hands were measured one by one: what TSolver's says of the next hand is held to its file (standard-claims.mjs).
  globalThis.pokeyTsolver = "off";
  t.after(() => delete globalThis.pokeyTsolver);
  const main = [];
  for (const line of ["f f f r2.5 f r10", "f f f r2.5 r10 f"]) for (const h of ["AhJh", "KhQc", "9h8h", "7h7c", "AhTc", "QhTh", "6h6c", "Ah5h", "KhTh", "JhTh", "5h4h", "AhJc"]) {
    const d = await decision(`pf|${line}`, h).catch(() => null);
    if (!d) continue;
    await drills.rangeEquity(d);
    main.push(...texts([{ id: "vs-3bet", d, t: await preTruth(d) }]).filter((x) => x.w.plain && x.i === mainOf(d)));
  }
  const LINE = /^(?:Even \S+ is (?:a fold|good enough to call)|\S+ is good enough to call|Do not go much lower: \S+ is a fold) here\.$/;
  const l = main.filter((x) => !x.d.street && /^three/.test(x.w.plain.code)).flatMap((x) => sentences(x.w.plain.text).filter((s) => LINE.test(s)).map((s) => ({ ...x, s })));
  assert.ok(l.length >= 3, `${l.length}`);
  for (const x of l) {
    assert.equal(ok(x, x.s), true, x.s);
    const y = /a fold/.test(x.s) ? x.s.replace(/^Do not go much lower: (\S+) is a fold/, "$1 is good enough to call").replace("a fold", "good enough to call") : x.s.replace("good enough to call", "a fold");
    assert.equal(ok(x, y), false, y);
  }
});
