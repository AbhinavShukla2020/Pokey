# Hard with three or more players

December 31, 2026. The drills with three or more players: the flops where big mistakes are marked, and the stored rivers. Three-player turns are neither
shown nor graded, and stay so. No grade, limit or mark changes here: only which of the graded hands are dealt on Hard.

## Before

`trainer/test/multiway/hard-players.mjs`: 100 hands of each drill, one seed, all five players answer the same hands, scored by `grade()` of the app. The solver
answers as often as its mix says. Hard did nothing in these drills (the choice was not offered, and Endless on Hard left them out), so its hands are
those of Adapts, drawn again.

| Drill | | checks or folds | always calls | always bets | folds to a bet, else solver | solver | fools no habit | fools most |
|---|---|---|---|---|---|---|---|---|
| Betting into a crowd | Adapts | 89 | 89 | 65 | 100 | 100 | 62% | 6% |
| | Hard | 88 | 88 | 67 | 100 | 100 | 57% | 8% |
| Facing a bet | Adapts | 64 | 30 | 32 | 64 | 100 | 26% | 27% |
| | Hard | 65 | 31 | 30 | 65 | 100 | 38% | 26% |
| Limped pots | Adapts | 67 | 43 | 56 | 81 | 100 | 46% | 22% |
| | Hard | 68 | 49 | 52 | 82 | 100 | 49% | 17% |
| Multiway turns and rivers | Adapts | 73 | 44 | 42 | 81 | 100 | 41% | 21% |
| | Hard | 65 | 52 | 50 | 77 | 100 | 37% | 15% |

On the marked flops nothing is called right, so there is no score, only how often the play is marked as a big mistake (the same hands on both):

| checks or folds | always calls | always bets | folds to a bet | solver | fools no habit | fools most |
|---|---|---|---|---|---|---|
| 53% | 37% | 46% | 53% | 1% | 81% | 9% |

"Habit": the five simple players of `habits.js`, who go by their own cards. So the complaint is right: about half of these hands, and four in five of the
flops, fool none of them, and somebody who never bets gets 89 for betting into a crowd.

## Targets for Hard, written before the hands were counted and before the dealing was changed

With 100 hands of each drill and the same program:

1. **Fools no habit:** at most 5% of the hands.
2. **Fools most habits:** at least 45%. The rest are look-alikes: the plain play is right there, or "the opposite of how it looks" would win.
3. **Always the same play:** checks or folds, always calls and always bets each score at most 70 in every drill, and at most 60 in "Facing a bet". On the marked
   flops each of the three is marked wrong in 35 to 70% of the hands.
4. **Folds to every bet, else the solver:** at most 60 in "Facing a bet". Elsewhere it depends on how many hands have a bet in them, so it is only reported.
5. **Mixed answers:** no kind of play is right in more than 60% of the hands before a bet, or 50% after one.
6. **The opposite** of what the first habit says is right in at most 65%.
7. **The solver** scores at least 99, and has at most 1% marked wrong on the flops.
8. **Enough:** 200 hands of a drill on Hard without one coming twice. A drill that has fewer says so at the end and never fills up with easy ones.
9. Every hand dealt has a grade that is live today: the same test as before (`sound`, `gradable`, the marks), nothing loosened.

A target that is missed is written down as missed.

## What there is to deal

`trainer/test/multiway/hard-count.mjs`: every graded hand of every place these drills use.

- After a bet on a river: about 15,900 graded hands. Of those that fool most habits nearly all are folds (about 5,200), then raises (404) and calls (49).
- Before a bet: 624 graded hands, and only **15** fool most habits. 73 bets and 401 checks fool at least one.
- The eight marked flops: 25,929 hands with a mark, 17,610 of them fool no habit. Where folding is the mistake, 103 fool most habits.

## What Hard deals now

`dealHard()` in `multiway.js`. First the right kind of play is drawn (after a bet: fold 40%, call 35%, raise 25%; before one: check 58%, bet 42%; on the marked flops:
folding is the mistake 45%, calling and raising 40%, only calling 15%), then whether the hand has to fool most habits, then a hand like that from the graded ones. A hand
that fools no habit is never dealt. One whose wrong plays cost more comes more often. When a kind is used up the drill says so and offers the
hands once more; going on with the other kinds alone would give the answer away. Limped pots and the late streets have a bet to answer in 85% of the hands.

Changed after seeing results: the first run had 42 fold / 33 call / 25 raise with 75% of the folds hard; limped pots then came to 42 to 47% that fool most. Before a bet the 15 hard hands
now come first. The targets were not changed.

## After (100 hands of each drill, seed 1, the last version)

| Drill on Hard | checks or folds | always calls | always bets | folds to a bet, else solver | solver | fools no habit | fools most |
|---|---|---|---|---|---|---|---|
| Betting into a crowd | 88 → 73 | 88 → 73 | 67 → 76 | 100 → 100 | 100 | 57 → 0% | 8 → 15% |
| Facing a bet | 65 → 55 | 31 → 51 | 30 → 37 | 65 → 55 | 100 | 38 → 0% | 26 → 64% |
| Limped pots | 68 → 49 | 49 → 56 | 52 → 49 | 82 → 52 | 100 | 49 → 0% | 17 → 47% |
| Multiway turns and rivers | 65 → 44 | 52 → 49 | 50 → 48 | 77 → 48 | 100 | 37 → 0% | 15 → 59% |

"Always calls" scores more than before in "Facing a bet" because two in three right answers used to be a fold. Now each play is right often enough that none can be left out.

Marked flops, how often the play is marked as a big mistake: checks or folds 53 → 42%, always calls 37 → 58%, always bets 46 → 53%, the solver 1 → 0%. Fools no habit 81 → 0%, most 9 → 54%.

| Target | |
|---|---|
| 1 fools no habit | met everywhere (0%) |
| 2 fools most | met, but **missed in "Betting into a crowd"**: 15%, there are no more such hands |
| 3 always the same play | met, but **missed in "Betting into a crowd"**: 73, 73 and 76 where 70 was the limit. With two plays to choose from and a wrong bet often only an inaccuracy, both cannot be under 70 |
| 4 folds to a bet | met (55) |
| 5 mixed | met, at the edge in "Facing a bet" (50 folds of 100) |
| 6 the opposite of the first habit | met: right in 15 to 43% |
| 7 the solver | met |
| 8 200 hands without a repeat | met in four, **missed in "Betting into a crowd"**: it ends after 165 |
| 9 no grade changed | met: DOUBT, `sound`, `gradable` and the marks are as they were |

**"Betting into a crowd" does not become hard.** Who bets top pair or better and checks the rest is right in 85 of 100 hands there. So Endless on Hard leaves that drill out (`thin`), and by itself it
deals the best there is. Only more solved rivers could change that.

**Endless with the usual setting deals none of this.** By default it takes only the drills on the list of sure spots (`SURE` in trust.js), and no drill with three or more
players is on it: 0 of 56 hands in a run of Endless on Hard after the flop. They come up there only when the player has asked for every kind of spot, and otherwise when a drill is chosen by name. That rule
was left alone. One seed of 100 hands: a share of 50% can be off by about 10 points by chance.
Rivers solved on the device are dealt the same way but were not measured.

## Marked flops again, with the marks of 4d1ae19a (December 31)

25,718 marked hands at the places dealt, 17,412 of them fool no habit. On Hard (with those of 7304aa09 in between, within one point of this):

| | checks or folds wrong | always calls | always bets | solver | fools no habit | fools most |
|---|---|---|---|---|---|---|
| 100 hands, seed 1 | 42% | 58% | 53% | 0% | 0% | 54% |
| 200 hands, seed 2 | 56% | 45% | 46% | 0% | 0% | **43.5%** |

No hand came twice. The second seed is just under the 45% of target 2, the two together (300 hands) are at 47%.
