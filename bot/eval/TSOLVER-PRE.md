# Our grades before the flop beside TSolver's charts

Plan, January 1, 2027, committed before its count. Scripts: `tsolver/`. Nothing is solved. TSolver 1.1 (41), by its own command line (`tslove-cli presets`), with its maker's permission as the user reports it. **For comparison only: none of its numbers goes into an app file, and only what the command line prints is used.**

## What it is

Six seats, 100 bb, opens to 2.5 bb, two sets: without rake, and "NL500" with 5% up to 0.6 bb. Ours: 5% up to 4 bb. Other differences:
- **Only one player may call a raise**; every flop has two players. By itself this favours a 3-bet over a call for those with others behind them: a caller can be squeezed but never gets company, and whoever comes after a call has to raise or fold.
- 3-bets to 8.5 bb in position and 11 out of it, ours 7.5 and 10.
- It gives ranges, no values. What a hand does there is a frequency; what it is worth is not known.

**Seen before this plan** (the coordinator's quick look): with rake its opens contradict no clear mark at UTG, HJ and CO and one at BTN (53s). Its 3-bets are far more than ours, like GTOpen's: against UTG 7.8% from HJ and 7.7% from SB. Not seen: anything about the big blind by hand, and any count below.

## 1. First in

A mark is *clear* where one play is right and the other wrong. Marks of today, and apart from them those of the 151 hands that went with "The cut" (`CALL-SOURCES.md`).
- **By what it does.** Contradicted where it plays at least half the time what we call wrong. In each set; what it would cost by our own stored value is given beside it.
- **By value.** TSolver as a further source in the count of `CALL-SOURCES.md`, each set by itself: everybody folds, calls, 3-bets or squeezes as often as there, each way keeps our value. *Turned* as there: a right play clearly worse, a wrong play better. Given with how much the other play is ahead. GTOpen is run beside it and must come out as it did before.
- That count overstates the harm of more 3-bets, as said there. A hand that only it turns is a candidate to go by the rule of the cut ("any source, by any size"), no more.

- **A stand-in, run before TSolver**: our own chart put into its game (one caller, no squeeze). It opens up 1.0 to 2.3% of today's marks, all towards opening, since pots with three players cost an open. So a hand that the stand-in turns as well is the rule's doing and not evidence. GTOpen's figures of `CALL-SOURCES.md` come out again to the last digit.

## 2. The big blind against one raise, 2.5 bb

Fold = what it neither calls nor 3-bets. Hand by hand, each graded play of today:
- **Contradicted**: the *only* right play is made less than 15% of the time there and another one most; or a play we call wrong is made at least half the time.
- **Strong** if in both sets, *weak* if in one.
- **Rake.** With 0.6 bb in place of 4 a call is worth more. So "we fold, it calls" can be the rake; "we call, it folds" cannot, it is so in spite of it. In the same way a 3-bet often ends the hand without rake and gains by ours: "it calls, we 3-bet" can be the rake, "it 3-bets, we call" cannot.
- Where we have our own value for a call over a fold, what its play would cost by it is given.
- Also *turned* and *large* as in `ONE-RAISE-SOURCES.md` (made 15% / 5%), GTOpen beside it, without hands with two right plays. No limits are set: a frequency is no proof against a solved value.

## 3. Do our trainings 3-bet too little?

Share of 3-bets and calls for all 14 pairs of opener and player behind, in each source.
- *Too little*, if both outside programs 3-bet at least a third more than the mean of our five (`app`, `long`, `s102`, `s103`, `next`; `dec23` apart) in at least 10 of 14 pairs.
- *In which hands*: where both 3-bet it at least 30 points more often than the mean of our five.
- *How much the rule of one caller can explain*:
  - the **big blind** has nobody behind and closes the action: the rule changes nothing for its choice. A gap there is not the rule's.
  - **GTOpen** lets others call and has our rake and our sizes. What it shares with TSolver is not the rule's either. At most TSolver's surplus over GTOpen is.
  - the two sets of TSolver against each other give what rake does.
- *Length of training*: deals are known for `s103` (26 million), `app` (about 50), `s102` (75), `long` (102) and `dec23` (1,980, later rules). Does the share of 3-bets rise with them among the first four, which differ in nothing else? `dec23` cannot tell length from rules.

## 4. What to test next

A plan with hours, no runs.

---

# Result (January 1, 2027; plan and scripts 4ecd76e9, run once)

The full output is kept in `bot/data/deep-runs/call-sources-2027-01-01/tsolver/ts-out.txt`. What was looked at only afterwards (`tsolver/after.py`) is marked so. No grade was changed by the count itself; what was decided on it stands under "What I would take away". TSolver's charts are an approximation too: where it disagrees that is a question, not an answer.

**Permission.** The user reports that TSolver's maker allows any use, publishing its numbers included. The message itself was not seen for this document. GTOpen's numbers stay for comparison only.

## 1. First in

**By what it does, the quick look holds.** Clear marks contradicted:

| | Marks of today, clear | with rake | no rake | Hands of the cut, clear | with rake | no rake |
|---|---|---|---|---|---|---|
| UTG | 62 | none | none | 42 | none | none |
| HJ | 93 | none | none | 15 | none | KTo |
| CO | 76 | none | 64s | 18 | none | none |
| BTN | 120 | 53s | 53s, 43s, 87o | no cut | | |

- At BTN it opens what we fold: by our value 53s costs 0.14 bb, 43s 0.10, 87o 0.07. GTOpen folds all three. Of our trainings `long` opens 53s about half the time.
- The cut took 75 clear hands away at UTG, HJ and CO; with rake TSolver contradicts none of them. That is no reason to bring them back: how often a chart opens does not test what an open is worth.

**By value, in the count with others behind** (turned / large, %; GTOpen and `dec23` come out as before):

| | Before the cut: GTOpen | TSolver, rake | no rake | Marks of today: TSolver, rake | no rake |
|---|---|---|---|---|---|
| UTG | 9.8 / 7.3 | 11.2 / 9.4 | 14.0 / 13.5 | 0.3 / 0 | 4.8 / 3.9 |
| HJ | 10.1 / 6.1 | 12.5 / 8.6 | 16.0 / 13.0 | 1.9 / 0 | 4.8 / 1.9 |
| CO | 11.6 / 4.0 | 17.2 / 13.4 | 18.8 / 17.6 | 4.8 / 3.9 | 5.9 / 5.9 |

GTOpen and `dec23` are at 0 on today's marks because they chose them.

With rake TSolver turns 15 more hands, all towards folding: UTG KTs; HJ QTo, KJo, KQo; CO A6o, A8o, J9o, K9o, T9s, Q4s, Q8s, Q9s, KQo, K4s, A5s. The stand-in (our chart without second callers) turns 1 to 2% too, but towards opening, so the rule of one caller does not explain them.

**I do not believe most of them.** Nine of the 15 it opens itself 100% of the time (KTs, KJo, T9s, Q8s, Q9s, K4s, A5s, and KQo from both seats). The count says some of these opens lose 0.1 to 0.2 bb; its own solution makes them. One fault of the count is known: TSolver's big blind calls more (the pot goes there 15 to 20% of the time, with GTOpen 11 to 15), since its rake is small, and with weaker hands, while our values are those against our narrower caller. Without rake the figures get larger still.

## 2. The big blind against 2.5 bb

| Against | folds / calls / 3-bets: rake | no rake | GTOpen | our chart | turned / large: rake | no rake | GTOpen | strong |
|---|---|---|---|---|---|---|---|---|
| UTG | 73 / 21 / 6 | 65 / 30 / 5 | 78 / 16 / 6 | 81 / 14 / 6 | 1.4 / 0.7 | 4.8 / 2.7 | 0 / 0 | 3 |
| HJ | 69 / 23 / 7 | 61 / 33 / 6 | 76 / 17 / 8 | 76 / 18 / 6 | 2.0 / 0.6 | 5.2 / 3.2 | 0.3 / 0.2 | 6 |
| CO | 64 / 27 / 9 | 53 / 38 / 8 | 71 / 20 / 9 | 72 / 19 / 9 | 1.7 / 0.7 | 8.3 / 5.0 | 0.2 / 0 | 3 |
| BTN | 51 / 36 / 13 | 39 / 49 / 12 | 61 / 25 / 14 | 60 / 27 / 13 | 4.7 / 3.2 | 11.7 / 10.6 | 0.7 / 0.7 | 15 |

**Strong contradictions (both sets), all 27 plays:**
- *We fold, it calls*, 24 plays of 20 hands: 32s, 52s against UTG; 32s, 42s, 52s, T7s against HJ; 42s, 74s, Q3s against CO; 32s, 63s, 73s, 76o, 84s, 95s, J2s, J3s, T2s, T3s, T4s against BTN.
- *We 3-bet, it does not*, 3: ATo against UTG, 43s against HJ, A6o against BTN.

**The first kind is what a small rake does.** The less rake, the more it calls, and GTOpen, with our rake, folds all of these hands but one: **63s against BTN**, which it calls 97%. By our own values the calls are worth between +0.03 and -0.21 bb (32s against UTG has no value).
**No clear call of ours is folded by TSolver in either set.** That is weak support: with less rake it should call more than we do anyway.
**One set or GTOpen alone**: 66 more plays, listed in the output, nearly all "we fold, it calls without rake". Four are not: KQs against CO (we call; it 3-bets 100%, 63% without rake; GTOpen calls 87%), and three calls that only GTOpen does not share: 85s and Q8s against HJ, 52s against CO.

## 3. Do our trainings 3-bet too little?

**Correction, the same evening. Read this before the rest of the part.** Another helper found (on TSolver's chart with three players, `6max-100bb-a0-3w`, and by asking which actions each seat has) that **HJ, CO and the small blind have only fold and raise in TSolver.** Their 0% of calls is a rule and no result, and a hand that would call there has to raise or fold. So for those seats TSolver is **no second witness** that ours 3-bet too little; GTOpen stands alone there. Only the button and the big blind choose freely.
What is left for the button, mean 3-bets against UTG, HJ and CO: ours 7.1%, GTOpen 10.7, TSolver 9.0 with rake, 7.9 without rake and with a third player allowed. So by TSolver the gap is 12 to 28%, not 40 to 60.
The rule of one caller itself costs the button 0.9 points of 3-bets (7.0 to 7.9, no rake): it hides 3-bets and does not make them. My figures below for "in position" and "small blind", and the lists of hands, mix in the seats without a choice.

**By the line laid down it is not shown: 8 of 14 pairs, 10 were asked.** The line lumped together three cases that come out differently:

| Mean % of 3-bets (calls) | our five | `dec23` | GTOpen | TSolver, rake | no rake |
|---|---|---|---|---|---|
| in position, 6 pairs | 6.1 (3.9) | 9.0 (2.6) | 9.7 (0.7) | 8.8 (2.7) | 7.9 (6.3) |
| small blind, 4 pairs | 7.5 (5.4) | 8.9 (3.2) | 10.5 (0.9) | 10.6 (0) | 10.8 (0) |
| big blind, 4 pairs | 8.1 (19.8) | 9.0 (17.8) | 9.2 (19.5) | 8.9 (26.8) | 7.9 (37.6) |

- **In position and from the small blind probably yes** (weaker than it reads, see the correction): both outside programs 3-bet 40 to 60% more than ours. Split up like this only afterwards, so a finding and not a passed test. From the big blind the gap is about a tenth.
- **Ours do not play fewer hands, they call with more of them.** 3-bets and calls together: in position 10.0% ours, 10.4 GTOpen, 11.5 TSolver; small blind 12.9, 11.4, 10.6. Of what both outside programs 3-bet in position, ours 3-bet 50%, call 26 and fold 24; from the small blind 57, 31, 12 (looked at afterwards).
- **Which hands.** In position: KTs, KJs, KQs, AJs, AQs, AQo, JJ, A5s, QTs (3 to 5 of 6 pairs each). Small blind: TT, 99, 88, AJs, ATs, AQs, KJs, KTs, QJs, JTs (3 or 4 of 4). Big blind only A5s and T9s in two pairs, others in one.

**What the rule of one caller explains: next to nothing of the gap that GTOpen shares.** By the reckoning of the plan TSolver's surplus over GTOpen is none in position (8.8 against 9.7) and 0.1 of 3.1 points in the small blind. GTOpen lets others call and has our rake and sizes. But that is indirect: TSolver was not solved without its rule, and both programs could share an error.
- HJ, CO and the small blind never call in TSolver because it does not let them (correction above). That GTOpen hardly calls there either is its own finding.
- **Rake matters on the button.** Against CO it 3-bets 11.5% with rake and 8.5 without, and calls 4 and 13. With our 4 bb cap it would likely be over 11.5; GTOpen has 13.5.
- Its 3-bets are larger (8.5 and 11 bb, ours 7.5 and 10). What that does to the share was not measured.

**Our own evidence for a cause.** `PREFLOP-EXACT.md` (branch `preflop-exact`) held calls in position against solved flops: the charts value them 0.4 to 0.9 bb a flop too high, AK and AQ 0.8 to 1.3. Coarse groups of hands after the flop are the main cause found, entries shared between seats a second. The big blind's calls are within 0.1. A call valued too high is made where a 3-bet is better, and that fits a large gap in position and a small one in the big blind. The small blind was not measured there.

**`dec23`.** It is nearer in *how often*, less so in *which hands*. What two sources' 3-bets have in common (afterwards), with GTOpen / TSolver:

| % | our other four trainings | `next` | `dec23` | GTOpen with TSolver |
|---|---|---|---|---|
| in position | 38 to 50 / 43 to 54 | 59 / 61 | 60 / 60 | 71 |
| small blind | 47 to 57 / 45 to 54 | 63 / 59 | 59 / 51 | 80 |
| big blind | 44 to 48 / 48 to 50 | 48 / 49 | 43 / 40 | 62 |

`dec23` almost never 3-bets ATs, and A9s in one pair only, where both outside programs often do.
What is different in that training: 1,980 million deals, where ours have 26 to 102; finer entries; limpers who learn to trap; eight hands a walk; and a hand teaches as much after the flop as its own play brings it there.
- *Length?* Among the four that differ in nothing else, in position: 4.7% (26 million), 5.8 (about 50), 6.3 (75), 6.1 (102). Small blind 7.0, 7.3, 7.2, 7.7. It rises a little, mostly at the short end. Past 102 million nobody has looked.
- *Rules or length* cannot be told apart from these charts. For that `long` would have to go on to about 1,000 million deals: 5 to 6 hours at the 50,000 a second it had.

## What I would take away, and bring back

As proposed. **Decided the same evening**: everything under "take away" and "perhaps" went, eight hands in all, the whole hand each time (`trainer/web/js/apart.js`). The twelve of the third row stay, as an exception to the rule of the cut (`CALL-SOURCES.md`). Nothing came back.

| | | Why |
|---|---|---|
| **Take away** | big blind, A6o against BTN: "3-bet" as the only right play | with rake TSolver folds 90%, GTOpen 100%; our own chart 3-bets it 27% |
| | big blind, 63s against BTN: "fold" as the only right play | both programs call 97 to 100%, GTOpen with our rake. Our value (-0.05 ± 0.09) does not decide it |
| | first in from CO, A6o, J9o, Q4s: "open" as right | both programs open them 0 to 6%. Our value is 0.01 to 0.03, within its error |
| **Perhaps** | big blind, 3-bet as the only right play: ATo against UTG, 43s against HJ | TSolver 0 to 13%, GTOpen 26%, our chart 16 and 10% |
| | first in from BTN, 53s: "fold" | only TSolver and one training disagree. The button's own test is still to come |
| **By the letter of the cut** ("any source, by any size") | the other 12 of the 15 hands in part 1 | I advise against it: TSolver opens nine of them always, and GTOpen opens the other three (A8o, K9o, QTo) 83 to 98%. But the rule as it was decided would take them |
| **Leave** | the other 19 hands "we fold, it calls" | its small rake can explain them, and GTOpen folds them |
| **Bring back** | nothing | agreement in how often is no test of a value |

# 4. What to test next with TSolver

A plan; nothing of it was run. Hours are for a quiet Mac with 5 threads. "Measured" means the median time in the logs of our own solves on this Mac.

**Use the set with rake, and mind which range.** The blinds' 3-bets hardly differ between its two sets, so they can be carried over to our rake. Its big blind's *calls* cannot: 471 combos against BTN with a 0.6 bb cap, ours 361. For pots after a call, take **its opener with our caller**, and its own caller only as a second, separate count.

| | What | Solves | Hours | What it can show |
|---|---|---|---|---|
| **1** | **3-bets by a blind, graded today** (BTN-BB, BTN-SB, CO-BB): TSolver as one more judge, with the `next` and GTOpen solves already planned (`WHAT-IS-PROVEN.md`, "a cheap fourth") | 36 for TSolver, 60 for the others | 0.9 and 1.4, measured 118, 78 and 62 s a solve | a verdict for each pot by itself, with two outside programs as judges |
| **2** | (taken over by another helper, with a rule of its own: `TSOLVER-SOLVER.md`) **Can TSolver's own flop solver judge?** It takes any ranges and our rake. First *our* ranges on 12 stored BTN-BB flops, against our exact solves | 12 | minutes, by its help (5 s a flop on an M5); time and memory not measured here | proposed bar, to be fixed before the run: turns under 0.3% of our grades, under 0.1% large. It values the end of the flop by nets, and with rake it runs its rougher way, so it may fail |
| **3** | Only if 2 passes: **BTN-BB flops with other ranges**, the biggest gap, which this Mac cannot solve exactly (12 to 22 GB each) | 84: 12 flops, seven sources | under 1, if it is as fast as it says | the readings of `BLIND-CALLS-PLAN.md`, with its solver's own error said beside them |
| **4** | **Turns, and rivers without a bet**: TSolver beside `next` and GTOpen on the 140 fresh spots of `LATE-RANGES.md` | 140 turns with rivers | about half, at 4.5 to 5.5 s a street | one more judge for the repair that passed step 1. Step 2 (flops solved again) is still owed; for TSolver's ranges alone it is 6 hours or more |
| **5** | **First in from BTN** (`CALL-SOURCES.md`): TSolver's ranges in the flop solves after a big blind's call | 24 a seat, beside 168 | 0.4 a seat | whether the turned opens of part 1 stay turned once the caller is its own. Lowest priority |

**Not now:** rivers facing a bet (their repair failed, and no second rule is allowed on those spots). Flops after an open by UTG or HJ: TSolver adds 12 solves each to the plan that waits, 1.2 to 2.5 hours each by its unmeasured guess. CO's do not fit this Mac.

**Does it replace a planned solve? No.** BTN's 168 measure calls with ranges made for our rake. The 840 with a caller in position stay as they are: TSolver has such a caller only on the button. Only if 2 passes may the 72 solves of BTN-BB on a rented machine be saved.

## TSolver's ranges as the start of our own solves

Instead of fitting ranges ourselves (`THREEBET-FIT.md`), or a mix of its ranges with ours and GTOpen's as voters.

**What it cannot do alone.** Turns, rivers and flops of 3-bets in position have no grade because the answer *changes with the ranges*. Another start moves the middle, not the spread. What can bring grades back is agreement between sources, and that can be tried with our start as well.

**Pots with one raise: no.**
- The rake decides the big blind's calls. Ours is higher than in both of its sets, so no average of the two gets there. A player in a live game with much rake would be taught to go on with about a third more hands.
- All after it would have to be solved again: BTN 582 flops at 12 to 22 GB and CO 133 do not fit this Mac. The two thirds of the flops of UTG and HJ that fit are about 9 to 15 and 13 to 19 hours for *one* set of ranges, by the unmeasured guess of `BLIND-CALLS-PLAN.md`; with four voters five times that. Turns and rivers come on top.

**3-bets by a blind: no need.** They pass with our ranges. Solving their 387 flops again is 10 hours for one set.

**3-bets by the button: worth one try**, planned in `TSOLVER-START.md`. Here ours are likely off (part 3), though GTOpen's CO calls the 3-bet with so few hands (18% in common with TSolver's) that a fail is likelier than a pass. Against it: its 3-bet is to 8.5 and ours to 7.5, the button's share still depends on the rake, and in its game nobody else could have called.

| Step | Solves | Hours |
|---|---|---|
| **The try**, CO against BTN's 3-bet: 12 new flops; graded solve with TSolver's ranges; voters `app`, `long`, `dec23`, `s102`; judges `next` and GTOpen | 84 | 1.4, measured 59 s a solve |
| The same for HJ-BTN and UTG-BTN, only if it passes; each pot has its own verdict. Not UTG-CO and UTG-HJ: no call to choose there (correction in part 3) | 168 | 3.3 |
| The stored flops again with four voters, before any is dealt: CO-BTN 157 | 785 | 13 |
| the other two pots, 33 each | 330 | 6.5 |
| Turns and rivers of these pots | | not counted; a test of their own after that |

- **The test before any grade comes back**: rule and limits of `THREEBET-AGREE.md` unchanged. Turned 1.5%, large 0.3%, false "wrong" 10%, at least 40% graded; each judge by itself, and the mean with one standard error. New flops, one try, written down first.
- **A mix** (half TSolver, half ours) is a range that no solution plays. I would not start from one. Its start with our trainings as voters is the better form. GTOpen as a voter would use up the other outside judge, so it should stay a judge.
- **The price: a source is a helper or a judge, never both.** Once TSolver is the start or a voter, a pass against it proves nothing. GTOpen is then the only outside judge left, since `next` shares our groups of hands. So it has to be settled for each pot *before* the first solve. My advice: **judge everywhere, start only for 3-bets in position.**
- **Against fitting.** Two laps for one pot are about 40 processor hours by its measured times (547 and 109 s a flop), 10 hours or more on this Mac, and may end without a result. The try takes 1.4, so I would do it first. The fit keeps its worth: it is made for our rake and our sizes, and TSolver could judge it as long as it was not its start.

**Order I propose:** 1, then 2 (and 3 if it passes), then 4, then the try for CO-BTN. About 4 to 5 hours, without step 2 of the turns and without what hangs on a pass.
