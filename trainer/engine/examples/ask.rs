//! The engine outside the browser: a request to a line, an answer to a line. For test/core/native.mjs, which holds it against the wasm.
use pokey_engine::Engine;
use std::io::{stdin, BufRead};

fn main() {
    let mut e = Engine::default();
    for l in stdin().lock().lines() {
        println!("{}", e.call(&l.unwrap()));
    }
}
