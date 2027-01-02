// Run: node --test trainer/test/home/next.test.mjs   What comes first, the starting check, and a goal that carries over.
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { cards as C, load, stop } from "../tutor/app.mjs";
after(stop);

const store = await load("store.js");
const N = await load("next.js");
const K = await load("check.js");
const D = await load("drills.js");
const P = await load("tutor-plan.js");
const { analyse } = await load("leaks.js");
const { LESSONS } = await load("lessons.js");
const { day } = await load("util.js");
const { plan: planDay } = await load("daily.js");

store.status.state = "local";
const clear = () => ["daily", "plan", "goal", "check", "lessons"].forEach((k) => store.remove("meta", k));
const ids = async () => (await N.nextUp({ make: false })).list.map((x) => x.id);
const today = (o) => store.put("meta", "daily", { day: day(), size: 16, todo: [], done: 0, right: 0, why: [], work: null, past: [], ...o });

test("the order: check, today's session, lesson, endless", async () => {
  clear();
  assert.deepEqual(await ids(), ["check", "session", "lesson", "endless"]);
  K.skipCheck();
  assert.deepEqual(await ids(), ["session", "lesson", "endless"]);
  today({ todo: Array(13).fill({ t: "drill", id: "open" }), done: 3 });
  const s = N.session();
  assert.deepEqual([s.state, s.done, s.left, s.size], ["begun", 3, 13, 16]);
  today({ done: 16 });
  assert.deepEqual(await ids(), ["lesson", "endless"]);
});
test("yesterday's session does not count for today", () => {
  store.put("meta", "daily", { day: "2020-01-01", size: 16, todo: [], done: 16 });
  assert.equal(N.session().state, "waiting");
});
test("the next lesson: the plan's own first, then the course", () => {
  clear();
  assert.equal(N.nextLesson().lesson.id, LESSONS[0].id);
  store.put("meta", "plan", { plan: { topic: "river-call", title: "River", why: "", steps: [{ kind: "lesson", lesson: LESSONS[5].id }] } });
  assert.deepEqual([N.nextLesson().lesson.id, N.nextLesson().planned], [LESSONS[5].id, true]);
  store.put("meta", "lessons", { done: { [LESSONS[5].id]: 1 }, mastery: {} });
  assert.deepEqual([N.nextLesson().lesson.id, N.nextLesson().planned], [LESSONS[0].id, false]);
});
test("a proven lesson is checked again after some weeks, one a day, after the plan and before the course", async () => {
  clear();
  K.skipCheck();
  today({ done: 16 });
  const old = Date.now() - 30 * 864e5;
  store.put("meta", "lessons", { done: { cbet: 1, facing: 1 }, mastery: { cbet: { at: old, right: 7, of: 8 }, facing: { at: old + 1e6, right: 8, of: 8 } } });
  assert.deepEqual(await ids(), ["recall", "lesson", "endless"]);
  assert.equal(N.checkToday().lesson.id, "cbet");
  const L = store.get("meta", "lessons");
  store.put("meta", "lessons", { ...L, mastery: { ...L.mastery, cbet: { ...L.mastery.cbet, box: 1, seen: Date.now() } } });
  assert.deepEqual(await ids(), ["lesson", "endless"]);
});
test("a goal from Progress keeps its situation in the store", () => {
  clear();
  store.put("meta", "goal", { kind: "goal", situation: "raised-ip-2-face", name: "Turn", start: 5, place: { pot: "raised", side: "ip", street: 2, act: "face" } });
  const g = N.goal();
  assert.deepEqual([g.id, g.place.street, g.start], ["raised-ip-2-face", 2, 5]);
});
test("the plan follows a goal, and a missed kind of spot in the check", () => {
  const world = (o) => ({ analysis: analyse([]), sessions: [], lessons: {}, now: 1.8e12, ...o });
  assert.equal(P.makePlan(world({ wish: { topic: "bb-defence", at: 1, name: "Big blind defence" } })).topic, "bb-defence");
  const hint = P.makePlan(world({ check: { level: 2, missed: ["turn-barrel"], at: 1 } }));
  assert.equal(hint.topic, "turn-barrel");
  assert.match(hint.why, /hint, not proof/);
  // A beginner starts with the first lesson, whatever was missed.
  assert.notEqual(P.makePlan(world({ check: { level: 1, missed: ["turn-barrel"], at: 1 } })).topic, "turn-barrel");
});
test("today's session always holds the week's focus, and says so", () => {
  const pr = { ...D.profile([]), focus: "bb-defend" };
  for (let i = 0; i < 20; i++) {
    const p = planDay(pr, [], D.DRILLS.filter((d) => !d.off), []);
    assert.ok(p.todo.filter((x) => x.id === pr.focus).length >= 2, "in the session");
    assert.equal(p.why[0].id, pr.focus);
    assert.match(p.why[0].text, /^This week's focus\./);
  }
  // A week that was given to a drill before it was closed: nothing of it, and no word that it is in there.
  const p = planDay({ ...pr, focus: "big-opens" }, [], D.DRILLS.filter((d) => !d.off), []);
  assert.ok(!p.todo.some((x) => x.id === "big-opens") && !p.why.some((w) => /week's focus/.test(w.text)) && p.todo.length > 10);
});
test("starting check: levels, missed drills, and spots that exist", () => {
  assert.deepEqual([0, 4, 5, 6, 7, 8].map(K.levelOf), [1, 1, 2, 2, 3, 3]);
  const r = K.result([true, false, true, true, null, true, true, true]);
  assert.deepEqual([r.right, r.of, r.level], [6, 7, 3]);
  assert.deepEqual(r.missed, [K.SPOTS[1].drill], "a spot that could not be dealt is not a miss");
  K.SPOTS.forEach((s) => assert.ok(D.drill(s.drill), s.drill));
  assert.equal(K.SPOTS.length, 8);
});
test("the check sets the first hands only until real answers are there", () => {
  clear();
  store.put("meta", "check", K.result(Array(8).fill(true)));
  assert.equal(D.profile([]).level, 3);
  const hands = (n, c = "QhJh") => [{ start: 1, hands: Array.from({ length: n }, () => ({ t: 1.8e12, k: "pf|f f f r2.5 f", d: "bb-defend", s: 0, c: C.parse(c), b: [], p: "BB", a: 0, acts: ["f", "c", "r11"], f: [10, 80, 10], g: "blunder", l: null, pot: 4, n: "x" })) }];
  assert.equal(D.profile(hands(20)).level, 1, "answers win over the check");
  assert.equal(D.profile(hands(20, "Kh7c")).level, 2, "only hard hands, nearly all wrong: not the hardest mix, but no beginner either");
});

test("the starting check always finds its spots, whatever was asked before", async () => {
  const L = await load("lesson-spots.js");
  let seed = 7;
  const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  for (const s of K.SPOTS.filter((x) => x.from[0].line)) for (let i = 0; i < 150; i++) {
    const kinds = Object.fromEntries(["f", "up", "c", "x"].map((k) => [k, Math.floor(rnd() * 3)]));
    assert.ok(await L.nextQuestion(s.from, { kinds, rnd }), s.drill);
  }
});
test("a session of common spots, made before there were results, is not said to be chosen from them", async () => {
  clear();
  K.skipCheck();
  store.put("sessions", "words", { start: Date.now(), drill: "open", mode: "endless", hands: Array.from({ length: 15 }, (_, i) => ({ t: Date.now() + i, d: "open", k: "pf|f f", c: [30, 28], b: [], s: 0, p: "CO", a: 0, acts: ["f", "r2.5"], f: [0, 100], g: "mistake", l: null, pot: 1.5, n: "CO first in" })) });
  const text = async () => (await N.nextUp({ make: false })).list.find((x) => x.id === "session").text;
  const todo = Array(16).fill({ t: "drill", id: "open" });
  today({ todo, why: [{ id: "open", fresh: true }, { id: "vs-cbet", fresh: true }] });
  assert.match(await text(), /mixed spots/);
  today({ todo, why: [{ id: "open", fresh: true }, { id: "vs-cbet", text: "missed" }] });
  assert.match(await text(), /from your results/);
  today({ day: "2020-01-01", todo, why: [] });
  assert.match(await text(), /mixed spots/, "no plan yet and 15 answers: Practice will choose common spots");
  store.remove("sessions", "words");
});
