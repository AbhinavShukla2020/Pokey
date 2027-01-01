// A decision's hand as it was played: the table after the blinds, after every action and after every street's cards.
// Practice shows these one after the other, so that nobody has to read how a hand got here.
import { SEATS } from "./model.js";

const STREET = { Flop: 1, Turn: 2, River: 3 };
const SAY = { f: "Fold", x: "Check", c: "Call", b: "Bet", r: "Raise" };
const near = (x) => Math.round(x * 100) / 100;

function read(line) {
  const s = /^(Flop|Turn|River) /.exec(line);
  if (s) return { street: STREET[s[1]] };
  const m = /^(\S+) (folds|checks|calls|bets|raises to)(?: ([\d.]+))?(, all-in)?$/.exec(line);
  return m && { who: m[1], t: { folds: "f", checks: "x", calls: "c", bets: "b", "raises to": "r" }[m[2]], to: +m[3] || 0, jam: !!m[4] };
}

/** A line with the amount as it is, not rounded: "UTG raises to 21.83". */
export const withAmount = (line, to) => line.replace(/^(\S+ (?:bets|raises to) )[\d.]+/, (_, head) => head + +to.toFixed(4));
/**
 * The exact amount of every bet and raise in the lines of a history, null for the other lines and where it is not known. The lines are rounded to a tenth of a big blind, which at $2/$5
 * is enough to make $109 on the table $110 in words. They come from the solution's own line, and those that lie on the table from there.
 */
export function exact(d) {
  const steps = d.history.map(read);
  const flop = steps.findIndex((x) => x?.street);
  const v = d.multi?.node;
  const line = (d.entry?.line || v?.from?.line || []).map(String);
  const acts = Array.isArray(d.trail) ? d.trail.filter((x) => x.a).map((x) => x.a) : v?.from?.trail?.(v.k, v.path).filter((x) => x.node).map((x) => x.node.acts[x.i]) || [];
  const last = d.history.findLastIndex((t) => read(t)?.street);
  let after = 0;
  return steps.map((x, k) => {
    if (!x || x.street) return null;
    const own = flop < 0 || k < flop ? +/^r([\d.]+)$/.exec(line[k] || "")?.[1] : acts[after++]?.to;
    if (x.t !== "b" && x.t !== "r") return null;
    const lies = k > last && !steps.slice(k + 1).some((y) => y?.who === x.who && ["b", "r", "c"].includes(y.t)) ? d.seats.find((q) => q.name === x.who)?.bet : NaN;
    return [lies, own].find((to) => Math.abs(to - x.to) < 0.06) ?? null;
  });
}
/** The history with exact amounts, for whoever writes them in money. */
export const inFull = (d) => exact(d).map((to, k) => (to === null ? d.history[k] : withAmount(d.history[k], to)));

/**
 * The tables before `d` (model.js), oldest first, each like `d` itself with
 *   did    {seat index: "Raise"} what was just done, `moved` those seats
 *   line   the lines of the history it tells, `fresh` how many cards of the board are new
 * Seats that fold one after another are one step. `from` leaves out what the first lines of the history tell.
 * Null when the history cannot be followed: then the decision is shown at once, as it is.
 */
export function playout(d, from = 0) {
  const n = d.seats.length;
  const names = SEATS[n];
  const steps = d.history.map(read);
  if (!d.street || !names || steps.some((x) => !x) || names.some((x, i) => x !== d.seats[i].name)) return null;
  // The lines tell bets to one decimal. In dollars the two can be written differently, and $40 must not turn into $39.
  exact(d).forEach((to, k) => to !== null && (steps[k].to = to));
  const small = n === 2 ? 1 : 0;
  const big = n === 2 ? 0 : 1;
  const bet = names.map((_, i) => (i === small ? 0.5 : i === big ? 1 : 0));
  const put = [...bet]; // everything a seat has paid so far
  const folded = names.map(() => false);
  let street = 0;
  const states = [];
  const keep = (line, did = {}, fresh = 0) => states.push({ street, bet: [...bet], put: [...put], folded: [...folded], line, did, fresh });
  keep([]);
  for (const [k, x] of steps.entries()) {
    const line = d.history[k];
    if (x.street) {
      if (x.street !== street + 1) return null;
      street = x.street;
      bet.fill(0);
      keep([line], {}, street === 1 ? 3 : 1);
      continue;
    }
    const i = names.indexOf(x.who);
    if (i < 0 || folded[i]) return null;
    if (x.t === "f") folded[i] = true;
    const to = x.t === "c" ? Math.max(...bet) : x.t === "b" || x.t === "r" ? x.to : bet[i];
    if (to < bet[i]) return null;
    put[i] += to - bet[i];
    bet[i] = to;
    const last = states.at(-1);
    const say = x.jam ? "All-in" : SAY[x.t];
    if (x.t === "f" && k > from && last.line.length && last.line.every((t) => / folds$/.test(t))) {
      last.line.push(line);
      last.did[i] = say;
      last.folded[i] = true;
    } else keep([line], { [i]: say });
  }
  if (street !== d.street || folded.some((x, i) => x !== !!d.seats[i].folded)) return null;
  // The lines are rounded and some solved pots start from a round number, so the end is taken as it is and the way there fitted to it.
  const all = (a) => a.reduce((x, y) => x + y, 0);
  const off = d.pot - all(put);
  if (Math.abs(off) > Math.max(1, d.pot * 0.08)) return null;
  const start = d.seats.map((s, i) => s.stack + put[i]);
  // Bets are told with one decimal: until a seat bets after the flop it has what is left of a whole start, 100 and not 100.1.
  const pre = states.findLast((s) => !s.street).put;
  const whole = start.map((x) => (Math.abs(x - Math.round(x)) < 0.11 ? Math.round(x) : x));
  // Where the pot is fitted, it is with the last chips before the flop: with the cards it would change though nobody paid.
  const fit = states.findLastIndex((s, k) => k && !s.street && all(s.put) > all(states[k - 1].put));
  const had = states.findIndex((s, k) => all(states.slice(0, k + 1).map((x) => x.line.length)) >= from);
  return states.slice(from ? had + 1 : 0).map((s, k, l) => ({
    ...d, street: s.street, board: d.board.slice(0, s.street && s.street + 2), pot: near(all(s.put) + (states.length - l.length + k >= fit ? off : 0)), toCall: 0,
    seats: d.seats.map((q, i) => ({ ...q, stack: Math.abs(s.put[i] - put[i]) < 0.001 ? q.stack : near(Math.max(0, (s.put[i] > pre[i] + 0.001 ? start : whole)[i] - s.put[i])), bet: +s.bet[i].toFixed(4), folded: s.folded[i] })),
    did: s.did, line: s.line, fresh: s.fresh,
  }));
}

const LONG = 8000; // no hand takes longer than this, however much happened in it
const MORE = 12000; // or this with three and more players on the flop: some have twenty steps, and each has to be read
const wait = (s) => (s.fresh ? 1100 : !s.line.length ? 500 : s.line.every((t) => / folds$/.test(t)) ? 450 : 950);
/** How long each step stays, in ms: cards need a look, folds do not. Long hands go quicker, and `fast` takes half the time. */
export function pace(steps, fast) {
  const l = steps.map(wait);
  const many = steps.some((s) => s.street && s.seats.filter((q) => !q.folded).length > 2);
  const k = Math.min(1, (many ? MORE : LONG) / l.reduce((x, y) => x + y, 0)) * (fast ? 0.5 : 1);
  return l.map((x) => Math.round(x * k));
}
