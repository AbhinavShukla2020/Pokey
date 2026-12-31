# Which of these is the better call?

Written December 30, 2026, before any pair was counted. Two hands in the same spot, and the player picks the one whose call is worth more. A hand that is close by itself can still be clearly better than another.

What I knew when I wrote this: the values and marks of single hands in both sources. I had not taken a difference of two hands, nor counted any.

## Which pairs

- Spots: the big blind against a raise of UTG, HJ, CO or BTN to 2, 2.5 and 3 bb (bb-exact), and the three 3-bet pots (vs-threebet).
- Both hands were measured, and the chart raises each less than half of the time: the question compares calls, so a call must be a play the hand makes.
- The better hand is not a clear fold. "Which is the better call" between two clear folds teaches nothing.

## When the order is clear

The value of a pair is the difference D of the two stored values, in bb. All of this must hold:

1. Error, big blind: twice the standard error of the paired difference over the 24 flops (leave out one flop, both hands at once, not pulled to a family), joined by squares with twice the errors of the two own-play values (as if their deals were independent), with how far the other raiser moves D, and with how far the last pass moves D.
2. At 2 bb the other raiser was solved wider, at 3 bb tighter. At 2.5 bb neither was, nor was there a later pass: there the larger of the moves of D at 2 and at 3 bb stands in, for the raiser and for the pass. It is no measurement at 2.5 bb.
3. Error, 3-bet pots: the paired leave-one-flop-out error of the corrected difference (two standard errors), joined with the move of D for the tighter and wider 3-bettor, 2% of the pot, and 0.03 bb.
4. |D| is more than 1.4 times the error.
5. |D| is at least 0.2 bb.
6. The sign is the same before any correction or pulling, and after each move by itself (at 2.5 bb: after the moves of 2 bb and of 3 bb).

## Hard

Seven simple players, each with an order. Higher is picked; equal means no pick, which is not wrong. x is the higher rank, y the lower (2 is 0, ace is 12).

| Player | Goes by |
|---|---|
| high | the higher card, then the lower one |
| sum | both ranks added up |
| pair | any pair first, then high |
| ace | a pair or an ace first, then suited, then high |
| suited | suited first (a pair counts as suited), then high |
| pretty | one point each for suited, for next to each other, for both cards ten or higher; two for a pair; then high |
| strength | equity all-in against a random hand (the usual ranking of starting hands) |

A pair is hard when its order is clear and at least four of the seven pick the wrong hand.

## Lessons

By the cards and the raiser's range, in this order; the first that fits is the lesson. W is the better hand, L the other.

1. dominated: the share of the other player's hands that hold one of the hand's ranks with a better card beside it (or a pair of that rank or of the other, higher card) is at least 10 points larger for L.
2. nut flush: W is a suited ace, L is not suited.
3. suited: W is suited, L is not, and neither is a pair.
4. small pair: W is a pair below nines.
5. connected: W has a smaller gap than L, both suited or both not.
6. other.

Position and price: a pair whose clear order turns round with another opener or another size counts for these two lessons as well.

## Counting

- The same two hands count once, however many spots they are clear in.
- One hand is in at most six of the pairs that are kept, chosen by the largest number of wrong players and then by |D| over its error.
- The order "take the one that six of seven do not" must not be a trick: over the pairs dealt (hard ones, and clear ones where the players are right), no single player's order, and no single player's opposite, may be right in more than 70% of the pairs it picks in. Easier pairs may be mixed in to reach that.

Plenty: at least 60 different hard pairs after the limit, at least four lessons with eight or more each, and a mix that keeps to the 70%. Anything less is poor: it is written down here and nothing is built.

# Result, December 30, 2026: poor by the rule, nothing built

`which-hand/count.py`, from the kept flop values; nothing was solved.

| | |
|---|---|
| Pairs tried, all spots | 118,177 |
| Clear order | 48,661 (9,500 different two hands) |
| Hard | 7,481 (1,802 different) |
| Kept, a hand in at most six | 394 (60 needed: passed) |
| Lessons with eight or more | 3: dominated 186, connected 128, suited 78 (4 needed: **not passed**) |
| Nut flush, other, small pair | 1, 1, 0 |
| Position, price | 0 and 0: no order turns round with only the opener or only the size changed |
| Best single order with as many easier pairs mixed in | right in 55%, the worst in 46% (30 to 70% allowed: passed) |

Eight pairs do turn round, all of them between a big blind's pot and a 3-bet pot: KJo is the better call against a button raise, 76s, 65s, 54s and 64s are against a 3-bet; the same for AJo against 33 and 55, KJo against T9s, and JTs against 76s. The rule has no lesson for that.

What the rule did not ask, seen afterwards:

- In 215 of the 394 the better hand is close by itself and the other a clear fold, and in 40 more the other is a clear fold beside a clear call. Many are hands nobody wants to play (53s over T2s). In 139 neither is a clear fold: dominated 54, connected 50, suited 33, nut flush 1, other 1.
- Without mixing, "pretty" (suited, connected, both high) is right in 69% of the kept hard pairs. A player who learns "take the connected suited one" would beat hard pairs dealt alone.
- "Dominated" is a rule on cards (a better card beside the same rank). That it is the cause of the difference was not tested.
- The orders at 2.5 bb rest on the moves of the raiser and the last pass at 2 and 3 bb, not on a measurement.

# Decided after the count: build it all the same

December 30, 2026, after the result above was known. The rule asked for four lessons and there are three. The drill is built anyway. That line was about variety, not about whether an answer is right. Every line about accuracy stays as committed before the count: 1.4 times the paired error, at least 0.2 bb, the sign kept with the other raiser. This is a rule changed after seeing the numbers, and the count alone would not have allowed the drill.

Written before the pairs were chosen again:

1. **Pairs:** only those in which neither hand is a clear fold. A hand is in at most six of the hard ones, chosen in the same order as before, and in at most six of the easier ones.
2. **Turned round:** pairs whose clear order is one way in a big blind's pot and the other way in a 3-bet pot come in as well, in both spots.
3. **2.5 bb:** if few of the pairs need a spot at 2.5 bb, all spots at 2.5 bb are left out, because the other raiser was never solved there.
4. **Mix:** as many easier pairs as hard ones, in Hard as well. Over all pairs dealt every simple player is right in 40 to 60% of the pairs it picks in.
5. **Causes.** One is only named where it is shown to make up at least half of the difference:
   - *dominated*: take out of the other player's range the hands that hold one of the hand's ranks with a better card beside it (or a pair of such a rank). What that adds to the hand's all-in equity, times the pot after the call, is what domination costs it. The cost for the worse hand less that for the better one must be at least half of the difference in value. Bets after the flop are not in this.
   - *suited*: the better hand's twin with two suits was measured in the same spot, the suited one is clearly better by the rule for pairs, and by at least half of the difference between the two hands asked about.
   - Anything else gets no cause: only which hand is better, and by how much.

# What is dealt

`which-hand/pick.py`, then `trainer/which-hand.mjs`, which writes `trainer/web/data/which-hand.json`. 430 pairs: 211 hard, 211 easier, 8 turned round.

- **2.5 bb is left out.** Of the 969 hard pairs without a clear fold only 54 had their clear order at 2.5 bb alone. 914 remain (one more is a pair that turns round). The spots are raises to 2 and 3 bb and the three 3-bet pots.
- **Two changes to the points above, made after a first try.** (1) The hard pairs are not taken strictly in the order of before. That gave 268, but "take the prettier hand" was right in 73% with as many easier ones, and in 78% of the hard ones alone. So fewer hard pairs of that kind are in, first the ones whose two hands are worth most, and pairs change places with others until the shares fit. (2) The suit is only called the cause when the other hand is not suited.
- **Right in the pairs dealt:** high 42%, sum 59%, pair 52%, ace 59%, suited 59%, pretty 59%, strength 59%. So "take the uglier one" is right in 41%. In the hard ones alone "high" is never right, by what hard means.
- **Lessons of the hard ones, by the cards:** dominated 78, connected 63, suited 60, small pair 6, nut flush 2, other 2.
- **Causes, counted in spots of the hard pairs:** the suit in 122, domination in 53, none shown in 270. Of the 78 hard pairs called dominated by the cards, the check shows domination in 18, in the spot with the clearest order. In 9 it shows the suit, and in 51 nothing. So the label by cards was mostly not a proven cause, and the app does not use it.
- **Turned round:** KJo over 76s, 65s, 64s, 54s and T9s against a raise from the button, and below them against a 3-bet from the big blind; AJo and 33 or 55 likewise; JTs and 76s in the cutoff against the button's 3-bet. Domination is shown for AJo only. For KJo the all-in equity does not carry half of the difference, so the app says that the order turns round and gives no reason. In those 3-bet pots KJo and JTs are clear folds by themselves, which the rule for the other pairs would not let in; that was decided for these eight on purpose.

## Again with all flops of the library in the 3-bet pots, December 31, 2026

Same rules, `count.py` and `pick.py` again on the 3-bet values over 174, 180 and 157 flops (VS-THREEBET.md). The big blind's values are the old ones, but the mix is made over everything, so many pairs there changed places too. The section above is the state of December 30.

- **3-bet pots:** 1,326 clear orders, 1,102 before. No clear order turned round. Of the 81 questions dealt there before, 6 are no longer clear and are out: A9s over AJo, 88 over A4s, QTs over K4s and ATs over JTs v BB, 55 over 87s v SB, and 76s over JTs v BTN. They were not shown to be wrong, only not sure enough.
- **Dealt now:** 453 pairs, 216 hard, 216 easier, 21 turned round (8 before). 221 pairs are the same as before. Questions in 3-bet pots: 105.
- **Left out:** AQo and KJs, which turn round between the two blinds' 3-bets. The rule has no place for that.
- **Right in the pairs dealt:** high 41%, sum 58%, pair 53%, ace 59%, suited 59%, pretty 59%, strength 59%; "take the uglier one" 41%.
- **Lessons of the hard ones, by the cards:** dominated 76, suited 65, connected 64, small pair 8, other 2, nut flush 1.
- **Causes, in spots of the hard pairs:** suit 104, domination 56, none shown 252.
- **Turned round:** domination is shown in 9 of the 21, in the 3-bet pot. For KJo only against 64s and 43s; against 54s, 65s, 76s, 87s, T8s, T9s, K4s and K7s still not.
