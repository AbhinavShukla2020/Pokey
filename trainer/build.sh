#!/bin/sh
# Builds the browser engine and the preflop data into trainer/web/data.
set -e
cd "$(dirname "$0")/engine"
# Keep this computer's folder names out of the published file.
root="$(cd ../.. && pwd)"
cargo build --release --lib --target wasm32-unknown-unknown \
  --config "target.wasm32-unknown-unknown.rustflags=[\"--remap-path-prefix=$root=pokey\",\"--remap-path-prefix=${CARGO_HOME:-$HOME/.cargo}=cargo\"]"
cargo build --release --bins
cp target/wasm32-unknown-unknown/release/pokey_engine.wasm ../web/data/engine.wasm
./target/release/prep "${BLUEPRINT:-../../bot/data/blueprint.bin}" ../web/data/preflop.bin
