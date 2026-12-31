# River groups of the device engine

**Where it stands (31 December 2026): stopped after step 1, because the project is being wrapped up. The app's engine is unchanged and nothing here is to be merged.** The figures are at the end, under "Step 1, judged"; what to do next, and its cost, is the last section.

## The plan

Written on 31 December 2026, before anything was changed or run. Branch river-groups, from joint-engine-2 (3d0c19cb). Engine: `LiveSolver` in `bot/src/live.rs`.

## The fault

Against the stored exact flops with three bet sizes, one big pair on a low board is worth too little: QQ to AA on Jh7s4s 0.08 to 0.11 bb, 99 and TT on 8c5s3h 0.08 to 0.22 bb (BTN's 2.5 bb pot, `RANGES-3BB.md` on ranges-3bb).
Twice the rounds or rarer slips change nothing. 128 groups in place of 64 help only one of the two sides, from 0.22 to 0.15 at the worst hand.

**The suspicion, not proven.** On the river a hand plays by its group, and a group is three things: how much of the other range it beats (64 steps), the turn card, and one of six kinds of river (flush card, pair, or how many cards of the board are higher).
- An ace, a king and a queen after 8c5s3h2d are one kind, and so is a card that fills a straight and one that does not. All of them share one table, though the other range hits them quite differently.
- The share beaten is counted against the range *before the flop*, not the one that is left. After bets and calls most hands that are left can lie in few of the 64 steps.

One pair that is asked to call is what suffers first when such rivers are played alike.

## Step 1: is it the grouping at all?

On the two seen boards, BTN's pot, each to its own estimate of 0.14%. Costs do not matter here; these are for measuring only and are never a candidate.
- **T**, today, with seeds 1 and 2: how far two solves differ by chance.
- **D1**, a table for every single river card, 64 steps.
- **D2**, today's kinds, 250 steps.
- **D3**, both, if the memory of this Mac allows it (at most 3 GB for one solve). If not, D1 with as many steps as fit, and that is said.

D1 to D3 get as many rounds as T took or more, since finer tables learn more slowly: they go on until the lean of a family moves by less than 0.01 bb over the last third of the rounds, at most four times the rounds of T.

**The grouping is the cause** if the best of D1 to D3 takes away at least half of the lean of the pairs above the board, on both boards and for both sides together. Otherwise this work ends here, with that as the result, and nothing in the engine is changed.

## Step 2: a repair that costs little

Only what step 1 points at, and at most these four, tried in this order:
1. **Kinds of river that tell more apart**: whether the card fills a straight, and the rank of a card higher than the board. As many tables as fit.
2. **Steps where the hands are**: the steps laid by the range that comes to the river after the flop and turn, not by the one before the flop.
3. Both.
4. Fewer steps with more kinds, so that the memory stays as it is.

Developed on the two seen boards, and checked on two of the 24 raised-pot flops that others used up before: utg-bb 7s5h3h and co-bb Th8h2h (if one is stored without three sizes, the next low one of `any-flop-used.json` by name).
Taken is the first that is **good** on those four:
- TT to AA lean by at most 0.03 bb for each side, and no other family with 5% of the hands or more by over 0.04;
- no family with 5% of the hands or more is further off than today by over 0.01 bb;
- time and memory as below.

None good: it ends here. The one taken is written down and committed before step 3.

## Step 3: the verdict, once

The eight flops of `ranges-3bb/fresh.json` (branch ranges-3bb), which nobody has solved with this engine for this work: hj Jh9s9h, hj 7s5s5h, btn AdKh5s, utg Ts5c4d, co AdJc2c, btn Td4c2c (first Th9s4s, see below), utg Ad8d4d, co Ts7h6h, each against the big blind.
AdJc2c is also in the fresh list of any-flop, there for BTN, so with other ranges; its result is not passed on to me before this verdict.
Today's engine and the new one solve all eight, same seed, same goal. **Passed** only if all hold:
1. *Right values* (the limits of C0): the value of a hand 0.05 bb apart at most on average, and no family of either side leans by over 0.05 bb, small ones too.
2. *Equal or better than today*: apart on average by no more than today's engine, over the eight, and on no flop by over 0.01 bb more.
3. *Equal or better play*: the true loss of its flop play, by the exact program (`typed held`), no higher than today's by over 0.05% of the pot for any player, and at most 0.3%. The small solver's own check (`held.rs`) does not count, since it groups rivers itself.
   The exact program does not fit in this Mac's memory. Until it has run elsewhere, 3 is **not measured**, the verdict is "not finished", and nothing goes into the app.
4. Time and memory as below.

*Noted on 31 December, before any result of step 1*: without regard to suits, AdKh5s, Th9s4s and Ts7h6h are also in the wide list of boards that some plan or test on any branch once named (`any-flop-2-used.json` on any-flop), as AdKs5h, Td9h4h and Td7c6c.
None of the eight is one of my four boards for developing, in any suits, and none has served for choosing a river grouping. So all eight stay, and the report says this.

*Corrected the same day, still before any result of step 1 and before any solve of step 3*: Th9s4s is out. As Td9h4h it is one of the ten spots of `trainer/engine/src/bin/flopcheck.rs`, which compares numbers of groups and rivers, and is of the day on which today's grouping was made. It was probably used for that, in a 3-bet pot; there is no record.
Its place goes to **btn-bb Td4c2c**, of the same kind and opener. Drawn by `ranges-3bb/redraw.mjs`: of the 78 stored ones the 52 whose board nobody has named in any suits, the smallest sha256 of "river-groups " and the id. The other seven stay: a search of all branches found no device solve of them that chose a setting.

There is no second go on these eight. No limit is changed after a value of step 3 was seen.

## Time and memory: at most 1.3 times today

- *Time*: processor time to the goal of 0.14%, summed over the flops, new against today, each pair one after the other on the same core. At most 1.3 times, and on no flop over 1.6 times. Wall clock is noted, but the Mac is busy.
- *Memory*: the engine's own count, at most 1.3 times on every flop. Also, **no flop that fits into the app's 300 MB today may stop fitting**, over all stored raised-pot flops. That is the harder limit: many need 200 to 300 MB now.
- *Mac*: the native program and the wasm engine. *Phone*: here only the wasm engine with one worker, which is the same code. A real phone is not measured by this, and the report has to say so.
- More kinds cannot simply mean more tables, therefore. `budget` already lowers the steps when memory is short: the steps that are really used are noted for every flop.

## What else must hold

- Everything new is behind settings in `Config`. With the defaults the engine gives today's answers to the last digit (checked by a test) until the switch.
- One worker and several give the same answer, as now.
- One engine source: this branch touches `kind`, `KINDS`, `Runout::new`, `Config` and the sizing and looking up of river tables in `live.rs`, nothing in `solver.rs`. The app's built engine is not changed here.
- The running any-flop test judges today's grouping. A new grouping makes it necessary to run that test again, on flops of its own, before Study could show such a flop.
- No grades come from this. `MORE.on` for raises to 3 bb stays off; a pass only allows the plan of `RANGES-3BB.md` to be taken up again.

Every job goes through the queue, two cores at most, not with the lid closed or the Mac hot. Nothing on Modal unless it is granted.

- The next any-flop test (`any-flop-2.md` on any-flop) waits for step 1. Its thirty flops are not touched here, and the results of its first test are not opened before the verdict, because AdJc2c is among them.

# Results

## Step 1, as it comes in (31 December 2026)

Values against the stored flop, in bb; by the hands met. Programs: `trainer/engine/examples/pairflops.rs` (`apart`, `buckets`, `seed`, `rounds`). With the new setting off the engine gives the old values on both boards.

- **T**, two seeds: a family differs by at most 0.009 between them. Over the board BTN has -0.093 and -0.100 on Jh7s4s, -0.064 and -0.063 on 8c5s3h; the big blind -0.183 and -0.180 on 8c5s3h (it has no such pair on Jh7s4s).
- **D1**, a table for every river card, Jh7s4s, 64 steps, 1936 MB: BTN's pairs over the board -0.047, -0.095 and **-0.099** after 975, 1950 and 2925 rounds. The lean is as large as today's, and the last third moved it by 0.004, so it was stopped there.
  Playing unlike rivers alike is **not** the cause on this board. As the rule asks for both boards, D1 has failed; 8c5s3h was not solved with it.
- **D2**, 250 steps, 1077 and 1371 MB. BTN's pairs over the board: Jh7s4s -0.090, -0.094, **-0.090** after 975, 1950 and 2925 rounds; 8c5s3h -0.058, **-0.054** after 1200 and 2400. The big blind's 99 and TT on 8c5s3h: -0.083, **-0.071**, where today has -0.18. Settled, so stopped there.
  Finer steps take more than half away for one player on one board, and next to nothing for BTN on both. D2 has failed.

**An extra comparison, written before it is run. It decides nothing in this plan**, it is to say where else to look. Menu a (few bet sizes, `RANGES-3BB-EXACT.md`) on both boards, BTN's pot:
- the exact solver to 0.1%, its values read twice: both players' final play (*average*), and a hand's best play against the other's final play (*best*, as in the stored files);
- the device engine with the same sizes, 64 and 250 steps, to 0.14%.
If *best* is above *average* for the big pairs by as much as the lean, the lean is in how the two are read, not in the engine. If the engine is as low against *average* too, it is in the engine. The menus are the same, so that cannot be a reason.
- **D3**, both, 103 steps (what fits in 3 GB), Jh7s4s: BTN's pairs over the board -0.090 and **-0.094** after 1950 and 2925 rounds. D3 has failed.

**The extra comparison, first part** (menu a, the engine against the exact *average*): the lean is there too, so the menus are not the reason. BTN's pairs over the board -0.077 on Jh7s4s with 64 steps and -0.072 with 250, -0.039 and -0.030 on 8c5s3h; the big blind's 99 and TT there -0.159 and -0.077.
The *best* reading is missing, the build had it switched off; it is run again.

**A gap in step 1, found before it was judged.** D1 to D3 still play hands of the same strength alike, whatever suits they hold. So they cannot say that "the grouping" is not the cause. Added, on menu a, where a solve takes a minute:
- **D4**: no grouping at all, every hand by itself on every river card, 975, 1950, 2925 and 3900 rounds. By the same rule: at least half of the lean gone on both boards, both sides together, against 64 steps on menu a.
- Also with menu a: D1 and D3 as before, to see what each part does.
If D4 fails, the grouping is cleared for good. If it passes where D3 fails, the suits of equal hands are the cause, and **none of the four repairs of step 2 touches that**: then this plan ends as well, and another repair needs a plan of its own.

## Step 1, judged

Lean of the pairs over the board, bb. Full tables: `river-groups-out/three-sizes.txt` and `small-menu.txt`.

**With three bet sizes, against the stored flops**, at the most rounds each had:
| | BTN, Jh7s4s | BTN, 8c5s3h | Big blind, 8c5s3h | Memory |
|---|---|---|---|---|
| Today, two seeds | -0.093, -0.100 | -0.064, -0.063 | -0.183, -0.180 | 331, 421 MB |
| D1, a table for every river card | -0.099 | not solved | not solved | 1936 MB |
| D2, 250 steps | -0.090 | -0.054 | -0.071 | 1077, 1371 MB |
| D3, both, 103 steps | -0.094 | not solved | not solved | 3070 MB |

D1 to D3 fail by the rule: at least half had to go on both boards, and on Jh7s4s nothing goes.

**With few bet sizes (menu a), against the exact solver's average**, 3900 rounds:
| | BTN, Jh7s4s | BTN, 8c5s3h | Big blind, 8c5s3h | Memory |
|---|---|---|---|---|
| Today, 64 steps | -0.082 | -0.041 | -0.160 | 43, 50 MB |
| D1 | -0.072 | -0.033 | -0.003 | 154, 240 MB |
| D3, 250 steps | -0.059 | -0.022 | -0.003 | 528, 856 MB |
| **D4, no grouping** | **-0.039** | **+0.003** | **+0.004** | 1373, 2286 MB |

What this says:
- **The lean is real.** It is there with the same bet sizes on both sides. How the values are read explains little: the exact solver's *best* is above its *average* by at most 0.014 bb in any family.
- **The grouping is the cause on 8c5s3h.** Without it nothing is left, for either player.
- **On Jh7s4s it is about half.** 52% goes, just over the line of half, and two seeds of today's engine differ by 0.007, so this is no safe pass. What makes up the other half is **not known**. It is not the river play of single hands, the bet sizes, the reading or the number of rounds.
- By the rule written before: D4 passes, narrowly, and D3 does not. So part of the fault is that hands of equal strength are played alike whatever suits they hold. That fits the other sign on this two-suited board: A2s to A9s come out too high there (BTN +0.09, without grouping +0.03).
  This reason is an inference from D4 against D3. A repair by suits was not tried.
- None of the four repairs of step 2 touches the suits. **So this plan ends here.** Steps 2 and 3 were not begun, and none of the eight flops was solved.

Limits of this: two boards, one opener, one seed for D1 to D4. D4 was only run with few bet sizes; with three it would need roughly 20 GB on Jh7s4s and over 30 on 8c5s3h.
After the setting for D4 was put in (groups became 16-bit numbers), it was not checked again that the default answers are the old ones to the last digit. Before that change they were.

## If somebody goes on

1. **A new plan first**: groups that also ask whether a hand holds a card of the flush suit, and D1's finer kinds of river. For developing, menu a: a solve to 3900 rounds takes 3 to 7 minutes of one core, and the exact solves of both boards are repeated in 8 (3.1 GB). Another two or three two-suited boards should be added, since half of the lean on Jh7s4s has no cause yet. *About half a day on this Mac, no money.*
2. **Memory is what will decide.** Each split by suit doubles the river tables, and many flops need 200 to 300 MB of the app's 300 already. Steps would have to go down for it.
3. Only if that is good: the eight flops of step 3 with both engines, about 5 hours of one core; and their true loss by the exact program on Modal. *Roughly $4*, reckoned from the $1.20 that five such checks were put at for any-flop, never run. Nothing of it was spent.
4. Then the any-flop test again (`any-flop-2.md` on any-flop), because it judges today's grouping.

If nobody goes on: today's grouping stays, the device's prices stay out of grades, and raises to 3 bb keep no ranges of their own (`RANGES-3BB.md`).

**To run it**: `cargo build --release --example pairflops --features measure` in `trainer/engine`, then `pairflops JOBS.jsonl DIR THREADS` with the lists in `river-groups-out/` (folder t1 for jobs-t1.jsonl, and so on), then `ranges-3bb/groups-look.mjs` and `groups-small-menu.mjs`. Run the exact solves (`jobs-ea.jsonl`) with one thread of jobs and `RAYON_NUM_THREADS=2`.
