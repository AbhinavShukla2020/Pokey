// node --test "trainer/test/tutor/*.test.mjs"
import "../core/late-on.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { activity, analyse, analysisFacts, compare, sureness, suggestDrills } from "../../web/js/leaks.js";
import { parse } from "../../web/js/cards.js";
import { day } from "../../web/js/util.js";

let clock = 1e12;
const a = (o) => ({ t: (clock += 60000), k: "pf|f f f", d: "btn-rfi", s: 0, c: parse("Ah5h"), b: [], p: "BTN", a: 0, acts: ["f", "r2.5"], f: [0, 100], e: null, g: "best", l: null, pot: 1.5, n: "BTN first in", ...o });
const many = (n, f) => Array.from({ length: n }, (_, i) => a(f(i)));
const run = (...hands) => [{ start: 1e12, drill: "btn-rfi", hands: hands.flat() }];

test("nothing played", () => {
  const r = analyse([]);
  assert.equal(r.hands, 0);
  assert.deepEqual(r.leaks, []);
  assert.deepEqual(suggestDrills(r), []);
  assert.ok(analysisFacts(r).length);
});

test("broken records are left out", () => {
  const r = analyse([{ hands: [{}, { g: "nope" }, a({}), a({ a: 7 }), a({ f: null })] }, {}, null].filter(Boolean));
  assert.equal(r.hands, 1);
});

test("good play has no leaks, however much of it", () => {
  assert.equal(analyse(run(many(200, () => ({ a: 1 })))).leaks.length, 0);
});

test("mixing as the solver does is not a tendency", () => {
  const r = analyse(run(many(100, (i) => ({ a: i % 2, f: [50, 50], g: "best" }))));
  assert.ok(r.tendencies.every((t) => !t.over));
});

test("overfolding is found, measured and named", () => {
  const folds = (n) => analyse(run(many(n, (i) => (i % 3 ? { a: 1 } : { a: 0, g: "blunder" }))));
  // Of somebody who only ever played this one spot nothing else is known, so they are shown a sign first.
  assert.equal(folds(60).signs[0].id, "pre-open-fold"); // all of them in one spot, so it is named after that
  const r = folds(240);
  const t = r.tendencies.find((x) => x.id === "pre");
  assert.equal(t.over, "fold");
  const row = t.rows.find((x) => x.kind === "fold");
  assert.ok(Math.abs(row.you - 1 / 3) < 0.01 && row.solver === 0);
  assert.ok(r.leaks.length >= 1);
  assert.deepEqual(suggestDrills(r)[0].spots, ["rfi"]);
  assert.match(analysisFacts(r).join("\n"), /fold 33% \(solver 0%\)/);
});

test("a drill made for a weakness has a spot its seat can be in", () => {
  // Most of these mistakes were made in the big blind against four different raises, but the single commonest spot is one of the small blind.
  const vs = ["f f f r2.5 f", "f f r2.5 f f", "f r2.5 f f f", "r2.5 f f f f"];
  const r = analyse(run(
    many(200, () => ({ a: 1 })),
    many(60, (i) => ({ p: "BB", k: `pf|${vs[(i >> 1) % 4]}`, n: "BB vs an open", acts: ["f", "c", "r9"], f: [98, 1, 1], a: i % 2, g: i % 2 ? "blunder" : "best" })),
    many(28, (i) => ({ p: "SB", k: "pf|f f f f", n: "SB, first to act", acts: ["f", "c", "r3"], f: [98, 1, 1], a: i % 2, g: i % 2 ? "blunder" : "best" }))));
  const l = [...r.leaks, ...r.signs].find((x) => x.focus.act === "call");
  assert.equal(l.focus.pos, "BB");
  assert.match(l.focus.key, /r2\.5/);
  for (const s of suggestDrills({ ...r, leaks: [l] })) if (s.hero?.[0] === "BB" && s.spots) assert.deepEqual(s.spots, ["vs_open"]);
});

test("a handful of hands makes no claim", () => {
  assert.equal(analyse(run(many(5, () => ({ g: "blunder" })))).leaks.length, 0);
  const r = analyse(run(many(10, () => ({ g: "blunder" }))));
  assert.equal(r.leaks.length, 0);
  assert.match(r.signs[0].detail, /early sign/);
});

test("the costlier leak comes first", () => {
  const post = { s: 1, d: "facing-cbet", n: "BB facing a bet", b: parse("Kd8c5h"), p: "BB", acts: ["f", "c", "r12"], e: [0, 1, 0.5] };
  const r = analyse(run(
    many(60, (i) => ({ a: i % 6 ? 1 : 0, g: i % 6 ? "best" : "inaccuracy" })),
    many(60, (i) => ({ ...post, a: i % 2, f: [0, 100, 0], g: i % 2 ? "best" : "blunder", l: i % 2 ? 0 : 1 }))));
  assert.ok(r.leaks[0].focus.street === 1, r.leaks[0].title);
  assert.ok(r.leaks.every((l, i) => !i || l.weight <= r.leaks[i - 1].weight));
  assert.equal(r.evLost, 30);
  assert.equal(r.evHands, 60);
  assert.equal(r.byDrill[0].id, "facing-cbet");
  assert.deepEqual(r.byStreet.map((s) => s.name), ["Preflop", "Flop"]);
  const specs = suggestDrills(r);
  assert.ok(specs.length >= 2 && specs.length <= 4);
  assert.ok(specs.every((s) => s.name && s.blurb && s.street));
  assert.equal(new Set(specs.map((s) => JSON.stringify(s))).size, specs.length);
});

test("wrong sizes with the right idea", () => {
  const bet = (i) => ({ s: 2, b: parse("Kd8c5h2s"), acts: ["x", "b2", "b6"], f: [10, 85, 5], a: i % 2 ? 1 : 2, g: i % 2 ? "best" : "mistake", l: i % 2 ? 0 : 0.3 });
  const right = () => ({ s: 2, b: parse("Kd8c5h2s"), acts: ["x", "b2", "b6"], f: [10, 5, 85], a: 2, g: "best", l: 0 }); // bets that should be big, and are
  const some = (n, m) => analyse(run(many(m, right), many(n, bet)));
  assert.equal(some(30, 0).signs[0].id, "sizing-big", "with so few answers it stays an early sign");
  assert.equal(some(60, 0).signs[0].id, "sizing-big", "and with nothing to compare it with");
  const l = some(60, 40).leaks.find((x) => x.id === "sizing-big");
  assert.match(l.detail, /big size for 30 of 60 bets that should be smaller/);
  const river = analyse(run(many(60, (i) => ({ ...bet(i), s: 3, b: parse("Kd8c5h2s7d") }))));
  assert.ok([...river.leaks, ...river.signs].every((x) => !x.id.startsWith("sizing")), "nor is a river bet's");
  // The size of a bet on the flop is never marked, so nothing is said of it either.
  const flop = analyse(run(many(60, (i) => ({ ...bet(i), s: 1, b: parse("Kd8c5h") }))));
  assert.ok([...flop.leaks, ...flop.signs].every((x) => !x.id.startsWith("sizing")));
});

test("being sure and wrong", () => {
  assert.equal(sureness({ conf: "sure" }), "sure");
  assert.equal(sureness({ conf: 0 }), "unsure");
  assert.equal(sureness({}), null);
  const r = analyse(run(many(40, (i) => ({ conf: i % 2 ? "sure" : "guess", g: i % 2 ? "blunder" : "best", a: i % 2 ? 0 : 1 }))));
  assert.equal(r.confidence.sure.score, 0);
  assert.equal(r.confidence.unsure.score, 100);
  // The same mistakes appear once, under the heading that says most.
  assert.equal(r.leaks.length, 1);
  assert.ok(r.moods.every((x) => x.id !== "sure"), "20 are too few to say it");
  const feel = (sure, unsure) => analyse(run(many(120, (i) => (i % sure ? { conf: "sure", a: 1 } : { conf: "sure", g: "blunder" })), many(40, (i) => (i % unsure ? { conf: "guess", a: 1 } : { conf: "guess", g: "blunder" })))).moods.find((x) => x.id === "sure");
  assert.match(feel(4, 4).detail, /^Of the last 120 answers you felt sure about, 30 went wrong\. Of the last 40 you were not sure about, 10 did/);
  assert.equal(feel(4, 2), undefined, "the feeling tells the better answers apart");
  assert.equal(feel(12, 12), undefined, "sure and mostly right");
});

test("old mistakes fade once they are fixed", () => {
  const bad = many(40, () => ({ g: "blunder" }));
  assert.ok(analyse(run(bad)).leaks.length);
  assert.equal(analyse(run(bad, many(400, () => ({ a: 1 })))).leaks.length, 0);
});

test("trend covers every hand once", () => {
  for (const n of [1, 9, 14, 15, 26, 205, 419]) {
    const t = analyse(run(many(n, () => ({})))).trend;
    assert.equal(t.reduce((x, p) => x + p.n, 0), n);
    assert.equal(t.at(-1).end, n);
  }
});

test("compare keeps chance in mind", () => {
  const few = many(4, () => ({ f: [50, 50], a: 0 })).map((h) => ({ ...h, kind: "fold", x: [{ t: "f" }, { t: "r" }] }));
  assert.ok(compare(few, ["fold", "raise"])[0].z < 2);
});

test("streak counts days in a row and forgives an empty today", () => {
  const now = new Date(2026, 4, 20, 12).getTime();
  const at = (d) => a({ t: now - d * 864e5 });
  const r = activity([{ hands: [at(1), at(1), at(2), at(3), at(5)] }], day, now);
  assert.equal(r.streak, 3);
  assert.equal(r.today, 0);
  assert.equal(activity([{ hands: [at(0), at(1)] }], day, now).streak, 2);
});
