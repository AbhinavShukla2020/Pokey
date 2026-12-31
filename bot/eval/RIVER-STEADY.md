# Three-player rivers: only marks that two longer solves repeat

December 31, 2026. On co-btn-bb Kd8c5h2sTh the app called raising small pairs wrong for 3 to 4% of the pot; four times the rounds, same ranges, had it at 0.3 to 0.5% (`THREE-SURE.md`).

## The rule, written before the solves

- **Rivers:** all five stored ones with three players: btn-sb-bb 9s8s6d3d2h, and Kd8c5h2sTh of btn-sb-bb, co-btn-bb, utg-btn-bb and limp3. Rivers of four players are not looked at.
- **Solves:** `trainer/engine/examples/riverranges.rs`, the app's own ranges and bets, 240,000 rounds in place of 60,000, seeds 1 and 2. All ten are new; the earlier four kept no figure for the noise.
- **Marks:** every play of every hand at every stored place of the river, also where one player has folded and where it comes up rarely; graded by `grade()` with the bet size, and again by kind of play.
- **Verdict of a longer solve:** `grade()` of the app on its frequencies, values and noise, at the live line (4% of the pot, 6% on 9s8s6d3d2h, and what the stored solve is itself off). Right, wrong or none.
- **A mark stays only if both longer solves say the same as the stored one:** right and right, or wrong and wrong. How bad a wrong play is (inaccuracy, mistake, blunder) may differ and is only counted. Everything else becomes no grade: also a mark
  that a longer solve has just under the line, and a hand it has no value for.
- **It only takes away.** What had no grade gets none, and the values, frequencies and line stay. The way is that of the wider line of 9s8s6d3d2h: the play's limit is widened to what it loses, and what the usual line calls wrong
  never becomes right. As there, a right play loses its grade too when the doubtful one could be as good. Those are counted apart.
- **Words** come from the same limits, so they must not call such a play wrong either. Checked for every play taken off.

## Result (`river-steady/keep.mjs`; the ten solves left one player at most 0.07% of the pot)

Counted with the bet size, at every stored place. "Beside": right plays that go too because the doubtful one could be as good.

| River | marks | not repeated | by how often they come up | beside | wrong | right |
|---|---|---|---|---|---|---|
| btn-sb-bb 9s8s6d3d2h | 7,613 | 974 (12.8%) | 12.4% | 24 | 5,199 → 4,648 | 2,414 → 1,967 |
| btn-sb-bb Kd8c5h2sTh | 17,749 | 1,355 (7.6%) | 5.9% | 109 | 11,959 → 11,184 | 5,790 → 5,101 |
| co-btn-bb Kd8c5h2sTh | 12,217 | 530 (4.3%) | 5.3% | 81 | 8,329 → 7,940 | 3,888 → 3,666 |
| utg-btn-bb Kd8c5h2sTh | 9,359 | 639 (6.8%) | 8.1% | 28 | 6,435 → 6,082 | 2,924 → 2,610 |
| limp3 Kd8c5h2sTh | 19,939 | 1,413 (7.1%) | 3.5% | 52 | 13,299 → 12,494 | 6,640 → 5,980 |
| all | 66,877 | 4,911 (7.3%) | 6.4% | 294 | 45,221 → 42,348 | 21,656 → 19,324 |

- This is not a rate of false marks: one that a longer solve has just under the line counts as not repeated too.
- Another 4,491 marks stay whose degree differs in a longer solve (say mistake and blunder). The app shows the stored degree.
- The withdrawn plays stand in the pot files (`nodes[].wide`). A pot that is solved and stored anew needs `keep.mjs` again.
- Not looked at: rivers of four players, and other starting ranges (`THREE-SURE.md`: these rivers fail there, so they stay out of default Endless).

Hard, 100 hands of each drill, seed 1: no hand without a grade, none that fools no habit. Most habits are fooled by 57% (Facing a bet), 55% (Limped pots), 56% (Multiway turns and rivers), 15% (Betting into a crowd).
Always the same play scores at most 53, 52 and 59 in the first three; in "Betting into a crowd" 80, 80 and 70, more than before (73, 73, 76).

## Four players, written before their solves

The two stored ones, co-btn-sb-bb and limp4, both on Kd8c5h2sTh: the same rule, rounds (240,000), seeds and line (4%). With four players the prices are sampled, so they are taken with other seeds (5 and 6) than the solves (1 and 2).

| River | marks | not repeated | by how often they come up | beside | wrong | right |
|---|---|---|---|---|---|---|
| co-btn-sb-bb Kd8c5h2sTh | 47,983 | 993 (2.1%) | 2.9% | 114 | 32,367 → 31,830 | 15,616 → 15,046 |
| limp4 Kd8c5h2sTh | 50,293 | 1,564 (3.1%) | 2.8% | 71 | 33,652 → 32,851 | 16,641 → 15,807 |

The four longer solves left one player at most 0.05% of the pot. Another 9,433 marks have another degree in a longer solve.

## So that it is not forgotten, and old answers

- `keep.mjs` writes a fingerprint of the numbers into the file. `trainer/test/multiway/steady.test.mjs` fails for a river of three or more players that was stored without it, and when marks change without `RIVERS` (model.js) being raised.
- Answers and cards from before carry no `rv`. They keep what they had only if today's file still has a grade for the play; until it was read, or without it, they have no grade. The server has no such files: there they count for nothing.
