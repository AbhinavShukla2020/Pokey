# What another solver has checked, and what it has not

31 December 2026. Details and limits: `OUTSIDE-CHECK.md` (two players), `GTOPEN-THREE.md` on branch `gtopen-three` (three players).

**In short.** We gave the same hands to GTOpen, a free solver written by other people that shares no code with ours. On two-player hands it agrees with ours almost everywhere. Of the plays the app calls right, one was wrong on 30 flops, in a hand that hardly ever gets there.
Of the plays it calls wrong, a few were really fine: at most 1 in 30 on 28 of the 30 flops, and about 1 in 12 on two of them. Most of those were close calls.
**One kind of pot did not pass:** the hijack raises, the big blind 3-bets and the hijack calls. The app gives no grades on the flop there any more.
And these are samples: 30 of the app's 2,424 stored two-player flops, plus 6 turns and 6 rivers. Some kinds of pot have never been checked.

**Where this stands.** The check is closed for now and nothing is running. Everything it led to is in the app or on its way with release 106. The last section says how to go on.

**What this can and cannot show.** GTOpen got our starting hands and our bet sizes. So it checks whether our solver works out the answer correctly. It does not check whether the starting hands themselves are right.

Pots are named by who raised and who called. "Wrong marks" means marks of the app, right or wrong, that GTOpen contradicts.

## Two players, flops the app has stored

| Kind of pot | Stored | Checked | Result |
|---|---|---|---|
| Button raises, big blind calls | 582 | 6 | Good. 0.34% wrong marks, no big mistakes. On one flop, Ad8d4d, it was 1.2%, more than we allow for the pot as a whole. Three of the six have all three cards of one suit |
| Cutoff raises, big blind calls | 133 | 2 | Good. No wrong marks |
| Hijack raises, big blind calls | 136 | 2 | Good. No wrong marks |
| Under the gun raises, big blind calls | 137 | 2 | Good. No wrong marks |
| Small blind raises, big blind calls | 114 | 1 | Good. 0.05% wrong marks, none big. One turn and one river were good too |
| Someone else than the big blind calls a raise (ten pots) | 207 | 1 | Good on that one flop (under the gun raises, cutoff calls): 0.53% wrong marks, none big. The other nine pots: **never** |
| Pots after a big raise to 5 bb | 180 | 0 | **Never** |
| A raise over a player who limped | 48 | 0 | **Never** |
| Button raises, small blind 3-bets, button calls | 180 | 3 | Good. 0.35% wrong marks, none big |
| Button raises, big blind 3-bets, button calls | 174 | 4 | Good. 0.12% wrong marks, none big |
| Cutoff raises, button 3-bets, cutoff calls | 157 | 3 | Good. 0.48% wrong marks, none big. On one flop, AhJh6h, it was 1.5%, nearly all of it one hand, a pair of fives. One turn and one river were good too |
| Hijack raises, big blind 3-bets, hijack calls | 33 | 1 | **Did not pass.** 0.91% wrong marks, and 0.44% were called a big mistake and are not (we allow 0.3%). No grades on these flops for now |
| Cutoff raises, big blind 3-bets, cutoff calls | 33 | 1 | Good. No wrong marks |
| Under the gun raises, big blind 3-bets, under the gun calls | 33 | 1 | Good. No wrong marks |
| The seven other 3-bet pots after a usual raise | 204 | 0 | **Never** |
| 3-bet pots after a raise to 4.2 bb | 60 | 2 | Good. 0.23% wrong marks on one (nearly all of it one hand, a pair of aces, and there we were off by a lot), none on the other |
| 4-bet pots | 13 | 1 | Good. 0.17% wrong marks, none big |

Practice by itself deals only the first four kinds after the flop. The button's pot rests on six flops, the other three on two each. That can show a fault but cannot prove the hundreds of other flops.

**Decided after we had seen these figures.** Most of the marks that GTOpen contradicted were one decision: the first player bets the flop at once, with a hand that never does. We said such a bet loses 1.5 to 1.7% of the pot, GTOpen 1.0 to 1.5%.
So in the button's pot and in the ten pots where somebody other than the big blind calls, such a bet is now called wrong only from 2% on. Below that it gets no grade. It never becomes right.
This touches at most 1.6% of the questions of any of these pots, and next to none of those Practice deals. Because we chose it after seeing the flops, they do not prove that it is the right line. For the ten pots it rests on a single flop.

**What went wrong in the hijack's pot.** On a flop with a pair of kings the hijack nearly always just calls or folds. We said that raising there with hands like ace-five suited loses 4 to 5% of the pot. GTOpen says 0.6 to 1.4%.
Our solver hardly ever makes that raise, so it has probably not worked out well what happens after it. GTOpen hardly ever makes it either, so its price is not proven. The limit was written down before we looked, so the grades came off. Study still shows the solution for these flops and says why there is no grade.
Practice deals this pot only in the 3-bet drill, about 1 question in 25 there, and other 3-bet pots take its place.

**Is that a wider problem?** Partly. Of all marks that GTOpen contradicted on the 30 flops, only a quarter were plays our solution never makes; the rest were close calls. But of the big mistakes among them, 26 of 27 were such raises.
Most marks on such raises are right all the same, so on other flops they keep their grades. Whether they should lose them is the first thing to test next, see the end.

**Decided before.** Because Ad8d4d stood out, we checked two more flops of one suit and wrote down first what would follow. Both were good, so nothing was changed there.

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

Nothing here has been started. The prices are for Modal, from what earlier solves used; so far all of it was covered by the free credits.

**1. Should raises that our solution never makes lose their grades?** About $1.00, limit $1.50, about an hour and a half.
- The rule would be: where under 0.1% of the hands raise on a two-player flop, a raise gets no grade. Nothing would ever become right by it.
- In the pots Practice deals by itself it would take a mark away in at most 0.15% of the questions. In 3-bet pots it would be 1 to 13%, depending on the pot.
- The test: 14 stored flops that GTOpen has not seen, 12 from 3-bet pots and 2 from pots with one raise. They are drawn and named already.
- The rule comes if more than 5% of the marks it would take away are really fine, or more than 1% are fine though we call them a big mistake. Otherwise it does not come.
- On the flops seen so far those figures were about 1.5% and 0.6%, so the answer may well be no. The flops, limits and steps are in `OUTSIDE-CHECK.md`, "Plan: raises the solution never makes".

**2. The pots nobody has looked at.** A pot after a 5 bb raise and the seven 3-bet pots come first. One 3-bet flop cost $0.02 to $0.06. The 5 bb pots have not been priced.

**3. One more pot where somebody other than the big blind calls,** because the 2% line there rests on one flop. Not priced.

**4. More turns and rivers.** Twelve is few for something the app works out new every time. Not priced.

To give the hijack's pot its grades back, it would need new flops that pass the limits, more than the one that failed. No plan for that is written.
