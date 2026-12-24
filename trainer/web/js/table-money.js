// Amounts as the player counts them: in big blinds, or in money at their stakes. Pure functions, no page and no storage.
import { bb } from "./util.js";
import { actLabel } from "./model.js";

/** The blinds behind a stakes setting: "live $1/$2" or "NL10" to {sb, bb} in dollars, else null. */
export function blinds(stakes) {
  const live = /\$(\d+(?:\.\d+)?)\/\$(\d+(?:\.\d+)?)/.exec(stakes || "");
  if (live) return { sb: +live[1], bb: +live[2] };
  const nl = /^NL(\d+)$/.exec(stakes || "");
  return nl ? { sb: +nl[1] / 200, bb: +nl[1] / 100 } : null;
}
/** Dollars as said at a table: $8, $4.50, $0.25, $1,250. Larger amounts are rounded to whole dollars. */
export function dollars(x) {
  const v = Math.abs(x) >= 20 ? Math.round(x) : Math.round(x * 100) / 100;
  const n = Math.abs(v);
  return `${v < 0 ? "\u2212" : ""}$${Number.isInteger(n) ? n.toLocaleString("en") : n.toFixed(2)}`;
}
/**
 * How the solver's rake (RAKE in dealer.js: 5% of the pot, up to 4 bb) compares with that of a card room. `unit` is the big blind
 * in dollars. The room's 10% up to $7 is an example, named as one; the pot where the two are equal follows from it.
 */
export function rakeWords(unit) {
  const cap = 4 * unit;
  const own = `The solver takes 5% of the pot, up to 4 bb${unit ? ` (${dollars(cap)})` : ""}.`;
  if (!unit) return own;
  return `${own} A room that takes, for example, 10% up to $7 takes more than that ${cap < 7 ? "from every pot" : `from pots below ${dollars(140)} and less from bigger ones`}.`;
}

/**
 * How to write amounts. `unit` is the big blind in dollars, or 0 for big blinds:
 * {size: how much one big blind is, num(x): "5.5" or "$11", say(x): "5.5 bb" or "$11", act(a, {pot}), text(words)}.
 * `say` writes the money another way, for a hand with a currency of its own.
 */
export function writer(unit, say) {
  if (!unit) return { money: false, size: 1, num: bb, say: (x) => `${bb(x)} bb`, act: actLabel, text: (t) => t };
  const $ = say || ((x) => dollars(x * unit));
  const words = (t) => String(t)
    // "Checking is worth 0.53 bb, 0.24 more than betting": the second figure is an amount too, said without its unit.
    .replace(/( worth [\u2212-]?\d+(?:\.\d\d)? bb(?:,| and)(?:[^%]|\d%){0,40}? )([\u2212-]?\d+\.\d\d)(?!\d|\s*(?:%|bb\b))/g, "$1$2 bb")
    // A rate or a depth is told in big blinds everywhere, so those stay.
    .replace(/(\d+(?:\.\d+)?)-(\d+(?:\.\d+)?) bb\b(?! (?:per|deep|a hand))/g, (_, a, b) => `${$(+a)}-${$(+b)}`)
    .replace(/(\u2212|-)?(\d+(?:\.\d+)?) bb\b(?! (?:per|deep|a hand))/g, (_, minus, x) => $(minus ? -x : +x))
    .replace(/\b(calls?|called|calling|raises?|raised|raising|opens?|opening|bets?|betting|all-in)( to)? (\d+(?:\.\d+)?)(?!\d|\.\d|\s*(?:%|times|of|in \d))/gi, (_, verb, to, x) => `${verb}${to || ""} ${$(+x)}`)
    .replace(/\b(to win|pot of|pot is) (\d+(?:\.\d+)?)(?!\d|\.\d|\s*%)/gi, (_, w, x) => `${w} ${$(+x)}`);
  return {
    money: true, size: unit, num: $, say: $, text: words,
    act: (a, o) => (a.allin && !o?.short ? `All-in ${$(a.to)}` : a.t === "r" && !a.allin && !o?.short ? `Raise to ${$(a.to)}` : a.t === "b" && !o?.pot && !a.allin ? `Bet ${$(a.to)}` : actLabel(a, o)),
  };
}
