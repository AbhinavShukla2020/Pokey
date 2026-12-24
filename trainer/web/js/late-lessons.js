// Six short lessons on the turn and the river, in the form of lessons.js, which adds them to the course. Each has one rule that was
// measured first on at least thirty solved turns or rivers (trainer/late-measure.mjs, data/late-rules.json), and its questions come
// from pots that are solved when they are asked (late.js), so that they do not run out.
const QUIET = "The measured spots and the questions are raised pots at 100 bb: BTN, CO, HJ or UTG opened and BB called. Both checked the flop.";
const POTS = "The measured spots and the questions are raised pots at 100 bb: BTN, CO, HJ or UTG opened and BB called. The flop was bet and called.";

export const LATE_LESSONS = [
  {
    id: "turncard", name: "Which turn cards to bet again", sum: "A high card is worth a second bluff",
    can: "Tell from the turn card whether to bluff again or give up",
    prove: [{ late: { from: "bet", at: "bet" } }],
    drills: ["turn-barrel"], game: "outs",
    body: [
      "You raised, bet the flop and were called. You still have nothing: no pair and no draw. Look at the turn card. If it is higher than every card on the flop, mostly bet again. If it is not, mostly give up.",
      { live: "measured", rule: "turncard", short: ["Higher", "Lower", "Pair or suit"], intro: "The turn card is higher than the flop, lower, or it pairs the flop or is the third of a suit. Who bets again:", held: [["On higher cards, nothing bets at least half the time", "higher card: nothing bets at least half"], ["On the others, nothing bets less than half the time", "other cards: nothing bets less than half"]] },
      { h: "Why the high card" },
      "On most flops the raiser holds that card more often than the big blind does. And every pair that called the flop now has one more card above it.",
      { live: "rows", rows: [["King", "late", "Qh8h3c", "high"], ["Five", "late", "Qh8h3c", "low"], ["Another eight", "late", "Qh8h3c", "pair"]], intro: "BTN bet a third of the pot on the flop, BB called and checks. One flop, three turns:" },
      { h: "With something in your hand" },
      "Two pair or better mostly bets again on any card. Draws bet more often than hands with nothing, because they can still win when somebody calls. A strong top pair bets on most high cards and slows down when the turn pairs the flop or is the third of a suit.",
      { live: "sort", spot: "late", board: "Qh8h3c", node: "low", intro: "Your small flop bet was called and the turn is low. Bet or check?" },
    ],
    checks: [
      { q: "You raised and bet 9 6 2, and BB called. The turn is a king. You have no pair and no draw. What is mostly right?", a: ["Bet again", "Give up"], ok: 0, why: "The king is higher than the flop. On such turns the solver bets most of its hands with nothing." },
      { q: "The same flop, but the turn is another six. You still have nothing. What is mostly right?", a: ["Bet again", "Give up"], ok: 1, why: "The card is not higher than the flop. On such turns most hands with nothing check." },
      { q: "You bet the full pot on the turn with nothing. How often must it work?", a: ["33%", "50%", "67%"], ok: 1, why: "Bet / (pot + bet) = 1 / 2 = 50%." },
    ],
    facts: ["The rule of this lesson: after a flop bet and a call, hands with no pair and no draw mostly bet a turn card that is higher than the flop and mostly check any other.", POTS],
  },
  {
    id: "secondbet", name: "Which hands call a second bet", sum: "The pair and the size of the bet",
    can: "Sort your pairs and draws against a turn bet of any size",
    prove: [{ late: { from: "bet", at: "face", hands: "middling" } }],
    drills: ["turn-defence"], game: "odds",
    body: [
      "You called the flop and they bet again. Two things decide: which pair you have, and how big the bet is. Low pairs mostly fold, even to half the pot. A strong top pair nearly always goes on up to the full pot. Even against one and a half times the pot it goes on more often than it folds.",
      { live: "measured", rule: "secondbet", does: "folds", short: ["Half the pot", "The pot", "1.5 pots"], intro: "BB called the flop and faces a second bet. Who folds:", held: [["Low pairs fold more than half the time, at any size", "low pairs fold more than half, any size"], ["Strong top pairs go on at least half the time, up to the pot", "strong top pair goes on at least half, up to the pot"], ["The same against 1.5 pots", "strong top pair goes on at least half against 1.5 pots"], ["Second pair goes on more than half the time against half the pot", "second pair goes on more than half against half the pot"], ["Second pair folds more than half the time to 1.5 pots", "second pair folds more than half against 1.5 pots"]] },
      { h: "Second pair watches the size" },
      "In between stands second pair. Against half the pot it calls more often than it folds. Against one and a half times the pot it mostly folds. Against the full pot it is close: it folds more than half the time on about half of our spots.",
      { live: "holds", does: "folds", spot: "late", board: "Ks7s4d", nodes: [["Half", "second-50"], ["Pot", "second-100"], ["1.5 pots", "second-150"]], hands: [["KdJs", "Strong top pair"], ["Qc7c", "Second pair"], ["5h5c", "Low pair"], ["AcTs", "Ace high"]], intro: "One turn, three sizes. BB called the flop. How often each hand folds:" },
      { h: "Draws have one card left" },
      "Nine outs come in about 20% of the time, four outs about 9%. Half the pot asks for 25%, the full pot for 33%. So gutshots mostly fold to any second bet. A flush draw mostly calls half the pot, and against one and a half times the pot it folds more often than it calls.",
      { live: "sort", spot: "late", board: "Ks7s4d", node: "second-100", intro: "You called a small bet on the flop. BTN now bets the pot:" },
    ],
    checks: [
      { q: "You called the flop with bottom pair and no draw. They bet half the pot on the turn. What is mostly right?", a: ["Call, it is only half the pot", "Fold"], ok: 1, why: "Low pairs mostly fold to a second bet, even a small one." },
      { q: "You have second pair. Which second bet do you call more often than you fold?", a: ["Half the pot", "One and a half times the pot", "Both"], ok: 0, why: "Second pair calls half the pot more often than it folds. To one and a half times the pot it mostly folds." },
      { q: "They bet 6 into 12 on the turn. How much equity does a call need?", a: ["25%", "33%", "50%"], ok: 0, why: "6 / (12 + 6 + 6) = 25%." },
    ],
    facts: ["The rule of this lesson: against a second bet low pairs mostly fold at any size, a strong top pair nearly always goes on up to the pot and more often than not beyond it, and second pair calls half the pot more often than not, is close against the pot, and mostly folds to one and a half times the pot.", POTS],
  },
  {
    id: "checkedflop", name: "Who bets after a checked flop", sum: "Draws bet, middling pairs wait",
    can: "Pick your bets on the turn when nobody bet the flop",
    prove: [{ late: { from: "quiet", at: "first" } }, { late: { from: "quiet", at: "bet" } }, { late: { from: "quiet", at: "probe", hands: "middling" } }],
    drills: ["turn-probe"], game: "outs",
    body: [
      "Both checked the flop, and the turn comes. The big blind acts first. Flush draws mostly bet now. Second pair and a top pair with a weaker kicker mostly check. The strong hands do some of each.",
      { live: "measured", rule: "checkedflop", short: ["Big blind first", "Raiser after a check"], intro: "Nobody bet the flop. Who bets the turn:", held: [["Big blind: flush draws bet at least half the time", "big blind first: flush draws bet at least half"], ["Big blind: second pair checks more than half the time", "big blind first: second pair checks more than half"], ["Raiser: second pair checks more than half the time", "raiser: second pair checks more than half"]] },
      { h: "When the big blind checks again" },
      "Now the raiser bets two pair or better on nearly every turn, and mostly a strong top pair and a flush draw as well. With nothing the raiser bluffs more often than the big blind did. Second pair still mostly checks.",
      { live: "sort", spot: "late", board: "KcJc5d", node: "quiet-late", intro: "You opened the button. Both checked the flop, and BB checks the turn as well:" },
      { h: "Why the middle waits" },
      "When the raiser bets, hands with nothing mostly fold and strong top pairs mostly stay. So a middling pair that bets drives out much of what it beats. A check often gets it to a cheap showdown. A flush draw is different: it can win at once, or come in later.",
      { live: "sort", spot: "late", board: "KcJc5d", node: "quiet-first", intro: "You called from BB, and both checked the flop. You act first:" },
      { h: "Waiting is not folding" },
      "Say the big blind bets and you hold second pair. Against half the pot it mostly calls. That is more often than against a second bet, because here nobody has bet before. Against one and a half times the pot it folds more often than it calls. Hands with nothing mostly fold to half the pot already.",
      { live: "measured", rule: "checkedflop", part: "facing", does: "folds", short: ["Half the pot", "The pot", "1.5 pots"], intro: "The raiser checked the flop, and BB bets the turn. Who folds:", held: [["Second pair goes on more than half the time against half the pot", "second pair goes on more than half against half the pot"], ["Second pair folds more than half the time to 1.5 pots", "second pair folds more than half against 1.5 pots"]] },
    ],
    checks: [
      { q: "You called from the big blind and both checked the flop. The turn gives you second pair and no draw. What is mostly right?", a: ["Bet", "Check"], ok: 1, why: "Second pair mostly checks. It can still call a bet of half the pot." },
      { q: "The same turn, but you hold a flush draw without a pair. What is mostly right?", a: ["Bet", "Check"], ok: 0, why: "Flush draws mostly bet here. They win at once when everybody folds, and they can still come in." },
      { q: "You checked the flop with second pair, and the big blind bets 5 into 10 on the turn. What is mostly right?", a: ["Call", "Fold"], ok: 0, why: "Second pair mostly calls half the pot here. You need 5 / (10 + 5 + 5) = 25%." },
    ],
    facts: ["The rule of this lesson: after a checked flop flush draws mostly bet the turn, and second pair and weaker top pairs mostly check, for both players.", QUIET],
  },
  {
    id: "thinriver", name: "Thin bets on the river", sum: "How much have they called already?",
    can: "Decide how weak a pair can still bet the river for value",
    prove: [{ late: { from: "bet quiet", at: "bet", hands: "value" } }, { late: { from: "bet bet", at: "bet", hands: "value" } }],
    drills: ["river-bet"], game: "bets",
    body: [
      "How weak a pair can you still bet for value? Ask how much they have called already. If you both checked the turn, top pair mostly bets the river. After they have called two bets, the same top pair checks much more often, and second pair mostly checks.",
      { live: "measured", rule: "thin", short: ["Turn checked", "Two calls"], intro: "BB checks the river. The same flops, turns and rivers after a checked turn and after two calls. Who bets:", held: [["Strong top pair bets as often or more after a checked turn", "strong top pair bets as often or more after a checked turn, same cards"], ["Second pair mostly does too", "second pair, the same"], ["After a checked turn, one pair bets smaller than better hands", "after a checked turn pairs bet smaller than better hands"]] },
      { h: "Why the turn matters" },
      "A second call throws out weak hands. After it fewer worse hands are left to pay you. When the turn was checked, most of them are still there.",
      { live: "holds", does: "bets", spot: "late", board: "9c4c2d", nodes: [["Turn checked", "one"], ["Two calls", "two"]], hands: [["Ac7s", "Two pair"], ["Ac8d", "Top pair"], ["JdJc", "Jacks under the ace"], ["Kh9s", "Second pair"]], intro: "The same river after a checked turn and after a call of one and a half times the pot. How often each hand bets:" },
      { h: "Thin means small" },
      "After a checked turn, one pair mostly bets smaller than the better hands do. The worse hands that should call can pay a small bet, not a large one. The low pairs that bet after two calls are something else: they are bluffs, since they nearly always lose when somebody calls.",
      { live: "sort", spot: "late", board: "9c4c2d", node: "one", intro: "You bet the flop, both checked the turn, and BB checks the river:" },
    ],
    checks: [
      { q: "You bet the flop with top pair, both checked the turn, and BB checks the river. What is mostly right?", a: ["Bet for value", "Check, it is only one pair"], ok: 0, why: "BB has called only one bet, so many worse hands are left that can call." },
      { q: "BB called a flop bet and a big turn bet, and checks the river. You have second pair. What is mostly right?", a: ["Bet for value", "Check"], ok: 1, why: "The second call threw out most hands you beat. Second pair mostly checks and hopes to win at showdown." },
      { q: "You bet the river for value. When called you win 45 times in 100. Nobody ever raises. Is the bet better than a check in position?", a: ["Yes", "No"], ok: 1, why: "When called you need to win more than half the time, and 45 of 100 is less than that." },
    ],
    facts: ["The rule of this lesson: with one pair, bet the river more often when the turn was checked than when two bets were called, and bet smaller than with better hands.", "In the solved spots the second bet is the size the solver uses most, often one and a half times the pot.", POTS],
  },
  {
    id: "betterbluff", name: "The better of two bluffs", sum: "Take away the hands that call",
    can: "Pick the better bluff from hands that all missed",
    prove: [{ late: { from: "bet bet", at: "two" } }, { late: { from: "bet quiet", at: "two" } }],
    drills: ["river-bet"], game: "combos",
    body: [
      "On the river many of your hands have nothing, and you cannot bluff with all of them. Look at the two cards you hold: your opponent cannot have them. A good bluff holds cards that are missing from the hands that would call.",
      { live: "measured", rule: "betterbluff", short: ["Two calls", "Turn checked"], intro: "All hands with nothing on a river, sorted by how many callers they take away. How often the first and the last third bluff:", held: [["The third that takes most callers away bluffs more", "the third that takes most calls away bluffs more than the other end"]] },
      { h: "A few points decide" },
      "The share that calls moves by only a few points from hand to hand. That is enough, because a bluff on the river is close to break even to begin with. Name two or three hands that will call, and see whether you hold a card from them.",
      { live: "airs", first: ["BTN", "Ks7s4d2c", "bet bet", "9d"], intro: "Five hands with nothing. How often BB goes on against each, and how often it bluffs:" },
      { h: "When a flush is possible" },
      "With three cards of a suit on the board, holding exactly one of that suit mostly makes the better bluff. Flushes call, and you hold a card from them.",
      { live: "airs", first: ["BTN", "Qh8h3c5s", "bet bet", "2h"], intro: "Three hearts on the board. Look for the hands with one heart:" },
      "Two ideas that sound good did not hold on our rivers: a ten or higher did not make a better bluff, and neither did a straight draw that missed.",
    ],
    checks: [
      { q: "You have nothing on the river. What makes your hand a good bluff?", a: ["It holds cards from hands that would call", "It holds cards from hands that would fold"], ok: 0, why: "What you hold they cannot have. Fewer callers mean more folds." },
      { q: "The board is K 9 4 6 2 with three hearts. Both hands missed. Which is usually the better bluff?", a: ["One with a single heart", "One without a heart"], ok: 0, why: "Flushes call a bet, and your heart makes them rarer." },
      { q: "You bluff the full pot. How often must they fold?", a: ["33%", "50%", "67%"], ok: 1, why: "Bet / (pot + bet) = 1 / 2 = 50%." },
    ],
    facts: ["The rule of this lesson: among hands with nothing, those that take more calling hands away bluff more often.", "Tested and dropped: a ten or higher, or a missed straight draw, did not make a better river bluff on most of the solved rivers.", POTS],
  },
  {
    id: "rivercall", name: "Calling the river by the price", sum: "How many hands to keep, and which",
    can: "Answer a river bet of any size, one pair at a time",
    prove: [{ late: { from: "bet bet", at: "face", hands: "catchers" } }, { late: { from: "bet quiet", at: "face", hands: "catchers" } }],
    drills: ["river-call"], game: "odds",
    body: [
      "The size of a river bet says how many of your hands to fold: about bet / (pot + bet). That is 25% against a third of the pot, 43% against three quarters and 57% against 1.3 times the pot. Your better pairs are the ones you keep.",
      { live: "measured", rule: "rivercall", does: "folds", short: ["A third", "Three quarters", "1.3 times"], intro: "BB checks the river and faces a bet. Who folds:", held: [["All hands together: within 8 points of the sum", "all in all folds bet / (pot + bet), to within 8 points"], ["Strong top pair folds no more than second pair", "strong top pair goes on more often than second pair"]] },
      { h: "What did they bet before?" },
      "Then ask what they can have. Someone who checked the turn has fewer strong hands than someone who bets for the third time. So the same pair calls more often after a checked turn.",
      { live: "measured", rule: "rivercall", part: "lines", does: "folds", short: ["Turn checked", "Third bet"], intro: "A bet of about three quarters of the pot. Who folds:", held: [["Second pair folds no more after a checked turn, same cards and size", "second pair folds less when the turn was checked, same cards and size"]] },
      { h: "One river, three sizes" },
      "Watch the weak pairs. The best hands stay at any size. The price moves the pairs most.",
      { live: "rows", count: "f", mdf: true, rows: [["A third", "late", "Ks7s4d", "easy-33"], ["Three quarters", "late", "Ks7s4d", "easy-75"], ["1.3 times", "late", "Ks7s4d", "easy-130"]], intro: "The flop was bet and called, both checked the turn. BTN bets the river:" },
      { h: "Call or fold?" },
      "Price first, then your pair, then what they did on the turn.",
      { live: "sort", spot: "late", board: "Ks7s4d", node: "easy-75", intro: "BTN bet the flop, checked the turn and now bets three quarters of the pot:" },
    ],
    checks: [
      { q: "They bet 10 into 10 on the river. About how much of your range can you fold?", a: ["33%", "50%", "67%"], ok: 1, why: "Bet / (pot + bet) = 10 / 20 = 50%." },
      { q: "You have second pair and face three quarters of the pot. When do you call more often?", a: ["When they checked the turn", "When this is their third bet"], ok: 0, why: "After a checked turn they have fewer strong hands." },
      { q: "They bet 9 into 12. How often must your call win?", a: ["30%", "43%", "57%"], ok: 0, why: "9 / (12 + 9 + 9) = 30%." },
    ],
    facts: ["The rule of this lesson: against a river bet fold about bet / (pot + bet) of all hands, a little more in our solutions, and keep the better pairs. The same pair calls more often after a checked turn.", POTS],
  },
];

const face = (x, y, on, w = 7.6) => `<rect x="${x}" y="${y}" width="${w}" height="${w * 1.4}" rx="1.6" class="${on ? "ar-face" : "ar-dim"}"/>`;
const bar = (x, h, on) => `<rect x="${x}" y="${46 - h}" width="9" height="${h}" rx="1.5" class="${on}"/>`;
/** Pictures for the course, 64 by 64, in the classes of learn.css. */
export const LATE_ART = {
  turncard: [11, 21, 31].map((x) => face(x, 32, 0)).join("") + face(43, 17, 1, 10),
  secondbet: '<path d="M14 46h36" class="ar-line"/>' + bar(16, 9, "ar-face") + bar(28, 17, "ar-face") + bar(40, 27, "ar-red"),
  checkedflop: face(16, 20, 0, 12) + face(36, 20, 0, 12) + '<path d="M18 46h8M38 46h8" class="ar-line fat"/>',
  thinriver: '<rect x="14" y="20" width="36" height="7" rx="2" class="ar-dim"/><rect x="14" y="30" width="20" height="7" rx="2" class="ar-face"/><rect x="14" y="40" width="9" height="7" rx="2" class="ar-red"/>',
  betterbluff: face(16, 24, 1, 12) + face(36, 24, 0, 12) + '<path d="M18 48h8" class="ar-line fat"/>',
  rivercall: '<circle cx="32" cy="32" r="14" class="ar-dim"/><path d="M32 32V18A14 14 0 0 1 32 46z" class="ar-face"/>',
};
