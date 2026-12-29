// This week's study plan, from stored answers, leaks and lessons. Everything here is worked out by code; Claude may
// only put it in other words (tutor-plan-view.js). Pure: no page, no storage.
//
//   plan: {topic, title, why, made, base: {score, n} | null, steps: [{id, kind, text, sub, goal, go: [screen, opts], ...}],
//          ticked: {stepId: time}, note, past: [{title, made, done, of}], words}
import { sum } from "./util.js";
import { flatten } from "./leaks.js";
import { leanSay } from "./lean.js";
import { compareSets, gainOf } from "./patterns.js";
import { dueFor, overcome, resultsOf } from "./retest.js";
import { LESSONS, lesson } from "./lessons.js";
import { lessonsOf, topic, topicOfDrill, topicOfSpot } from "./tutor-topics.js";
import { combo, classOf, className, prettyAll } from "./cards.js";
import { STREETS, readPreKey } from "./model.js";

export const WEEK = 7 * 864e5;
const HANDS = 20;
const ASKS = 5;

const cap = (t) => t[0].toUpperCase() + t.slice(1);
const many = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;

/** Where Study opens a stored answer, or null when its flop is not stored. */
export function studyOf(a, flops = []) {
  const [id, ...rest] = String(a?.k || "").split("|");
  if (id === "pf" && readPreKey(a.k)?.stacks) return null; // Study knows only equal stacks
  if (id === "pf") return { mode: "preflop", ...readPreKey(a.k), ...(a.c?.length === 2 && { k: classOf(...a.c) }) };
  if (id === "mw") {
    const [pot, at = ""] = rest;
    return pot ? { mode: "multi", id: pot, at } : null;
  }
  if (!flops.some((x) => x.id === id)) return null;
  return { mode: "flops", id, steps: (rest[0] || "").split(".").filter(Boolean).map((s) => (/^\d+$/.test(s) ? +s : s)), ...(a.c?.length === 2 && { combo: combo(...a.c) }) };
}
/** Why a finding is the focus: what happens, how sure that is, and one thing to do about it. */
const saysOf = (l) => (l.sure === "early" ? `Worth watching, but not proven: ${l.title[0].toLowerCase()}${l.title.slice(1)}. ${l.detail.replace(/ That is an early sign.*$/, "")} Early signs often turn out to be chance, and this week's spots will show which it is.` : `${l.title}. ${l.detail}${l.fix ? ` ${l.fix}` : ""}`).replace(/\s+/g, " ");
/** A spot worth looking at when the player has no mistake of their own on the idea. */
const LOOK = {
  opening: ["", "UTG first in, then step through the seats"], ranges: ["f f f", "BTN first in"], "bb-defence": ["f f f r2.5 f", "BB against a BTN open"], threebet: ["f f r2.5", "BTN against a CO open"],
  "facing-threebet": ["f f f r2.5 f r11", "BTN against a BB 3-bet"], "threebet-pots": ["f f f r2.5 f r11", "BTN against a BB 3-bet"], "blind-battle": ["f f f f", "SB when everyone has folded"], limpers: ["c f f", "BTN against a limp"],
  short: ["f f f", "BTN first in with 40 bb", 40], "four-bet": ["f f f r2.5 f r11", "BTN against a BB 3-bet"],
};

/** The same spot at a bigger table: the seats in front have folded. The first seat stays the first. */
const atTable = (line, n) => (line.length && !/^c/.test(line[0]) ? [...Array(Math.max(0, n - 6)).fill("f"), ...line] : line.length ? [line[0], ...Array(Math.max(0, n - 6)).fill("f"), ...line.slice(1)] : line);

/**
 * A plan. x: {analysis, sessions, lessons: {id: time}, flops: [index entries], due, drills: Set of drill ids that can be
 * played, byName: those that open only when the player asks for them, now, avoid: topic id finished last, wish: {topic, at, name} a goal the player set in Progress, check: the starting check
 * (check.js), which stands in while there are few answers, seats: at the player's table}
 */
export function makePlan({ analysis: a, sessions, lessons = {}, flops = [], due = 0, drills = null, byName = null, now = Date.now(), avoid = null, wish = null, check = null, seats = 6 }) {
  const all = flatten(sessions);
  const can = (id) => !drills || drills.has(id);
  const open = (id) => can(id) || !!byName?.has(id); // a goal of the player's own may lead to drills that are not suggested
  const about = (l) => topic(l.topic) || topicOfDrill(l.drill) || topicOfSpot(l.focus && { s: l.focus.street, k: l.focus.key, p: l.focus.pos });
  // A clear weakness first. Without one, an early sign: playing more such spots is how it is proven or cleared.
  const list = [...a.leaks, ...(a.signs || [])].map((l) => ({ l, t: about(l) })).filter((x) => x.t && x.t.drills.some(can));
  const pick = list.find((x) => x.t.id !== avoid) || list[0];
  let t = pick?.t;
  let why;
  const wished = wish && wish.topic !== avoid && topic(wish.topic)?.drills.some(open) ? topic(wish.topic) : null;
  // Eight answers are a hint at most: enough to choose between lessons, not enough to skip the first ones for a beginner.
  const hint = !pick && all.length < 30 && check?.level > 1 ? (check.missed || []).map(topicOfDrill).find((x) => x && x.id !== avoid && x.drills.some(can)) : null;
  const same = wished && list.find((x) => x.t.id === wished.id);
  if (wished) {
    t = wished;
    why = `You chose this as your goal in Progress${wish.name ? `: ${wish.name[0].toLowerCase()}${wish.name.slice(1)}` : ""}.${same ? ` ${saysOf(same.l)}` : ""}`.replace(/\s+/g, " ");
  } else if (hint) {
    t = hint;
    why = `You missed a spot of this kind in the starting check. That is a hint, not proof, so the plan changes once your results say more.`;
  } else if (pick) why = saysOf(pick.l);
  else {
    // Nothing stands out: go on with the course.
    t = LESSONS.filter((l) => !lessons[l.id]).map((l) => topicOfLesson(l, can)).find((x) => x && x.id !== avoid) || topic("turn-barrel");
    if (!t.drills.some(can)) t = topic("opening");
    // What practice holds back for now cannot be the week's work, but it is there, and saying that nothing is would be wrong.
    const held = a.leaks.find((l) => about(l) && !about(l).drills.some(can));
    why = held ? `Your results point to ${held.title[0].toLowerCase()}${held.title.slice(1)}. Practice leaves those spots out for now, because the answers there are rougher, so this week goes on with the course. To work on it anyway, set the spots in Practice to All.`
      : a.lean ? `${leanSay(a.lean).count} Single answers hardly show that, so watch it while this week goes on with the course.`
      : all.length < 30 ? `You have ${many(all.length, "answer")} so far, too few to show a habit. This week follows the course, and the plan changes once your results say more.` : all.length < 250 ? `No habit stands out in ${many(all.length, "answer")} so far. This week goes on with the course, and the plan changes once your results say more.` : "No habit stands out in your results: your mistakes are spread evenly. So this week goes on with the course.";
  }
  const lead = wished ? same : pick;
  const drill = lead && t.drills.includes(lead.l.drill) && can(lead.l.drill) ? lead.l.drill : t.drills.find(can) || (wished ? t.drills.find(open) : undefined);
  const steps = [];
  const le = lesson(lead?.l.lesson) || lesson(lessonsOf(t).find((id) => !lessons[id]) || t.lesson); // a mistake with three or more players in has a lesson of its own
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
    const crowd = t.id === "multiway";
    const f = !p && flops[0];
    if (crowd) steps.push({ id: "study", kind: "study", text: "Look through one pot with several players", sub: "Pick a solved pot and see which hands still bet", goal: 1, go: ["study", { mode: "multi" }] });
    else if (p || !f) steps.push({ id: "study", kind: "study", text: "Study one chart", sub: (p || LOOK.opening)[1], goal: 1, go: ["study", { mode: "preflop", line: atTable((p || LOOK.opening)[0].split(" ").filter(Boolean), seats), players: Math.max(6, seats), stack: p?.[2] || 100 }] });
    else steps.push({ id: "study", kind: "study", text: "Study one solved flop", sub: `${f.who}, ${f.pot_type}, ${f.board}. Tap a few hands and guess before you look`.replace(f.board, boardWords(f.board)), goal: 1, go: ["study", { mode: "flops", id: f.id, steps: [] }] });
  }
  steps.push({ id: "quiz", kind: "quiz", topic: t.id, text: `Answer ${ASKS} quiz questions on ${t.name}`, sub: "In the chat, graded by the solver", goal: ASKS, go: null });
  if (due >= 3) steps.push({ id: "review", kind: "review", text: `Replay ${Math.min(due, 10)} missed hands`, sub: `${many(due, "hand")} you got wrong ${due === 1 ? "is" : "are"} due again`, goal: Math.min(due, 10), go: ["practice", { mode: "review" }] });
  const recent = mine.slice(-40);
  return {
    topic: t.id, leak: lead?.l.id || null, ...(lead && { leakTitle: lead.l.title }), weight: lead?.l.weight || 0, ...(lead?.l.sure === "early" && { early: true }), ...(wished && { wish: true }), title: cap(t.name), why, made: now, answers: all.length,
    base: recent.length >= 5 ? { score: Math.round(sum(recent.map((h) => h.score)) / recent.length), n: recent.length } : null, steps, ticked: {}, note: "", past: [], words: null,
  };
}
const boardWords = (b) => String(b).match(/../g).map((c) => (c[0] === "T" ? "10" : c[0]) + { c: "\u2663", d: "\u2666", h: "\u2665", s: "\u2660" }[c[1]]).join(" ");
function topicOfLesson(l, can) {
  return ["opening", "ranges", "odds", "equity", "threebet", "bb-defence", "advantage", "cbet", "sizing", "facing-cbet", "checkraise", "turn-barrel", "turn-defence", "turn-probe", "river-bet", "river-call", "threebet-pots", "limpers", "multiway"].map(topic).find((t) => lessonsOf(t).includes(l.id) && t.drills.some(can));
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
  return { steps, done: steps.filter((s) => s.done).length, of: steps.length, now: fresh.length >= 5 ? { score: Math.round(sum(fresh.map((h) => h.score)) / fresh.length), n: fresh.length } : null, compared: compared(plan, { sessions }) };
}

const PROVEN = "What was only a sign has now shown often enough to call it a weakness.";
/** Why the plan should change now, as a sentence for the player, or null. A finished one waits for the player. */
export function outdated(plan, x) {
  const { analysis: a, now = Date.now() } = x;
  const p = progress(plan, x);
  if (p.done === p.of) return null;
  if (now - plan.made > WEEK) return `A week has passed: ${p.done} of ${p.of} steps done last time.`;
  if (x.wish?.at > plan.made && x.wish.topic !== plan.topic) return "You set a goal in Progress, so the plan follows it.";
  if (x.check?.at > plan.made && x.check.level > 1 && !plan.leak && (a.hands || 0) < 30) return "Your starting check is in, so the plan follows it.";
  if (plan.wish) return null; // the player's own choice stands until the week is over
  if (plan.leak && overcome(flatten(x.sessions), x.sessions).get(plan.leak) > plan.made && !a.leaks.some((l) => l.id === plan.leak)) return `A re-test shows that this has got better, so the plan has moved on: ${(plan.leakTitle || plan.title).toLowerCase()}.`;
  const drill = plan.steps.find((s) => s.kind === "drill")?.drill;
  if (drill && x.byName?.has(drill)) return "Practice now keeps to spots the solver is sure of, so the plan has changed.";
  const since = (a.hands || 0) - (plan.answers || 0);
  if (since < 30) return null;
  const clear = a.leaks.filter((l) => l.topic !== plan.topic && topicOfDrill(l.drill)?.id !== plan.topic);
  if (!plan.leak) return clear.length ? "Your results now show something to work on, so the plan has changed." : null;
  const same = (l) => l.id === plan.leak || l.topic === plan.topic;
  // A sign that has proven real: the plan says so, and the way to its re-test starts (nextPlan).
  if (plan.early && a.leaks.some((l) => l.id === plan.leak)) return PROVEN;
  const mine = a.leaks.find(same);
  if (mine) return clear[0] && clear[0].weight > mine.weight * 1.8 ? "Newer results show something that costs you more, so the plan has changed." : null;
  // An early sign that did not hold gives way to something clear, or goes once enough spots have spoken against it.
  if (plan.early && clear.length) return "Your results now show something clearer to work on, so the plan has changed.";
  if (plan.early && since >= 80 && !(a.signs || []).some(same)) return `More spots have cleared ${plan.title[0].toLowerCase()}${plan.title.slice(1)}: it was chance, or you have fixed it, so the plan has moved on.`;
  if (!plan.early && since >= 80 && !(a.signs || []).some(same)) return `${plan.title} no longer stands out in your latest spots, so the plan has moved on.`;
  return null; // a weakness that has only become less clear is worth finishing the week for
}
/** `asked`: the player wants another one, so the same idea does not come straight back when there is a choice. */
export const nextPlan = (old, x, note = "", asked = false) => {
  const p = old && progress(old, x);
  const plan = makePlan({ ...x, avoid: p && (asked || p.done === p.of) ? old.topic : null });
  // Proven weaknesses that were a focus, each from the first time on, for gains() below. At most ten, for four months.
  // One that comes back after a re-test had shown it gone starts anew.
  const gone = overcome(flatten(x.sessions), x.sessions);
  const kept = focusesOf(old).filter((f) => plan.made - f.at < 120 * 864e5 && !(!plan.early && f.id === plan.leak && gone.get(f.id) > f.at)).slice(-9);
  const lead = !plan.early && plan.leak && !kept.some((f) => f.id === plan.leak) ? [focusOf(plan)] : [];
  // The same work goes on: what is done of the week stays done.
  if (old?.early && note === PROVEN && plan.leak === old.leak && !plan.early) return { ...plan, made: old.made, answers: old.answers, base: old.base, steps: old.steps, ticked: old.ticked, note, focuses: [...kept, ...lead], past: old.past || [] };
  return { ...plan, note, focuses: [...kept, ...lead], past: old ? [{ title: old.title, made: old.made, done: p.done, of: p.of }, ...(old.past || [])].slice(0, 12) : [] };
};
const focusOf = (p) => ({ id: p.leak, title: p.leakTitle || p.title, at: p.made });
export const focusesOf = (p) => (Array.isArray(p?.focuses) ? p.focuses.filter((f) => f && typeof f.id === "string" && typeof f.title === "string" && num(f.at)) : p?.leak && !p.early && num(p.made) ? [focusOf(p)] : []);
/**
 * Weaknesses that were a focus and have clearly become rarer since: [{id, title, now: {n, o}, before: {n, o}, still, text}], best proven first.
 * The latest 60 chances to go wrong that way against those before it was a focus. Asked every day, so GAIN is high. With the re-test (retest.js), which
 * sees most of the gains, 3 of 400 fresh simulated players who changed nothing were told of one within six weeks with the spots practice deals from the start, and 3 of 300 with all spots.
 * Of 150 who always fold too much on rivers it was 6.
 */
const GAIN = 3.6;
export function gains(plan, { sessions, analysis: a }) {
  const all = flatten(sessions);
  return focusesOf(plan).map((f) => ({ ...f, ...gainOf(f.id, all, f.at), still: [...(a?.leaks || []), ...(a?.signs || [])].some((l) => l.id === f.id) }))
    .filter((g) => g.now && g.now.n >= 25 && g.before.n >= 25 && g.share >= 0.6 && g.z >= GAIN).sort((x, y) => y.z - x.z)
    .map((g) => ({ ...g, text: `Before it was your focus this went wrong ${g.before.o} times in ${g.before.n} chances, lately ${g.now.o} in ${g.now.n}.${g.still ? " It still costs you." : ""}` }));
}
/**
 * How every weakness that was a focus is doing, for Progress and the plan, the newest first:
 * [{id, title, at, state: "better" | "ready" | "again" | "training", last: what its latest re-test said (retest.js) or null, due, rarer: the entry of gains() or null, still}]
 */
export function works(plan, { sessions, analysis: a, now = Date.now() }) {
  const all = flatten(sessions);
  const rarer = gains(plan, { sessions, analysis: a });
  return focusesOf(plan).map((f) => {
    const tests = resultsOf(f, all, sessions);
    const won = tests.find((r) => r.better) || null;
    const due = dueFor(f, all, sessions, now);
    return { ...f, state: won ? "better" : due.ready ? "ready" : tests.length ? "again" : "training", last: won || tests.at(-1) || null, due, rarer: rarer.find((g) => g.id === f.id) || null, still: [...(a?.leaks || []), ...(a?.signs || [])].some((l) => l.id === f.id) };
  }).sort((x, y) => y.at - x.at);
}
/**
 * Is the idea of a plan going better since it was made? {say: "up" | "down" | "same" | "few", now, before, n}. An idea becomes the
 * plan when it looks its worst, so some of the rise after that is chance: like spots are compared, over more than the worst days.
 */
export function compared(plan, { sessions }) {
  const mine = flatten(sessions).filter((h) => topicOfSpot(h)?.id === plan.topic);
  const [old, now] = [mine.filter((h) => h.t <= plan.made).slice(-200), mine.filter((h) => h.t > plan.made)];
  if (now.length < 20 || old.length < 20) return { say: "few", n: now.length, need: 20 };
  const c = compareSets(now, old);
  if (c.share < 0.6 || c.now === null) return { say: "few", n: now.length, need: 20 };
  return { say: Math.abs(c.z) >= 2.5 && c.z * (c.now - c.before) > 0 ? (c.z > 0 ? "up" : "down") : "same", now: Math.round(c.now), before: Math.round(c.before), n: now.length };
}
const num = (v) => typeof v === "number" && Number.isFinite(v);
/** Storage may hold anything. */
export const soundPlan = (p) => !!p && !!topic(p.topic) && num(p.made) && typeof p.title === "string" && typeof p.why === "string" && Array.isArray(p.steps) && p.steps.length > 0 && p.steps.every((s) => s && typeof s.id === "string" && typeof s.text === "string" && num(s.goal));

/** The plan in lines, for Claude. */
export function planFacts(plan, p) {
  return [
    `This week's focus, chosen by the app from the player's results: ${plan.title}. Reason: ${plan.why}`,
    ...(plan.early ? ["That is an early sign, not a proven weakness. Say so if you mention it."] : []),
    ...(p.compared && p.compared.say !== "few" ? [`On spots just as hard the player scored ${p.compared.before} out of 100 on this before the plan and ${p.compared.now} over ${many(p.compared.n, "answer")} since. ${p.compared.say === "same" ? "That gap can be chance, so do not call it progress." : p.compared.say === "up" ? "That is more than chance explains." : "That drop is more than chance explains."}`] : []),
    ...(p.works || []).filter((w) => w.last).slice(0, 3).map((w) => `Re-test of an earlier focus, ${w.title}: wrong ${w.last.now.o} times in ${w.last.now.n} chances, before that ${w.last.before.o} in ${w.last.before.n}. ${w.state === "better" ? "That is a proven gain." : "That is not proven to be a gain, so do not call it one."}`),
    `Steps: ${p.steps.map((s, i) => `${i + 1}. ${s.text}${s.done ? " (done)" : s.n ? ` (${s.n} of ${s.goal})` : ""}`).join("; ")}.`,
  ];
}
