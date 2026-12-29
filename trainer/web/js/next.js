// What comes first. Home, Practice, Learn, Tutor and Progress all tell the player what to do next, so they all ask here.
//
// The order, decided once:
//   1. First visit: a two-minute check, which can be skipped.
//   2. Today's session until it is done. Missed hands that are due and the week's focus are already mixed into it.
//   3. A re-test that is due (retest.js): a few minutes that show whether the work on a weakness has paid off.
//   4. The next open step of this week's plan. The plan has the one focus of the week; a goal the player sets in Progress becomes it.
//   5. One proven lesson that is due for a short check (lesson-checks.js), at most one a day.
//   6. The course, then endless practice, for as long as there is time.
// A lesson to read next is the plan's own if it has one, else the course in its order. Nothing here touches the page.
import { leanIn, leanSay } from "./lean.js";
import { day, sum } from "./util.js";
import * as store from "./store.js";
import { LESSONS, lesson } from "./lessons.js";
import { topic } from "./tutor-topics.js";
import { SIZE } from "./daily.js";
import { direction } from "./skills.js";
import { flatten } from "./leaks.js";
import { STEPS, narrow, standing } from "./beginner.js";
import { CHECK, dueCheck } from "./lesson-checks.js";
import { SPOTS as TEST } from "./retest.js";

/* ---------- today's session ---------- */

/** {state: "waiting" | "begun" | "done", size, done, left, right, why, work} for today, without making a plan. */
export function session() {
  const d = store.get("meta", "daily");
  if (d?.day !== day() || !Array.isArray(d.todo)) return { state: "waiting", size: SIZE, done: 0, left: SIZE, right: 0, why: [], work: null };
  const left = d.todo.length;
  return { state: !left ? "done" : d.done ? "begun" : "waiting", size: d.size || left, done: d.done || 0, left, right: d.right || 0, why: d.why || [], work: d.work || null };
}

/** Was today's session made before there were results to choose by? Then it is common spots, whatever was answered since. */
export const common = (s) => s.why.length > 0 && s.why.every((w) => w.fresh);

/* ---------- the week's focus ---------- */

const kept = () => {
  const p = store.get("meta", "plan")?.plan;
  return p && topic(p.topic) && Array.isArray(p.steps) ? p : null;
};
/** The one thing the player is working on this week: {id, name, title, why, drill, lesson} or null while there is no plan. */
export function focus() {
  const p = kept();
  if (!p) return null;
  const t = topic(p.topic);
  return { id: t.id, name: t.name, term: t.term, title: t.name[0].toUpperCase() + t.name.slice(1), why: p.why, drill: p.steps.find((s) => s.kind === "drill")?.drill || t.drills[0], drills: t.drills, lesson: p.steps.find((s) => s.kind === "lesson")?.lesson || null };
}

/** The situation the player chose to work on in Progress: {id, name, start, from, unit, place} or null. */
export function goal() {
  const g = store.get("meta", "goal");
  return g?.situation ? { ...g, id: g.situation } : null; // a document may not have fields called id or at: the store uses both
}

/* ---------- lessons ---------- */

/**
 * The lesson that comes next: {lesson, prove, planned, unread}. `prove`: it has been read and its questions wait.
 * `planned`: it is here because of the week's focus. `unread` is the first unread one in the order of the course.
 */
export function nextLesson() {
  const { done = {}, mastery = {} } = store.get("meta", "lessons") || {};
  const unread = LESSONS.find((l) => !done[l.id]) || null;
  const own = lesson(focus()?.lesson);
  if (own && !done[own.id]) return { lesson: own, prove: false, planned: true, unread };
  // First come first: a lesson read but not proven stands before the next unread one.
  const l = LESSONS.find((x) => !done[x.id] || (x.prove && !mastery[x.id])) || null;
  return { lesson: l, prove: !!l && !!done[l.id], planned: false, unread };
}

/** The proven lesson to check today, or null: {lesson, waited, missed}. */
export function checkToday(now = Date.now()) {
  const x = dueCheck(store.get("meta", "lessons")?.mastery, (id) => !!lesson(id)?.prove, now);
  return x && { ...x, lesson: lesson(x.id) };
}

/* ---------- the first visit ---------- */

const answers = () => sum(store.all("sessions").map((s) => s.hands?.length || 0));
/** Hardly anything played, and the starting check neither taken nor skipped. */
export const firstVisit = () => store.status.state !== "starting" && !store.get("meta", "check") && answers() < 5;

/* ---------- the list ---------- */

const go = (...a) => import("./app.js").then((m) => m.go(...a)); // late, so that this file runs without a page
const many = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
const SPOTS = 8;
/** What a step of the plan asks for, on a button. */
/** The same as a whole sentence, for a button that stands without the step beside it. */
export const STEP_DO = { lesson: "Read the lesson", drill: "Play the drill", study: "Look at a spot in Study", quiz: "Answer five questions", review: "Replay missed hands" };
export const STEP = { lesson: "Read", drill: "Play", study: "Look", quiz: "Answer", review: "Replay" };

const stepName = () => `Step ${standing().n} of ${STEPS.length}: ${standing().step.name.toLowerCase()}`;
const endless = (text) => ({ id: "endless", title: "Endless practice", text, label: "Start", open: () => go("practice", { mode: "endless" }) });
/**
 * Everything worth doing now, in order; the first is the main action. {list, plan, p, focus, session}
 * An entry: {id: "check" | "session" | "retest" | "plan" | "recall" | "lesson" | "endless", title, text, label, open(), and what a picture of it needs}
 * `open` leads there. `make: false` never writes a plan.
 */
export async function nextUp({ make = true } = {}) {
  const first = firstVisit();
  let plan = null;
  let p = null;
  let better = [];
  let works = [];
  let openStep = null;
  // While the account is still opening, a plan made here would know nothing of the player. One that is here already may be shown.
  if (!first && make && (store.status.state !== "starting" || store.get("meta", "plan"))) {
    try {
      const m = await import("./tutor-plan-view.js");
      ({ plan, p, better, works } = await m.currentPlan());
      openStep = m.openStep;
    } catch (e) {
      console.warn("plan", e); // the rest still stands
    }
  }
  const s = session();
  const f = focus();
  const list = [];
  // Somebody new to poker begins with the clearest hands anyway, so there is nothing to find out first.
  const fresh = narrow();
  if (first && fresh) list.push(endless(`${stepName()}. ${fresh.words}`));
  else if (first) list.push({ id: "check", title: "Find your starting point", text: `${SPOTS} spots, about two minutes. They set how hard your first hands are.`, label: "Start the check", open: () => go("home", { check: true }) });
  if (s.state !== "done") {
    list.push({ id: "session", session: s, title: s.state === "begun" ? "Carry on with today's session" : "Today's session", label: s.state === "begun" ? "Carry on" : "Start", open: () => go("practice", { mode: "daily" }),
      text: s.state === "begun" ? `${s.done} of ${s.size} spots done, ${s.left} to go.` : answers() && !common(s) ? `${s.left} spots chosen from your results, about ten minutes.` : `${s.left} mixed spots from every street, about ten minutes.` });
  }
  const test = works.find((w) => w.state === "ready");
  if (test) list.push({ id: "retest", focus: test.id, title: "Re-test: has it got better?", text: `${test.title}. You have worked on this since ${new Date(test.at).toLocaleDateString("en-GB", { day: "numeric", month: "long" })}. ${TEST} spots, about six minutes.`, label: "Take the re-test", open: () => go("practice", { mode: "retest", focus: test.id }) });
  const step = p?.steps.find((x) => !x.done);
  if (step) list.push({ id: "plan", step, drill: step.drill || null, title: step.text, text: `Step ${p.steps.indexOf(step) + 1} of ${p.of} on this week's focus, ${f?.name || plan.title}.${step.goal > 1 && step.n ? ` ${step.n} of ${step.goal} done.` : ""}`, label: STEP[step.kind] || "Open", open: () => openStep(step) });
  else if (p) list.push({ id: "plan", done: true, title: "This week's plan is done", text: "Pick the next focus with the tutor.", label: "See the plan", open: () => go("tutor", { topics: true }) });
  const c = !first && checkToday();
  if (c) list.push({ id: "recall", lesson: c.lesson, title: `Still know it? ${c.lesson.name}`, text: `${c.missed ? "It did not hold last time" : `You proved it ${Math.max(1, Math.round(c.waited / 7))} weeks ago`}. ${CHECK.of} questions, two minutes.`, label: "Check", open: () => go("learn", { lesson: c.lesson.id, check: true }) });
  const l = nextLesson();
  if (l.lesson && step?.lesson !== l.lesson.id) list.push({ id: "lesson", lesson: l.lesson, title: l.lesson.name, text: l.prove ? "You have read it. Eight questions show whether it stuck." : "The next lesson of the course.", label: l.prove ? "Prove it" : "Read", open: () => go("learn", { lesson: l.lesson.id, prove: l.prove }) });
  if (!(first && fresh)) list.push(endless(fresh ? `${stepName()}.` : `${{ pre: "Spots before the flop", post: "Flop, turn and river spots" }[store.get("meta", "settings")?.endless] || "Mixed spots"} that lean on what you miss most.`));
  return { list, plan, p, better, works, step, focus: f, session: s };
}

/* ---------- how it is going, in one line ---------- */

/** {text, tone: "ok" | "", n} from the same comparison Progress makes: like spots with like spots, and chance allowed for. */
export function going() {
  const all = flatten(store.all("sessions"));
  const d = direction(all);
  if (!all.length) return null;
  if (d.say === "few") return { n: all.length, tone: "", text: `${many(all.length, "spot")} graded. ${all.length < 120 ? "From 120 on you will see here whether you are improving." : "Too few alike to compare you with your earlier self yet."}` };
  const [now, was] = [Math.round(d.now), Math.round(d.before)];
  const lean = leanIn(flatten(store.all("sessions"), { all: true }));
  if (lean) return { n: all.length, tone: "", text: `${leanSay(lean).count} Your score does not show that: work on how often you bet.` };
  const base = `Your last ${d.late} spots score ${now} of 100`;
  if (d.say === "up") return { n: all.length, tone: "ok", text: `${base}, up from ${was} on spots just as hard. That is more than luck explains.` };
  if (d.say === "down") return { n: all.length, tone: "", text: `${base}, down from ${was} on spots just as hard. A rest or an easier drill may help.` };
  return { n: all.length, tone: "", text: `${base}, against ${was} before. A gap that small can be chance, so call it steady.` };
}
