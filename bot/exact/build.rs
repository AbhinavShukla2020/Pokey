//! Compiles a private copy of the fast multiway solver with one reader added, so that its learned
//! later-street play can be checked without touching the solver. FAST_MULTI=path uses another file.
//! To find out where a gain comes from, FAST_SPLIT=card gives every river card its own play in the copy,
//! FAST_SPLIT=line every betting line, and FAST_SPLIT=card,line both.

use std::{env, fs, path::Path};

fn main() {
    println!("cargo:rerun-if-env-changed=FAST_SPLIT");
    let split = env::var("FAST_SPLIT").unwrap_or_default();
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
    let class = if split.contains("card") { "pub(crate) fn public_class(_: &[Card], c: Card) -> usize { c as usize }" } else { class };
    let text = if split.contains("line") {
        assert_eq!(text.matches("let mut h = key;").count(), 1, "block() changed");
        text.replace("let mut h = key;", "let mut h = s.total.iter().chain(&s.bet).fold(key ^ (s.prev_agg as u64) << 50 ^ (s.agg as u64) << 56, |h, &x| (h ^ x as u64).wrapping_mul(0x9E37_79B9_7F4A_7C15).rotate_left(23));")
    } else {
        text
    };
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
