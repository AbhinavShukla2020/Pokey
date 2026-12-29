# The library program on Linux and on Modal

Written on 26 December 2026. It runs on Modal: the whole two-player library was solved with it. The results are in the section "What happened".

| File | What for |
|---|---|
| `package.py` | copies the source of the library program (commit a64f024, the one that makes the files of the app) and the charts, and nothing else; looks for names, addresses, folders of this computer and keys |
| `run_library.py` | runs it one flop at a time on any Linux or Mac: goes on after a stop, a hard limit of core-hours, time and memory limits, a record of each attempt |
| `guard.py` | the most a call on Modal can cost, before it starts; counts the starts of a job |
| `library_app.py` | the pilot on Modal: build, five flops, one of them also with 2 and 6 threads |
| `compare.mjs` | grades of the same flops from two machines, with limits set beforehand |
| `rest_app.py` | the library itself: one flop a container, a ledger of money that cannot pass its limit, goes on after a stop |
| `check.mjs` | every finished file: exactness, possible values, twin hands, read with the app's own reader |
| `merge.py` | puts files of two folders together in a new one, if every one of them belongs to the same library |
| `ship.mjs` | the version for the app, without turns, made from the full files |
| `quicker.py` | vector code for AVX2, put into the copy by `package.py`; the same numbers to the last one, in 40 to 75% of the time |
| `turn_notes.py` | with `--notes` a small file beside each flop: what both players do on every turn card. Only for the backup |
| `btn-order.mjs` | the order in which the missing flops of button against big blind are solved, written to `queue/btn-bb.json` |
| `btn_app.py` | solves a list of flops of that pot: detached, one flop a container, a stop on money in every container, goes on without paying twice (`bot/eval/BTN-LIBRARY-PLAN.md`) |
| `accept.mjs` | which of the new flops may go into the app; runs `check.mjs`, `bounds.mjs` and `mirror.mjs` too |
| `test_rest.py` | checks `rest_app.py` and `merge.py` on this computer |
| `test_cloud.py` | checks all of it on this computer without contacting anybody |

    python package.py PACK ../../web/data/preflop.bin
    python library_app.py PACK               # the plan and the most it can cost; starts nothing
    python library_app.py PACK --go OUT      # starts it
    node compare.mjs MAC_FLOPS OUT

## What stands in the way on Linux x86-64

* **Vector code.** NEON is used in `kernel.rs` and `simd.rs` (a64f024) and has a plain replacement for other processors, so it should compile. The replacement is
  left to the compiler to vectorise and may be slow; AVX2 code by hand would be the next step if the pilot shows that.
* **`target-cpu=native`** in `bot/.cargo/config.toml` would tie the program to the machine that built it. The copy leaves that file out and the build sets
  `x86-64-v3` (AVX2, FMA, BMI). It crashes on a processor without them, so a container looks at /proc/cpuinfo first.
* **`run.sh` of the library** needs `sysctl vm.swapusage`, `memory_pressure`, `pmset`, `md5 -q`, `df -g` and fixed folders, all Mac only. `run_library.py` does without.
* **Units.** Peak memory comes in bytes on a Mac and in kilobytes on Linux; the runner knows both. `clock_gettime_nsec_np` in `flopcheck.rs` is Mac only and has another way beside it.
* **The same numbers.** With the fix of the rows below, equal flops gave equal numbers on the Mac and on Modal, in 16 and 32 bits (btn-bb Jh7s4s, btn-bb3 AcQd2d). Only the
  time in the head of a file differs. `compare.mjs` says "the same numbers".
* **16 or 32 bits** follows from `--max-gb` and the size of the pot. Keep `--max-gb 6`, or the machines solve different tables. `compare.mjs` refuses to compare them.
* No GPU code, no graphics, no Mac framework. Packages: rayon, flate2, serde_json, all plain Rust.

## What bounds the cost on Modal

From Modal's documentation, read on 26 December 2026: the higher of request and use is billed, so each function has a hard limit and the worst case is worked out at the limit. A timeout
is for one attempt. A container that was pre-empted or crashed starts again **whatever `retries` says**, so each job counts its own starts in a Volume and
refuses a third. The building of the image cannot be limited; it is a guess on the high side in the sum, and it is not documented whether it is billed. `modal run` would build
the image before our code could refuse, so the app starts only as a plain Python program.
A budget set on the workspace's Usage page is the only limit that Modal itself holds.

## What happened

* **Two faults of the program, both corrected in the copy that `package.py` makes.** (1) The check of look-alike hands counted suits as alike that became so only with the turn card, and
  refused btn-bb5 ThTc6c, which was fine: the flop had the ten of hearts, so 4c4d and 4c4h came to the Td in different ways. (2) Rows of a fold kept old numbers past the last hand, and
  those could set the scale of a row in 16 bits. What was there depended on the thread before, so no two solves with several threads were the same (found on branch gpu-solver, 01484f5).
* **The first comparison failed and that stands.** With the program before (2), btn-bb Jh7s4s gave 0.56% right against wrong between Mac and Modal; the limit was 0.50%. The Mac then
  differed from itself by 0.59% between two equal runs of four small flops. The limit was not changed: with (2) corrected, equal rounds give equal files, which is the stricter test.
* **Threads.** 2, 4 and 6 cost the same for a flop.

## What was tested, and what was not

On the Mac, with `test_cloud.py`: the budget, time limit, count of tries, stop file, lock and going on after a runner was killed; the refusal of a cost above the limit; the search for private
things; and the code that runs in the containers, with a small flop (btn-bb4 Jh7s4s) and folders of the Mac in place of Modal's.

On Modal: the build, the Volume, going on in the same folder after a batch, a refused flop. **Not seen there:** a container that is pre-empted, one that runs out of memory or time.

## A library that grows

`queue/standard-three.jsonl` and `queue/live-three.jsonl` are lists of flops, most useful first, in batches with a limit in dollars each. `live` has first raises to 5 bb.

- **Add flops or pots**: `make_queue.py PACK PROGRAM queue/live-three.jsonl --pots live --menu three --lines 5000 --turn-target 0.002 --without limp-bb`. What is in the list stays; new batches come after it. New pots go into `queue/pots.json`, with their line and how often they come up.
- **Look at the price**: `rest_app.py PACK LIST.jsonl --local-program PROGRAM`. Starts nothing.
- **Solve a batch**: the same with `--batch 1 --program-run RUN --program-sum SUM --go OUT`. It goes on after a stop with the same command. A file `OUT/stop` stops it.
- **After each batch** every file is checked three times (`check.mjs`, `bounds.mjs`, `mirror.mjs`). If one fails, `OUT/stop` is made. Refused flops are kept in `OUT/refused` and are not solved again.
- **Old and new never mix**: bets, charts, exactness and program are in `OUT/library.json`, and the bets and charts in every file. A list for something else is turned away.
- `prices.py` works out what whole libraries would cost; `test_queue.py` tests all of this without contacting anybody.

Bets (`--menu`): none is `library_sizes`; `river2` adds a second river bet; `mixed` has 33, 75, 130% on the flop, 50 and 100% on the turn, 50 and 130% on the river; `three` has 33, 75, 130% on flop and river, 50, 100, 150% on the turn, and a raise on every street.
