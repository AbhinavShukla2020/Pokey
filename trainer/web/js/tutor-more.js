// The one place where the chat (tutor.js) and its pictures (tutor-show.js) meet the quiz, the look back, the comparison
// and the tutor's memory. Those files only call the functions here. The Tutor screen's own part is in tutor-front.js.
import { quizAsk, quizCard, quizChips } from "./tutor-quiz.js";
import { factsFor, noteTalk } from "./tutor-memory.js";
import { compareCard } from "./tutor-compare.js";
import { momentCard } from "./tutor-review.js";

/** Markers drawn here, for CARDS in tutor-cards.js. */
export const MORE_CARDS = { quiz: quizCard, spots: compareCard, moment: momentCard };

export const COMPARE = "Compare with a spot that plays differently";
const WHY = "Why do these two spots differ?";
/** An answer the app gives by itself, without Claude: {text}, or null. */
export const reply = (text, chat) => quizAsk(text, chat) || (text === COMPARE && chat.ctx.decision ? { text: "The app looked for the solved spot that plays this most differently.\n\n[[spots]]" } : null);
/** Lines added to the facts of the first message. */
export const lines = (chat) => factsFor(chat);
/** After Claude has answered something the player asked. */
export function after(chat) {
  const asked = [...chat.turns].reverse().find((t) => t.role === "user");
  if (chat.error || !asked || asked.lead || asked.off || chat.quiet) return;
  noteTalk(chat);
}
/** The buttons under a chat. A running quiz has its own; otherwise two offers join the usual list. */
export function chips(chat, usual, off) {
  const own = quizChips(chat);
  if (own) return own;
  const last = chat.turns.at(-1)?.text || "";
  if (off) return chat.ctx.decision && !chat.versions && !chat.turns.some((t) => t.text === COMPARE) ? [COMPARE, "Quiz me on this"] : [];
  if (/\[\[spots/.test(last)) return [WHY, "Quiz me on this", ...usual().slice(0, 1)];
  const asked = new Set(chat.turns.map((t) => t.text));
  const list = usual();
  const extra = [chat.ctx.decision && !chat.versions && COMPARE, (chat.ctx.decision || chat.attempt) && !chat.versions && "Quiz me on this"].filter((x) => x && !asked.has(x));
  return chat.turns.length ? [...list.slice(0, 1), ...extra, ...list.slice(1)] : [...list.slice(0, 3), ...extra, ...list.slice(3)];
}
