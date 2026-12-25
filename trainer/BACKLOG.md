# Research backlog

Researched 2026-12-21 from public pages. Each claim is tagged:
**[data]** counted from hands or an experiment, **[solver]** someone's published solver output, **[opinion]** coach, vendor
or reviewer, **[derived]** our arithmetic, **[unconfirmed]** could not be checked. Everything here was read by automated
page fetches, some only as search summaries (marked "summary"). No charts or solutions were copied; our own solver
must produce every answer the app shows.

Effort: S under a day of ordinary developer work, M a few days, L a week or more. Rough guesses.

## Where it stands, December 25

The list below is the research as it was written. This is what the app has of it:

| # | State |
|---|---|
| 1 Flop library | planned in `library.json` (18 matchups, 408 flops), not built: one solved flop is stored |
| 2 Grade by value | done after the flop. Before it, only the chart's frequency is known; opens measured to be close are "Close" and not graded. The rest waits for `worth.json` (still empty) |
| 3 Explain a mistake | done: verdict, reason in plain words, a rule, the numbers one tap away, a similar spot |
| 4 Spaced repeats | done: 1, 3, 7, 16 and 35 days |
| 5 Mix look-alikes | done in endless practice and today's session |
| 6 Against this pool | left alone on purpose: the player wants the best play first, not exploits |
| 7 Limped pots | charts and drills are there but not among the most reliable spots |
| 8 Priority | the plan weighs habits, cost and due repeats |
| 9 Honest report | done: leaks and habits are named only when chance is unlikely |
| 10 Simple sizes | done, a setting |
| 11 Questions on ranges | done |
| 12 Sure or unsure | done, optional |
| 13 Rake switch | open; the app says which rake the solver takes |
| 14 Two speeds | partly: a timer and Play's speeds |
| 15 After a big pot | open |

**Next, most useful first**

1. Merge reliable practice at seven and eight players (`eight-reliable`) and quick notes of live hands (`quick-notes`).
2. New charts before the flop. They decide how many spots can count as reliable: calls against a 3-bet, limped pots and raises faced outside the big blind are left out today.
3. The flop library, and more deals for the stored flops and turns with three and more players, whose chances are only roughly known.
4. Check the answers of the real model with the evaluation set. It needs a key and costs money.

Work on the lessons is paused.

## Ranked improvements

| # | What | Why and evidence | Effort | Solver work |
|---|---|---|---|---|
| 1 | **Rebalance the flop library.** Add HJ vs BB raised pots (none planned), an out-of-position opener against a caller (UTG or HJ vs BTN, CO vs BTN), and more SB vs BB flops (6 now). Take the room from 4-bet pots and duplicate textures. | SB, BTN, HJ, CO and UTG vs BB raised pots fill the top five of a [frequency x pot size sheet][sheet]; four opener groups vs BB are 77% of heads-up raised flops among [NL10-50 regulars][pool] [data, derived]. | S to change `library.rs` | Yes, more flops |
| 2 | **Grade by EV everywhere, preflop included.** Use `worth.json`. Equal-EV actions both count as right. Give preflop answers no "mistake" on frequency alone. Never grade finer than the solve's own accuracy. | Users of [Postflop+][pfp] ask why equal-EV plays score differently. Three solvers gave different mixes at about 0.3% accuracy, all nearly unexploitable ([article][failure]) [solver]. Today `grade()` calls a preflop action used 4-15% of the time an inaccuracy and under 4% a mistake. | S | Uses the `worth` job |
| 3 | **A mistake card that explains.** In order: what you did and what it cost in bb and % of pot; the better play; one reason from the two ranges; what would flip the answer; then a similar spot. | Feedback with an explanation d = 0.99, right/wrong with correction 0.46, reward or punishment 0.24 ([meta-analysis][feedback]) [data, classrooms not poker]. A [DTO][dto] reviewer called it a "black box". | M | No |
| 4 | **Spaced repeats of the idea, not the cards.** Bring back a missed spot with new suits, a neighbouring hand and a like texture. Start around 1, 3, 7, 16, 35 days; a wrong answer goes back to the start. | Practice testing and spacing are the two "high utility" methods ([review][dunlosky]); the best gap grows with how long you want to remember ([study][cepeda], summary) [data]. The exact day steps are our choice. | M | No |
| 5 | **Mix similar spots by default.** After a short block on a new idea, shuffle look-alikes: BTN vs BB with SB vs BB, K-high dry with middling connected, raised with 3-bet pots. | Interleaving g = 0.42 over 59 studies, larger when categories look alike ([meta-analysis][interleave], summary) [data]. | S | No |
| 6 | **"GTO" and "against this pool" side by side.** Grade the GTO answer, then show the exploit as a separate line with its assumption and source. Never blend the two scores. | The usual low-stakes objection is that GTO is not what makes money there ([forum][pcf], [Upswing][ups5]) [opinion]. NL10-50 regulars fold 57.9% to an 80% pot river third barrel ([report][pool]) [data]; a no-equity bluff needs 44.4% [derived]. | M | Yes, re-solves with locked responses |
| 7 | **Limped-pot pack.** Raising limpers from every seat and both blinds, then raised-limper flops in and out of position. | Limpers are a staple of the lowest stakes [opinion, no count found]. Solver raises from the blinds are large and depend heavily on how capped the limper is ([article][limp]; 3-handed, high rake) [solver]. | L | Yes, after the limp fix is in |
| 8 | **Priority from frequency x cost x your own error.** Choose the next drill by how often the spot comes up, times pot size, times your bb lost. Show that reason to the player. | The [sheet][sheet] does this with frequency, pot and trainer score. | S | No |
| 9 | **Coach report with sample honesty.** One leak at a time, bb lost per 100 decisions, a likely range, "not enough hands yet", and one button to drill it. | [Poker Academy][pa] names the weakest area and links to a drill. HUD guides ask for thousands of hands for 3-bet stats ([source][hud], summary) [opinion]. | M | No |
| 10 | **Simple and exact modes.** Fold/call/raise first, then size groups, then exact sizes. Default to one good bet size on the flop. | GTO Wizard has [three such levels][gtwtrain]. One flop size cost 0.02 bb at worst on nine flops, up to about 0.05 bb on the river ([article][sizes]; UTG vs BB, 100 bb, NL500) [solver]. | M | Small: single-size re-solves to state our own cost |
| 11 | **Range-first questions.** "How often does the whole range bet here?" and "which hands bluff?" before single-hand questions. | Bet structure matters more than exact combos ([article][failure]) [opinion backed by solver]. | M | No |
| 12 | **Confidence tap (sure / unsure), optional.** Repeat unsure-but-right answers and sure-but-wrong ones sooner. | Feedback also strengthens low-confidence right answers ([study][conf], summary); sure-but-wrong errors tend to come back later ([study][hyper], summary) [data, not poker]. | S | No |
| 13 | **Rake switch with plain wording.** State the rake each answer assumes; compare "your rake" with "low rake". | BB vs BTN open: folds 60.3% at NL50, 56.2% at NL500 ([article][morph]) [solver]. CO cold-calls a UTG-seat open 1.4% where unseen flops are not raked, 3.2% where they are ([article][rake]). | M | Yes, one preflop run per rake |
| 14 | **Two-speed practice.** Learn mode pauses after a mistake; fast mode stops only on mistakes; optional timer. Skip hands that are always folded. | Both exist in [GTO Wizard's trainer][gtwtrain] and its [advice][ideas]. | S | No |
| 15 | **After-a-big-pot check.** In hand history review, compare play in the 12 hands after a big loss with normal play. | Of 346 players, 135 loosened after a big six-handed loss and 68 after a big win, and loosening did worse ([study][tilt], [summary][tiltpn]; high stakes) [data]. | S-M | No |

## The 25 drill spots, in order

Order = how often it comes up x pot size, then moved for measured errors and for NL2-50. The base figures are from the
[sheet][sheet] (share of hands, average pot). The sheet does not say where its numbers come from or which game, and its
"EV" column is just frequency x average pot [derived], so treat it as a guide. **(J)** marks a place that is our judgement.

| # | Spot | Base | Solved flops |
|---|---|---|---|
| 1 | Opening or folding, all seats, SB included | every hand (J) | preflop |
| 2 | BB against BTN, CO and SB opens: fold, call, 3-bet | feeds 4, 5, 8 (J) | preflop |
| 3 | Facing a 3-bet after opening | feeds 13-17 (J) | preflop |
| 4 | BTN vs BB raised pot, c-bet as BTN | 4.94%, 12.3 bb | yes |
| 5 | BTN vs BB raised pot, defend as BB: call, raise, fold by size | same | yes |
| 6 | SB vs BB raised pot, SB to act first | 4.08%, 15.2 bb | yes, few |
| 7 | SB vs BB raised pot, BB in position | same | yes, few |
| 8 | CO vs BB raised pot, both sides | 4.36%, 11.6 bb | yes |
| 9 | HJ vs BB raised pot, both sides | 5.15%, 10.9 bb | **missing** |
| 10 | UTG vs BB raised pot, both sides | 4.41%, 11.0 bb | yes |
| 11 | Turn: second barrel or give up, by turn card | 49% barrel in pool | main turns |
| 12 | River: call or fold against a big bet | large pots (J) | live solver |
| 13 | BTN vs SB 3-bet pot | 0.73%, 44.8 bb | yes |
| 14 | BTN vs BB 3-bet pot | 0.60%, 47.1 bb | yes |
| 15 | CO vs BTN 3-bet pot | 0.56%, 32.5 bb | yes |
| 16 | SB vs BB 3-bet pot | 0.47%, 37.5 bb | **missing** |
| 17 | CO vs SB 3-bet pot | 0.38%, 43.3 bb | **missing** |
| 18 | Raising limpers, and play after it | no count found (J) | **missing** |
| 19 | River: bluff or give up as the barreller; bet thin for value | (J) | live solver |
| 20 | Out-of-position opener vs caller (CO, HJ, UTG vs BTN): mostly check | 0.7-0.8% each | **missing** |
| 21 | Turn after flop checks through: delayed c-bet, BB probe | 40% and 41% in pool | main turns |
| 22 | Squeeze or fold after an open and a call | no count found (J) | preflop |
| 23 | SB limp, BB response, limped flop | no count found (J) | yes |
| 24 | Facing a check-raise on the flop or turn | 8% flop raise in pool | yes |
| 25 | 4-bet pots and all-in decisions, SB vs BB first | 0.22%, 63 bb | BTN vs BB only |

Multiway pots matter at these stakes. A small library of them (`jobs.sh multi`) feeds four drills, a study view and four lessons; it needs more flops and 3-bet pots.

## What players do: measured

Source A, [GTOkiller 2026][pool]: GGPoker NL10-50, 8.6 million heads-up flops, two years to June 2026. **Regulars only**
(VPIP up to 34), 100-150 bb, no multiway or limped pots. A vendor; it does not disclose its data sources and gives no GTO baseline.

* Fold to flop c-bet 41.9%, to second barrel 47.5%, to third barrel 56.5% (49.6% in 3-bet pots).
* River fold by size: 49.7% to half pot, 57.9% to 80%, 73.3% to 175%. A bluff with no equity needs 33.3%, 44.4%, 63.6%
  [derived]. So pure river bluffs show a profit against the average regular, before rake and blockers. This is not proof
  that they fold more than a solver would, and it must not be applied to calling stations.
* The opener out of position against a caller c-bets about 45% (UTG/HJ vs BTN). A [solver report][oop] for UTG vs BTN at NL50 rake has
  28%. A likely over-c-bet, though ranges and sizes differ.
* Donk bets 2.5% of flops; turn lead 2.1%.

Source B, [Bluffaces][bluff]: GGPoker, last 12 months, NL25 and up; no sample size, stake unclear. The panels carry no group
names; matching them by VPIP is our inference [unconfirmed]. Fold to 3-bet: regulars about 55%, recreational players
(VPIP over 40) about 31%. Went to showdown 28% and 32%.

Source C, [Cornell][cornell]: 27 million six-seat hands, published 2010. Winning more pots went with winning less money, most
of all at small stakes. Old games, so take the lesson, not the size.

**No usable measured data was found for NL2 or NL5.** The player's own hands should replace all of this once there are enough.

## What players do: opinion only

* Recreational players call too much; micro players fail to fold second pair ([DeucesCracked][dc], no data shown).
* Rivers are under-bluffed, more so with big bets and raises (same page, and [others][brx]). Widely repeated, **no measured
  bluff share found**. Show it as an assumption the player can change.
* BB defends too little against late opens; flop check-raises are too strong (same page).

## Common teaching that solvers contradict

Findings are for the stated setup. Check each with our own solver before a lesson says it.

1. **"Always defend enough to stop bluffs (MDF)."** BB folds more than that against BTN c-bets, because bluffs have equity and
   BB is out of position ([1][math], [2][mdfups]). Against someone who rarely bluffs, fold more still.
2. **"Never donk bet."** On some low connected boards BB leads often: 654 in a 40 bb tournament pot ([article][fish]). It is rare on
   most boards, and not shown there for 100 bb raked cash.
3. **"Bet big hands for protection."** AA on 8-6-4 with a flush draw is close to a pure check at 200 bb ([article][prot]).
   Yet some thin protection bets are right; it depends on the board and size.
4. **"C-bet because you raised."** Out of position against a caller, UTG checks about 72% over all flops ([article][oop]).
5. **"More bet sizes make you much better."** On nine flops one size cost 0.02 bb at most ([article][sizes]).
6. **"There is one correct frequency."** Equally good solutions differ in their mixes ([article][failure]).
7. **"Raise limpers 4 bb plus 1 per limper."** From the blinds, solved raises were nearer 10 bb ([article][limp]; 3-handed, 10% rake).
8. **"Bluff rivers with missed flush draws."** They often block the hands that would fold ([podcast notes][ups7], summary). Not a
   rule: it depends on the line.
9. **"A half-pot raise and a half-pot bet need the same folds."** The raise risks more to win the same ([article][math]).
10. **"Use one value-to-bluff ratio on every street."** It holds only on the river with a polar range ([article][math]).

And the reverse, where copying a solver costs money against weak players [opinion, [Upswing][ups5]]: bluffing callers on the
river, light 3-bets from BB against people who do not fold, small river bets with very strong hands.

## What the other tools offer

| Tool | Practice and feedback | Liked | Disliked |
|---|---|---|---|
| GTO Wizard | Full hand, street or single spot; 1-4 tables; timer; dice for mixes; saved drills; [score, EV loss, five move grades][gtwscore]; hand upload; reports | Breadth, browser access, new features | Price, [overload][vip], many small frequencies hard to apply ([user][pcf]) |
| Postflop+ | Offline spots, four grades, Elo rating, leaderboards | Filters, coverage, support | Grades that seem to clash with EV |
| DTO | Tournament spots, graded hands, streaks, spot of the week, coach added later | Easy practice | No reasons given (2019), few deep-stack spots |
| Preflop+ | Charts, equity, pot odds, combos, own ranges ([listing][pre]) | Daily use | You must define your own ranges |
| PioSolver, GTO+ | Desktop solving, fixed opponent strategies, many-flop databases | Control, one-off price (summary) | Hard to learn (summary). [Play against the solution][fuse] exists in both; its quality is unconfirmed |
| Poker Academy | Five EV-based grades, weak-area report with a drill button, weekly plans | not researched | not researched |

GTO Wizard scores by frequency and by EV: a move used under 3.5% without significant EV loss is an "inaccuracy". With its
dice on, the roll decides the best move. Suggestion: offer dice as an option, never as the default grade.

## Gaps

* Reddit was not reached and Two Plus Two refused, so complaints come from app stores, one forum and reviews with
  affiliate links. App store complaints are mostly from 2019-2020.
* PioSolver, GTO+ and Preflop+ details are second-hand (summary).
* The learning studies are mostly school and lab tasks, none on poker.
* Feedback timing: the meta-analysis gives no figure and says earlier results conflict. Suggestion: at once while learning, at
  the end of the hand once a spot is known.

[sheet]: https://docs.google.com/spreadsheets/d/1mQ-hqvxVcz-7Da3IMfQZXecUtAC1cuYUwMbUD63v9AY/edit#gid=404568048
[pool]: https://gtokiller.com/population-report/gg-nl10-50/
[pfp]: https://apps.apple.com/us/app/postflop-gto-poker-trainer/id1488850006
[pre]: https://apps.apple.com/app/id1435468870
[dto]: https://apps.apple.com/app/id1458491856
[failure]: https://blog.gtowizard.com/the-biggest-failure-of-modern-poker-theory/
[feedback]: https://www.frontiersin.org/articles/10.3389/fpsyg.2019.03087/full
[dunlosky]: https://www.aft.org/ae/fall2013/dunlosky
[cepeda]: https://pubmed.ncbi.nlm.nih.gov/19076480/
[interleave]: https://pubmed.ncbi.nlm.nih.gov/31556629/
[pcf]: https://www.pokerchipforum.com/threads/anyone-tried-gto-wizard.79175/latest
[ups5]: https://upswingpoker.com/5-solver-strategies-real-life/
[ups7]: https://upswingpoker.com/podcast/ep7-solver-secrets/
[limp]: https://blog.gtowizard.com/attacking-limpers-from-the-blinds/
[pa]: https://poker.academy/blog/post/practice-full-hand-training-guide
[hud]: https://slotregal.com/how-poker-hud-statistics-can-become-reliable-only-after-thousands-of-hands/
[gtwtrain]: https://help.gtowizard.com/how-to-use-the-trainer/
[gtwscore]: https://help.gtowizard.com/measure-performance/
[ideas]: https://help.gtowizard.com/training-ideas/
[sizes]: https://blog.gtowizard.com/do-multiple-sizes-matter/
[conf]: https://pcllab.github.io/downloads/2008/2008_Butler_Karpicke_Roediger_JEPLMC.pdf
[hyper]: https://pubmed.ncbi.nlm.nih.gov/21989771/
[morph]: https://blog.gtowizard.com/preflop-range-morphology/
[rake]: https://blog.gtowizard.com/rake-rakeback-explained-optimize-your-poker-earnings/
[tilt]: https://pubsonline.informs.org/doi/pdf/10.1287/mnsc.1090.1044
[tiltpn]: https://www.pokernews.com/strategy/changing-strategy-big-win-loss-regression-to-mean-26808.htm
[bluff]: https://bluffaces.com/calculators/mda/
[cornell]: https://news.cornell.edu/node/271327
[oop]: https://blog.gtowizard.com/c-betting-as-the-oop-preflop-raiser/
[dc]: https://www.deucescracked.com/blog/poker-population-tendencies-exploits-guide
[brx]: https://www.blackrain79.com/2022/09/river-poker-strategy.html
[math]: https://blog.gtowizard.com/mathematical-misconceptions-in-poker/
[mdfups]: https://upswingpoker.com/minimum-defense-frequency-vs-pot-odds/
[fish]: https://blog.gtowizard.com/the-fish-were-right-all-along/
[prot]: https://blog.gtowizard.com/the-right-way-to-think-about-protection/
[vip]: https://www.pokerlistings.com/poker-tools/trackers/gto-wizard
[fuse]: https://pokerfuse.com/learn-poker/tools/poker-solvers/
