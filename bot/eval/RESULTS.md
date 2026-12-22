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

## How exploitable is the pre-trained strategy?

One seat at a time is trained for nothing but beating the finished 60-minute strategy, which every other
seat plays unchanged. The gain is what it wins over the strategy's own play, in bb/100 after rake, at 100 bb.

| Seat | Preflop changes only | Same, attacker may not limp in | Changes on every street |
|---|---|---|---|
| UTG | 20.6 ± 0.4 | 1.3 ± 0.1 | 27.4 ± 0.6 |
| HJ | 16.7 ± 0.4 | 0.3 ± 0.3 | 24.1 ± 0.6 |
| CO | 10.6 ± 0.3 | -0.3 ± 0.3 | 19.4 ± 0.5 |
| BTN | 3.1 ± 0.3 | -1.1 ± 0.3 | 12.7 ± 0.5 |
| SB | 0.4 ± 0.2 | not run | 8.3 ± 0.5 |
| BB | 0.0 ± 0.2 | not applicable | 12.2 ± 0.5 |
| Heads-up BB | 12.6 ± 0.2 | not run | not run |
| Heads-up BTN | 1.3 ± 0.1 | not run | not run |

- From UTG, HJ, CO and BTN nearly all of the preflop gain is a trap: limping AA-88, AK and similar, then punishing
  the raise that follows. The strategy assumes that limpers are weak, as they usually are at low stakes, and raises
  them too freely. Against raise-or-fold opponents no meaningful preflop gain was found.
- Before the fix for limped pots, quick runs gained 120-200 from UTG, HJ and CO. The hole is much smaller, not closed.
- These are lower bounds: the attacker trains for 60-100 s and has only our own bet sizes. The no-limp runs were
  20-40 s, and below zero means that it found nothing.
- The heads-up BB gain has not been explained yet.
- The last column is about the pre-trained strategy alone. Live solving after the flop is not included.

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
