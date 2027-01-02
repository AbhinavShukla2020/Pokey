# The tables without grades beside TSolver's charts: first seats at seven and eight, and three to five seats

Plan, January 1, 2027, committed before its count. Scripts: `tsolver/tables-spots.py`, `tables.mjs`, `tables.py`. Nothing is solved. TSolver 1.1 by its own command line, **for comparison only: none of its numbers goes into an app file** (permission as the user reports it, see `TSOLVER-PRE.md`). No grade changes here.

Two switches are asked about, both in `aloneIn` of `trust.js`: `few` (first in, and the big blind against one raise, at three to five seats) and `early` (the same with a seat that only tables of seven and eight have).

## What our marks there would be

- **Three to five seats.** All our charts answer there exactly as at six seats with the first seats folded, hand by hand (looked up: no difference at any seat). So nothing new would be graded: it is the six-seat marks of today, without the hands of `apart.js`. They are judged once per seat, not once per table. In the code `few` alone is not enough, since `asSix` and the seats in `close-opens.json` know only six and more: then the values and the cut would be lost. The count uses a copy of the app with all three changed. There 5 to 10 more hands a pot lose their grade by the app's own caution; they are left in the count.
- **First seats at seven and eight.** The app's chart was never trained there and repeats UTG's of six seats. The chart of December 23 (`dec23`) was. No hand was solved. Three readings:
  - **A** today's chart as it stands;
  - **B** the chart of December 23, by the app's rule for charts (right from 15%, else wrong);
  - **C** a careful one. *Fold* is right where it is a clear mark of today at UTG: more players behind never make an open better. *Open* is right where it is a clear mark of today at UTG, `dec23` opens it at least 85% at this seat, and by the count of amounts below it stays worth more than its error, with `dec23`'s players and with more of our own. Else no grade.
- The **big blind against an open from those seats** is not counted: the app's chart has no answer there at all.

## Who is compared with whom, by players left behind

| Ours | Behind | TSolver, nine seats | TSolver, six seats |
|---|---|---|---|
| first seat at eight | 7 | UTG1 | |
| second at eight, first at seven | 6 | UTG2 | |
| UTG of six | 5 | LJ | UTG |
| HJ, first at five | 4 | HJ | HJ |
| CO, first at four | 3 | CO | CO |
| BTN, first at three | 2 | BTN | BTN |

TSolver's own UTG (8 behind) has no seat of ours. What folded seats in front do by themselves (they held few aces) is in all these charts and not at a real table of three. How far TSolver's play at one seat differs between nine and six seats shows its size; that is reported.

## The count

**By chart**, as in `TSOLVER-PRE.md`, each play weighted by combos. *Turned*: the only right play is made under 15% there and another one most, or a wrong play at least 15%. *Large*: under 5%, or the wrong play is the main one. Hands with two right plays give no "right".

**By amount lost**, first in only, as in `CALL-SOURCES.md`: our stored value, moved by how often the players behind fold, call and 3-bet in the other source. For the extra seats we have no stored value: UTG's is taken and the players are those of the bigger table, a 3-bet of an extra seat answered like HJ's. One more source there is our own chart with one or two more players who answer like HJ. Turned and large as there (0.05 bb and the error; 0.14 bb).
This count is known to overstate the harm of more 3-bets. For BTN it has no say: its main pot is not solved with other ranges. For the big blind there is no value with other ranges; our own stored value is printed beside each disagreement.

**Limits**: 1.5% turned, 0.3% large, 10% of "wrong" false, at least 40% graded.

**Judges with a say**: TSolver *with rake* (nine seats; for three to five also six), GTOpen, and the mean of our other five trainings (`long`, `dec23`, `s102`, `s103`, `next`). At seven and eight only TSolver, and for A also `dec23`. TSolver without rake is printed and has no say: our games have rake.

**TSolver's limits.** Its rake stops at 0.6 bb, ours at 4, and only one player may call. Both make it cheaper to come in. So these may be its rules and not our fault: *we fold, it opens*; *we fold, it calls*; *we 3-bet, it calls*. The other way round they cannot be. Each rate is given with and without these.

**Verdict for each part:**
- **fails**: GTOpen or our trainings are over a limit, or TSolver is also without what its rules can explain;
- **not decidable**: TSolver is over only with those, or the chart count is fine and the one by amount is over;
- **no fault by chart**: the big blind and BTN, where the amount was not tested. No pass;
- **passes**: everything within the limits.

No second rule is tried. A list of disagreeing hands is given; leaving those out and counting again would be no test.

**What a pass can mean.** For three to five seats at most "as good as at six", where these grades are *kept, not passed*. GTOpen and our trainings chose the hands of the cut, so that they agree with the rest of first in proves nothing; TSolver did not choose. For C: most of it is rags and big pairs, which flatter any rule. So it is also said how many of the hands are graded that one of our charts opens 5 to 95% of the time.

## Seen before this plan

- The six-seat results of `TSOLVER-PRE.md`, which are half of the count for three to five seats: by chart no clear mark of HJ and CO contradicted; by amount 1.9% turned at HJ and 4.8% at CO; big blind 2.0 / 0.6, 1.7 / 0.7 and 4.7 / 3.2, GTOpen 0.3 / 0.2, 0.2 / 0 and 0.7 / 0.7.
- A trial of the script with our own chart in TSolver's place. It shows all parts of GTOpen and our trainings as they will come out: **the big blind against HJ, CO and BTN already fails by our own five trainings** (1.6 / 0.6, 1.3 / 0.5, 1.9 / 0.7), and BTN first in as well (2.6 turned). A fails by `dec23`. The third condition of C was added after this trial, since TT failed by our own players.
- Of TSolver's nine seats: the list of its spots, and by accident the printed ranges of one, UTG1 against BB with rake, about a page. Among it: 66 opened 37%, 55 24%, 76s 24%. Nothing was counted from it.

---

# Result (January 1, 2027; plan and scripts 80fffd3c, run once)

Full output and TSolver's ranges: `bot/data/deep-runs/tsolver-2027-01-01/full-tables/` (`out.txt`, `nine.json`, `ours.json`). No grade and no app file was changed. **Nothing is worth switching on.** The one reading that passes grades almost only hands nobody gets wrong.

## Three to five seats

Turned / large in %, limits 1.5 / 0.3. "Firm": TSolver with nine seats, without what its rules can explain. In the amount column TSolver with nine, then six seats.

| Seat | At tables of | By chart: TSolver 9 | 6 | firm | GTOpen | our five | By amount: TSolver | Verdict |
|---|---|---|---|---|---|---|---|---|
| HJ first in | 5 | 0.2 / 0.2 | 0.2 / 0.2 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0, **1.9** / 0 | **not decidable** |
| CO first in | 5, 4 | 0.5 / 0.2 | 0.2 / 0.2 | 0 / 0 | 0 / 0 | 0.4 / 0.1 | **3.9 / 3.6**, **4.8 / 3.9** | **not decidable** |
| BTN first in | 5, 4, 3 | 0.9 / **0.4** | 1.1 / **0.6** | 0 / 0 | 0 / 0 | **2.6** / 0.2 | no say | **fails**, by our own trainings |
| BB against HJ | 5 | **2.0 / 0.8** | **2.0 / 0.6** | 0 / 0 | 0.3 / 0.2 | **1.6 / 0.6** | not tested | **fails**, the same |
| BB against CO | 5, 4 | 1.2 / **0.7** | **1.7 / 0.7** | 0.2 / 0.2 | 0.2 / 0 | 1.3 / **0.5** | not tested | **fails**, the same |
| BB against BTN | 5, 4, 3 | **4.1 / 3.2** | **4.7 / 3.2** | 0.5 / **0.5** | 0.7 / **0.7** | **2.0 / 0.7** | not tested | **fails**, all three |

- **Small tables are neither better nor worse founded than six seats**, since the marks are the same. They fail or hang where those do.
- **Three more folded seats hardly matter to TSolver**: its opens differ by 0.5 to 0.6% of all hands between nine and six seats, the big blind's calls by 0.9 to 1.7, its 3-bets by 0.4 to 0.7. That is a hint that the same seat may be taught alike at every table. It is no proof for three players, where nobody folded.
- **HJ first in at five seats is nearest to a pass**: inside all limits with TSolver's nine seats, over by 0.4 with its six, for three hands.
- The mean of our five is pulled up by the short training `s103`, as everywhere before.

**Hands that disagree**, with TSolver *with rake* or GTOpen:

| | Hands |
|---|---|
| HJ first in | by chart 98s (we fold, it always opens; worth 0.00 ± 0.04). By amount QTo, KJo, KQo |
| CO first in | by chart 65s, 76s (the same). By amount A6o, A8o, J9o, K9o, T9s, Q4s, Q8s, Q9s, K4s; with six seats KQo and A5s too |
| BTN first in | 53s and 87o (we fold; by our value opening costs 0.14 and 0.07), Q2s |
| BB against HJ | we fold, it calls: 32s, 42s, 52s, 76o, Q2s, T7s. 43s (we 3-bet), AKo (it calls a third). GTOpen alone: 85s, Q8s |
| BB against CO | we fold: 42s, 74s, 98o, K9o, Q3s. **KQs: we call, it always 3-bets; its rules cannot explain it.** GTOpen alone: 52s |
| BB against BTN | we fold: 32s, 63s, 73s, 76o, 84s, 95s, J2s, J3s, J8o, T2s, T3s, T4s, T5s, T8o. **A6o: we 3-bet, TSolver and GTOpen fold.** GTOpen also calls 63s |

Nothing in this table is new for six seats but its nine-seat half, which says the same.

## First in from the first seats at seven and eight

**These seats have to be tighter than what the app's chart says there.** Share of hands opened:

| Behind | Seat | the app's chart | `dec23` | TSolver, rake | no rake |
|---|---|---|---|---|---|
| 7 | first at eight | **17.5** | 12.2 | 12.9 | 13.2 |
| 6 | second at eight, first at seven | **17.5** | 13.9 | 14.7 | 15.1 |
| 5 | UTG of six | 17.5 | 16.8 | 17.7 | 18.1 |

Two programs that share nothing agree within one point on how much.

| Behind | Reading | By chart: TSolver | firm | `dec23` | By amount: TSolver | more of ours | Graded | Verdict |
|---|---|---|---|---|---|---|---|---|
| 7 | A, today's chart | **4.3 / 2.1** | **3.5 / 2.1** | **3.4 / 2.5** | **11.8 / 9.9** | **12.7 / 11.1** | 100 | **fails** |
| 7 | B, `dec23` | **3.3 / 0.9** | 0.8 / 0 | made it | **7.1 / 5.3** | **7.3 / 5.7** | 100 | **not decidable** |
| 7 | C, the careful one | 0 / 0 | 0 / 0 | helped | 0 / 0 | helped | 43 | **passes** |
| 6 | A | **2.6 / 1.5** | **1.6 / 1.3** | **2.1 / 1.9** | **11.3 / 9.1** | **6.3 / 3.0** | 100 | **fails** |
| 6 | B | **4.3 / 2.8** | 1.2 / **1.2** | made it | **8.6 / 6.5** | **3.6 / 1.2** | 100 | **fails** |
| 6 | C | 0 / 0 | 0 / 0 | helped | 0 / 0 | helped | 44 | **passes** |

- **C passes and is worth next to nothing.** Of the 53 hands that one of our charts opens 5 to 95% of the time it grades none with seven behind and one (AQo) with six. *Open* is right for JJ, QQ, KK, AA, AQs, AKs, AKo; with six behind also AQo, KQs. All else that it grades are folds. One outside judge, with a smaller rake. TSolver without rake, which has no say, turns AQo.
- **Where today's chart is wrong by both TSolver and `dec23`**: A2s at both seats (they fold it 85 to 100%) and 66 (36 to 73%), with seven behind also ATo (97 and 98%). With seven behind KJo is folded 86% by TSolver and 18% by `dec23`. This is the plain reason to keep `early` shut.
- **Where `dec23` and TSolver part**: 88, K9s, JTs (TSolver opens them nearly always, `dec23` folds), 77 with six behind the same; the other way round 65s, A3s, ATo, KJo with six behind.
- The amounts rest on UTG's values and on players who 3-bet more; the plan says why they overstate. They are no proof that AJo or TT lose.

## Which switch, and what I advise

**None now.** For the day a part passes:

| To bring back | In `trust.js` | And | Hands that stay out |
|---|---|---|---|
| first in at five seats from HJ | `aloneIn`: `few` off for this seat only, in the line for "first in" | `asSix` has to fill up missing seats with folds, and `close-opens.js` to take the records for 5 seats, else the cut and the values are lost | those of `apart.js`, and 98s, QTo, KJo, KQo |
| the same from CO, BTN; the big blind | the same by seat; the big blind's `few` is in the line for one raise | the same | `apart.js` and the table above |
| C | `aloneIn`: `early` off in the line for "first in", **not** in the one for the big blind, which has no chart there | a list of its own for these seats. Without it the switch brings back A, which fails | all but C's hands |

I would not bring back C: a drill of 72o and aces flatters the player and teaches nothing.

**What would decide more**, in this order: HJ and CO first in with the big blind's calls solved with TSolver's ranges (part 5 of `TSOLVER-PRE.md`), which decides six and five seats at once; for the first seats our own values with six and seven behind, hand by hand as December did for the others, since there is none at all now. A longer `dec23` alone would not help: it already agrees on how many hands, not on which.

**Not tested:** raises to 2 and 3 bb, other stacks, the small blind, the big blind against an open from the extra seats, tables of three to five solved as such (no source has one).
