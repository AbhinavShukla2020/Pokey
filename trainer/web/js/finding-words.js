// A finding of leaks.js in plain words: what goes wrong at the table, and why that costs money. Only words: what is found, and how
// sure that is, is decided in patterns.js and crowd.js. The exact counts stand in `detail` and, short, in `figure`.
//
// `what` has to be true of every finding with that id, proven or not: it names the kind of mistake and never how often it happens.
// `why` is general advice about the game, not something measured on the player.
import { kindOf } from "./model.js";
import { finding, traps } from "./patterns.js";

const ON = { flop: " on the flop", turn: " on the turn", river: " on the river" };

/** After the flop, by what was done. `at` is "", " on the flop" and so on; `river` says there is no card to come. */
const POST = {
  "facing-fold": (at, river) => [`You let go of hands${at} that are good enough to call a bet.`, `The other player then wins the pot without having to show anything. ${river ? "The pot is at its biggest here, so a wrong fold gives up the most." : "If a bet is all it takes, they can bet any hand at you."}`],
  "facing-call": (at, river) => [`You pay off bets${at} with hands that should be folded.`, river ? "There is no card left to save you. If your hand beats only a bluff, you lose the call every time they have it." : "You lose the call, and often a second and bigger one on the next street, with a hand that was behind all along."],
  "facing-raise": (at) => [`You raise bets${at} with hands that would do better by calling or folding.`, "Mostly the hands that beat you stay in. You end up in a bigger pot with the worse hand."],
  "first-check": (at, river) => [`You check hands${at} that should bet.`, river ? "It is your last chance to be paid by a worse hand, or to make a better one fold." : "Worse hands get to see the next card for free, and better ones are never asked to fold."],
  "first-raise": (at) => [`You bet hands${at} that should check.`, "The hands you beat fold and the ones that beat you call. So the bet wins little when it works and loses a whole bet when it does not."],
};
/** Before the flop, by situation and what was done: what goes wrong, then why it costs. */
const PRE = {
  "pre-fold": ["You fold hands before the flop that are worth playing.", "One such fold costs little, but you are dealt these hands every few minutes, so it adds up."],
  "pre-call": ["You call before the flop with hands that should raise or fold.", "You pay to see a flop that mostly misses you, and you have not shown any strength that would let you win without hitting."],
  "pre-raise": ["You raise before the flop with hands that should call or fold.", "Good hands stay in and the rest fold, so you have built a pot mostly against hands that beat you."],
  "pre-blinds-fold": ["You give up hands in the blinds that are worth playing against a raise.", "Part of the price is already in the middle. The rest is cheap for what you can win, and folding leaves your blind behind."],
  "pre-blinds-call": ["You call raises from the blinds with hands that should be folded.", "It looks cheap, but you mostly have to act first on every street. A weak hand from there seldom wins back what it cost to see the flop."],
  "pre-blinds-raise": ["You raise again from the blinds with hands that should call or fold.", "You make the pot big and then mostly have to act first in it. The hands that go on against you are the good ones."],
  "pre-open-fold": ["You fold hands that are good enough to open.", "A raise can win the blinds at once, and when it is called you are the one with the lead. A fold wins neither."],
  "pre-open-call": ["You limp in when nobody has opened.", "A limp never wins the blinds at once. It lets everybody see a flop for little, and nobody has to believe you have a hand."],
  "pre-open-raise": ["You open hands that are too weak for your seat.", "Everybody still to act can have a real hand. The more of them there are, the more often you put in a raise and have to give it up."],
  "pre-vs-open-fold": ["You fold hands against a raise that are good enough to go on.", "You leave a pot that you could have won often enough to pay for the price."],
  "pre-vs-open-call": ["You call raises with hands that should be folded or raised again.", "Players behind you can still raise and push you out. When they do not, a weak hand often makes only the second-best pair."],
  "pre-vs-open-raise": ["You raise again with hands that should call or fold.", "The hands that go on against a second raise are strong ones, and the pot is already big when you meet them."],
  "pre-vs-3bet-fold": ["You fold hands to a second raise that are good enough to go on.", "You leave behind what you have already put in. If a second raise is all it takes, they can do it with any hand."],
  "pre-vs-3bet-call": ["You call a second raise with hands that should be let go or raised again.", "The pot is big before the flop comes and the other player mostly has a good hand. Being a little behind gets expensive there."],
  "pre-vs-3bet-raise": ["You put in one more raise with hands that should call or fold.", "By now nearly all your chips are at stake, and the hands that go on are the very best ones."],
  "pre-limpers-fold": ["You fold hands against limpers that are worth playing.", "There is money in the middle already, and nobody has shown a strong hand yet."],
  "pre-limpers-call": ["You come along behind limpers with hands that should raise, or be folded.", "You see a flop against many players and nobody has a reason to fold to you. A raise makes them pay or leave."],
  "pre-limpers-raise": ["You raise limpers with hands that are too weak for it.", "Limpers who have put money in often call. Then you are in a bigger pot with a hand that needed them to fold."],
};
const OWN = {
  "facing-fold-small": ["You fold to small bets with hands that should stay in.", "A small bet is cheap to look at: you can lose most of the time and still come out ahead. A fold saves a little and gives up the whole pot."],
  "bluff-check": ["When you miss and nobody has bet, you check hands that should bluff.", "A missed hand seldom wins when the cards are shown, so a bet is often its only way to the pot. And if you bet only good hands, the others learn to fold to you."],
  "value-check": ["You check good hands when a worse one could pay you.", "A good hand earns its money from worse hands that call. If you check, it wins only what is in the middle already."],
  "multi-pair": ["With one pair against several players you put in more money than the hand is worth.", "With more players in, somebody has two pair or better more often. The bigger you make the pot, the more often it goes to them."],
  "multi-fold": ["You fold hands that should go on when several players are in.", "More players have paid into the pot, and your call costs the same. So you may lose more often and still come out ahead."],
  "multi-bluff": ["You bluff into several players with hands that should check.", "A bluff only works when everybody folds. Each player more is one more who can have something."],
  "sizing-small": ["When you bet, you pick a size that is too small for the hand.", "Worse hands would have paid you more, and hands that can still beat you get to try for little."],
  "sizing-big": ["When you bet, you pick a size that is too big for the spot.", "The worse hands you wanted a call from fold. Mostly the ones that beat you are left to pay."],
};
/** Mistakes of every kind that pile up in one place. */
const AREA = {
  "3bet": ["3-bet pots", "The pot is big before the flop comes, so every mistake in it costs more."], "4bet": ["4-bet pots", "Most of your chips are at stake before the flop comes, so every mistake costs a lot."],
  limped: ["limped pots", "Nobody has said much about their hand, so it is easy to think a small pair is good."], multi: ["pots with three or more players", "What works against one player often fails against three, and it takes only one of them to have a hand."],
  "flop-facing": ["bets on the flop", "A wrong call here drags a losing hand to the turn and river, where the bets are bigger."], "flop-first": ["flops where nobody has bet yet", "What you do here decides how big the pot gets on every later street."],
  "turn-facing": ["bets on the turn", "The bets get big here, and one more may come on the river."], "turn-first": ["turns where nobody has bet yet", "This is where a hand goes on or gives up, and a wrong choice carries into the biggest bets."],
  "river-facing": ["bets on the river", "The pot is at its biggest and no card can put a mistake right."], "river-first": ["rivers where nobody has bet yet", "It is the last chance to get paid or to make somebody fold."],
  "pre-open": ["opening the pot", "You are asked this in nearly every round, so small mistakes add up."], "pre-blinds": ["the blinds against a raise", "You are in the blinds twice a round with money already in, so small mistakes add up."],
  "pre-vs-open": ["spots where somebody has raised before you", "A hand that starts out second best tends to cost more on every street after."], "pre-vs-3bet": ["spots where a second raise comes", "The pot is big already, so a wrong choice costs more than elsewhere before the flop."],
  "pre-limpers": ["spots behind limpers", "They come up a lot in live games, so small mistakes add up."],
};

/** Why such a raise costs, where one other play was right in all the hands: against a fold it is no fault of the raise that worse hands fold, for then it wins the pot. Nor is it before the river, where they still have cards to come. */
const RAISED = {
  call: "The hands you beat fold and the ones that beat you stay in. You end up in a bigger pot with the worse hand.",
  fold: "Mostly the hands that beat you stay in, and the others do not fold often enough to make up for that.",
};
/** What was right in all of these answers, "fold" or "call", or "" where it differs or there are none. */
function rightIn(hands) {
  const all = new Set(hands.map((h) => {
    const by = Array.isArray(h.e) && h.e.length === h.x.length && h.e.every((v) => typeof v === "number") ? h.e : h.f;
    return kindOf(h.x[by.indexOf(Math.max(...by))]);
  }));
  return all.size === 1 ? [...all][0] : "";
}
/** {what, why} of a finding by its id, or null for one that is not known here. `hands`: the answers it rests on, where they are at hand, so that the reason fits all of them. */
export function plainly(id, hands = []) {
  const crowd = /^crowd-(facing|first)-(fold|check|call|raise)(?:-(flop|turn|river))?$/.exec(id);
  const post = crowd || /^(facing|first)-(fold|check|call|raise)(?:-(flop|turn|river))?$/.exec(id);
  if (post) {
    const make = POST[`${post[1]}-${post[2]}`];
    if (!make) return null;
    const [what, why] = make(ON[post[3]] || "", post[3] === "river");
    return { what: crowd ? `With three or more players in, ${what[0].toLowerCase()}${what.slice(1, -1)}, and more so than against one player.` : what, why: crowd ? CROWD[`${post[1]}-${post[2]}`] : (post[1] === "facing" && post[2] === "raise" && (post[3] === "river" || rightIn(hands) === "fold") && RAISED[rightIn(hands)]) || why };
  }
  if (id.startsWith("area-")) {
    const x = AREA[id.slice(5)];
    return x ? { what: `More goes wrong for you in ${x[0]} than elsewhere, and in more than one way.`, why: x[1] } : null;
  }
  const x = OWN[id] || PRE[id];
  return x ? { what: x[0], why: x[1] } : null;
}
const CROWD = {
  "facing-fold": OWN["multi-fold"][1],
  "facing-call": "A bet into several players is mostly a real hand, and somebody behind you can still raise.",
  "facing-raise": "A bet into several players is mostly a real hand, so the ones that stay in after your raise tend to beat you.",
  "first-check": "There are more players who could pay you, and more who see a free card if you do not bet.",
  "first-raise": "Everybody has to fold for a bluff to work, and with more players in somebody mostly has something.",
};

/** The player's own latest answers that went wrong in the way a finding is about, dearest first. all: flattened answers, oldest first. */
export function examples(id, all, most = 30) {
  const x = finding(id);
  if (!x) return [];
  const own = all.slice(-900).filter((h) => h.lost > 0 && x.has(h) && traps(h).some((t) => t.fell && x.kinds.includes(t.kind)));
  return own.slice(-most).sort((a, b) => (b.l || 0) - (a.l || 0) || b.lost - a.lost || b.t - a.t);
}
