# Range test for "right" on the three-player flops: the plan, and why it should not be started

January 1, 2027. Written before any flop was solved with other ranges. On paper and from files only.

**Do not spend the 50 hours. The plan cannot pass: two of its conditions already fail on paper.** With its two veto sets at most 26% of plays keep a grade (40 needed), and its judge from outside does not have this pot.
So the first two flops (3 h) are not needed either: they could only repeat the first point.

## The plan, as it would be

- **Rule, fixed:** right is the kind of play (fold, call, raise) that both our solutions make at least half of the time and that our judge, in both, has at most 2% of the pot behind. Marks for mistakes as today. Three still in, facing a bet, places that come up at least 1% of the time. No second rule on these flops.
- **Flops:** the eight marked ones, button raise to 2.5 bb, both blinds call. None was ever solved with other ranges.
- **Vetoes:** December 23 and `night4`. No grade where the play is not right there, or where a set does not hold the hand. **Judges, without a say:** `next` and GTOpen's charts.
- **Solves:** `whole.rs`, 17,000 rounds, the app's bets, one seed, and the stand-in for prices. 6 h of processor time a flop, 50 h in all.
- **Limits,** each judge by itself: at most 1.5% of the grades turned, 0.3% at 2.5% of the pot or more, 10% of "wrong" false, at least 40% of plays graded. The first two also for the mean of the judges plus one standard error over flops. At most 5% of the marks for mistakes wrong, as today.
- **Order:** JhTh9c and KcTc7d first. Stop if a judge is over twice a limit or under 40% is graded.

## The checks that come first (`three-right/starts.txt`, `held.txt`)

**1. Do the sets hold this line?** Ours do. **GTOpen's charts do not:** their small blind calls a button raise 0.25% of the time, about 3 combinations, against 107 in the app. A range of calls that are hardly ever made means nothing, so there is no judge from outside.
In `THREEBET-AGREE.md` there was no pass without one.

| Starting range | small blind: combinations, apart | big blind | button |
|---|---|---|---|
| app | 107 | 431 | 536 |
| December 23 | 53, **54%** | 254, **52%** | 551, 12% |
| `night4` | 86, 39% | 330, 45% | 674, 17% |
| `next` | 64, 40% | 314, 36% | 572, 12% |
| new `long` / `s102` / `s103` | 72 / 95 / 107, 36 / 35 / 28% | 393 / 382 / 378, 35 / 32 / 34% | 12 to 15% |

This is what `THREE-TWO.md` and `THREE-AGREE.md` found one and two streets later. The button's range is known, the blinds' calls are not.

**2. Does a veto by two sets leave 40%?** Share of plays with a grade if the vetoes never disagreed and only took the hands they do not hold:

| Vetoes | all | small blind | big blind | button |
|---|---|---|---|---|
| none | 51% | 41% | 62% | 46% |
| **December 23 and `night4` (the plan)** | **26%** | 21% | 28% | 40% |
| best pairs: `long` or `s102` with `s103` | 41% | 32 to 35% | 46 to 49% | 43% |
| all six | 22% | 14% | 25% | 39% |

December 23 does not hold half of what the app's blinds call with. Where the sets disagree, more goes: in the forecast below 5 to 8% of the named plays. So even the best pair would end at about 39%.
Another pair would also be another plan, chosen after this table, and its three sets are trainings of one kind.

**3. What would the errors be?** Not measured here. The nearest thing on disk are two-player 3-bet flops that were solved with other ranges. A rule built like this one, with two vetoes (`forecast.py`; one solution each and no judge, so only roughly the same):

| 3-bet flops | turned (limit 1.5) | large (limit 0.3) |
|---|---|---|
| by a blind, where the strict rule passed | 1.2 to 1.6% | 0.07 to 0.14% |
| in position, where it failed | 1.5 to 1.9% | 0.16 to 0.49% |

Without vetoes it is 2.3 to 3.7% and 0.2 to 1.2%. And the small blind's calls against one raise, as deep as here, had 5.1% turned and 1.6% large with the app's usual grades (`pot-trust.md`).
So the number turned would most likely be at the limit or over it, before an error is added. This is a forecast from other pots; the 26% is a count.

## The risk in the rule itself

**8.4% of the plays called right can be beaten by 0.5% of the pot or more, 3.1% by 2.5% or more, if the other two keep to our flop play** (GTOpen's prices, all 49 turn cards, eight flops). In its own two finished solves it is 0.10 and 0.02%.

For a player this means: whoever follows the grade learns the play that is right when everybody plays well. Against opponents who make the small errors of our own solution, in about one of twelve such hands another play earns more, in one of thirty clearly more, and the app would still say "right".
Real opponents at 1/2 err more, and differently. The word would have to be "what strong players do here", never "the play that wins most against this table". It also shows that our flop play is not finished hand by hand, so no price may stand beside such a grade.

## What a pass would prove, and what not

Nobody can check new flops here, and none will be rented.
- **It would prove:** on these eight flops the grades do not hang on which of our trainings the starting ranges come from.
- **It would not prove that the rule names right plays.** That rests on two flops of GTOpen's own (AhTh6s, AhJd3d), one start each, both seen before the rule was picked. Six flops would be dealt without such a solve; the one tried beside them, Js8s4c, missed its goal.
- **It would not prove anything from outside about the ranges,** since GTOpen's charts lack the pot and all others are our own trainings.
- **It would not cover** other flops, other pots, limped pots, bigger opens, turns, rivers, or the size of a raise.

## What would reopen it

The blinds' calls settled hand by hand on solved flops, as `bb-exact.json` did for the big blind against one raise: first whether the small blind should call at all, then the big blind behind that call. That is also what the two other reports ask for.
If the sets then hold the same hands (`held.mjs` at 45% or more with both vetoes, blinds under about 25% apart), write a new plan with sets named before. Until then the eight flops stay as they are: big mistakes marked, nothing called right.
