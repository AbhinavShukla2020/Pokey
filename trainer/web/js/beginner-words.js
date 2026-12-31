// The words of beginner mode (beginner.js): poker words explained on a tap, a few turns of phrase said more simply, and what Claude is told.
// No page elements of its own; glossary.js makes the words tappable.
import { NEW_FOR } from "./seat-names.js";
import { lookUp } from "./glossary.js";
import { isBeginner } from "./beginner.js";

/** [word, other ways it is written, meaning]. For somebody who has never played, so no meaning leans on another poker word that is not explained in it. */
const SEATS = [
  ["BTN", [], "The button: the best seat. After the flop it acts last, so it sees what everybody else does first."],
  ["CO", [], "The cutoff: the seat right before the button."],
  ["HJ", [], "The hijack: two seats before the button."],
  ["LJ", [], "The lojack: three seats before the button."],
  ["UTG1", [], "The second seat to act before the flop."],
  ["UTG", [], "Under the gun: the first seat to act before the flop, with everybody else still to come."],
  ["SB", [], "The small blind: the seat that has to put in half a big blind before the cards are dealt. After the flop it acts first."],
  ["BB", [], "The big blind: the seat that has to put in one big blind before the cards are dealt. Before the flop it acts last."],
];
const WORDS = [
  ["blinds", ["blind"], "Two forced bets before the cards are dealt, the small blind and the big blind. They are what everybody plays for at first."],
  ["offsuit", [], "Two cards of different suits, so a flush is much harder to make."],
  ["suited", [], "Two cards of the same suit, so they can make a flush."],
  ["flush draw", ["flush draws"], "Four cards of one suit. One more of that suit makes a flush."],
  ["straight draw", ["straight draws"], "Four cards towards a straight. One more card completes it."],
  ["gutshot", ["gutshots"], "Four cards towards a straight with a gap inside, so only one rank completes it."],
  ["flush", ["flushes"], "Five cards of the same suit."],
  ["straight", ["straights"], "Five cards in a row, such as 6 7 8 9 10."],
  ["full house", [], "Three cards of one rank and two of another."],
  ["set", ["a set of"], "Three of a kind, made with a pair in your hand and one card on the board."],
  ["top pair", ["top pairs"], "A pair made with the highest card on the board."],
  ["overpair", ["overpairs"], "A pair in your hand that is higher than every card on the board."],
  ["overcards", ["overcard"], "Cards in your hand that are higher than every card on the board. No pair yet."],
  ["kicker", ["kickers"], "The other card in your hand. When two players have the same pair, the higher one wins."],
  ["made hand", ["made hands"], "A hand that is something already, a pair or better."],
  ["bluff", ["bluffs", "bluffing"], "A bet with a weak hand, which wins only if the others fold."],
  ["showdown", [], "The end of a hand, when the cards are turned over and the best hand wins."],
  ["pocket pair", ["pocket pairs"], "Two cards of the same rank in your hand."],
  ["3-bet", ["3-bets"], "A raise over somebody else's raise before the flop."],
  ["two-tone", [], "Two of the three cards have the same suit, so somebody may be one card short of a flush."],
  ["monotone", [], "All three cards have the same suit, so anybody with two of that suit has a flush."],
  ["rainbow", [], "Three cards of three different suits, so nobody can have four of one suit yet."],
  ["connected", [], "Cards close to each other in rank, which help to make straights."],
  ["EV", [], "Short for expected value: what a play earns on average, if the same spot came up again and again."],
  ["solver", [], "A program that has played the hand against itself a very large number of times to find the best play."],
];
/** The first words of all, explained only for a player's first answers: after that they would underline half of every sentence. */
const FIRST = [
  ["raise", ["raises", "raising"], "Bet more than the bet before. The others have to match it to stay in."],
  ["call", ["calls", "calling"], "Match the bet and stay in."],
  ["fold", ["folds", "folding"], "Give up the hand. You lose only what you have already put in."],
  ["check", ["checks", "checking"], "Pass without betting. You can do that when nobody has bet."],
  ["pot", [], "Everything that has been bet so far. The winner takes it."],
  ["flop", [], "The first three shared cards, dealt together."],
  ["turn", [], "The fourth shared card."],
  ["river", [], "The fifth and last shared card."],
  ["bb", [], "Short for big blinds, the unit that bets are counted in. At a 1/2 table one is 2."],
];
const make = ([term, also, text]) => ({ term, also, text });
export const TERMS = [...SEATS, ...WORDS, ...FIRST].map(make);
const first = new Set(FIRST.map(([t]) => t));
const byWord = new Map(TERMS.flatMap((t) => [t.term, ...t.also].map((w) => [w, t])));
// These stand in the glossary of Learn, with the lesson they lead to.
const FROM_LEARN = ["range", "ranges", "equity", "pot odds", "value bet", "for value", "limp", "limps", "limped", "in position", "out of position", "outs"];

const RANKS = { A: "ace", K: "king", Q: "queen", J: "jack", T: "ten", 9: "nine", 8: "eight", 7: "seven", 6: "six", 5: "five", 4: "four", 3: "three", 2: "deuce" };
const a = (r) => `${/^[ae]/.test(r) ? "an" : "a"} ${r}`;
/** What the short name of a hand says: "T3o", "KJs", "77", "AT". */
export function handSays(w) {
  const [x, y, s] = w;
  const pair = x === y;
  return { term: w, also: [], text: pair ? `Two ${RANKS[x] === "six" ? "sixes" : `${RANKS[x]}s`} in the hand.` : `${a(RANKS[x])[0].toUpperCase()}${a(RANKS[x]).slice(1)} and ${a(RANKS[y])}${s === "s" ? " of the same suit. The s is for suited" : s === "o" ? " of different suits. The o is for offsuit" : ""}.` };
}
const esc = (w) => w.replace(/[-/]/g, "\\$&");
const HAND = "(?<![\\d.,$])[AKQJT2-9]{2}[so]?(?!\\w|[.,]\\d|%| ?bb\\b)";
const RE = new RegExp(`(?<![\\w-])(?:(${HAND})|(${[...byWord.keys(), ...FROM_LEARN].sort((p, q) => q.length - p.length).map(esc).join("|")}))(?![\\w-])`, "g");
/** Cuts a text into plain strings and {word, term} like cut() in glossary.js. `early`: the first words of all are marked too. */
export function cut(text, seen = new Set(), early = false) {
  const out = [];
  let at = 0;
  for (const m of text.matchAll(RE)) {
    const t = m[1] ? handSays(m[1]) : byWord.get(m[2]) || lookUp(m[2]);
    const id = m[1] ? "a hand" : t.term; // how hands are written is explained once, not for each
    if (seen.has(id) || (first.has(id) && !early)) continue;
    seen.add(id);
    if (m.index > at) out.push(text.slice(at, m.index));
    out.push({ word: m[0], term: t });
    at = m.index + m[0].length;
  }
  if (at < text.length) out.push(text.slice(at));
  return out;
}
export { NEW_FOR };

/* ---------- the app's own sentences ---------- */

/**
 * Turns of phrase from plain.js and hints.js that a new player would stumble over, and the same thing in everyday words. Each means exactly what it
 * stands for and can be turned back, so what the words claim is checked as it is for everybody (test/tutor/beginner.test.mjs).
 */
export const SIMPLER = [
  ["one of them goes on", "one of them does not fold"],
  ["somebody goes on", "somebody does not fold"],
  ["wake up with something better", "hold something better"],
  ["can flop something strong", "can hit something strong on the flop"],
  ["it does not get enough folds here", "too few players fold to it here"],
  ["gives up a pot you can often win without a fight", "gives up a pot you can often win because everybody folds"],
  ["This hand wants a cheap showdown, not a big pot.", "With this hand you want to see who wins for little money, not play a big pot."],
];
export const simply = (t) => SIMPLER.reduce((s, [x, y]) => s.replaceAll(x, y), t);
export const turnedBack = (t) => SIMPLER.reduce((s, [x, y]) => s.replaceAll(y, x), t);
/** Sentences for a player in beginner mode, as they are for everybody else. */
export const worded = (t) => (isBeginner() ? simply(t) : t);

/* ---------- Claude ---------- */

/** What every request adds in this mode. It stands behind the usual rules and changes how things are said, never what is right. */
export const TEACH = `The player is new to poker and has turned on beginner mode. Where these lines differ from what is said about length and words elsewhere, they win:
- 40 to 65 words. Short sentences. One idea, the one that decides the hand, and nothing else.
- Everyday words. Say what a poker word means in a few words the first time you use it, the names of seats too ("the button, who acts last"). Leave out range, equity, polarised, blocker, SPR, MDF and exploit: say "the hands they can have" or "how often you win".
- Reasons they can see at the table: their cards, the shared cards, who has shown strength, who still acts. No percentages unless they ask.
- Be exactly as honest. A wrong play is called wrong in the first sentence, then why. No comfort in front of it, no "almost right", no praise for trying. Do not scold either.`;
export const taught = (text) => (isBeginner() ? `${text}\n\n${TEACH}` : text);
