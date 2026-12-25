// What to think about before answering: one or two questions a coach would ask, never the answer.
//
//   hint(d) -> text
//
// Which question is asked depends only on what the player can see: the cards, the price, who is in, who still acts and what was done. It never
// looks at what the solver does or what anything is worth, so nothing about the answer can be read from it. No percentages.
// test/tutor/hints.test.mjs checks every fact in it, and that it stays the same when the solver's answer is another one.
import { bb } from "./util.js";
import { COMBOS, listed, rank, read, texture } from "./cards.js";
import { isAggro, price } from "./model.js";
import { holding, villainOf } from "./drills.js";
import { modelLimper } from "./tutor-facts.js";
import { and, NUMBERS } from "./multiway-lib.js";
import { told } from "./told.js";

const node = (d) => (d.view && typeof d.view.at === "function" && d.view.reach ? d.view : null);
/** Do the board cards alone make a pair or more? Then what everybody has is left out of "two pair or better". */
export const shares = (board) => new Set(board.map(rank)).size < board.length || texture(board).some((x) => /^(flush|straight) on/.test(x));
/** Does the other player get here with draws that did not come in? Unknown without a solution. */
function missedDraws(d) {
  const v = node(d);
  if (!v || d.board.length < 5) return false;
  const [flop, turn] = [d.board.slice(0, 3), d.board.slice(0, 4)];
  const drew = (c, b) => read(c, b).draws.some((x) => x.k !== "backdoor");
  let [n, all] = [0, 0];
  listed(v.reach[1 - v.player]).forEach(([c, w]) => {
    const cs = COMBOS[c];
    if (cs.some((x) => d.hero.cards.includes(x))) return;
    all += w;
    if (read(cs, d.board).group < 2 && (drew(cs, turn) || drew(cs, flop))) n += w;
  });
  return n > 0.02 * all;
}
const LOOKS = { "flush draw out there": "open to a flush draw", "flush possible": "one where a flush is possible", "four to a flush": "one card from a flush", "one card to a straight": "one card from a straight", "flush on the board": "a flush by itself", "straight on the board": "a straight by itself", "two pair on the board": "one with two pair on it", "three of a kind on the board": "one with three of a kind on it", "four of a kind on the board": "one with four of a kind on it", "full house on the board": "a full house by itself" };

const count = (n) => NUMBERS[n].toLowerCase();
const cost = (d) => `It costs ${bb(Math.min(d.toCall, d.seats[d.hero.seat].stack))} bb to win ${bb(price(d).win)} bb.`;
/** Does a call end all betting? On the river with nobody behind, or when only one player would have chips left. */
const last = (d, behind = 0) => !behind && (d.street === 3 || d.seats.filter((s, i) => !s.folded && (i === d.hero.seat ? s.stack - d.toCall : s.stack) > 0.005).length < 2);

function before(d) {
  const log = d.view?.log || [];
  const me = d.hero.seat;
  const o = villainOf(d);
  const acted = (i) => log.some((l) => l.seat === i);
  const left = d.seats.filter((s, i) => i !== me && !s.folded && !acted(i));
  const ups = log.filter((l) => isAggro(l.a)).length;
  const at = o ? d.seats.findIndex((s) => s.name === o.name) : -1;
  const place = o ? `After the flop you act ${me < at ? "before" : "after"} ${o.name}. ` : "";
  if (!o) return left.length > 1
    ? `${NUMBERS[left.length]} players still have to act behind you. How often does one of them wake up with something better, and how does your hand do when somebody goes on?`
    : `Only ${left[0]?.name || "one player"} is left. How often does a random hand give up here, and how does yours do when it does not?`;
  if (!ups) return `${o.name} only limped. ${modelLimper(d, o.name) ? "What does that say about their hand" : "What kind of hand limps"}, and how would yours do in a bigger pot?`;
  const mine = log.some((l) => l.seat === me && isAggro(l.a));
  if (last(d, left.length)) return `${cost(d)} No more betting can follow. Which hands does ${o.name} put all this in with, and how often does yours win against them?`;
  if (ups > 1) return `${o.name} raised after there was a raise already. ${place}Which hands do that, and how does yours do against them in a big pot?`;
  const who = log.findIndex((l) => l.seat === at && isAggro(l.a));
  const then = d.seats.length - new Set(log.slice(0, who + 1).map((l) => l.seat)).size;
  return `${o.name} raised with ${then ? `${count(then)} player${then > 1 ? "s" : ""} still to act` : "nobody left behind"}. ${mine ? "" : place}Which hands would you raise there, and which of them does yours beat?`;
}

function after(d) {
  const o = villainOf(d);
  const made = read(d.hero.cards, d.board);
  const looks = texture(d.board).filter((x) => x !== "no flush").map((x) => LOOKS[x] || x).join(", ");
  const lead = `The board is ${looks}, and you have ${holding(made)}.`;
  const drawing = d.street < 3 && made.group < 5 && made.draws.some((x) => x.k !== "backdoor");
  const river = d.street === 3;
  const say = (key, l) => `${lead} ${told(d, `hint ${key}`, l)[1]}`;
  if (d.toCall > 0) {
    const raised = d.seats[d.hero.seat].bet > 0.01;
    const did = raised ? "raise" : "bet";
    if (drawing && made.group < 2) return say("draw call", [["hint outs", `${cost(d)} How many cards make your draw, and would you be ahead of everything if one of them comes?`], ["hint paid", `${cost(d)} If your draw comes in, how much more could you win, and if it does not, what will you do on the next street?`]]);
    if (made.group >= 5) return say("strong call", [d.acts.some(isAggro) && ["hint what pays", `What worse hands does ${o.name} ${did} here, and what would they do against a raise?`], ["hint what beats", `Which hands beat yours here, and how many of them would ${o.name} hold?`]]);
    if (made.group < 2) return say("air call", [["hint weaker", `Which hands that ${o.name} ${did}s here can yours beat${river ? ", and how many of them are there" : " now, and what has to come for the rest"}?`]]);
    return say("pair call", [
      ["hint worse better", `Which worse hands${river ? (missedDraws(d) ? " and missed draws" : "") : " and draws"} would ${o.name} ${did} like this, and which better ones?`],
      !last(d) && ["hint next street", `${cost(d)} And if ${o.name} bets again on the next card, will you still like your hand?`],
      last(d) && ["hint be right", `${cost(d)} How often do you have to be right for that, and how often does somebody ${did} worse here?`],
    ]);
  }
  const first = d.seats.some((s, i) => !s.folded && i > d.hero.seat);
  if (drawing && made.group < 2) return say("draw bet", [["hint fold or free", `Which better hands would let go of a bet? And if nobody bets, what does ${first ? "the next card" : "a free card"} do for you?`], ["hint raised off", `Which better hands would let go of a bet, and what happens to your draw if ${o.name} raises?`]]);
  if (made.group >= 4) return say("good bet", [
    ["hint name", `Which worse hands would pay you, and which better ones would never let go?`],
    river ? ["hint river good", `What does ${o.name} still hold here that is worse than yours and would put in more money?`] : ["hint next card", `Which cards on the next street would you not like to see, and which worse hands stay in with you now?`],
  ]);
  if (made.group >= 2) return say("pair bet", [["hint two sides", `If money goes in now, is it from worse hands or from better ones? And how does your hand do if nobody bets?`], ["hint middle", `Which worse hands would pay a bet, which better ones would let go, and are there many of either?`]]);
  return say("air bet", [["hint give up", `Which better hands does ${o.name} hold here that would let go of a bet, and which never would?`], ["hint story", `What would ${o.name} think you hold if you put money in here, and would you really play those hands this way?`]]);
}

/** With three or more players in: what changes is that somebody else is always there. */
export function hintMulti(d) {
  const v = d.multi.node;
  const n = v.live.length - 1;
  const names = and(v.behind.map((q) => v.from.names[q]));
  const made = read(d.hero.cards, d.board);
  const drawing = d.street < 3 && made.group < 5 && made.draws.some((x) => x.k !== "backdoor");
  const lead = `You have ${holding(made)} against ${count(n)} opponent${n === 1 ? "" : "s"}.`;
  const say = (key, l) => `${lead} ${told(d, `hint many ${key}`, l)[1]}`;
  if (d.toCall > 0) {
    const back = v.behind.length ? ` ${names} can still act behind you.` : "";
    if (drawing && made.group < 2) return say("draw call", [["hint many outs", `${cost(d)}${back} How many cards make your draw, and would you then be ahead of everybody?`]]);
    if (made.group >= 5) return say("strong call", [["hint many pay", `Which worse hands are willing to put in more money here, and is there anybody who could have you beat?`]]);
    return say("call", [
      ["hint many somebody", `Somebody bets into ${n > 1 ? "several players" : "you"}.${back} Which hands bet like that, and which of them do you beat?`],
      n > 1 && ["hint many all", `${cost(d)}${back} You have to beat every one of them. How often is that so?`],
    ]);
  }
  const all = n === 1 ? "that player" : n === 2 ? "both of them" : `all ${count(n)} of them`;
  if (made.group >= 4) return say("good bet", [["hint many worse", `Which worse hands would pay you, and how often does ${n > 1 ? "one of them" : "that player"} hold something better?`]]);
  if (made.group >= 2) return say("pair bet", [["hint many pair", `How often does nobody hold a better pair, and which worse hands would pay a bet?`], ["hint many stay", `Who would still be in after a bet, and would you want to be in a big pot with them?`]]);
  // Somebody who is all-in cannot be made to fold.
  if (v.live.some((q) => q !== v.p && v.stacks[q] <= 0.005)) return say("air allin", [["hint many allin", "Somebody is all-in already and cannot fold. How often does your hand win against what they hold?"]]);
  return say("air bet", [["hint many fold", `For a bluff to work, ${all} would have to give up. How likely is that on this board?`], drawing && ["hint many draw", `Would ${all} let go of a bet? And if somebody does not, how good is your draw?`]]);
}

export function hint(d) {
  if (d.multi) return d.multi.hint();
  return d.street ? after(d) : before(d);
}
