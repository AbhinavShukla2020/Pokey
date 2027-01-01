# Would turns and rivers hold if every source played the measured hands as measured?

January 1, 2027. Pots with one raise to 2.5 bb that only the big blind calls. Counted from files, nothing was solved. Scripts and all figures: `measured-hands/`. **Answer: no, and no test is planned.**
The idea: in `LATE-RANGES.md` the sources lie about 22% apart from us at the turn and too many grades turn. But single hands were measured on exact flops: the big blind's calls (`bb-exact.json`) and the first raises (`close-opens.json`). A source that folds a clear call is wrong, and its vote would mean nothing.

Only the *test* spots of `LATE-RANGES.md` were used, whose verdict is out. Results of its fresh spots were not looked at.

## 1. Where the distance lies

Share of the distance between a source's starting range and ours, mean of `next`, `dec23`, `long`, `s102`, `s103`, `gtopen`:

| Big blind against | apart | clear mark, **the source** is further from it | clear mark, **we** are further from it | call or 3-bet (the mark says only: not fold) | marked close | not measured, rest |
|---|---|---|---|---|---|---|
| UTG | 25.9% | 10% | **17%** | 27% | 43% | 2% |
| HJ | 23.8% | 8% | **19%** | 34% | 38% | 1% |
| CO | 23.4% | 6% | **13%** | 40% | 37% | 2% |
| BTN | 23.8% | 6% | 8% | 46% | 35% | 5% |

The opener is 13 to 14% apart, and 63 to 85% of that is in hands marked close.

- **Sources that are wrong about a measured hand explain 6 to 10% of the big blind's distance.** The rest stays.
- Where a clear mark and the distance meet, **it is mostly our chart that is on the wrong side.**
- Nearly all of the rest is real freedom: hands worth about the same either way, and how often a call is a 3-bet.

With every clear mark put into all sources and into ours (close ones, and 3-bets, as each has them):

| | as they are | mended | between the sources themselves |
|---|---|---|---|
| start, big blind against UTG / HJ / CO / BTN | 25.9 / 23.8 / 23.4 / 23.8 | 17.7 / 19.0 / 18.8 / 21.3 | 30.4 / 24.7 / 25.2 / 23.1, mended 21.4 / 20.8 / 21.3 / 20.5 |
| start, opener UTG / HJ / CO / BTN | 14.4 / 12.6 / 13.3 / 12.7 | 13.3 / 11.2 / 11.7 / 10.2 | 12.6 / 12.3 / 13.2 / 11.9, mended 11.8 / 10.2 / 11.1 / 9.5 |
| **at the turn**, the player further apart | **22.1** | **18.0** | |

At the turn: mending only the sources gives 21.2, only ourselves 21.4. Taking the measured 3-bets as well gives 18.4, no nearer. `gtopen` alone: 23.0, mended 19.5.
The figures at the turn flatter: our play on the flop is kept, and hands that we never hold cannot come in.

## 2. Our own range is not in line with its marks

Combos played the other way, of all that have a clear mark:

| | clear | ours | next | dec23 | long | s102 | s103 | gtopen |
|---|---|---|---|---|---|---|---|---|
| big blind against UTG | 248 | **38** | 23 | 33 | 25 | 31 | 61 | 14 |
| against HJ | 336 | **36** | 7 | 10 | 23 | 32 | 51 | 8 |
| against CO | 444 | **30** | 13 | 21 | 16 | 13 | 46 | 4 |
| against BTN | 498 | **16** | 5 | 0 | 11 | 17 | 47 | 3 |
| opener UTG / HJ / CO / BTN | 792 to 996 | 6 / 8 / 9 / 33 | 0 / 0 / 2 / 0 | 0 / 0 / 0 / 0 | 3 / 5 / 7 / 15 | 7 / 11 / 11 / 24 | 14 / 26 / 37 / 73 | 0 / 0 / 4 / 0 |

- Only `s103`, the short training, does so more in every spot. `gtopen`, a program with nothing of ours in it, goes with our marks more often than our own chart does. That speaks for the marks.
- **The big blind folds too much against UTG, HJ and CO**, above all suited connectors and suited kings: against UTG 54s (folded 83%), 75s, 85s, 96s, 97s, 98s; against HJ 75s, K4s, K5s, K6s, K8s; against CO 75s, K4s, K6s, QJo, A7s. Called though a fold is clearly better: Q3s against UTG, A8o against HJ, T5s and J8o against BTN.
- Openers: A3s folded 71% by UTG, K8s 66% by HJ, K3s 62% by CO; BTN raises J3s 80%, 87o 55%, T7o 44% against the mark. The full list is in `out/count.txt`.
- It costs little: 0.2 bb each time for the big blind, under 0.1 for the opener. With some 480 measured hands a few marks are chance; so many of one kind on one side are not.
- A player is **graded** before the flop by the marks, not by the chart. What is off is the range that stored flops, turns and rivers begin with.

**What follows for the stored flops** (UTG 137, HJ 136, CO 133, BTN 582):

| | UTG | HJ | CO | BTN |
|---|---|---|---|---|
| the big blind's range, mended: width | +18% | +9% | +10% | -1% |
| moved at the start | 12% | 9% | 8% | 3% |
| moved at the turn, the player who moved more | 9% | 8% | 9% | 4% |

- By the rule of `PREFLOP-EXACT.md` stored flops stay valid until a range is 20% wider or tighter. None is, UTG is close. The flop grades held against sources 19 to 32% away (`pot-trust.md`), so a move of 3 to 12% gives no reason to doubt them.
- On turns and rivers a move of 7.4% would by itself turn something like 1.2 to 1.4% of the grades, 0.3 to 0.5% at a large cost (section 3; a guess, no case there was under 10% apart). That is most of what the limits allow, from our own fault alone.
- So **nothing has to be solved again today for the flop grades.** When the charts are next trained, the big blind's defence against UTG, HJ and CO is the thing to mend. New charts end the marks too, which belong to these charts, and the flops of these four pots would then be solved again.

## 3. Would turns and rivers have a chance?

How much turned on the 140 test spots, by how far that source was from us at the turn:

| apart | turn: turned / large | river, no bet | river, facing a bet |
|---|---|---|---|
| 10 to 15% (5 to 7 cases) | 3.2 / 0.3 | 1.8 / 0.5 | 2.5 / 0.9 |
| 15 to 20% (83 to 88) | 3.1 / 0.6 | 3.5 / 0.8 | 3.7 / 1.5 |
| 20 to 25% (224 to 231) | 3.2 / 0.6 | 3.3 / 0.6 | 3.7 / 1.4 |
| 25 to 30% (59 to 62) | 4.3 / 1.0 | 5.5 / 1.8 | 5.0 / 2.1 |
| over 30% (19 to 22) | 6.4 / 2.3 | 9.9 / 4.6 | 6.2 / 3.7 |
| limit, one error included | 1.5 / 0.3 | 1.5 / 0.3 | 1.5 / 0.3 |

Pots after a 3-bet react alike: 2.9 / 0.5 on turns at 20 to 30% (`THREE-TWO.md`).

- **Mended, the sources are 18% apart. There about 2.5 to 3% of the turn grades turn, twice the limit**, and as many or more on rivers.
- Between 15 and 25% it hardly matters how far apart they are. To pass, the turn would need about 9 to 13%, and below 15% there are too few cases to be sure even of that.
- Even if every source played each clearly marked hand *exactly as we do*, 3-bets included, 11.9% would be left. That is copying us, no longer a mend, and it would still be at the edge.

**Is mending an honest test?** In part.
- *For it:* the marks were made before this question, from values and not from agreement; `gtopen` keeps to them without having seen them; and they go against us more often than against most sources.
- *Against it:* they rest on flops solved with **our** ranges on both sides and with few bet sizes. A hand is measured against an opponent who plays our range, so a judge who is mended by it is moved into our world. And they were measured where our chart does not fold nearly always, so there are more of them in the hands that we hold.
- Mending **us** is honest without doubt. Mending a **voter** is acceptable: it is a part of our rule, whatever it is made of, if the judge is not. **Mending a judge is not.** The judge has to stay as it is, `gtopen` above all. It is not needed either: of `gtopen`'s distance 0.2 to 0.5 points at the start are marks it breaks worse than we do.
- So the fair form is ours mended, judges untouched: **21.4%**, `gtopen` 20.3%, against 22.1 and 23.0 today. It changes nothing that counts.

## 4. Decision

**No plan and no hours.** The distance is not made of errors that measurements can take out. It is made of hands worth the same either way, and of calls that could be 3-bets. More marks would not help: a measured close hand stays close.

What can still pass is a rule that **drops the grades which depend on it**, and that is the repair already being judged on the fresh spots of `LATE-RANGES.md`. From 3-bet pots at 20 to 30% (step 2: turns 0.6 / 0.05 with about half graded; rivers about 1.0 / 0.13 with 30% graded) I expect turns to have a fair chance and rivers to grade too few plays. Written without having seen any of its results.
If it passes for turns, mended voters are the one use left for this: they might agree more often and so leave more plays graded. That would be a new rule on new spots, and is not proposed now.

## Not certain

- The reaction is read off other sources at other distances, one line for all hands. What is left after mending is mostly close hands, which could react less than others. Nobody has measured that.
- A mark is two standard errors on 24 flops. The marks the small bet menu could undo are already *close* in the app (`RANGES-3BB-EXACT.md`).
- Hands each source plays under 6% of the time are left out, as in the ranges the flops are solved with.

## To count again

    node bot/eval/measured-hands/classes.mjs > CLASSES.json
    python3 bot/eval/measured-hands/count.py LATE/ranges.json RARE/dump.json AGREE/ranges.json CLASSES.json LATE bot/eval/late-ranges/judge.py

LATE, RARE and AGREE are `late-ranges-2027-01-01`, `rare-check-2027-01-01` and `threebet-agree-2026-12-31` in `bot/data/deep-runs`. The ranges of `gtopen` are read from there and are not in this folder.
