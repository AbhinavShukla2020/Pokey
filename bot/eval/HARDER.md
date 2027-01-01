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

---

# Are they true?

Written and committed January 1, 2027, before any verdict was looked at; only times of nine solves were. Scripts: `rare-check.mjs`, `rare-count.mjs`.

**Why.** A `rare` hand is one that the solution plays unlike most of its kind. Choosing by that also picks out the errors of the solution, so these hands may be wrong more often than the others of the list, and Hard deals them three times as often. None was solved a second time.

**Hands.** All 467 of them (309 marked, 158 added), and 467 others of the list drawn by chance (seed 20270102), as many of each pot, street and facing a bet or not. All and not 80, because 80 hands have some 200 marks: at the 0.95% that rivers were passed with, chance would decide.

**Held against**, by the app's own verdict on each play (bets one play, raises one, sizes not looked at):
- **A**: our ranges, about twice the bet sizes, a goal of 0.05% of the pot on turns and 0.003% on rivers, as in `SIZE-LATE.md`.
- **B**: rivers only, behind a turn that was itself solved that way (`RIVER-RIGHT.md`).
- **Other charts**: the voters of `trainer/agree.mjs` (`long`, `dec23`, `s102`, `s103`), the mean of the four. Their ranges before the flop; on the flop each hand plays as in our solution, since none of these flops was solved with them. So this is less than the test that flops had. Our sizes, half our distance.

There were no other solves of these very spots on disk. GTOpen is not used.

**False, large**: as in `SIZE-LATE.md`. In the other solution a play is right when it is the favourite, is made at least 15% of the time, or loses under 0.5%. Large: false, and 2.5% or more apart. Errors by leaving out one flop at a time.

**The marked hands stay as they are if all of this holds:**
1. Under A, and under B (turns by A, rivers by B), at most 1.5% of their marks are false with one standard error added, and at most 0.3% large by the mean; turns and rivers each at most 1.5% false by the mean.
2. Under A, B and the mean of the other charts they are not clearly more often false, or large, than the other group: not by more than two standard errors of the difference.
3. At most 5% unknown under A and under B.

For the other charts there is no limit of before on turns and rivers of these pots, so the figure is given and only the comparison decides.

**If not:** only those `rare` hands stay that A, B and all four charts confirm in every mark. Of the rest the added ones leave the list, and the marked ones lose the mark.
**In any case**, no answer rather than a bad one: a hand of either group with a mark that A or B calls false, or three of the four charts, leaves the list.

**Turns and rivers solved on the device** have no list; Hard looks for such hands there by itself. For them the other clear hands at the same decisions count, those against their kind and those not, by 1 and 2. If they fail, the device does not look for them on turns and rivers.

## Changed on January 1, 2027, before any verdict of the other charts was read

**A fault of the script.** Hands of ours that another range lacks were kept at 0.1% of its commonest hand, and the engine drops exactly those (the same fault as in `THREEBET-TURNS-2.md`). The floor is 0.11% now. Counted without reading a verdict:

| | judged hands missing: of the rare ones | of the others | places that lacked any clear hand |
|---|---|---|---|
| `long`, all 615 places | 77 of 467 | 54 of 467 | 493 |
| `dec23`, 581 places | 134 of 437 | 115 of 443 | 532 |
| `s102`, 229 places | 24 of 182 | 21 of 177 | 173 |
| `s103` | not begun | | |
| B, 198 rivers | 2 of 128 | 1 of 128 | 65 |

In at least one of them: 151 rare hands and 124 others. A is not touched: it has our own ranges, and no hand was missing.
Places where the judged hand was there do not stay either. What was dropped at the start of a turn is 0.03 to 0.08% of a range in the middle and 0.42% at most. With some 100 bb behind, that can move a value by up to 0.03 to 0.4 bb directly, and the rest of the play shifts with it: too little for most large marks, enough to turn a close one (the line is 0.5% of the pot).

**What was known.** A, and B with the fault, had been counted for both groups before the fault was told. Of the other charts nothing was read but the numbers of missing hands. That count already says "not as they are": by point 3, since A and B cannot say anything on 13 to 15% of the marks (limit 5%; the finer solve hardly goes there). Point 1 misses by a little as well: large is 0.32% under A and 0.42% under B (3 and 4 marks), limit 0.3; false is far inside (0.32 +- 0.24 and 0.42 +- 0.26%). Point 2 holds under A and B. (A first version of this paragraph said that point 1 holds; that was wrong.) The device's search fails point 1 by a little (0.32% large under A, 0.37 under B, limit 0.3).
So what is left to find out is which rare hands A, B and all four charts confirm.

**What is solved again**, in a new folder (`rare-check-2-2027-01-01`), the old one stays as it is: the 330 places with a rare hand by all four charts, and B on the 100 rivers among them.
**Dropped:** the other group under the charts. It was there for the comparison, which decides nothing any more, and `LATE-RANGES.md` asks of turns and rivers as a whole what other ranges do to them, with more care. The others are then held only against A and B: what those call false leaves the list, as written. "Three of four charts" counts for rare hands alone.
The rule for what stays is as it was: confirmed in every mark by A, B and all four charts; who cannot say does not confirm.

**What the charts cannot show.** Each hand plays the flop as in our own solution, only the hands dealt are another chart's. That makes the other ranges more like ours when the turn comes (in 3-bet pots 33% apart by this count, 43% in truth). So a miss counts in full, and a pass is a pass of the easier test.

# The other hands of the list

Written January 1, 2027, before any of these was solved again. Why: of 467 ordinary hands of the list A called 2.06% (+- 0.48) of the marks false, all of them large; the limit is 1.5 and 0.3%. They are dealt today.

**All** hands of the list that were not in the check above are held against A (`rare-check.mjs rest`, then `solve .. A`): our ranges, twice the sizes, a closer goal.

- **A mark that A calls false: the hand is not dealt any more.** One is enough, whether it is large or not. No limit has to be met for that: it only takes hands away.
- **Where A cannot say** (it goes that way under 1% of the time, or lacks the hand): in every test so far such a mark was *unknown*, counted beside the false ones and never as false or as true. `SIZE-LATE.md` allowed 5% of it and had 5.4 to 8.9% for the play. `late-pack.mjs check` kept such hands. It is no sign against a hand: the finer solve bets
  another size there and seldom comes that way, so its play there is worked out less well. But "checked" may not be said of it. They are counted, and what becomes of them is a proposal, not done here.

**What this does not prove.** The hands that stay agree with a finer solve *with our own ranges*. Nothing is said about other ranges before the flop or on the flop, about a finer turn in front of a river (B), about a fault that both solves share, or about bet sizes. And a hand that A confirms was picked out of many by A, so the next test will find a few false ones among them again.

# What goes out now

January 1, 2027. `late-pack.mjs prune` takes out of the list what `trainer/late-out.json` names, and every job that writes the list leaves those names out (`late-out.test.mjs`).

- **25 hands that A or B contradicts** (4 rare, 21 others). B was solved with the fault of the floor; what it contradicts goes all the same.
- **158 added rare hands wait** until they have passed (one more is among the contradicted: 157 in the file), and so do **31 rare hands of before** with a mark that A or B cannot judge.
- **275 rare hands of before stay, without the mark.** They were ordinary hands of the list before anything was marked, and are that again. A confirms every mark of theirs, and B on rivers, which no other hand of the list can say as a whole. **They were not held against other charts**, like all the rest of the list: what `LATE-RANGES.md` finds applies to them as to all.
- **On turns and rivers solved on the device** Hard no longer looks for such hands by itself; on flops it does, and there it was not tested.

Left: 2,167 of 2,380. No hand is marked, so Hard prefers none of this kind on turns and rivers; what it still does there is to deal few hands that nobody gets wrong. The gain for better players measured above is gone until marked hands have passed.

**Why not all rare hands out**, as was built first: the 275 are the bets with draws and weak hands that keep both answers possible. Without them the kind of hand alone was right in 86% of 50 hands of `turn-probe` on Hard (limit about two thirds), and `first-to-act.test.mjs` failed twice. With them it passes.

# Streets the device solves itself: how large is the error there?

An estimate of January 1, 2027, made after the numbers were seen, and a proposal. Nothing of it is in the app.

Counted from the same solves: the other clear hands at the 615 decisions (about 106,000 marks), each decision alike, in it hands by how often they are held. They were solved to half the distance that a device stops at, so a device is rather worse.

| | false, A | large, A | B (rivers) false / large |
|---|---|---|---|
| turn, no bet yet | **3.07% +- 0.43** | 3.07% | |
| turn, facing a bet | 0.81% +- 0.11 | 0.35% +- 0.08 | |
| river, no bet yet | 0.29% +- 0.29 | 0.29% | 0.90 +- 0.75 / 0.90 |
| river, facing a bet | 0.68% +- 0.16 | 0.51% +- 0.15 | 1.14 +- 0.27 / 0.76 +- 0.23 |

Limits 1.5 and 0.3%. The turn with no bet yet misses by far, and there only marks "wrong" are false: 6.1% of them, most of them bets that we price at 4 to 5% of the pot and the finer solve at next to nothing. That may be because it has a bet of a third of the pot and we begin at half; it was not looked into.

**This is not the average turn.** `SIZE-LATE.md` found 0.56% false and 0.18% large on turns that Practice dealt by itself, counting every hand held. Here only hands with a clear answer count, at decisions that were picked because simple players go wrong there. Practice asks for clear hands most of the time, and on Hard for such decisions. So what a player meets lies between the two, on Hard nearer to this one.

**Would a wider margin mend it?** Looked at on two halves of the flops:

| | lines | false | large | marks kept |
|---|---|---|---|---|
| turn, no bet yet | wrong from 6% | 1.19 and 1.04% | 1.19 and 1.04% | 73% |
| | wrong from 8% | 0.40 and 0.40% | 0.40 and 0.40% | 63% |
| | wrong from 10% | 0.25 and 0.30% | the same, +- 0.2 | 58% |
| turn, facing a bet | wrong from 6%, right from 30% | 0.19 and 0.19% | 0.07 and 0.13% | 86% |
| river, facing a bet | wrong from 20%, right from 50% | 0.28 and 0.52% | 0.12 and 0.45% | 82% |

- **Turn facing a bet: yes.** Wrong from 6% and right from 30% keeps both limits on both halves.
- **Turn with no bet yet: half.** 8% brings false marks far under 1.5% and large ones to 0.4%, not under 0.3. 10% only just, and two marks in five are gone.
- **Rivers: no.** No line brought the large ones under 0.3% on both halves facing a bet, and B is worse. With no bet yet there are too few flops to say.

**Proposed:** let Practice ask for turns and rivers out of the checked list, and the device's own only where the list has none. For turns the device solves, try "wrong from 8% with no bet yet, from 6% facing a bet, right from 30%", judged on fresh turns before it goes live, and first find out whether a small bet in the device's own menu takes the fault away at its root.
