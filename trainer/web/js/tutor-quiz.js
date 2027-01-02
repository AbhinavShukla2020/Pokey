// Quizzes inside a talk: a real spot with cards and answers to tap, dealt by the drills and graded by the solver.
// Claude can place one ([[quiz topic="turn-barrel"]]) and react to the answer; it never decides what is right.
//
//   quizAsk(text, chat)   "quiz me on turn barrels" -> the answer the app gives by itself, or null
//   quizChips(chat)       the buttons under the chat while a quiz runs, or null
//   quizCard(args, ctx, env)   draws the marker (tutor-show.js)
//   startQuiz(topicId)    a new chat with a first question
import { h, fill, sum, uid } from "./util.js";
import { counts } from "./model.js";
import * as store from "./store.js";
import { settings } from "./settings.js";
import { closedSay } from "./trust.js";
import { TOPICS, topic, topicOf, topicOfSpot } from "./tutor-topics.js";
import { noteMastered, noteStruggle } from "./tutor-memory.js";
import { answered, exactWords, gradeOf, lostMark, marksToday, pack, reasonBlock, reasonOf, restWords, roughLine, saying, sound, spotCard, spotSay } from "./tutor-spotcard.js";

/* ---------- what was asked ---------- */

const ASK = /^(?:ok(?:ay)?,? |please |now |can you |could you |will you |let'?s )*(?:quiz|test|drill) me\b(?:\s+(?:again|please|now))?(?:\s*(?:on|about|with|for)\s+)?(.*)$/i;
const GIVE = /^(?:please |can you |could you )?(?:give me|start|i want|let'?s do) (?:a |another |the |some )?(?:quiz|quizzes)\b(?:\s*(?:on|about|with|for)\s+)?(.*)$/i;
const THIS = /^(?:this|that|it|these|spots? like (?:this|that)|this (?:idea|spot|kind of spot|topic))?[\s.!?]*$/i;
const ANY = /^(?:anything|everything|a mix|mixed|whatever|random|my (?:leaks?|weak spots?|mistakes?|weaknesses))[\s.!?]*$/i;
const NEXT = /^(?:next|next (?:question|one|hand)|another(?: one)?|one more)[\s.!?]*$/i;
const STOP = /^(?:stop|end|finish)(?: the)? ?quiz[\s.!?]*$/i;

const mark = (id) => `[[quiz topic="${id}"]]`;

/** Every quiz question of a chat, oldest first: {q, a, level, right} */
export const rounds = (chat) => (chat?.turns || []).flatMap((t) => (t.role === "assistant" ? Object.entries(t.shown || {}).filter(([k]) => /^quiz\b/.test(k)).map(([, x]) => x) : [])).filter((x) => sound(x?.q))
  .map((x) => ({ ...x, right: Number.isInteger(x.a) && x.q.acts[x.a] ? right(gradeOf(x.q, x.a)) : null }));
/** Right or wrong; nothing where the solver's own answer is in doubt. */
const right = (g) => (g.anySize ? true : counts(g) ? g.score === 100 : null); // `anySize`: the play is right, only which size is best cannot be told
const lastTopic = (chat) => {
  for (const t of [...(chat?.turns || [])].reverse()) {
    const m = t.role === "assistant" && /\[\[quiz topic="?([a-z0-9-]+)"?/.exec(t.text);
    if (m) return m[1];
  }
  return null;
};
/** A question is on screen, or was the last thing talked about. */
export const running = (chat) => {
  const l = [...(chat?.turns || [])].reverse().filter((t) => t.role === "assistant").slice(0, 2);
  return !chat?.quizOver && l.some((t) => /\[\[quiz /.test(t.text)) ? lastTopic(chat) : null;
};

export function quizAsk(text, chat) {
  const t = String(text).trim();
  const on = running(chat);
  if (on && NEXT.test(t)) return { text: mark(on) };
  if (on && STOP.test(t)) {
    const l = rounds(chat).filter((x) => x.right !== null);
    return { text: l.length ? `${scoreWords(l)} Your answers count towards your progress like any other.` : "Quiz stopped. No question was answered, so nothing was counted.", over: true };
  }
  const m = ASK.exec(t) || GIVE.exec(t);
  if (!m || t.length > 100) return null;
  const about = m[1].trim();
  let id = null;
  if (ANY.test(about)) id = "mix";
  else if (THIS.test(about)) id = topicFor(chat);
  else id = topicOf(about)?.id || null;
  if (!id) return null; // Claude can say what there is to be quizzed on
  const note = /multi-?\s?way|(three|four|several|many|more) (players|opponents)/i.test(about) ? "These come from a small set of multiway pots solved beforehand. With three or more players no solution is perfect, so only clearly worse choices are marked wrong.\n\n" : "";
  return { text: note + mark(id) };
}
const topicFor = (chat) => (chat?.ctx?.decision ? topicOfSpot(chat.ctx.decision) : chat?.attempt ? topicOfSpot(chat.attempt) : topicOf(chat?.title))?.id || lastTopic(chat) || "mix";

export function quizChips(chat) {
  if (!running(chat) || !rounds(chat).length) return null;
  return !Number.isInteger(rounds(chat).at(-1).a) ? ["End the quiz"] : ["Next question", "End the quiz"];
}
/** The question answered last: {decision (while the page is open), chosen, name, record}. */
export function quizSpot(chat) {
  const x = running(chat) && rounds(chat).at(-1);
  return x && Number.isInteger(x.a) ? { decision: live.get(x.q.t) || null, chosen: x.a, name: "the quiz question", record: answered(x.q, x.a, x.q.t) } : null;
}
export const scoreWords = (l) => {
  const ok = l.filter((x) => x.right).length;
  const lost = sum(l.map((x) => gradeOf(x.q, x.a).loss || 0));
  return `${ok} of ${l.length} right${lost >= 0.005 ? `, ${lost.toFixed(2)} bb given up` : ""}.`;
};

/* ---------- how hard ---------- */

/**
 * The level of the next question, 1 easy to 3 close: up after two right in a row at a level, down after a miss.
 * `past` are earlier results on the topic, scores 0 to 100, for the first question.
 */
export function nextLevel(l, past = []) {
  const done = l.filter((x) => x.right !== null);
  if (!done.length) {
    const s = past.slice(-30);
    return s.length < 8 ? 1 : sum(s) / s.length >= 85 ? 3 : 2;
  }
  const at = done.at(-1).level || 1;
  if (!done.at(-1).right) return Math.max(1, at - 1);
  return Math.min(3, at + (done.length > 1 && done.at(-2).right && (done.at(-2).level || 1) === at ? 1 : 0));
}

/* ---------- dealing ---------- */

const live = new Map(); // id of a question -> its decision, while the page is open
const hold = (id, d) => {
  live.set(id, d);
  if (live.size > 12) live.delete(live.keys().next().value);
};
let ahead = null; // {key, job, abort}: the next question, made while the player reads

export async function make(id, l, signal) {
  const m = await import("./drills.js");
  const done = l.filter((x) => x.right !== null);
  const before = done.at(-1);
  const opt = { now: true, fast: true, signal, avoid: new Set(l.map((x) => x.sig).filter(Boolean)) };
  // A miss is asked again in other clothes before anything new comes.
  if (before && !before.right && !before.again) {
    const d = await m.similar(answered(before.q, before.a), opt).catch(() => null);
    if (d && !d.proxy && !d.rough && String(d.hero.cards) !== String(before.q.c)) return { d, level: nextLevel(l), again: true };
  }
  const { flatten } = await import("./leaks.js");
  const t = topic(id);
  let from = (t ? t.drills : []).map((x) => m.drill(x)).filter((x) => x && x.available !== false);
  // Spots the solver is sure of come first. An idea that has none is still asked when the player wants it.
  if (from.some((x) => m.DRILLS.includes(x))) from = from.filter((x) => m.DRILLS.includes(x));
  const all = flatten(store.all("sessions"));
  if (!from.length) {
    const { analyse } = await import("./leaks.js");
    from = [m.choose(m.profile(store.all("sessions"), analyse(store.all("sessions"))), l.map((x) => x.q.d), m.DRILLS.filter((x) => x.quick))];
  }
  const dr = from[l.length % from.length];
  const level = nextLevel(l, all.filter((a) => from.some((x) => x.id === a.d)).map((a) => a.score));
  return { d: await dr.make({ ...opt, level }), level };
}
const keyOf = (id, l) => `${id}|${l.length}|${l.at(-1)?.a}`;
function deal(id, l) {
  const key = keyOf(id, l);
  if (ahead?.key === key) {
    const { job } = ahead;
    ahead = null;
    return job.catch(() => make(id, l));
  }
  ahead?.abort.abort();
  ahead = null;
  return make(id, l);
}
function prepare(id, l) {
  const abort = new AbortController();
  ahead?.abort.abort();
  ahead = { key: keyOf(id, l), abort, job: make(id, l, abort.signal) };
  ahead.job.catch(() => {});
}

/* ---------- keeping the score ---------- */

/** The answer joins the player's other results: one session document per quiz (or per 100 answers of it), and the review list for a miss. */
export async function keep(chat, a, topicId) {
  let was = store.get("sessions", (chat.quizRun ??= uid()));
  if (was?.hands?.length >= 100) (chat.quizRun = uid()), (was = null); // a full document stays as it is and the next one begins
  store.put("sessions", chat.quizRun, { start: was?.start || Date.now(), drill: a.d, mode: "quiz", topic: topicId, hands: [...(was?.hands || []), a] });
  const { GRADES } = await import("./model.js");
  if (GRADES[a.g].score >= 60 || a.g === "slip") return;
  const { cardId } = await import("./drills.js");
  const old = store.get("cards", cardId(a));
  store.put("cards", cardId(a), { attempt: old?.attempt || a, box: 0, due: Date.now() + 20 * 3600e3, seen: (old?.seen || 0) + 1 });
}

/* ---------- the card ---------- */

/** May the tutor speak up by itself after this answer? The same setting as under a practice answer. */
export const speaks = (score, coach = settings().coach) => coach === "all" || (coach === "mistakes" && score < 100);

export async function quizCard(a, ctx, env) {
  const id = topic(a.topic || a.id)?.id || topicOf(a.topic || "")?.id || "mix";
  const name = topic(id)?.name || "a mix of spots";
  const { chat } = env;
  if (!chat) return { el: h("div"), say: `A question on ${name} the player answers with a tap. The solver grades it and the app keeps the score. Do not add a question of your own.` };
  const box = h("div");
  const at = () => env.memo() || {};
  const others = () => rounds(chat).filter((x) => x.q.t !== at().q?.t);
  const number = () => {
    const l = rounds(chat);
    const k = l.findIndex((x) => x.q.t === at().q?.t);
    return (k < 0 ? l.length : k) + 1;
  };
  const title = () => `Question ${number()}: ${name}`; // no level here: "close decision" would give the answer away, and it is only what the dealer aimed for

  const finish = (words = {}) => {
    const { q, a: i } = at();
    const l = rounds(chat);
    const isLast = l.at(-1)?.q.t === q.t;
    const done = l.filter((x) => x.right !== null);
    fill(box, spotCard(q, {
      title: title(), chosen: i,
      rough: roughLine(q), more: [reasonBlock(words), restWords(q)],
      foot: h("div.tm-foot", h("span.num", scoreWords(done)), isLast && h("button.btn.small.main", { type: "button", onclick: () => chat.live || chat.send("Next question") }, "Next question")),
    }));
  };
  const saidOf = (q, i) => `Quiz question on ${name}, answered. ${spotSay(q, i)}.`;
  const pickAct = async (i) => {
    const { q, a: was } = at();
    if (was !== undefined || !q.acts[i]) return;
    const g = gradeOf(q, i);
    env.note({ a: i, say: saidOf(q, i) });
    finish();
    const d0 = live.get(q.t);
    if (!d0?.rough) keep(chat, answered(q, i), id).catch((e) => console.warn("quiz", e));
    if (topic(id) && counts(g)) {
      if (g.score < 60 && !g.slip) noteStruggle(id);
      else if (rounds(chat).slice(-3).filter((x) => x.right).length === 3) noteMastered(id);
    }
    chat.upTo = box; // the verdict stays in view while the tutor writes below
    chat.tell(); // the buttons under the chat change
    prepare(id, rounds(chat));
    const { why } = await import("./why.js");
    const dr = await import("./drills.js");
    const d = d0 || (await dr.replay({ ...answered(q, i) }, { exact: true }).catch(() => null));
    let words = { lines: [], tip: "", nums: [] };
    if (d) {
      await dr.rangeEquity(d);
      words = reasonOf(why(d, i));
      env.note(words);
      finish(words);
    }
    if (speaks(g.score)) react(chat, q, i, d, name, [...words.lines, words.tip, ...words.nums]);
  };
  const ask = () => fill(box, spotCard(at().q, { title: title(), onPick: pickAct, foot: h("p.tm-exact", exactWords(at().q)) }));

  const begin = async () => {
    chat.upTo = null;
    fill(box, h("figure.tv.tm-card.is-quiz", h("div.tv-head", { role: "status" }, h("div.tv-names", h("b.tv-title", `Dealing a question on ${name}`), h("span.tv-sub", "A turn or river is solved first, which can take some seconds"))), h("div.tv-hole", { style: { height: "150px" } })));
    try {
      const x = await deal(id, others());
      const q = pack(x.d);
      hold(q.t, x.d);
      env.note({ q, sig: x.d.sig, level: x.level, ...(x.again && { again: true }), say: `An open quiz question on ${name}: ${spotSay(q)}. The player has not answered. Do not give the answer or a hint unless asked for a hint.` });
      ask();
      chat.tell();
    } catch (e) {
      const t = String(e?.message || "");
      env.note({ say: "No question could be dealt." });
      fill(box, h("figure.tv.tm-card.is-quiz", h("p", /^[A-Z].*\.$/.test(t) && !/Error/.test(t) ? t : "The solver could not make this question."), h("div", h("button.btn.small", { type: "button", onclick: begin }, "Try again"))));
    }
  };
  const m = at();
  if (!sound(m.q)) begin();
  else if (Number.isInteger(m.a) && m.q.acts[m.a]) {
    await Promise.all(rounds(chat).map((x) => marksToday(x.q))); // all of them: the score counts them
    finish(lostMark(m.q) ? {} : m);
    if (m.q.mk) return { el: box, say: saidOf(m.q, m.a) };
  } else env.note({ a: undefined }), await marksToday(m.q), ask();
  return { el: box, say: m.say || `A quiz question on ${name} is being dealt.` };
}

/** Claude's word on the answer, with the solver's verdict given and settled. */
async function react(chat, q, i, d, name, read) {
  const { aiReady } = await import("./ai.js");
  const { noted, resting } = await import("./coach.js");
  if (chat.live || resting() || !(await aiReady()).ok || chat.live || rounds(chat).at(-1)?.q.t !== q.t) return;
  const { decisionFacts, gather } = await import("./tutor-facts.js");
  const slow = d ? await Promise.race([gather(d, i).catch(() => []), new Promise((r) => setTimeout(() => r([]), 6000))]) : [];
  const facts = d ? decisionFacts(d, i, slow) : [spotSay(q, i) + "."];
  if (chat.live || rounds(chat).at(-1)?.q.t !== q.t) return;
  await chat.send(saying(q, i), {
    effort: "high", lookups: false, app: true,
    note: `[From the app: that is the player's answer to the quiz question on ${name} on screen. The solver has graded it and only the solver decides what is right, so never argue with the grade. These facts are about the quiz question, not about any other hand in this chat:\n${facts.map((f) => "- " + f).join("\n")}\nThe player already reads this under the question, so build on it: "${read.filter(Boolean).join(" ").slice(0, 700)}". Answer in 40 to 70 words, no headings or lists: first whether it was right, wrong or, where the grade is uncertain, impossible to tell, with no praise and no cushion; then the one thing that decides it, and one idea to reuse. Do not ask a new question; the app deals the next one when the player wants it. No line with follow-ups.]`,
  });
  noted(chat.error);
}

/** A new chat that opens with a question. */
export async function startQuiz(id = "mix") {
  const { Chat, open, remember } = await import("./tutor.js");
  const t = topic(id);
  const c = new Chat({ kind: "topic", title: `Quiz: ${t?.name || "a mix"}`, facts: [] });
  remember(c);
  open(c);
  c.send(`Quiz me on ${id === "mix" || !t ? "a mix" : t.name}`);
  return c;
}
/** Ideas that can be asked about. One whose drills are all closed is left out: a quiz on it would ask about something else. */
export const quizTopics = () => TOPICS.filter((t) => t.drills.some((id) => !closedSay(id)));
