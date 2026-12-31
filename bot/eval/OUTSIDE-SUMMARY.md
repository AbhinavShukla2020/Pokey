# What another solver has checked, and what it has not

31 December 2026. Details and limits: `OUTSIDE-CHECK.md` (two players), `GTOPEN-THREE.md` on branch `gtopen-three` (three players).

**In short.** We gave the same hands to GTOpen, a free solver written by other people that shares no code with ours. Everything two-player that we tried agrees: of the plays the app calls wrong, at most 1 in 80
turned out to be fine on nine of the ten flops, and 1 in 44 on the tenth. No play it calls right was wrong on any flop. But these are samples: 10 of the app's 2,424 stored two-player flops, plus 6 turns and 6 rivers. Most kinds of pot have never been checked.

**What this can and cannot show.** GTOpen got our starting hands and our bet sizes. So it checks whether our solver works out the answer correctly. It does not check whether the starting hands themselves are right.

Pots are named by who raised and who called. "Wrong marks" means marks of the app, right or wrong, that GTOpen contradicts.

## Two players, flops the app has stored

| Kind of pot | Stored | Checked | Result |
|---|---|---|---|
| Button raises, big blind calls | 582 | 2 | Good. 0.23% wrong marks, none a big mistake. All were ace-jack betting into the raiser on Qh8h4s, a close call |
| Cutoff raises, big blind calls | 133 | **0** | **Not checked yet.** Only one turn and one river were, both good. Two flops are chosen and wait for computer time |
| Hijack raises, big blind calls | 136 | 2 | Good. No wrong marks |
| Under the gun raises, big blind calls | 137 | 2 | Good. No wrong marks |
| Small blind raises, big blind calls | 114 | 0 | Never as a flop. One turn and one river were good |
| Someone else than the big blind calls a raise | 207 | 0 | **Never** |
| Pots after a big raise to 5 bb | 180 | 0 | **Never** |
| A raise over a player who limped | 48 | 0 | **Never** |
| Button raises, big blind 3-bets, button calls | 174 | 1 | Good. 0.23% wrong marks, none big |
| Cutoff raises, button 3-bets, cutoff calls | 157 | 0 | Never as a flop. One turn and one river were good |
| All other 3-bet pots after a usual raise | 483 | 0 | **Never** |
| 3-bet pots after a raise to 4.2 bb | 60 | 2 | Good. 0.23% wrong marks on one (nearly all of it one hand, a pair of aces, and there we were off by a lot), none on the other |
| 4-bet pots | 13 | 1 | Good. 0.17% wrong marks, none big |

Practice by itself deals only the first four kinds after the flop. Of those, the cutoff's raise is the gap.

## Two players, turns and rivers

| | Checked | Result |
|---|---|---|
| Turns | 6, one each from six kinds of pot | Good. 0.08% of the plays called wrong were fine |
| Rivers | the 6 behind those turns | Good. No wrong marks |
| Which bet size is right on a turn | the same 6 turns | Good. No size called wrong was fine; 0.3% of those called right were not |
| Which bet size is right on a flop or river | 0 | **Never** |

The app works these out when they are needed, so there is no fixed number of them. Twelve is a small sample.

## Three or more players

| | Checked | Result |
|---|---|---|
| Flops: button raises, both blinds call (8 have marks) | 2 fully, 6 partly | The 2 fully checked, AhTh6s and AhJd3d, are good. The other 6 are good only as far as a partial check goes, see below |
| Rivers, three players | 4 test rivers, not the stored ones | Good. At most 0.39% wrong marks. But one stored river probably has five wrong marks, see below |
| Turns, three players | 4 test turns | **2 of 4 failed.** The app gives no marks there |
| Four or more players | 0 | **Never.** Two stored rivers have marks, checked only by our own exact solver |

**The eight flops.** In a full check GTOpen finds its own play everywhere. In a partial check our own play on the flop is held fixed and GTOpen only finds the turns and rivers. A partial check cannot show that we have a wrong price for a bet that is
hardly ever made, because that price depends on how the others answer it on the flop.

- **Js8s4c:** a full check stopped just short of its goal, so it gives no verdict. It did contradict 2 of the 907 marks on rare bets there: betting big with a set of eights, which we called a big mistake and GTOpen says costs almost nothing.
- **The other five** (JhTh9c, KcTc7d, Qs9c4c, KhJsTd, JcTd4c) only had the partial check.
- **Since then** marks on rare bets and raises have been taken off the six flops without a finished full check. 2,461 marks on raises came back by a stricter rule. That rule was found on these same flops and has not been tested on others.

**The stored river.** On Kd8c5h2sTh, where the cutoff raised and the button and big blind called, the app calls raising with 33, 44, 66, 77 or 99 wrong at one point. A longer solve of our own, not GTOpen, puts the cost at 0.3 to 0.5% of the pot instead of 3 to 4%. All stored three-player
rivers are being solved longer now.

These pots are not in normal Practice, for another reason: with other good starting hands too many river marks change (`THREE-SURE.md`).

## Never checked by another solver at all

- Everything before the flop: which hands to raise, call or fold, and all starting hands used after it.
- Stacks other than 100 bb.
- Flops you type in yourself that are not stored.

## Also checked

Nine example hands whose values GTOpen publishes: ours came within 0.02% of the pot on all nine.

## What to check next

1. The two cutoff flops, because Practice deals that pot.
2. More button flops: 2 of 582 is thin, and it is the pot with the most stored flops.
3. One flop where the small blind raises, and one where somebody other than the big blind calls.
