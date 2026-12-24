// Is the reason without figures (web/js/plain.js) true? Words like "most", "hardly ever" or "worse hands like K9 call" are claims as
// much as percentages are. Every sentence must fit one kind here, and each kind is worked out again from the solution, the charts
// and the cards; nothing is taken from plain.js. A sentence that fits no kind is "unknown" and counts as false, and so does a figure
// with a percent sign, or a word the player may not know. Called by claims.mjs and pre-claims.mjs for every choice of every decision.
import { cards as C, model } from "./app.mjs";
import * as pre from "./pre-rules.mjs";

const sum = (l) => l.reduce((a, b) => a + b, 0);
const W = (l) => sum(l.map((x) => x[1]));
const kind = (a) => (model.isAggro(a) ? "r" : a.t);
const E = 0.012; // room for rounding of weights

/** What the words mean, as shares. Written down here a second time, so that a change in plain.js has to be meant. */
const MEANS = {
  "almost all": [0.85, 1], most: [0.6, 1], half: [0.4, 0.6], behind: [0, 0.4], "almost none": [0, 0.15],
};
const within = (x, [a, b]) => x >= a - E && x <= b + E;
const mostly = (x) => x >= 0.5 - E;

export const sentences = (text) => text.split(/(?<=[.?])\s+(?=[A-Z0-9])|(?<=goes wrong:)\s+/);
export const BANNED = /\d+ ?%|equity|range advantage|polari[sz]ed|blocker|MDF|SPR|\u2014|\p{Extended_Pictographic}|undefined|NaN|null|\s{2}|\.\./u;

const KINDS = { "a flush": "flush", "a straight": "straight", "a set": "set", "a full house": "full house", "four of a kind": "quads", "a straight flush": "straight flush" };
const DRAWS = { "a flush draw": "flush draw", "a straight draw": "straight draw", "a gutshot": "gutshot" };
/** The hands named after "like": are they on the right side, and do they mostly do what is said? `part` does it, `all` could have. */
function named(text, part, all, d, side) {
  const m = /hands,? like (.*?)(?=,| fold| call| stay| bet| raise| still| will| beat| \(|\.|$)/i.exec(text);
  if (!m) return !/ like /.test(text);
  return m[1].split(" or ").every((w) => {
    const ok = ([c]) => {
      if (!side(c)) return false;
      const r = C.read(C.COMBOS[c], d.board);
      const drew = r.draws.find((x) => x.k !== "backdoor")?.k;
      if (KINDS[w]) return r.cat === KINDS[w];
      if (DRAWS[w]) return r.group < 2 && drew === DRAWS[w];
      return C.className(C.CLASS[c]).slice(0, 2) === w && !Object.values(KINDS).includes(r.cat);
    };
    const [p, a] = [W(part.filter(ok)), W(all.filter(ok))];
    // A name without its draws may stand for fewer hands than there are of it, so the share is of those named at least 4%, and four in ten do it.
    return p >= 0.035 * W(part.filter(([c]) => side(c))) && p >= 0.45 * a;
  });
}
const TIMES = { "one time in ten": 0.1, "one time in eight": 0.125, "one time in six": 1 / 6, "one time in five": 0.2, "one time in four": 0.25, "three times in ten": 0.3, "one time in three": 1 / 3, "two times in five": 0.4, "half the time": 0.5 };
/** "You put in 5 bb to win 20 bb, so you need to win about one time in five": sum and words. */
function priceSaid(text, d) {
  const m = /[Yy]ou put in ([\d.]+) bb to win ([\d.]+) bb, so you need to win (about|a little more than|a little less than) (.*?)(?:, and .*)?\.$/.exec(text);
  if (!m) return false;
  const { win, need } = model.price(d);
  const y = TIMES[m[4]];
  return Math.abs(m[1] - d.toCall) < 0.06 && Math.abs(m[2] - win) < 0.06 && !!y && Math.abs(need - y) < 0.045 && (m[3] === "about" ? Math.abs(need / y - 1) < 0.07 : m[3] === "a little more than" ? need > y : need < y);
}

/** The bet a sentence without a size means: the solver's own, the player's, or the best one passed up. */
function betOf(t, d, i) {
  if (t.does === "r") return t.bets[t.at];
  if (t.bets[i]) return t.bets[i];
  return t.bets[Object.keys(t.bets).map(Number).sort((a, b) => d.ev[b] - d.ev[a])[0]];
}
const own = (d) => C.read(d.hero.cards, d.board);
const drawOf = (d) => own(d).draws.find((x) => x.k !== "backdoor")?.k;
/** Is the hand called what it is? */
function mine(text, d) {
  const r = own(d);
  const t = text.toLowerCase();
  const n = /your ((?:[a-z]+ )*?)(?:beats?|is|are|will|can|would|cannot|alone)\b/.exec(t)?.[1].trim() ?? /for your (.*?)\. but/.exec(t)?.[1];
  if (!n) return false;
  if (n === "hand") return true;
  const [head, plus] = n.split(" with a ");
  const dr = drawOf(d);
  if (plus && plus !== "weak kicker" && plus !== dr) return false;
  if (plus === "weak kicker" && !/weak kicker/.test(r.text)) return false;
  if (["flush draw", "straight draw", "gutshot"].includes(head)) return dr === head && r.group < 2;
  if (head.startsWith("pocket")) return r.text.startsWith(head);
  if (/^\S+ high$/.test(head)) return r.group < 2 && Math.max(...d.hero.cards.map(C.rank)) === ["deuce", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "jack", "queen", "king", "ace"].indexOf(head.split(" ")[0]);
  return { "two overcards": "two overcards", "bottom pair": "low pair", "low pair": "low pair" }[head] ? r.cat === { "two overcards": "two overcards", "bottom pair": "low pair", "low pair": "low pair" }[head] : r.cat === head;
}
const makes = (d, want) => Array.from({ length: 52 }, (_, c) => c).filter((c) => ![...d.hero.cards, ...d.board].includes(c)).filter((c) => want(C.read(d.hero.cards, [...d.board, c]), c));
const group = (t, d, f) => W(t.theirs.filter(([c]) => f(C.read(C.COMBOS[c], d.board).group))) / W(t.theirs);
const near = (t, d) => Math.abs(t.gap ?? 0);
const OFF = (d) => [0, 3.5, 7, 7][d.street] * (d.exploit ?? d.view?.exploit ?? 0);
const same = (t) => near(t) <= 2.05 * t.noise + 0.011 / t.pot;
const real = (t) => t.gap > t.noise * 0.99;
const later = (t) => t.call.later;
const G = { folding: "f", calling: "c", checking: "x", betting: "r", raising: "r" };
const pair = (m, t, d, i) => { const k = [G[m[1].toLowerCase()], G[m[2]]]; return k.includes(t.does) && k[0] !== k[1] && k.every((x) => d.acts.some((a) => kind(a) === x)); };
const reraised = (d) => d.view.bets[d.view.player] > 0;

/** [kind, pattern, (match, truth, decision, bet, chosen) -> true or false]. Every sentence about a turn, a flop or a river. */
export const POST = [
  ["plain: where the hand stands", /^Your .* (beats?|is ahead of|are ahead of|is behind|are behind) (almost all|most|about half|almost none) of (.*)\.$/, (m, t, d) => {
    const w = /behind/.test(m[1]) ? "behind" : { "about half": "half" }[m[2]] || m[2];
    const who = d.toCall > 0 ? new RegExp(`^the hands \\S+ ${reraised(d) ? "raises" : "bets"} here$`) : /^\S+'s hands$/;
    return within(t.beats, MEANS[w]) && who.test(m[3]) && mine(m.input, d);
  }],
  ["plain: a draw", /^Your .* (?:is|are) behind for now, but (?:another (club|diamond|heart|spade) makes a flush|(the right card makes|the next card can make) a straight)\.$/, (m, t, d) => {
    if (t.beats >= 0.41 || t.river || !mine(m.input, d)) return false;
    const s = m[1] && { club: 0, diamond: 1, heart: 2, spade: 3 }[m[1]];
    return m[1] ? makes(d, (r, c) => C.suit(c) === s).every((c) => /flush|full house|quads/.test(C.read(d.hero.cards, [...d.board, c]).cat)) : makes(d, (r) => /straight|flush/.test(r.cat)).length >= 3;
  }],
  ["plain: easy to catch", /^But (?:it is|they are) easy to catch\.$/, (m, t, d, b) => t.beats > 0.49 && b.foldsEq > 0.19 && !t.river],
  ["plain: worse hands pay", /^Worse hands.* will still pay you, so (bet|raise) and let them\.$/, (m, t, d, b) => t.does === "r" && real(t) && mostly(b.beatsStay) && b.eqStay > 0.49 && named(m.input, b.stay, t.theirs, d, (c) => t.ahead(c) > 0)],
  ["plain: thin value", /^Some better hands call too, but worse ones.* call a little more often, so the (bet|raise) still earns\.$/, (m, t, d, b) => t.does === "r" && real(t) && b.beatsStay > 0.5 && b.beatsStay < 0.63 && named(m.input.replace("ones like", "hands like"), b.stay, t.theirs, d, (c) => t.ahead(c) > 0)],
  ["plain: last chance to be paid", /^This is your last chance to get paid\.$/, (m, t, d) => t.river && t.does === "r" && (d.view.player === 1 || d.toCall > 0)],
  ["plain: a check gets nothing more", /^If you check, \S+ mostly checks too and you win nothing more\.$/, (m, t, d) => t.river && d.view.player === 0 && t.check.bets < 0.42],
  ["plain: folds end their chances", /^And whoever folds gives up a real chance to catch up\.$/, (m, t, d, b) => !t.river && b.foldsEq > 0.24 && b.fold > 0.19],
  ["plain: a free card for them", /^A check would let \S+ see the next card for free\.$/, (m, t, d) => !t.river && d.view.player === 1 && !(d.toCall > 0)],
  ["plain: nothing can call", /^\S+ has hardly anything left that can call here\.$/, (m, t, d, b) => b.fold > 0.95],
  ["plain: takes the pot", /^A (?:bet|raise) takes the pot right away, (while you are ahead|whatever your own cards are)\.$/, (m, t, d, b) => b.fold > 0.95 && t.does === "r" && (t.equity > 0.49) === /ahead/.test(m[1])],
  ["plain: wins no showdown", /^Your .* will (almost never win|not win often) at showdown\.$/, (m, t, d) => mine(m.input, d) && t.equity < (/almost/.test(m[1]) ? 0.162 : 0.412)],
  ["plain: better hands fold", /^(?:But a|A) (?:bet|raise) (?:makes better hands.* fold, and that is how you win this pot|can win the pot now, because better hands.* fold)\.$/, (m, t, d, b) => t.does === "r" && real(t) && b.foldsBetter >= 0.24 && b.fold * d.pot > (1 - b.fold) * Math.max(0, b.called ?? 0) && named(m.input, b.folds, t.theirs, d, (c) => t.ahead(c) < 0)],
  ["plain: a pure bluff", /^When you are called you are nearly always beaten, so this is a pure bluff\.$/, (m, t, d, b) => b.eqStay < 0.162],
  ["plain: a call can still be won", /^And if you get called, (you can still hit your draw|you still win some of the time)\.$/, (m, t, d, b) => !t.river && b.eqStay > 0.19 && (!/draw/.test(m[1]) || !!drawOf(d))],
  ["plain: folds that would have won", /^Hands.* fold to a (?:bet|raise), and (many|some) of them would have beaten you by the end\.$/, (m, t, d, b) => !t.river && b.foldsEq > (m[1] === "many" ? 0.34 : 0.19) && named(m.input, b.folds, t.theirs, d, () => true)],
  ["plain: so win it now", /^So win it now instead of giving them more cards\.$/, (m, t) => t.does === "r" && !t.river && real(t)],
  ["plain: more to win later", /^A fold would be fine, and so is a call: there is more to win later than there is in the middle now\.$/, (m, t, d, b) => t.does === "r" && b.called > d.pot && !t.river],
  ["plain: some better hands fold", /^And some better hands.* fold right away\.$/, (m, t, d, b) => b.foldsBetter > 0.39 && named(m.input, b.folds, t.theirs, d, (c) => t.ahead(c) < 0)],
  ["plain: let them bet", /^Let \S+ do the betting: after a check it bets (most of the time|often enough), and mostly with worse hands\.$/, (m, t) => t.does === "x" && real(t) && t.check.beats > 0.49 && t.check.bets >= (/most/.test(m[1]) ? 0.59 : 0.29)],
  ["plain: a bet folds the worse hands", /^If you bet first, most of those worse hands fold\.$/, (m, t, d, b) => b.worseFold > 0.49],
  ["plain: chased away", /^But a bet would chase away most of the hands you beat(?:, .*)?\.$/, (m, t, d, b) => t.does === "x" && real(t) && b.worseFold > 0.49 && named(m.input, b.folds, t.theirs, d, (c) => t.ahead(c) > 0)],
  ["plain: they stay in", /^(?:Check, and they stay in the pot with you|Call, and they stay in and may bet again|Just call, and the worse ones stay in too)\.$/, (m, t, d) => t.does === (/^Check/.test(m.input) ? "x" : "c") && (!/bet again/.test(m.input) || !t.river)],
  ["plain: they have paid", /^Call, and they still pay you what they have bet\.$/, (m, t) => t.does === "c" && t.river && t.beats > 0.49],
  ["plain: no fold wanted", /^You do not want a fold: this hand can win more than what is in the middle\.$/, (m, t, d) => d.ev[t.at] > d.pot && t.does !== "r"],
  ["plain: room to put money in", /^(?:Check and give \S+ room to put more money in|A call keeps \S+ in)\.$/, (m, t) => t.does === (/^Check/.test(m.input) ? "x" : "c")],
  ["plain: who calls", /^Who calls a bet here\?$/, () => true],
  ["plain: better hands call", /^Mostly hands(?: like .*, and they beat you| that are better)\.$/, (m, t, d, b) => b.beatsStay < 0.505 && named(m.input, b.stay, t.theirs, d, (c) => t.ahead(c) < 0)],
  ["plain: who folds", /^Who folds\?$/, () => true],
  ["plain: beaten hands fold", /^Mostly hands you beat already(, like .*)?\.$/, (m, t, d, b) => b.foldsBetter < 0.505 && named(m[1] ? `hands${m[1]}`.replace(",", "") : "", b.folds, t.theirs, d, (c) => t.ahead(c) > 0)],
  ["plain: worse fold, better call", /^If you bet, the worse hands(.*?) fold, and mostly better ones(.*?) call\.$/, (m, t, d, b) => t.does === "x" && b.beatsStay < 0.505 && b.foldsBetter < 0.505 && b.fold > 0.14 && named(`hands${m[1]}`, b.folds, t.theirs, d, (c) => t.ahead(c) > 0) && named(`hands${m[2]}`, b.stay, t.theirs, d, (c) => t.ahead(c) < 0)],
  ["plain: hardly a fold", /^\S+ hardly ever folds to a bet here, and it is mostly better hands(.*?) that call\.$/, (m, t, d, b) => b.fold < 0.162 && b.beatsStay < 0.505 && named(`hands${m[1]}`, b.stay, t.theirs, d, (c) => t.ahead(c) < 0)],
  ["plain: so check", /^So a bet (?:gains nothing|only makes the pot bigger when you are behind)\.$|^So check and show your hand\.$|^Check(?: and keep (?:the pot|it) small| and see what the next card brings| and give up the pot if you have to)?\.$|^A check keeps the pot small and keeps you in the hand\.$/, (m, t, d, b) => t.does === "x" && real(t) && (!/show your hand/.test(m.input) || (t.river && d.view.player === 1)) && (!/next card/.test(m.input) || !t.river) && (!/when you are behind/.test(m.input) || b.beatsStay < 0.505)],
  ["plain: too few folds", /^So a bet needs folds, and \S+ does not fold often enough: (hands(?: like .*) call|too many hands call)\.$/, (m, t, d, b) => t.does === "x" && real(t) && b.fold < b.need && named(m[1], b.stay, t.theirs, d, (c) => t.ahead(c) < 0)],
  ["plain: a raise needs folds", /^A raise would need a lot of folds, and \S+ does not fold enough\.$/, (m, t, d, b) => t.does === "c" && b.fold < b.need && real(t)],
  ["plain: free card", /^You act last, so a check shows you the next card for free\.$/, (m, t, d) => d.view.player === 1 && !t.river && t.does === "x"],
  ["plain: price of a bet", /^If you bet, \S+ can raise and make you pay for it\.$|^A bet does not win the pot often enough to be worth more than that\.$/, (m, t, d, b) => real(t) && t.does === "x" && (!/raise/.test(m.input) || b.raise > 0.09)],
  ["plain: raised by better", /^The trouble with a bet is the raise: when \S+ raises, you are usually beaten\.$/, (m, t, d, b) => t.does === "x" && b.raise > 0.09 && b.eqRaise < 0.41],
  ["plain: can win unbet", /^Your .* can still win if you both check, because \S+ also gets here with worse hands.*\.$/, (m, t, d) => t.river && t.equity > 0.14 && t.does === "x" && mine(m.input, d) && named(m.input, t.theirs, t.theirs, d, (c) => t.ahead(c) > 0)],
  ["plain: a bluff gives that up", /^A bluff gives that up: when it is called, you (nearly always|mostly) lose\.$/, (m, t, d, b) => b.eqStay < (/nearly/.test(m[1]) ? 0.162 : 0.5)],
  ["plain: what they bet with", /^\S+ (raises|bets|has bet twice now|has bet every street)(, and that is mostly two pair or better|, and that is mostly top pair or better|, but more than half of those hands have no pair(?: yet)?| with good hands here, but also with plenty that have no pair(?: yet)?|, and nearly always with a pair or better)\.$/, (m, t, d) => {
    const weak = group(t, d, (g) => g < 2);
    const n = new Set((d.trail || []).filter((x) => x.a && x.p !== d.view.player && model.isAggro(x.a)).map((x) => x.street)).size;
    const did = m[1] === "raises" ? reraised(d) : !reraised(d) && (m[1] === "has bet every street" ? n === 3 : m[1] === "has bet twice now" ? n === 2 : n < 2);
    const what = /two pair/.test(m[2]) ? group(t, d, (g) => g >= 5) > 0.49 : /top pair/.test(m[2]) ? group(t, d, (g) => g >= 4) > 0.59 : /more than half/.test(m[2]) ? weak > 0.49 : /plenty/.test(m[2]) ? weak > 0.24 : weak < 0.26;
    return did && what && (/yet/.test(m[2]) ? !t.river : !/no pair/.test(m[2]) || t.river);
  }],
  ["plain: what a bet does", /^(?:A bet|A raise|a raise|[Gg]oing all-in) (still gets called by worse hands|is mostly called by better hands|is called by better and worse hands about equally)(.*?)(, and \S+ hardly ever folds|, (?:and|but) it also makes better hands(.*?) fold|, and what folds was mostly beaten already)?\.$/, (m, t, d, b) => {
    const x = b.beatsStay;
    const [w, l] = [(c) => t.ahead(c) > 0, (c) => t.ahead(c) < 0];
    const calls = /worse hands$/.test(m[1]) ? x > 0.54 && named(`hands${m[2]}`, b.stay, t.theirs, d, w) : /better hands$/.test(m[1]) ? x < 0.46 && named(`hands${m[2]}`, b.stay, t.theirs, d, l) : x > 0.44 && x < 0.56 && !m[2];
    const e = m[3] || "";
    return calls && (/hardly/.test(e) ? b.fold < 0.162 : /makes better/.test(e) ? b.foldsBetter > 0.39 && named(`hands${m[4]}`, b.folds, t.theirs, d, l) : /beaten/.test(e) ? b.foldsBetter < 0.26 : true);
  }],
  ["plain: beats few of them", /^Your .* (?:beats?) (almost none|few|fewer than half|more than half) of them\.$/, (m, t, d) => mine(m.input, d) && t.does === "f" && within(t.beats, { "almost none": [0, 0.1], few: [0, 0.3], "fewer than half": [0, 0.5], "more than half": [0.5, 1] }[m[1]])],
  ["plain: would have to improve", /^Your .* would have to improve, and that does not happen often enough for what the call costs\.$/, (m, t, d) => mine(m.input, d) && t.does === "f" && !t.river && !!drawOf(d) && t.beats < 0.31 && t.equity < t.need],
  ["plain: paying to lose", /^You would be paying to see a better hand\.$/, (m, t) => t.does === "f" && t.equity < 0.62 * t.need],
  ["plain: price, and the hand falls short", /^You put in .*, and (you do not get there|you fall just short)\.$/, (m, t, d) => t.does === "f" && priceSaid(m.input, d) && t.equity < t.need && (/just/.test(m[1]) ? t.need - t.equity < 0.035 : t.need - t.equity > 0.025)],
  ["plain: price, and the hand is good for it", /^You put in .*, and (you do(?: if nobody bets again)?|enough worse hands.* (?:bet|raise) like this|with the cards still to come you do)\.$/, (m, t, d) => t.does === "c" && priceSaid(m.input, d) && t.equity > t.need - 0.006 && (!/enough worse/.test(m[1]) || (t.beats > t.need - E && named(m.input, t.call.under, t.theirs, d, (c) => t.ahead(c) > 0))) && (!/cards still/.test(m[1]) || !t.river) && (!/nobody/.test(m[1]) || later(t))],
  ["plain: price, as often as you win", /^You put in .*, and that is about how often you do\.$/, (m, t, d) => priceSaid(m.input, d) && Math.abs(t.equity - t.need) < 0.055],
  ["plain: price, nearly enough", /^You put in .*\.$/, (m, t, d) => t.does === "f" && priceSaid(m.input, d) && t.equity >= t.need && t.equity < t.need + 0.03],
  ["plain: the house's cut", /^You just about do, but the house takes its cut of the pot, and that makes the call a small loss\.$/, (m, t) => t.does === "f" && t.equity >= t.need && t.equity < t.need + 0.03 && t.call.ev < 0],
  ["plain: enough for this bet", /^For this one bet alone you would win often enough\.$/, (m, t) => t.does === "f" && t.equity >= t.need && later(t)],
  ["plain: more bets coming", /^But (you act first and )?more bets are coming, and your .* cannot stand many of those\.$/, (m, t, d) => mine(m.input, d) && later(t) && !!m[1] === (d.view.player === 0) && t.call.kept < t.need],
  ["plain: more bets eat it up", /^You would win often enough for this bet alone, but more bets can follow, and they eat up the difference\.$/, (m, t) => later(t) && t.equity > t.need + 0.04 && t.call.kept < t.equity],
  ["plain: short now, more later", /^You are short of the price for now, but you can win more later when you improve\.$/, (m, t) => later(t) && t.equity < t.need - 0.04 && t.call.kept > t.equity],
  ["plain: the price is a little short", /^The price alone is a little short for your .*\.$/, (m, t, d) => t.does === "c" && t.equity < t.need],
  ["plain: more to win later makes up", /^But when you improve you can win more on later streets, and that makes up for it\.$/, (m, t) => t.does === "c" && later(t) && t.call.kept > t.need],
  ["plain: worse hands bet too", /^Worse hands.* (?:bet|raise) like this too, so folding would give up the better hand more often than not\.$/, (m, t, d) => t.does === "c" && t.beats > 0.54 && t.equity > 0.54 && named(m.input, t.call.under, t.theirs, d, (c) => t.ahead(c) > 0)],
  ["plain: only a raise goes wrong", /^Folding and calling come to about the same, so either is fine\.$|^Only a raise goes wrong:$/, (m, t) => t.does === "f" && t.call.ev / t.pot >= -(2.05 * t.noise + 0.011 / t.pot)],
  ["plain: a raise keeps the wrong hands", /^Raise, and worse hands(.*?) fold while better ones(.*?) stay\.$/, (m, t, d, b) => t.does === "c" && b.beatsStay < 0.505 && b.foldsBetter < 0.505 && named(`hands${m[1]}`, b.folds, t.theirs, d, (c) => t.ahead(c) > 0) && named(`hands${m[2]}`, b.stay, t.theirs, d, (c) => t.ahead(c) < 0)],
  ["plain: a raise folds the worse hands", /^A raise would make most of the hands you beat fold(?:, .*)?\.$/, (m, t, d, b) => t.does === "c" && b.worseFold > 0.49 && named(m.input, b.folds, t.theirs, d, (c) => t.ahead(c) > 0)],
  ["plain: no need to bluff", /^A call is good enough by itself, so do not turn this hand into a bluff: after a raise, mostly better hands.* stay\.$/, (m, t, d, b) => t.does === "c" && t.call.ev > 0 && b.beatsStay < 0.505 && named(m.input, b.stay, t.theirs, d, (c) => t.ahead(c) < 0)],
  ["plain: equally good", /^(\S+) and (\S+) are equally good here\.$|^Either is fine here: (\S+) and (\S+) earn about the same\.$|^No mistake to make here, because (\S+) and (\S+) come to about the same\.$/, (m, t, d, b, i) => same(t) && pair([0, ...m.slice(1).filter(Boolean)], t, d, i)],
  ["plain: too close to say which", /^(?:(\S+) and (\S+) come out so close here that our solution cannot say which is better|You cannot go far wrong between (\S+) and (\S+) here: the difference is smaller than our solution can tell)\.$/, (m, t, d, b, i) => Math.abs(t.gap) >= t.noise - 1e-6 && Math.abs(t.gap) < OFF(d) * (t.gap < 0 ? 2 : 1) + 1e-6 && pair([m[0], (m[1] || m[3]).toLowerCase(), m[2] || m[4]], t, d, i)],
  ["plain: too close to call", /^Too close to be sure: (\S+) looks a touch better than (\S+), by less than our solution can tell\.$/, (m, t, d, b, i) => Math.abs(t.gap) >= t.noise - 1e-6 && Math.abs(t.gap) < OFF(d) * (t.gap < 0 ? 2 : 1) + 1e-6 && pair(m, t, d, i) && (t.gap > 0) === (G[m[1]] === t.does)],
  ["plain: uncertain, two answers", /^Take this answer as uncertain: the solver mostly goes for (\S+), yet (\S+) does better in its own sums\.$/, (m, t) => t.gap < -t.noise && G[m[1]] === t.does],
  ["plain: no lesson", /^There is no lesson in that\.$/, (m, t) => t.gap < -t.noise],
  ["plain: a rare line", /^There is no sure answer here\.$|^The solver hardly ever plays the hand this way, so it has not worked out well what comes next\.$|^Take this one as uncertain\.$/, (m, t, d) => t.rare(d)],
  ["plain: another size", /^The right idea, but (too big|too small|another size earns more with this hand)\.$/, (m, t, d, b, i) => { const [x, y] = [t.bets[t.at], t.bets[i]]; return t.does === "r" && d.ev[t.at] > d.ev[i] && (/another/.test(m[1]) || (y.risk > x.risk) === /big/.test(m[1])); }],
  ["plain: what the size changes", /^The bigger (?:bet|raise) drives out worse|^Enough worse hands would also pay|^\S+ gives up more hands against the bigger|^The smaller (?:bet|raise) gets nearly as much done|^We cannot point to one clear reason for it/, (m, t, d, b, i) => {
    const [x, y] = [t.bets[t.at], t.bets[i]];
    return /drives out/.test(m[0]) ? y.beatsStay < x.beatsStay && y.risk > x.risk : /would also pay/.test(m[0]) ? x.beatsStay > 0.49 && y.risk < x.risk : /gives up more/.test(m[0]) ? y.fold < x.fold && y.risk < x.risk : /smaller/.test(m[0]) ? y.risk > x.risk && y.fold - x.fold < y.need - x.need + E : true;
  }],
  ["plain: no clear reason", /^The solver does prefer (\S+) here, but we cannot point to one clear reason\.$/, (m, t) => real(t) && G[m[1]] === t.does],
];

/* ---------- before the flop ---------- */

const ranks = (c) => C.COMBOS[c].map(C.rank).sort((a, b) => b - a);
const part = (l, f) => W(l.filter(([c]) => f(...ranks(c)))) / W(l);
const WHAT = {
  "big pairs, ace-king and ace-queen": (l) => part(l, (x, y) => (x === y && x >= 8) || (x === 12 && y >= 10)) > 0.59,
  "pairs and two big cards": (l) => part(l, (x, y) => x === y || y >= 8) > 0.59,
};
const RANK = ["deuce", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "jack", "queen", "king", "ace"];
/** Can two cards of this shape make it at all, both of them used? By dealing every board of three, not by a rule of thumb. */
function can(d, what) {
  const [a, b] = d.hero.cards;
  const [x, y] = [C.rank(a), C.rank(b)].sort((p, q) => q - p);
  if (what === "flush") return C.suit(a) === C.suit(b);
  const wheel = x === 12 ? -1 : x;
  return x !== y && (x - y <= 4 || y - wheel <= 4);
}
const wideGap = (d) => { const [x, y] = d.hero.cards.map(C.rank).sort((p, q) => q - p); return C.suit(d.hero.cards[0]) !== C.suit(d.hero.cards[1]) && x - y >= 4 && !(x === 12 && y <= 3); };
function traitHolds(words, d) {
  const [x, y] = d.hero.cards.map(C.rank).sort((p, q) => q - p);
  return /big pair/.test(words) ? x === y && x >= 8 : /a set/.test(words) ? x === y : /straights and flushes/.test(words) ? can(d, "flush") && can(d, "straight") : /best flush/.test(words) ? can(d, "flush") && x === 12 : /a flush/.test(words) ? can(d, "flush") : /top pairs/.test(words) ? y >= 8 && x !== y : /a straight/.test(words) ? can(d, "straight") : false;
}
const TRAIT = "(is a big pair|can turn into a set|can make straights and flushes|can make the best flush|can make a flush|makes strong top pairs|can make a straight)";
/** Of the hands that share a rank with the player's, how many have the better other card. */
function outkicked(l, d, said) {
  const mine = d.hero.cards.map(C.rank).sort((p, q) => q - p);
  if (mine[0] === mine[1] || !said.every((w, i) => RANK.indexOf(w) === mine[i])) return false;
  let [up, down] = [0, 0];
  for (const [c, w] of l) {
    const r = ranks(c);
    if (r[0] === r[1]) continue;
    const i = mine.findIndex((q) => r.includes(q));
    if (i < 0 || r.every((q) => mine.includes(q))) continue;
    const other = r[0] === mine[i] ? r[1] : r[0];
    other > mine[1 - i] ? (up += w) : (down += w);
  }
  return up / (up + down) > 0.59 && (up + down) / W(l) > 0.11;
}
const who = (t, d) => (t.behind.length || t.inn.length > 1 || !t.foe ? "the others" : t.foe);
const eqOf = (t) => t.priced ?? t.equity;
const doubt = (re) => new RegExp(`^${re}\\.$`);
const isHand = (s, d) => s === C.className(C.classOf(...d.hero.cards));
const goes = (t) => t.raise.on.flatMap((x) => x.go.map(([c, w]) => [c, (w * x.first) / (W(x.go) || 1)]));
const DID = { limps: (t) => !t.raised, raises: (t) => t.raises === 1, reraises: (t) => t.raises > 1 };
export const PRE = [
  ["plain: uncertain", /^Take this answer as uncertain\.$/, (m, t, d) => t.odd.length > 0 || t.doubt(d)],
  ["plain: a gap in the chart", /^Our chart (plays|folds) (\S+) but (plays|folds) (\S+), and that makes no sense side by side\.$/, (m, t, d) => { const f = d.view.acts.findIndex((a) => a.t === "f"); const p = (h) => (1 - d.view.grid[C.classFrom(h)][f] >= 0.5 ? "plays" : "folds"); return isHand(m[2], d) && t.odd.includes(C.classFrom(m[4])) && p(m[2]) === m[1] && p(m[4]) === m[3] && m[1] !== m[3]; }],
  ["plain: a gap in the chart", /^It is a gap in the training, not a lesson\.$/, (m, t) => t.odd.length > 0],
  ["plain: doubts", /^Our solver seldom got to this spot in training, and its answers here do not fit together\.$|^So it is close, or one of them is wrong\.$|^The chart says one thing, and playing the hand out many times says another\.$|^We do not see how it pays\.$/, (m, t, d) => t.doubt(d)],
  ["plain: sizes disagree", /^For a slightly different raise size our charts give the opposite answer for (\S+)\.$/, (m, t, d) => isHand(m[1], d) && !!d.view.other],
  ["plain: folds would pay", /^(?:The others fold|\S+ folds) so often here that a raise should make money, yet the chart folds (\S+)\.$/, (m, t, d) => isHand(m[1], d) && t.does === "f" && t.raise.fold > t.raise.need],
  ["plain: against the price", /^A call ends the betting, so only the price matters, and the chart goes against it with (\S+)\.$/, (m, t, d) => isHand(m[1], d) && t.closed && (t.does === "f" ? t.equity > t.need : t.equity < t.need)],
  ["plain: all-in does not pay", /^Going all-in with (\S+) does not get enough folds, and it is behind when called\.$/, (m, t, d) => isHand(m[1], d) && t.raise.fold < t.raise.need && t.raise.eq < 0.505],
  ["plain: equally good", /^(\S+) and (\S+) are equally good here with (\S+), as far as we can tell\.$/, (m, t, d) => isHand(m[3], d) && !!t.ev && Math.abs(t.ev.gap) <= 0.131],
  ["plain: only the price counts", /^No more betting can follow, so only the price counts\.$/, (m, t) => t.closed],
  ["plain: price at the end", /^You put in .*, and with (\S+) you (do not|do)\.$/, (m, t, d) => isHand(m[1], d) && t.closed && priceSaid(m.input, d) && (m[2] === "do" ? t.does === "c" && t.equity > t.need - 0.025 : t.does === "f" && t.equity < t.need + 0.025)],
  ["plain: free flop", /^Checking costs nothing, so you see the flop for free\.$/, (m, t, d) => t.does === "x" && d.toCall < 0.01],
  ["plain: a raise is not needed", /^A raise would mostly be called by hands that are ahead of (\S+)\.$/, (m, t, d) => isHand(m[1], d) && t.raise.eq < 0.505],
  ["plain: a raise is not needed", /^(\S+) would do fine after a raise too, but the solver takes the free flop\.$/, (m, t, d) => isHand(m[1], d) && t.raise.eq > 0.495 && t.does === "x"],
  ["plain: who is left", /^(?:(Three|Four|Five|Six|Seven) players still have to act behind you|Only (.*) (?:is|are) left to act(, and can have anything)?)\.$/, (m, t, d) => (!m[3] || (t.behind.length === 1 && W(C.COMBOS.map((_, c) => [c, d.view.seats[t.behind[0]].reach[C.CLASS[c]]])) / 1326 > 0.98)) && (m[1] ? t.behind.length === ["Three", "Four", "Five", "Six", "Seven"].indexOf(m[1]) + 3 : m[2].split(" and ").length === t.behind.length && t.behind.every((s) => m[2].split(" and ").includes(d.seats[s].name)))],
  ["plain: a loose limper", /^(\S+) only limped, which we take for a loose player with many weak hands\.$/, (m, t) => m[1] === t.foe && !t.raised && t.foeShare > 0.3],
  ["plain: what they raise with", /^(?:When (\S+) (limps|raises|reraises) here, it is mostly (.*)|Put (\S+) on (.*): that is most of what (limps|raises|reraises) here|(\S+)'s (limp|raise|reraise) is mostly (.*))\.$/, (m, t) => (m[1] || m[4] || m[7]) === t.foe && DID[m[2] || m[6] || m[8] + "s"](t) && WHAT[m[3] || m[5] || m[9]](t.theirs)],
  ["plain: an early raise", /^(\S+) raised with (\S+) players still to act, so expect a good hand: mostly (.*)\.$/, (m, t, d) => {
    const at = d.view.log.findIndex((l) => l.seat === t.seat && model.isAggro(l.a));
    const left = d.seats.filter((_, s) => !d.view.log.slice(0, at + 1).some((l) => l.seat === s)).length;
    return m[1] === t.foe && left === ["three", "four", "five", "six", "seven"].indexOf(m[2]) + 3 && t.foeShare < 0.23 && WHAT[m[3]](t.theirs);
  }],
  ["plain: how many they raise", /^(\S+) (limps|raises|reraises) (only its better hands|a lot of hands here, weak ones too|good hands and some weaker ones)(?: here)?\.$/, (m, t) => m[1] === t.foe && DID[m[2]](t) && (/better/.test(m[3]) ? t.foeShare < 0.23 : /a lot/.test(m[3]) ? t.foeShare > 0.34 : t.foeShare > 0.21 && t.foeShare < 0.36)],
  ["plain: better when called", /^Even (?:when (?:one of them|\S+) goes on|(against) the hands that go on after a raise), (\S+) is still the favourite\.$/, (m, t, d) => isHand(m[2], d) && t.does === "r" && t.raise.eq > 0.494 && !!m[1] === !!t.foe],
  ["plain: better when called", /^So raise and let them pay\.$/, (m, t) => t.does === "r" && t.raise.eq > 0.494],
  ["plain: the folds pay", /^(The others|\S+) folds? so often that the raise makes money right there\.$/, (m, t, d) => t.does === "r" && t.raise.fold > t.raise.need - 0.002 && m[1].toLowerCase() === who(t, d).toLowerCase()],
  ["plain: when called", new RegExp(`^And when you are called, (\\S+) ${TRAIT}\\.$`), (m, t, d) => isHand(m[1], d) && traitHolds(m[2], d) && t.raise.eq > 0.34],
  ["plain: can win right away", /^A raise can win (the blinds|the pot) right away\.$/, (m, t) => t.does === "r" && t.raise.fold > 0.1 && (m[1] === "the blinds") === !t.foe],
  ["plain: behind when called", new RegExp(`^When it is called you are behind, but (\\S+) (?:still wins its share|${TRAIT})\\.$`), (m, t, d) => isHand(m[1], d) && t.raise.eq < 0.505 && (m[2] ? traitHolds(m[2], d) : t.raise.eq > 0.25)],
  ["plain: both together", /^Neither would be enough alone\.$|^Together they are\.$/, (m, t) => t.does === "r" && t.raise.fold < t.raise.need && t.raise.eq < 0.505 && (t.raise.full > -0.05)],
  ["plain: a close raise", /^This raise is a close one: the folds alone do not pay for it, and you are behind when called\.$/, (m, t) => t.does === "r" && t.raise.fold < t.raise.need && t.raise.eq < 0.505 && t.raise.full < 0.05],
  ["plain: needs to win later", new RegExp(`^It needs to win something after the flop(?:, and (\\S+) ${TRAIT})?\\.$`), (m, t, d) => t.raise.full < 0.05 && (!m[1] || (isHand(m[1], d) && traitHolds(m[2], d)))],
  ["plain: behind what goes on", /^When one of them goes on, (\S+) is usually behind\.$/, (m, t, d) => isHand(m[1], d) && t.does === "f" && t.raise.eq < 0.46],
  ["plain: too few folds to open", /^Not enough of them fold to make a raise with (\S+) pay\.$/, (m, t, d) => isHand(m[1], d) && t.does === "f" && t.raise.fold < t.raise.need + 0.02],
  ["plain: better kickers", /^When (they hold|\S+ has) an? (\S+) or an? (\S+) too, the other card is usually better than yours\.$/, (m, t, d) => t.does === "f" && outkicked(m[1] === "they hold" ? goes(t) : t.theirs, d, [m[2], m[3]]) && (m[1] === "they hold" || m[1].split(" ")[0] === t.foe)],
  ["plain: clumsy cards", /^(?:It|(\S+)) is offsuit with a wide gap, so it seldom makes a straight or a flush\.$/, (m, t, d) => (!m[1] || isHand(m[1], d)) && wideGap(d)],
  ["plain: first to act", /^And you would play the rest of the hand first to act\.$/, (m, t, d) => d.seats.length > 2 && d.seats[d.hero.seat].name === "SB" && t.behind.length === 1],
  ["plain: does not win enough", /^\S+ does not win often enough against that\.$|^So it does not win often enough for the price\.$/, (m, t) => t.does === "f" && t.equity < t.need + 0.002],
  ["plain: price, and the hand falls short", /^You put in .*, and you do not get there\.$/, (m, t, d) => t.does === "f" && priceSaid(m.input, d) && t.equity < t.need + 0.002],
  ["plain: not the price", /^(?:On the price alone you could call, but|The price is not the problem:) (.*), so you will not always get to see who wins\.$/, (m, t, d) => {
    const o = d.seats.findIndex((s) => s.name === t.foe);
    const still = /(\d+ players|\S+(?: and \S+)?) can still raise/.exec(m[1]);
    return t.does === "f" && !t.closed && t.equity > t.need - 0.002 && (still ? (/players/.test(still[1]) ? +still[1].split(" ")[0] === t.behind.length : t.behind.every((s) => still[1].split(" and ").includes(d.seats[s].name))) : !t.behind.length) && /somebody else is in/.test(m[1]) === t.inn.length > 1 && /act first/.test(m[1]) === d.hero.seat < o;
  }],
  ["plain: holds its own", /^(\S+) holds its own against that, so a fold would give up too much\.$/, (m, t, d) => isHand(m[1], d) && t.does === "c" && eqOf(t) > 0.494 && eqOf(t) > t.need],
  ["plain: price of a call", /^(Your blind is already in, so the call is cheap: y|Y)ou put in .*, and (\S+) does\.$/, (m, t, d) => isHand(m[2], d) && t.does === "c" && priceSaid(m.input, d) && eqOf(t) > t.need - 0.002 && (m[1] === "Y" || (d.seats[d.hero.seat].name === "BB" && t.raises === 1))],
  ["plain: what the hand can make", new RegExp(`^And it ${TRAIT}\\.$`), (m, t, d) => traitHolds(m[1], d)],
  ["plain: a raise keeps better hands", /^But if you raise, mostly the hands that are ahead of you stay in\.$/, (m, t) => t.does === "c" && t.raise.eq < 0.455],
  ["plain: price a little short", new RegExp(`^The price alone is a little short for (\\S+), so it has to win extra after the flop(?:, and it ${TRAIT})?\\.$`), (m, t, d) => isHand(m[1], d) && t.does === "c" && !t.closed && eqOf(t) < t.need + 0.002 && (!m[2] || traitHolds(m[2], d))],
  ["plain: hardly a fold, still enough", /^Hardly anybody folds to this raise and you are behind when called, but (\S+) still wins its share of what is already in the middle, and that is enough\.$/, (m, t, d) => isHand(m[1], d) && t.does === "r" && t.raise.fold < 0.162 && t.raise.eq < 0.505 && t.raise.full > -0.05],
  ["plain: not worked out", /^The chart mostly (\w+)s (\S+) here\.$|^How the others answer a raise is not worked out, so this is only part of the reason\.$/, (m, t, d) => (!m[1] || (isHand(m[2], d) && { fold: "f", call: "c", raise: "r", check: "x" }[m[1]] === t.does)) && !t.raise],
  ["plain: raised, and what it is worth", /^(\S+) is (ahead of that more often than not, and|a little behind that on average, and still) the chart mostly raises it\.$/, (m, t, d) => isHand(m[1], d) && t.does === "r" && (/ahead/.test(m[2]) ? t.equity > 0.494 : t.equity < 0.506 && t.equity > 0.3)],
];

/** Rules of plain.js itself. The others come from because.js and preflop-why.js and are checked by TIPS there. */
const OWN_TIPS = [
  ["plain rule: facing a bet", /^Facing a bet, do not ask how good|^Folding is not giving up\.|^Before you call, think one street ahead|^When a call only just breaks even, the house/, (t, d, b, m) => t.does === "f" && (!/one street ahead/.test(m) || t.call.later)],
  ["plain rule: a call", /^The smaller the bet, the less often|^You do not need to be sure you are ahead to call|^A hand that can win a big pot later/, (t, d, b, m) => t.does === "c" && (!/big pot later/.test(m) || t.call.later)],
  ["plain rule: ahead of the bets", /^Before you fold to a bet, count|^A bet is not proof/, (t) => t.does === "c" && t.equity > 0.54 && t.beats > 0.4],
  ["plain rule: a draw and its price", /^A draw does not have to be ahead to call\.|^The bigger the bet, the better a draw has to be/, (t, d) => t.does === "c" && !t.river && !!drawOf(d) && t.beats < t.need],
  ["plain rule: close", /^In a close spot take|^Close spots cost little/, (t, d, b, m) => (!t.river || !/next street/.test(m)) && Math.abs(t.gap) < 2 * OFF(d) + 1e-6],
  ["plain rule: value", /^Before you bet a good hand, name the worse|^Raise a good hand when worse ones/, (t, d, b) => t.does === "r" && b.beatsStay > 0.49],
  ["plain rule: bluff", /^Before you bluff, name the better hands that will fold|^Bluff with hands that can win in two ways/, (t, d, b, m) => t.does === "r" && b.foldsBetter > 0.24 && (!/two ways/.test(m) || (!t.river && b.eqStay > 0.19))],
  ["plain rule: nobody calls", /^When the other player can hardly have anything, bet/, (t, d, b) => t.does === "r" && b.fold > 0.95],
  ["plain rule: what a bet does", /^Ask what a bet does\./, (t, d, b) => t.does === "x" && b.beatsStay < 0.505 && b.foldsBetter < 0.505],
  ["plain rule: no folds, no bluff", /^You cannot bluff someone who is not folding/, (t, d, b) => t.does === "x" && b.fold < b.need],
  ["plain rule: no simple reason", /^Not every choice has a simple reason\. Keep to the usual rule, and do not/, () => true],
];
const PRE_TIPS = [
  ["plain rule: first in", /^First in, look at who is left to act/, (t) => !t.foe],
  ["plain rule: two ways to win", /^Being the one who raises gives you two ways/, (t) => t.does === "r" || !t.raise],
  ["plain rule: looks good", /^A hand that only looks good is a fold/, (t) => t.does === "f" && t.raise.eq < 0.505],
  ["plain rule: glad of a call", /^Raise the hands that are happy to be called|^Before you raise, ask which hands go on, and whether yours beats/, (t, d, m) => t.does === "r" && (t.raise.eq > 0.494 || /^Before/.test(m))],
  ["plain rule: a fold", /^Before you look at your own cards, ask what the raiser|^The hands that cost the most are those|^A cheap call is not a good call by itself/, (t) => !!t.foe && (t.does === "f" || !t.raise)],
  ["plain rule: a call", /^Call with hands that can flop something|^Too good to fold and not good enough to raise/, (t) => t.does === "c"],
  ["plain rule: an odd entry", /^One odd entry/, (t, d) => t.odd.length > 0 || t.doubt(d)],
  ["plain rule: the last bet", /^When a call ends the betting, ask how often/, (t) => t.closed],
  ["plain rule: free flop", /^A free flop/, (t) => t.does === "x"],
  ["plain rule: worth the same", /^When two choices are worth the same/, (t) => !!t.ev && Math.abs(t.ev.gap) <= 0.13],
];

function run(rules, text, ...how) {
  if (BANNED.test(text)) return { kind: "plain: a word or figure that does not belong", ok: false, text };
  let hit = null;
  for (const [k, re, f] of rules) {
    const m = re.exec(text);
    if (!m) continue;
    let ok = false;
    try { ok = !!f(m, ...how); } catch (e) { if (!(e instanceof TypeError)) throw e; }
    hit = { kind: k, ok, text };
    if (ok) return hit;
  }
  return hit || { kind: "unknown", ok: false, text };
}
/** Verdicts for the plain words under choice `i` of a decision after the flop; `t` from truth(). `know`: what claims.mjs has worked out for both. */
export function plainPost(p, t0, d, i, { TIPS, judge, seldom }) {
  if (!p) return [];
  // The other choice is the player's, or else the next best one, as truth() has it.
  const k = kind(d.acts[i]);
  const t = { ...t0, rare: seldom, gap: k === t0.does ? t0.gap : (d.ev[t0.at] - d.ev[i]) / t0.pot };
  const b = betOf(t, d, i);
  const size = /^The right idea/.test(p.text);
  const out = sentences(p.text).map((s) => run(POST, s, t, d, b, i));
  const own = OWN_TIPS.find(([, re]) => re.test(p.tip));
  if (BANNED.test(p.tip.replace(/\u2014/g, ""))) out.push({ kind: "plain: a word or figure that does not belong", ok: false, text: p.tip });
  if (own) out.push({ kind: own[0], ok: (() => { try { return !!own[2](t, d, b, p.tip); } catch { return false; } })(), text: p.tip });
  else if (!size) out.push(...judge([p.tip], { ...t, picked: i }, d, TIPS));
  return out.map((x) => (p.text.length > 420 ? { ...x, ok: false, kind: "plain: too long" } : x));
}

/** The same before the flop; `t` from preTruth(). */
export function plainPre(p, t0, d) {
  if (!p) return [];
  const t = { ...t0, doubt: () => !!d.unsure || pre.rough(d) || (t0.ev && t0.ev.gap < -0.06) || (d.acts[t0.raise?.i]?.allin && t0.raise.full < 0) };
  const out = sentences(p.text).map((s) => run(PRE, s, t, d));
  const own = PRE_TIPS.find(([, re]) => re.test(p.tip));
  out.push(own && !BANNED.test(p.tip) ? { kind: own[0], ok: (() => { try { return !!own[2](t, d, p.tip); } catch { return false; } })(), text: p.tip } : { kind: "unknown", ok: false, text: p.tip });
  return out;
}
