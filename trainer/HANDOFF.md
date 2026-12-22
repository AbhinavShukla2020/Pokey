# Where things stand

For whoever picks this up, on this machine or another. `CONTRACT.md` has the interfaces and house rules.

## Run it

    node trainer/server/src/main.js     # after `npm install` in trainer/server (Node 22.13+)
    trainer/build.sh                    # only after changing Rust: needs the wasm32-unknown-unknown target

`bot/data/cache/buckets-v1.bin` (202 MB) is not in git; the bot builds it on first use.
`trainer/web/data/flops/*.bin` are built with `trainer/engine/src/bin/library.rs`, then `node trainer/index.mjs`.

## Parts

| part | files | state |
|---|---|---|
| Foundation (engine, tree, grid, table, shell) | `engine/`, `web/js/{util,cards,model,engine,worker,tree,store,grid,table,app}.js` | works; independent testing not done |
| Server, accounts, tutor proxy | `server/` | server and its tests written; account panel, service worker, manifest and icons not yet |
| Study | `web/js/{study-kit,study-preflop,rangepicker}.js` | part written; no `study.js` screen yet |
| Tutor and progress | `web/js/{ai,tutor-facts,leaks}.js` | part written; no `tutor.js` or `progress.js` yet |
| Home, Learn, tools | `web/js/{theory,tools,hhparse,pages}.js`, `test/handhistory.test.mjs` | part written; no screens yet |
| Practice | `web/js/{drills,practice}.js` | not on disk yet |
| Any-flop solver in the browser | `engine/` | planned, nothing written |
| Play against bots | `web/js/{play,dealer}.js`, `engine/src/table.rs` | planned, nothing written |
| Quickfire skill games | `web/js/{quickfire,quickfire-games}.js` | planned, nothing written |
| Research backlog | | planned |

The user wants: endless adaptive drills, custom drills that the tutor can create, chat with Claude Opus 5.6 about
every hand, feedback that builds up over time, one account synced across phone and computer, installable on a phone.

## Solver jobs, in order

1. 60-minute training with the limp fix. `bot/data/blueprint.bin` is still the OLD one, which has the limp bug.
2. Preflop attacker (`bot/examples/attack.rs`): 6-max preflop, heads-up preflop, 6-max all streets. Report by seat.
3. If good: replace `bot/data/blueprint.bin`, rerun all bot tests and arena matches, update `bot/eval/RESULTS.md`.
4. Rebuild `web/data/preflop.bin` from it, then the flop library, then preflop action values (`engine/src/bin/worth.rs`).
