// A decision in the terms of the player's own table, so that Claude has nothing to convert: amounts in their money, and which seat
// of a bigger table a seat of the six-player charts is. No page elements.
import { actLabel, grade, isAggro } from "./model.js";
import { settings } from "./settings.js";
import { unit } from "./setup.js";

/** The amounts of a decision in dollars, or "" when the player counts in big blinds. */
export function moneyLine(d, chosen, how) {
  const u = unit();
  if (!u.money) return "";
  const size = (x) => u.chips(Math.round(x * 10) / 10); // sizes come from shares of a pot: $12, not $12.02
  const out = [`pot ${size(d.pot)}`];
  if (d.toCall > 0 && d.acts?.some((a) => a.t === "c")) out.push(`call ${size(d.toCall)}`);
  for (const a of d.acts || []) if (isAggro(a)) out.push(`${actLabel(a, { pot: d.street ? d.pot : undefined })} = ${size(a.to)}`);
  const loss = d.acts?.[chosen] && !d.proxy ? grade(d, chosen, how).loss : null;
  if (loss >= 0.005) out.push(`given up by the player's choice ${u.say(loss)}`);
  return `In the player's money: ${out.join(", ")}.`;
}

/** First seat of the six-player charts, seen from a bigger table. */
export function seatLine(d) {
  const n = settings().seats || 6;
  if (d.street || d.seats?.length !== 6 || n <= 6) return "";
  const first = d.seats[d.hero.seat]?.name === "UTG" || (d.view?.log || []).some((l) => d.seats[l.seat]?.name === "UTG" && l.a.t !== "f");
  return first ? `Seats: UTG has five players behind it here. At the player's table of ${n} that is the LJ seat; ${n === 8 ? "UTG and UTG1" : "the seat before it"} should play tighter than this.` : "";
}
