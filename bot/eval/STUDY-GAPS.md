# Study next to GTO Wizard: what is missing here

31 December 2026. From GTO Wizard's public help pages ([study mode](https://help.gtowizard.com/study-mode/), [ranges](https://help.gtowizard.com/ranges-tab/), [breakdown](https://help.gtowizard.com/breakdown-tab/),
[reports](https://help.gtowizard.com/aggregate-reports-guide/), [drills](https://help.gtowizard.com/manage-training-drills/)) and our own notes (`trainer/BACKLOG.md`). No login, nothing of theirs is copied. The pages may be older
than the product. How much a live 1/2 or 2/5 player gains is a judgement, not a measurement.

| | There, missing here | Gain at live 1/2, 2/5 | Needs solves |
|---|---|---|---|
| 1 | **From a report straight into practice.** Their flop report opens practice mode for the flop or group in view. Our flop reports had such a button; Turn cards, River cards and Every turn card had none, and Practice could only be told "a turn", not which line or card. | High: reading a pattern is not yet playing it. | No. **Built, see below** |
| 2 | **Other stacks after the flop.** Our stored flops all start from 100 bb. Live players often sit on 150 to 200 bb, or on 40 to 60. | High, above all in big pots with one pair | Yes, a library for each stack |
| 3 | **Reports for more pots and all flops.** Theirs cover all 1,755 flops; ours have 582 for BTN against BB, 133 to 137 for each of three other seats, fewer elsewhere. Our turn and river reports know four raised pots against the big blind and no 3-bet pot. **Partly built Dec 31 ("Kinds of board"):** 24 pots hold 20 flops or more and now have a report by kind of board, 12 of them 3-bet pots; 30 hold 12 or fewer, too few. Still open: hands, turns and rivers of 3-bet pots. | Medium: 3-bet pots are rarer live, but big | Yes: more flops, then their turns |
| 4 | **What a mistake costs, painted on the chart.** Theirs colours the chart by the difference in EV between two plays. Ours shows the EV of each play for one hand, and the strategy or the EV on the chart, not the loss. | Medium: it shows which hands matter and which are close | No. **Built for two-player pots after the flop**, only where Practice may grade the play; the rest is striped, "Not sure". Not before the flop and not for several players: there most values are not exact enough |
| 5 | **A blocker score for each hand** (how much of the other player's best and worst hands it blocks). Ours can filter by a card held and says it in words. | Small: against players who call too much, blockers decide little | No. **Built in words, not as a score:** which card takes away what, on turns and rivers, and "Your cards hardly matter here" where that is so (on six turn and river decisions of one flop: 85% of the hands) |

**Here already:** both ranges side by side by kind of hand, equity spread, strategy, EV and equity on the chart, filters, a play set by hand and solved against ("nodelock"), every turn or river card of a spot, own notes, saved spots.
**Not in the list because unclear:** whether their practice can be opened from a turn report. Their help page does not say so.

## Built: "Practise it"

On Turn cards and River cards, from either chair, and on Every turn card for the very card that is open. Practice then deals only that pot, that way through the flop and the turn, and that kind of card.
It deals and grades by the rules it already had: only pots of `trust.js`, never a doubtful answer, no grade from a report. Turns and rivers are solved on the device as in the other turn and river drills.
Hands to give up and hands to go on with come in turns (`bothSides()`): before that, somebody who always checked was never wrong in 8 hands. After it, in 36 hands of three such drills, always giving up was wrong 17 times and never giving up 14 times.
Each hand took 2 to 27 seconds to come on a busy Mac, mostly 3 to 8. The rarest line tried (BB facing a third bet after 75% on the flop) took 3 to 59 seconds in nine deals, half of them under 12. A phone was not measured.
Program: `trainer/web/js/study-line.js`; test: `trainer/test/study/line-drill.test.mjs`.
