// What the app adds to a question of its own accord: how to answer right under a practice result, and how a talk
// goes on there. No page elements, so that test/tutor/eval can send exactly what coach.js sends.
import { threeBetOf } from "./bb-exact.js";
import { nearly } from "./close-opens.js";
import { never, verdict } from "./honest.js";
import { why } from "./why.js";
import { agreed, AGAIN, kindOff, deepSay, isHint, actLabel, counts, grade, kindOf, lateOpen, mainOf, rangesSay } from "./model.js";
import { settled } from "./tutor-crowd.js";
import { textOf, unit } from "./setup.js";
import { taught } from "./beginner-words.js";
import { gapWhy } from "./plain.js";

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
  if (isHint(d)) return "This is only an estimate, because the flop is not in the app's library: say that first. Do not call the player's choice right or wrong and do not say what it costs. Then say which way the estimate leans, and what there is to think about here.";
  const off = kindOff(d);
  if (off) return `The app gives no grade here, whatever the hand: "${off}" They have read that, so say in half a sentence that there is no verdict, and nothing that sounds like one: not right, not wrong, not close, no cost. Then say what our solution does with this hand, and that other starting hands could change it. Then what there is to think about that holds either way: the price if there is one, which strong hands each player can have, what the player's own cards block, who acts last. Say once that this was not checked against other starting hands. End with no rule.`;
  const g = d.acts?.[chosen] && !d.proxy ? grade(d, chosen, { simple }) : null;
  if (d.marks) return d.acts?.[chosen] && counts(g) ? "The app marks the player's choice as a big mistake: say that first, then the reason the facts give, if they give one. Give no exact cost and do not say which play is best, for neither was measured." : "The app does not mark the player's choice. Say first that it is not marked and that this does not make it right, then what there is to think about: the hand, the price, who can still act, and which plays are marked. Never call the choice good, fine or correct.";
  const sure = d.acts?.[chosen] && (!g || !counts(g)) && settled(d); // with several players one thing can be plain although the best play is not
  if (sure) return kindOf(d.acts[chosen]) === sure.wrong ? `The app gives no grade, because the solution cannot rank the other choices. But the facts are plain that ${ING[sure.wrong]} is wrong here: say that first, then what shows it.` : `The app gives no grade, because the solution cannot rank every choice. Say first what is plain, that ${ING[sure.wrong]} would be wrong, then what stays open.`;
  const big = g && deepSay(d, chosen);
  if (big) return `Say first what the app says: "${big}" Then say what each of the plays has going for it. Do not explain the big all-in as the right play.`;
  const close = nearly(g, d, chosen);
  if (close?.v === "close" && close.rough) return `The app shows "Not sure" and gives no grade: the chart seldom does this, but we could not measure the hand well enough to call it wrong. The first sentence says so, as the app does: "${verdict(d, chosen, { simple })}" Do not call it wrong and do not say that it loses money, and do not call it just as good either: nobody knows. Then say why the chart leans the way it does.`;
  if (close?.v === "close") return `The app shows "Close" and gives no grade: the hand was measured by itself and came out close. The first sentence says so, as the app does: "${verdict(d, chosen, { simple })}" Do not call it wrong and do not say that it loses money. Then say why the better side is a little better, if one is, and that nothing much hangs on it.`;
  if (lateOpen(g) || (agreed(d) && g?.ranges && g.near !== undefined)) return `The app gives no grade: the player's choice comes out ${g.near.toFixed(2)} bb behind, but ${rangesSay(g)} that. Say that the solver's play is the better one here, and that the player's gets no grade for this reason. Do not call it a mistake, and do not call the two close.`;
  if (g?.again) return `The app gives no grade: ${AGAIN.toLowerCase()}. Say that first. Do not call the player's choice right or wrong, do not call the plays close, and name no cost.`;
  if (g?.near !== undefined) return `The app gives no grade: the player's choice comes out ${g.near.toFixed(2)} bb behind, ${g.ranges === "lead" ? `but ${rangesSay(g)} that` : g.ranges ? "but good preflop ranges other than ours could change that" : "less than this solution can be off"}. Say that it is too close to call right or wrong, and which way it leans. Do not call it a mistake.`;
  if (d.multi?.node.doubt === null) return "Spots like this one are not graded, because the solution is too rough. Say that first. Do not call the player's choice right or wrong and do not say which choice is better. Then say what there is to think about here: the hand, the price if there is one, and who can still act.";
  if (g?.under) return `The app gives no grade: a ${g.under} is right here, but this very size earns less than ${g.under === "bet" ? "a check" : "not raising"}, and which size is right cannot be told well enough. Say exactly that first, then why a ${g.under} is right. Do not call the player's play right or wrong, and name no better size.`;
  if (g?.anySize) return `${d.acts[chosen].t === "b" ? "Betting" : "Raising"} is right here: say that first, then why. Which size is best cannot be told, so call the player's size neither right nor wrong and name no better one.`;
  if (g?.gap) return `The app gives no grade. Say first what the chart does with this hand, then why there is no verdict: "${gapWhy(g.gap)}." Do not call the player's choice right or wrong and argue for no side. Then say what there is to think about: the price if there is one, and who can still act.`;
  if (g?.also) return "The chart makes more than one play with this hand, each of them often: say first that either of them is fine. Then say what each has going for it. Nothing in the facts makes one of them better, so do not look for a reason that does.";
  if (!g || !counts(g)) return "The solver's answer is in doubt here, so do not call the player's choice right or wrong. Say which way the facts lean, if they do, and make up no story for the answer.";
  const top = mainOf(d);
  const same = kindOf(d.acts[top]) === kindOf(d.acts[chosen]);
  if (g.close) {
    const two = pairOf(d, chosen, top).map((i) => actLabel(d.acts[i], { pot: d.street ? d.pot : undefined }).toLowerCase());
    return `This one is close${two.length > 1 ? ` between ${two.join(" and ")}` : ""}: say first that either of them is fine. Then say what each has going for it. Nothing in the facts makes one of them better, so do not look for a reason that does.`;
  }
  if (g.score === 100 && threeBetOf(d, chosen)?.good) return `The chart mostly plays ${ing(d, top)}, but by our own check the player's 3-bet is a good play here too. Say both first, then what the 3-bet has going for it. Do not say that it costs anything, and do not call the other play wrong.`;
  if (g.score === 100 && !same) return `The solver mostly prefers ${ing(d, top)}, and the player's choice of ${ing(d, chosen)} costs too little to be called a mistake. Say both first, then why the solver leans that way. Do not praise the choice as the better play.`;
  if (g.score === 100) return "The player got this right: say so in half a sentence, without praise on top, then what makes it work, and when the same play would stop working.";
  if (same) return `The size is wrong and the kind of play is right: say both first, the size before the rest, then what ${actLabel(d.acts[top], { pot: d.street ? d.pot : undefined }).toLowerCase()} does better.`;
  const said = verdict(d, chosen, { simple });
  return `The player got this wrong. ${said ? `The first sentence says it outright, as the app does: "${said}"` : "The first sentence says that another play was better."} ${threeBetOf(d, chosen) ? "What it costs is only roughly known: give no figure and do not call it big or small, say what the choice passes up" : g.loss === null ? "Nobody has worked out what it costs, so give no figure and do not call it big or small: say what the choice passes up" : g.grade !== "blunder" && !d.freq.words && never(d.freq[chosen]) ? "What it costs is only roughly known, because the solver never does it: say \"about\" with any figure, and do not call it small. Then what it gives up" : g.grade === "inaccuracy" ? "It costs little: say so, and what little it gives up" : "Then what it gives up"} in this hand. Then why, in words about what the other player holds and does. Nothing nice in front of it or after it. Do not guess what they were thinking, and do not scold.`;
}
const ASK = (read, asked, how) => `[From the app: the player sees this right under the result. Write 60 to 90 words, one or two short paragraphs, no headings or lists. They have already read this, worked out by the app, so build on it instead of repeating it: "${read}"${asked ? ` Before that the app asked "${unit().text(asked.q)}". The player said "${asked.said}"; the answer from the solver is "${asked.right}". Start with whether that was right or wrong, in half a sentence.` : ""} ${how} Talk like a blunt coach at the table, not like a report: go one step deeper than what they have read. Tell how the hand got here and what that says about the other player's hands, in words ("mostly pairs and big aces"), then what this hand wants and what the next street or the other choice would bring. At most one number, and only if it carries the point; the exact figures are one tap away under "The numbers". End with one idea to reuse at a table where no percentages are shown; it adds to the one above and does not contradict it. You have no lookups for this answer: use the facts alone. End with a last line of exactly this form, with two or three short questions the player could ask next. Each names a card, hand, seat or size from this very hand, and you could answer it from the facts or with a lookup: "Follow-ups: question | question | question"]`;
export const SHORT = "[From the app: this chat sits under a practice result. Keep the answer under 90 words unless the player asks for more. Reasons in plain words first, about what each player is likely to hold and what a bet or call does; numbers only when they ask for them, or one that carries the point. Verdict first, with no cushion: if what the player says is wrong or does not matter here, say that at once, and when they push back change your mind only for a better argument or a new fact, and say which. If the question is about something other than this hand, answer that and leave this hand out of it.]";

/** The app's own first request under an answer: {text, note}. `asked`: the question that came before it, if any. */
export function opening({ decision: d, chosen, sm, sized }, asked) {
  const { lines, tip, plain } = why(d, chosen, { simple: !!sm, sized });
  const read = plain ? [plain.text, plain.tip && `Remember: ${plain.tip}`].filter(Boolean) : [...lines, `Remember: ${tip}`];
  return { text: "Explain this decision to me briefly.", note: taught(ASK(textOf(d)(read.join(" ")), asked, aim(d, chosen, sm))) }; // in the amounts the player sees
}
