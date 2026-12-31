# Results

## How well do Claude models play GTO?

36 postflop spots from six boards (single-raised and 3-bet pots, 100 bb, 12 per street, half of them
facing a bet), solved exactly to within 0.3% of the pot. Each model got the spots cold, in three
batches of 12, at high effort: both ranges, the allowed bet sizes, and an instruction to play the
equilibrium. They could read the question file and nothing else; logs confirm no other tool was used.

| Player | EV lost per decision | 95% range | Main choice GTO-approved | Blunders |
|---|---|---|---|---|
| Solver | 0.1% of pot | 0.0-0.2 | 100% | 0% |
| Opus 5.6 | 1.6% | 0.8-2.6 | 89% | 6% |
| Fable 5.2 | 1.9% | 1.0-2.9 | 89% | 6% |
| Sonnet 5.6 | 2.1% | 1.1-3.5 | 89% | 3% |
| Haiku 5.5 | 4.3% | 2.2-7.1 | 78% | 8% |
| Always check or call | 4.9% | 1.9-8.6 | 69% | 14% |
| Random | 11.1% | 7.6-15.2 | 58% | 28% |

*GTO-approved*: the solver takes the model's favourite action at least 10% of the time, or it costs
under 0.5% of the pot. *Blunder*: the favourite action costs over 10% of the pot.

- Opus, Fable and Sonnet cannot be told apart with 36 spots. Haiku is clearly worse than Opus and Fable.
- The top three are strong on the river (0.4-0.7%) and weaker on the flop and turn (2-3.4%).
- Shared mistakes: calling too loosely with overcards and a gutshot, and betting aces on 8-7-6 where the
  solver checks 99% of the time.
- One attempt per model, so the ranges cover luck in which spots were chosen, not run-to-run variation.
- One answer left off a trailing zero frequency; it was read as zero.

Reproduce: `python3 eval/grade.py eval/key.json eval/answers`. Questions are in `quiz.txt`.

## How far is the solver from true GTO?

| Part | Check | Error |
|---|---|---|
| Exact solver (heads-up) | Independent linear program, 8 river spots | 0.002% of pot on average, 0.005% at worst |
| Limited bet sizes | Opponent gets many more sizes, 3 rivers and 3 turns | 0.26% on the river, 0.39% on the turn, 0.8% at worst |
| Fast flop solver, 1.5 s | Exact flop solution, 4 boards, while training used the same CPU | 0.32% on average, 1.15% at worst |
| Multiway solver, 2 players | Exact solver, one spot per street | under 0.3% |
| Multiway solver, 3-4 players | What one player could gain alone, 5 river spots | 0.09% |
| Pre-trained strategy, multiway rivers | Same measure, same spots | 14% (overstated, see below) |

- The turn sizes test was itself only solved to 0.1-1.2%, so its figure is approximate. So is the fast
  flop test: the "exact" side was solved to 1.7-5.4% on those boards.
- The 14% is a pessimistic figure: the test ranges are not the ones that strategy expects, and spots it
  never trained on count as random play.
- All postflop answers are only as good as the ranges going in. Those come from the pre-trained
  preflop strategy, tested in the next section.
- With three or more players no solver can promise an equilibrium, or that playing one is unbeatable.
  Multiway turns and flops are measured in the next section.
- No comparison against another poker solver was made.
- The multiway solver needs time. Holding the best possible hand against a big bet or raise, it folded more than
  1% of the time in 0 of 24 tries with 1.5 s, 2 of 100 with 0.4 s, 16 of 240 with 0.1 s and 74 of 1,200 with almost
  no time, sometimes nearly always. The bot now gives a flop up to 30 s, a turn 15 s and a river 6 s, and always does a minimum of work.

### Multiway turns, judged exactly

What the worst-off player could still win by changing only their own play, in % of the pot. Three players, full
ranges, 100 bb, every river counted, one seed. `pokey-exact wide turn` in `bot/exact`, which groups no hands.
Budgets are processor seconds: ten cores for 3 s are 30.

| Spot | 2.5 s | 10 s | 30 s | 120 s |
|---|---|---|---|---|
| Raise and two callers | 9.1% | 5.5% | 3.3% | 1.1% |
| Button and both blinds | 11.4% | 7.0% | 5.3% | 1.6% |
| Limped | 21.3% | 11.1% | 7.2% | 3.7% |

- Nearly all of it sits on rivers as the turn solve pictures them. Changing turn play alone gains 0.1-0.2% after 120 s
  and 0.1-0.4% after 30 s, and the bot solves each river again when it comes.
- The solver's own estimate, `gain`, now sees every hand on the next street and agrees with the exact figure to within about
  0.2% on turns. The older one grouped hands as the solver does and read about ten times too low.
- On flops `gain` still groups hands on the river, so there it reads too low.
- **Multiway flops are much less accurate.** After 300 processor seconds (30 s on ten cores) the worst-off player could
  still win 23% and 30% of the pot in two spots, judged on only 2 of 49 turn cards, which overstates it. About a fifth
  to a third of that comes from flop play alone. The bot solves the turn again when it comes.

### Three-way flops with marks: the best play later counts too (31 December 2026)

The app marks big mistakes on eight three-way flops (button against both blinds). Until today a play was marked where in both of two solutions the solution's own figures put it more than 20% of the pot
behind the best play and the exact judge more than 10%. Both figures let the player go on after the play as the solution does. A hand that never makes a play has learned nothing for what follows it, so
such a figure can call a play far worse than it is.

**This was known and not used.** The judge has always written a second figure beside the first, with the best play on turn and river. The tests of the marking rules (branch three-way-flops, this file)
reported it "without a say", also where it was clearly worse, and the marks went into the app without it. That was a mistake.

Now a mark also needs more than 10% by that second figure, in both solutions. Nothing else changed, so marks only went away:

| Flop | Marks before | Taken away | Marks now | Of those taken away: under 1% behind in at least one solution |
|---|---|---|---|---|
| AhJd3d | 12,794 | 597 | 12,197 | 237 |
| KhJsTd | 7,272 | 248 | 7,024 | 21 |
| KcTc7d | 10,902 | 520 | 10,382 | 214 |
| Js8s4c | 11,341 | 990 | 10,351 | 448 |
| AhTh6s | 11,113 | 628 | 10,485 | 357 |
| Qs9c4c | 11,984 | 608 | 11,376 | 255 |
| JhTh9c | 10,877 | 632 | 10,245 | 222 |
| JcTd4c | 11,558 | 646 | 10,912 | 300 |
| **All** | **87,841** | **4,869** | **82,972** | **2,054** |

- 2,799 of the marks taken away were on bets and raises, 2,070 on checks and calls, none on folds.
- The two solutions and their judges are the same as before; nothing was solved again. The changed rule has had no test of its own on new flops. It is the tested rule with one more condition.
- **Still open:** later decisions on the flop itself (a check that is bet into, a bet that is raised) go by the player's own play in both figures. The kept files cannot settle that.

## How exploitable is the pre-trained strategy?

One seat at a time is trained for nothing but beating the finished strategy, which every other seat plays
unchanged. The gain is what it wins over the strategy's own play, in bb/100 after rake, at 100 bb, with changes
before the flop only. "Before" is the first strategy, trained for 2 and 6 players (`data/blueprint.bin`); "after"
is the 7-hour run for 2 to 8 players of 22 December 2026. Both were attacked with the same effort and seed.

| Seat | 6 players, before | after | 8 players, before | after |
|---|---|---|---|---|
| UTG | 247.6 ± 1.5 | -0.1 ± 0.3 | 248.5 ± 1.5 | 1.3 ± 0.3 |
| UTG1 | | | 271.3 ± 1.4 | 0.7 ± 0.3 |
| LJ | | | 291.3 ± 1.3 | -0.1 ± 0.3 |
| HJ | 233.2 ± 1.3 | -0.3 ± 0.3 | 154.2 ± 1.1 | -0.4 ± 0.3 |
| CO | 184.4 ± 1.1 | -1.3 ± 0.4 | 121.3 ± 0.9 | -1.5 ± 0.4 |
| BTN | 122.6 ± 0.8 | -1.7 ± 0.5 | 79.7 ± 0.7 | -2.2 ± 0.5 |
| SB | -2.5 ± 0.4 | -1.2 ± 0.6 | -4.6 ± 0.4 | -4.0 ± 0.6 |
| BB | -5.2 ± 0.4 | -5.8 ± 0.5 | -7.8 ± 0.5 | -8.4 ± 0.5 |

Heads-up: BB 10.4 ± 0.5 before, 0.5 ± 0.4 after; BTN 3.9 ± 0.5 before, -1.3 ± 0.4 after.

- These are lower bounds. Below zero means that the attacker found nothing with this effort, not that there is
  nothing. It says least about the blinds, whose decisions take longest to learn.
- The large gains were a trap: limp strong hands, then punish the raise. Training now has seats that learn to do
  so. What is left from UTG and UTG1 at eight players is the same trap; more hours did not remove it.
- The heads-up BB gained by raising every button limp, because the reply was shared with full tables, where limpers
  are stronger. Heads-up now has its own entries.
- The price: raises over a limper are cautious. After an UTG limp at six players CO raises 7% and BTN 11% (28% and
  34% before). Against someone who limps ordinary hands and never traps, folding here costs about 1 bb per decision,
  0.2 more than before. Against weak limpers raise more hands than the strategy says.
- Changes after the flop have not been attacked again. The first 60-minute strategies lost 8 to 27 bb/100 to that.

Hands that enter less often than a weaker hand of the same kind (`examples/steady.rs`), at 2, 6 and 8 players: 15,
261 and 500 before, 0, 20 and 38 after. Choosing between folding and playing in pots with several callers, against
the new strategy at eight players, in bb lost per decision:

| Decision | Before | After |
|---|---|---|
| BB against an open and 2, 3, 4, 5 callers | 1.10, 1.37, 1.29, 2.24 | 0.19, 0.16, 0.25, 0.30 |
| Next to act behind an open and 2, 3, 4 callers | 1.92, 2.17, 1.52 | 0.23, 0.24, 0.85 |
| Behind 1, 2, 3, 4, 5 limpers who never trap | 0.79, 0.60, 0.88, 0.50, 0.22 | 1.00, 0.65, 0.96, 0.58, 0.09 |

The opponents here are the new strategy itself, which favours it somewhat.

## Correcting the play before the flop by exact flops: worth too little, not applied

The values that the training learns for 3-bet pots come from hands in 200 groups a street. The idea: solve flops
exactly, compare each hand's value with what the strategy's own play makes of it (`examples/gap.rs`, no sampling),
add the difference where a 3-bet is called, and train only the play before the flop on it.

**BTN against a 3-bet from BB**, opens to 2.5 bb, 3-bets to 12.5, 100 bb, 240 flops chosen in equal steps, two halves:

| Correction, judged on the other half | Average gap per hand in bb, BB / BTN | From chance alone |
|---|---|---|
| None | 0.72 / 0.66 | 0.12 / 0.12 |
| Average of the kind of hand | 0.28 / 0.27 | same |
| Hand by hand | 0.11 / 0.12 | same |
| Hand by hand, pulled towards its kind | 0.14 / 0.15 | same |

- So the correction itself holds. Applied before the flop it is worth 0.27 ± 0.01 bb per 100 hands at a table of six,
  both players together, or about 0.045 for one player. The limit set beforehand was 0.3. Against a second run without
  the correction the gain would be about 0.32, so it is a close call. It also counts on exact play after the flop.
- 34 of 169 hands of BB and 26 of 94 of BTN moved by over 20 points. Between two runs without it 18 and 15 did.
- The gap is not a loss: both sides are played by the strategy. How much its play after the flop would lose to a
  strong opponent was not measured here.
- One round only. Whether the answers settle over several rounds was not tested.

**BTN against a 3-bet from SB** was stopped after 2 of 240 flops, so there is no result. On 12 flops, with much noise,
the average gap was 0.75 for SB and 1.06 for BTN.

What to keep in mind for other tests:

- 12 flops are too few to judge single hands: with no error at all they would show 0.24 to 0.63 bb. It takes 220 to 480
  to bring that under 0.1.
- Exact solves to 0.5% of the pot in place of 0.25% take 27% less computing and move a hand's value by 0.03 bb.
- With nothing grouped, the training of a single line agrees with the exact solver (within 0.03 ± 0.04 bb in all).

## Does exploiting opponents help?

Pre-trained strategy with and without reads, bb/100 after rake, at a 6-max table with five opponents of
one type. Reads come from 3,000 hands watched beforehand. Measured with a 16-minute training checkpoint.

| Opponents | GTO | With reads |
|---|---|---|
| Stations (call too much) | 20 ± 24 | 108 ± 25 |
| Maniacs | 37 ± 24 | 46 ± 25 |
| Nits | 10 ± 7 | 11 ± 7 |
| Tight-aggressive regulars | 7 ± 10 | 8 ± 11 |

- Only the station result is a clear gain; the others are within noise.
- At a mixed table: GTO 10, reads after 50 hands 11, 200 hands 14, 1,000 hands 21 (each ± 15).
- Heads-up against a station the pre-trained strategy alone loses money (-20 ± 9) and reads bring it to
  about break-even (-2 ± 8), after rake. Live solving is not included in any of these numbers.
- The opponents are simple scripts. Real players will differ.
