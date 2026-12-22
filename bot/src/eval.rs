//! 5-7 card hand evaluator. A bigger number is a better hand; equal numbers split.

use crate::cards::Card;
use std::sync::LazyLock;

/// Highest rank of a straight in a 13-bit rank mask, plus one (0 = no straight; a wheel gives 4).
static STRAIGHT: LazyLock<[u8; 8192]> = LazyLock::new(|| {
    let mut t = [0; 8192];
    for (m, out) in t.iter_mut().enumerate() {
        let x = (m << 1) | (m >> 12); // bit 0 is the ace playing low
        for top in (4..14).rev() {
            if (x >> (top - 4)) & 31 == 31 {
                *out = top as u8;
                break;
            }
        }
    }
    t
});

/// Bit for a card in the evaluator's layout (16 bits per suit).
#[inline]
pub fn bit(c: Card) -> u64 {
    1u64 << (((c & 3) << 4) + (c >> 2))
}

pub fn mask(cs: &[Card]) -> u64 {
    cs.iter().fold(0, |m, &c| m | bit(c))
}

#[inline]
fn top(mut m: u32, n: u32) -> u32 {
    while m.count_ones() > n {
        m &= m - 1;
    }
    m
}

#[inline]
fn top1(m: u32) -> u32 {
    if m == 0 { 0 } else { 1 << (31 - m.leading_zeros()) }
}

/// Evaluate a card mask made with [`bit`].
#[inline]
pub fn eval(m: u64) -> u32 {
    let a = (m & 0x1fff) as u32;
    let b = ((m >> 16) & 0x1fff) as u32;
    let c = ((m >> 32) & 0x1fff) as u32;
    let d = ((m >> 48) & 0x1fff) as u32;
    let st = &*STRAIGHT;
    let mut fl = 0;
    for s in [a, b, c, d] {
        if s.count_ones() >= 5 {
            fl = s;
        }
    }
    if fl != 0 && st[fl as usize] != 0 {
        return 8 << 26 | st[fl as usize] as u32;
    }
    let any = a | b | c | d;
    let ge2 = (a & b) | (c & d) | ((a | b) & (c | d));
    let ge3 = ((a & b) & (c | d)) | ((c & d) & (a | b));
    if ge3 != 0 {
        let quads = a & b & c & d;
        if quads != 0 {
            return 7 << 26 | quads << 13 | top1(any & !quads);
        }
        let t = top1(ge3);
        let p = top1(ge2 & !t);
        if p != 0 {
            return 6 << 26 | t << 13 | p;
        }
    }
    if fl != 0 {
        return 5 << 26 | top(fl, 5);
    }
    if st[any as usize] != 0 {
        return 4 << 26 | st[any as usize] as u32;
    }
    if ge3 != 0 {
        return 3 << 26 | ge3 << 13 | top(any & !ge3, 2);
    }
    match ge2.count_ones() {
        0 => top(any, 5),
        1 => 1 << 26 | ge2 << 13 | top(any & !ge2, 3),
        _ => {
            let p = top(ge2, 2);
            2 << 26 | p << 13 | top1(any & !p)
        }
    }
}

pub fn category(v: u32) -> &'static str {
    ["high card", "pair", "two pair", "trips", "straight", "flush", "full house", "quads", "straight flush"]
        [(v >> 26) as usize]
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::cards::parse_cards;
    fn e(s: &str) -> u32 {
        eval(mask(&parse_cards(s).unwrap()))
    }
    #[test]
    fn five_card_frequencies() {
        // Known exact counts over all C(52,5) hands.
        let mut n = [0u32; 9];
        for a in 0..52u8 {
            for b in 0..a {
                for c in 0..b {
                    for d in 0..c {
                        let m = bit(a) | bit(b) | bit(c) | bit(d);
                        for x in 0..d {
                            n[(eval(m | bit(x)) >> 26) as usize] += 1;
                        }
                    }
                }
            }
        }
        assert_eq!(n, [1302540, 1098240, 123552, 54912, 10200, 5108, 3744, 624, 40]);
    }
    #[test]
    fn seven_matches_best_five() {
        let mut r = crate::rng::Rng::new(1);
        let mut deck: Vec<u8> = (0..52).collect();
        for _ in 0..100_000 {
            r.partial_shuffle(&mut deck, 7);
            let m: Vec<u64> = deck[..7].iter().map(|&c| bit(c)).collect();
            let all: u64 = m.iter().sum();
            let mut best = 0;
            for i in 0..7 {
                for j in 0..i {
                    best = best.max(eval(all ^ m[i] ^ m[j]));
                }
            }
            assert_eq!(best, eval(all));
        }
    }
    #[test]
    fn ordering() {
        assert!(e("AhKhQhJhTh2c3d") > e("9h8h7h6h5h2c3d"));
        assert!(e("Ah2c3d4s5h9cKd") > e("AhAcAd4s9hTcKd"));
        assert!(e("2h3c4d5s6h9cKd") > e("Ah2c3d4s5h9cKd"));
        assert_eq!(e("AhKcQd7s7hQc2d"), e("AdKsQd7s7hQc3d"));
    }
}
