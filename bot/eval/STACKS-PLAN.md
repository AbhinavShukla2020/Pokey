# Other stacks after the flop: which ones first, and what it costs

31 December 2026. A plan. Nothing here is started, nothing is spent. **Whether to spend the money is the user's decision.**

## One page

**The gap.** Everything stored after the flop starts from 100 bb. Live players also sit on 40 to 60 and on 150 to 200 bb. How often, nobody publishes; rooms' buy-in limits only show that both are ordinary.

**What the trials say.** With the same starting hands, the flop is played almost the same at every stack. In 12 small solves, playing our 100 bb answer at 40, 60, 150 or 200 bb
cost at most 0.2% of the pot in any flop decision compared. That is two pots and two flops, so a strong hint and not proof. What the stack changes most must then lie on the turn and river, or before the flop.

**So: do not buy flops yet. First a small test, $3 to $4.** Two flops from each of the four pots below, solved at 60 and at 200 bb, and compared with the ones we have. Limits are those of `trust.js`: at most 1.5% of the marks turn,
at most 0.3% at a cost of 2.5% of the pot or more.

- **It passes:** the 100 bb flops can stand in from 60 to 200 bb, and say so. The turn and river are then solved on the device with the right stack, and get a test of their own. No flop library to buy, no room needed.
- **It fails:** buy a set for the stack that failed, as follows.

**Which two stacks:** 60 bb first, 200 bb second, one on each side of 100. 60 is a small buy-in after a while; 200 is a usual top buy-in at $2/$5. That is our judgement, no count backs it.

**Pots:** button, cutoff, hijack, first seat raise to 2.5 bb and the big blind calls. 24 flops each, 96 a stack, the same flops as at 100 bb.

**Starting hands:** those of our 100 bb charts, and the app says so. Our 40 and 200 bb charts are too rough, and for 60 and 150 bb there are none.

**Price of a set (estimates):**

| | 60 bb | 200 bb |
|---|---|---|
| 96 flops | $9 to $14 | $26 to $33 |
| 12 of them again with three other sets of hands | $4 to $6 | $10 to $13 |
| four flops checked by the outside solver | $1 to $3 | $1 to $5 |
| **together** | **$14 to $23** | **$37 to $51** |

The free credits are nearly used up ($208.99 of $219.55 on 31 December), so even the small test needs the user's word.

**Marks:** none at these stacks until the tests are passed. **Room:** both sets would take about 11 MB of the 14 MB free in the hosted copy today.

---

# Details

## 1. Which stacks do live players meet?

**Nobody publishes this.** We found no count of real stacks at $1/$2 or $2/$5 tables. What is public is how much a room lets you buy in for. That gives
the edges, not what is usual in between. In big blinds, read on 31 December 2026:

| Room | $1/$2 | $1/$3 | $2/$5 | Source |
|---|---|---|---|---|
| Bellagio, Las Vegas (since April 2026) | | 33 to 167 | 40 to 200 | [PokerNews][bel] |
| Turning Stone, New York | 25 to 100, a second game 50 to 150 | 33 to 100 | 40 to 100, a second game 40 to 200 | [the room][ts] |
| Tampa Bay Downs, Florida | 30 to 150 | 67 to 267 | 80 to 300 | [the room][tb] |
| The Lodge, Texas | 50 to 150 | 67 to 333 | 40 to 400 | [the room][lo] |

[Wikipedia][wi] says the same in general: at least 50 to 80 bb, at most 100 to 250.

One company counted hands that live players sent to its tutor ([Deepfold][df], 101 players, February to October 2026): 22% under 100 bb, 28% from 100 to 200,
50% over 200. That leans far to the deep side: people ask about big, hard pots, the stack was named in only a third of the messages, three quarters of them were
in Chinese, five players sent half of them, and the stakes are not given. We do not use it as a share.

What follows, and how sure:

- **Sure:** 40 to 60 bb and 150 to 200 bb are both ordinary. Every room listed allows the first at one table at least, and all four allow 150 bb or more at some table.
- **Likely:** the shorter stack of the two decides, so a pot is shallower than the average stack at the table. A deep pot needs two deep players.
- **Not known:** how often each happens. Any percentage would be invented, so none is given.

[bel]: https://www.pokernews.com/casino/news/2026/04/bellagio-updates-buy-in-limits-aria-gears-up-summer-classic-51034.htm
[ts]: https://www.turningstone.com/gaming/poker-room
[tb]: https://www.tampabaydowns.com/poker/cash-games/
[lo]: https://thelodgepokerclub.com/cash-game-poker-how-many-big-blinds/
[wi]: https://en.wikipedia.org/wiki/Blind_(poker)
[df]: https://deepfold.co/en/blog/live-poker-strategy-player-data

## 2. Starting hands: our charts at those stacks are not good enough

The charts were trained at 20, 40, 100 and 200 bb only. Asked for 60 bb they give the 40 bb answer, asked for 150 bb the 200 bb answer, number for number.
So there is no 60 or 150 bb chart. And the two that exist are rougher than the one at 100 bb (six seats, raise to 2.5 bb; "out of order" is
`test/core/charts.mjs`: a hand played at least 25 points in 100 less often than a clearly worse one; big: 50 points or more):

| | 40 bb | 100 bb | 200 bb |
|---|---|---|---|
| Button raises | 38% of hands | 40% | 38% |
| Cutoff raises | 28% | 29% | 19% |
| Hijack raises | 22% | 26% | 12% |
| First seat raises | 16% | 20% | 8% |
| Big blind calls the button | 24% | 27% | 33% |
| Out of order, four opens together | 38, 7 of them big | 19, 4 big | 53, 14 big |
| Out of order, big blind against the four | 63, 20 big | 28, 5 big | 103, 36 big |
| Button's hands without one clear action | 39% | 23% | 50% |

At 200 bb the first seat raises 8% and the hijack 12%, less than half of what they raise at 100 bb. We know no reason for so big a drop, and with that much disorder it looks like too little
training, not like poker. Flops solved from it would carry that on.

**So:** use the 100 bb hands at every stack. The drill then says so: "both play the hands of 100 bb". It is honest, both sides are clean, and it answers a question a player
can use: *same hands, other stacks, what changes?* It is not the full answer for that stack, since the hands themselves should shift a little. How much that matters is
exactly what the ranges test in section 5 measures, with the 40 or 200 bb chart as one of the other sources.

Better charts at 40 and 200 bb would need training. That is a project of its own and not needed for a first set.

## 3. How many flops, and what they cost

The pots: button, cutoff, hijack and first seat raise to 2.5 bb, big blind calls. After the flop, Practice by itself deals only these four, and by our charts they are among the most common.

A first useful set is **24 flops for each of the four pots, 96 a stack**, the same 24 in every pot and among those already solved at 100 bb. Then every answer has its twin at 100 bb.
24 because averages over 12 or more flops came within about 2 points of those over 93 (`trainer/HANDOFF.md`), and 24 leave room for each kind of board.
It is enough for Study and for a drill of its own. It is not enough for Play, where a dealt flop is nearly always another one.

**Every price here is an estimate from the 100 bb solves.** Price of one flop, same standard as today (three bet sizes, a raise on every street, 0.1% of the pot). From `price.py`, which was fitted to 533 finished flops, with the
memory counted by the solver itself for every stack, over 18 flops mixed about as they are dealt:

| both start with | button | cutoff | hijack | first seat | 96 flops | biggest flop holds | mean time |
|---|---|---|---|---|---|---|---|
| 40 bb | $0.08 | $0.06 | $0.05 | $0.04 | $6 | 7 GB | 11 to 21 min |
| 60 bb | $0.14 | $0.10 | $0.08 | $0.07 | $9 | 12 GB | 17 to 27 min |
| 100 bb, to compare | $0.23 | $0.17 | $0.14 | $0.11 | $16 | 20 GB | 21 to 28 min |
| 150 bb | $0.33 | $0.23 | $0.18 | $0.15 | $21 | 26 GB | 23 to 36 min |
| 200 bb | $0.39 | $0.28 | $0.22 | $0.18 | $26 | 31 GB | 22 to 41 min |

The button at 100 bb really cost $0.22 a flop, so the sum fits there. The trials (section 4) needed more rounds, so the first page gives half as much again at 60 bb and a quarter more at 200 bb as the upper end.
Twenty flops side by side make 96 a matter of about two hours.

## 4. Trial solves on this Mac (31 December 2026)

Hands of the 100 bb charts, two threads, to 0.1% of the pot. They count for nothing else. The Mac was busy, so processor time is given and not time on the clock.

| | 40 bb | 60 bb | 100 bb | 150 bb | 200 bb |
|---|---|---|---|---|---|
| **Button against the small blind's 3-bet, Qs7s2s, today's bet sizes** | | | | | |
| processor minutes | 0.2 | 1.6 | 4.9 | 6.9 | 12.0 |
| rounds | 125 | 350 | 450 | 450 | 550 |
| **First seat against the big blind, Qs7s2s, fewer sizes (`river2`)** | | | | | |
| processor minutes | 3.6 | 8.8 | 8.8 | 10.4 | 14.1 |
| rounds | 400 | 575 | 450 | 475 | 575 |
| tables, before suits that are alike are joined | 1.8 GB | 2.9 GB | 4.1 GB | 5.1 GB | 5.6 GB |
| **The same on Qh8h4s** | | | | | |
| processor minutes | | 18.8 | 22.4 | | stopped |
| rounds | | 625 | 550 | | |

- **Price at 200 bb:** 1.6 times that of 100 bb in the first seat's pot, just as estimated. It took up to a quarter more rounds, so the range goes up by a quarter.
- **Price at 60 bb:** the estimate says 0.6 times that of 100 bb. Measured 1.0 and 0.8 times, because it took more rounds. So the range goes up by half.
- The 200 bb solve on Qh8h4s was stopped half way because the Mac ran short of memory. Nothing was solved with the full bet sizes in a pot without a 3-bet.

**Playing the 100 bb answer at another stack.** 36 decisions on the flop that come up at least 1% of the time and offer the same choices at both stacks. What is lost is an average over the hands, by the other stack's own values:

- At most 0.19% of the pot in any decision, mostly 0.01 to 0.05%.
- The hand's most usual play at 100 bb costs 2.5% of the pot or more with at most 1.3% of the hands in a decision.
- The mix does move. First seat bets Qs7s2s 53, 60, 57, 64 and 66% of the time at 40, 60, 100, 150 and 200 bb. But those plays are worth nearly the same.
- It fits what was measured before on three flops after a raise to 5 bb: the 100 bb answer at 200 bb lost at most 0.37% over the whole flop (`trainer/HANDOFF.md`).

What this does **not** show: decisions where another stack allows other raises (all-in, or a second size) were left out, and those are where a short stack matters. Turns and rivers were not compared. One flop has one
suit only, where little is raised. The button's pot was not tried. And both stacks used the same starting hands; whoever plays other hands at 200 bb gets other answers.

## 5. When may marks be given?

For a set of its own solves. (If the 100 bb flops are to stand in, the small test of the first page comes in place of point 1, and points 2 and 3 stay.) Until all three hold, `trust.js` stays as it is: "stacks other than 100 bb: not measured".

1. **Solved well.** 0.1% of the pot, every file checked as today.
2. **It does not hang on the starting hands.** 12 of the 96 flops a stack, three a pot, solved again with hands from three other sources: two other trainings at 100 bb and
   the 40 or 200 bb chart. Limits as for 100 bb: at most 1.5% of the marks turn, at most 0.3% at a cost of 2.5% of the pot or more, at most 10% of the "wrong" marks false,
   and at least 40% of plays get a mark. Flops, limits and the 6% line for cutoff, hijack and first seat are fixed before solving. A stack that misses gets no marks.
   At 100 bb those three pots passed only with the 6% line, and the 200 bb chart is far from the 100 bb one, so 200 bb may fail.
3. **An outside check for each stack.** Four flops, one a pot, given to GTOpen with our hands and sizes, as in `OUTSIDE-CHECK.md`. It shows whether our solver is right at that depth, not whether the hands are.
   A flop cost $0.2 to $0.8 at 100 bb; the ranges on the first page scale that roughly by memory.

Play stays without marks at these stacks: the flop dealt is nearly never a stored one. In the app the stack must become a condition of its own in `trust.js` and in the search for a stored flop, so that a 200 bb flop is never taken for a 100 bb one.

## 6. Room in the hosted copy

- The release candidate of today (d0ca8a85) is 220.9 MB in 331 files. Our own limit is 235 MB, the host's 512 files and 256 MiB, with what the last version leaves behind counted in. **About 14 MB are free**, and files are no problem.
- 606 button flops took 47.4 MB, 78 kB each. The other three pots are smaller (75, 60 and 50% of that by their files here), so 96 flops are about **5.3 MB**, two stacks 10.7 MB (estimate). Deeper trees may store a few more decisions.
- So two stacks fit only if the bigger set of rivers and the other data on their way leave that much. If not: one stack, or 12 flops a pot.
