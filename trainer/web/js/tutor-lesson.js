// A short lesson made from the player's own recent answers: the idea that costs them most, two of their own hands with it,
// what to do about it and a first question to try. Put together by the app, so it needs no Claude and no solver.
import { sum } from "./util.js";
import * as store from "./store.js";
import { GRADES, counts } from "./model.js";
import { flatten } from "./leaks.js";
import { lessonsOf, topicOfSpot } from "./tutor-topics.js";
import { costliest, lookBack } from "./tutor-review.js";
import { sound, spotSay, unpack } from "./tutor-spotcard.js";

export const LESSON = "Teach me from my last mistakes";
const ASK = /^(?:please |can you |could you )*(?:teach me|(?:give|make|show) me a (?:short )?lesson|a lesson|learn) (?:from|on|about|out of) my (?:own )?(?:last |latest |recent )?(?:mistakes|errors|misses)[\s.!?]*$/i;
/** How many of the latest answers count, and what a miss weighs whose cost nobody knows (before the flop), in bb. */
const LAST = 200;
const UNKNOWN = 0.25;
const wrong = (a) => GRADES[a.g].score < 100;

/** The idea to teach: {topic, list} with the answers on it, or null when there is nothing to learn from. */
export function weakest(answers) {
  const by = new Map();
  for (const a of answers.slice(-LAST)) {
    if (!GRADES[a.g] || !counts(a.g) || !sound(unpack(a))) continue;
    const t = topicOfSpot(a);
    if (t) by.set(t.id, { topic: t, list: [...(by.get(t.id)?.list || []), a] });
  }
  const cost = (x) => sum(x.list.filter(wrong).map((a) => (typeof a.l === "number" ? a.l : UNKNOWN)));
  const l = [...by.values()].filter((x) => costliest(x.list, 1).length).sort((a, b) => cost(b) - cost(a));
  // Two misses say more than one, however dear that one was.
  return l.find((x) => x.list.filter(wrong).length > 1) || l[0] || null;
}

/** The lesson as an answer of the app: {text, shown}. */
export function lessonOf(answers, { drills = null } = {}) {
  const x = weakest(answers);
  if (!x) return { text: answers.length ? "Your latest answers hold no mistake to learn from. A quiz will find the edges.\n\n[[quiz topic=\"mix\"]]" : "There are no answers of yours to learn from yet. Play a few hands in Practice first, or start with a question here.\n\n[[quiz topic=\"mix\"]]" };
  const { topic: t, list } = x;
  const r = lookBack(list, { drills });
  const two = costliest(list, 2);
  const n = list.filter(wrong).length;
  const s = [`**${t.name[0].toUpperCase() + t.name.slice(1)}** is where your latest answers cost most: ${n} of ${list.length} went wrong${r.lost >= 0.005 ? `, ${r.lost.toFixed(2)} bb given up where the cost is known` : ""}.${n < 4 ? " A few hands prove no habit, but they are worth a look." : ""}`];
  s.push(two.length > 1 ? "Two of them:" : "The hand:");
  two.forEach((_, i) => s.push(`[[moment n="${i + 1}"]]`));
  const p = r.pattern;
  if (p) s.push(`${p.once ? "What went wrong there:" : "**What they have in common:**"} ${p.text}${p.once ? "" : `, in ${p.n} of ${p.of} such spots`}. ${p.fix}`);
  else s.push("The app found no single habit behind them. Look at what the solver does in each one and why.");
  const read = store.get("meta", "lessons")?.done || {};
  const next = lessonsOf(t).find((id) => !read[id]) || t.lesson;
  if (next) s.push(`[[lesson id="${next}"]]`);
  s.push("Now one to try:", `[[quiz topic="${t.id}"]]`);
  return { text: s.join("\n\n"), shown: Object.fromEntries(two.map((a, i) => [`moment n="${i + 1}"`, { q: JSON.parse(JSON.stringify(unpack(a))), a: a.a, say: `One of the player's own recent hands on ${t.name}: ${spotSay(unpack(a), a.a)}.` }])) };
}
export const latest = () => flatten(store.all("sessions").filter((x) => Array.isArray(x.hands)).sort((a, b) => (a.start || 0) - (b.start || 0)));
export const lessonAsk = (text) => (text === LESSON || ASK.test(String(text).trim()) ? lessonOf(latest()) : null);

/** A new chat with the lesson in it. */
export async function startLesson() {
  const { Chat, open, remember } = await import("./tutor.js");
  const c = new Chat({ kind: "topic", title: "Lesson from your mistakes", facts: [] });
  remember(c);
  open(c);
  c.send(LESSON);
  return c;
}
