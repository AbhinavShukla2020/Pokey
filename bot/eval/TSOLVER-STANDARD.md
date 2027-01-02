# TSolver's charts as the standard before the flop

Design, January 1, 2027. Written and committed before the count in part 4. Nothing is built, no grade is changed.

**Decided by the user:** TSolver's charts are trusted. A grade before the flop then no longer needs several charts to agree. **That is a decision and not a test:** nothing here shows that these charts are right, and nothing that is graded by them may be called "passed" or "proven".
**Limits set by the coordinator:** opens and 3-bets go by TSolver. Calls are shown, and have no grade where GTOpen clearly parts from it. HJ, CO and SB have no call in it, so a call there is never wrong for that reason.

## 1. What can be read

**Everything that the chart plays.** `presets` gives only ranges that reach a flop. `analyze --preflop-only` gives more: for a hand history it says how often the chart takes *each* action with that hand, folds included, at every decision of the line. `tsolver/chart.py` asks it with made-up hands, all 169 at every decision, from the first seat to the last reraise. It is a command of the program, used as its help describes; its data files are not opened.
Checked on the way: the answer has to name the set asked for and the same pot before the decision, so that a nearby line is not taken for this one. It has to agree with `presets` where both speak.

Set: `6max-100bb-a0-nl500`. Six seats, 100 bb, opens to 2.5 bb (SB 3), 3-bets to 8.5 in position, 11 from the blinds, 9 by BB against SB, 4-bets to 20 to 25, all-in. Rake 5%, at most 0.6 bb.

**What it cannot say**

| | |
|---|---|
| What a play costs | the tool gives no value before the flop (`ev_bb` is empty) |
| A call by HJ, CO or SB against a raise; SB's limp; a second caller; any pot of three | not in its game, or not among the actions of the seat |
| Opens to 2 or 3 bb, 3-bets to our 7.5 and 10 | one size each. It takes another size as its nearest one, which is no answer for that size |
| A hand that the chart never brings to a decision | no answer, not "fold" |
| Other tables and stacks | sets of their own; not part of this |

## 2. The grade

For every kind of play (fold, call, raise; an all-in is a raise, but see below; sizes are not judged), f = how often the chart makes it with this hand.

| f | |
|---|---|
| **85% or more** | right, and the one answer |
| **15 to 85%** | right, but not the only one. A solution only mixes plays that are worth about the same to it. The page says "either is fine" |
| **3 to 15%** | no verdict. It may be noise of its training |
| **3% or less** | wrong, unless one of the two below takes it away |

- **Our own values take a "wrong" away, and do nothing else**: where we have measured the play against the chart's favourite and it loses less than 0.05 bb, it is no mistake. They never make a play right or wrong by themselves.
- **GTOpen takes grades away, only in spots where somebody may call** (big blind, button): a "right" that GTOpen makes under 15% of the time, a "wrong" that it makes 15% or more, and the whole hand if the two are 50 points or more apart in any play. Only names of hands go into the app, none of its numbers.
- **An all-in is right only where the chart goes all-in itself** 15% of the time or more. Under that it has no verdict where raising is right: the chart raises to a smaller size and does not say what an all-in gives up. Where raising at all is wrong or open, an all-in is too. (Since 1 January 2027, late evening; before, it was graded as the raise.)
- **A hand is a question** if it has a right play and a wrong one left.
- **No cost in bb is told**: the page gives how often the chart does it. Score: right 100, wrong one fixed score ("mistake"), without "inaccuracy" or "blunder", since nobody knows the size of the loss.

*Judging the proposal (85 / 3).* Those two lines are good for the plays that are clear. But with "no verdict" for all between, a hand that the big blind calls half the time and 3-bets half the time would be no question, though folding it is plainly wrong. So I keep the old line of 15% for "right as well". What 85 adds is the word "the one answer".

## 3. Spot by spot

| Spot | Shown | Graded | Why |
|---|---|---|---|
| First in, UTG, HJ, CO, BTN | yes | **yes** | fold, raise, all-in: all it needs |
| First in, SB | yes | no | it may not limp there; our charts may |
| BTN against an open by UTG, HJ, CO | yes | **yes**, less what GTOpen takes | the one seat that may call in front of others. But nobody can come in behind it, which costs it some 3-bets |
| BB against an open by UTG, HJ, CO, BTN | yes | **yes**, less what GTOpen takes | free choice. Calls more than with our rake |
| HJ, CO, SB against an open | yes, with the sentence below | **no** | with no call on offer, a hand worth a call has to raise or fold. Nobody can tell from outside which of its 3-bets are such hands, and a fold may be a call as well |
| BB against SB's raise | yes | no | against a raiser who could not limp |
| The opener against a 3-bet by BTN or BB | yes | **perhaps**: free choice, against a range made by free choice. But our hands are dealt at 7.5 and 10, not 8.5 and 11 | count first. Only with its own sizes |
| The opener against a 3-bet by HJ, CO or SB | yes | no | the 3-bettor's hands come from the game without calls |
| Against a 4-bet or 5-bet, cold 4-bets, squeezes | yes | no | few hands get there, each rests on all the decisions before |
| Limpers, callers, other tables and stacks | as today | as today: no | not in this chart |

Said on the page, always: "Chart: TSolver, six players, 100 bb, opens to 2.5 bb. Rake 5%, at most 0.6 bb. Only one player may call a raise." At HJ, CO and SB against a raise besides: "This chart has no call here. So it does not say that calling is wrong, and some of its 3-bets may only be there because it cannot call."

**With the switch on, raises to 2 and 3 bb are not graded and not dealt.** Today they have grades of their own from our own values; one page cannot hold two standards.
**The hands in `apart.js` come back where this chart is the standard**: they went because charts disagree, and that is no longer the measure. For the big blind and the button GTOpen takes away what it takes away by the rule above. This needs the coordinator's word.

## 4. The count, before anything is built

`tsolver/standard.mjs`, for every spot with "yes" or "perhaps":
- hands with a question, in percent of the hands dealt there; how many "either is fine"; how many lose a mark to our values and to GTOpen. For opens and 3-bets, where GTOpen takes nothing, how many it would take;
- marks of today that turn to the opposite;
- how far looks get: the three simple players of `habits.js` and the player who always folds, on the questions as they are dealt, and how many questions each gets wrong. Aim: looks right about half the time on level 2 (first in is at 74% today). If a spot has under 15 kinds of hands that looks get wrong, it cannot give half hard questions without repeating itself, and that is said.

No limit here decides by itself. The coordinator does, with the count.

## 5. How it gets into the app

- **Data**: `web/data/tsolver/6max-100bb-a0-nl500.json`, made by `trainer/tsolver-chart.mjs` from the file of `chart.py`. `{set, seats, stack, rake: [5, 0.6], spots: {line: {acts, mix}}, out: {line: hands}}`. The line is TSolver's own ("f f r2.5 f f"), so that other tables fit the same form. 169 hands in the order of `className(k)`; a share is two characters to base 36, in thousandths; "--" where the chart never brings the hand. Loaded only when a page needs it. `out` has the names of hands without a grade.
- **Reader**: `web/js/tsolver.js`, pure: `tsolverAt(line, n, stack)` gives `{acts, mix(k, kind), mark(k, kind)}` or null. It alone knows the rule of part 2. Study, Practice, `grade()` and the choosing of hands all ask it. The nine-seat opening chart (`nine.js`) can move onto it later.
- **Switch**: `TSOLVER_PRE` in `trust.js`, "off"; tests set `globalThis.pokeyTsolver`. Off, not one byte of what a page shows may differ from today.

| What hangs on it | With the switch on |
|---|---|
| Study, charts before the flop | TSolver's mix, its sizes, its sentence. Lines that it lacks keep our chart, and say whose it is |
| Practice, Endless, today's session, Home's first hands | only graded spots and hands are dealt |
| "Which is the better call", "better open" | off: they compare values, and we have none of its |
| Daily days | made again for days nobody can have played yet, from the second day after the release |
| Old answers | counted anew by the new marks where the spot has one, out where not, with the note of `recount.js`. An answer at 2 or 3 bb counts no more |
| Explanations, tutor facts | no "costs 0.1 bb" and no "our solver"; reasons from the cards stay only where they argue for the play that is right now. Every sentence has to be checked against the new mark |
| Playbook, opening sheets, lessons | the sheets from the new chart; lessons are paused, and those that state an old figure are listed |
| Preflop ranges under the flops | **stay ours.** All stored flops were solved with our ranges. So a hand may be an open in the chart and be missing on our flops, or the other way round. Said in Study where one leads to the other |

The last row is the largest inconsistency that remains. It ends only when the flops are solved again with TSolver's ranges, and for pots after a big blind's call these fit our rake badly (`TSOLVER-PRE.md`, part 4).

---

# Result of the count (January 1, 2027)

Design and reader 73c42c40, committed before. Full output: `bot/data/deep-runs/call-sources-2027-01-01/tsolver/standard.txt`. Variants looked at afterwards: `standard-value0.txt`, `-strict`, `-novalue` beside it.

**The chart is read.** 326 decisions, from first in to the 5-bet, every action with its share, in five minutes with one process. One line that hardly ever comes up got no answer. Against `presets`, where both speak (4,225 shares): at most 0.0001 apart. HJ, CO and SB have fold, 3-bet and all-in against a raise, and nothing else.

Hands are counted as they are dealt at the spot. "Looks": how often the player who plays what looks good is right there, and how many kinds of hands they get wrong.

| | questions, % | kinds of hands | two right plays | GTOpen takes whole / single | looks right, % | kinds looks miss |
|---|---|---|---|---|---|---|
| First in UTG | 69 | 110 | 0 | (7 / 8) | 100 | 0 |
| HJ | 71 | 114 | 0 | (6 / 7) | 99 | 3 |
| CO | 70 | 111 | 0 | (12 / 2) | 97 | 4 |
| BTN | 75 | 122 | 0 | (8 / 4) | 87 | 20 |
| BTN against UTG | 90 | 143 | 9 | 6 / 25 | 94 | 7 |
| against HJ | 89 | 141 | 6 | 6 / 28 | 94 | 6 |
| against CO | 91 | 145 | 1 | 12 / 28 | 96 | 4 |
| BB against UTG | 93 | 150 | 17 | 15 / 21 | 96 | 11 |
| against HJ | 93 | 149 | 20 | 19 / 23 | 95 | 15 |
| against CO | 92 | 148 | 22 | 20 / 25 | 92 | 24 |
| against BTN | 83 | 135 | 25 | 26 / 19 | 85 | 34 |
| UTG, HJ, CO against BTN's 3-bet | 73, 82, 80 | 40, 48, 58 | 6, 8, 5 | 7 / 13, 7 / 13, 11 / 13 | 54, 55, 61 | 12, 13, 11 |
| UTG, HJ, CO, BTN against BB's 3-bet | 72, 79, 79, 80 | 45, 51, 61, 78 | 8, 5, 9, 6 | 2 / 14, 2 / 15, 1 / 15, 5 / 17 | 59, 67, 77, 92 | 11, 10, 8, 5 |

In brackets: for opens GTOpen takes nothing by the rule; that is what it would take. Against 3-bets GTOpen was asked at our sizes, 7.5 and 10.

**What it says**

1. **There is plenty to grade**: 69 to 93% of the hands at every spot, with the limits of the coordinator already in.
2. **As dealt nearly all of it is easy**, since most hands are plain folds: whoever always folds is right 61 to 93% of the time in the eleven spots without a 3-bet. So everything depends on choosing. Hands that looks miss are enough on BTN first in (20 kinds) and in BB against HJ, CO and BTN (15, 24, 34). Facing a 3-bet looks are right 54 to 67% in five of the seven spots already.
3. **First in from UTG, HJ and CO stays giveaway questions**, and by my own rule: the opens that are hard are worth about as much as a fold by our values, and so lose their "wrong". All four seats together: 159 such plays.
4. **BTN against a raise is a poor drill**: looks miss 4 to 7 kinds. GTOpen takes the interesting hands (66 to 88, JTs, K9s), since it nearly never calls there.
5. **The 85% line without "right as well" costs the most where it matters**: BB against BTN would fall from 83 to 58% and lose the hands where folding is the plain mistake. I would keep 15%.
6. **Marks of ours that turn round**: first in UTG 2, HJ 1, CO none, BTN 2; BB 3, 4, 6 and 23. Against BTN most are calls that we called right and it never makes (A2o, 43o, 53o, 63o, 75o, 96o, K5o, Q6o), in spite of its small rake. Answers players gave there change their verdict.

**A change I propose to the grade, seen from the count:** where TSolver says wrong and our value says that it costs under 0.05 bb, say so and call it a **small slip**: not right, no mistake, half the score, the only verdict that may name a cost, since we have measured it. Where our value says the play is *better* than the chart's, no verdict. Then the questions first in rise to 83 to 87%, looks miss 4, 7, 15 and 33 kinds from UTG, HJ, CO and BTN, and no small loss is called a mistake.

**Which spots to open, in my judgment**

| | |
|---|---|
| Yes | first in from UTG, HJ, CO, BTN, with most questions from BTN and CO; BB against all four |
| Yes, second step | the opener against BB's 3-bet, then BTN's. The best questions of all, but Practice has to deal 3-bets to 11 and 8.5 |
| Graded, dealt seldom | BTN against a raise |
| Not graded | 3-bets and folds of HJ, CO and SB. They look fine in number (77 to 91% in common with GTOpen), but here a grade would also have to call a *fold* right that may be a call, and we cannot tell which. Only shown |

**What this is not.** Nothing here tests whether the chart is right. Its rake is lower than in live games, so what it says of the big blind leans to calling; GTOpen's veto takes the clearest cases out and not the lean. In the app this has to stand as "TSolver's chart", and not as "checked".

**Size of the data** in the form of part 5: all 326 decisions 289 kB, 26 kB packed; the 55 up to a 3-bet without callers 67 kB, 11 kB packed.

## To decide before the build

1. The small slip, instead of silence.
2. Whether `apart.js` stops counting where this chart is the standard (I would say yes, for these spots).
3. That opens of 2 and 3 bb are no longer dealt or graded.
4. Whether answers that now turn round are judged anew or just drop out. I would let them drop out: the player was told something else at the time.

# Decided and built (January 1, 2027, evening)

The coordinator took all four as recommended, and the spots as judged above:
1. Wrong by the chart and under 0.05 bb by our value: **small slip**, half the score, no mistake. Our value prefers the play: no verdict.
2. `apart.js` does not count under this standard.
3. Opens to 2 and 3 bb are not dealt and not graded. Study shows our own chart there, without grades.
4. An old answer whose mark turns round drops out of the count and stays in the history.

**Steps 1 and 2 are built, switch `TSOLVER_PRE` in `trust.js`, on since the evening of January 1.** Tests set `globalThis.pokeyTsolver = "on"`. Graded: first in from UTG, HJ, CO, BTN; BTN and BB against one raise to 2.5 bb; the opener against a 3-bet by BTN to 8.5 or by BB to 11; the same at seven and eight seats once the first ones have folded.

| Where | What |
|---|---|
| `trainer/tsolver-chart.mjs`, `web/data/tsolver/` | 55 decisions up to a 3-bet, 69 kB, 12 packed; `check` compares the file |
| `web/js/tsolver.js` | the rule, and the chart in the place of ours in what the engine says (`standardised`); the raiser's hands are this chart's too |
| `standardLine` in `trust.js` | which lines are graded; `sureLine`, `aloneIn` and `canGrade` follow it |
| `byStandard` in `model.js` | the grade; `doubtful`, `mayDeal`, old answers ask the same |
| `recordOf`, `openOf`, `threeBetOf` | silent while it is on, so that no sentence speaks of our own checks. Only `ownValue` still gives our values, for the slip |
| words | reasons are made for the chart's play, and say "the chart". Doubts of ours about our chart are not said. A raise on offer has that chart's size (11, 8.5, 20 to 25) |
| Study, opening hands, every seat on one chart | whose chart it is stands over it; HJ, CO and SB against a raise: no call in it; where that chart has no answer: that the one shown is ours; nothing of our values or checks beside it. A finished line says that its ranges are ours, since the stored flops were solved with them |
| `switched` in `recount.js` | the note to the player, once, for those with earlier answers there |
| `chart()` in `app.js` | a page waits up to 2.5 seconds for the chart, since old answers count by it. Until it is here none drops out |
| tests | `test/core/tsolver.test.mjs` repeats the count above from the grades (all 18 spots come out the same); `tsolver-deals.test.mjs` what is dealt at six and eight seats; `test/study/tsolver.test.cjs` the pages |

Off, the grades, stored answers and deals of every hand on every line of the list at six seats came out the same as before, byte for byte, and so did the words for a sample of eight hands.

**Switched on, 1 January 2027, evening**
1. `TSOLVER_PRE = "on"` in `trust.js`. Back: "off" there, then steps 2 and 3 again. `globalThis.pokeyTsolver = "off"` shows our own chart in a test.
2. The days from January 3 on are remade (`TSOLVER=on node daily-ten.mjs replace 2027-01-03`): 552 of 1,790 hands, none left out afterwards. January 1 and 2 stay as they were, so about three of the ten of January 2 are left out.
3. `node first-spots.mjs`, and again whenever a sentence before the flop changes.
4. `node test/core/tsolver-words.mjs` reads every answer of all 18 spots: 6,320 answers to all 3,042 hands, none that does not fit.
5. Run with the switch on and passed: tsolver, tsolver-deals, graded-kinds, recount, both daily tests, choosing, harder, hard, mix, ships, home/landing; in the browser practice drills, hard and few-hands, study opening, tsolver and nine. unplayed is about our own chart and runs with the switch off. What the tutor tests hold before the flop is now checked against the file of this chart (`test/tutor/standard-claims.mjs`). No full run, as decided by the coordinator.

Faults found on the way and mended: the reasons counted how often the others fold by our own chart instead of this one; hands this chart mixes were said to be mixed by "our chart"; on Hard, when hands come round again, only those had before were marked, which gave them away.

**The tests that had not been run, 1 January 2027, late evening**
Seven test files failed after the switch, and a search for every other test that reads grades before the flop found more. Most held the answers of our old charts: those now have this chart's, or run with the switch off where their subject is our own chart (`test/core/own-chart.mjs`). These were faults of the page, and are mended:
- A play without a verdict came with reasons for one side. Now only what the chart does and why there is no verdict.
- Two right plays were headed "close", which the chart does not show. Now "Good, the chart does both". Beside each other, a wrong play and a right one were called "neither is a mistake".
- A small slip was missing from the lists and counts after a hand, from the filter of own hands and from the order of mistakes.
- The comparison of seats in Study got a list of hands the engine could not read, and stayed empty.
- Players with other than 100 bb were told that the raise had the wrong size. The reason is the stacks ("uneven" in `aloneIn`).
- A raise to this chart's own size was said to be read as another one.
- An old answer whose grade is gone kept it on packed cards of the tutor, and a question whose plays have no grade was asked again.
- Where the chart is shown without grades (small blind, blind against blind), the tutor spoke of "the solver", self-play and our training.
- When the tutor looked up a hand at a table of seven or eight, the first seat counted as the first of six, so "not graded" was missing.

"Which of two hands" asks nothing while this chart is on: its pairs need what a play earns, and the chart does not say that (`which-hand.js`).

**Known and left**
- Mistakes before the flop have no price in the list of leaks: the chart gives none.
- HJ, CO and SB against a raise show "Call 0%", as the page has the button; the note over the chart says that the chart has no call.
- The flops, and the pots in "Play the hand out", are still solved with our own ranges.
- BTN against a raise and the 3-bets are chosen the old way, not by `choose.js`: always folding is right 83% of the time in the first, 49% in the second.
- Opens on Hard: 42% of 45 questions are folds that no simple player gets wrong (level 2: 39%, level 3: 30%). The chart's hard opens are nearly all raises, and without those folds always raising would be right.
- In the big blind on Hard the same hand, met again from another seat, has the same answer 88% of the time (41 cases; the limit was 80%): with one size of the raise only 10 of 120 questions are hands that turn.
