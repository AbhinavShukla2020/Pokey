//! Compiles a private copy of the fast multiway solver, so that two versions can be compared. FAST_MULTI=path uses another file.

use std::{env, fs, path::Path};

fn main() {
    let src = Path::new(&env::var("CARGO_MANIFEST_DIR").unwrap()).join("../src");
    println!("cargo:rerun-if-env-changed=FAST_MULTI");
    let multi = env::var("FAST_MULTI").map_or(src.join("multi.rs"), |x| x.into());
    let flop = src.join("flop.rs");
    for f in [&multi, &flop] {
        println!("cargo:rerun-if-changed={}", f.display());
    }
    let text = fs::read_to_string(&multi).unwrap();
    let text = text.split("#[cfg(test)]\nmod tests").next().unwrap();
    let text: String = text.lines().filter(|l| !l.starts_with("//!") && *l != "use crate::flop::public_class;").map(|l| format!("{l}\n")).collect();
    let flop = fs::read_to_string(&flop).unwrap();
    let at = flop.find("pub(crate) fn public_class").expect("public_class moved");
    let class = &flop[at..at + flop[at..].find("\n}\n").unwrap() + 3];
    fs::write(Path::new(&env::var("OUT_DIR").unwrap()).join("fast.rs"), format!("{text}\n{class}")).unwrap();
}
