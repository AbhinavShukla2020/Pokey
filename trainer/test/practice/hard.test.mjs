// What makes a hand hard, how Practice deals such hands, and that nobody is called worse for choosing them.
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";

process.env.FLOPS = fileURLToPath(new URL("../tutor/claims/", import.meta.url));
globalThis.pokeyAllSpots = true;
const { drills, model: M, stop } = await import("../tutor/app.mjs");
const { seeded } = await import("../tutor/reasons.mjs");
const { lookOf, hardSay, sayings, sayingsOf, HABITS } = await import("../../web/js/habits.js");
const { analyse, flatten, averaged, rated } = await import("../../web/js/leaks.js");
const { direction } = await import("../../web/js/skills.js");
const { isTough } = await import("../../web/js/patterns.js");
const { parse } = await import("../../web/js/cards.js");
const { holding } = await import("../../web/js/multiway-lib.js");
after(stop);

const dealt = async (id, n, opt = {}) => {
  const l = [];
  const avoid = new Set();
  let spent = 0;
  for (let i = 0; i < n; i++) {
    seeded(i * 7919 + 5);
    try {
      l.push(await drills.drill(id).make({ stored: true, avoid, ...opt }));
      avoid.add(l.at(-1).sig);
    } catch (e) {
      if (!e.spent) throw e;
      spent++;
    }
  }
  return Object.assign(l, { spent });
};
const share = (l, f) => l.filter(f).length / l.length;
const right = (d, kind) => lookOf(d).marks[kind] !== false;
const bestOf = (d) => M.kindOf(d.acts[M.mainOf(d)]);

test("hard means: the grade is clear and at least half of the simple players are wrong", async () => {
  const l = await dealt("vs-cbet", 60, { level: 3 });
  for (const d of l) {
    const x = lookOf(d);
    const marks = Object.fromEntries(M.byKind(d).map((g) => [g.kind, M.grade(d, g.i, { simple: true })]));
    const wrong = sayings(d).filter((s) => M.counts(marks[s.kind]) && marks[s.kind].score < 100).length;
    assert.equal(x.wrong, wrong);
    assert.equal(x.trivial, wrong === 0);
    if (x.hard) assert.ok(M.counts(marks[x.best]) && marks[x.best].score === 100 && wrong * 2 >= HABITS.after.length);
  }
  assert.ok(l.some((d) => lookOf(d).hard));
});

test("from level 2 on trivial hands are rare and hard ones come often", async () => {
  const plain = await dealt("vs-cbet", 120, { tells: () => 1 });
  for (const [level, least] of [[2, 0.2], [3, 0.4]]) {
    const l = await dealt("vs-cbet", 120, { level });
    const [hard, dull] = [share(l, (d) => lookOf(d).hard), share(l, (d) => lookOf(d).trivial)];
    assert.ok(hard > least && dull < 0.25 && dull < share(plain, (d) => lookOf(d).trivial), `level ${level}: ${hard} hard, ${dull} trivial`);
  }
});

test("Hard: hard hands and their look-alikes only, no hand twice, and it says when there are no more", async () => {
  for (const id of ["vs-cbet", "bb-defend", "open"]) {
    const l = await dealt(id, 120, { hard: true });
    assert.ok(l.every((d) => d.picked && (d.look.hard || d.look.twin)), id);
    assert.equal(new Set(l.map((d) => d.sig)).size, l.length, id);
    assert.ok(l.length > 10, `${id}: ${l.length}`);
  }
  const all = { has: () => true, add() {}, [Symbol.iterator]: function* () {} };
  await assert.rejects(drills.drill("open").make({ hard: true, avoid: all }), (e) => e.spent === true && /^[A-Z].*hard/.test(e.message));
});

test("no blind habit does well on Hard, and neither does the opposite of the plain play", async () => {
  const l = [...(await dealt("vs-cbet", 120, { hard: true })), ...(await dealt("bb-defend", 100, { hard: true }))];
  for (const k of ["fold", "call", "raise"]) {
    assert.ok(share(l, (d) => right(d, k)) < 0.7, `${k}: ${share(l, (d) => right(d, k))}`);
    assert.ok(share(l, (d) => bestOf(d) === k) > 0.08, `${k} is the answer too seldom`);
  }
  const against = share(l, (d) => right(d, sayings(d)[0].kind === "fold" ? "call" : "fold"));
  assert.ok(against < 0.72, `opposite: ${against}`);
});

test("flop bets have look-alikes too, or the opposite of what a hand looks like would always be right", async () => {
  const l = await dealt("cbet-ip", 60, { hard: true });
  assert.ok(l.length > 40 && share(l, (d) => d.look.twin) > 0.25, `${share(l, (d) => d.look.twin)} of ${l.length}`);
  assert.ok(l.filter((d) => d.look.twin).every((d) => !d.look.hard && d.look.plain));
});

test("Adapts at level 3: on flops the opposite of the plain play is no way to win either, and trivial hands stay rare", async () => {
  const l = [...(await dealt("cbet-ip", 100, { level: 3 })), ...(await dealt("vs-cbet", 100, { level: 3 }))].filter((d) => lookOf(d).clear);
  const plain = share(l, (d) => lookOf(d).plain);
  assert.ok(l.length > 120 && plain > 0.35 && plain < 0.65, `the plain play is right for ${plain} of ${l.length}`);
  assert.ok(share(l, (d) => lookOf(d).trivial && !d.look.twin) < 0.15);
});

test("the reason is given for hard hands only, and says what is true of the hand", async () => {
  const l = [...(await dealt("vs-cbet", 60, { hard: true })), ...(await dealt("open", 30, { hard: true }))];
  for (const d of l) {
    const s = hardSay(d, holding, d.look);
    if (!d.look.hard) assert.equal(s, "");
    if (!s) continue;
    assert.match(s, /^Looks like a (fold|check|call|bet|raise)/);
    assert.equal(d.look.marks[d.look.seems], false, "the play it looks like is graded wrong");
    assert.doesNotMatch(s, /undefined|null|\d%/);
  }
});

test("nothing is said that a player who thinks would not agree with", () => {
  const say = (o) => hardSay({ acts: [], hero: { cards: parse(o.c) }, board: parse(o.b || ""), street: Math.max(0, (o.b || "").length / 2 - 2), toCall: o.b && o.best !== "raise" ? 1 : 0 }, holding,
    { hard: true, seems: o.seems, best: o.best, marks: { [o.seems]: false, [o.best]: true } });
  assert.equal(say({ c: "Qc9c", seems: "fold", best: "raise" }), "", "no flaw to be seen");
  assert.match(say({ c: "JcTd", seems: "fold", best: "raise" }), /suits differ/);
  assert.equal(say({ c: "AhKc", b: "QcJh7h5h", seems: "check", best: "raise" }), "", "a big draw may well look like a bet");
  assert.match(say({ c: "KhTs", b: "AsQd8c", seems: "fold", best: "call" }), /king high and a gutshot/);
  // The nut flush over a bet: raising it is no trick, so the hand is not a hard one.
  const d = { street: 3, hero: { cards: parse("AhQh"), seat: 1 }, board: parse("Kh9h3h5cAc"), acts: [{ t: "f" }, { t: "c" }, { t: "r" }], toCall: 3, raiser: false };
  assert.ok(sayings(d).filter((x) => x.kind === "raise").length >= 4);
});

/* ---------- scores ---------- */

const DAY = 864e5;
const card = (s) => parse(s);
/** Second pair on a dry flop, facing a bet: the basic rules call. `hard`: a fold is right. */
const facing = (hard, ok, t, hc) => ({ t, s: 1, d: "vs-cbet", n: "Facing a bet", k: "bb|f f f r2.5 f c", p: "BB", c: card("8h7d"), b: card("Kc8s2d"), pot: 8, acts: ["f", "c"],
  f: hard ? [100, 0] : [0, 100], e: hard ? [0, -0.5] : [0, 1.2], a: ok === hard ? 0 : 1, g: ok ? "best" : "mistake", l: ok ? 0 : hard ? 0.5 : 1.2, ...(hc && { hc: 1 }) });

test("a stored answer says by itself whether the hand was hard", () => {
  const [h, e] = flatten([{ hands: [facing(true, true, 1), facing(false, true, 2)] }]);
  assert.equal(sayingsOf(h)[0].kind, "call");
  assert.equal(isTough(h), true);
  assert.equal(isTough(e), false);
});

test("a steady player who changes to Hard is not called worse", () => {
  // Plain hands right nine times out of ten, hard ones four times out of ten, before and after.
  const now = 400 * DAY;
  const plain = (n, from) => Array.from({ length: n }, (_, i) => facing(false, i % 10 !== 0, from + i));
  const hard = (n, from) => Array.from({ length: n }, (_, i) => facing(true, i % 10 < 4, from + i, true));
  const [was, is] = [[{ hands: plain(200, now) }], [{ hands: [...plain(200, now), ...hard(150, now + 1000)] }]];
  const [before, later] = [flatten(was), flatten(is)];
  assert.equal(averaged(later).length, averaged(before).length);
  assert.equal(later.filter(rated).length, before.filter(rated).length);
  assert.notEqual(direction(later, 100).say, "down");
  const [a, b] = [analyse(was), analyse(is)];
  assert.equal(b.tough.chosen, 150);
  assert.ok(b.tough.score < 60);
  assert.equal(b.score, a.score);
  assert.equal(drills.profile(is, b).score, drills.profile(was, a).score);
  assert.equal(drills.profile(is, b).level >= 2, drills.profile(was, a).level >= 2, "the level does not fall to the easiest");
  assert.deepEqual(b.leaks?.map((x) => x.title), a.leaks?.map((x) => x.title));
});

test("who has only played Hard: no jump by one plain answer, no fall to the easiest hands, and it is told what the score is over", () => {
  const now = 400 * DAY;
  const hard = Array.from({ length: 120 }, (_, i) => facing(true, i % 10 < 4, now + i, true));
  const plain = (n) => Array.from({ length: n }, (_, i) => facing(false, i % 10 !== 0, now + 1000 + i));
  const at = (n) => { const s = [{ hands: [...hard, ...plain(n)] }]; const a = analyse(s); return { a, p: drills.profile(s, a) }; };
  assert.equal(at(0).a.tough.inAll, true);
  assert.ok(Math.abs(at(1).a.score - at(0).a.score) <= 2);
  for (const n of [0, 1, 14]) assert.equal(Math.round(at(n).p.level), 2, `${n} plain answers`);
  assert.ok(!at(20).a.tough.inAll && at(20).a.score > 85);
  const later = analyse([{ hands: [...plain(100), ...hard.map((h) => ({ ...h, t: h.t + 5000 }))] }]);
  assert.ok(Math.abs(later.recent.score - later.recent.before) <= 10, "fifty hands on Hard are not held against plain ones");
});

test("the level stays below the hardest for somebody who always bets, whatever the score", () => {
  // Hands that may be bet or checked: neither is ever marked wrong, and the solver bets a third of them.
  const free = (i, bet) => ({ t: 400 * DAY + i, s: 1, d: "cbet-ip", n: "Your bet", k: `btn${i}|0`, p: "BTN", c: card("9h8h"), b: card("Kc7s2d"), pot: 5.5, acts: ["x", "b1.8"], f: [67, 33], e: [2, 2], a: +bet, g: "best", l: 0 });
  const level = (f) => drills.profile([{ hands: Array.from({ length: 80 }, (_, i) => free(i, f(i))) }]).level;
  assert.equal(level((i) => i % 3 === 0), 3);
  assert.equal(level(() => true), 2);
});
