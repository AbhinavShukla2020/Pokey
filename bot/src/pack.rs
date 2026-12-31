//! The exact solver's tables in 16-bit whole numbers, half the size of `f32`.
//!
//! Regrets are signed and have one scale per row (an action at a decision, all hands), set afresh
//! each time the row is written so that its largest entry uses the full width. Averages are unsigned
//! and share one scale per decision that follows the weight given to it: no entry can outgrow that sum,
//! so they are written in one go.
//!
//! What falls between two whole numbers is rounded up or down in proportion to where it lies, by a fixed
//! sequence. Always rounding to the nearest would leave small averages stuck, as each round takes less
//! than half a unit off them, and lose small regrets however often they are added.

use crate::kernel::{matching, L};
use crate::simd::V;

/// Scales of a row: of its regrets, and (in the first row of a decision) of the decision's averages.
pub(crate) type Scale = [f32; 2];

/// Adding this leaves a small number rounded to whole in the low bits, below zero as two's complement.
const MAGIC: f32 = 12_582_912.0;
/// Largest entries aimed for; what is left over allows for rounding.
const TOP: f32 = 32_760.0;
const TOP_AVG: f32 = 65_000.0;
/// Rows with nothing larger than this are as good as empty. Keeps the scales away from infinity.
const LEAST: f32 = 1e-28;

/// Thresholds for rounding, evenly spread over -0.5..0.5: multiples of the golden ratio, so that
/// neighbours are far apart. The first few come again at the end.
static EVEN: [f32; SPREAD + L] = {
    let mut t = [0.0; SPREAD + L];
    let mut i = 0;
    while i < SPREAD + L {
        let x = ((i % SPREAD) as u32).wrapping_mul(0x9E37_79B9);
        t[i] = (x as i32) as f32 * (0.499_99 / 2_147_483_648.0);
        i += 1;
    }
    t
};
const SPREAD: usize = 1024;

/// Takes thresholds from a different place each round.
struct Dither(usize);

impl Dither {
    fn new(seed: u32) -> Dither {
        Dither((seed.wrapping_mul(0x9E37_79B9) >> 16) as usize)
    }
    #[inline(always)]
    fn next(&mut self) -> V {
        let i = self.0 % SPREAD;
        self.0 += L;
        // Safety: the table goes on for one vector after the last place to start from.
        unsafe { V::load_at(&EVEN, i) }
    }
}

/// Scale for a row whose largest entry is `top`, and what to multiply entries by.
#[inline(always)]
fn scale(top: f32, full: f32) -> (f32, f32) {
    if top > LEAST { (top / full, full / top) } else { (0.0, 0.0) }
}

fn spread_n<const N: usize>(reg: &[i16], avg: &mut [u16], k: &mut [Scale], n: usize, from: &[f32], to: &mut [f32], w: usize, gam: f32, live: &mut [bool], seed: u32) {
    assert!(n % L == 0 && reg.len() >= N * n && avg.len() >= N * n && from.len() >= n && n <= w && to.len() >= N * w);
    let mut dither = Dither::new(seed);
    let mut any = [V::all(0.0); N];
    // Safety: every place below is at most N rows of `n` or `w` along, which the line above has made sure of.
    unsafe {
        let most = (0..n).step_by(L).fold(V::all(0.0), |m, i| m.max(V::load_at(from, i))).top();
        let old = k[0][1] * gam;
        let (new, inv) = scale(old * TOP_AVG + most, TOP_AVG);
        k[0][1] = new;
        let ks: [V; N] = std::array::from_fn(|a| V::all(k[a][0]));
        let (keep, inv, magic) = (V::all(old * inv), V::all(inv), V::all(MAGIC));
        for i in (0..n).step_by(L) {
            let s = matching::<N>(std::array::from_fn(|a| V::signed_at(reg, a * n + i) * ks[a]));
            let f = V::load_at(from, i);
            for a in 0..N {
                let y = s[a] * f;
                any[a] = any[a].or(y);
                y.store_at(to, a * w + i);
                let g = V::unsigned_at(avg, a * n + i) * keep + y * inv;
                (g + dither.next() + magic).low_bits_at(avg, a * n + i);
            }
        }
    }
    for a in 0..N {
        live[a] = any[a].some();
    }
}

fn settle_n<const N: usize>(reg: &mut [i16], k: &mut [Scale], n: usize, val: &[f32], w: usize, out: &mut [f32], pos: f32, neg: f32, tmp: &mut [f32], seed: u32) {
    assert!(n % L == 0 && reg.len() >= N * n && tmp.len() >= N * n && out.len() >= n && n <= w && val.len() >= N * w);
    let ks: [V; N] = std::array::from_fn(|a| V::all(k[a][0]));
    let (pos, neg) = (V::all(pos), V::all(neg));
    let mut top = [V::all(0.0); N];
    for i in (0..n).step_by(L) {
        // Safety: every place is at most N rows of `n` or `w` along, which the first line has made sure of.
        unsafe {
            let r: [V; N] = std::array::from_fn(|a| V::signed_at(reg, a * n + i) * ks[a]);
            let s = matching(r);
            let v: [V; N] = std::array::from_fn(|a| V::load_at(val, a * w + i));
            let mut o = s[0] * v[0];
            for a in 1..N {
                o = o + s[a] * v[a];
            }
            o.store_at(out, i);
            for a in 0..N {
                let x = r[a] * r[a].pick(pos, neg) + v[a] - o;
                top[a] = top[a].max(x.abs());
                x.store_at(tmp, a * n + i);
            }
        }
    }
    let mut dither = Dither::new(seed);
    for a in 0..N {
        k[a][0] = shrink(&tmp[a * n..][..n], &mut reg[a * n..][..n], top[a].top(), &mut dither);
    }
}

#[inline(always)]
fn as_unsigned(x: &mut [i16]) -> &mut [u16] {
    // Safety: the two types have the same size and alignment, and any bits are fine for both.
    unsafe { std::slice::from_raw_parts_mut(x.as_mut_ptr() as *mut u16, x.len()) }
}

/// Write a row of regrets, of which `top` is the largest; returns its scale.
#[inline(always)]
fn shrink(from: &[f32], to: &mut [i16], top: f32, dither: &mut Dither) -> f32 {
    let (new, inv) = scale(top, TOP);
    let (inv, magic) = (V::all(inv), V::all(MAGIC));
    // The same bits, read as signed or not.
    let to = as_unsigned(to);
    assert!(from.len() % L == 0 && from.len() == to.len());
    for i in (0..from.len()).step_by(L) {
        // Safety: both are whole vectors long, and equally so.
        unsafe { (V::load_at(from, i) * inv + dither.next() + magic).low_bits_at(to, i) };
    }
    new
}

/// [`crate::kernel::spread`] on packed tables. `k` holds the scales of the decision's rows.
#[allow(clippy::too_many_arguments)]
pub(crate) fn spread(reg: &[i16], avg: &mut [u16], k: &mut [Scale], n: usize, from: &[f32], to: &mut [f32], w: usize, gam: f32, live: &mut [bool], seed: u32) {
    match live.len() {
        1 => spread_n::<1>(reg, avg, k, n, from, to, w, gam, live, seed),
        2 => spread_n::<2>(reg, avg, k, n, from, to, w, gam, live, seed),
        3 => spread_n::<3>(reg, avg, k, n, from, to, w, gam, live, seed),
        4 => spread_n::<4>(reg, avg, k, n, from, to, w, gam, live, seed),
        5 => spread_n::<5>(reg, avg, k, n, from, to, w, gam, live, seed),
        6 => spread_n::<6>(reg, avg, k, n, from, to, w, gam, live, seed),
        7 => spread_n::<7>(reg, avg, k, n, from, to, w, gam, live, seed),
        8 => spread_n::<8>(reg, avg, k, n, from, to, w, gam, live, seed),
        x => unreachable!("{x} actions"),
    }
}

/// [`crate::kernel::settle`] on packed tables, with room in `tmp` for the decision's rows.
#[allow(clippy::too_many_arguments)]
pub(crate) fn settle(na: usize, reg: &mut [i16], k: &mut [Scale], n: usize, val: &[f32], w: usize, out: &mut [f32], pos: f32, neg: f32, tmp: &mut [f32], seed: u32) {
    match na {
        1 => settle_n::<1>(reg, k, n, val, w, out, pos, neg, tmp, seed),
        2 => settle_n::<2>(reg, k, n, val, w, out, pos, neg, tmp, seed),
        3 => settle_n::<3>(reg, k, n, val, w, out, pos, neg, tmp, seed),
        4 => settle_n::<4>(reg, k, n, val, w, out, pos, neg, tmp, seed),
        5 => settle_n::<5>(reg, k, n, val, w, out, pos, neg, tmp, seed),
        6 => settle_n::<6>(reg, k, n, val, w, out, pos, neg, tmp, seed),
        7 => settle_n::<7>(reg, k, n, val, w, out, pos, neg, tmp, seed),
        8 => settle_n::<8>(reg, k, n, val, w, out, pos, neg, tmp, seed),
        x => unreachable!("{x} actions"),
    }
}

/// All regrets of a decision, for the paths that are not worth a loop of their own.
pub(crate) fn regrets(reg: &[i16], k: &[Scale], n: usize) -> Vec<f32> {
    reg.chunks_exact(n).zip(k).flat_map(|(r, k)| r.iter().map(|&x| x as f32 * k[0])).collect()
}

pub(crate) fn set_regrets(from: &[f32], reg: &mut [i16], k: &mut [Scale], n: usize, seed: u32) {
    let mut dither = Dither::new(seed);
    for ((x, r), k) in from.chunks_exact(n).zip(reg.chunks_exact_mut(n)).zip(k) {
        k[0] = shrink(x, r, x.iter().fold(0.0, |m, x| x.abs().max(m)), &mut dither);
    }
}

/// Decay the averages of a decision by `gam` and add `sig` weighted by `reach`.
pub(crate) fn add_averages(sig: &[f32], reach: &[f32], avg: &mut [u16], k: &mut [Scale], gam: f32, seed: u32) {
    let n = reach.len();
    let old = k[0][1] * gam;
    let (new, inv) = scale(old * TOP_AVG + reach.iter().copied().fold(0.0, f32::max), TOP_AVG);
    k[0][1] = new;
    let mut dither = Dither::new(seed);
    let (keep, inv, magic) = (V::all(old * inv), V::all(inv), V::all(MAGIC));
    assert!(n % L == 0 && sig.len() == avg.len());
    for (s, g) in sig.chunks_exact(n).zip(avg.chunks_exact_mut(n)) {
        for i in (0..n).step_by(L) {
            // Safety: all three are rows of `n`, a multiple of the vector's length.
            unsafe {
                let y = V::unsigned_at(g, i) * keep + V::load_at(s, i) * V::load_at(reach, i) * inv;
                (y + dither.next() + magic).low_bits_at(g, i);
            }
        }
    }
}

/// The packed numbers of one decision.
pub(crate) struct Packed<'a> {
    pub reg: &'a [i16],
    pub avg: &'a [u16],
    pub k: &'a [Scale],
}

/// Hands whose averages add up to less than this many units got here some ten thousandths as often as the
/// likeliest hand, too rarely for 16 bits to say how they were played. Their latest play, from the
/// regrets, which do not depend on how often a hand gets here, is the better answer.
const FAINT: f32 = 128.0;

impl Packed<'_> {
    /// Average play for the vector of hands from `i` on, with `n` hands to a row.
    #[inline(always)]
    fn at<const N: usize>(&self, n: usize, i: usize) -> [V; N] {
        assert!(self.avg.len() >= N * n && self.reg.len() >= N * n && i + L <= n);
        // All averages of a decision have the same scale, which cancels out.
        // Safety: the first line has made sure that N rows of `n` are there.
        let r: [V; N] = std::array::from_fn(|a| unsafe { V::unsigned_at(self.avg, a * n + i) });
        let sum = r[1..].iter().fold(r[0], |s, &r| s + r);
        let (p, faint) = (matching(r), V::all(FAINT) - sum);
        if !faint.max(V::all(0.0)).some() {
            return p;
        }
        let q = matching::<N>(std::array::from_fn(|a| unsafe { V::signed_at(self.reg, a * n + i) } * V::all(self.k[a][0])));
        std::array::from_fn(|a| faint.pick(q[a], p[a]))
    }

    /// One row per action, to be scaled so that each hand adds up to one.
    pub fn averages(&self, n: usize) -> Vec<f32> {
        let mut out: Vec<f32> = self.avg.iter().map(|&x| x as f32).collect();
        for i in 0..n {
            if (i..out.len()).step_by(n).map(|j| out[j]).sum::<f32>() < FAINT {
                (i..out.len()).step_by(n).for_each(|j| out[j] = self.reg[j] as f32 * self.k[j / n][0]);
            }
        }
        out
    }
}

fn follow_n<const N: usize>(avg: &Packed, n: usize, from: &[f32], to: &mut [f32], w: usize, live: &mut [bool]) {
    let mut any = [V::all(0.0); N];
    for i in (0..n).step_by(L) {
        let s = avg.at::<N>(n, i);
        let f = V::load(from, i);
        for a in 0..N {
            let y = s[a] * f;
            any[a] = any[a].or(y);
            y.store(to, a * w + i);
        }
    }
    for a in 0..N {
        live[a] = any[a].some();
    }
}

fn weigh_n<const N: usize>(avg: &Packed, n: usize, val: &[f32], w: usize, out: &mut [f32]) {
    for i in (0..n).step_by(L) {
        let s = avg.at::<N>(n, i);
        let mut o = s[0] * V::load(val, i);
        for a in 1..N {
            o = o + s[a] * V::load(val, a * w + i);
        }
        o.store(out, i);
    }
}

/// Share reach among the actions by the average strategy.
pub(crate) fn follow(avg: &Packed, n: usize, from: &[f32], to: &mut [f32], w: usize, live: &mut [bool]) {
    match live.len() {
        1 => follow_n::<1>(avg, n, from, to, w, live),
        2 => follow_n::<2>(avg, n, from, to, w, live),
        3 => follow_n::<3>(avg, n, from, to, w, live),
        4 => follow_n::<4>(avg, n, from, to, w, live),
        5 => follow_n::<5>(avg, n, from, to, w, live),
        6 => follow_n::<6>(avg, n, from, to, w, live),
        7 => follow_n::<7>(avg, n, from, to, w, live),
        8 => follow_n::<8>(avg, n, from, to, w, live),
        x => unreachable!("{x} actions"),
    }
}

/// Value of a decision under the average strategy.
pub(crate) fn weigh(na: usize, avg: &Packed, n: usize, val: &[f32], w: usize, out: &mut [f32]) {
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

#[cfg(test)]
mod tests {
    use super::*;

    /// Repeated small additions and decay must come out right on average, not get stuck or lost.
    #[test]
    fn small_numbers_add_up() {
        let n = 64;
        let (mut avg, mut k) = (vec![0u16; 2 * n], vec![[0.0; 2]; 2]);
        let mut exact = vec![0.0f64; 2 * n];
        let reach: Vec<f32> = (0..n).map(|i| 0.8f32.powi(i as i32)).collect();
        let sig: Vec<f32> = (0..2 * n).map(|i| if i < n { 0.997 } else { 0.003 }).collect();
        for t in 0..3000u32 {
            let gam = (t as f32 / (t as f32 + 1.0)).powi(5);
            add_averages(&sig, &reach, &mut avg, &mut k, gam, t);
            for i in 0..2 * n {
                exact[i] = exact[i] * gam as f64 + (sig[i] * reach[i % n]) as f64;
            }
        }
        let top = exact[0];
        for i in 0..2 * n {
            let x = (avg[i] as f32 * k[0][1]) as f64;
            // Within some twenty units of 65000.
            assert!((x - exact[i]).abs() < 3e-4 * top, "{i}: {x} {}", exact[i]);
        }
    }

    /// Averages nobody adds to any more fade by a constant share, down to nothing: play must stay a share.
    #[test]
    fn faded_rows_still_give_play() {
        let n = 8;
        let (mut avg, mut k) = (vec![0u16; 2 * n], vec![[0.0; 2]; 2]);
        let sig: Vec<f32> = (0..2 * n).map(|i| if i < n { 0.75 } else { 0.25 }).collect();
        add_averages(&sig, &[1.0; 8], &mut avg, &mut k, 1.0, 1);
        let mut reg = vec![0i16; 2 * n];
        for t in 0..400 {
            add_averages(&sig, &[0.0; 8], &mut avg, &mut k, 0.6, t);
            set_regrets(&vec![0.6f32.powi(t as i32); 2 * n], &mut reg, &mut k, n, t);
            let mut out = [[0.0f32; 8]; 2];
            let p = Packed { reg: &reg, avg: &avg, k: &k }.at::<2>(n, 0);
            (0..2).for_each(|a| p[a].store(&mut out[a], 0));
            let want = if k[0][1] > 0.0 { 0.75 } else { 0.5 };
            assert!((0..8).all(|l| (out[0][l] - want).abs() < 1e-3 && (out[0][l] + out[1][l] - 1.0).abs() < 1e-5), "{t}: {out:?}");
        }
        assert_eq!(k[0], [0.0; 2]);
    }

    #[test]
    fn regrets_keep_their_size() {
        let n = 16;
        for size in [1e-20f32, 1e-3, 1.0, 1e6, 1e12] {
            let x: Vec<f32> = (0..2 * n).map(|i| (i as f32 - 11.0) * size * if i < n { 1.0 } else { 1e-4 }).collect();
            let (mut reg, mut k) = (vec![0i16; 2 * n], vec![[0.0; 2]; 2]);
            set_regrets(&x, &mut reg, &mut k, n, 7);
            for (i, (a, b)) in x.iter().zip(regrets(&reg, &k, n)).enumerate() {
                let top = 20.0 * size * if i < n { 1.0 } else { 1e-4 };
                assert!((a - b).abs() <= top / 16_000.0, "{a} {b}");
            }
            assert_eq!(regrets(&reg, &k, n)[11], 0.0);
        }
        // Nothing but zeros, and numbers too small to scale.
        for x in [0.0, 1e-35] {
            let (mut reg, mut k) = (vec![5i16; n], vec![[1.0; 2]; 1]);
            set_regrets(&vec![x; n], &mut reg, &mut k, n, 7);
            assert!(regrets(&reg, &k, n).iter().all(|&x| x == 0.0));
        }
    }
}
