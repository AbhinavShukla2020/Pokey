//! Compiles a private copy of the fast multiway solver with a reader of its
//! later-street play where it has none, so that the play can be checked without touching the solver. FAST_MULTI=path uses another file.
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
    // FAST_SPLIT=rank: by the rank of the card, and apart where it is at least the third of its suit.
    let class = if split.contains("rank") { "pub(crate) fn public_class(b: &[Card], c: Card) -> usize { rank(c) as usize + 13 * (b.iter().filter(|&&x| suit(x) == suit(c)).count() >= 2) as usize }" } else { class };
    let text = if split.contains("line") {
        assert_eq!(text.matches("let mut h = key;").count(), 1, "block() changed");
        text.replace("let mut h = key;", "let mut h = s.total.iter().chain(&s.bet).fold(key ^ (s.prev_agg as u64) << 50 ^ (s.agg as u64) << 56, |h, &x| (h ^ x as u64).wrapping_mul(0x9E37_79B9_7F4A_7C15).rotate_left(23));")
    } else {
        text
    };
    // With a play for every card a group has added up one card, with one for every rank about three, and not a dozen when hands are told apart.
    let text = if split.contains("card") || split.contains("rank") {
        assert_eq!(text.matches("HEAD_START / (12.0 * held[b])").count(), 1, "split() changed");
        text.replace("HEAD_START / (12.0 * held[b])", if split.contains("card") { "HEAD_START / held[b]" } else { "HEAD_START / (3.0 * held[b])" })
    } else {
        text
    };
    // The trainer's prices of actions, to hold them against exact ones. FAST_HELD=40000000 keeps to a browser's memory.
    println!("cargo:rerun-if-env-changed=FAST_HELD");
    let text = match env::var("FAST_HELD") {
        Ok(n) => {
            let old = "const MAX_HELD: usize = 250_000_000;";
            assert_eq!(text.matches(old).count(), 1, "MAX_HELD changed");
            text.replace(old, &format!("const MAX_HELD: usize = {n};"))
        }
        _ => text,
    };
    // Ends every lock, for solves that begin from a fixed play: what was locked keeps a head start, as if each play had been better by a tenth of
    // the pot in all rounds so far, as far as it was made.
    let text = format!("{text}\n{}", r#"
impl Multi {
    /// Numbers held for the river, of four bytes: of groups, and of single hands on single cards.
    pub fn numbers(&self) -> [usize; 2] {
        let mut n = [0; 2];
        self.later.iter().for_each(|m| m.read().unwrap().values().for_each(|b| n[b.sharp as usize] += b.v.len()));
        n
    }
    pub fn unlock(&mut self) {
        let t = self.iterations() as f32;
        let ahead = 0.1 * self.base.pot() as f32 * t * t / 2.0;
        for n in &mut self.nodes {
            if let Some(l) = n.lock.take() {
                l.iter().enumerate().for_each(|(i, x)| self.regret[n.at + i].store((x * ahead).to_bits(), Relaxed));
            }
        }
    }
}
"#);
    let values = src.join("../../trainer/engine/src/multi_values.rs");
    println!("cargo:rerun-if-changed={}", values.display());
    let text = format!("{text}\n{}", fs::read_to_string(&values).unwrap());
    // Newer versions can be read as they are.
    let reader = if text.contains("pub fn later_play") { "" } else { r#"
impl Multi {
    /// Average play at a decision on a later street after `cards`, by action and then by hand of the
    /// player to act, exactly as `gain` lets the others play it.
    pub fn later_play(&self, bk: &Buckets, s: &State, cards: &[Card]) -> Vec<f32> {
        let m = menu(s);
        let mut board = self.board.clone();
        board.extend_from_slice(cards);
        let last = board.len() - 1;
        let b = settled(&self.block(s, key(s, &m), public_class(&board[..last], board[last]) as u64, m.n));
        let row = bk.row(&board);
        let hands = &self.hands[s.to_act as usize];
        let mut out = vec![0.0; m.n * hands.len()];
        let mut sig = [0.0; 16];
        for (i, h) in hands.iter().enumerate() {
            let at = row.get(COMBOS[h.combo].0, COMBOS[h.combo].1);
            // Hands that clash with the board have no bucket.
            Self::matched(&b, K, m.n, if at < K { at } else { 0 }, &mut sig);
            (0..m.n).for_each(|a| out[a * hands.len() + i] = sig[a]);
        }
        out
    }
}
"# };
    fs::write(Path::new(&env::var("OUT_DIR").unwrap()).join("fast.rs"), format!("{text}\n{class}\n{reader}")).unwrap();
}
