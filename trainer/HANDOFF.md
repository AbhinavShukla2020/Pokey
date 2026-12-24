# Where things stand

For whoever picks this up, on this machine or another. `CONTRACT.md` has the interfaces and house rules.

## Run it

    node trainer/server/src/main.js     # after `npm install` in trainer/server (Node 22.13+)
    trainer/build.sh                    # only after changing Rust: needs the wasm32-unknown-unknown target

`bot/data/cache/buckets-v1.bin` (202 MB) is not in git; the bot builds it on first use.
`trainer/web/data/flops/*.bin` are built with `trainer/jobs.sh flops`, which also writes their list.
`trainer/web/data/lesson-spots.json` (the solved examples and graded questions in Learn) is built with `node trainer/lesson-data.mjs PARTS_DIR`. Run it again with an empty folder after the preflop strategy or the engine changes; the lessons repeat no numbers from it. Afterwards run `node --test trainer/test/learn/claims.test.mjs`: every sentence of the course has a kind in `test/learn/ledger.json`, and those about solutions, charts or sums are held against them. A failing check names the sentences to change; a changed or new sentence needs an entry in the ledger. `node trainer/test/learn/claims.mjs PARTS_DIR` prints every check with its figures. `node trainer/test/learn/sentences.mjs` writes `web/js/lesson-advice.js`, by which the page marks the sentences that are general advice.
The seven lessons on the turn and the river (`js/late-lessons.js`) deal from `web/data/late-spots.json` (`late-data.mjs`: 24 flops, what both players hold after the flop or the turn) and draw `web/data/late-rules.json` (`late-measure.mjs`: every rule on 30 to 500 solved spots; each spot is in `test/learn/late-spots-measured.json`). `trainer/jobs.sh lessons` makes both again when the charts, the engine or the bets of a turn have changed, and ends with a table: rule, before (the last commit, or `BEFORE=REV`), after, still true? It fails when a rule does not hold or has fallen by ten points since somebody read its sentences (`node trainer/late-table.mjs`; `--read "RULE"` says they were read, kept in `test/learn/late-read.json`). Under it stand the sentences to change for each rule that fell. Then `test/learn/late.test.mjs` and `claims.test.mjs` say whether the rules still hold; the checks for them are in `test/learn/late-claims.mjs`.
`trainer/jobs.sh evidence` solves 30 more spots (`lesson-wide.mjs`: ten more flops with turn and river, opens from UTG and CO, 3-bet pots to the river) into `test/learn/wide.json`, which the app never loads. It stops and goes on per spot (Ctrl-C or `MINUTES`), and starts afresh when the charts or the engine change; `PART=1/2` and `PART=2/2` run side by side. Then `node trainer/test/learn/wide.mjs` says how often each sentence held and names those that did not. Run it after `lessons`.

## Parts

| part | files | state |
|---|---|---|
| Foundation (engine, tree, grid, table, shell) | `engine/`, `web/js/{util,cards,model,engine,worker,tree,store,grid,table,app}.js` | works; independent testing not done |
| Server, accounts, tutor proxy | `server/` | server and its tests written; account panel, service worker, manifest and icons not yet |
| iPhone app | `ios/` | builds unsigned, inner parts tested on a Mac (`ios/README.md`); not yet run on a phone |
| Study | `web/js/{study-kit,study-preflop,rangepicker}.js` | part written; no `study.js` screen yet |
| Tutor and progress | `web/js/{ai,tutor*,coach*,leaks,progress}.js` | works against a stand-in; the real model has never been called. With a key, run `node trainer/test/tutor/eval/run.mjs --live --yes DIR` first (CONTRACT.md, "Evaluation set") |
| Home, Learn, tools | `web/js/{theory,tools,hhparse,pages}.js`, `test/handhistory.test.mjs` | part written; no screens yet |
| Practice | `web/js/{drills,practice}.js` | not on disk yet |
| Any-flop solver in the browser | `engine/` | planned, nothing written |
| Play against bots | `web/js/{play,dealer}.js`, `engine/src/table.rs` | planned, nothing written |
| Quickfire skill games | `web/js/{quickfire,quickfire-games}.js` | planned, nothing written |
| Research backlog | | planned |

The user wants: endless adaptive drills, custom drills that the tutor can create, chat with Claude Opus 5.6 about
every hand, feedback that builds up over time, one account synced across phone and computer, installable on a phone.

## Next for the app

The work was split between ten parallel workers, one per row above plus a tester for the shared modules
(tests belong in `trainer/test/core/`). They were stopped part way. Their full briefs are in the chat history,
in the Agent calls and the messages that followed. The agents themselves did not move, so start new ones and point
them at the files that exist. `store.js` had just gained deletion times and a safe clock (checked in one browser
with no server); account switching on one device still has to be handled there.
After that: join the parts, publish the hosted page, then review poker accuracy, phone use and login security.

Browser tests need Playwright: `npm install -g playwright && npx playwright install chromium`.

## Solver jobs, in order

The night's training writes `bot/data/cache/night4.bp`; `night.bp` beside it is from a training that was broken off.
`jobs.sh` takes the newest `night*.bp` and says which; `NEXT=file` names another. When it has ended, in this order:

0. The strategy file needs the code it was trained with (tables of 2 to 8, 3-bet pots that know the flop's high card,
   branch `worktree-agent-a936e48b2225e5b4d`): that must be merged first, and
   everything built from the merged copy. Without it `swap` stops with a message and changes nothing.
1. `trainer/jobs.sh attack`. Read the result. Go on only if the new strategy loses no more than the old one
   (`bot/eval/RESULTS.md`), above all to a player who traps by limping.
2. `trainer/jobs.sh swap plan`. Builds the app with the new strategy and prints the table of matchups. Look at it: every
   line has a raise size, `btn-bb` and `limp-bb` are near the top, no range is empty, nothing needs more than 6 GB.
   Then `trainer/jobs.sh fit`: what in the charts must not go live, by seat and line, and `trainer/jobs.sh threebets`.
   `fit` also writes `web/data/bigopens.json`: the table sizes whose chart for big opens is in order. Commit it with the charts. For
   those, folds first in are judged by that chart in Practice and Play alike when the player's table opens to 4 or 5 bb.
   Before a swap: `node trainer/test/core/charts.mjs PREFLOP.bin ENGINE.wasm` for files that lie anywhere.
3. `trainer/jobs.sh flops`. Give it as long as there is; see the table below.
4. `trainer/jobs.sh worth lessons multi`. What each preflop action is worth, the solved examples in Learn, multiway pots.
5. `trainer/jobs.sh test`. Every stored flop is opened and checked against the ranges.
6. Commit `bot/data/blueprint.bin` and `trainer/web/data`, then `trainer/hosted.sh OUT_DIR` (it copies what is
   committed, and writes charts, flops and pots there as readable JSON in place of the `.bin` files; it stops if they do not come out the same to the
   last byte). A publish call takes 256 files and 64 MB: send `data/` first and `index.html` with the app in the last call, so that the page never
   names a file that is not there yet. The files of `data/` with a sum in their name have new names whenever their content is new. Take away
   those of the release before the last one (`remove`), not of the last one, which a page that is still open may ask for. **The first time after the change to
   JSON** that means: leave `data/preflop.bin`, `data/charts-*.bin`, `data/flops/*.bin`, `data/multi/*.bin` and both `index.json` at the host although the
   copy no longer has them (so no `mode: "replace"`), and take them away with the release after it. `data/engine.wasm` stays in the copy: a browser that
   still has the page or the scripts of an older version asks for it under that name.
   A flop is about 4.4 times as big as JSON as its `.bin` (1.04 times when the host compresses it), which counts for the room at the host.

To go back: `NEXT=trainer/engine/target/blueprint-before-swap.bin trainer/jobs.sh swap`, then move
`trainer/engine/target/old-flops/*.bin` back to `web/data/flops` and run `trainer/jobs.sh index`.

### The flop library

`trainer/library.json` is the plan: 18 matchups at 100 bb, up to 36 flops each, 408 in all. The flops are solved in the
order of its `steps`, so a build stopped at any time has the most useful ones.

Measured with one thread on the first flop of every matchup (two suits), with an unfinished copy of the new strategy.
A flop of three suits takes up to twice as long, so the hours below count a third more than was measured. The time with
every core was not measured (a training was running); the last column assumes that ten cores do the work of four.

| up to step | what is there then | flops | about MB | core hours | hours, if 4 times faster |
|---|---|---|---|---|---|
| 1 | single raised pots against the big blind, SB against BB, limped SB against BB: 12 flops each | 72 | 15 | 2.8 | 0.7 |
| 2 | the common 3-bet pots, and the button calling a raise: 12 each | 132 | 17 | 4 | 1 |
| 3 | 24 flops for the matchups of step 1 | 204 | 18 | 7 | 1.7 |
| 4, 5 | blinds that 3-bet, opens to 4.2 bb, 4-bet pots | 276 | 19 | 8 | 2 |
| 6 | 24 flops for the matchups of step 2 | 336 | 20 | 9 | 2.3 |
| 7 | 36 flops for the matchups of step 1 | 408 | 21 | 12 | 3 |

So: with 2 hours `MINUTES=120`; with 6 hours all of it, even if the cores only help twofold; with 12 hours all of it
and the multiway pots after it. The program says how long is left after every flop. No flop needs more than 4 GB.

* Stop it with Ctrl-C or `MINUTES=120`; the same command goes on. A flop is written in one move, so there are no half
  files. One is solved again only if its ranges, line, pot or bet sizes changed. `ONLY=btn-bb,co-bb` keeps to those.
* Each flop is solved to 0.25% of the pot or better, and the file says how exact it is. Stored turns: 0.3%.
* The file sizes and the whole app are printed at the end; it fails if the hosted page would be too big.
* `node trainer/flop-set.mjs` chooses the flops and says how. They do not depend on the strategy.
  Checked on BTN against BB with quick solves: the weighted averages of 12 or more flops were within about 2 points of
  those over 93 flops dealt at random (which are themselves good to 1 point) for how often BTN and BB bet.
* Pots with a 3-bet from a blind are marked as loose in Practice and left out of its usual mix while the calls there do not
  pay for themselves. `trainer/jobs.sh threebets` measures that by playing them out on solved flops and writes
  `web/data/threebets.json`. The app takes the mark away by itself when the file says so and was made from these very charts;
  without it, or after new charts, the mark stays (`looseThreeBets` in `js/seats.js`).
* A dealt flop is one of the 36 stored ones, whatever its suits, 2.4% of the time (12 flops 0.8%, 24 flops 1.7%). So the library is for Practice
  and Study; more lines in it do not make Play grade many more flops.
* **Nearly the same pot.** Play also takes a stored flop for a pot with the same ranges and slightly different money, and says so under
  the grade (`near` in `matchFlop`): any open from 3.6 to 7 bb by one solved at 5 bb, up to twice the stack, and a lone limper from any seat.
  Measured for BTN against BB on 8c5s3h, AcQd2d and Kh9s9c, with solves to 0.3% of the pot. The table has what a player gives up over the
  whole flop, in % of the pot, by playing the other solution; the pot's own solution loses about 0.06 by the same sum.

  | the pot | played by | most a player loses | hands whose best action is more than 2% of the pot off |
  |---|---|---|---|
  | opens to 4, 6, 7 bb | open to 5 | 0.19, 0.15, 0.24 | up to 0.5%, 0.6%, 1.4% |
  | open to 7 bb | open to 4.2 | 0.53 | up to 3.4% |
  | open to 5 bb, 200 bb deep | 100 bb deep | 0.37 | up to 1.9% |
  | open to 5 bb | open to 2.5, other ranges | 0.59 | up to 4.0% |
  | HJ opens to 5 bb | BTN opens to 5 bb | 1.13 | up to 10.3% |

  So size and depth may differ a little, the seats may not.
* The browser suites open a sample flop: start `dev.mjs` with `TEST_FLOP=1` for them.


**The multiway pots** (`trainer/jobs.sh multi`), 128 flops in four steps, most useful first. Stop and go on as with the flops.
Measured on one flop each of five spots with 2 threads on a busy Mac, the rest worked out from those; not yet built in full.

| step | what | flops | core hours | MB |
|---|---|---|---|---|
| 1 | a raise and two callers, the button against both blinds, CO against three, and the same with one opponent | 74 | 7 | 6.4 |
| 2 | limped 3 to 5 ways, and a raise over a limper | 32 | 6 | 5.2 |
| 3 | 3-bet pots with a caller | 12 | 1 | 1.3 |
| 4 | five, six and eight players | 10 | 3 | 1.7 |

About 17 core hours and 14.5 MB. Only a few flops carry a turn and a river, since the app solves those itself.

* The spots are checked first and those the strategy cannot reach are skipped and named: `multilib STRATEGY CACHE OUT --list`. The strategy
  committed now does not know limped pots with six or eight players and the squeezes; the one being trained does.
* What is stored about accuracy: `ref` is what `bot/exact` found on test spots after as many rounds; on a flop that is 5.4% of the pot
  for changing the flop play alone, three players. `gain` was searched for in the pot itself, on rivers and three-player turns only.
* Live turns and rivers, and the one limit for grading: `SETTLED` in `engine/src/crowd.rs`, with the measurements.