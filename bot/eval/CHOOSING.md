# Which hands are asked before the flop

1 January 2027. Built in `trainer/web/js/choose.js`, behind the switch `TSOLVER_PRE` in `trust.js` (on). The marks are those of `TSOLVER-STANDARD.md`. All numbers are from simulated runs, not from a player.

## Why

Of the hands as they are dealt, whoever plays by looks is right 92% of the time first in and 89 to 91% in the big blind. Today's choosing (300 questions, level 2, our own grades): first in 73% by looks, 84 different questions, 217 of 300 from the button. Big blind 61% by looks. Hard has 27 first-in questions, then it ends.

## How a question is chosen

1. Kind. A trap: playing by looks is wrong. An edge: some simple player is wrong, or a neighbour on the chart is played the other way. Plain: the rest. Shares by level: 20/50/30, 48/48/4, 56/44/0; Hard 52/48/0.
2. Spot, by how many traps it has, none more than six times as often as another. Hard leaves out a spot without any.
3. Answer, so that no play is right most of the time.
4. Hand. A trap first in comes again after 100 other questions, in the big blind after 60; edges after 110 and 80; plain ones after 200. A hand whose wrong play is only a small slip gets 0.3 of the weight, on Hard none (one exception: see "Hard folds").

A hand without both a right and a wrong play is never asked. Endless asks one first-in question to two in the big blind.

## What comes of it (TSolver's marks, 600 questions, one first in to two in the big blind)

| | level 1 | level 2 | level 3 | Hard |
|---|---|---|---|---|
| right by looks | 82% | 54% | 46% | 49% |
| right by a careful player | 70% | 52% | 45% | 46% |
| right by playing almost any nice hand | 72% | 69% | 70% | 72% |
| right by always folding / calling (raising first in) / raising | 53 / 41 / 39% | 44 / 50 / 43% | 38 / 57 / 47% | 39 / 57 / 47% |
| no simple player is wrong | 47% | 30% | 23% | 25% |
| wrong play costs only a small slip | 6% | 9% | 13% | 0% |
| different questions | 395 | 302 | 284 | 252 |
| one hard hand first in, at most in 300 | 2 | 3 | 3 | 3 |

## Simple habits (later on 1 January 2027)

Looks are one way to get through, and there are others. `PRE_HABITS` in `choose.js` lists ways to play by the cards or the seat alone: 10 or so groups of hands that somebody likes, each folded otherwise and called, raised, or called with the best raised; and going on by the seat. The best of them, in the app itself (`choosing/pre-today.mjs DRILL LEVEL 600`, one run each):

| best habit | level 2 before | level 1 | level 2 | level 3 | Hard before | Hard now |
|---|---|---|---|---|---|---|
| first in | 67% | 66% | 56% | 56% | 72%, 47 questions | 67%, 69 questions |
| big blind | 88% | 65% | 58% | 59% | 89%, 189 questions | 65%, 108 questions |
| against a 3-bet | 71% | 65% | 56% | 55% | 76%, 61 questions | 59%, 111 questions |
| button against a raise | 90% | not run | 82% | 82% | 100%, 21 questions | 78%, 60 questions |

How: each hand has a mark for every habit, and hands that a habit gets right come less often, by what there is to ask now (`evened`) and by what came in the last 60 questions. Hands that nobody gets wrong have a limit too, or plain folds would make up for everything. All four drills are now chosen this way. Against a raise, Hard ends where a habit was right in more than 66% of the last 60 and what is left cannot mend it. First in it goes on until all 27 hard hands have come.

What it cost, and what is not mended:
- The button against a raise stays above 60%. The chart raises or folds there and hardly ever calls (2% of the questions), so "raises strong hands" is nearly the whole answer. So the drill has no Hard: there it says why and offers Adapts, and Endless on Hard leaves it out (`notHard` in `mix.js`). The Hard column is from before that.
- Hard first in stays at 67%: nearly all its hard hands are raises.
- First in, 47% of the questions on level 2 are small slips (37% before).
- Fewer different questions: 179 first in (189 before), 187 in the big blind (239), 117 on the button (221). One hand comes at most 10 times in 600. When hands come round again the page says so.
- One seat by itself can still be one-sided: first in, UTG is mostly folds.
- Over any 60 questions the best habit is right 55 to 66% of the time on levels 2 and 3, as some habit is always lucky.

## Hard folds (1 January 2027, night)

On Hard nearly all hard hands are ones to play. So folds that tempt now stand beside them, about as many: folding is the only right answer, playing costs something, and ways to choose hands that people have (`temptOf` in `choose.js`) would play it. In the big blind A2o to A8o, K7o to K9o and low cards of one suit; first in K2o to K4o and low cards of one suit. Hands without a clear answer stay out, as before.

Best habit on Hard, until the drill ends, seeds 7, 8 and 9:

| | before | now | questions before | now |
|---|---|---|---|---|
| first in | 67, 66, 65% | 68, 66, 67% | 69, 71, 66 | 68, 70, 73 |
| big blind | 65, 63, 63% | 57, 57, 58% | 108, 100, 73 | 87, 88, 83 |
| against a 3-bet | 59, 58, 61% | 61, 57, 61% | 111, 101, 96 | 122, 112, 124 |

A4o in the big blind is a fold against three of the four raisers. So that nobody can go by what was right the last time, a hand that came with the same answer before comes a quarter as often for each time.

**First in was not mended by these, and could not be.** `choosing/hard-bound.mjs` searches for the best set that has all 27 hard opens: 65% with 54 questions, 63% with 60, 70% with 80. The folds that people do get wrong there, such as A2o to A7o UTG, K9o UTG and HJ, or A3o CO, are never opened by the chart, but opening them costs under 0.05 bb by our own values. That is a close hand, and Hard leaves those out. With them 55 to 56% would be possible.

**The one exception to "no small slips on Hard"** (decided by the coordinator, 1 January 2027). First in, a fold may cost under 0.05 bb if the chart never opens the hand, not even once in 2000, and a way to choose hands that people have would play it. The answer calls it a small slip and never a mistake. It says that the chart always folds the hand, what opening costs each time, and why it loses. Opens that are only a small slip to miss stay out, and so do all small slips against a raise. First in on Hard, seeds 7, 8 and 9:

| | before | with the exception |
|---|---|---|
| best habit | 68, 66, 67% | 59, 58, 60% |
| questions until it ends | 68, 70, 73 | 64, 65, 65 |
| small slips among them | 0 | 23, 22, 23% |
| a raise is right | 51, 54, 52% | 48, 54, 51% |

## What was left before that

- "Almost any nice hand" is under 70% on level 2, and only just (69%); 70% on level 3 and 72% on Hard. First in alone it is 80%: nearly every hard open is a raise.
- First in alone stays thin: about 200 different questions in 600 on level 2, a third of them small slips. Without slips there are 27 hard opens: none UTG, 3 HJ, 4 CO, 20 BTN.
- Hard never repeats a hand within 30 days, so it uses these up and then says so, as it does today. The Hard column above lets hands come again after their rest; it shows the mix, not how long it lasts.
- Measured again in the app with TSolver's marks in `grade()` (`today.mjs`, 300 questions, level 2): first in 56% right by looks, 146 different questions; big blind 59%, 175 different; the button against a raise 73%, 135 different. Of the first-in questions 36% have a wrong play that is only a small slip. The button against a raise is chosen the old way: always folding is right 83% of the time there, one more reason to deal it seldom. Hard ends after 47 first-in questions and 189 in the big blind.
- The plan of today's session (`daily.js`) gives first in half the weight of the big blind, and both it and Endless give the button against a raise little (`weightOf` in `trust.js`). Not measured.

Scripts: `choosing/deal.mjs` (TSolver's marks), `choosing/today.mjs` (the app itself), `choosing/marks.mjs`, `choosing/pre-today.mjs`, `choosing/hard-bound.mjs`. Test: `trainer/test/practice/choosing.test.mjs`.
