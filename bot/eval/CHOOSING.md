# Which hands are asked before the flop

1 January 2027. Built in `trainer/web/js/choose.js`, behind the switch `TSOLVER_PRE` in `trust.js` (off). The marks are those of `TSOLVER-STANDARD.md`. All numbers are from simulated runs, not from a player.

## Why

Of the hands as they are dealt, whoever plays by looks is right 92% of the time first in and 89 to 91% in the big blind. Today's choosing (300 questions, level 2, our own grades): first in 73% by looks, 84 different questions, 217 of 300 from the button. Big blind 61% by looks. Hard has 27 first-in questions, then it ends.

## How a question is chosen

1. Kind. A trap: playing by looks is wrong. An edge: some simple player is wrong, or a neighbour on the chart is played the other way. Plain: the rest. Shares by level: 20/50/30, 48/48/4, 56/44/0; Hard 52/48/0.
2. Spot, by how many traps it has, none more than six times as often as another. Hard leaves out a spot without any.
3. Answer, so that no play is right most of the time.
4. Hand. A trap first in comes again after 100 other questions, in the big blind after 60; edges after 110 and 80; plain ones after 200. A hand whose wrong play is only a small slip gets 0.3 of the weight, on Hard none.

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

## What is left

- "Almost any nice hand" is under 70% on level 2, and only just (69%); 70% on level 3 and 72% on Hard. First in alone it is 80%: nearly every hard open is a raise.
- First in alone stays thin: about 200 different questions in 600 on level 2, a third of them small slips. Without slips there are 27 hard opens: none UTG, 3 HJ, 4 CO, 20 BTN.
- Hard never repeats a hand within 30 days, so it uses these up and then says so, as it does today. The Hard column above lets hands come again after their rest; it shows the mix, not how long it lasts.
- Measured again in the app with TSolver's marks in `grade()` (`today.mjs`, 300 questions, level 2): first in 56% right by looks, 146 different questions; big blind 59%, 175 different; the button against a raise 73%, 135 different. Of the first-in questions 36% have a wrong play that is only a small slip. The button against a raise is chosen the old way: always folding is right 83% of the time there, one more reason to deal it seldom. Hard ends after 47 first-in questions and 189 in the big blind.
- The plan of today's session (`daily.js`) gives first in half the weight of the big blind, and both it and Endless give the button against a raise little (`weightOf` in `trust.js`). Not measured.

Scripts: `choosing/deal.mjs` (TSolver's marks), `choosing/today.mjs` (the app itself), `choosing/marks.mjs`. Test: `trainer/test/practice/choosing.test.mjs`.
