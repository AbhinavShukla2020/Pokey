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
