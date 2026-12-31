// What can be said for certain about a decision that no solve answers: most pots at live 1/2 and 2/5 have limpers or three and more players, and
// those are not graded. Three things are exact: the price, which hands beat the player's now, and how many cards complete a draw. Then one
// rule of thumb, called that. Nothing in here is a grade, and no sentence says that the play was right or wrong.
//
//   knownOf(step, cards, limped)   the facts, from a step of follow() (hand.js), `limped` when nobody raised: {street, many, behind, need, win, call, read, beat, outs}
//   factLines(f, chips)    them in sentences; chips writes an amount in bb
//   thumb(f)               the rule of thumb, or ""
import { COMBOS, read } from "./cards.js";
import { strength } from "./dealer.js";
import { price } from "./model.js";
import { pct } from "./util.js";

const WORDS = { quads: "four of a kind", "full house": "full houses", flush: "flushes", straight: "straights", "straight flush": "straight flushes", set: "sets", trips: "trips", "two pair": "two pair", overpair: "overpairs", "top pair": "top pair", "second pair": "second pair", "low pair": "small pairs", underpair: "pocket pairs", "ace high": "ace high" };
const NUM = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight"];
const and = (l) => (l.length > 1 ? `${l.slice(0, -1).join(", ")} and ${l.at(-1)}` : l[0]);
const cap = (s) => s[0].toUpperCase() + s.slice(1);

/** Of all hands somebody could hold: the share that is ahead now, and of what kinds, the most frequent ones first. */
export function ahead(cards, board) {
  const dead = [...cards, ...board];
  const mine = strength([...cards, ...board]);
  const kinds = new Map();
  let all = 0;
  let better = 0;
  for (const two of COMBOS) {
    if (two.some((c) => dead.includes(c))) continue;
    all++;
    if (strength([...two, ...board]) <= mine) continue;
    better++;
    const { cat } = read(two, board);
    kinds.set(cat, (kinds.get(cat) || 0) + 1);
  }
  return { share: better / all, kinds: [...kinds].sort((a, b) => b[1] - a[1]).map(([k]) => k) };
}
/** Cards that make a straight or a flush with one of the player's own cards on the next street: {n, of}; null without a draw to one. */
export function outsOf(cards, board) {
  if (board.length < 3 || board.length > 4 || read(cards, board).group >= 6 || !read(cards, board).draws.some((d) => d.k !== "backdoor")) return null;
  const rest = Array.from({ length: 52 }, (_, c) => c).filter((c) => !cards.includes(c) && !board.includes(c));
  return { n: rest.filter((c) => { const r = read(cards, [...board, c]); return r.group >= 6 && /^(straight|flush|straight flush)$/.test(r.cat); }).length, of: rest.length };
}

/** limped: nobody has raised before the flop, and somebody has come in. */
export function knownOf(step, cards, limped = false) {
  const live = step.seats.map((s, i) => ({ ...s, i })).filter((s) => !s.folded);
  const me = step.actor;
  const top = Math.max(...step.seats.map((s) => s.bet || 0));
  const facing = step.toCall > 0.005;
  const p = facing ? price(step) : null;
  const post = step.board.length >= 3;
  return {
    street: step.street, many: live.length, facing, pot: step.pot, call: step.toCall, need: p?.need ?? null, win: p?.win ?? null,
    // Whoever has chips and has not matched the bet acts after the player.
    behind: facing ? live.filter((s) => s.i !== me && s.stack > 0.005 && (s.bet || 0) < top - 0.005).length : 0,
    size: facing && post ? step.toCall / Math.max(0.01, step.pot - step.seats.reduce((t, s) => t + (s.bet || 0), 0)) : 0,
    read: post ? read(cards, step.board) : null, beat: post ? ahead(cards, step.board) : null, outs: post ? outsOf(cards, step.board) : null,
    limped,
  };
}

/** Sentences that hold whatever the others held. */
export function factLines(f, chips) {
  const out = [];
  if (f.read) {
    const same = f.beat.kinds.includes(f.read.cat);
    const kinds = f.beat.kinds.filter((k) => WORDS[k] && k !== f.read.cat).slice(0, 4).map((k) => WORDS[k]);
    const s = f.beat.share;
    out.push(`You had ${f.read.label}. ${!s ? "Nothing beats that now." : s > 0.5 ? "More than half of all hands beat it now, and the ones people stay in with do so more often." : `${s < 0.01 ? "Fewer than 1%" : `About ${pct(s)}`} of all possible hands beat it now${kinds.length || same ? `: ${and([...kinds, ...(same ? [f.read.group >= 2 ? "better hands of the same kind" : "higher cards"] : [])])}` : ""}.${f.many > 2 && s > 0.02 ? ` With ${NUM[f.many - 1]} opponents still in, one of them has such a hand more often than that.` : ""}`}`);
  }
  if (f.facing) out.push(`The price: ${chips(f.call)} to win ${chips(f.win)}. A call has to win ${pct(f.need)} of the time if nobody bets again${f.behind ? `, and ${f.behind === 1 ? "one player behind you" : `${NUM[f.behind]} players behind you`} could still raise, so it takes a little more` : ""}.`);
  if (f.outs?.n) {
    const c = f.outs.n / f.outs.of;
    out.push(`${f.outs.n} of the ${f.outs.of} cards you cannot see complete your draw on the ${f.street === 1 ? "turn" : "river"}: ${pct(c)}.${!f.facing ? "" : c >= f.need ? " The next card alone pays for the call, as long as the draw is good when it comes." : " That is less than the price asks, so the rest has to come from what you still win after you hit."}`);
  }
  return out;
}

const strong = (r) => (r.group >= 5 ? "big" : r.group === 4 || r.cat === "top pair" ? "good" : r.draws.some((d) => d.k === "flush draw" || d.k === "straight draw") ? "draw" : r.group >= 2 ? "middle" : "air");
/** For pots with three or more players, and for limped ones. With two players in a raised pot no rule this short holds, so there is none. */
export function thumb(f) {
  if (!f.read) return f.limped ? "Behind limpers, raise bigger with hands that are ahead: about 1 bb more for each of them. Small pairs and suited cards are happy to see a cheap flop. Weak offsuit hands are better folded." : "";
  if (f.many < 3) return f.limped ? "Nobody showed strength before the flop, so anybody can have hit anything. Keep the pot small with one pair, and bet when worse hands can call." : "";
  const k = strong(f.read);
  const nut = f.read.draws.some((d) => /^nut/.test(d.text));
  const big = f.size > 0.6;
  if (f.facing) {
    if (k === "big") return "A big hand wants money in while several players can still pay. Look at the board first: if a straight or a flush is there, two pair is no longer a big hand.";
    if (k === "good") return big || f.many > 3 ? "One pair loses worth with every player still in. A big bet into several players is rarely a bluff at low stakes, so one pair is often a fold." : "One pair can call a small bet once. After a second bet or a raise with several players in, it is usually behind.";
    if (k === "draw") return nut ? "A draw to the best hand is worth more with several players in, because more of them can pay you when it comes." : "With several players in, a draw that is not to the best hand can come in and still lose. Take the price, but do not count on winning a big pot with it.";
    if (k === "middle") return "Middle and small pairs are hands for two players. Against a bet with several players in they are usually a fold, unless the price is very good.";
    return "Without a pair or a draw, fold. A bluff-raise has to get past everybody.";
  }
  if (k === "big") return "Bet. More players can call with worse, and two calls build the pot faster than one.";
  if (k === "good") return "Name the worse hands that would call. If there are some, bet, but one pair is rarely good for three bets with several players in.";
  if (k === "draw") return nut ? "A draw to the best hand can bet: it wins at once when all fold, and is well paid when it comes." : "Checking a draw is fine here. A bet needs all of them to fold, or a hand that is best when it comes.";
  if (k === "middle") return "Check most of these. Few worse hands call, and better ones do not fold.";
  return `Check. A bluff has to get past everybody: if each of ${NUM[f.many - 1]} opponents folds half the time, all fold only ${pct(0.5 ** (f.many - 1))} of the time.`;
}
export const THUMB = "A rule of thumb, not a verdict on your play.";
