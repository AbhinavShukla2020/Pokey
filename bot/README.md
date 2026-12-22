# pokey-bot

A GTO no-limit hold'em bot for micro and low stakes, written in Rust. It runs on its own and does
not use the web app in the rest of this repository.

## How it plays

| Situation | Method |
|---|---|
| Preflop, and pots with 3+ players | A **blueprint** trained by self-play (Monte Carlo CFR) over whole 6-max and heads-up hands, at 20, 40, 100 and 200 bb, with 5% rake capped at 4 bb |
| Heads-up flop | Live solve, about 1.5 s: every hand distinct on the flop, bucketed on later streets |
| Heads-up turn and river | Live exact solve, no card abstraction, normally to within 0.5% of the pot |
| Spots the blueprint never saw | Pot odds against the ranges it has estimated |

It keeps a range for every player and updates it after each action, so the live solves start from
what each player can actually hold. Real bet sizes are added to the solved tree, not rounded.

## Use

Needs [Rust](https://rustup.rs). The first run builds card tables (about a minute) and caches
about 200 MB in `data/cache`.

```bash
cd bot
cargo build --release
B=target/release/pokey-bot

$B play                          # play heads-up against it (--players 6 for a full table)
$B chart --actions "f f f"       # button opening chart
$B advise --hero BTN --cards AhKd --board Ks7h2d9c --actions "f f f r2.5 f c x r2 c x"
$B solve --board Ks7h2d5c --oop "22+,ATs+,KQs" --ip "55+,A8s+,KTs+,AQo" --pot 10 --stack 90
$B arena --lineup blueprint,station,nit,tag,tag,maniac --deals 20000
$B train --minutes 60            # retrain; add --rake and --cap to match your game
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
| `bot.rs` | Range tracking and decisions |
| `arena.rs` | Matches against scripted opponents |
