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

## First count, and what it changes

- **A is not built:** 85 hands can be asked, 10 of them are hard (KJo QTs QJs KJs QJo Q9s K8s K9s 32s 42s). The plan asks for 20. No hand has its first sure seat in the cutoff or on the button: the seat before is nearly always too close to call.
- **B against a 3-bet is not built:** there are hundreds of hard trios, but against the small blind the player who goes by looks (and the one who never folds a pair) names the right hand every time, and against the big blind it is wrong only where 54s is one of the three. So the limit of 60% cannot be kept there, or only with the one hard hand the drill has already.
- **B in the big blind against 3 bb** has enough trios. Taken as they come, the player who goes by looks is right in 72 to 100% of the hard ones, so the mix has to be chosen: that is what the 60% is for.

## Addition, written before C and D were counted

The mix is made while dealing: hard or easier by a coin, and out of several such questions the one that brings the players' shares nearest to half, with hands that came up lately put back. The limits stay.

**C. Which one of these three do you open?, and: Which one of these three do you fold?** The same as B for the seats UTG, HJ, CO and BTN, everybody before out, with *in* and *out* of A for call and fold, and the players of B in the big blind. Enough: at least 30 different hard trios and at least 8 different odd hands, for each seat by itself; a seat that falls short is left out.

**D. "Which is the better call?" inside the two drills.** The pairs of WHICH-HAND.md whose spot belongs to the drill: the 3-bet pots for Facing a 3-bet, raises to 3 bb for Big blind defence. The pairs and their orders are sure as they are. Here the limit is that no one of the seven players there is right in more than 60% inside the drill, which holds for the whole list but was never asked of a part. Enough: at least 20 hard pairs.

## Second count of B and C, and E, written before E was counted

- **C is not built.** UTG, HJ and CO have 0, 12 and 4 hard trios in 150. The button has enough, but the player who opens anything loose is right in 89% and the one who goes by looks in 63%.
- **B in the big blind against 3 bb is not built either:** with the mix chosen as well as it goes, the player who goes by looks is right in 70 to 100% there. Many trios are only hard for a player who throws the lowest card away (82s beside AJs and 44), which fools nobody.

What this says: with three hands the odd one is mostly plain. Two hands near each other are the harder question.

**E. Which is the better open?** Two hands in one seat (UTG, HJ, CO, BTN), everybody before out, raise to 2.5 bb. From `opens-marks.tsv` of the branch `live-preflop`, the source of `close-opens.json`.
- The difference of the two values is clear when it is more than 1.4 times the two errors *added* (no values by flop were kept, so nothing is taken for granted between them), at least 0.1 bb (openings are worth less than calls; 0.05 bb is what the app calls nothing), and has the same sign with the check for the big blind's calls and with the charts' own play after the flop.
- Neither hand is a clear fold, and both are not opens that every one of the players of WHICH-HAND.md orders rightly by itself: that is what easier means, and easier ones come only for the mix.
- Players, hard, at most six pairs a hand, and the mix (every player right in 40 to 60%): as in WHICH-HAND.md. Enough: 20 different hard pairs.

## What came out, and what was decided after the count

`hard-more/pick.py` makes three lists, `trainer/which-hand.mjs` puts them into the app's file as `parts`.

| List | Drill | Hard pairs | Easier pairs | Simple players right |
|---|---|---|---|---|
| open | Opening the pot | 74 | 74 | 41 to 59% |
| three | Facing a 3-bet | 29 | 29 | 41 to 59% |
| big3 | Big blind defence, raise to 3 bb | 45 | 45 | 41 to 59% |

- Counted for E before the limits: 20, 32, 90 and 178 hard pairs from UTG, HJ, CO and BTN, 202 different ones. After six pairs a hand and the mix 74 are left. Most of them are on the button.
- **Taking the parts of the old list as they were would have failed (D).** Against 3-bets the pair comes out ahead in 60% and the ace in 65%, against 3 bb the stronger hand in 86%. So each list is picked by itself from all sure pairs, by the same limits.
- **Decided after seeing the pairs:** an open that leads by more than 0.6 bb in every spot does not count as hard (queens over KQs fools nobody, though four of the players get it wrong). Pairs from the first three seats come before those of the button.
- "Hard" here means that four of seven simple *orders* are wrong. No real player was measured.
- The players are balanced over a whole list. Somebody who sees only ten of them can be luckier than that.
- The opens rest on the values behind `close-opens.json`: errors there are for each hand by itself, so a pair needs more than the errors of both together.

In the app: on Hard, 40% of the questions in Opening the pot, 50% in Facing a 3-bet and 15% in Big blind defence are such pairs, and they go on when the hard hands have run out. A quarter of the comparisons in Endless are opens. The shares are a choice and were not measured. The hands played keep their grades and limits.

## Building the lists again

`which-hand/count.py` is in the repo and writes `pairs.json` (14 MB, not kept) into the folder it runs in; it says at its top which results of other scripts it reads. Its `eq.txt` comes along with it. Then:

    python3 bot/eval/hard-more/pick.py bot/eval/opens-marks.tsv FOLDER/pairs.json FOLDER/eq.txt FOLDER/parts.json trainer/web/data/which-hand.json
    node trainer/which-hand.mjs - FOLDER/parts.json
