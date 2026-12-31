# Hard questions on the flop: what there is, and two hands on one flop

December 31, 2026. For Practice on Hard: stored flops, two players, only the pots Practice deals by default (a raise from UTG, HJ, CO or BTN, called by the big blind, 100 bb).

## The plan, written before anything was counted

**Counted:** every hand the solver holds in four decisions, on every stored flop or an even sample of them: the raiser after a check (*bet*); the big blind against a bet that is made at least 5% of the time (*face*), with the hands for which a raise is the best play by themselves (*check-raise*); the raiser against a check-raise (*raised*). Per seat pair: hands where the right play is clear (one play right, another graded wrong, by `grade()`), and of those the hard ones.

**Who is wrong?** First the five players the app has (`habits.js`), because they decide what Hard deals. Then, for the table only, five that play as many people do:
1. *bets pairs*: bets any pair or better, else checks. Against a bet calls with any pair or draw, against a raise too.
2. *fit or fold*: bets a pair or a good draw. Folds without a pair or a good draw.
3. *any draw*: bets and calls with every draw, gutshots too, and with any pair.
4. *always bets*: the raiser bets the flop with everything. Raises two pairs or better; folds to a raise without top pair or a good draw.
5. *fears high cards*: with an ace or a king on the board that is not in the hand, checks and folds everything below two pairs or a good draw; else as 2.

**The new question:** two hands in the same decision on the same flop.
- *bet*: "Which is the better bluff?" Both hands have no pair.
- *face*: "Which is the better call?" and "Which is the better check-raise?"
- *raised*: "Which is the better call?"

**Sure:** for one hand the play asked about is right by `grade()`, and the best play without it is graded wrong. For the other the play asked about is graded wrong. So each side of the order rests on a grade Practice gives today, at today's limits (15% and the favourite, the line of the pot, 6% for UTG, HJ and CO). For the call the other play is the fold; a hand that wants to raise is not used for it. No size is asked about or spoken of.

**A reason, or no question.** `meet()` of `because.js` gives for the bet (the size the better hand likes most, for both hands) how often it is folded to, and what the hand is worth when it is not. So the lead of one hand over the other is a sum of three parts: more folds (its cards take calling hands away), more when it is called (what it can become), and less given up by not checking or calling (the other hand wins without a bluff). The largest part is the reason if it makes at least half of the lead, and it is said only if it can be seen:
- folds: the other player folds at least 2 points more often (`WORTH`);
- called: the better hand has a draw, a backdoor draw or overcards that the other lacks, and wins at least 5 points more often when called;
- given up: the other hand beats at least 10 points more of the hands met now, or wins at least 5 points more by the end.

For a call the whole lead is what the call is worth: it is said when the better hand wins at least 4 points more often against the bets, and either beats at least 10 points more of them now, or has a draw the other lacks.

**Hard:** five simple orders name the better hand: the stronger hand now; the bigger draw; the higher cards; the more connected cards; the suited one. An order without a preference does not vote. Hard is when at least two are wrong and more are wrong than right.

**The mix:** hard and easier by a coin. No order right in more than 60% or less than 40% of the questions where it votes, over at least 400 dealt ones in each kind.

**Enough:** a kind of question is built for a decision when at least 30% of the flops of every seat pair have a hard pair with a reason. The three decisions with the fewest hard hands today come first.

## Changed after a first look at 12 decisions of each kind

- **Which hands may be the better bluff or check-raise:** the plan asked that every other play is graded wrong too. That left 9 bluffs in 12 decisions and 4 check-raises. Now the bet or raise has to be the best play and right by `grade()`, while with the other hand it is graded wrong. That is still an order between two grades of today. For calls nothing changed.
- **Hard:** by the five orders "K-Q over A-8 on K-T-5" was hard, which it is not. Now the five players of `habits.js` answer: each by what it would do with either hand, and where that is the same it takes the stronger one now. Hard is when most of them are wrong. The five orders stay as the measure of the mix.

## Counted: what Hard had

`trainer/flop-hard-count.mjs 10`: every tenth flop, 101 in all (59 for the button, 14 for each other seat). Single hands with their suits, over all bet and raise sizes that are played, so one hand can count once for each size. "Most of the people wrong": at least three of the five of the table.

| Pot and decision | hands per flop | clear | hard | flops with a hard one | most people wrong (of the clear) |
|---|---|---|---|---|---|
| btn-bb bet | 661 | 14.9 | 1.0 (7%) | 22 of 59 | 26% |
| btn-bb face | 742 | 647.6 | 86.3 (13%) | 59 of 59 | 13% |
| btn-bb check-raise | 67 | 63.6 | 19.7 (31%) | 45 of 57 | 33% |
| btn-bb raised | 750 | 546.1 | 59.8 (11%) | 54 of 57 | 11% |
| co-bb bet | 478 | 2.9 | 0.2 (8%) | 1 of 14 | 0% |
| co-bb face | 470 | 297.0 | 30.8 (10%) | 13 of 14 | 10% |
| co-bb check-raise | 48 | 35.8 | 7.5 (21%) | 8 of 14 | 22% |
| co-bb raised | 495 | 205.5 | 17.9 (9%) | 12 of 14 | 9% |
| hj-bb bet | 343 | 1.4 | 0.0 (0%) | 0 of 14 | 0% |
| hj-bb face | 530 | 357.6 | 29.0 (8%) | 13 of 14 | 8% |
| hj-bb check-raise | 60 | 49.7 | 13.1 (26%) | 12 of 14 | 27% |
| hj-bb raised | 438 | 199.2 | 20.5 (10%) | 14 of 14 | 10% |
| utg-bb bet | 272 | 0.7 | 0.0 (0%) | 0 of 14 | 0% |
| utg-bb face | 367 | 249.1 | 12.5 (5%) | 13 of 14 | 5% |
| utg-bb check-raise | 51 | 44.8 | 12.3 (27%) | 12 of 14 | 27% |
| utg-bb raised | 334 | 128.4 | 14.0 (11%) | 12 of 14 | 11% |

- **The flop bet is the thinnest by far.** After a check nearly every hand may bet or check: from UTG, HJ and CO there are 1 to 3 clear hands per flop and hardly a hard one, on the button 15 and 1.
- Then the check-raise: hard hands on 78% of the flops, on 57% against the cutoff. Being raised has more, facing a bet the most.

## What was built, and what was not

- **"Which is the better bluff?" is not built.** In 40 flop decisions of the button and the others there were three with a no-pair hand for which a bet is graded wrong. Without such a hand no order between two bluffs is sure. The plan asked for 30% of the flops. The thinnest decision so stays thin: the solver finds both plays fine there, and Hard cannot make that hard.
- **Built:** the better call against a bet, the better check-raise, the better call against a check-raise. In 40 decisions 34 had a hard pair for a call and 37 for a check-raise.
- **Which reasons came up:** already ahead of more of the hands that bet; more ways to get better, by name; for a raise also value (worse hands go on), its cards take calling hands away, and the other hand does well enough with a call.

**Decided after seeing results:** the bigger draw was right in 77 to 90% at first, so in nine of ten easier questions the other hand has the bigger draw, and of up to four pairs the one is asked that keeps the five orders near half. Pairs with a lead of more than 35 points of equity (calls) or 60 points of worse hands that go on (raises) are left out: a set against nothing is no question. "More ways to get better" can be no more than a backdoor draw with a gutshot.

**The mix, over about 300 dealt questions of each kind** (the plan asked for 400; shares of the ones where the order has a preference):

| Question | Asked | Hard | stronger now | bigger draw | higher cards | more connected | suited |
|---|---|---|---|---|---|---|---|
| better call against a bet | 305 | 161 | 49% | 55% | 49% | 59% | 49% |
| better check-raise | 294 | 155 | 48% | 60% | 45% | 51% | 51% |
| better call against a raise | 300 | 151 | 50% | 56% | 50% | 51% | 51% |

The bigger draw for a check-raise is just at the limit. One order was not measured: "take the draw when the other hand has no pair, else the pair". In most hard pairs the draw is right and in most easier ones the hand that is ahead, so somebody who tells the two apart is right more often. That is the skill the question is for.

**Measured later on December 31, and it was worse than this says:** who sorts draws and pairs in steps got 79 to 91% of these questions right, so they were not as hard as they were called. The mix was made again; the table above is the old one. See HARD-LATE.md.

"Hard" means that most of five simple players are wrong; no real player was measured. The grades rest on the ranges and flop solutions of the app, as every other flop answer does.
