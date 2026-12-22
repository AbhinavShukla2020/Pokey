//! Writes a copy of the bot's multiway solver with `src/multi_values.rs` added inside it: the module `multi` of
//! this package. The trainer needs the value of every action, which the solver itself does not give out, and in a
//! browser it has to keep to less memory. Nothing else differs, so what is measured for one holds for the other.

use std::{env, fs, path::Path};

fn main() {
    let here = env::var("CARGO_MANIFEST_DIR").unwrap();
    let solver = Path::new(&here).join("../../bot/src/multi.rs");
    let extra = Path::new(&here).join("src/multi_values.rs");
    println!("cargo:rerun-if-changed=build.rs");
    println!("cargo:rerun-if-changed={}", solver.display());
    println!("cargo:rerun-if-changed={}", extra.display());
    println!("cargo:rerun-if-changed={}", Path::new(&here).join("../../bot/src/flop.rs").display());
    let text = fs::read_to_string(&solver).unwrap();
    let text = text.split("#[cfg(test)]\nmod tests").next().unwrap();
    // `public_class` is private to the bot, so its text comes along.
    let flop = fs::read_to_string(Path::new(&here).join("../../bot/src/flop.rs")).unwrap();
    let at = flop.find("pub(crate) fn public_class").expect("public_class moved");
    let class = &flop[at..at + flop[at..].find("\n}\n").unwrap() + 3];
    let mut body: String = text.lines().filter(|l| !l.starts_with("//!") && *l != "use crate::flop::public_class;").map(|l| format!("{l}\n")).collect();
    body = body.replace("use crate::", "use pokey_bot::");
    // A phone gives a page a few hundred megabytes.
    for (name, all, web) in [("MAX_HELD", "250_000_000", "40_000_000"), ("MAX_NODES", "8000", "2000")] {
        let line = format!("const {name}: usize = {all};");
        assert_eq!(body.matches(&line).count(), 1, "{name} changed in multi.rs");
        body = body.replace(&line, &format!("const {name}: usize = if cfg!(target_arch = \"wasm32\") {{ {web} }} else {{ {all} }};"));
    }
    fs::write(Path::new(&env::var("OUT_DIR").unwrap()).join("multi.rs"), format!("{body}\n{class}\n{}", fs::read_to_string(&extra).unwrap())).unwrap();
}
