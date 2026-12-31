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
