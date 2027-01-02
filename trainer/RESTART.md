# Picking Pokey up again

Written on December 31, 2026, when the project was wrapped up. **To go on: open Claude Code in this folder and say "Read trainer/RESTART.md and continue with ...".**
This page is the short, current one. `CONTRACT.md` has the rules and interfaces, `HANDOFF.md` older detail (parts of it are out of date), `../bot/eval/*.md` the measurements.

## What is there

A website with Practice, Study, a table against bots, My hands, Progress, daily hands, Quickfire, lessons and a tutor (Claude), on our own solver. It works on phones and computers, black by default.
The live site is a hosted copy of what is committed here: version `1798874911-2bd7`, published at 23:28 on January 1, 2027, built from commit c7f90fa8, every file compared (its file list and index for the next plan: /Users/abhinavshukla/Pokey/.claude/live-record). New since the evening version: harder questions on the flop and before it (FLOP_CHOICE, bot/eval/CHOOSING-FLOPS.md and CHOOSING.md); opens and 3-bets before the flop are graded by TSolver's charts, Facing a 3-bet and Facing an open are dealt again, an all-in the chart hardly makes has no verdict, and Next works after a question about two hands. New in it: grades that no check backs are off (turns, rivers, flops after UTG, HJ and CO open, eight single hands), no play that our chart makes under 3% of the time is called right, and the words under a play agree with its grade. Not run to the end before it: the long list of browser and node tests on this very commit. The version before: `1798827071-7744`, built from commit b8fab0b8 (the work branch without the harder hands of facd3f5b, whose accuracy is still being checked: `bot/eval/HARDER.md`), every file compared. New in it: "Facing a 3-bet" goes on after its 34 hands, the line above the table fits a phone in 3-bet and 4-bet pots, 38 graded flops of 3-bet pots beside 48 of 4-bet pots, first to act in 3-bet pots with something to get wrong, more answers that name the neighbour hand, no empty rules. 314 files, 184 MB, and the scripts of version `1798817728-e52c` beside them for pages still open. A release is a plain `hosted.sh`. Tests: the full run, 355 suites and 7,763 checks; 3 suites passed on the second try, and practice/threebet-pot failed over a fault of the test itself and passes since. The five release tests pass. Chromium only, no Safari. The app needs no server; the server and accounts (`server/`, `server/DEPLOY.md`) are built but were set aside by the user on December 31.

## What can be relied on

"Graded" means the app may call a play right or wrong. Limits are in `web/js/trust.js`, `model.js` and `menu.js`. **Never loosen one without a test written down beforehand.**

| Spot | State |
|---|---|
| Before the flop, 100 bb, opens of 2 to 3 bb | charts for 6, 7 and 8 seats; close hands are "Close" and count neither way |
| Before the flop with a limper or a caller in the pot | not graded, its three drills closed: trainings of our own solver disagree too often (`bot/eval/PREFLOP-AGREE.md`, which also lists the other grades that rest on our chart alone) |
| Before the flop: small blind first in, blind against blind, 3-bets but for the button's raise against a blind's 3-bet (and the cutoff's measured hands), 4-bets, a cold answer to a 3-bet, a table of two, stacks under 66 or over 140 bb | not graded, the drills closed, for the same reason (`bot/eval/PREFLOP-ALONE.md`; all kinds of decision by how often a player meets them: `bot/eval/PREFLOP-AUDIT.md`) |
| Flop, two players | stored solves only, checked against GTOpen on 30 flops. HJ against BB 3-bet pots failed: shown, not graded |
| Flop bet sizes | "fine" or "too big" only, in the pots that passed |
| Turn, two players | wrong from 4% of the pot; bet sizes graded |
| River, two players | right only if the kind of play is made 30% of the time, wrong from 12% of the stake; no grade after a turn that the first player bet; no size grades |
| Flops of 3-bet pots | a blind reraised: graded where all sets of ranges agree (`bot/eval/THREEBET-AGREE.md`). Reraised in position: failed the same test, not graded. Turns and rivers: not graded, test planned in `THREEBET-TURNS.md`. 4-bet pots: CO against BTN graded by the same rule, BTN against BB failed, all others untested and not graded (`FOURBET-AGREE.md`) |
| Three-way flops | only big mistakes are marked, on a few flops, where two solutions agree |
| Turns with three or more players | hidden and not graded |
| Rivers with three or four players | graded, unsteady marks taken off; dealt only when asked for, since other ranges before the flop turn too many grades (`../bot/eval/THREE-AGREE.md`) |
| A flop typed in by the player | off (`SHOW_HERE` in `menu.js`): the device solves it too roughly. The user is asked before it is ever switched on |

## Open ideas, most useful first

Each has its question and limits written down already. Keep to them: they were set before the results were known.

| Idea | Where it stands | Next step | Cost |
|---|---|---|---|
| Three-player turns in Study | 11 of 12 seen turns under the 1.5% limit at 8 times the rounds, T11 exactly on it | settle T11 with two seeds, then the ten unseen turns (`bot/exact/unseen-turns.sh`). A pass allows showing, not grading. `FOLLOW-UP.md` | 3 to 5 hours on this Mac |
| Stacks of 40 to 200 bb after the flop | our 100 bb flop answers cost at most 0.2% of the pot there, on two flops of two pots | the small test in `STACKS-PLAN.md` | $3 to $4 |
| "How much to bet" as a drill | needs 40 hands with one clearly best size, each size right in 8 of them; too few now, so it is not offered | more solved turns (`late-pack.mjs`) | not measured |
| "River: bet a medium hand for value" | "check first to act, bet last" is right too often | about 12 solved rivers where the first player should bet. `river-thin` in `late-pack.mjs` | not measured |
| Rare flop raises, two players | their price is poorly known; perhaps no grade where under 0.1% of the range raises | 14 fresh flops, already drawn. `OUTSIDE-CHECK.md` | about $1 |
| Any flop on the device | first test missed by a little; the second is written, not run. `any-flop-2.md` | first the river groups below, since it judges the present ones | $3 was set aside |
| River groups of the device solver | groups explain the fault on one board, half of it on the other. `RIVER-GROUPS.md` | groups that look at suits | half a day here, then about $4 |
| Reasons for betting on flops | reasons on turns were checked against exact parts, flops only for "why check" on one flop. `WHY-EXACT.md` | the same check for "why bet" | single raised pots need more memory than this Mac has |
| Ranges of their own for 3 bb opens | the device's solver failed twice, a try with the exact one is planned. `RANGES-3BB-EXACT.md` | first the river groups | not measured |

**Tried and dropped, do not repeat without a new reason:** marks for river bet sizes (`SIZE-RIVER.md`), forcing rare bets in three-way solves (`FORCED-BETS.md`), marks for turns with three players at today's accuracy, a neural net in place of the solver (December 26 and 27: a net for the value of turns, taught by about 99,000 turns of our own
solver, beat the exact solver at equal time on 40 test flops, but about 15% of the grades came out differently; not tried: a net only to give the exact solver a head start).
Shelved, not started: settling hand by hand what the blinds call with three players in (`../bot/eval/THREE-CALLS.md`). It takes 7 to 10 days of this Mac for one pot that may be no part of good play (GTOpen's small blind never calls there), and it would not open the three-way pots of live 1/2. Whoever takes it up begins with step 0, one night.
Lessons are paused by the user. Never checked at all: four or more players against another solver, pots after a 5 bb raise, raises over a limper.

## Known faults that are still there

None of them was seen to break the app, lose practice history or give a wrong grade. Found in the bug sweep of December 31.

* **Study:** a strategy set by hand is not kept in a saved spot or over a reload, and nothing says so. Reloading the custom solver opens Study's front page; a solve under way is lost.
* **Bot table:** about half of the flop decisions get no grade. These are the limits of what is stored.
* **Practice:** "River: bet a medium hand for value" has few hands. After a missed turn of a 3-bet pot that was played on, nothing like it is on hand without a solve.
* **Replay under an answer on a low phone table** (360 wide, or 390x664; also eight seats at 390x844): in 0.1% to 3.5% of the steps a bet moves to another free place when the pot gets longer, or lies nearer to a neighbour.
* **Dollars inside an explanation** are still rounded to 0.1 bb first and can be $1 beside the button. Everywhere else the amounts are exact (`test/practice/amounts.test.*`).
* **Outside the reliable spots,** facing a 3-bet: hands that the chart always folds (KTo, JTo, A5o) keep the chart's own grade, which no solved flop backs.
* **Tests that fail now and then:** `practice/practice-phone`, `study/screen` at 1280. `tutor/eval`, `lookups` and `material` need `npm ci` in `trainer/server`. A full run skips the browser tests in `test/phone` except `webkit`: run `packs` and `own-flop-phone` by hand.

Never checked: a real iPhone (everything ran in its browser engine on a Mac), and how the real Claude answers in the tutor over many hands.

## How to work

    cd trainer && TEST_FLOP=1 node dev.mjs 8181     # the app at http://localhost:8181/
    PW=PLAYWRIGHT/node_modules node trainer/test/run/all.mjs OUT     # every test; QUICK=1 only what must never break; ONLY=study a part
    node loads.mjs                                  # in trainer/, after adding or removing a module

* Browser tests need Playwright with Chromium and WebKit (`NODE_PATH`, `PLAYWRIGHT_BROWSERS_PATH`) and `URL`/`APP` set to the address above. The copy used in December lay in a temporary folder and may be gone.
* The solve queue for 3-bet flops is in `bot/data/deep-runs/threebet-agree-2026-12-31/queue` (`start.sh` goes on where it was, a file `PAUSE` holds it). New grades: `node trainer/agree.mjs <its solves folder> --pots btn-bb3,co-bb3,btn-sb3,co-sb3,utg-bb3,utg-sb3`. macOS empties temporary folders at midnight: keep what a run needs here.
* The Mac has 10 cores and 16 GB: at most about five heavy jobs at once, none with the lid closed.
* `bot/data/deep-runs/` (raw solves) and `bot/data/cache/` (trained strategies) are **only on this Mac**, not in git. Keep the folder.
* Modal: **stopped, start nothing there unless the user asks anew.** The newer workspace ended December with about $9 of $219.55 credits left and nothing billed. The older one was billed $138.02, mostly storage for files that jobs kept rewriting; such charges go on for days after the last job. The costs named above are for somebody who decides to pay them.
* GTOpen (its own folder beside this one) is a second opinion only: nothing of it goes into the app.

## Publishing

1. Everything committed. `node first-spots.mjs` (commit if it changed something), then `./hosted.sh NEW_FOLDER`.
2. Look for private words in NEW_FOLDER (names, e-mail, home paths, keys): there must be none. `node encoded.mjs NEW_FOLDER`.
3. The five tests in `test/speed/`: `hosted`, `screens`, `start`, `newer`, `faults` (`COPY=NEW_FOLDER`), and the tests beside what changed.
4. LIVE is the answer of the host's `list_files`, saved as it came; OLD_INDEX the live `index.html`. `node batches.mjs NEW_FOLDER LIVE --later OLD_INDEX` prints the calls. A call takes 256 paths, a version 512 files and 256 MiB.
5. Afterwards compare every sum of `list_files` with the export, and push the same commit.

**Keep in mind:** the site is public, and what other people store there is private, from the owner too. **The daily hands end on June 30, 2027.** After that the page says there are none for today and
leads to Today's session and Endless; everything else goes on. To add days: `daily-ten.mjs`, first lines of the file, then cut them with its `lighter` command to two turns or rivers a day.
**Room in the hosted copy:** about 191 MB of the 235 that `test/speed/hosted.test.cjs` allows, with the flops in their shorter form (the host takes 256 MiB, old and new files together while publishing).
If room runs out again: leave out past days, or fewer turns in the daily hands.
