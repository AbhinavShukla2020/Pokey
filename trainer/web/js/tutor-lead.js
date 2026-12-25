// What the app adds to a question of its own accord: how to answer right under a practice result, and how a talk
// goes on there. No page elements, so that test/tutor/eval can send exactly what coach.js sends.
import { why } from "./why.js";
import { actLabel, counts, grade, kindOf, mainOf } from "./model.js";
import { settled } from "./tutor-crowd.js";
import { unit } from "./setup.js";

const ING = { fold: "folding", check: "checking", call: "calling", raise: "raising" };
const ing = (d, i) => (kindOf(d.acts[i]) === "raise" && !(d.toCall > 0) ? "betting" : ING[kindOf(d.acts[i])]);

/** What the first words should do, by how the answer went. */
/** The two choices that are close: the player's and the best other one. */
function pairOf(d, chosen, top) {
  if (chosen !== top) return [chosen, top];
  const by = d.ev || d.freq;
  const next = by.reduce((m, x, i) => (i !== top && (m < 0 || x > by[m]) ? i : m), -1);
  return next < 0 ? [top] : [top, next];
}
function aim(d, chosen, simple) {
  const g = d.acts?.[chosen] && !d.proxy ? grade(d, chosen, { simple }) : null;
  const sure = d.acts?.[chosen] && (!g || !counts(g)) && settled(d); // with several players one thing can be plain although the best play is not
  if (sure) return kindOf(d.acts[chosen]) === sure.wrong ? `The app gives no grade, because the solution cannot rank the other choices. But the facts are plain that ${ING[sure.wrong]} is wrong here: say that first, then what shows it.` : `The app gives no grade, because the solution cannot rank every choice. Say first what is plain, that ${ING[sure.wrong]} would be wrong, then what stays open.`;
  if (g?.near) return `The app gives no grade: the player's choice comes out ${g.near.toFixed(2)} bb behind, less than this solution can be off. Say that it is too close to call right or wrong, and which way it leans. Do not call it a mistake.`;
  if (!g || !counts(g)) return "The solver's answer is in doubt here, so do not call the player's choice right or wrong. Say which way the facts lean, if they do, and make up no story for the answer.";
  const top = mainOf(d);
  const same = kindOf(d.acts[top]) === kindOf(d.acts[chosen]);
  if (g.close) {
    const two = pairOf(d, chosen, top).map((i) => actLabel(d.acts[i], { pot: d.street ? d.pot : undefined }).toLowerCase());
    return `This one is close${two.length > 1 ? ` between ${two.join(" and ")}` : ""}: say first that either of them is fine. Then say what each has going for it. Nothing in the facts makes one of them better, so do not look for a reason that does.`;
  }
  if (g.score === 100 && !same) return `The solver mostly prefers ${ing(d, top)}, and the player's choice of ${ing(d, chosen)} costs too little to be called a mistake. Say both first, then why the solver leans that way. Do not praise the choice as the better play.`;
  if (g.score === 100) return "The player got this right: say what makes it work, and when the same play would stop working.";
  if (same) return `The idea was right, the size was not: say so first, then what ${actLabel(d.acts[top], { pot: d.street ? d.pot : undefined }).toLowerCase()} does better.`;
  return `The player missed this. ${g.loss === null ? "Nobody has worked out what it costs, so give no figure and do not call it big or small: say what the choice passes up" : g.grade === "inaccuracy" ? "It costs little: say so, and what little it gives up" : "Say first what their choice gives up"} in this hand, then why, in words about what the other player holds and does. Do not guess what they were thinking, and do not scold.`;
}
const ASK = (read, asked, how) => `[From the app: the player sees this right under the result. Write 60 to 90 words, one or two short paragraphs, no headings or lists. They have already read this, worked out by the app, so build on it instead of repeating it: "${read}"${asked ? ` Before that the app asked "${unit().text(asked.q)}". The player said "${asked.said}"; the answer from the solver is "${asked.right}". Start by reacting to that in half a sentence.` : ""} ${how} Talk like a good coach at the table, not like a report: go one step deeper than what they have read. Tell how the hand got here and what that says about the other player's hands, in words ("mostly pairs and big aces"), then what this hand wants and what the next street or the other choice would bring. At most one number, and only if it carries the point; the exact figures are one tap away under "The numbers". End with one idea to reuse at a table where no percentages are shown; it adds to the one above and does not contradict it. You have no lookups for this answer: use the facts alone. End with a last line of exactly this form, with two or three short questions the player could ask next. Each names a card, hand, seat or size from this very hand, and you could answer it from the facts or with a lookup: "Follow-ups: question | question | question"]`;
export const SHORT = "[From the app: this chat sits under a practice result. Keep the answer under 90 words unless the player asks for more. Reasons in plain words first, about what each player is likely to hold and what a bet or call does; numbers only when they ask for them, or one that carries the point. If the question is about something other than this hand, answer that and leave this hand out of it.]";

/** The app's own first request under an answer: {text, note}. `asked`: the question that came before it, if any. */
export function opening({ decision: d, chosen, sm }, asked) {
  const { lines, tip, plain } = why(d, chosen);
  const read = plain ? [plain.text, `Remember: ${plain.tip}`] : [...lines, `Remember: ${tip}`];
  return { text: "Explain this decision to me briefly.", note: ASK(unit().text(read.join(" ")), asked, aim(d, chosen, sm)) }; // in the amounts the player sees
}
