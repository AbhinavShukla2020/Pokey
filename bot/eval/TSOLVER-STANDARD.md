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

For every kind of play (fold, call, raise; an all-in is a raise; sizes are not judged), f = how often the chart makes it with this hand.

| f | |
|---|---|
| **85% or more** | right, and the one answer |
| **15 to 85%** | right, but not the only one. A solution only mixes plays that are worth about the same to it. The page says "either is fine" |
| **3 to 15%** | no verdict. It may be noise of its training |
| **3% or less** | wrong, unless one of the two below takes it away |

- **Our own values take a "wrong" away, and do nothing else**: where we have measured the play against the chart's favourite and it loses less than 0.05 bb, it is no mistake. They never make a play right or wrong by themselves.
- **GTOpen takes grades away, only in spots where somebody may call** (big blind, button): a "right" that GTOpen makes under 15% of the time, a "wrong" that it makes 15% or more, and the whole hand if the two are 50 points or more apart in any play. Only names of hands go into the app, none of its numbers.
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
