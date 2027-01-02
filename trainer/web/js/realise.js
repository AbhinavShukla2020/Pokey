// Clearly more equity than a call needs, and folding is still a normal answer: why that is. Equity counts every hand as played
// to the end. With bets to come that is not so, and a learner who only compares two figures will call too much.
// No page elements. Used by why.js, tutor-choices.js and tutor-why.js.
import { pct } from "./util.js";
import { kindOff, price } from "./model.js";

/** How much more equity than the price asks for has to be explained, and from which share on folding is a normal answer. */
export const SPARE = 0.05;
export const NORMAL = 0.1;

/**
 * {equity, need, fold, first, behind: [names], kept, tight} when the solver folds although the hand has clearly more equity than the
 * price asks for and betting can go on; otherwise null. `kept`: what a call gets back with later betting counted, as a share of the
 * final pot, where the solution knows it. Pots of three or more after the flop have words of their own (multiway.js).
 */
export function foldsAnyway(d) {
  const equity = d.eq?.hand ?? d.meet?.equity ?? null;
  const f = d.acts?.findIndex((a) => a.t === "f") ?? -1;
  const c = d.acts?.findIndex((a) => a.t === "c") ?? -1;
  if (d.multi || equity === null || f < 0 || c < 0 || !(d.toCall > 0) || d.street > 2 || !(d.freq?.[f] >= NORMAL)) return null;
  const { need, win } = price(d);
  if (equity < need + SPARE) return null;
  const me = d.hero.seat;
  const left = d.seats[me].stack - d.toCall;
  const foes = d.seats.map((s, i) => ({ ...s, i })).filter((s) => !s.folded && s.i !== me);
  if (left < 0.01 || !foes.some((s) => s.stack > 0.01)) return null; // only cards can follow: equity and price decide it
  const kept = d.street && d.ev && !d.proxy ? Math.max(0, (d.ev[c] + d.toCall) / (win + d.toCall)) : null;
  if (kept !== null && kept > equity - 0.02) return null; // it does win its share here, so this is not the reason
  const log = d.view?.log || [];
  const behind = d.street ? [] : foes.filter((s) => s.stack > 0.01 && !log.some((l) => l.seat === s.i && l.a.t !== "f")).map((s) => s.name);
  // Seats are listed in the order they act after the flop.
  return { equity, need, fold: d.freq[f], first: foes.every((s) => me < s.i), behind, kept, tight: left < win + d.toCall };
}

/** The same in one or two sentences, or "". `doubt`: the answer itself is uncertain, so the fold is not defended. */
export function notAllWon(d, doubt = false) {
  const x = foldsAnyway(d);
  if (!x) return "";
  const lead = doubt ? "More equity than the price asks for does not settle it: equity is not all won." : x.fold >= 0.5 ? "Why fold, then? Equity is not all won." : `Folding is still normal, ${pct(x.fold)} of the time: equity is not all won.`;
  if (x.kept !== null) return `${lead} ${x.first ? "You act first and more bets can follow" : "More bets can follow"}: with those counted, a call gets back about ${pct(x.kept)} of the pot, and it needs ${pct(x.need)}.`;
  const who = x.behind.length > 2 ? `${x.behind.length} players` : x.behind.join(" and ");
  return `${lead} ${who ? `${who} can still raise, ` : ""}${x.first ? `${who ? "y" : "Y"}ou act first after the flop, ` : ""}${who || x.first ? "more" : "More"} bets follow, and you ${x.tight ? "may" : "often"} have to give up before the showdown.`;
}
/** The rule that goes with it, in place of "compare your equity with the price". */
export const LEAST = "The price is the least a call needs, not enough by itself: while bets are still to come, you seldom win all of your equity.";

const FIGURES = /equity against .*(?:price asks|call needs)|price asks for .*(?:equity|you win|would win|your hand)|would win .*price asks/;
const TOLD = /[Ee]quity is not all won|more bets are coming|with betting still to come|later bets counted|bets still to come take away/;
export const isReason = (t) => /[Ee]quity is not all won/.test(t || "");
const ODD = "One odd entry is no reason to change your play. Do with it what the hands around it do.";
/** The first reasons for a card with little room: three, and always the one that takes back what the figures seem to say. */
export const firstLines = (lines, n = 3) => lines.slice(0, Math.max(n, lines.findIndex(isReason) + 1));
/** A rule that sends the player to the price alone would undo the reason. */
export const fairTip = (tip) => (/Compare the price with your equity, and give/.test(tip) ? ODD : /^(?:Compare (?:your equity|how often a call)|A call does not have to win|Know the price first|Start with the price)/.test(tip) ? LEAST : tip);
/** Put the reason right after the line that sets equity against the price. Gives back the lines, at most `most`. */
export function explained(d, lines, most = 4) {
  const at = lines.findIndex((t) => FIGURES.test(t));
  if (at < 0 || lines.some((t) => TOLD.test(t))) return lines;
  const say = notAllWon(d, !!kindOff(d) || lines.some((t) => /^Take this answer as uncertain/.test(t)));
  if (!say) return lines;
  const out = [...lines.slice(0, at + 1), say, ...lines.slice(at + 1)];
  // Room is made by the last line that is neither the reason, nor the figures, nor what explains them.
  while (out.length > most) out.splice(out.findLastIndex((t, i) => i > 0 && t !== say && t !== lines[at]), 1);
  return out;
}
