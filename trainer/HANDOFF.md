# Where things stand

For whoever picks this up, on this machine or another. `CONTRACT.md` has the interfaces and house rules.

## Run it

    node trainer/server/src/main.js     # after `npm install` in trainer/server (Node 22.13+)
    trainer/build.sh                    # only after changing Rust: needs the wasm32-unknown-unknown target

`bot/data/cache/buckets-v1.bin` (202 MB) is not in git; the bot builds it on first use.
`trainer/web/data/flops/*.bin` are built with `trainer/engine/src/bin/library.rs`, then `node trainer/index.mjs`.
`trainer/web/data/multi/` (pots with 3 to 8 players) is rebuilt by `trainer/jobs.sh multi`: it solves what the strategy or the solver has changed, skips the rest and writes its own index. `SAMPLE=1` keeps to a dozen spots.
`trainer/web/data/lesson-spots.json` (the solved examples and graded questions in Learn) is built with `node trainer/lesson-data.mjs PARTS_DIR`. Run it again with an empty folder after the preflop strategy or the engine changes; the lessons repeat no numbers from it.

## Parts

| part | files | state |
|---|---|---|
| Foundation (engine, tree, grid, table, shell) | `engine/`, `web/js/{util,cards,model,engine,worker,tree,store,grid,table,app}.js` | works; independent testing not done |
| Server, accounts, tutor proxy | `server/` | server and its tests written; account panel, service worker, manifest and icons not yet |
| Study | `web/js/{study-kit,study-preflop,rangepicker}.js` | part written; no `study.js` screen yet |
| Tutor and progress | `web/js/{ai,tutor-facts,leaks}.js` | part written; no `tutor.js` or `progress.js` yet |
| Home, Learn, tools | `web/js/{theory,tools,hhparse,pages}.js`, `test/handhistory.test.mjs` | part written; no screens yet |
| Multiway pots | `web/js/multiway*.js`, `web/css/multiway.css`, `engine/src/bin/multilib.rs`, `test/multiway/` | drill, study view, lessons; library is a small sample |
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

`trainer/jobs.sh` runs them by name: `train attack swap flops worth`.

* `train` and `attack` are done, in the cloud. `bot/data/blueprint-next.bin` is the result of the full 60 minutes.
  Results by seat are in `bot/eval/RESULTS.md`: sound against raise-or-fold play, still too eager to raise limpers,
  so a player who traps by limping AA from early position gains about 20 bb/100. Better than the old strategy.
* `bot/data/blueprint.bin` is still the OLD strategy with the worse limp bug, and so is `web/data/preflop.bin`.
* Next: `swap`. Then `flops` and `worth` again, since both depend on the strategy.
* Later: train again with some strong hands among the limpers (`limping()` in `bot/src/mccfr.rs`), then `attack`.
* After `swap`, rerun all bot tests (the 8 in `tests/bot.rs` have not been run since the
  attacker, clock and blueprint changes) and arena matches, and update `bot/eval/RESULTS.md`.
* `flops` solves the library (about 60 flops) and `worth` prices each preflop action, so preflop mistakes can be
  graded in big blinds. Nothing in the app reads `worth.json` yet.
