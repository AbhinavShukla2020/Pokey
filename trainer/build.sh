#!/bin/sh
# Builds the browser engine and the preflop data into trainer/web/data.
set -e
cd "$(dirname "$0")/engine"
cargo build --release --lib --target wasm32-unknown-unknown
cargo build --release --bins
cp target/wasm32-unknown-unknown/release/pokey_engine.wasm ../web/data/engine.wasm
./target/release/prep "${BLUEPRINT:-../../bot/data/blueprint.bin}" ../web/data/preflop.bin
