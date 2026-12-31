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
