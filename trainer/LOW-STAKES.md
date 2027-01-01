# "At low stakes": what it assumes, and how far that can be trusted

Under an answer in Practice stands a short part "At low stakes": what to do differently with this hand against the players one
usually meets there (`web/js/low-stakes.js`, the assumptions in `web/js/low-players.js`). It is a judgement. The solver knows no such
players, and the grade, the score and the solver's own reason do not change. `settings().lowStakes` hides it.

## The assumptions

Nobody has published good counts for today's low-stakes games that we could find. Most of what follows is the opinion of
experienced players and coaches, who agree with each other widely, which is not the same as proof. So every sentence in the app says
"often", "usually" or "rarely", and none has a number.

| Name | What is assumed | How good the evidence is |
|---|---|---|
| `calls` | They call too much, before the flop and after it | **Fair before the flop.** [Steve Selbrede](https://www.pokernews.com/strategy/preflop-raising-in-live-1-2-no-limit-hold-em-cash-games-29209.htm) counted hands at live 1/2 tables: far more players came in than raised, and players who limped called a raise more often than not. **Opinion after it**, but a common one: [Ed Miller](https://cardplayer.com/cardplayer-poker-magazines/66274-fighting-for-poker-rights-27-9/articles/21887-mistakes-1-2-players-make), [BlackRain79](https://www.blackrain79.com/2024/06/1-2-cash-game-tips.html?m=1). Weaker at 2/5, where Miller [sees fewer bad calls for a whole stack](https://www.cardplayer.com/cardplayer-poker-magazines/66275-super-high-rollers-27-10/articles/21903-mistakes-2-5-players-make), and there are voices that online pools [fold too much after the flop](https://www.deucescracked.com/blog/poker-population-tendencies-exploits-guide) |
| `honest` | Big bets on the turn and river are rarely bluffs | **Opinion, widely shared**: [Miller](https://cardplayer.com/cardplayer-poker-magazines/66390-george-antonakos-wins-cppt-bike-main-event-31-18/articles/23459-bluff-catching-at-1-2), [bencb](https://www.pokerstrategy.com/?p=36338), [Phil Galfond](https://www.philgalfond.com/articles/how-understanding-your-player-pool-can-boost-your-winrate). They name exceptions: wild players, and small bets. So the rules speak of big bets only |
| `strong` | A raise after the flop is usually a strong hand | **Opinion only.** We found no counts, and little on flops. Worded with "usually" |
| `opens` | Live players open bigger than the solver | **Good**: Selbrede's usual raises at 1/2 are several times the solver's in big blinds. Used only when the player's own stakes are live ones |
| `threebets` | They reraise rarely, and then mostly with big hands | **Rarely: fair** (so seldom in Selbrede's counts that he leaves it out). **With big hands: thin**, mostly a consequence of the first. The advice therefore names the player it is for: "against anybody who seldom reraises" |
| `crowd` | Several players see the flop | **Fair**: Selbrede's counts of callers after a raise |

Indirect support: a [study of millions of online hands](https://link.springer.com/doi/10.1007/s10899-009-9168-2)
([in short](https://news.cornell.edu/node/271327)) found that at small stakes winning many pots goes with losing money, which fits players who call too
much. Only its abstract and the news report were read. A real count would be possible from the public collection of
[online hands of 2009](https://doi.org/10.5281/zenodo.10796885); it was not done, and those games were not today's.

Not everybody is like that. An older, careful regular often folds too much. Where the advice turns on it (giving up a bluff), it says so.

## The rules

After the flop, one opponent. "Measured" means: the opponent was held to the assumptions and the hand's choices were counted out again
(next section).

| Rule | When | Advice |
|---|---|---|
| `bigger` | A value bet, and a bigger size still gets called mostly by worse hands from somebody who calls too much | Bet bigger |
| `value` | A value bet that is already the biggest that works | The same play, and it earns more |
| `thin` | The solver checks, but against somebody who calls too much worse hands would clearly be the most of the callers | Bet for value |
| `raise` | The solver only calls with two pair or better, and worse hands would be most of what calls a raise | Raise |
| `bluff` | The solver bluffs (not: a bluff that earns it much, or a small turn bet with a hand that can still improve) | Check more often, on the river give up. Not against a tight player who folds too much |
| `no bluff` | A weak hand, the solver checks, and a bet would be a bluff | The same play, for one more reason |
| `bluff raise` | The solver raises as a bluff | Call or fold |
| `fold to a big bet` | A call against a big turn or river bet that no longer has the price once half the bluffs are gone | Fold more often |
| `fold to a raise` | The same against a raise after your bet | Fold more often |
| `call` | A river call that keeps the price even then | Still a call, but a closer one |
| `fold` | The solver folds to a big bet, a raise, or a reraise before the flop , and the hand wins less often (1 point or more) once their bluffs are fewer. Otherwise no note | An even clearer fold |

Behind `bigger`, `value` and `thin` on the river, with one pair, stands "If they raise, fold" where good players' raise could still be called (the hand wins 28% against it or more) and that of somebody
who seldom raises light could not (under 20%). It rests on the same assumption as `fold to a raise` and was not measured on its own.

On flops of 3-bet pots, for the one who called the reraise (January 1, 2027). The bets of the other player are weighed anew: jacks or better, AK and AQ suited stay as they are, and of all other
hands four in ten are left. Nothing is solved again. **Not measured**, like the rules before the flop: `low-measure.mjs` has to solve turns for it, and that was not run.

| Rule | When | Advice |
|---|---|---|
| `fold to a reraiser` | One pair or less without a draw, the solver's call earns under a tenth of the pot, and the hand then falls 4 points or more short of the price. Or the solver folds | Fold against anybody who seldom reraises. Or an even clearer fold |
| `call a reraiser` | One pair that keeps the price by 5 points even then | Still a call, but a closer one |

Words, not rules: "worse pairs" is said only where pairs are among the worse hands that may pay, else "worse hands". Where a bet is fine and only
its size is wrong, the note speaks of "this size", and where the player's bet was bigger than the advised one, it adds "but not this big".
Where another kind of play is worth as much to the solver, up to 1% of the pot, the same play would say nothing. There the note begins
with "Here it does matter: bet." (or check, call, fold), because the players tip an even choice.

Before the flop and with several players nothing could be held to the assumptions, so these rest on the charts, on equity and on the
solution's own figures. **They are not measured.**

| Rule | When | Advice |
|---|---|---|
| `raise limpers` | A raise over limpers that is ahead of what calls it | Raise bigger |
| `open bigger` | Live, first in with jacks or better, AK or AQ suited | Raise bigger with this hand, and not with more hands |
| `open less` | First in with a hand whose open was measured (`data/close-opens.json`) and found to earn less than loose callers cost | Fold it with loose callers behind |
| `defend less` | Live, an offsuit hand, and the chart against a bigger open folds it nearly always | Fold to a bigger raise |
| `reraise bigger` | A reraise that is ahead of what calls it | Raise bigger |
| `light reraise` | A reraise that lives on folds | Call or fold |
| `fold to a reraise` | Against big pairs and strong ace-high hands alone the hand falls well short of the price; no pairs | Fold against anybody who seldom reraises |
| `crowd value` | Several players in, the hand is mostly best and gets called by worse | Bet bigger |
| `crowd bluff` | A bet into several players that needs all of them to fold | Check |
| `crowd fold` | A call against a big turn or river bet that hardly earns anything anyway | Fold more often |
| `crowd check` | A river check with a hand that is seldom best, several players in | Even more of a check: a bluff works even less when they call too much |

**Opens.** "Bigger" never means "more hands". `../bot/eval/big-opens-plan.md` ("Rake and callers") let half of the hands that should fold call behind an open: big pairs,
AK and AQ suited went on winning, and light opens became losing ones. That model is crude, so only its direction is used. "Light" is an open worth less than 0.08 bb, on the
button 0.06, which is about what such callers cost there. The chart for a bigger open is not used hand by hand: it drops some hands and keeps weaker ones. For the same
reason `defend less` leaves out pairs and suited hands. High rake, which is usual live, points the same way for close calls in the big blind.

Nothing is said where the solver's own answer is doubtful, for hands the solution has no answer for, and where no rule fits. The
"play it like the solver" sentences come once each in a visit after a right answer, and always after a wrong one.

## How the direction was checked

`test/tutor/low-measure.mjs` deals spots as Practice does and changes the opponent's play in the stored solution: half of the folds with a pair
or a draw become calls, a few of the others too, half of the hands without a pair leave the big turn and river bets, and most raises
with less than two pair go. River values are counted out hand by hand, against the river strategy so changed. On a turn a sample of river cards is solved and changed in the same way;
on a flop, turn cards are solved and both sides play well from there. Then the advised choice is compared with the solver's.

862 spots with one opponent, dealt by the drills on the flop, turn and river. The share where the advised play gained, among the spots where the rule speaks and could be
measured. Some rules were narrowed after looking at the first sample, so the second one, dealt afterwards, counts for more. (Later guards only made rules speak less often.)

| Rule | first sample, turn and river (646) | fresh sample, turn and river (195) | flop (19) | all, against a milder opponent (742) |
|---|---|---|---|---|
| `bigger` | 28 of 28 | 6 of 6 | 1 of 1 | 29 of 30 |
| `value` | 36 of 37 | 17 of 17 | 2 of 2 | 45 of 46 |
| `thin` | 27 of 29 | 4 of 5 | none | 23 of 28 |
| `raise` | 4 of 5 | 2 of 2 | none | 6 of 7 |
| `bluff` | 22 of 23 | 12 of 12 | 6 of 6 | 36 of 39 |
| `no bluff` | 52 of 52 | 27 of 27 | 4 of 4 | 66 of 67 |
| `bluff raise` | none | 1 of 1 | none | 1 of 1 |
| `fold to a big bet` | 32 of 32 | 8 of 8 | none | 34 of 35 |
| `fold to a raise` | 2 of 2 | none | 3 of 3 | 4 of 5 |
| `call` | 5 of 6 | 2 of 2 | none | 6 of 6 |
| `fold` | 130 of 142 | 28 of 28 | none | 132 of 143 |

* The check can say no: betting where the solver checks and no rule asks for a bet lost in 316 of 355 cases, and checking a value bet in 81 of 84.
* `thin` falls below 85% against the milder opponent, so its sentence names the player: "Against people who call too much".
* `raise`, `bluff raise`, `fold to a raise` and `call` rest on few spots, and so does everything on the flop, where one spot takes minutes.
* The rules hold back: folding a call they keep would have gained in 59 of 147 cases. A clear call by the solver is never talked away on a guess about bluffs.

What this shows and what it does not:

* It checks the step from the assumptions to the advice, not the assumptions. If the players are not like that, the advice is wrong
  however well it does here. The rules and the check also share the same picture of the player, so high agreement is to be expected.
* How far such players lean is a guess. That is why there is a second, milder opponent, half as far from the solver.
* A size the solver hardly ever uses has no usable answer in the solution, so such spots are left out and counted as not measurable.
* The other player does not adapt, and before the flop and with several players nothing is measured.
