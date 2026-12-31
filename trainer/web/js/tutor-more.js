// The one place where the chat (tutor.js) and its pictures (tutor-show.js) meet the quiz, the look back, the comparison
// and the tutor's memory. Those files only call the functions here. The Tutor screen's own part is in tutor-front.js.
import { quizAsk, quizCard, quizChips, quizSpot, running } from "./tutor-quiz.js";
import { choicesCard } from "./tutor-choices.js";
import { WALK, walkAsk, walkCard, walkChips, walkSpot } from "./tutor-walk.js";
import { COACH, coachAsk, coachCard, coachChips, coachSpot } from "./tutor-ask.js";
import { PLAYED, playedAsk, playedCard, playedChips } from "./tutor-played.js";
import { LESSON, lessonAsk } from "./tutor-lesson.js";
import { factsFor, noteTalk } from "./tutor-memory.js";
import { compareCard } from "./tutor-compare.js";
import { planCard, versusCard, whatifCard } from "./tutor-ahead-card.js";
import { momentCard } from "./tutor-review.js";

/** Markers drawn here, for CARDS in tutor-cards.js. */
export const MORE_CARDS = { quiz: quizCard, spots: compareCard, moment: momentCard, choices: choicesCard, walk: walkCard, coach: coachCard, played: playedCard, plan: planCard, whatif: whatifCard, against: versusCard };

export const COMPARE = "Compare with a spot that plays differently";
const WHY = "Why do these two spots differ?";
/** Two actions side by side. The words are the button's. */
export const CHOICES = "Show both choices side by side";
/** The rest of the hand, one thing changed, and one opponent against more. */
export const PLAN = "Plan the rest of this hand";
export const WHATIF = "What if one thing were different?";
export const AGAINST = "How would this change with only one opponent?";
/** What the app answers without Claude about any decision after the flop. */
const AFTER = { [PLAN]: "[[plan]]", [WHATIF]: "[[whatif]]", [AGAINST]: "[[against]]" };
/** Does the app answer these words itself? */
export const isOwn = (t) => t === CHOICES || Object.hasOwn(AFTER, t);
/** Those that fit a decision and have not been asked in this chat, the likeliest first. */
export function ownAsks(d, chat) {
  if (!d?.street || d.proxy || !d.freq?.length) return [];
  return [d.multi && AGAINST, d.street < 3 && PLAN, WHATIF].filter((t) => t && !chat.turns.some((x) => x.text === t || (x.role === "assistant" && x.text?.includes(AFTER[t]))));
}
/** Asked for when an answer was cut off. */
export const FINISH = "Go on where you stopped";
/** The quiz question or the step of a hand that was answered last, when the talk is about it. */
const spotOf = (chat) => coachSpot(chat) || (running(chat) ? quizSpot(chat) || walkSpot(chat) : walkSpot(chat) || quizSpot(chat));
/** An answer the app gives by itself, without Claude: {text, shown?, about?}, or null. */
export function reply(text, chat) {
  const asked = coachAsk(text, chat);
  if (asked) return asked;
  // With a hand of the player's own on the table, "go on" means that one.
  const own = playedAsk(text, chat) || (running(chat) ? quizAsk(text, chat) || walkAsk(text, chat) : walkAsk(text, chat) || quizAsk(text, chat));
  if (own) return own;
  if (text === COMPARE && chat.ctx.decision) return { text: "The app looked for the solved spot that plays this most differently.\n\n[[spots]]" };
  if (text === CHOICES) {
    const at = spotOf(chat);
    if (at || chat.ctx.decision || chat.attempt) return { text: "[[choices]]", about: at };
  }
  if (Object.hasOwn(AFTER, text)) {
    const at = spotOf(chat);
    if (at || chat.ctx.decision || chat.attempt) return { text: AFTER[text], about: at };
  }
  return lessonAsk(text);
}
/** What a question is about beyond the chat's own hand, and what Claude is told of it: {decision, chosen, record, note} or null. */
export async function aside(chat) {
  const at = spotOf(chat);
  if (!at) return null;
  const { decisionFacts, gather } = await import("./tutor-facts.js");
  const { decision: d, chosen: i } = at;
  if (!d) return at;
  const key = at.all ? chat.walk : d;
  if (chat.toldOf === key) return at; // its facts are in the chat already
  const slow = await Promise.race([gather(d, i).catch(() => []), new Promise((r) => setTimeout(() => r([]), 6000))]);
  const facts = decisionFacts(d, i, slow);
  chat.toldOf = key;
  const note = `[From the app: the player has just answered ${at.name}, shown on screen. The solver has graded it and only the solver decides what is right, however sure the player is and whoever won the pot. A mistake is called one. If the question is about it, use these facts, which are about that decision and no other. A marker without line or flop is about it too.${at.all ? ` The hand is over. All of the player's decisions in it: ${at.all.join(" ")}` : ""}\n${facts.map((f) => "- " + f).join("\n")}]`;
  return { ...at, note };
}
/** Lines added to the facts of the first message. */
export const lines = (chat) => factsFor(chat);
/** After Claude has answered something the player asked. */
export function after(chat) {
  const asked = [...chat.turns].reverse().find((t) => t.role === "user");
  if (chat.error || !asked || asked.lead || asked.off || chat.quiet) return;
  noteTalk(chat);
}
/** The buttons under a chat. A running quiz has its own; otherwise two offers join the usual list. `front`: over the list of the front page, which has the walk itself. */
export function chips(chat, usual, off, front) {
  const own = coachChips(chat) || playedChips(chat, off) || (running(chat) ? quizChips(chat) || walkChips(chat, off) : walkChips(chat, off) || quizChips(chat));
  const end = chat.turns.at(-1);
  if (own) return end?.cut && !off ? [FINISH, ...own] : own;
  const last = end?.text || "";
  const said = (t) => chat.turns.some((x) => x.text === t);
  const both = !!(chat.ctx.decision || chat.attempt) && !chat.versions && !chat.turns.some((t) => /\[\[choices/.test(t.text));
  if (off) return (chat.versions ? [!said(PLAYED) && PLAYED] : chat.ctx.decision ? [both && CHOICES, ...ownAsks(chat.ctx.decision, chat).slice(0, 2), ...away(chat)] : [both && CHOICES, !said(LESSON) && LESSON, !front && COACH, !front && WALK]).filter(Boolean);
  if (end?.cut) return [FINISH, ...usual().slice(0, 2)];
  // What fits the last answer comes first, then one thing the app can show.
  const next = (end?.role === "assistant" && end.next) || [];
  if (next.length) return [...next.filter((t) => !said(t)).slice(0, 2), both ? CHOICES : ownAsks(chat.versions ? null : chat.ctx.decision, chat)[0] || (chat.ctx.decision && !chat.versions && !said(COMPARE) ? COMPARE : usual()[0])].filter(Boolean);
  if (/\[\[choices/.test(last)) return ["Explain the difference", ...ownAsks(chat.versions ? null : chat.ctx.decision, chat).slice(0, 1), ...away(chat), ...usual().slice(0, 1)];
  return rest(chat, usual, last);
}
const away = (chat) => (chat.ctx.decision && !chat.versions && !chat.turns.some((t) => t.text === COMPARE) ? [COMPARE, "Quiz me on this"] : []);
/** Replies a new chat shows: six questions, a similar hand and a card to solve among them, and all that the app can show itself. */
export const FRESH = 11;
function rest(chat, usual, last) {
  if (/\[\[spots/.test(last)) return [WHY, "Quiz me on this", ...usual().slice(0, 1)];
  const asked = new Set(chat.turns.map((t) => t.text));
  const list = usual();
  const extra = [chat.ctx.decision && !chat.versions && chat.turns.length > 0 && CHOICES, ...ownAsks(chat.versions ? null : chat.ctx.decision, chat), chat.ctx.decision && !chat.versions && COMPARE, (chat.ctx.decision || chat.attempt) && !chat.versions && "Quiz me on this"].filter((x) => x && !asked.has(x));
  return chat.turns.length ? [...list.slice(0, 1), ...extra, ...list.slice(1)] : [...list.filter((t) => !extra.includes(t)).slice(0, 6), ...extra].slice(0, FRESH);
}
