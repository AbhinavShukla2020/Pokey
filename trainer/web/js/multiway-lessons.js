// Four short lessons on pots with several players, in the form of lessons.js, which adds them to the course.
// The text says what to look for; every figure from the solver is drawn by multiway-live.js from the stored pots.
const THREE = { match: "btn-sb-bb", seat: "BTN" };
const FACTS = ["The multiway figures in this lesson come from stored solutions of BTN raising and both blinds calling, set beside BTN against BB alone on the same flops.", "With three or more players no solver can promise a perfect answer; each solution states how much one player could still gain."];

export const MULTI_LESSONS = [
  {
    id: "multi-bluff", name: "Bluff less in a crowd", sum: "Every extra player is one more who has to fold", can: "Pick the bluffs that still work against two or three players", prove: [{ multi: { facing: "check" } }], drills: ["mw-bet"],
    body: [
      "A bluff wins only when everybody folds. Against one opponent you need one fold. Against two you need both, and a third makes it harder again.",
      { live: "crowd" },
      { h: "The same hand, one more opponent" },
      "BTN raises before the flop. Once BB calls alone, once both blinds call. The board is the same and everybody has checked to BTN. Pick a flop and compare.",
      { live: "mwBet", ...THREE },
      "Look at the hands with nothing. A weak hand gives up little by checking, and it may still improve for free.",
      { h: "Which bluffs are left" },
      "General advice: when you do bluff, prefer a hand that can still win after a call. A strong draw can, a hand with no pair and no draw mostly has the folds.",
      { live: "mwKinds", ...THREE, only: ["draw", "air"] },
      "Compare the two rows on each flop. A draw also does well with a free card, so on a board with many draws it may check more often than a hand with nothing.",
    ],
    checks: [
      { q: "Two opponents each fold 60% of the time. How often does a bluff win at once?", a: ["60%", "36%", "30%"], ok: 1, why: "Both have to fold: 0.6 x 0.6 = 36%." },
      { q: "You want to bluff into three players. Which hand is the best one for it?", a: ["A draw to the best flush", "A small pair", "Two low cards that missed"], ok: 0, why: "General advice, not a figure from these solutions: it can be called and still win. A small pair often gets called by better, and two low cards have nothing but the folds." },
      { q: "You bet half the pot as a pure bluff into two opponents. How often must both fold for it to pay?", a: ["25%", "33%", "50%"], ok: 1, why: "You risk 0.5 to win 1, so it has to work 0.5 / 1.5 = 33% of the time. For that each of two independent opponents has to fold about 58% of the time, where one alone would need only 33%." },
    ],
    facts: ["The chance that independent opponents all fold is the product of their fold chances.", ...FACTS],
  },
  {
    id: "multi-value", name: "What counts as a value hand", sum: "The bar moves up with every player", can: "Tell a value bet from a check when several players can call", prove: [{ multi: { facing: "check", kinds: ["strong", "top", "pair"] } }], drills: ["mw-bet", "mw-limp"],
    body: [
      "A bet for value wants to be called by worse hands more often than by better ones. With more players in the pot it becomes more likely that one of them has the better hand.",
      { live: "mwKinds", ...THREE, only: ["strong", "top", "pair"] },
      "Compare the first column of each half. The hands are the same, but there is one more player to beat.",
      { h: "One pair is not a monster" },
      "Against one opponent an equal share of the pot is 50%. Against two it is 33%, against three 25%. So a hand that wins 45% of the time is behind its share in a pot for two and well ahead of it in a pot for three. It is still worth a bet at times, but it is no longer sure to be best.",
      { h: "What to do about it" },
      "Bet your strong hands: there are more players to pay you. With a middling pair, think about checking, because the hands that call into a crowd are better ones. And when someone raises a bet that several players could have called, believe it more than you would heads-up. That last point is general advice, not a figure from these solutions.",
    ],
    checks: [
      { q: "Four players see the flop. What is an equal share of the pot?", a: ["50%", "33%", "25%"], ok: 2, why: "One pot split four ways is 25% each." },
      { q: "Your hand wins 40% of the time against two opponents together. Is that above your share?", a: ["Yes", "No"], ok: 0, why: "An equal share for three players is 33%. It is ahead of that, even though it loses more often than it wins." },
      { q: "BTN raised and both blinds called. Everybody checked the flop, K\u2666 8\u2663 5\u2665, and the 2\u2660 on the turn. The river is the T\u2665: the blinds check, BTN bets three quarters of the pot and BB has not acted yet. You are in SB with a middling pair. What does the solver do?", solver: { multi: { match: "btn-sb-bb", flop: "Kd8c5h", seat: "SB", facing: "BTN", street: 2 }, hand: "9c9d" } },
    ],
    facts: ["An equal share of the pot is 1 divided by the number of players.", ...FACTS],
  },
  {
    id: "multi-order", name: "Players behind you", sum: "Why the first to face a bet needs more", can: "Count who can still act before you call", prove: [{ multi: { facing: "bet" } }, { multi: { facing: "crowd" } }], drills: ["mw-face"],
    body: [
      "When a bet comes and somebody still has to act behind you, a call does not buy you the next card. The player behind can raise and take your chance away, or call with a better hand.",
      { live: "mwOrder", ...THREE },
      "The last player sees what everybody did and gets exactly the price on offer.",
      { h: "Count before you call" },
      "Before looking at your outs, count two things: who is still to act, and who has already called. A player behind makes a thin call worse. A player who has called makes the pot bigger, but may hold some of your outs or a better draw.",
      { h: "Position counts double" },
      "The first to act after the flop has everybody behind, on every street to come. That is why hands without a good pair do so badly from the small blind: in our solved pots with both blinds they win far less than their share of the cards.",
    ],
    checks: [
      { q: "BTN bets, SB is next and BB is still to act. Who can call with the weaker hand, other things equal?", a: ["SB, who acts first", "BB, once SB has folded"], ok: 1, why: "BB closes the betting. Nobody can raise behind, so the price is the price." },
      { q: "There are 9 bb in the pot after a bet of 3 bb and one call of 3 bb. You must call 3. How much equity does the call need if nobody can raise?", a: ["25%", "33%", "20%"], ok: 0, why: "3 / (9 + 3) = 25%." },
      { q: "BTN bets, BB has not acted yet and you are in SB. What can go wrong when you call that could not if BB had folded already?", a: ["BB can raise, and you may have to fold after paying", "BTN can raise again after your call", "Nothing, the price is the same"], ok: 0, why: "BB still has all options. If BB raises, your call is lost unless you can go on. BTN cannot raise its own bet when you only call." },
    ],
    facts: ["A call closes the betting only when nobody is left to act behind.", ...FACTS],
  },
  {
    id: "multi-defend", name: "Defending is a shared job", sum: "You do not have to stop every bluff yourself", can: "Fold your weak pairs in a crowd without worrying about bluffs", prove: [{ multi: { facing: "bet", kinds: ["pair", "top", "draw", "air"] } }], drills: ["mw-face", "mw-late"],
    body: [
      "Heads-up, folding too much lets your opponent bluff with anything. With two players facing the bet, the bettor needs both to fold. So each of them can fold more and the bluff still fails often enough.",
      { live: "shared" },
      { h: "How the solver shares it" },
      "Here is the usual flop bet of BTN, first against BB alone and then against both blinds.",
      { live: "mwShare", ...THREE },
      "Set the last lines side by side: how often the bet wins at once, against how often a bluff with no equity would need it to.",
      { h: "At the table" },
      "So do not call with a weak pair only because you feel you must keep them honest. In a pot with several players, leave that job to whoever has the hand for it, and fold the bottom of your range without regret.",
      "The minimum defence number was never exact before the river, as the lesson on pot odds explains. Among several players it says even less about any one of them.",
    ],
    checks: [
      { q: "A bluff of half the pot has to work 33% of the time. Two players face it and each folds 55%. Does it profit with no equity?", a: ["Yes", "No"], ok: 1, why: "Both fold 0.55 x 0.55 = 30% of the time, a little under the 33% it needs." },
      { q: "In the same spot one player alone folds 55%. Does the bluff profit?", a: ["Yes", "No"], ok: 0, why: "55% is well above 33%. The same folding is too much alone and fine when shared." },
      { q: "Who should defend a little more often when a bet faces two players?", a: ["The first to act", "The last to act"], ok: 1, why: "The last player closes the betting and knows the other has folded." },
    ],
    facts: ["MDF is pot / (pot + bet). With several defenders it is a figure for all of them together.", ...FACTS],
  },
];

const seat = (x, y, on) => `<circle cx="${x}" cy="${y}" r="${on ? 5 : 3}" class="${on ? "ar-face" : "ar-seat"}"/>`;
/** Pictures for the course, 64 by 64, in the classes of learn.css. */
export const MULTI_ART = {
  "multi-bluff": seat(16, 22, 1) + seat(32, 15, 1) + seat(48, 22, 1) + '<path d="M32 46L18 28M32 46V22M32 46L46 28" class="ar-line dash"/>',
  "multi-value": '<rect x="15" y="36" width="8" height="10" rx="1.5" class="ar-dim"/><rect x="28" y="28" width="8" height="18" rx="1.5" class="ar-dim"/><rect x="41" y="18" width="8" height="28" rx="1.5" class="ar-face"/>',
  "multi-order": seat(14, 32, 1) + seat(32, 32, 1) + seat(50, 32, 1) + '<path d="M18 44h28M41 39l5 5-5 5" class="ar-line"/>',
  "multi-defend": '<path d="M32 14l14 5v11c0 9-6 15-14 19-8-4-14-10-14-19V19z" class="ar-dim"/><path d="M32 14v35" class="ar-line"/>' ,
};
