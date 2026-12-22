// This week's study plan, from stored answers, leaks and lessons. Everything here is worked out by code; Claude may
// only put it in other words (tutor-plan-view.js). Pure: no page, no storage.
//
//   plan: {topic, title, why, made, base: {score, n} | null, steps: [{id, kind, text, sub, goal, go: [screen, opts], ...}],
//          ticked: {stepId: time}, note, past: [{title, made, done, of}], words}
import { sum } from "./util.js";
import { flatten } from "./leaks.js";
import { LESSONS, lesson } from "./lessons.js";
import { topic, topicOfDrill, topicOfSpot } from "./tutor-topics.js";
import { combo, classOf, className, prettyAll } from "./cards.js";
import { STREETS } from "./model.js";

export const WEEK = 7 * 864e5;
const HANDS = 20;
const ASKS = 5;

const cap = (t) => t[0].toUpperCase() + t.slice(1);
const many = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;

/** Where Study opens a stored answer, or null when its flop is not stored. */
export function studyOf(a, flops = []) {
  const [id, rest = "", stack] = String(a?.k || "").split("|");
  if (id === "pf") return { mode: "preflop", line: rest.split(" ").filter(Boolean), players: 6, stack: +stack || 100, ...(a.c?.length === 2 && { k: classOf(...a.c) }) };
  if (!flops.some((x) => x.id === id)) return null;
  return { mode: "flops", id, steps: rest.split(".").filter(Boolean).map((s) => (/^\d+$/.test(s) ? +s : s)), ...(a.c?.length === 2 && { combo: combo(...a.c) }) };
}
/** A spot worth looking at when the player has no mistake of their own on the idea. */
const LOOK = {
  opening: ["", "UTG first in, then step through the seats"], ranges: ["f f f", "BTN first in"], "bb-defence": ["f f f r2.5 f", "BB against a BTN open"], threebet: ["f f r2.5", "BTN against a CO open"],
  "facing-threebet": ["f f f r2.5 f r11", "BTN against a BB 3-bet"], "threebet-pots": ["f f f r2.5 f r11", "BTN against a BB 3-bet"], "blind-battle": ["f f f f", "SB when everyone has folded"], limpers: ["c f f", "BTN against a limp"],
  short: ["f f f", "BTN first in with 40 bb", 40], "four-bet": ["f f f r2.5 f r11", "BTN against a BB 3-bet"],
};

/**
 * A plan. x: {analysis, sessions, lessons: {id: time}, flops: [index entries], due, drills: Set of drill ids that can be
 * played, now, avoid: topic id finished last, wish: {topic, at, name} a goal the player set in Progress, check: the starting check
 * (check.js), which stands in while there are few answers}
 */
export function makePlan({ analysis: a, sessions, lessons = {}, flops = [], due = 0, drills = null, now = Date.now(), avoid = null, wish = null, check = null }) {
  const all = flatten(sessions);
  const can = (id) => !drills || drills.has(id);
  const about = (l) => topicOfDrill(l.drill) || topicOfSpot(l.focus && { s: l.focus.street, k: l.focus.key, p: l.focus.pos });
  const list = a.leaks.map((l) => ({ l, t: about(l) })).filter((x) => x.t && x.t.drills.some(can));
  const pick = list.find((x) => x.t.id !== avoid) || list[0];
  let t = pick?.t;
  let why;
  const wished = wish && wish.topic !== avoid && topic(wish.topic)?.drills.some(can) ? topic(wish.topic) : null;
  // Eight answers are a hint at most: enough to choose between lessons, not enough to skip the first ones for a beginner.
  const hint = !pick && all.length < 30 && check?.level > 1 ? (check.missed || []).map(topicOfDrill).find((x) => x && x.id !== avoid && x.drills.some(can)) : null;
  const same = wished && list.find((x) => x.t.id === wished.id);
  if (wished) {
    t = wished;
    why = `You chose this as your goal in Progress${wish.name ? `: ${wish.name[0].toLowerCase()}${wish.name.slice(1)}` : ""}.${same ? ` ${same.l.title}: ${same.l.detail}` : ""}`.replace(/\s+/g, " ");
  } else if (hint) {
    t = hint;
    why = `You missed a spot of this kind in the starting check. That is a hint, not proof, so the plan changes once your results say more.`;
  } else if (pick) why = `${pick.l.title}: ${pick.l.detail}`.replace(/\s+/g, " ");
  else {
    // Nothing stands out: go on with the course.
    t = LESSONS.filter((l) => !lessons[l.id]).map((l) => topicOfLesson(l, can)).find((x) => x && x.id !== avoid) || topic("turn-barrel");
    if (!t.drills.some(can)) t = topic("opening");
    why = all.length < 30 ? `You have ${many(all.length, "answer")} so far, too few to show a habit. This week follows the course, and the plan changes once your results say more.` : "No habit stands out in your results, so this week goes on with the course.";
  }
  const lead = wished ? same : pick;
  const drill = lead && t.drills.includes(lead.l.drill) && can(lead.l.drill) ? lead.l.drill : t.drills.find(can);
  const steps = [];
  const le = lesson(t.lesson);
  if (le && (!lessons[le.id] || !pick)) {
    const x = lessons[le.id] ? LESSONS.find((l) => !lessons[l.id]) : le;
    if (x) steps.push({ id: "lesson", kind: "lesson", lesson: x.id, text: `Read the lesson "${x.name}"`, sub: x.sum, goal: 1, go: ["learn", { lesson: x.id }] });
  }
  const mine = all.filter((h) => topicOfSpot(h)?.id === t.id);
  if (drill) steps.push({ id: "drill", kind: "drill", drill, text: `Play ${HANDS} spots of ${t.name}`, sub: "Any time this week, in one go or in parts", goal: HANDS, go: ["practice", { drill }] });
  const worst = [...mine].reverse().filter((h) => h.score < 60).sort((x, y) => (y.l || 0) - (x.l || 0) || y.t - x.t).find((h) => studyOf(h, flops));
  if (worst) steps.push({ id: "study", kind: "study", text: "Look at a hand you missed in Study", sub: `${worst.c?.length === 2 ? className(classOf(...worst.c)) : "A hand"} in ${worst.p}${worst.b?.length ? ` on ${prettyAll(worst.b)}` : ""}, ${STREETS[worst.s].toLowerCase()}. See which hands take the other action`, goal: 1, go: ["study", studyOf(worst, flops)] });
  else {
    const p = LOOK[t.id];
    const f = !p && flops[0];
    if (p || !f) steps.push({ id: "study", kind: "study", text: "Study one chart", sub: (p || LOOK.opening)[1], goal: 1, go: ["study", { mode: "preflop", line: (p || LOOK.opening)[0].split(" ").filter(Boolean), players: 6, stack: p?.[2] || 100 }] });
    else steps.push({ id: "study", kind: "study", text: "Study one solved flop", sub: `${f.who}, ${f.pot_type}, ${f.board}. Tap a few hands and guess before you look`.replace(f.board, boardWords(f.board)), goal: 1, go: ["study", { mode: "flops", id: f.id, steps: [] }] });
  }
  steps.push({ id: "quiz", kind: "quiz", topic: t.id, text: `Answer ${ASKS} quiz questions on ${t.name}`, sub: "In the chat, graded by the solver", goal: ASKS, go: null });
  if (due >= 3) steps.push({ id: "review", kind: "review", text: `Replay ${Math.min(due, 10)} missed hands`, sub: `${many(due, "hand")} you got wrong ${due === 1 ? "is" : "are"} due again`, goal: Math.min(due, 10), go: ["practice", { mode: "review" }] });
  const recent = mine.slice(-40);
  return {
    topic: t.id, leak: lead?.l.id || null, weight: lead?.l.weight || 0, ...(wished && { wish: true }), title: cap(t.name), why, made: now, answers: all.length,
    base: recent.length >= 5 ? { score: Math.round(sum(recent.map((h) => h.score)) / recent.length), n: recent.length } : null, steps, ticked: {}, note: "", past: [], words: null,
  };
}
const boardWords = (b) => String(b).match(/../g).map((c) => (c[0] === "T" ? "10" : c[0]) + { c: "\u2663", d: "\u2666", h: "\u2665", s: "\u2660" }[c[1]]).join(" ");
function topicOfLesson(l, can) {
  return ["opening", "ranges", "odds", "equity", "threebet", "bb-defence", "advantage", "cbet", "sizing", "facing-cbet", "checkraise", "turn-barrel", "river-call", "threebet-pots", "limpers", "multiway"].map(topic).find((t) => t.lesson === l.id && t.drills.some(can));
}

const hands = (sessions, since, ok) => (sessions || []).reduce((n, s) => n + (s.hands || []).filter((a) => (a.t || s.start || 0) > since && ok(a, s)).length, 0);
/** {steps: [{...step, n, done}], done, of, now: {score, n} | null} counted from what is stored. */
export function progress(plan, { sessions, lessons = {} }) {
  const since = plan.made;
  const count = {
    lesson: (s) => (lessons[s.lesson] ? 1 : 0),
    drill: (s) => hands(sessions, since, (a, x) => (a.d || x.drill) === s.drill && x.mode !== "quiz"),
    quiz: (s) => hands(sessions, since, (a, x) => x.mode === "quiz" && x.topic === s.topic),
    review: () => hands(sessions, since, (a, x) => x.mode === "review"),
    study: () => 0,
  };
  const steps = plan.steps.map((s) => {
    const n = Math.min(s.goal, count[s.kind]?.(s) || 0);
    return { ...s, n, done: n >= s.goal || !!plan.ticked?.[s.id] };
  });
  const fresh = flatten(sessions).filter((h) => h.t > since && topicOfSpot(h)?.id === plan.topic);
  return { steps, done: steps.filter((s) => s.done).length, of: steps.length, now: fresh.length >= 5 ? { score: Math.round(sum(fresh.map((h) => h.score)) / fresh.length), n: fresh.length } : null };
}

/** Why the plan should change now, as a sentence for the player, or null. A finished one waits for the player. */
export function outdated(plan, x) {
  const { analysis: a, now = Date.now() } = x;
  const p = progress(plan, x);
  if (p.done === p.of) return null;
  if (now - plan.made > WEEK) return `A week has passed: ${p.done} of ${p.of} steps done last time.`;
  if (x.wish?.at > plan.made && x.wish.topic !== plan.topic) return "You set a goal in Progress, so the plan follows it.";
  if (x.check?.at > plan.made && x.check.level > 1 && !plan.leak && (a.hands || 0) < 30) return "Your starting check is in, so the plan follows it.";
  if (plan.wish) return null; // the player's own choice stands until the week is over
  const since = (a.hands || 0) - (plan.answers || 0);
  if (since < 30) return null;
  if (!plan.leak) return a.leaks.length ? "Your results now show something to work on, so the plan has changed." : null;
  const mine = a.leaks.find((l) => l.id === plan.leak);
  if (!mine) return `${plan.title} no longer stands out as a weak spot, so the plan has moved on.`;
  const top = a.leaks[0];
  return top.id !== mine.id && topicOfDrill(top.drill)?.id !== plan.topic && top.weight > mine.weight * 1.5 ? "Newer results show something that costs you more, so the plan has changed." : null;
}
/** `asked`: the player wants another one, so the same idea does not come straight back when there is a choice. */
export const nextPlan = (old, x, note = "", asked = false) => {
  const p = old && progress(old, x);
  const plan = makePlan({ ...x, avoid: p && (asked || p.done === p.of) ? old.topic : null });
  return { ...plan, note, past: old ? [{ title: old.title, made: old.made, done: p.done, of: p.of }, ...(old.past || [])].slice(0, 12) : [] };
};
const num = (v) => typeof v === "number" && Number.isFinite(v);
/** Storage may hold anything. */
export const soundPlan = (p) => !!p && !!topic(p.topic) && num(p.made) && typeof p.title === "string" && typeof p.why === "string" && Array.isArray(p.steps) && p.steps.length > 0 && p.steps.every((s) => s && typeof s.id === "string" && typeof s.text === "string" && num(s.goal));

/** The plan in lines, for Claude. */
export function planFacts(plan, p) {
  return [
    `This week's focus, chosen by the app from the player's results: ${plan.title}. Reason: ${plan.why}`,
    ...(plan.base ? [`Before the plan the player scored ${plan.base.score} out of 100 on this over ${many(plan.base.n, "answer")}.`] : []),
    ...(p.now ? [`Since then ${p.now.score} out of 100 over ${many(p.now.n, "answer")}.`] : []),
    `Steps: ${p.steps.map((s, i) => `${i + 1}. ${s.text}${s.done ? " (done)" : s.n ? ` (${s.n} of ${s.goal})` : ""}`).join("; ")}.`,
  ];
}
