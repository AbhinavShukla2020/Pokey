# pokey-bot

A GTO no-limit hold'em bot for micro and low stakes, written in Rust. It runs on its own and does
not use the web app in the rest of this repository.

## How it plays

| Situation | Method |
|---|---|
| Preflop | A **blueprint** trained by self-play (Monte Carlo CFR) over whole hands with 2 to 8 players, at 20, 40, 100 and 200 bb, with 5% rake capped at 4 bb |
| Heads-up flop | Live solve, about 1.5 s: every hand distinct on the flop, bucketed on later streets |
| Heads-up turn and river | Live exact solve, no card abstraction, normally to within 0.5% of the pot |
| Flop, turn or river with 3+ players | Live solve, up to 30 s on the flop, 15 s on the turn and 6 s on the river, and again on every new street: real bet sizes, and every hand distinct on the current street and the next. On the flop, rivers are bucketed |
| Spots the blueprint never saw | Pot odds against the ranges it has estimated |

It keeps a range for every player and updates it after each action, so the live solves start from
what each player can actually hold. Real bet sizes are added to the solved tree, not rounded, so
limped pots, overbets and odd sizes are all handled.

With reads on an opponent it plays a best answer to how they deviate from GTO, weighted by how much
evidence there is. With no reads it plays GTO. Measured accuracy is in [eval/RESULTS.md](eval/RESULTS.md).

## Use

Needs [Rust](https://rustup.rs). The first run builds card tables (about a minute) and caches
about 200 MB in `data/cache`.

```bash
cd bot
cargo build --release
B=target/release/pokey-bot

$B play                          # play heads-up against it (--players 2 to 8)
$B chart --actions "f f f"       # button opening chart
$B advise --hero BTN --cards AhKd --board Ks7h2d9c --actions "f f f r2.5 f c x r2 c x"
$B advise --hero BTN --cards AhKd --vs "BB=station" --actions "f f f r2.5 f c x" --board Ks7h2d
$B learn --names "BTN=joe,SB=ann" --actions "f f c c c x x x x r2 f f c" --board Kc8d4s2h
$B reads                         # what it has learned about each player
$B play --exploit me             # it studies you as you play
$B solve --board Ks7h2d5c --oop "22+,ATs+,KQs" --ip "55+,A8s+,KTs+,AQo" --pot 10 --stack 90
$B arena --lineup blueprint,station,nit,tag,tag,maniac --deals 20000
$B train --minutes 480           # retrain (needs about 2 GB of memory); add --rake and --cap to match your game
```

Amounts are big blinds, and `r6.5` means raise *to* 6.5 on this street. Run it with no arguments for
all options. `cargo test --release` runs the tests.

## Code

| File | Contents |
|---|---|
| `game.rs`, `eval.rs`, `cards.rs` | Rules, side pots, rake, hand evaluator, range notation |
| `buckets.rs`, `abstraction.rs` | Which hands and betting situations share a strategy |
| `mccfr.rs`, `blueprint.rs` | Training, and the trained strategy file |
| `solver.rs` | Exact heads-up solver, which also measures its own exploitability |
| `flop.rs` | Fast flop solver |
| `multi.rs` | Solver for three or more players |
| `exploit.rs` | Reads on opponents and how they are expected to play |
| `bot.rs` | Range tracking and decisions |
| `arena.rs` | Matches against scripted opponents |
