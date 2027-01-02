// Quiz, plan, look back, memory and comparison: the parts that decide things, without a page.
import "../core/late-on.mjs"; // its made-up answers are turns and rivers, looked at here with their grades
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { cards as C, decision, drills, engine, facts, load, model, stop, tutor } from "./app.mjs";
after(stop);

const T = await load("tutor-topics.js");
const Q = await load("tutor-quiz.js");
const S = await load("tutor-spotcard.js");
const M = await load("tutor-memory.js");
const P = await load("tutor-plan.js");
const R = await load("tutor-review.js");
const X = await load("tutor-compare.js");
const K = await load("tutor-check.js");
const more = await load("tutor-more.js");
const { analyse, flatten } = await load("leaks.js");
const { LESSONS } = await load("lessons.js");

const NOW = 1.8e12;
/** A stored answer: big blind against a button open, or a turn bet. */
const ans = (o = {}) => ({ t: NOW, k: "pf|f f f r2.5 f", d: "bb-defend", s: 0, c: C.parse("Kh7c"), b: [], p: "BB", a: 0, acts: ["f", "c", "r11"], f: [10, 80, 10], e: null, g: "inaccuracy", l: null, pot: 4, n: "BB facing a BTN raise", ...o });
const turn = (o = {}) => ans({ k: "btn-bb-Kd8c5h|0.1.1.Ts.0", d: "turn-barrel", s: 2, c: C.parse("Ac4c"), b: C.parse("Kd8c5hTs"), p: "BTN", a: 0, acts: ["x", "b5", "b10"], f: [5, 80, 15], e: [1, 1.8, 1.7], g: "mistake", l: 0.8, off: 0.002, pot: 10, n: "BTN vs BB", ...o });

test("topics: every drill and lesson named exists, words lead to the right idea", () => {
  for (const t of T.TOPICS) {
    assert.ok(!t.lesson || LESSONS.some((l) => l.id === t.lesson), t.lesson);
    t.drills.forEach((d) => assert.ok(drills.drill(d), d));
  }
  for (const [say, id] of [["turn barrels", "turn-barrel"], ["Defending the big blind", "bb-defence"], ["c-betting", "cbet"], ["calling the river", "river-call"], ["3-bet pots", "threebet-pots"], ["facing a 3-bet", "facing-threebet"], ["multiway pots", "multiway"], ["playing 20 bb stacks", "short"]]) assert.equal(T.topicOf(say)?.id, id, say);
  for (const t of T.TOPICS) assert.equal(T.topicOf(t.name)?.id, t.id, t.name);
  assert.equal(T.topicOf("hello there"), null);
  for (const [say, id] of [["when should I give up on the turn", "turn-cards"], ["calling a second barrel", "second-bet"], ["thin value on the river", "thin-river"], ["which hands to bluff on the river", "river-bluffs"], ["bluff-catching on the river", "river-call"], ["facing a turn bet", "turn-defence"], ["quiz me on turn barrels", "turn-barrel"], ["playing draws", "draws"], ["river bets", "river-bet"]]) assert.equal(T.topicOf(say)?.id, id, say);
  // The narrower ideas share their drills with the wide ones, and an answer from a drill still belongs to the wide one.
  for (const [d, id] of [["turn-barrel", "turn-barrel"], ["turn-defence", "turn-defence"], ["river-bet", "river-bet"], ["river-call", "river-call"], ["turn-probe", "turn-probe"]]) assert.equal(T.topicOfDrill(d).id, id);
  for (const t of T.TOPICS) for (const l of T.lessonsOf(t)) assert.ok(LESSONS.some((x) => x.id === l), l);
});
test("every lesson on the turn and the river belongs to an idea", async () => {
  const { PARTS } = await load("lessons.js");
  const late = PARTS.find((x) => x.name === "Turn and river").ids;
  assert.deepEqual(late.filter((id) => !T.TOPICS.some((t) => T.lessonsOf(t).includes(id))), []);
});

test("quiz: what counts as asking for one", () => {
  const c = { turns: [], title: "Ask anything" };
  assert.match(Q.quizAsk("Quiz me on turn barrels", c).text, /\[\[quiz topic="turn-barrel"\]\]/);
  assert.match(Q.quizAsk("can you quiz me on c-bets please?", c).text, /topic="cbet"/);
  assert.match(Q.quizAsk("quiz me", c).text, /topic="mix"/);
  assert.match(Q.quizAsk("Test me on multiway pots", c).text, /only clearly worse.*\[\[quiz topic="multiway"/s);
  assert.equal(Q.quizAsk("quiz me on quantum physics", c), null);
  assert.equal(Q.quizAsk("Why does the solver quiz me with folds?", c), null);
  assert.equal(Q.quizAsk("next question", c), null, "no quiz is running");
});
const asked = (list) => ({ title: "Quiz", ctx: { kind: "topic" }, turns: list.flatMap(({ q, a, level }) => [{ role: "user", text: "Next question" }, { role: "assistant", text: '[[quiz topic="turn-barrel"]]', shown: { 'quiz topic="turn-barrel"': { q, a, level } } }]) });
const pack = (a) => ({ ...S.unpack(a), was: undefined });
test("quiz: score, next question and end", () => {
  const c = asked([{ q: pack(turn()), a: 1, level: 1 }, { q: pack(turn({ t: NOW + 1 })), a: 0, level: 1 }]);
  assert.deepEqual(Q.rounds(c).map((x) => x.right), [true, false]);
  assert.equal(Q.scoreWords(Q.rounds(c)), "1 of 2 right, 0.80 bb given up.");
  assert.deepEqual(Q.quizChips(c), ["Next question", "End the quiz"]);
  assert.match(Q.quizAsk("Next question", c).text, /turn-barrel/);
  const end = Q.quizAsk("End the quiz", c);
  assert.ok(end.over && /1 of 2 right/.test(end.text));
  c.quizOver = true;
  assert.equal(Q.quizChips(c), null);
  assert.deepEqual(Q.quizChips(asked([{ q: pack(turn()) }])), ["End the quiz"]);
});
test("quiz: difficulty follows the answers", () => {
  const r = (...l) => l.map(([right, level]) => ({ right, level }));
  assert.equal(Q.nextLevel([]), 1);
  assert.equal(Q.nextLevel([], Array(20).fill(95)), 3);
  assert.equal(Q.nextLevel([], Array(20).fill(60)), 2);
  assert.equal(Q.nextLevel(r([true, 1])), 1);
  assert.equal(Q.nextLevel(r([true, 1], [true, 1])), 2);
  assert.equal(Q.nextLevel(r([true, 1], [true, 1], [true, 2])), 2);
  assert.equal(Q.nextLevel(r([true, 3], [true, 3])), 3);
  assert.equal(Q.nextLevel(r([true, 2], [false, 2])), 1);
});
test("quiz: an open question gives nothing away, an answered one tells all", () => {
  const q = pack(turn());
  assert.doesNotMatch(S.spotSay(q), /80%|Solver|EV/);
  assert.match(S.spotSay(q, 0), /chose check\. Solver: Check 5% \(EV 1\.00 bb\).*Blunder, 0\.80 bb lost/);
  const a = S.answered(q, 1, NOW);
  assert.equal(flatten([{ hands: [a] }])[0].score, 100);
  assert.ok(!S.sound({ ...q, fr: [1] }) && !S.sound({ ...q, c: [99, 1] }) && !S.sound(null));
});
test("quiz: when the tutor speaks up by itself", () => {
  assert.deepEqual([Q.speaks(100, "all"), Q.speaks(100, "mistakes"), Q.speaks(60, "mistakes"), Q.speaks(0, "ask")], [true, false, true, false]);
});
test("quiz: a packed decision keeps its answer and stands without the solver", async () => {
  const d = await decision("pf|f f f r2.5 f", "Ad5d");
  const q = JSON.parse(JSON.stringify(S.pack(d)));
  assert.ok(S.sound(q));
  d.acts.forEach((_, i) => assert.equal(S.gradeOf(q, i).grade, model.grade(d, i).grade));
});
test("a chat answers a quiz request itself, and Claude never sees the open answer", async () => {
  const c = new tutor.Chat({ kind: "topic", title: "x", facts: [] });
  await c.send("Quiz me on turn barrels");
  assert.equal(c.turns.length, 2);
  assert.equal(c.live, null);
  c.noteShown(1, 'quiz topic="turn-barrel"', { q: pack(turn()), say: `Open. ${S.spotSay(pack(turn()))}` });
  c.turns.push({ role: "user", text: "Give me a hint" });
  c.facts = [];
  assert.doesNotMatch(JSON.stringify(c.messages(null)), /Check 5%|Bet 50% 80%/);
  clearTimeout(c.later);
});

const world = (hands, o = {}) => ({ sessions: [{ start: NOW, hands }], analysis: analyse([{ start: NOW, hands }]), lessons: {}, flops: [{ id: "btn-bb-Kd8c5h", who: "BTN vs BB", pot_type: "raised pot", board: "Kd8c5h" }], due: 0, now: NOW + 1000, ...o });
const bad = Array.from({ length: 20 }, (_, i) => turn({ t: NOW - 1000 + i, g: i % 3 ? "mistake" : "best", l: i % 3 ? 0.8 : 0, a: i % 3 ? 0 : 1 }));
test("plan: comes from the costliest habit, with three to five working steps", () => {
  const p = P.makePlan(world(bad, { due: 9 }));
  assert.equal(p.topic, "turn-barrel");
  assert.ok(p.steps.length >= 3 && p.steps.length <= 5);
  assert.deepEqual(p.steps.map((s) => s.kind), ["study", "drill", "drill", "review", "quiz"]);
  assert.ok(P.soundPlan(JSON.parse(JSON.stringify(p))));
  assert.deepEqual(p.steps[0].looks[0].go[1].steps, [0, 1, 1, "Ts", 0]);
  assert.ok(p.steps.every((s) => s.min >= 10 && s.min <= 15), "ten to fifteen minutes each");
  assert.ok(!JSON.stringify(p.steps).includes("learn"), "no lessons");
  assert.equal(p.cost.n, 13, "mistakes with a price");
  assert.ok(p.cost.per100 > 0 && p.cost.per100 < 30, `bb per 100 hands: ${p.cost.per100}`);
  const whole = P.makePlan(world(bad, { whole: true })).steps.map((s) => s.kind);
  assert.deepEqual(whole, ["study", "drill", "range", "quiz"]);
  assert.equal(P.makePlan(world(bad, { drills: new Set(["turn-barrel"]), closers: new Map([["turn-again", "Turn: bet again or give up"]]) })).steps[2].drill, "turn-again", "a drill on one decision takes the second round once it is there");
  for (const s of p.steps) {
    if (s.kind === "drill") assert.ok(drills.drill(s.drill));
  }
});
test("plan: with too few answers it says so and takes common spots", () => {
  const p = P.makePlan(world([]));
  assert.equal(p.topic, "opening");
  assert.match(p.why, /0 answers so far, too few to show/);
  assert.ok(p.steps.length >= 3);
});
test("plan: steps are ticked by what is stored", () => {
  const p = P.makePlan(world(bad));
  const at = NOW + 5000;
  const sessions = [{ start: at, mode: "drill", hands: Array.from({ length: 20 }, (_, i) => turn({ t: at + i, a: 1, g: "best", l: 0 })) }, { start: at, mode: "quiz", topic: "turn-barrel", hands: [turn({ t: at + 30 }), turn({ t: at + 31 })] }];
  const r = P.progress(p, { sessions });
  assert.deepEqual(r.steps.map((s) => [s.id, s.n, s.done]), [["study", 0, false], ["drill", 20, true], ["again", 0, false], ["quiz", 2, false]]);
  assert.equal(r.now.n, 22);
  const looked = P.progress({ ...p, ticked: { "study.0": at } }, { sessions }).steps[0];
  assert.deepEqual([looked.n, looked.done], [1, looked.goal === 1]);
  assert.equal(P.progress({ ...p, ticked: { study: at } }, { sessions }).steps[0].done, true);
  assert.match(r.verdict.text, /better|clear change/);
  assert.equal(P.verdict(p, { sessions: [{ start: at, hands: [turn({ t: at + 1 })] }] }).say, "few");
  assert.match(P.verdict(p, { sessions: [{ start: at, hands: [turn({ t: at + 1 })] }] }).text, /Too few hands to say.*1 so far.*20/);
  // An idea that shares its drill with a wider one still sees its own answers.
  assert.equal(P.verdict({ ...p, topic: "late-sizes" }, { sessions: [{ start: at, hands: [turn({ t: at + 1 })] }] }).text.includes("1 so far"), true);
  const g = P.makePlan(world(bad, { whole: true }));
  assert.equal(P.progress(g, { sessions, ranges: [{ t: at, s: 2 }, { t: at, s: 1 }, { t: 1, s: 2 }] }).steps[2].n, 1, "turns since the plan was made");
});
test("plan: changes when results change, and says why", () => {
  const w = world(bad);
  const p = P.makePlan(w);
  assert.equal(P.outdated(p, w), null);
  assert.match(P.outdated(p, { ...w, now: NOW + 9 * 864e5 }), /new week/);
  const fixed = [...bad, ...Array.from({ length: 160 }, (_, i) => turn({ t: NOW + 2000 + i, a: 1, g: "best", l: 0 }))];
  assert.match(P.outdated(p, world(fixed)), /no longer (stands out|a weak spot)|have cleared/);
  const n = P.nextPlan(p, world(fixed), "why");
  assert.equal(n.note, "why");
  assert.equal(n.past[0].title, "Betting again on the turn");
  assert.equal(n.past[0].say, "up");
  assert.match(n.past[0].end, /^It got better/);
  // A plan from before the pieces is made anew once, on the same idea, and keeps its start.
  const old = { ...p, steps: [{ id: "lesson", kind: "lesson", lesson: "turn", text: "Read", goal: 1 }, { id: "drill", kind: "drill", drill: "turn-barrel", text: "Play", goal: 20 }] };
  const late = { ...w, now: NOW + 864e5 };
  const again = P.nextPlan(old, late, P.outdated(old, late));
  assert.deepEqual([again.made, again.topic, again.steps.some((s) => s.kind === "lesson"), again.past], [p.made, p.topic, false, []]);
});
test("plan: the finding that costs most at a table comes first, those without a price behind", async () => {
  const { costFirst } = await load("leaks.js");
  const l = [{ id: "a", weight: 9, gave: { per100: 2 } }, { id: "b", weight: 1, gave: { per100: 7 } }, { id: "c", weight: 30, gave: { per100: null } }, { id: "d", weight: 4 }];
  assert.deepEqual([...l].sort(costFirst).map((x) => x.id), ["b", "a", "c", "d"]);
});

test("look back: known costs first, preflop only fills up, one hand once", () => {
  const l = flatten([{ hands: [ans({ t: 1, g: "mistake", c: C.parse("AhQc") }), turn({ t: 2, l: 0.5 }), turn({ t: 3, l: 1.2, c: C.parse("Qc4c") }), turn({ t: 4, l: 0.2 }), turn({ t: 5, g: "best", l: 0 }), ans({ t: 6, c: C.parse("Qh7c") })] }]);
  assert.deepEqual(R.costliest(l).map((a) => a.t), [3, 2, 1]);
  const r = R.lookBack(l);
  assert.equal(r.right, 1);
  const text = R.reviewText(r);
  assert.match(text, /^\d of \d decisions in this run were wrong\./, "the verdict first");
  assert.equal([...text.matchAll(/\[\[moment/g)].length, 3);
  assert.ok(drills.drill(r.drill));
  assert.match(text, /only how often the solver does it is known/);
  assert.match(R.reviewFacts(r).join(), /cost in bb is not known/);
  assert.match(R.reviewText(R.lookBack(flatten([{ hands: [turn({ g: "best", l: 0, a: 1 })] }]))), /^No mistakes in the one decision of this run\. That is too few to prove/);
});

test("memory: habits of asking, struggles, and the player's own hand on it", () => {
  let m = { list: [], dropped: {}, heard: {} };
  m = M.heard(m, "too long, keep it short please", null, NOW);
  assert.match(m.list[0].text, /short answers/);
  m = M.heard(m, "go deeper", null, NOW + 1);
  assert.deepEqual(m.list.map((x) => x.id), ["l-deep"], "the opposite wish replaces it");
  m = M.heard(m, "give me an example", null, NOW);
  assert.equal(m.list.length, 1, "once is no habit");
  m = M.heard(m, "I still don't get it", "turn-barrel", NOW);
  m = M.explained(m, "turn-barrel", NOW);
  const say = M.memoryLines(m, "turn-barrel")[0];
  assert.match(say, /explained before: Betting again on the turn/);
  assert.match(say, /found hard: Betting again on the turn/);
  assert.ok(M.memoryLines(m)[0].length < 900);
  m = { ...m, list: m.list.map((x) => (x.id === "e-turn-barrel" ? { ...x, text: "Mine", own: true } : x)) };
  assert.equal(M.explained(m, "turn-barrel", NOW + 5).list.find((x) => x.id === "e-turn-barrel").text, "Mine");
  assert.equal(M.explained({ ...m, list: [], dropped: { "e-turn-barrel": NOW } }, "turn-barrel", NOW + 5).list.length, 0, "deleted stays deleted");
  assert.ok(!M.mastered(m, "turn-barrel").list.some((x) => x.id === "s-turn-barrel"));
  assert.deepEqual(M.memoryLines({ list: [], dropped: {}, heard: {} }), []);
});

test("compare: other lines, distance and the clearest difference", () => {
  assert.deepEqual(X.otherLines(["f", "f", "f", "r2.5", "f"]).map((l) => l.join(" ")), ["r2.5 f f f f", "f r2.5 f f f", "f f r2.5 f f", "f f f f r2.5"]);
  assert.equal(X.otherLines(["f", "f", "f"]).length, 4);
  assert.deepEqual(X.otherLines(["c", "r5"]), []);
  assert.equal(X.apart({ r: 1 }, { f: 1 }), 1);
  const a = [{ id: "equity", x: 0.6, text: "60%", unit: 0.05 }, { id: "spr", x: 2, text: "4.0", unit: 1 }];
  const b = [{ id: "equity", x: 0.48, text: "48%", unit: 0.05 }, { id: "spr", x: 2.1, text: "4.3", unit: 1 }];
  assert.equal(X.clearest(a, b, ["BTN", "BTN"]).id, "equity");
  assert.equal(X.clearest(a, a, ["", ""]).small, true);
});
test("compare: draws two real preflop spots and one flop with two hands", async () => {
  const notes = {};
  const env = { memo: () => notes, note: (x) => Object.assign(notes, x), alive: () => true, go() {} };
  const d = await decision("pf|f f f r2.5 f", "KdJc");
  const x = await X.compareCard({}, { decision: d }, env);
  assert.match(x.say, /First: .*Second: /);
  assert.ok(notes.other.line);
  const f = await decision("btn-bb4-Kd8c5h|", "AhKh");
  const y = await X.compareCard({ other_hand: "QsQd" }, { decision: f }, env);
  assert.match(y.say, /First: .*Second: /);
});

test("the checks see invented figures, a misread hand and strange cards", () => {
  assert.deepEqual(K.strayFigures("It bets 62% and folds 12%", ["bets 62.4%"]), ["12%"]);
  assert.deepEqual(K.strayFigures("between 60 and 62%", ["62%"]), ["60%"]);
  assert.deepEqual(K.misread("You have top pair.", C.parse("AhKh"), C.parse("Kd8c5h")), []);
  assert.deepEqual(K.misread("You have two pair.", C.parse("AhKh"), C.parse("Kd8c5h")), ["two pair"]);
  assert.deepEqual(K.misread("If you have a flush, bet.", C.parse("AhKh"), C.parse("Kd8c5h")), []);
  assert.deepEqual(K.strayCards("Watch the Q\u2660", C.parse("AhKh")), ["Qs"]);
});
test("the exactness line fits every kind of spot", async () => {
  assert.match(facts.exactness(await decision("btn-bb4-Kd8c5h|", "AhKh")), /stored solution.*within 0\.3% of the pot/);
  assert.match(facts.exactness(await decision("pf|c c f f f", "QhJh")), /three or more/);
  assert.match(facts.exactness({ seats: [{}, {}, {}], pot: 3 }), /nothing here is solved/);
});
test("imported hands: preflop is judged, big two-player pots are solved, estimates and unknowns stay out", async () => {
  const { readHands } = await load("hhparse.js");
  const text = `PokerStars Hand #1:  Hold'em No Limit ($0.05/$0.10 USD) - 2026/01/02 20:00:00 ET
Table 'A' 6-max Seat #1 is the button
Seat 1: me ($10 in chips)
Seat 2: b ($10 in chips)
Seat 3: c ($10 in chips)
Seat 4: d ($10 in chips)
Seat 5: e ($10 in chips)
Seat 6: f ($10 in chips)
b: posts small blind $0.05
c: posts big blind $0.10
*** HOLE CARDS ***
Dealt to me [Jc 3h]
d: folds
e: folds
f: folds
me: raises $0.15 to $0.25
b: folds
c: calls $0.15
*** FLOP *** [Kd 8c 5h]
c: checks
me: bets $0.18
c: calls $0.18
*** TURN *** [Kd 8c 5h] [2s]
c: checks
me: checks
*** RIVER *** [Kd 8c 5h 2s] [9d]
c: checks
me: checks
*** SHOW DOWN ***
c: shows [Ah 8h] (a pair of Eights)
me: mucks hand
c collected $0.86 from pot
*** SUMMARY ***
Total pot $0.91 | Rake $0.05
Board [Kd 8c 5h 2s 9d]
`;
  const r = readHands(text);
  assert.equal(r.hands.length, 1, JSON.stringify(r));
  const d = await decision("btn-bb4-Kd8c5h|", "AhKh");
  let solved = 0;
  class Fake {
    constructor() { this.spots = [{ street: 1, state: "done", from: "solver", d, chosen: 0, g: model.grade(d, 0), exploit: 0.004 }, { street: 2, state: "done", from: "sampled", d, chosen: 0, g: model.grade(d, 0) }, { street: 3, state: "none" }]; }
    async run() { solved++; }
    stop() {}
  }
  const out = await R.judgeImported(r.hands, { solve: Fake });
  assert.equal(solved, 1);
  assert.equal(out.list.length, 2, "one preflop, one flop");
  assert.equal(out.list[0].s, 0);
  assert.equal(out.skipped, 2, "the sampled turn and the open river");
  assert.equal(out.list[1].x, 0.004);
  class Bare extends Fake { constructor() { super(); this.spots[0].bare = true; } }
  assert.equal((await R.judgeImported(r.hands, { solve: Bare })).list.length, 1, "ranges that are a guess grade nothing after the flop");
});

test("imported hands: folding to a raise bigger than the charts know has no grade since 1 January 2027, as on the hand's own page", async () => {
  const { readHands } = await load("hhparse.js");
  const text = (to) => [
    `PokerStars Hand #77${to * 100}:  Hold'em No Limit ($0.05/$0.10 USD) - 2026/11/05 20:00:00 ET`, "Table 'T' 6-max Seat #1 is the button",
    ...["a", "b", "c", "d", "e", "f"].map((x, i) => `Seat ${i + 1}: ${x} ($10 in chips)`),
    "b: posts small blind $0.05", "c: posts big blind $0.10", "*** HOLE CARDS ***", "Dealt to c [Kh Qh]", "d: folds", "e: folds", "f: folds",
    `a: raises $${(to - 0.1).toFixed(2)} to $${to.toFixed(2)}`, "b: folds", "c: folds", "*** SUMMARY ***", "Total pot $1 | Rake $0",
  ].join("\n");
  const grade = async (to) => (await R.judgeImported(readHands(text(to)).hands, {})).list[0].g;
  assert.equal(await grade(0.4), "unsure");
  assert.equal(await grade(0.6), "unsure");
});

test("a deleted chat stays deleted, whatever was still on its way", async () => {
  const store = await load("store.js");
  const c = new tutor.Chat({ kind: "topic", title: "Odds", facts: [] });
  c.turns.push({ role: "user", text: "Hello" }, { role: "assistant", text: "[[table]]" });
  c.save();
  assert.ok(store.get("chats", c.id));
  c.noteShown(1, "table", { ok: true }); // saves in a moment
  store.remove("chats", c.id);
  c.forget();
  await new Promise((r) => setTimeout(r, 500));
  c.save();
  assert.equal(store.get("chats", c.id) ?? null, null);
});
test("the last practice run is one, not a sitting at the table", async () => {
  const store = await load("store.js");
  const hands = Array.from({ length: 6 }, (_, i) => turn({ t: NOW + i }));
  store.put("sessions", "run", { start: NOW, mode: "drill", drill: "turn-barrel", hands });
  store.put("sessions", "table", { start: NOW + 9e6, mode: "play", drill: "play", hands: hands.slice(0, 5) });
  assert.match(R.lastRun().words, /^6 hands/);
});
test("a short-stacked hand from the player's own games is opened again as it was", async () => {
  for (const stacks of [Array(6).fill(40), [100, 37.5, 100, 100, 100, 62]]) {
    const line = ["f", "f", "f", "r2.5", "f"];
    const pf = await engine.preflop(line, { stacks });
    const d = model.preflopDecision(pf, line, C.parse("Kh7c"), { drill: "review", title: "BB vs BTN" });
    const back = await drills.replay(JSON.parse(JSON.stringify(model.attempt(d, 1))));
    assert.deepEqual(back.seats.map((s) => s.stack + s.bet), stacks, d.key);
    assert.deepEqual([back.acts, back.freq], [d.acts, d.freq], d.key);
    assert.match(drills.cardId(model.attempt(d, 1)), /^[A-Za-z0-9_-]{1,120}$/);
  }
});

test("the tutor is told the grade the player saw, also for an answer without a size", async () => {
  const acts = [{ t: "x" }, { t: "b", to: 2 }, { t: "b", to: 8 }];
  const d = { ...(await decision("btn-bb4-Kd8c5h|", "AhQh", "BTN").catch(() => decision("pf|f f f", "AhQh"))), street: 1, board: C.parse("Kd8c5h"), acts, freq: [0.1, 0.85, 0.05], ev: [1, 3, 1.5], pot: 5.5, toCall: 0, view: null };
  assert.equal(model.grade(d, 2, { simple: 1 }).grade, "best");
  assert.notEqual(model.grade(d, 2).grade, "best");
  const c = new tutor.Chat({ kind: "decision", decision: d, chosen: 2, sm: 1 });
  assert.equal(c.attempt.g, "best");
  const said = facts.decisionFacts(d, 2, [], { simple: 1 }).find((x) => /^The player chose/.test(x));
  assert.match(said, new RegExp(`Grade: ${model.GRADES.best.label}`));
  assert.match(said, /without a size/);
  assert.doesNotMatch(facts.suggestions({ kind: "decision", decision: d, chosen: 2, sm: 1 })[0], /better than/);
});

test("the picture of the price leaves out what the player cannot win", async () => {
  const { PICTURES } = await load("tutor-pictures.js");
  // A bet of 80 into 20, with 30 behind: 30 to win 50.
  const d = { kind: "postflop", key: "x|", street: 3, board: C.parse("Kd8c5h2s2d"), pot: 100, toCall: 30, seats: [{ name: "BB", stack: 30, bet: 0 }, { name: "BTN", stack: 20, bet: 80 }], hero: { seat: 0, cards: C.parse("Kh7h") }, history: [], acts: [{ t: "f" }, { t: "c", to: 30 }], freq: [0, 1] };
  assert.equal(model.price(d).need, 0.375);
  const { say } = await PICTURES.odds({}, { kind: "decision", decision: d }, {});
  assert.match(say, /calling 30 to win 50 needs 37\.5% equity/);
});

test("a long quiz keeps every answer: a full session is closed and the next one begins", async () => {
  const store = await load("store.js");
  const chat = {};
  const a = (i) => ({ t: NOW + i, k: "pf|", d: "open", s: 0, c: [51, 47], b: [], p: "UTG", a: 1, acts: ["f", "r2.5"], f: [0, 100], e: null, g: "best", l: null, pot: 1.5, n: "UTG" });
  for (let i = 0; i < 230; i++) await Q.keep(chat, a(i), "mix");
  const docs = store.all("sessions").filter((d) => d.mode === "quiz");
  assert.deepEqual(docs.map((d) => d.hands.length).sort((x, y) => x - y), [30, 100, 100]);
  assert.equal(new Set(docs.flatMap((d) => d.hands.map((h) => h.t))).size, 230);
});

test("a straddled hand is not worked out as if the straddle were a raise", async () => {
  const { handTool } = await load("tutor-tools.js");
  assert.match(handTool({}).description, /no straddle, ante or bomb pot.*a straddle is not a raise/);
});
