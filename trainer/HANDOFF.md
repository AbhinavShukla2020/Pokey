# Where things stand

**Coming back to the project? Read `RESTART.md` first: it is short and current. Parts of this page are older (December 21 to 27).**

For whoever picks this up, on this machine or another. `CONTRACT.md` has the interfaces and house rules.

## Run it

    node trainer/server/src/main.js     # after `npm install` in trainer/server (Node 22.13+)
    trainer/build.sh                    # only after changing Rust: needs the wasm32-unknown-unknown target

`bot/data/cache/buckets-v1.bin` (202 MB) is not in git; the bot builds it on first use.
`trainer/web/data/flops/*.bin` are built with `trainer/jobs.sh flops`, which also writes their list.
`trainer/web/data/lesson-spots.json` (the solved examples and graded questions in Learn) is built with `node trainer/lesson-data.mjs PARTS_DIR`. Run it again with an empty folder after the preflop strategy or the engine changes; the lessons repeat no numbers from it. Afterwards run `node --test trainer/test/learn/claims.test.mjs`: every sentence of the course has a kind in `test/learn/ledger.json`, and those about solutions, charts or sums are held against them. A failing check names the sentences to change; a changed or new sentence needs an entry in the ledger. `node trainer/test/learn/claims.mjs PARTS_DIR` prints every check with its figures. `node trainer/test/learn/sentences.mjs` writes `web/js/lesson-advice.js`, by which the page marks the sentences that are general advice.
The seven lessons on the turn and the river (`js/late-lessons.js`) deal from `web/data/late-spots.json` (`late-data.mjs`: 24 flops, what both players hold after the flop or the turn) and draw `web/data/late-rules.json` (`late-measure.mjs`: every rule on 30 to 500 solved spots; each spot is in `test/learn/late-spots-measured.json`). `trainer/jobs.sh lessons` makes both again when the charts, the engine or the bets of a turn have changed, and ends with a table: rule, before (the last commit, or `BEFORE=REV`), after, still true? It fails when a rule does not hold or has fallen by ten points since somebody read its sentences (`node trainer/late-table.mjs`; `--read "RULE"` says they were read, kept in `test/learn/late-read.json`). Under it stand the sentences to change for each rule that fell. Then `test/learn/late.test.mjs` and `claims.test.mjs` say whether the rules still hold; the checks for them are in `test/learn/late-claims.mjs`.
`trainer/jobs.sh evidence` solves 30 more spots (`lesson-wide.mjs`: ten more flops with turn and river, opens from UTG and CO, 3-bet pots to the river) into `test/learn/wide.json`, which the app never loads. It stops and goes on per spot (Ctrl-C or `MINUTES`), and starts afresh when the charts or the engine change; `PART=1/2` and `PART=2/2` run side by side. Then `node trainer/test/learn/wide.mjs` says how often each sentence held and names those that did not. Run it after `lessons`.

## What the app does

* **Look**: black for everybody who has not chosen light, with an animated Home. A first visit starts with one hand; after that Home says what to do next.
* **Practice**: an endless run, today's session, drills, a review of missed ideas and re-tests. It deals only the kinds of spot the solver is most reliable
  in, unless the player asks for every kind of spot (`js/trust.js` lists what is left out and why).
* **Explanations**: the reason comes first, in plain words, with a rule to remember. The numbers are one tap away. No Claude is needed for this.
* **Honest verdicts**: a wrong play is called wrong in the first sentence, and nothing is made to sound surer than the solver is. A first-in hand that was measured to be
  close is called "Close" and counts neither way (`js/close-opens.js`). An answer in doubt is "Uncertain".
* **Say why first**: a setting. The player gives a reason before the answer is shown, and it is judged apart from the play: right, true but not what decides, wrong, or can't tell.
* **Play**: a cash table against bots, heads-up or with six, seven or eight seats. Every decision is graded where the solver can, sometimes a hand or two later.
* **My hands**: hands from a live game tapped in, told in words or imported, graded and explained like the rest. Mistakes that repeat are named as leaks once there are enough hands.
* **Study, Learn, Progress, Tutor**: ranges and solved flops; 35 lessons, on which work is paused; habits and skills; a chat with Claude where there is access to it.

Reliable practice at seven and eight players (`test/eight/same.test.mjs` proves what it rests on) and quick notes of live hands with a log of sessions are in.
First in, `js/close-opens.js` has the last word over the chart: hand by hand values, made by `close-opens.mjs` from `../bot/eval/opens-marks.tsv` (branch `preflop-exact`). The same check of the big blind's answers is being measured.

## Parts

| part | files | state |
|---|---|---|
| Solver, tree, charts | `engine/`, `web/js/{engine,worker,tree,model,seats,grid}.js` | in use. One solved flop is in the library so far (step 3 below); other flops are solved on the device |
| Shell, Home, look | `web/js/{app,home,home-land,theme,settings}.js` | in use |
| Practice, reasons, verdicts | `web/js/{practice,drills,trust,think,reasons,plain,honest,why}.js` | in use |
| Play against bots | `web/js/{play,playbot,dealer}.js`, `engine/src/table.rs` | in use |
| My hands | `web/js/{hand-builder,hand-results,hand-solve,handhistory,own-hands,hhparse}.js` | in use |
| Three and more players | `web/js/multiway*.js`, `web/data/multi/` | stored pots in `index.json`. Turns and rivers are solved on the device, flops are a rough guide and no answer there is graded, except that big mistakes are marked on eight three-way flops (CONTRACT.md, "Three-way flops with marks"; made by `three-flops.mjs`) |
| Study, Learn, Quickfire, Progress | `web/js/{study*,learn,lessons,quickfire*,leaks,patterns,skills,progress*}.js` | in use |
| Tutor | `web/js/{ai,tutor*,coach*}.js` | tested against a stand-in; answers of the real model have not been checked. With a key, run `node trainer/test/tutor/eval/run.mjs --live --yes DIR` first (CONTRACT.md, "Evaluation set"). It costs money |
| Hosted copy | `hosted.sh`, `pack.mjs`, `bundle.mjs`, `plain.mjs`, `batches.mjs` | in use; see step 6 below |
| Server, accounts, sync | `server/`, `web/js/{store,account}.js` | tested; see `server/README.md`. Required accounts, Google sign-in and the owner's Friends page: tested against a pretend Google only. Going online: `server/DEPLOY.md` |
| iPhone app | `ios/` | builds without a signature; inner parts, copies and Google sign-in tested in a web view on a Mac with a pretend Google. The reminder, the real sign-in sheet, haptics and the start screen need a phone: no test on one is recorded here (`ios/README.md`) |

What comes next is in `BACKLOG.md`.

## Tests

    node --test trainer/test/tutor/*.test.mjs        # the same for core, practice, play and the other folders
    TEST_FLOP=1 node trainer/dev.mjs 8181            # for the browser tests, in a second window
    NODE_PATH=PLAYWRIGHT/node_modules URL=http://localhost:8181/ APP=http://localhost:8181/ node trainer/test/play/odd.test.cjs

* Without `TEST_FLOP=1` some browser tests fail for no real reason: it adds a sample flop and lets every kind of spot be dealt.
* `test/tutor/show.cjs` needs the gallery instead: `node trainer/test/tutor/gallery.mjs 8135`.
* Browser tests need Playwright: `npm install -g playwright && npx playwright install chromium`.
* Every sentence the app says about a hand is held against the solver by `claims.mjs`, `pre-claims.mjs`, `multi-claims.mjs`, `post-claims.mjs` and `reason-verdicts.mjs` in
  `test/tutor/`. **They end with exit code 0 even when they find something false: read what they print.**
* Do not run them side by side with solver jobs: tests that wait for a solve then time out.

## Solver jobs, in order

A training writes `bot/data/cache/night*.bp`.
`jobs.sh` takes the newest `night*.bp` and says which; `NEXT=file` names another. No new strategy is in the app yet: the charts are those of December 22. When a training has ended, in this order:

0. The strategy file needs the code it was trained with (tables of 2 to 8, 3-bet pots that know the flop's high card,
   branch `worktree-agent-a936e48b2225e5b4d`): that must be merged first, and
   everything built from the merged copy. Without it `swap` stops with a message and changes nothing.
1. `trainer/jobs.sh attack`. Read the result. Go on only if the new strategy loses no more than the old one
   (`bot/eval/RESULTS.md`), above all to a player who traps by limping.
2. `trainer/jobs.sh swap plan`. Builds the app with the new strategy and prints the table of matchups. Look at it: every
   line has a raise size, `btn-bb` and `limp-bb` are near the top, no range is empty, nothing needs more than 6 GB.
   Then `trainer/jobs.sh fit`: what in the charts must not go live, by seat and line, and `trainer/jobs.sh threebets`.
   `fit` (that is `charts.mjs --write`) also writes `web/data/bigopens.json`: the table sizes whose chart for big opens is in order. Commit it with the charts. For
   those, folds first in are judged by that chart in Practice and Play alike when the player's table opens to 4 or 5 bb.
   Before a swap: `node trainer/test/core/charts.mjs PREFLOP.bin ENGINE.wasm` for files that lie anywhere.
3. `trainer/jobs.sh flops`. Give it as long as there is; see the table below.
4. `trainer/jobs.sh worth lessons multi`. What each preflop action is worth, the solved examples in Learn, multiway pots.
5. `trainer/jobs.sh test`. Every stored flop is opened and checked against the ranges.
6. Commit `bot/data/blueprint.bin` and `trainer/web/data`, then `trainer/hosted.sh OUT_DIR` (it copies what is
   committed, and writes charts, flops and pots there as readable JSON in place of the `.bin` files; it stops if they do not come out the same to the
   last byte). A publish call takes 256 paths, added and removed ones together, and 64 MB. `node trainer/batches.mjs OUT_DIR LIVE --later OLD_INDEX` prints the calls: send them in that order, each
   with its `add` as files and its `remove` as they stand (LIVE is what the host's `list_files` answers, saved as it came; by its sums everything that has not changed stays out). New data goes first, `index.html` comes in one call with the
   app, old files leave with it or after it, so neither the old page nor the new one ever lacks a file. It refuses where that cannot be done within the 512 files and 256 MiB of a version, old and new counted together. The files of `data/` with a sum in their name have new names whenever their content is new. Take away
   those of the release before the last one (`remove`), not of the last one, which a page that is still open may ask for. **The first time after the change to
   JSON** that means: leave `data/preflop.bin`, `data/charts-*.bin`, `data/flops/*.bin`, `data/multi/*.bin` and both `index.json` at the host although the
   copy no longer has them (so no `mode: "replace"`), and take them away with the release after it. `data/engine.wasm` stays in the copy: a browser that
   still has the page or the scripts of an older version asks for it under that name.
   A flop is about 2 times as big as JSON as its `.bin` (0.7 times when the host compresses it), which counts for the room at the host. What one page may hold in all is
   not written down anywhere we have found; the 40 MB of `jobs.sh` (`MAX_MB`) is our own choice.

To go back: `NEXT=trainer/engine/target/blueprint-before-swap.bin trainer/jobs.sh swap`, then move
`trainer/engine/target/old-flops/*.bin` back to `web/data/flops` and run `trainer/jobs.sh index`.

### Adding a batch of flops

RUN is the folder of the solver job (`flops/`, `ledger.jsonl`), LIVE the answer of the host's `list_files`, saved as it came.

    node trainer/add-flops.mjs RUN btn-bb3 btn-sb3          # checks, adds, writes the lists, checks again; RUN is only read
    node --test trainer/test/library/*.test.mjs trainer/test/speed/packs.test.mjs trainer/test/study/*.test.mjs
    git add trainer/web/data && git commit                  # hosted.sh takes what is committed
    trainer/hosted.sh OUT_DIR | wc -l                       # files: at most 512, and 256 MiB (du -sm OUT_DIR)
    node trainer/batches.mjs OUT_DIR LIVE --later OLD_INDEX # the publish calls; OLD_INDEX: the index.html that is live

"Turn cards" in Study does not grow with it: its figures need every turn solved (`turns.mjs`). It says how many flops they rest on, which stays true.

**When a folder of `data/` gets new names for all its files** (`SWITCHED` in `pack.mjs`), do one or two folders a release, since old and new files stand together for a moment. Run `batches.mjs` on
the real LIVE first. **At every release:** `node trainer/batches.mjs OUT_DIR LIVE --later OLD_INDEX`, where OLD_INDEX
is the index.html that is live. The files of modules have new names whenever a module has changed; those that an open page may still ask for stay for one release, and what the release before it left goes. `test/speed/screens.test.cjs` looks at both.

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
* The file sizes and the whole app are printed at the end; it fails if one file is too big for the hosted page.
* `node trainer/flop-set.mjs` chooses the flops and says how. They do not depend on the strategy.
  Checked on BTN against BB with quick solves: the weighted averages of 12 or more flops were within about 2 points of
  those over 93 flops dealt at random (which are themselves good to 1 point) for how often BTN and BB bet.
* Pots with a 3-bet from a blind are marked as loose in Practice and left out of its usual mix while the calls there do not
  pay for themselves. `trainer/jobs.sh threebets` measures that by playing them out on solved flops and writes
  `web/data/threebets.json`. The app takes the mark away by itself when the file says so and was made from these very charts;
  without it, or after new charts, the mark stays (`looseThreeBets` in `js/seats.js`).
  It is not settled: the last count (`bot/eval/THREEBET-POTS.md`) is over the limit in two of four pots, by less than its error. So the app says that, and not that too many hands are called.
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