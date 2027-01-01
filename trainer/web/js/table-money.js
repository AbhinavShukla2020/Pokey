// Amounts as the player counts them: in big blinds, or in money at their stakes. Pure functions, no page and no storage.
import { bb } from "./util.js";
import { actLabel, price } from "./model.js";

/** The blinds behind a stakes setting: "live $1/$2" or "NL10" to {sb, bb} in dollars, else null. */
export function blinds(stakes) {
  const live = /\$(\d+(?:\.\d+)?)\/\$(\d+(?:\.\d+)?)/.exec(stakes || "");
  if (live) return { sb: +live[1], bb: +live[2] };
  const nl = /^NL(\d+)$/.exec(stakes || "");
  // Half a big blind, except where the sites post something else: $0.02/$0.05 and $0.10/$0.25.
  return nl ? { sb: { 5: 0.02, 25: 0.1 }[nl[1]] ?? +nl[1] / 200, bb: +nl[1] / 100 } : null;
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

/** At a live table there are no cents: the smallest chip is a dollar. True for blinds in whole dollars, played live. */
export const wholeDollars = (g) => !!g?.live && Number.isInteger(g.sb) && Number.isInteger(g.bb) && g.bb >= 1;
/**
 * An amount in big blinds in chips a live table has, in dollars. The solver's small blind is half the big one, so what is just the
 * blinds is told as the table posts them. Something is never called nothing. For showing only: nothing is computed or graded with it.
 */
export function inChips(x, { sb, bb: unit }) {
  const v = Math.abs(x);
  const at = Math.abs(v - 0.5) < 1e-6 ? sb : Math.abs(v - 1.5) < 1e-6 ? sb + unit : v * unit < 0.005 ? 0 : Math.max(1, Math.round(v * unit));
  return x < 0 ? -at : at;
}

const withUnit = (label) => label.replace(/\d$/, "$& bb");

/** The exact amounts of a decision, which its words name rounded to a tenth of a big blind: what the buttons and the table show comes first. */
export function amountsOf(d) {
  const own = d.seats?.[d.hero?.seat]?.bet || 0;
  const to = (d.acts || []).filter((a) => a.to > 0).map((a) => a.to);
  const win = d.seats && d.toCall > 0 ? price(d).win : d.pot;
  return [d.toCall, ...to, d.pot, win, win + d.toCall, ...(d.seats || []).flatMap((s) => [s.bet, s.stack]), ...to.map((x) => x - own), ...(Array.isArray(d.trail) ? d.trail : []).map((x) => x.a?.to)].filter((x) => x > 0);
}
/**
 * How to write amounts. `unit` is the big blind in dollars, or 0 for big blinds. Two kinds of amounts:
 *   num(x), chips(x), act(a, {pot})  what lies on a table: bets, pots, stacks. "5.5", "5.5 bb"; "$11". Whole dollars with `live`.
 *   say(x)                           what something is worth or costs, to the cent: "$0.35"
 *   full(a, {pot})                          the same action with its unit, where nothing beside it says what is counted: "Raise to 2.5 bb"
 * `text(words, exact)` changes the amounts in a sentence: those with two decimals ("0.35 bb") are values, the others chips. `exact`: amountsOf() of the decision the words are about. Without it
 *                          "21.8 bb" is $109 at $2/$5 where the table, which knows of 21.94, says $110.
 * `size` is how much one big blind is. `say` writes the money another way, for a hand with a currency of its own.
 * `live`: {sb, bb} of a table without cents (wholeDollars).
 */
export function writer(unit, say, live) {
  if (!unit) return { money: false, size: 1, num: bb, say: (x) => `${bb(x)} bb`, chips: (x) => `${bb(x)} bb`, act: actLabel, full: (a, o) => withUnit(actLabel(a, o)), text: (t) => t };
  const $ = say || ((x) => dollars(x * unit));
  const chips = live ? (x) => dollars(inChips(x, live)) : $;
  const VERB = "calls?|called|calling|raises?|raised|raising|opens?|opening|bets?|betting|all-in";
  // "1.50 bb" is what something is worth; a bet of 2.25 has a verb before it.
  const worth = (x, before) => /worth [\u2212-]?$/i.test(before) || (/\.\d\d$/.test(x) && !new RegExp(`\\b(?:${VERB}|put in|to win)(?: to)? $`, "i").test(before));
  const words = (t, exact) => inWords(t, (x) => chips((Array.isArray(exact) ? exact : []).find((y) => bb(y) === bb(Math.abs(x))) * Math.sign(x) || x));
  const inWords = (t, chips) => String(t)
    // "Checking is worth 0.53 bb, 0.24 more than betting": the second figure is an amount too, said without its unit.
    .replace(/( worth [\u2212-]?\d+(?:\.\d\d)? bb(?:,| and)(?:[^%]|\d%){0,40}? )([\u2212-]?\d+\.\d\d)(?!\d|\s*(?:%|bb\b))/g, "$1$2 bb")
    // A rate or a depth is told in big blinds everywhere, so those stay.
    .replace(/(\d+(?:\.\d+)?)-(\d+(?:\.\d+)?) bb\b(?! (?:per|deep|a hand))/g, (_, a, b) => `${chips(+a)}-${chips(+b)}`)
    .replace(/(\u2212|-)?(\d+(?:\.\d+)?) bb\b(?! (?:per|deep|a hand))/g, (_, minus, x, at, all) => (worth(x, all.slice(Math.max(0, at - 24), at)) ? $ : chips)(minus ? -x : +x))
    .replace(new RegExp(`\\b(${VERB})( to)? (\\d+(?:\\.\\d+)?)(?!\\d|\\.\\d|\\s*(?:%|times|of|in \\d))`, "gi"), (_, verb, to, x) => `${verb}${to || ""} ${chips(+x)}`)
    .replace(/\b(to win|pot of|pot is) (\d+(?:\.\d+)?)(?!\d|\.\d|\s*%)/gi, (_, w, x) => `${w} ${chips(+x)}`);
  const act = (a, o) => (a.allin && !o?.short ? `All-in ${chips(a.to)}` : a.t === "r" && !a.allin && !o?.short ? `Raise to ${chips(a.to)}` : a.t === "b" && !o?.pot && !a.allin ? `Bet ${chips(a.to)}` : actLabel(a, o));
  return {
    money: true, size: unit, num: chips, say: $, chips, text: words, whole: !!live, act, full: act,
  };
}
