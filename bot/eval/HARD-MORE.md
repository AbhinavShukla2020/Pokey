# More hard questions before the flop, from the answers we have

December 31, 2026. What Hard has today in the preflop drills Practice deals (an answer is sure, and at least half of the simple players of `habits.js` get it wrong). Every drill that is not here has no sure answers and is not dealt at all.

| Drill | Spot | Sure hands | Hard |
|---|---|---|---|
| Facing a 3-bet | BTN v BB | 17 | 1 |
| | BTN v SB | 17 | 0 |
| | CO v BTN | not dealt | 0 |
| Opening the pot | UTG, HJ, CO, BTN | 106, 110, 96, 122 | 0, 3, 5, 17 |
| Big blind defence, raise to 3 bb | v UTG, HJ, CO, BTN | 120, 127, 118, 126 | 4, 3, 1, 9 |
| Big blind defence, 2.5 bb | v UTG, HJ, CO, BTN | 121, 134, 123, 129 | 6, 14, 17, 28 |
| Big blind defence, 2 bb | v UTG, HJ, CO, BTN | 108, 114, 110, 127 | 25, 26, 30, 52 |

By drill: 1, 25 and 215. Facing a 3-bet runs out after one hand, opening after 25; in the big blind the raises to 3 bb after 17.

## The plan, written before any new question was counted

I know the table above and the marks of the hands. I have not counted a question of the kinds below. Every answer comes from the sheet Practice deals from (`bookOfPre`), so from today's grades at today's limits. Nothing is solved and no limit moves.

**A. From which seat is this hand first an open?** Seats UTG, HJ, CO, BTN, or none of them.
- A seat is *in* when raising is right and folding is graded wrong, *out* when folding is right and raising is graded wrong, else *open*.
- Asked when no seat after the first *in* one is *out*. The answer is the first *in* seat. If one *open* seat lies just before it, that seat counts as right too; with two or more open seats the hand is not asked. "None" is the answer when all four are *out*.
- Players, each with an order of seats (later ones play more). *Cards* below are the charts by look in `habits.js`: careful, usual, loose.
  1. *steps*: careful from UTG, usual from CO, loose from BTN, else none.
  2. *careful*: careful from UTG, usual from BTN, else none.
  3. *bold*: usual from UTG, loose from CO, else none.
  4. *high card*: a pair or an ace from UTG, a king from HJ, a queen from CO, a jack from BTN, else none.
  5. *suit*: a pair, a suited ace or two cards of ten and up from UTG; any other suited hand from CO; any other ace from BTN; else none.

**B. Which one of these three folds?, and: Which one of these three is a call?** Three hands in one spot, one of them different from the two others. Spots: the 3-bet pots that are dealt, and the big blind against 3 bb.
- A call: calling is right, it is the recommended play, and folding is graded wrong. A fold: folding is right, and calling is graded wrong, and no raise is right. Other hands are not used.
- Players: against a 3-bet the five of `habits.js`. In the big blind its three, and two more: *high card* (the lowest hand folds) and *suit* (the unsuited one folds first).
- A player looks for the odd hand by what it does with each. If that leaves several, or none, it takes the lowest of them for the fold and the highest for the call (higher card, then the lower one; *suit* puts suited ones and pairs higher).

**Hard:** at least three of the five players are wrong.

**The mix:** one easier question for each hard one, so that the opposite of a habit is no trick. No player may be right in more than 60% of what is dealt. For A no answer may be right in more than 40%.

**Enough:** at least 20 different hands for A, and at least 30 different hard trios with at least 8 different odd hands in each of the two kinds of spots for B. What falls short is not built and is written down here.

Answers are kept apart from hands played (`asks`), as for "Which is the better call?".
