# Any flop, solved on the device, to look at in Study: the second test of the feature

Written on 31 December 2026, before any of its thirty flops was solved on a device setting. **Not started.** The first test (`any-flop.md`) was not passed; the switch `SHOW_HERE` in `trainer/web/js/menu.js` is off.
A pass does not turn it on: that is the user's decision in any case.

It is the second test of "Solve a flop" in Study, and the fourth of the device's flop solver: two versions missed their limits in December, for solves of flops from own hands.

## What was changed after the results of the first test were seen

| | First test | This one | Why |
|---|---|---|---|
| Solves | two, no play where they disagree | one | The second one prevented no wrong play on the 30 flops, and none on nine used ones. It doubles the waiting |
| A flop that does not reach 0.14% | the test is missed | it is refused, and shows nothing | utg-bb AhKdJc and hj-bb QhJdTc stopped at 0.147 and 0.151% after 6,000 rounds. Refusing is honest; showing it is not |
| Refusals | - | at most 10% of the flops | So that refusing cannot make a pass |
| Single hands shown wrong | reported without a verdict | two limits | They were the weak point: up to 4.0% of the pot |
| Close folds against a raise | shown | no play | All wrong hands on the flops that would be shown were such folds. Found on these very flops: see "The rule for folds" |

**One solve and refusing make a pass easier for one reason only**: a flop like these two no longer ends the test. The two new limits make it harder. The rule for folds makes limits 5 and 6 easier and limit 3 harder. All other limits are those of the first test.

## The candidate

1. The flop is solved once, seed 1, 3 rivers a turn card and round, constant chance of 0.1%, until its own estimate is 0.14%.
2. It gets at most **6,000 rounds**, the number that the first test's program had. If it is not there by then, the app says that this flop could not be solved well enough on this device, and shows nothing of it.
   The app does this behind the closed switch (`MOST` in `trainer/web/js/here-flops.js`; with several processors too). It also stops after an hour, which comes first only on a very slow computer, and refuses then as well.
   With several processors the app may measure between two steps of 8 rounds, so it can stop a few rounds sooner than the test's program.
3. No play is shown for a hand of which less than 10% of what it began with is left, or less than 50% if its two best plays are within 1% of the pot.
4. **No play is shown for a hand facing a raise if folding is its most frequent play and the best other play is worth less than 5% of the pot less than folding**, by the device's own values.
5. Nothing is said behind a play that a range makes less than 5% of the time.
6. No grades, neither here nor on turns and rivers behind it.

### The rule for folds (point 4)

Written on 31 December, after the first test and before any flop of this one was solved. **It was found on the first test's flops, so what it does there proves nothing about new ones.**

- What the wrong hands had in common: four hands on three of the 28 flops that would be shown (co-bb 4h3d2c QhTh, sb-bb Kd7h6s 8h4s, utg-bb 8s7h5h 7c5s and 7d6c). Each faces a raise of its own bet, the device folds it always, and the stored flop
  calls nearly always, for 2.0 to 2.2% of the pot. By the device's own values the call was 2.0, 2.0, 2.5 and 4.8% of the pot worse than the fold. Each has a weight of at most 0.004% on its flop and 21 to 42% left of what it began with. The second solve says the same as the first, so the two could never tell.
- Why there: the device's value of going on is off by 0.7 to 1.6% of the pot on average for hands it folds to a bet, and by 5.3% for hands it folds to a raise (3.2% on the 24 used flops below). A fold that is closer than this is not known. That is where the 5% come from.
  It is close to the last of the four all the same (4.8), and 5% was chosen with that in view.
- On these 28 flops it hides the four hands and 0.19% of the decisions besides (at most 1.2% on a flop). Hidden in all: 0.82% on average, 4.65% on utg-bb 8d8c5s, close to limit 3. Of what the rule hides, 99.9% by weight was right: it takes a tenth of what was shown against a raise.
- **On the 24 used flops, which had no part in finding it**, it hides 0.26% (at most 0.8%) and catches one of the four wrong hands, the dearest (utg-bb 7s5h3h, 4.4%).
  The other three, on two flops, are of another kind and stay: sb-bb AhJsTh 8c6s and Td7c against a bet, at 42% fold, 38% call and 20% raise, and hj-bb AhQh6h Ks8s, a bet that should be a smaller one (2.4%). No sign was found for those that does not hide far more: the same rule against every bet hides 3.8% on average.
- So these 24 would have met limit 6 with 2 of 24 (3 without the rule) and limit 5 with 2.4%, by a hair. At that rate a new thirty has about three chances in four of meeting limit 6. The rule helps; it does not make a pass likely by itself.

**The engine is open.** The work on river groups (branch river-groups) may change how river hands are grouped (64 strength groups today). Whether the test judges today's grouping or a new one is agreed when step 1 of that work is in, and is
written here, with the commit of the engine, before the first solve. After that nothing of the engine changes.

## Limits

As in the first test:
1. **True loss** by the small measure at most **0.10%** of the pot for either player, on every flop that is shown (0.20 points are added, so 0.3%).
   On the five flops of the independent check, by the exact program: *passed* if loss plus errors is at most 0.3% for both players, *failed* if loss minus errors is over it, otherwise *undecided*, solved finer later and no pass.
   The small measure groups rivers as the solver does, so it cannot see a fault of the grouping. That makes the five more important than their number says.
2. **Bad plays shown, by weight**: the average over the flops plus one standard error at most **0.3%**, no flop over **2%**. A bad play is made less than 15% of the time by the stored flop and costs 1.5% of the pot or more.
3. **Hands without a play**: at most **2%** on average and **5%** on any flop.

New:

4. **Refused**: at most 3 of the 30 flops. One flop in ten that is not answered can still be explained to a player. More, and the button does not keep what it says.
5. **The dearest single hand shown wrong costs less than 2.5% of the pot.**
   - Reason: from 2.5% on the app itself says "mistake" and no longer "small mistake" (`model.js`). In Study a player learns the play that stands there. What the app would hold against them as a mistake, it must not teach.
6. **At most 10% of the flops that are shown have a hand shown wrong** (a bad play as in 2).
   - Reason: a player looks at a few hands on each flop, and cannot see which is the wrong one. On nine flops out of ten there should be none to meet. It is a share, so that refusing flops does not loosen it.

**These two were set by what the app calls a mistake and by one in ten, not by the results. But the results were known, so here is how they stand to them:** without the rule for folds, on the first test's 28 flops that would be shown, the dearest hand cost 2.2% (4.0% on AhKdJc,
which would now be refused), and 3 of 28 flops had one, 11%. Two of 30 would have been refused, which 4 allows. So the first test would have met 4 and 5 and missed 6, by a hair. When the rules were committed, four of its flops were still out; only these figures were changed since, no limit. On the 24 used flops before it one hand cost 4.4%, which misses 5.

**Reported without a verdict**: December's rule for a costly play (over 1%, not the favourite of the stored flop), rounds, and which flops were refused.

**A limit is not moved and no flop replaced from the first solve on.** A flop that does not come back because a machine was taken away is solved again with the same numbers.

## The flops

`trainer/test/flops/any-flop-2-flops.json`: six in each pot, by the smallest sha256 of the seed **`any-flop-2, 2026-12-31 `** (with the blank at the end) and the flop's name:

    node trainer/test/flops/any-flop-draw.mjs --seed "any-flop-2, 2026-12-31 " bot/eval/any-flop-2-used.json

- Left out are 559 boards in any pot: all that a test, plan or measuring program on any branch named by today, with the first test's thirty and the eight of `ranges-3bb/fresh.json`. Not left out for that alone are two lists of flops
  whose stored solutions were compared (size-river, size-late). I know of no solve by the device in them, but have not gone through every program there.
- Left out too is what is the same flop with other suits. Before anything was solved, a first draw had nine of those; it was thrown away and the draw repaired. The first test had none.
- The pool is small for SB against BB: most of its stored flops were used.
- **The exact five**: the first of each pot, in the order of the draw, that is not refused. If none is: btn-bb 8h7d7c, co-bb Qd7h5s, hj-bb Tc7s4h, utg-bb Th7h4s, sb-bb Kh9h3h.
- Whoever changes the engine leaves these thirty alone until the test is done.

## How it is run, and what it costs

Processors on Modal, `bot/eval/any-flop-app.py`: the first test's btn-bb Jc8d3d came out the same there and on this Mac to the last bit. Judge: `node trainer/test/flops/any-flop-judge.mjs --second OUT`.

- Each flop is solved once; a refused one stops there, for the others the loss of that very solve is measured. The program and the judge take the same exact five.
- Tried on this Mac with two small flops and nothing on Modal (`any-flop-app.py … dry`): the first of the pot was refused (for the trial with a goal a little lower), the second taken for the exact check, its loss the same as by the old way to the last digit, and the exact check done; a second start found nothing left. Too little money and a made-up account over its stop were tried as well.
- The exact step of the first test, never run, would have stopped at once on two of its five flops: the exact program goes by the tables counted for every board (18.6 GB for btn-bb Jc8d3d), and was told the memory of the container, 15 GB. Now it is told the count, and the container is sized by what is really held.
- Money: the program needs `--stop` and `--most` from the ledger row. A flop only starts while what is spent, what runs and the flop at its dearest stay under `--most`; what is left out is named.

- Build: at most $0.13. The thirty device solves: about $1.50 expected, by the first test's prices; $4.61 if every one took all of 4,200 s, so `--most 1.80` holds it, and about ten run at a time.
- The five exact ones: at most $1.52 for the first of each pot, $1.77 with the dearest choice. Never run on a flop of this size.
- **In all about $2.60 expected, at most $3.70.** $3.00 is kept in the ledger today.

It starts only on the coordinator's word, after the engine is agreed and written in above.

## Result

Not run.
