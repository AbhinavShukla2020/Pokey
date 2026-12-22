// What the app adds to a question of its own accord: how to answer right under a practice result, and how a talk
// goes on there. No page elements, so that test/tutor/eval can send exactly what coach.js sends.
import { why } from "./why.js";
import { counts, grade } from "./model.js";

/** What the first words should do, by how the answer went. */
function aim(d, chosen) {
  const g = d.acts?.[chosen] && !d.proxy ? grade(d, chosen) : null;
  if (!g || !counts(g)) return "The solver's answer is in doubt here, so do not call the player's choice right or wrong.";
  if (g.close) return "This one is close: say so first, then what tips it.";
  if (g.score === 100) return "The player got this right: say what makes it work, and when the same play would stop working.";
  return "The player missed this. Say first what their choice gives up in this hand, then the one fact that shows it. Do not guess what they were thinking, and do not scold.";
}
const ASK = (read, asked, how) => `[From the app: the player sees this right under the result. Write 60 to 90 words, one or two short paragraphs, no headings or lists. They have already read this, worked out by the app, so build on it instead of repeating it: "${read}"${asked ? ` Before that the app asked "${asked.q}". The player said "${asked.said}"; the answer from the solver is "${asked.right}". Start by reacting to that in half a sentence.` : ""} ${how} Explain the one thing that decides this spot, then one idea to reuse that adds to the one above and does not contradict it. You have no lookups for this answer: use the facts alone. End with a last line of exactly this form, with two or three short questions the player could ask next. Each names a card, hand, seat or size from this very hand, and you could answer it from the facts or with a lookup: "Follow-ups: question | question | question"]`;
export const SHORT = "[From the app: this chat sits under a practice result. Keep the answer under 90 words unless the player asks for more. If the question is about something other than this hand, answer that and leave this hand out of it.]";

/** The app's own first request under an answer: {text, note}. `asked`: the question that came before it, if any. */
export function opening({ decision: d, chosen }, asked) {
  const { lines, tip } = why(d, chosen);
  return { text: "Explain this decision to me briefly.", note: ASK([...lines, `Remember: ${tip}`].join(" "), asked, aim(d, chosen)) };
}
