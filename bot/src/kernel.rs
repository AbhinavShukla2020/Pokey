//! Inner loops of the exact solver, written so that the compiler turns them into vector code both
//! natively and in WebAssembly. Tables hold one row of hands per slot, padded to whole vectors.

use crate::eval::{bit, eval};
use crate::simd::V;
use crate::solver::Hand;

pub(crate) const L: usize = 8;
pub(crate) type F = [f32; L];
pub(crate) const Z: F = [0.0; L];

/// Length of a padded row of `n` hands. Never nothing, even where the board leaves a player no hand.
pub(crate) fn pad(n: usize) -> usize {
    n.max(1).div_ceil(L) * L
}

#[inline(always)]
fn add(a: &mut F, b: &F) {
    (V::of(a) + V::of(b)).to(a);
}
/// Play by regret matching for one vector of hands: the share of each action.
#[inline(always)]
pub(crate) fn matching<const N: usize>(r: [V; N]) -> [V; N] {
    let (zero, one) = (V::all(0.0), V::all(1.0));
    let r = r.map(|r| r.max(zero));
    let sum = r[1..].iter().fold(r[0], |s, &r| s + r);
    let some = sum - V::all(LEAST);
    let k = one.over(some.pick(sum, one));
    let u = some.pick(zero, V::all(1.0 / N as f32));
    r.map(|r| r * k + u)
}

/// Sums below this count as nothing. One over a smaller sum is infinite, and infinity times a zero is no number: the play of
/// that hand would be lost for good, unnoticed. Seen after long solves with locked play, where the averages of hands that no
/// longer arrive fade away.
const LEAST: f32 = f32::MIN_POSITIVE;

/// [`matching`] for plain numbers.
#[inline(always)]
pub(crate) fn play<const N: usize>(r: &[F; N]) -> [F; N] {
    let mut p = [Z; N];
    let s = matching::<N>(std::array::from_fn(|a| V::of(&r[a])));
    (0..N).for_each(|a| s[a].to(&mut p[a]));
    p
}

fn spread_n<const N: usize>(reg: &[f32], avg: Option<&mut [f32]>, n: usize, from: &[f32], to: &mut [f32], w: usize, gam: f32, live: &mut [bool]) {
    match avg {
        Some(avg) => spread_to::<N, true>(reg, avg, n, from, to, w, gam, live),
        None => spread_to::<N, false>(reg, &mut [], n, from, to, w, gam, live),
    }
}

fn spread_to<const N: usize, const AVG: bool>(reg: &[f32], avg: &mut [f32], n: usize, from: &[f32], to: &mut [f32], w: usize, gam: f32, live: &mut [bool]) {
    let gam = V::all(gam);
    let mut any = [V::all(0.0); N];
    for i in (0..n).step_by(L) {
        let s = matching::<N>(std::array::from_fn(|a| V::load(reg, a * n + i)));
        let f = V::load(from, i);
        for a in 0..N {
            let y = s[a] * f;
            any[a] = any[a].or(y);
            if AVG {
                (V::load(avg, a * n + i) * gam + y).store(avg, a * n + i);
            }
            y.store(to, a * w + i);
        }
    }
    for a in 0..N {
        live[a] = any[a].some();
    }
}

/// The other player's decision: share their reach among the actions and add it to their average, if given.
/// `n` hands per row of regrets, `w` per row of reach.
#[allow(clippy::too_many_arguments)]
pub(crate) fn spread(reg: &[f32], avg: Option<&mut [f32]>, n: usize, from: &[f32], to: &mut [f32], w: usize, gam: f32, live: &mut [bool]) {
    match live.len() {
        1 => spread_n::<1>(reg, avg, n, from, to, w, gam, live),
        2 => spread_n::<2>(reg, avg, n, from, to, w, gam, live),
        3 => spread_n::<3>(reg, avg, n, from, to, w, gam, live),
        4 => spread_n::<4>(reg, avg, n, from, to, w, gam, live),
        5 => spread_n::<5>(reg, avg, n, from, to, w, gam, live),
        6 => spread_n::<6>(reg, avg, n, from, to, w, gam, live),
        7 => spread_n::<7>(reg, avg, n, from, to, w, gam, live),
        8 => spread_n::<8>(reg, avg, n, from, to, w, gam, live),
        x => unreachable!("{x} actions"),
    }
}

fn settle_n<const N: usize>(reg: &mut [f32], n: usize, val: &[f32], w: usize, out: &mut [f32], pos: f32, neg: f32) {
    let (pos, neg) = (V::all(pos), V::all(neg));
    for i in (0..n).step_by(L) {
        let r: [V; N] = std::array::from_fn(|a| V::load(reg, a * n + i));
        let s = matching(r);
        let v: [V; N] = std::array::from_fn(|a| V::load(val, a * w + i));
        let mut o = s[0] * v[0];
        for a in 1..N {
            o = o + s[a] * v[a];
        }
        o.store(out, i);
        for a in 0..N {
            (r[a] * r[a].pick(pos, neg) + v[a] - o).store(reg, a * n + i);
        }
    }
}

/// Our own decision: its value from those of the actions, and the new regrets.
#[allow(clippy::too_many_arguments)]
pub(crate) fn settle(na: usize, reg: &mut [f32], n: usize, val: &[f32], w: usize, out: &mut [f32], pos: f32, neg: f32) {
    match na {
        1 => settle_n::<1>(reg, n, val, w, out, pos, neg),
        2 => settle_n::<2>(reg, n, val, w, out, pos, neg),
        3 => settle_n::<3>(reg, n, val, w, out, pos, neg),
        4 => settle_n::<4>(reg, n, val, w, out, pos, neg),
        5 => settle_n::<5>(reg, n, val, w, out, pos, neg),
        6 => settle_n::<6>(reg, n, val, w, out, pos, neg),
        7 => settle_n::<7>(reg, n, val, w, out, pos, neg),
        8 => settle_n::<8>(reg, n, val, w, out, pos, neg),
        x => unreachable!("{x} actions"),
    }
}

fn weigh_n<const N: usize>(avg: &[f32], n: usize, val: &[f32], w: usize, out: &mut [f32]) {
    for i in (0..n).step_by(L) {
        let s = matching::<N>(std::array::from_fn(|a| V::load(avg, a * n + i)));
        let mut o = s[0] * V::load(val, i);
        for a in 1..N {
            o = o + s[a] * V::load(val, a * w + i);
        }
        o.store(out, i);
    }
}

/// The value of our own decision when we play our average.
pub(crate) fn weigh(na: usize, avg: &[f32], n: usize, val: &[f32], w: usize, out: &mut [f32]) {
    match na {
        1 => weigh_n::<1>(avg, n, val, w, out),
        2 => weigh_n::<2>(avg, n, val, w, out),
        3 => weigh_n::<3>(avg, n, val, w, out),
        4 => weigh_n::<4>(avg, n, val, w, out),
        5 => weigh_n::<5>(avg, n, val, w, out),
        6 => weigh_n::<6>(avg, n, val, w, out),
        7 => weigh_n::<7>(avg, n, val, w, out),
        8 => weigh_n::<8>(avg, n, val, w, out),
        x => unreachable!("{x} actions"),
    }
}

/// The most actions [`spread`] and [`settle`] handle.
pub(crate) const MOST: usize = 8;

/// A complete board: the hands it leaves possible, weakest first.
pub(crate) struct Board {
    pub ord: [Vec<u16>; 2],
    pub cards: [Vec<[u8; 2]>; 2],
    /// Where the same two cards sit in the other list, or one past its end.
    own: [Vec<u16>; 2],
    /// Hands of equal strength: end of the group, opposing hands beaten, and beaten or tied.
    pub ties: [Vec<[u16; 3]>; 2],
}

impl Board {
    pub fn new(hands: &[Vec<Hand>; 2], same: &[Vec<u16>; 2], board: u64) -> Board {
        let list = [0, 1].map(|p| {
            let mut v: Vec<(u32, u16)> = hands[p]
                .iter()
                .enumerate()
                .filter(|(_, h)| board & (bit(h.a) | bit(h.b)) == 0)
                .map(|(i, h)| (eval(board | bit(h.a) | bit(h.b)), i as u16))
                .collect();
            v.sort_unstable();
            v
        });
        let place = [0, 1].map(|p: usize| {
            let mut t = vec![list[p].len() as u16; hands[p].len()];
            list[p].iter().enumerate().for_each(|(j, x)| t[x.1 as usize] = j as u16);
            t
        });
        let ties = [0, 1].map(|p: usize| {
            let (me, foe) = (&list[p], &list[1 - p]);
            let (mut i, mut j, mut k) = (0, 0, 0);
            let mut out = vec![];
            while i < me.len() {
                let s = me[i].0;
                while i < me.len() && me[i].0 == s {
                    i += 1;
                }
                while j < foe.len() && foe[j].0 < s {
                    j += 1;
                }
                k = k.max(j);
                while k < foe.len() && foe[k].0 == s {
                    k += 1;
                }
                out.push([i as u16, j as u16, k as u16]);
            }
            out
        });
        Board {
            ord: [0, 1].map(|p| list[p].iter().map(|x| x.1).collect()),
            cards: [0, 1].map(|p| list[p].iter().map(|x| [hands[p][x.1 as usize].a, hands[p][x.1 as usize].b]).collect()),
            own: [0, 1].map(|p: usize| {
                let none = list[1 - p].len() as u16;
                list[p].iter().map(|x| same[p][x.1 as usize]).map(|j| if j == u16::MAX { none } else { place[1 - p][j as usize] }).collect()
            }),
            ties,
        }
    }

    /// Every hand in the order given, for endings without a showdown on streets with cards to come.
    pub fn plain(hands: &[Vec<Hand>; 2], same: &[Vec<u16>; 2]) -> Board {
        Board {
            ord: [0, 1].map(|p: usize| (0..hands[p].len() as u16).collect()),
            cards: [0, 1].map(|p: usize| hands[p].iter().map(|h| [h.a, h.b]).collect()),
            own: [0, 1].map(|p: usize| same[p].iter().map(|&j| if j == u16::MAX { hands[1 - p].len() as u16 } else { j }).collect()),
            ties: Default::default(),
        }
    }

    /// Hands possible for each player.
    pub fn n(&self) -> [usize; 2] {
        [self.ord[0].len(), self.ord[1].len()]
    }

    /// For each hand of `p`, over the opponent's reach `x` (with one empty row at the end): the weight
    /// that allows our cards (`all`), and the weight beaten plus the weight beaten or tied (`won`).
    pub fn price(&self, p: usize, x: &[F], show: bool, won: &mut [F], all: &mut [F]) {
        let (me, foe, own) = (&self.cards[p][..], &self.cards[1 - p][..], &self.own[p][..]);
        let (n, m) = (me.len(), foe.len());
        let x = &x[..m + 1];
        let own = &own[..n];
        let mut z = Z;
        let mut by = [Z; 64]; // so that no bounds need checking
        #[inline(always)]
        fn deal(z: &mut F, by: &mut [F; 64], c: &[u8; 2], x: &F) {
            add(z, x);
            add(&mut by[c[0] as usize & 63], x);
            add(&mut by[c[1] as usize & 63], x);
        }
        let mut j = 0;
        if show {
            let won = &mut won[..n];
            let mut i = 0;
            for &[end, lo, hi] in &self.ties[p] {
                let (end, lo, hi) = (end as usize, lo as usize, hi as usize);
                while j < lo {
                    deal(&mut z, &mut by, &foe[j], &x[j]);
                    j += 1;
                }
                let two = if lo == hi { 2.0 } else { 1.0 };
                for i in i..end {
                    let (u, v) = (&by[me[i][0] as usize & 63], &by[me[i][1] as usize & 63]);
                    (V::all(two) * (V::of(&z) - V::of(u) - V::of(v))).to(&mut won[i]);
                }
                if lo < hi {
                    while j < hi {
                        deal(&mut z, &mut by, &foe[j], &x[j]);
                        j += 1;
                    }
                    for i in i..end {
                        // The identical hand ties with us and was taken out twice, once for each card.
                        let (u, v, o) = (&by[me[i][0] as usize & 63], &by[me[i][1] as usize & 63], &x[own[i] as usize]);
                        (V::of(&won[i]) + (V::of(&z) - V::of(u) - V::of(v) + V::of(o))).to(&mut won[i]);
                    }
                }
                i = end;
            }
        }
        while j < m {
            deal(&mut z, &mut by, &foe[j], &x[j]);
            j += 1;
        }
        let all = &mut all[..n];
        for i in 0..n {
            let (u, v, o) = (&by[me[i][0] as usize & 63], &by[me[i][1] as usize & 63], &x[own[i] as usize]);
            (V::of(&z) - V::of(u) - V::of(v) + V::of(o)).to(&mut all[i]);
        }
    }
}

type Q = [f32; 4];

/// Turn rows into columns. The compiler does not find the shuffles for this by itself.
#[inline(always)]
pub(crate) fn turn(r: [Q; 4]) -> [Q; 4] {
    #[cfg(target_arch = "aarch64")]
    // Safety: every aarch64 processor has these instructions, and the types are plain numbers.
    unsafe {
        use std::arch::aarch64::*;
        use std::mem::transmute as t;
        let [a, b, c, d]: [float32x4_t; 4] = t(r);
        let (e, f) = (t::<_, float64x2_t>(vtrn1q_f32(a, b)), t::<_, float64x2_t>(vtrn2q_f32(a, b)));
        let (g, h) = (t::<_, float64x2_t>(vtrn1q_f32(c, d)), t::<_, float64x2_t>(vtrn2q_f32(c, d)));
        t([vtrn1q_f64(e, g), vtrn1q_f64(f, h), vtrn2q_f64(e, g), vtrn2q_f64(f, h)])
    }
    #[cfg(all(target_arch = "wasm32", target_feature = "simd128"))]
    // Safety: plain numbers of the same size.
    unsafe {
        use std::arch::wasm32::*;
        use std::mem::transmute as t;
        let [a, b, c, d]: [v128; 4] = t(r);
        let (e, f) = (i32x4_shuffle::<0, 4, 1, 5>(a, b), i32x4_shuffle::<2, 6, 3, 7>(a, b));
        let (g, h) = (i32x4_shuffle::<0, 4, 1, 5>(c, d), i32x4_shuffle::<2, 6, 3, 7>(c, d));
        t([i64x2_shuffle::<0, 2>(e, g), i64x2_shuffle::<1, 3>(e, g), i64x2_shuffle::<0, 2>(f, h), i64x2_shuffle::<1, 3>(f, h)])
    }
    #[cfg(not(any(target_arch = "aarch64", all(target_arch = "wasm32", target_feature = "simd128"))))]
    std::array::from_fn(|k| std::array::from_fn(|l| r[l][k]))
}

/// Rows of the table that start at `at`, side by side in lanes. `n` is a padded length.
pub(crate) fn gather(tab: &[f32], at: &[usize; L], n: usize, x: &mut [F]) {
    let s: [&[Q]; L] = at.map(|i| &tab[i..i + n].as_chunks().0[..n / 4]);
    let x = &mut x.as_chunks_mut::<4>().0[..n / 4];
    for i in 0..n / 4 {
        let lo = turn(std::array::from_fn(|l| s[l][i]));
        let hi = turn(std::array::from_fn(|l| s[4 + l][i]));
        for k in 0..4 {
            x[i][k][..4].copy_from_slice(&lo[k]);
            x[i][k][4..].copy_from_slice(&hi[k]);
        }
    }
}

/// The reverse: write `a * won + b * all` of each lane to the row starting at `at`.
#[allow(clippy::too_many_arguments)]
pub(crate) fn scatter(tab: &mut [f32], at: &[usize; L], n: usize, show: bool, won: &[F], all: &[F], a: &F, b: &F) {
    let s: [&mut [Q]; L] = tab.get_disjoint_mut(at.map(|i| i..i + n)).unwrap().map(|r| &mut r.as_chunks_mut().0[..n / 4]);
    let (won, all) = (&won.as_chunks::<4>().0[..n / 4], &all.as_chunks::<4>().0[..n / 4]);
    for i in 0..n / 4 {
        let mut y = all[i];
        for k in 0..4 {
            for l in 0..L {
                y[k][l] *= b[l];
            }
        }
        if show {
            for k in 0..4 {
                for l in 0..L {
                    y[k][l] += won[i][k][l] * a[l];
                }
            }
        }
        // Spelled out: `map` over arrays of arrays is not always inlined, and this is the busiest spot.
        let (mut lo, mut hi) = ([[0.0; 4]; 4], [[0.0; 4]; 4]);
        for k in 0..4 {
            lo[k].copy_from_slice(&y[k][..4]);
            hi[k].copy_from_slice(&y[k][4..]);
        }
        let (lo, hi) = (turn(lo), turn(hi));
        for l in 0..4 {
            s[l][i] = lo[l];
            s[l + 4][i] = hi[l];
        }
    }
}

/// Write up to eight lanes to rows of any length.
pub(crate) fn spill(x: &[F], tab: &mut [f32], at: &[usize]) {
    for i in (0..x.len()).step_by(4) {
        if i + 4 <= x.len() {
            for h in (0..at.len()).step_by(4) {
                let y = turn(std::array::from_fn(|k| std::array::from_fn(|l| x[i + k][h + l])));
                for (y, &a) in y.iter().zip(&at[h..]) {
                    tab[a + i..][..4].copy_from_slice(y);
                }
            }
        } else {
            for (l, &a) in at.iter().enumerate() {
                for k in i..x.len() {
                    tab[a + k] = x[k][l];
                }
            }
        }
    }
}

/// Up to eight rows of any length side by side, zeros in the lanes left over.
pub(crate) fn line_up(tab: &[f32], at: &[usize], x: &mut [F]) {
    let n = x.len();
    for i in (0..n).step_by(4) {
        if i + 4 <= n {
            for h in [0, 4] {
                let y = turn(std::array::from_fn(|l| at.get(h + l).map_or([0.0; 4], |&a| tab[a + i..][..4].try_into().unwrap())));
                for k in 0..4 {
                    x[i + k][h..h + 4].copy_from_slice(&y[k]);
                }
            }
        } else {
            for k in i..n {
                x[k] = std::array::from_fn(|l| at.get(l).map_or(0.0, |&a| tab[a + k]));
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn fading_numbers_stay_numbers() {
        for x in [0.0, f32::from_bits(1), 1e-40, 2.9e-39, f32::MIN_POSITIVE, 1e-30, 1.0, 1e30] {
            let p = play(&[[x; L], Z, [-1.0; L]]);
            for l in 0..L {
                let sum = p[0][l] + p[1][l] + p[2][l];
                assert!(p.iter().all(|a| (0.0..=1.0).contains(&a[l])) && (sum - 1.0).abs() < 1e-5, "{x:e}: {:?}", p.map(|a| a[l]));
            }
        }
    }
}
