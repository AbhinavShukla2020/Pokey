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
    const judged = l.filter((d) => typeof lookOf(d).marks[k] === "boolean"); // a 3-bet often has no grade, and then it is no success either
    assert.ok(judged.length > 50 && share(judged, (d) => right(d, k)) < 0.7, `${k}: ${share(judged, (d) => right(d, k))} of ${judged.length}`);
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

/* ---------- before the flop, kept to the sure spots as in the app ---------- */

const { lately, turnSay } = await import("../../web/js/pre-sheet.js");
const { sureLine } = await import("../../web/js/trust.js");
/** A run as the app deals it: only sure spots, and what came up before is not dealt again (`keep` hands long). */
const run = async (id, n, opt, keep = 4000) => {
  globalThis.pokeyAllSpots = false;
  const [l, seen] = [[], []];
  let end = null;
  try {
    for (let i = 0; i < n && !end; i++) {
      seeded(i * 104729 + 11);
      await drills.drill(id).make({ stored: true, wide: false, avoid: lately(seen.slice(-keep)), ...opt }).then((d) => (l.push(d), seen.push(d.sig)), (e) => { if (!e.spent) throw e; end = e; });
    }
  } finally {
    globalThis.pokeyAllSpots = true;
  }
  return Object.assign(l, { end, seen });
};
const looks = (l) => ((g) => share(g, (d) => right(d, sayings(d)[0].kind)))(l.filter((d) => typeof lookOf(d).marks[sayings(d)[0].kind] === "boolean"));
const cls = (d) => d.sig.split(":").at(-1);
const readLine = (d) => M.readPreKey(d.key);

test("opens: looks alone are right about half of the time, on Hard and on Adapts, and so is always raising or folding", async () => {
  for (const [opt, n] of [[{ hard: true }, 45], [{ level: 2 }, 80], [{ level: 3 }, 80]]) {
    const l = await run("open", n, opt, opt.hard ? 4000 : 200);
    assert.ok(l.length >= 35, `${JSON.stringify(opt)}: ${l.length}`);
    for (const [what, x] of [["looks", looks(l)], ["raise", share(l, (d) => right(d, "raise"))], ["fold", share(l, (d) => right(d, "fold"))]]) assert.ok(x > 0.35 && x < (what === "looks" ? 0.72 : 0.65), `${JSON.stringify(opt)}, ${what}: ${x}`); // looks: 0.68 over 600 deals since the disputed hands are out (apart.js), which are close ones; 0.63 with them
    assert.ok(share(l, (d) => lookOf(d).trivial) < 0.45); // 0.30 to 0.42 by TSolver's chart, whose hard opens are nearly all raises: without folds that fool nobody, always raising would be right (bot/eval/CHOOSING.md)
  }
});

test("opens: every hard one is dealt before it says that there are no more, how many there were, and only then, if asked, they come again, long after", async () => {
  const l = await run("open", 120, { hard: true });
  const hard = l.filter((d) => d.look.hard);
  assert.ok(l.end && l.end.again && new RegExp(`all ${hard.length} hard hands`).test(l.end.message), l.end?.message);
  assert.equal(new Set(l.seen).size, l.length);
  assert.ok(l.every((d) => !d.before && !d.round));
  globalThis.pokeyAllSpots = false;
  try {
    for (let i = 0; i < 100; i++) {
      seeded(i + 1);
      const d = await drills.drill("open").make({ hard: true, back: true, avoid: lately(l.seen) });
      assert.ok(d.round); // a fold that fools nobody may be among them: choose.js
      assert.equal(!!d.before, l.seen.includes(d.sig));
      assert.ok(!l.seen.slice(-Math.min(20, Math.floor(new Set(l.seen).size / 2))).includes(d.sig), "none of the latest"); // half of what there is, and of opens there are 38 hands on Hard since January 1
      l.seen.push(d.sig);
    }
  } finally {
    globalThis.pokeyAllSpots = true;
  }
});

test("a hand that turns: both answers are clear, both spots are sure ones, and the words fit", async () => {
  const l = await run("bb-defend", 120, { hard: true });
  const turned = l.filter((d) => d.turn);
  assert.ok(turned.length > 6, `${turned.length} of ${l.length}`); // 10: TSolver's chart has one size of the raise, so a hand turns only with the seat that raised
  let said = 0;
  for (const d of turned) {
    const { line, players = 6, stack } = readLine(d);
    assert.ok(sureLine(line, { n: players, stack }) && sureLine(d.turn.line, { n: players }));
    const other = lookOf(await drills.replay({ k: M.preKey(d.turn.line, 100, players), c: d.hero.cards }));
    const me = lookOf(d);
    assert.ok(me.clear && other.clear && (me.best === "fold") !== (other.best === "fold"), d.sig);
    for (const k of d.turn.best) assert.equal(other.marks[k], true, `${d.sig}: ${k} there`);
    const s = turnSay(d.turn);
    if (!s) continue;
    said++;
    assert.match(s, /^Against a raise( from [A-Z0-9]+)?( to [\d.]+ bb)? the same hand is a (fold|call|3-bet)( or a (call|3-bet))?: [a-z ]+(, and [a-z ]+)?\.$/);
    assert.equal(/costs less|more weak/.test(s), other.best !== "fold", s);
    assert.equal(/costs more|fewer weak/.test(s), other.best === "fold", s);
  }
  assert.ok(said > 4, `${said} said`);
  // Neither the size of the raise nor what was right the last time gives the answer away.
  const by = (f) => ((g) => share(g, (d) => right(d, f(d))))(l.filter((d) => typeof lookOf(d).marks[f(d)] === "boolean"));
  const price = by((d) => (/r3/.test(d.key) ? "fold" : /r2( |$)/.test(d.key) ? "call" : sayings(d)[0].kind));
  assert.ok(price < 0.7, `by price alone ${price}`);
  const last = new Map();
  const met = l.flatMap((d) => { const was = last.get(cls(d)); last.set(cls(d), bestOf(d)); return was ? [(was === "fold") === (bestOf(d) === "fold")] : []; });
  // 0.88 by TSolver's chart, 0.8 at most before: with one size of the raise only few hands turn from seat to seat. A weakness that is known, not a wish (bot/eval/TSOLVER-STANDARD.md).
  assert.ok(met.length > 10 && share(met, Boolean) > 0.25 && share(met, Boolean) < 0.92, `the same answer again for ${share(met, Boolean)} of ${met.length}`);
});

test("a missed hand comes back in a clear spot whose answer is about as often the other one, for nearly every hand", async () => {
  const l = (await run("bb-defend", 60, { hard: true })).filter((d) => d.look.hard);
  assert.ok(l.length > 20);
  const TIMES = 12;
  let [all, turned, moved, stuck, none] = [0, 0, 0, 0, 0];
  globalThis.pokeyAllSpots = false;
  try {
    for (const [i, d] of l.entries()) {
      let mine = 0;
      for (let t = 0; t < TIMES; t++) {
        seeded(i * 31 + t * 7919 + 77);
        const x = await drills.similar({ ...M.attempt(d, 0), d: "bb-defend" }, { other: true, avoid: new Set([d.sig]) });
        const { line, players = 6, stack } = readLine(x);
        assert.ok(sureLine(line, { n: players, stack }));
        // Where nothing else is left near it the very same hand comes back, and Practice drops it (fit in practice.js).
        if (String([...x.hero.cards].sort()) === String([...d.hero.cards].sort())) { none++; continue; }
        const other = (bestOf(x) === "fold") !== (bestOf(d) === "fold");
        all++;
        mine += other;
        if (x.moved) moved++, assert.equal(cls(x), cls(d)), assert.notEqual(x.key, d.key);
        if (x.near) assert.equal(x.key, d.key), assert.notEqual(cls(x), cls(d)), assert.ok(other);
        if (x.moved || x.near) assert.ok(lookOf(x).clear && (other || !lookOf(x).trivial));
      }
      turned += mine;
      stuck += !mine || mine === TIMES;
    }
  } finally {
    globalThis.pokeyAllSpots = true;
  }
  assert.ok(turned / all > 0.4 && turned / all < 0.6, `${turned} of ${all} turned`);
  assert.ok(none <= 0.03 * all, `${none} times nothing was found`);
  assert.ok(moved > all / 3 && stuck <= l.length / 10, `${stuck} of ${l.length} always come back with one answer`);
});

test("a missed flop hand comes back as one that can be missed, the answer about as often the other one", async () => {
  globalThis.pokeyAllSpots = false;
  try {
    for (const id of ["cbet-ip", "vs-cbet"]) {
      const l = (await dealt(id, 14, { hard: true })).filter((d) => lookOf(d).clear);
      assert.ok(l.length > 8, `${id}: ${l.length}`);
      const quiet = (d) => bestOf(d) === (d.toCall > 0 ? "fold" : "check");
      let [all, turned, hard] = [0, 0, 0];
      for (const [i, d] of l.entries()) {
        for (let t = 0; t < 6; t++) {
          seeded(i * 31 + t * 7919 + 77);
          const x = await drills.similar({ ...M.attempt(d, 0), d: id }, { other: true, hard: true, avoid: new Set([d.sig]) });
          if (!x.near && !x.paired) continue; // the same hand, which Practice drops: nothing fits
          assert.notDeepEqual([...x.hero.cards].sort(), [...d.hero.cards].sort());
          assert.ok(lookOf(x).clear && !M.doubtful(x, M.mainOf(x)));
          hard += lookOf(x).hard;
          if (x.near) assert.deepEqual([...x.board].sort(), [...d.board].sort());
          all++;
          turned += quiet(x) !== quiet(d);
        }
      }
      assert.ok(all > 5 * l.length, `${id}: only ${all} of ${6 * l.length} come back`);
      assert.ok(hard / all > 0.25, `${id}: only ${hard} of ${all} hard`);
      console.log(id, { hands: l.length, all, turned, hard });
      assert.ok(turned / all > 0.3 && turned / all < 0.7, `${id}: ${turned} of ${all} turned`);
    }
  } finally {
    globalThis.pokeyAllSpots = true;
  }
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
