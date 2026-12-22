//! Compiles a private copy of the fast multiway solver with one reader added, so that its learned
//! later-street play can be checked without touching the solver. FAST_MULTI=path uses another file.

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
    let reader = r#"
impl Multi {
    /// Average play of every row (na * K numbers, by action) at a later-street decision, exactly as
    /// `gain` lets the others play it. None where nothing was learned: `gain` then plays at random.
    pub fn later_play(&self, s: &State, before: &[Card], card: Card) -> Option<Vec<f32>> {
        let m = menu(s);
        let b = self.block(s, key(s, &m), public_class(before, card) as u64, m.n);
        let v = settled(&b);
        let v: Vec<f32> = v[..m.n * K].iter().map(get).collect();
        v.iter().any(|&x| x > 0.0).then_some(v)
    }
}
"#;
    fs::write(Path::new(&env::var("OUT_DIR").unwrap()).join("fast.rs"), format!("{text}\n{class}\n{reader}")).unwrap();
}
