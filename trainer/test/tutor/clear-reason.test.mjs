// Three things an answer owes the player. A good pair with a weak kicker that checks because of what comes after the call says so, and only such a hand does. In the big blind no rule calls
// a fold close that the grade calls wrong, and an opening hand names the hand where the line runs. And nothing is said that the table shows anyway.
//   HANDS=60 SEED=9 node test/tutor/clear-reason.test.mjs   more hands, others
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { C, TIPS, dealt, drills, faults, judge, load, seldom, settledPrice, show, stop, texts } from "./dealt-words.mjs";
const { plainPost, plainPre } = await import("./plain-claims.mjs");
const { preTruth, preVerdicts } = await import("./pre-claims.mjs");
const { LINE } = await import("./weak-words.mjs");
const { loadBB } = await load("bb-exact.js");
const { lineSay } = await load("plain.js");
const { counts, grade, mainOf } = await load("model.js");
const { meetLow } = await load("low-stakes.js");
after(stop);

const N = +process.env.HANDS || 30;
const SEED = +process.env.SEED || 64;
const bets = await dealt(["cbet-ip"], 3 * N, SEED);
await loadBB();
const before = [];
for (const id of ["open", "bb-defend"]) {
  const avoid = new Set();
  for (let k = 0; k < N; k++) {
    const d = await drills.drill(id).make({ level: 2, avoid, flops: [] }).catch(() => null);
    if (!d) break;
    avoid.add(d.sig);
    await drills.rangeEquity(d);
    await meetLow(d);
    const t = await preTruth(d);
    if (t) before.push({ id, d, t });
  }
}
const post = texts(bets).filter((x) => x.w.plain);
const pre = texts(before).filter((x) => x.w.plain);
const ok = (x, text, tip = "") => (x.d.street ? plainPost({ text, tip }, x.t, x.d, x.i, { TIPS, judge, seldom, settled: settledPrice }) : plainPre({ text, tip }, x.t, x.d, x.i)).find((y) => y.text === (tip || text))?.ok;
const COSTS = "But then the pot is bigger, and the betting that follows costs this hand more than it wins.";

test("no sentence is false or unknown", async () => {
  assert.deepEqual((await faults(bets)).bad, []);
  const bad = [];
  for (const { d, t } of before) for (const x of ((y) => y.r || y)(await preVerdicts(d, t))) if (x.ok === false) bad.push(`${x.kind}: ${x.text}\n${d.key} ${C.names(d.hero.cards)}`);
  assert.deepEqual(bad, []);
});

test("worse hands call and the hand checks all the same: the betting after it is the reason, and only of such hands", () => {
  const grown = post.filter((x) => x.w.plain.code === "grown");
  assert.ok(grown.length >= 3, `${grown.length}`);
  for (const x of grown) {
    assert.ok(x.w.plain.text.includes(COSTS), x.w.plain.text);
    assert.ok(!/one clear reason/.test(x.w.plain.text));
    assert.ok(!ok(x, COSTS.replace("costs this hand more than it wins", "wins this hand more than it costs")), "turned round");
    const any = /(?:Any|Nearly any) other (\S+) that calls/.exec(x.w.plain.text)?.[1];
    if (any) assert.ok(!ok(x, `Any other ${any === "nine" ? "eight" : "nine"} that calls has you beaten.`), "another card");
  }
  // Said of a hand that bets, or that checks for another reason, it is found.
  const others = post.filter((x) => x.i === mainOf(x.d) && ["value", "semi", "bluff", "deny", "neither", "folds", "free"].includes(x.w.plain.code));
  assert.ok(others.length >= N / 2, `${others.length}`);
  for (const x of others) assert.ok(!ok(x, COSTS), `${x.w.plain.code}: ${show(x.d)}`);
});

test("no rule calls it close from the very seat where a fold is graded wrong", () => {
  let n = 0;
  for (const x of pre.filter((y) => y.d.toCall > 0 && y.d.line.some((s) => /^r/.test(s)))) {
    const f = x.d.acts.findIndex((a) => a.t === "f");
    if (!((g) => counts(g) && g.score < 100)(grade(x.d, f))) continue;
    n++;
    const near = /Against ([^.]*) it is close\.$/.exec(x.w.plain.tip)?.[1];
    const foe = x.d.seats[x.d.meet.seat].name;
    assert.ok(!near?.split(/, | and /).includes(foe), `${x.w.plain.text}\n${x.w.plain.tip}`);
    assert.doesNotMatch(x.w.plain.text, /on the edge/);
  }
  assert.ok(n >= N / 3, `${n}`);
});

test("where a neighbour is known it is named, right or wrong, and a hand turned the other way is found", () => {
  const l = pre.filter((x) => ["both", "no open"].includes(x.w.plain.code));
  const named = l.filter((x) => LINE.test(x.w.plain.text));
  assert.ok(l.length >= N / 2 && named.length >= 0.9 * l.length, `${named.length} of ${l.length}`);
  for (const x of l) if (lineSay(x.d)) assert.ok(x.w.plain.text.includes(lineSay(x.d)), `${lineSay(x.d)}\n${x.w.plain.text}`);
  for (const x of named) {
    const s = lineSay(x.d);
    const wrong = s.replace(/^Even (\S+) is (?:only close|a fold) here/, "Even $1 is good enough to raise here").replace(/^Do not go much lower: (\S+) is (?:only close|a fold) here/, "$1 is good enough to raise here");
    if (wrong !== s) assert.ok(!ok(x, wrong), wrong);
  }
});

test("how many players sit behind is not said alone, nor that a straight or a set is strong", () => {
  for (const x of pre) assert.doesNotMatch(x.w.plain.text, /(?:still have to act behind you|left to act)\. [A-Z]/, x.w.plain.text);
  for (const x of post) if (["set", "straight", "flush", "full house", "quads"].includes(C.read(x.d.hero.cards, x.d.board).cat)) assert.doesNotMatch(x.w.plain.text, /^(?:\S+ is an? (?:\S+ )?mistake here\. )?Your [^.]* almost all of [^.]*\. (?!So |But |That )/, x.w.plain.text);
});
