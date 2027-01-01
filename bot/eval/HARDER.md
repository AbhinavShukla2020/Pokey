# Harder for better players: hands that go against their own kind

Written January 1, 2027, before the hands were added or anything was measured with them.

**Why.** A player who knows what top pair, a small pair or a missed hand mostly does is wrong in one hand of eight on Hard. Hard was chosen by five simple players, and what they get wrong a better one mostly gets right.
A first try preferred "exceptions" by the table of `habits.js` (top pair mostly calls a river bet, over all rivers). Two seeds: the better players were wrong no more often (14% before and after), since at the very decision most of these hands do what their kind does there.

**What counts (`rare`).** At this very decision most hands of the same kind (`cat` of `read()`), weighted by how often the player holds them, play otherwise; the answer is clear by the grade as it is; and the play of the others is itself graded wrong for this hand. So it is tempting, and not close.
In the streets that are stored there are thousands of these. Nothing is solved, no limit is touched.

**What is added.** `late-pack.mjs rare` marks those in the list and adds at most 14 for each drill, answer and side (hard: most simple players wrong; plain: the basic rules right, the better player tempted), at most one of a drill in a decision. Each passes what every hand of the list passes.
On Hard, and on Adapts for who gets most hard hands right, a `rare` hand counts three times, one that every simple player gets right 0.15 times.

**It stays if**, on Hard, four seeds:
1. `kind-tell.mjs`: knowing the kind of hand is right in at most 65% of any of the five drills, no single answer in more than 60%;
2. hands that every simple player gets right come to less than half of what they were;
3. the player who goes by kinds ("expert" in `choice.mjs`, sees a third of the exceptions) is wrong clearly more often after the flop (more than two standard errors), and no other player less often.

**Adapts, a second look (written before its result).** The player with plain rules ("good") was wrong in 16% there before, and in 10, 17 and 12% with three versions that differ little: the runs scatter more than the errors given. So that player again on six new seeds, 5 to 10, before and after. If they are wrong less often by more than two standard errors, `strong` goes from Adapts, and only Hard keeps the choice by kind.

## Result (January 1, 2027)

309 hands of the list marked, 158 added on 142 flops; the list 222 kB (208 before). Made-up players, seeds 1 to 4, 200 hands each, how often they are wrong, before -> after. One standard error is 1 to 2 points by the count of hands, and somewhat more in truth: the same player on nearly the same code came to 12 and to 17%.

| | Hard | Adapts |
|---|---|---|
| beginner | 44 -> 48% | 41 -> 41% |
| low-stakes regular | 35 -> 43% | 37 -> 36% |
| good (plain rules, sees three of four hard hands) | 14 -> 16% | 16 -> 12% |
| goes by kinds ("expert") | 11 -> 23% | 10 -> 17% |
| expert, after the flop | 12 -> 31% | 11 -> 22% |
| expert, facing a turn or river bet | 6 -> 33% | 10 -> 24% |

1. **Met.** Knows the kind of hand only: 56% `river-bet`, 55% `turn-barrel`, 59% `turn-probe`, 53% `river-call`, 58% `turn-defence`; no answer above 56%.
2. **Met, just.** Hands that every simple player gets right: 17 -> 8% on Hard. Facing a raise before the flop hardly changed.
3. **Met.** No player is wrong less often on Hard.

What this does not say. The expert is the player the mark was made from: that they are wrong more often shows that the dealing does what it should, not how hard it is for a person. The good player, made without it, changes by no more than chance (14 -> 16%). Before the flop nothing got harder for either.

**Adapts for the good player: no gain.** Six new seeds: 14 -> 13%, 1,100 hands each. By the rule above `strong` stays.

**Tried and dropped.**
- The table of `habits.js` in place of the decision itself: no effect.
- On Adapts also the shares of Hard, half look-alikes: the good player was wrong in 10%. Not shown to be the cause, and no help either.
- More missed hands and draws for who never bluffs. One run had 7 -> 16% of such hands after the first 200; the next had 7 -> 11% and 7 -> 9%. Chance.
- 180 new hands at first: small pairs on the turn then had 138 checks and 28 bets, so the kind gave the answer away again (`first-to-act.test.mjs`). `rare` now adds none to the side that has three times the other.

**Habits** (share of Endless that is a bet faced on the river, by fifty hands, for who folds rivers), before -> after: 16 -> 17%, 17 -> 26%, 20 -> 28%, 23 -> 33%, 24 -> 32%, 29 -> 31%. It came out alike in three runs of four seeds. Who never bluffs is followed no better than before.

After seeds 1 to 4 only the weight for missed hands was taken out again; it touched Adapts alone, for who never bluffs. Seeds 5 to 10 are the code as it is.
