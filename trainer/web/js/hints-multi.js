// The hint before an answer with three or more players in: see hints.js, whose rules hold here too.
// On its own because multiway.js needs it, and must load without drills.js.
import { bb } from "./util.js";
import { read } from "./cards.js";
import { price } from "./model.js";
import { and, holding, NUMBERS } from "./multiway-lib.js";
import { told } from "./told.js";

const count = (n) => NUMBERS[n].toLowerCase();
export const cost = (d) => `It costs ${bb(Math.min(d.toCall, d.seats[d.hero.seat].stack))} bb to win ${bb(price(d).win)} bb.`;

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
