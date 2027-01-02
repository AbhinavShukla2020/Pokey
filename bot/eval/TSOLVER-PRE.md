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
