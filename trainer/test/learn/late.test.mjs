// node --test trainer/test/learn/late.test.mjs
// The lessons on the turn and the river: their rules were measured on what is in the app now, on enough spots, and a few of those
// spots solved again say the same; their questions are new each time, clear by the app's own grading, and about the lesson's subject.
import "../core/late-on.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { madeFrom, measure, plan, rules } from "../../late-measure.mjs"; // sets up the engine as well
import { nested, rng, stopWorkers } from "../core/shim.mjs";

nested.helpers = false;
const { LATE_LESSONS } = await import("../../web/js/late-lessons.js");
const { HANDS, airOn, askLate, riverOf, startsOf } = await import("../../web/js/late.js");
const { COMBOS, parse, read } = await import("../../web/js/cards.js");
const { grade, lateLine } = await import("../../web/js/model.js");
const { KIND, nextQuestion } = await import("../../web/js/lesson-spots.js");
const json = (f) => JSON.parse(fs.readFileSync(new URL(f, import.meta.url)));
const made = json("../../web/data/late-rules.json");
const single = json("late-spots-measured.json");
test.after(() => stopWorkers());

test("the rules were measured with the charts and pots of the app, and the summary is that of the single spots", () => {
  const now = madeFrom();
  for (const x of [made, single]) assert.deepEqual(Object.fromEntries(Object.keys(now).map((k) => [k, x[k]])), now, "run node trainer/late-data.mjs and late-measure.mjs");
  const { preflop, engine } = json("../../web/data/late-spots.json");
  assert.deepEqual({ preflop, engine }, { preflop: now.preflop, engine: now.engine }, "the pots are those of other charts or another engine");
  assert.deepEqual(rules(single.spots), made.rules);
});

test("every figure a lesson draws stands on thirty spots or more", () => {
  let seen = 0;
  for (const l of LATE_LESSONS) for (const b of l.body.filter((x) => x.live === "measured")) {
    const all = made.rules[b.rule];
    const t = b.part ? all[b.part] : all;
    assert.ok(b.short.length > 1 && (b.short.length === t.columns.length || l.id === "howbig"), l.id); // that one leaves the rivers out
    assert.ok(t.columns.every(([, n]) => n >= 30), `${l.id} ${JSON.stringify(t.columns)}`);
    for (const [words, k] of b.held || []) assert.ok(all.held[k]?.[1] >= 30, `${l.id}: ${words}`), seen++;
  }
  assert.ok(seen >= 8);
});

test("spots solved again say what was written down", async () => {
  const list = await plan();
  const turn = list.filter((s) => s.start.id === "bet")[3];
  const rivers = list.filter((s) => /^bet \w+$/.test(s.start.id));
  const quiet = list.filter((s) => s.start.id === "quiet")[7];
  assert.equal(Object.keys(single.spots).length, list.length);
  for (const s of [quiet, turn, rivers[5], rivers[100], rivers[201]]) {
    const [a, b] = [await measure(s), single.spots[s.key]];
    if (s === quiet) {
      for (const k of ["probe", "late"]) assert.ok(Math.abs(a[k].all - b[k].all) < 0.05, `${s.key}: ${k} ${a[k].all}, then ${b[k].all}`);
      continue;
    }
    assert.ok(Math.abs(a.bet.all - b.bet.all) < 0.05, `${s.key}: bets ${a.bet.all}, then ${b.bet.all}`);
    for (const f of b.face || []) {
      const g = a.face.find((x) => Math.abs(x.size - f.size) < 0.01);
      if (g) assert.ok(Math.abs(g.fold - f.fold) < 0.05, `${s.key}: folds ${g.fold}, then ${f.fold}`);
    }
  }
});

test("there are more questions than anybody can use up", async () => {
  assert.ok((await startsOf("bet")).length >= 20);
  for (const id of ["bet bet", "bet quiet"]) assert.ok((await startsOf(id)).length >= 40);
});


for (const l of LATE_LESSONS) test(`${l.id}: its questions are new, clear and to the point`, async () => {
  const rnd = rng(l.id.length * 77 + 5);
  const turn = ["bet", "quiet"].includes(l.prove[0].late.from);
  const used = new Set();
  const kinds = {};
  const boards = new Map(); // board: questions about it
  const seen = (b) => boards.set(b.join(), (boards.get(b.join()) || 0) + 1);
  for (let i = 0; i < (turn ? 8 : 24); i++) {
    const q = await nextQuestion(l.prove, { used, kinds, rnd, at: i });
    assert.ok(!used.has(q.id));
    used.add(q.id);
    kinds[q.kind] = (kinds[q.kind] || 0) + 1;
    if (q.size) {
      seen(q.d.board);
      const { best, other } = q.size;
      const [a, b] = [best, other].map((k) => grade(q.d, k));
      assert.ok(a.score === 100 && b.score < 100 && b.grade !== "unsure", `${q.id}: ${a.grade}, ${b.grade}`);
      assert.equal(q.d.acts[best].to, q.d.acts[q.n.mix.indexOf(Math.max(...q.n.mix.filter((_, k) => q.d.acts[k].t === "b")))].to, "the size asked for is the main one");
      // Turns alone, and only what the rule for the size of a turn bet calls wrong: under 15% of the time, and 4% of the pot behind.
      assert.equal(q.d.board.length, 4);
      assert.ok(q.d.freq[other] < 0.15 && q.d.ev[best] - q.d.ev[other] >= 0.04 * q.d.pot - 1e-9);
      assert.equal(q.options.length, 2);
      assert.equal(q.options.filter((_, k) => q.answer(k).right).length, 1);
      assert.match(q.say, /BB checks\. You are \S+ and will bet\.$/);
    } else if (q.boards) {
      const [a, b] = q.air; // the better bluff and the worse one
      assert.ok(a.on < b.on && a.up > 0.85 && b.up < 0.15);
      for (const h of q.boards) assert.equal(read(h, q.cards.board).group, 0);
      assert.equal(q.options.filter((_, k) => q.answer(k).right).length, 1);
      seen(q.cards.board);
    } else {
      seen(q.d.board);
      const { hands = "all" } = l.prove.map((x) => x.late).find((x) => ["face", "probe"].includes(x.at) === q.d.toCall > 0);
      assert.ok(HANDS[hands](read(q.d.hero.cards, q.d.board)), q.id);
      assert.equal(q.d.board.length, turn ? 4 : 5);
      for (const [k, a] of q.acts.entries()) {
        const g = grade(q.d, k);
        if (g.grade === "unsure") assert.ok(g.under ? !q.answer(k).right : q.answer(k).right && (g.deep || g.anySize || g.near / q.d.pot < lateLine(q.d.street)), `${q.id}: another size of the right play has no verdict, unless it earns less than no bet`);
        if (KIND(a) !== q.kind) assert.ok(g.score < 100 && !q.answer(k).right, `${q.id}: ${a.t} is graded ${g.grade}`);
      }
      assert.ok(q.acts.some((_, k) => q.answer(k).right));
      assert.match(q.say, l.id === "checkedflop" ? /^Raised pot, 100 bb stacks\. BB checks, \S+ checks, turn .+ to act\.$/ : /^Raised pot, 100 bb stacks\. BB checks, \S+ bets .+ to act\.$/);
    }
    for (const k of (q.options || q.acts).keys()) assert.doesNotMatch(q.answer(k).why, /undefined|NaN|\u2014/);
  }
  // Asked without a pause, the next street is seldom there yet: then one board is asked about twice, but never more often.
  assert.ok(Math.max(...boards.values()) <= 2, JSON.stringify([...boards]));
  assert.ok(Object.keys(kinds).length > 1);
});

test("the rivers in the lesson on bluffs show what it says", async () => {
  for (const b of LATE_LESSONS.flatMap((l) => l.body).filter((x) => x.live === "airs")) {
    const air = await airOn(await riverOf(...b.first));
    assert.ok(air.length >= 12);
    const third = Math.floor(air.length / 3);
    const up = (l) => l.reduce((n, h) => n + h.w * h.up, 0) / l.reduce((n, h) => n + h.w, 0);
    assert.ok(up(air.slice(0, third)) > up(air.slice(-third)) + 0.2, b.first.join(" "));
  }
  const { n } = await riverOf(...LATE_LESSONS.find((l) => l.id === "betterbluff").body.filter((x) => x.live === "airs")[1].first);
  assert.equal(n.board.filter((c) => (c & 3) === (n.board[4] & 3)).length, 3);
});

test("the hands drawn next to each other do what the text beside them says", async () => {
  const { KIND, lessonNode } = await import("../../web/js/lesson-spots.js");
  const { combo } = await import("../../web/js/cards.js");
  const at = async (id) => {
    const b = LATE_LESSONS.find((l) => l.id === id).body.find((x) => x.live === "holds");
    const nodes = await Promise.all(b.nodes.map(([, n]) => lessonNode(b.spot, b.board, n)));
    return b.hands.map(([t]) => nodes.map((n) => n.hands.find((x) => x.c === combo(...parse(t)))?.freq.reduce((a, f, i) => a + (KIND(n.acts[i]) === (b.does === "folds" ? "f" : "up") ? f : 0), 0)));
  };
  const [top, second, low] = await at("secondbet");
  assert.ok(Math.max(...top) < 0.1 && second[0] < 0.2 && second[2] > 0.8 && Math.min(...low) > 0.5, JSON.stringify([top, second, low]));
  for (const node of ["quiet-first", "quiet-late"]) {
    const n = await lessonNode("late", "KcJc5d", node);
    const bets = (is) => { const l = n.hands.filter((h) => is(read(COMBOS[h.c], n.board))).map((h) => h.freq.reduce((a, f, i) => a + (KIND(n.acts[i]) === "up" ? f : 0), 0)); return l.reduce((a, b) => a + b, 0) / l.length; };
    const [flush, second] = [bets((r) => r.group < 2 && r.draws.some((d) => d.k === "flush draw")), bets((r) => r.cat === "second pair" && !r.draws.some((d) => d.k !== "backdoor"))];
    assert.ok(flush > 0.5 && second < 0.35, `${node}: flush draws ${flush}, second pair ${second}`);
  }
  // The river in the lesson on sizes: three quarters or less after a checked turn, the pot or more after two calls.
  for (const [node, fits] of [["one", (x) => x < 0.85], ["two", (x) => x > 0.9]]) {
    const n = await lessonNode("late", "9c4c2d", node);
    const bets = n.acts.map((a, i) => i).filter((i) => KIND(n.acts[i]) === "up");
    assert.ok(fits(n.acts[bets.reduce((a, b) => (n.mix[b] > n.mix[a] ? b : a))].to / n.pot), node);
  }
  const [two, one] = await at("thinriver");
  assert.ok(Math.min(...two) > 0.9 && one[0] > 0.9 && one[1] < 0.1, JSON.stringify([two, one]));
});

/** What a sentence about "hands like this one" may be said of, by the hand's own words and nothing else. */
const FITS = [
  [/^Low pairs here/, /bottom pair|low pair|below (two|three|four|five) of the board cards/],
  [/^Weaker top pairs and second pairs here/, /top pair, (middling|weak) kicker|top pair, the kicker does not play|second pair|under the top card/],
  [/^Strong top pairs and overpairs here/, /top pair, (top|good) kicker|top pair, the kicker does not play|overpair/],
  [/^Two pair and trips here/, /^two pair, |^trip /],
  [/^Sets, straights and flushes here/, /^a set|straight(?! draw)|^a flush/],
  [/^Full houses here/, /full house/],
  [/^The very best hands here/, /^four |nut flush(?! draw)|straight flush/],
  [/^Flush draws without a pair here/, /flush draw/],
  [/^Open-ended straight draws without a pair here/, /open-ended|double gutshot/],
  [/^Gutshots without a pair here/, /(?<!double )gutshot/],
  [/^(Hands without a pair|Missed )/, /high|overcards/],
];
function like(cards, board, why) {
  const say = why.split(/(?<=[.%] )(?=[A-Z])/).find((t) => / here: /.test(t));
  if (!say) return null;
  const { label } = read(cards, board);
  const rule = FITS.find(([a]) => a.test(say));
  assert.ok(rule, `nobody knows this kind: ${say}`);
  assert.match(label, rule[1], say);
  if (/pair|overpair|^a set/.test(label) && !/without a pair/.test(say)) assert.doesNotMatch(label, /flush draw|straight draw|double gutshot/, say);
  if (/without a pair|^Missed/.test(say)) assert.doesNotMatch(label, /pair|trip|set|full/, say);
  if (/^Hands without a pair (or a draw)/.test(say)) assert.doesNotMatch(label, /draw|gutshot/, say);
  return say;
}
test("the table of rules says what fell, what got weaker and what is new", async () => {
  const { table } = await import("../../late-table.mjs");
  const x = (ok, figs) => ({ ok, figs });
  const l = table({ a: x(true, "40 of 50"), b: x(true, "40 of 50"), c: x(true, "40 of 50") }, { a: x(true, "41 of 50"), b: x(true, "33 of 50"), c: x(false, "20 of 50"), d: x(true, "9 of 9") });
  assert.deepEqual(l.slice(1).map((t) => t.replace(/^.* of \d+ +/, "")), ["yes", "yes, weaker", "NO", "yes"]);
});
test("no share has fallen by ten points since somebody read its sentence, and the check for that works", async () => {
  const { current, unread } = await import("../../late-table.mjs");
  assert.deepEqual(unread(current()), {}, "node trainer/late-table.mjs names the sentences");
  const x = (figs) => ({ ok: true, figs });
  assert.deepEqual(unread({ a: x("64/29, 45 of 50, 40 of 50"), b: x("36 of 50"), c: x("9 of 9"), d: x("9 of 9") }, { a: "64/29, 45 of 50, 45 of 50", b: "40 of 50", c: "9 of 9" }), { a: "64/29, 45 of 50, 45 of 50", d: null });
});
test("what is said about hands of the same kind fits the hand: every stored hand, and 200 dealt questions", async () => {
  const S = await import("../../web/js/lesson-spots.js");
  const said = new Set();
  let n = 0;
  for (const s of (await S.lessonBook()).spots) for (const k of Object.keys(s.nodes)) {
    const v = S.unpack(s, k);
    for (const h of v.hands) {
      const t = S.groupSay(v, COMBOS[h.c]);
      if (t) said.add(like(COMBOS[h.c], v.board, t).split(" here")[0]), n++;
    }
  }
  assert.ok(n > 2000 && said.size >= 10, `${n} hands, ${[...said].join("; ")}`);
  const used = new Set();
  let [dealt, told] = [0, 0];
  const rnd = rng(41);
  while (dealt < 200) {
    // Mostly rivers, which are quick to solve; every tenth from a turn, where the draws are.
    const from = dealt % 10 ? ["bet bet", "bet quiet"][dealt % 2] : "bet";
    const q = await askLate({ from, at: dealt % 3 ? "face" : "bet" }, { used, rnd, want: ["f", "c", "x", "up"].sort(() => rnd() - 0.5) });
    if (!q) continue;
    used.add(q.id);
    dealt++;
    for (const k of q.acts.keys()) if (like(q.d.hero.cards, q.d.board, q.answer(k).why)) told++;
  }
  assert.ok(told > 200, String(told));
});

test("a picture and the questions do not stop each other's solves", async () => {
  const src = { from: "bet bet", at: "bet" };
  const all = await Promise.all([askLate(src, { used: new Set(), rnd: rng(3), want: ["x", "up"] }), riverOf("BTN", "Ks7s4d2c", "bet bet", "9d"), askLate({ ...src, from: "bet quiet" }, { used: new Set(), rnd: rng(4), want: ["x", "up"] })]);
  assert.ok(all[1].tree);
});

test("a pot nobody has, or no engine, is said and not dealt", async () => {
  await assert.rejects(askLate({ from: "never", at: "bet" }, { used: new Set(), rnd: Math.random, want: ["x"] }));
});
