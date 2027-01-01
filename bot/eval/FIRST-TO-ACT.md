# Turns and rivers with no bet yet: does the kind of hand give the answer away?

January 1, 2027. A count of what Practice deals to an ordinary player (`trainer/test/practice/choice.mjs`) showed it: on rivers with no bet yet a hand that missed was a bet 22 times out of 22, a small pair a check in 93%.
The list of hands solved ahead (`trainer/web/data/late/index.json`) is the reason. Of 424 hands for `river-bet`:

| Kind of hand | bet is right | check is right |
|---|---|---|
| missed | 131 | 0 |
| two pair or better | 0 | 47 |
| top pair, overpair | 81 | 31 |
| smaller pair | 16 | 118 |

So who has noticed "missed: bet, strong: check, small pair: check" needs no poker. Worse, it is the wrong lesson: strong hands mostly bet rivers. They are not in the list because every simple player gets
them right. The turn is alike: after a checked flop a pair below top pair is a check in 112 of 112, a draw a bet in 107 of 127; betting again, a draw is a bet in 121 of 138.
For hands that face a bet the same was found and mended on December 31 (`late-pack.mjs hard`, `easy`). For hands with no bet yet it was not.

## The plan, written before anything was changed

1. **Hands with the other answer, from the same solved streets.** The files hold every hand of each decision, so nothing is solved. `late-pack.mjs first` adds them to the list, also those that every simple player gets right (`easy`),
   until a kind has both answers about as often, as far as there are any: at most two of one kind and answer in a decision, never two that differ only in suits, each with a clear grade and a clear reason like all others. No hand leaves the list.
2. **The draw.** With no bet yet, a hand is drawn so that within its kind both answers are as likely, and kinds that have only one answer left come seldom. How many are hard ones and look-alikes stays as in `AIMS`.
3. No grade, limit or sentence changes.

**The measure:** `trainer/test/practice/kind-tell.mjs`. 120 hands a run, a player with no history, levels 3 and Hard, three seeds that nothing was tried on (501, 502, 503). Somebody who knows only the kind of hand (the five of the table, draws being the fifth) learns the
usual answer of each kind on one half of the hands and is tried on the other.

**Good enough:** that player is right in at most 70% of `river-bet` and `turn-barrel`, at most 75% of `turn-probe` (there only one solved turn has a small pair that should bet); no single answer over 65%; the plain rules and their opposite each at most 65%.
If a drill misses, it is said here.

## Result (January 1, 2027)

`late-pack.mjs first` added 370 hands on 201 flops (157 that every simple player gets right, 84 hard ones), nothing solved, no hand taken out. The list now, bets / checks:

| | missed | two pair or better | top pair, overpair | smaller pair | draw |
|---|---|---|---|---|---|
| `river-bet` | 131 / 33 | 47 / 47 | 81 / 60 | 49 / 118 | |
| `turn-barrel` | 7 / 7 | 12 / 12 | 48 / 48 | 28 / 130 | 121 / 99 |
| `turn-probe` | 5 / 5 | 4 / 4 | 20 / 16 | 2 / 112 | 107 / 100 |

Who knows only the kind of hand is right in (360 hands each, seeds 501 to 503):

| | level 3: before | after | Hard: before | after |
|---|---|---|---|---|
| `river-bet` | 85% | 62% | 91% | 52% |
| `turn-barrel` | 84% | 63% | 85% | 48% |
| `turn-probe` | 88% | 63% | 89% | 48% |

All limits are met: always checking is right in 42 to 51%, the plain rules in 38 to 52%, so their opposite in at most 62%. Hard hands are as many as before (48 to 63%). New is that 9 to 24% are hands that every simple player gets right; they are what makes the others a question.

**Different from the plan:** while it was built, a stricter line was tried for the new hands (the wrong play has to cost 1.5 or 1.25 times what a grade needs). It left 2 and 9 rivers where a missed hand checks. The line of the grade itself was kept, which is what every other hand is dealt by.
The new hands were not solved again more finely, as a sample of the others was (`late-pack.mjs check` needs the working folder).

**Not covered:** the scarce side runs out first. After some 120 hands of one drill the kinds that have only one answer left come more seldom, not never. Turns and rivers searched for on the device, once the list is used up, are drawn as before.

**In the whole mix** (`choice.mjs`, seeds 1 and 2, made-up players, 250 hands each in Endless, before and after): less can be guessed, but the made-up players are not wrong more often. The beginner is wrong in 48% before and 41% after when it adapts, 48% and 42% on Hard; the low-stakes regular in 42% and 38%, on Hard 38% and 40%; the good player in 15% and 15%, on Hard 12% and 14%. A beginner who always checked weak hands and strong ones now meets hands where that is right.
On Hard, 31% of the first bets on a river (none before) are hands that every simple player gets right, 17% of all hands (14% before). Fewer of the easy ones on Hard would be the next thing to try, with `kind-tell.mjs` as the limit.
Counting hard hands in what a player needs was tried too. The mix followed a leak no faster, so it was taken out.
