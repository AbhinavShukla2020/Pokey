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
