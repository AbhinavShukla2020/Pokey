# Ranges for a raise to 3 bb, both players free

## The plan and its limits, written on 30 December 2026 before any value of it was made or looked at

**Why.** The usual live open is 2 to 3 bb. "Solve this flop properly" can judge turns and rivers of own hands only where both ranges are known, and today that is the 2.5 bb chart.
For 3 bb there are values and marks of the big blind (`BB-SIZES.md`), but no frequencies, and the opener was never free.

**Seen before this was written:** all of `BB-SIZES.md` with its marks, `SMALL-OPENS.md`, `THREEBET-POTS.md`, `VS-THREEBET.md`, and that out of the marks the big blind calls 138 to 241 combos (UTG to BTN), give or take a quarter.
The raw values of those solves at 3 bb are on disk (24 flops: called, 3-bet and 4-bet pots). They start round 1 and count for nothing after it.

**What failed before, and what is taken from it** (`SMALL-OPENS.md`)
- The first try ended with one long training on values solved for other ranges. Those values were off by 0.5 to 2 bb in 3-bet pots. *Here every value that counts at the end was solved for ranges close to the final ones, and that closeness is a limit.*
- The repair (averages, new flops each round) lost little, but too many answers were clearly wrong (2.1 to 2.2% for the big blind against CO and BTN, limit 1%), and its only bet size left single hands open. *Here: three sizes on every street, as the app grades with.*
- Its limits could not see the first fault, because they judged on the training's own flops. *Here the judge is new flops, solved for the final ranges.*

## The game

Six seats, 100 bb, everybody out but the opener (UTG, HJ, CO or BTN; one game each) and the big blind. Rake 5% up to 4 bb, none without a flop, as in the app and all stored flops.
1. Opener: fold or raise to 3. 2. BB: fold, call, 3-bet to 12. 3. Opener: fold, call, 4-bet to 26.4, all-in. 4. BB: fold, call, all-in. 5. The other calls an all-in or folds. Sizes are the charts'.
- *The players in between* are not free. What an open earns when one of them comes in is the charts' own play (`opens`, 300,000 deals a hand, the open set to 3 bb), and so is how often all of them fold. That part has an error of its own, which goes into the error of each open. A limit of the method, and it stays one.
- *All-in* pots: exact chance to win, hand class against hand class, cards in common counted.
- *Pots with a flop*: called (6.5 bb, 97 behind), 3-bet and called (24.5, 88), 4-bet and called (53.3, 73.6). Each solved with the app's three sizes (.33 .75 1.3 / .5 1 1.5 / .33 .75 1.3, raises .75) by the engine the app uses on the device, to 0.14%.

**The values of a hand**: average over the flops, by `weigh()` of `trainer/flop-set.mjs` times the chance that hand and range meet there. What the choice of flops leaves is taken out by equity, as in `VS-THREEBET.md`: exact equity against the range on all 1,755 flops, one slope for pairs, one for suited, one for offsuit hands.

**From values to ranges.** Between rounds the whole game before the flop is solved (regret matching, to under 0.001 bb a player). While it is solved, a hand's value in a pot moves with the other range by that same slope times the change of equity. That stand-in missed a solved move by 35% of its size (`VS-THREEBET.md`). It only finds the next ranges sooner; no result rests on it beyond the limits below.

**A trace of hands outside the range** (weight 0.0015 of the commonest) gets values too: for each action all hands that, by the last values, lose less than 0.5 bb by it, in round 1 all that were solved for `BB-SIZES.md`.

## Flops

- *Working set*: 48, chosen by `choose()` of `flop-set.mjs` with the 36 of `library.json` kept and 12 added, in four quarters by place: 1st, 5th, 9th ...; 2nd, 6th ... Each quarter is spread over the whole.
- *Judging set*: 36 others, chosen in the same way among those that are left. No round sees them. They are solved once, for the final ranges.
- Trips are left out by `choose()` (one flop in 425).

## Rounds

A round solves one quarter, for all four openers and all three pots, for the newest ranges. The ranges of the next round are half those of this one and half the new solution. Four rounds are a lap. **At least two laps**, so everything from the first is replaced. **At most four.**

**Settled**, for each opener, when at the end of a lap
1. the final ranges (the average of the lap's four solutions) and those that each quarter was solved for overlap by at least **90%** in the called pot and **80%** in the 3-bet pot, both players (overlap: sum of the smaller weights over the mean of both sums, as shares of a range);
2. the lap moved the values of call, 3-bet and open by less than **0.03 bb** on average, hands weighted by combos and those further than 1 bb from the best left out.

An opener that is not settled after four laps has no ranges.

**Error of each hand**: every value twice the standard error from leaving out one flop at a time, with the slopes fitted again. The frequency of each hand too: the whole game is solved again with each flop left out.

## The checks

*Before the first round.* **C0, the engine**: 8 stored flops (two for each opener's 2.5 bb pot, exact on Modal, three sizes) solved again here. The value of a hand may differ by at most 0.05 bb on average, and by family by no more than 0.05 bb in one direction. Else the engine is not good enough for this, and it ends.

*At the end*, on the 36 flops not used, each opener by itself:
- **C1** What the final play loses by the new values: open and the big blind's answer at most **0.02 bb** each. Answers to a 3-bet and to a 4-bet are reported; they shape these ranges only at second hand.
- **C2** Clearly wrong (behind by more than two standard errors and more than 0.05 bb), by weight: at most **3%** in those two spots. *The repair had 1%. That limit was for grading the answers themselves before the flop. Nothing here is used for that, and if it ever is, 1% holds.*
- **C3** Two halves: the ranges found from the quarters 1 and 3 alone and those from 2 and 4 alone overlap by at least **85%** in the called pot, both players.
- **C4** The clear calls and folds of `BB-SIZES.md` at 3 bb: at most 2% of them, by combos, played the other way more than half of the time, beyond the two errors joined by squares. AA and KK are 3-bets; 72o, 83o, 94o fold.
- **C5** *Does it matter for what it is used for?* In the test of the 4% rule at 3 bb (a plan of its own, before its first value) every flop is graded once from the final ranges and held against exact solves for the final ranges **and** for those of each half. All three keep the limits of `LATER-STREETS.md`.

C1 to C4 missed: that opener stays without ranges and own hands at 3 bb without a verdict. No limit is changed after a value of the judging set was seen.

## Order, time, power

1. Program, C0, and one round by the clock. **The hours for the whole are reported before the long run starts.** Over about 40 hours: say what can be cut without weakening it. In this step only times, memory and distances are printed, and no hand's value but those of C0.
2. The rounds, in one place of the queue (`slot.sh`), two flops at a time on one core each. Every finished flop is a file of its own; a stop costs at most the flops in work. Before each flop: on the charger, lid open, no heat warning, else it waits. *Changed on 30 December by the user's wish: on battery too, down to 10%. Asked every 25 rounds; a solve under way waits in memory.*
3. The judging set, C1 to C4. Then the plan for C5.
4. 2 bb only after that.

# Results

## C0, the engine: NOT PASSED (30 December 2026)

Jh7s4s and 8c5s3h for each opener, 2.5 bb, against the stored exact flops. The value of a hand is 0.031 bb apart on average (limit 0.05: kept), at most 0.29. By family 20 of 22 keep the 0.05 bb in one direction;
**TT to AA do not: 0.060 bb too low for the big blind, 0.063 for the opener.** Nearly every family is a little too low. By the plan it ends here with this engine as it is set. The limit stays, and no round was started.

- It is two boards, each seen four times, so the size of the lean is known only roughly.
- Not tested: why. The engine puts river hands into 64 groups by strength and lets a small share of slips into the flop play; `steady: 150` in `typed.rs` makes those rarer. Either could cost the best hands. A change of setting would need this check again, on flops it has not seen, with the same limits.

## C0, attempt 2 of 2: the plan, before any solve of it

The first failure stands above. Only the engine's setting or its goal may change, the limits do not. **There is no third attempt.** (A first draft of this section, never run, tried settings without looking for the cause.)

**Step 1, the cause**, on the two boards already seen, BTN's pot:
- R: as before, then on to 2 and 4 times the rounds that the goal took. If the lean of TT to AA goes away, the solves were unfinished.
- S: `steady: 150`, slips get rarer. G: 128 groups of river hands in place of 64. Both to the old goal.

**Step 2, the choice.** A setting is *good* if on these two boards, for each side, TT to AA lean by at most 0.03 bb and no other family of 5% of the hands or more by over 0.04. Taken is the first good one of: S; R with 2 times the rounds; G; R with 4 times. If none is good it ends here.
It is written below and committed before step 3.

**Step 3, the judgement**, once: the eight flops of `ranges-3bb/fresh.json`, each of another kind (paired, two-suited, rainbow, one suit, high and low), two for each opener, drawn by seed 20261230 among the stored flops with three sizes. Limits of C0: 0.05 bb on average; 0.05 bb in one direction for every family of each side, small families too.
Not passed: this engine is out for this work.

**Order of the openers after it** (each is judged by itself, so no limit changes): BTN, then CO; HJ and UTG later.

**Which opener matters most, roughly.** `test/home/live-hands.mjs` (next2) has 30 lines of live hands. *They are made up: a rough weight between openers, no share of real hands.* Of its 28 flop decisions a board, those where only the big blind called one raise:
| | Lines | Flop | Turn | River |
|---|---|---|---|---|
| CO, 3 bb | 2 | 3 | 3 | 1 |
| BTN, 2.5 bb | 1 | 1 | 1 | 0 |
| CO, 5 bb | 1 | 1 | 1 | 1 |
| HJ, 5 bb | 1 | 2 | 1 | 2 |

No line has BTN at 3 bb, so passing BTN alone would not move that count. BTN stays first: it has the most stored flops for the test in `RULE-3BB.md`, which is the plan for C5.

## The clock (30 December 2026)

Solves of one flop, Jh7s4s, to 0.14%, one core each and two side by side, **on battery and with other work on the Mac (load about 20)**, so a quiet Mac may be quicker:
| | Called pot | 3-bet pot | 4-bet pot | Together |
|---|---|---|---|---|
| UTG | 1475 s, 303 MB | 1027 s, 126 MB | 237 s, 48 MB | 2739 s |
| BTN | 1629 s, 323 MB | 739 s, 134 MB | 159 s, 52 MB | 2527 s |

BTN alone, two laps (96 flops) and the judging set (36): 132 x 2527 s = 93 hours of one core, **46 hours in one place of the queue**; four laps 80 hours. One flop only, so rough. A setting that needs twice the rounds doubles it.

## Attempt 2, step 1, as it comes in

- S (`steady: 150`): **not good.** TT to AA still -0.158 bb (big blind) and -0.061 (BTN), as before (-0.155 and -0.063). Rarer slips are not the cause.

- G (128 groups of river hands): **not good.** TT to AA -0.112 bb (big blind) and -0.063 (BTN). *(I first wrote here that the grouping is not the main cause. That was too quick, see R.)*
- *Found while looking* (31 December, before the results of R): both players come out low, together by 0.014 bb on Jh7s4s and 0.034 on 8c5s3h. Same rake, sizes and all-ins on both sides, so it is how a value is read. The engine gives the average over all its rounds, early play and slips included (`read` and `leaf` in `bot/src/live.rs`);
  a stored file gives what a hand earns by its best play against the final play of the other (`"values": "best"`). The first is lower by construction, and more so for hands that win big pots. More rounds should shrink it, which is what R asks. The rule for the choice stays.
- R with 2 times the rounds: **not good.** TT to AA -0.155 bb (big blind) and -0.059 (BTN); the big blind's 77 to 99 (-0.053) and A6s to A9s (+0.052) are over 0.05 too. BTN's lean over all hands fell by about half (-0.009 and -0.015), so the reading explains a part, not the big pairs.
- R with 4 times the rounds: **not measured**, stopped at 02:10. It could not be used: about $19 on Modal (limit $9) or 180 hours on the Mac for BTN alone. From 1 to 2 times the big pairs moved by 0.000 and 0.004 bb.
- *Hand by hand*: sets and small pairs agree. What is off, alike in all settings, is one big pair on a low board: QQ to AA on Jh7s4s (-0.08 to -0.11), 99 and TT on 8c5s3h (-0.08 to -0.22). Finer groups move TT there from -0.22 to -0.15 and more rounds do not. The likeliest cause is how river hands are grouped. Not proven.

**Attempt 2 of 2: NOT PASSED** (31 December). No setting was good, so the eight new flops were not touched and are still unseen. This engine is out for this work. Nothing ran on Modal.

## A stand-in for question F of RULE-3BB.md (decides nothing)

Marks of one opener's 2.5 bb flop used for the next opener's, 12 flops stored for all four, no limits set before: with a line of 6%, 2.3 to 5.2% of the marks given are wrong, with 1.5% 5.2 to 9.0%. The big blind's ranges there overlap by 65 to 76%; the stored 2.5 bb ranges and my guess at 3 bb by 68 to 73%.
The limit of F is 1.5%, so this speaks **against** a pass.

## The rounds on Modal (31 December 2026, before anything is started there)

Decided by the main session: if C0 passes at attempt 2, BTN's rounds run on Modal, **$9 at most in all**, account-wide stop $200, nothing billed. If C0 does not pass, nothing runs there. Program: `ranges-3bb/cloud.py`; the plan, its order and all limits stay as they are.
1. *A paid trial, at most $0.50*: the program is built there and solves BTN's three pots on Jh7s4s, with the settings the Mac used for the clock, and once more with the settings that were chosen.
   - **The machines agree** if with the same settings no hand of 5% weight or more differs by over 0.05 bb, and by at most 0.01 bb on average, in each pot. Else it stops.
   - **The price**: the three pots with the chosen settings, times 132 flops (two laps and the judging set), times 1.15 because Jh7s4s is one flop of many. With what the trial cost and $0.60 for the driver it has to stay within $9. Else it stops.
2. *The rounds*, each solve kept as it ends. After every round the program itself reckons what is still to come, and ends if that would not fit. Four laps may not fit; then BTN has no ranges from this run.
3. *The judging set* and C1 to C4, once, by `step.mjs judge`, written and tried on made-up data before a real value was there.
The Mac checks the account every ten minutes only while it is awake; the limit of $9 is kept by the program there.
