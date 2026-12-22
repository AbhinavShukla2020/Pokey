//! Blueprint training: external-sampling Monte Carlo CFR with discounting, over the full
//! game from the blinds to the river, for tables of two to eight at several stack depths, with rake.

use crate::abstraction::*;
use crate::blueprint::{Block, Blueprint};
use crate::buckets::{Buckets, K, K_PRE};
use crate::cards::*;
use crate::eval::{bit, eval};
use crate::game::*;
use crate::rng::Rng;
use rayon::prelude::*;
use std::path::Path;
use std::sync::atomic::{AtomicU32, AtomicU64, AtomicUsize, Ordering::*};
use crate::clock::Instant;

const SLOTS: usize = 1 << 20;

pub struct Config {
    pub minutes: f32,
    pub rake: Rake,
    pub threads: usize,
    pub seed: u64,
}

pub(crate) struct Store {
    keys: Vec<AtomicU64>,
    /// Offset + 1 of the block; 0 while it is being allocated.
    off: Vec<AtomicU32>,
    next: AtomicUsize,
    pub regret: Vec<AtomicU32>,
    pub avg: Vec<AtomicU32>,
}

fn zeroed(n: usize) -> Vec<AtomicU32> {
    // Zero pages come lazily from the OS, so unused capacity costs nothing.
    let mut v = std::mem::ManuallyDrop::new(vec![0u32; n]);
    // SAFETY: AtomicU32 has the same size, alignment and valid bit patterns as u32.
    unsafe { Vec::from_raw_parts(v.as_mut_ptr() as *mut AtomicU32, n, v.capacity()) }
}

#[inline]
pub(crate) fn get(a: &AtomicU32) -> f32 {
    f32::from_bits(a.load(Relaxed))
}
/// Lossy concurrent add. A rare lost update is just sampling noise here.
#[inline]
pub(crate) fn add(a: &AtomicU32, x: f32) {
    a.store((get(a) + x).to_bits(), Relaxed);
}

impl Store {
    pub fn new(cap: usize) -> Store {
        Store {
            keys: (0..SLOTS).map(|_| AtomicU64::new(0)).collect(),
            off: (0..SLOTS).map(|_| AtomicU32::new(0)).collect(),
            next: AtomicUsize::new(0),
            regret: zeroed(cap),
            avg: zeroed(cap),
        }
    }

    #[inline]
    pub fn block(&self, key: u64, size: usize) -> usize {
        let mut i = (key.wrapping_mul(0x9E3779B97F4A7C15) >> 44) as usize;
        loop {
            let k = self.keys[i].load(Acquire);
            if k == 0 && self.keys[i].compare_exchange(0, key, AcqRel, Acquire).is_ok() {
                let o = self.next.fetch_add(size, Relaxed);
                assert!(o + size <= self.regret.len(), "strategy store is full");
                self.off[i].store(o as u32 + 1, Release);
                return o;
            }
            if self.keys[i].load(Acquire) == key {
                loop {
                    let o = self.off[i].load(Acquire);
                    if o != 0 {
                        return o as usize - 1;
                    }
                    std::hint::spin_loop();
                }
            }
            i = (i + 1) % SLOTS;
        }
    }

    pub fn scale(&self, regret: f32, avg: f32) {
        let n = self.next.load(Relaxed);
        for (t, f) in [(&self.regret, regret), (&self.avg, avg)] {
            t[..n].par_chunks(1 << 16).for_each(|c| c.iter().for_each(|a| a.store((get(a) * f).to_bits(), Relaxed)));
        }
    }
}

struct Deal {
    bucket: [[u8; 4]; MAXP],
    strength: [u32; MAXP],
}

struct Walker<'a> {
    st: &'a Store,
    rake: Rake,
    rng: Rng,
    deal: Deal,
    prune: bool,
    /// Seats that open to about 4bb instead of 2.5bb this hand.
    big: u16,
    limps: &'a [f32; 169],
    /// A table where players limp and call far too often. See [`Walker::crowded`].
    loose: bool,
}

/// Share of deals at tables of 2, 3, .. 8 players. Every seat of a smaller table is also a seat of
/// the full one after some folds, so the full table alone would teach nearly all of it. But there
/// most deals end before the late seats and blinds, where the hard decisions are, have much to
/// do; shorter tables start right there and cost less per deal. Heads-up shares nothing.
const TABLES: [f32; 7] = [0.10, 0.06, 0.08, 0.10, 0.20, 0.10, 0.36];

/// Opponents play a uniformly random action this often. Rare lines (limps, odd sizes) therefore
/// still get trained.
const TREMBLE: [f32; 4] = [0.02, 0.02, 0.02, 0.02];
/// How often an opponent limps by hand, with three or more players: the better two thirds by raw
/// equity, strong hands as often as middling ones. Real limpers hold fewer strong hands, but a strategy
/// trained on that raises limpers too freely and loses to anyone who limps aces to trap.
fn limping() -> [f32; 169] {
    let pct = crate::buckets::preflop_percentiles();
    std::array::from_fn(|c| match pct[c] {
        x if x <= 0.35 => 0.0,
        _ => 0.12,
    })
}

#[inline]
fn matching(r: &[AtomicU32], out: &mut [f32; MAX_ACTS]) {
    let mut sum = 0.0;
    for (o, x) in out.iter_mut().zip(r) {
        *o = get(x).max(0.0);
        sum += *o;
    }
    let n = r.len();
    for o in &mut out[..n] {
        *o = if sum > 0.0 { *o / sum } else { 1.0 / n as f32 };
    }
}

impl Walker<'_> {
    /// Pots with many players hardly ever come up when everyone plays well, yet the strategy must
    /// know them. Loose deals make them common. They teach only these spots, so the habits of a
    /// loose table do not leak into normal ones.
    fn crowded(s: &State) -> bool {
        if s.street == 0 { s.pf_limpers + s.pf_callers >= 2 } else { s.live() >= 4 }
    }

    /// Chance that an opponent limps, or calls a single raise, whatever the strategy says.
    fn habit(&self, s: &State, class: usize) -> f32 {
        let l = self.limps[class];
        match (s.n > 2 && s.street == 0 && s.to_call() > 0, s.raises, self.loose) {
            (true, 0, false) => l,
            (true, 0, true) => 4.0 * l,
            (true, 1, true) => 2.5 * l,
            _ => 0.0,
        }
    }

    /// Expected net result for `p`, in big blinds.
    fn walk(&mut self, s: &State, p: usize) -> f32 {
        if !s.is_live(p) {
            return -s.total[p] as f32 / BB as f32;
        }
        if s.done {
            return s.payoffs(&self.deal.strength, self.rake)[p] / BB as f32;
        }
        let m = menu_sized(s, self.big >> s.to_act & 1 == 1);
        let who = s.to_act as usize;
        if m.n == 1 {
            let mut c = *s;
            c.apply(m.act[0]);
            return self.walk(&c, p);
        }
        let nb = if s.street == 0 { K_PRE } else { K };
        let st = self.st;
        let at = st.block(key(s, &m), nb * m.n) + self.deal.bucket[who][s.street as usize] as usize * m.n;
        let reg = &st.regret[at..at + m.n];
        let mut sigma = [0.0; MAX_ACTS];
        matching(reg, &mut sigma);
        let learn = !self.loose || Self::crowded(s);
        let ghost = phantom(s, &m);
        if let Some(g) = ghost {
            sigma[g] = 0.0;
            let sum: f32 = sigma.iter().sum();
            if sum > 0.0 {
                sigma.iter_mut().for_each(|x| *x /= sum);
            } else {
                sigma[0] = 1.0;
            }
        }
        if who == p {
            let mut v = [0.0; MAX_ACTS];
            let mut skip = [false; MAX_ACTS];
            let mut ev = 0.0;
            for a in 0..m.n {
                if Some(a) == ghost {
                    // Not an option for us, but whoever does limp needs to know how to go on, and
                    // so do the players who face them. Learn the branch without counting it.
                    skip[a] = true;
                    if self.rng.f32() < 0.25 {
                        let mut c = *s;
                        c.apply(m.act[a]);
                        self.walk(&c, p);
                    }
                    continue;
                }
                if self.prune && m.abs[a] != Abs::Fold && get(&reg[a]) < -2000.0 {
                    skip[a] = true;
                    continue;
                }
                let mut c = *s;
                c.apply(m.act[a]);
                v[a] = self.walk(&c, p);
                ev += sigma[a] * v[a];
            }
            for a in 0..m.n {
                if !skip[a] && learn {
                    add(&reg[a], v[a] - ev);
                }
            }
            ev
        } else {
            for (a, x) in st.avg[at..at + m.n].iter().enumerate() {
                if sigma[a] > 0.0 && learn {
                    add(x, sigma[a]);
                }
            }
            let limp = self.habit(s, self.deal.bucket[who][0] as usize);
            let a = if limp > 0.0 && self.rng.f32() < limp {
                1 // call
            } else if self.rng.f32() < TREMBLE[s.street as usize] {
                self.rng.below(m.n)
            } else {
                self.rng.pick(&sigma[..m.n])
            };
            let mut c = *s;
            c.apply(m.act[a]);
            self.walk(&c, p)
        }
    }

    fn run(&mut self, bk: &Buckets, deals: usize) {
        let mut deck: Vec<u8> = (0..52).collect();
        for _ in 0..deals {
            let n = self.rng.pick(&TABLES) + 2;
            self.loose = n > 3 && self.rng.below(8) == 0;
            let depth = match self.rng.below(20) {
                0..=12 => 100,
                13..=15 => 40,
                16 | 17 => 20,
                _ => 200,
            };
            self.rng.partial_shuffle(&mut deck, 5 + 2 * n);
            let bd = &deck[..5];
            let mask = bd.iter().fold(0, |m, &c| m | bit(c));
            let rows = [bk.row(&bd[..3]), bk.row(&bd[..4]), bk.row(bd)];
            for p in 0..n {
                let (a, b) = (deck[5 + 2 * p], deck[6 + 2 * p]);
                self.deal.strength[p] = eval(mask | bit(a) | bit(b));
                self.deal.bucket[p][0] = CLASS[combo(a, b)];
                (0..3).for_each(|s| self.deal.bucket[p][s + 1] = rows[s].get(a, b) as u8);
            }
            let root = State::new(&[depth * BB; MAXP][..n]);
            self.big = (0..n).filter(|_| self.rng.below(4) == 0).fold(0, |m, p| m | 1 << p);
            for p in 0..n {
                self.prune = self.rng.below(20) != 0;
                self.walk(&root, p);
            }
        }
    }
}

fn export(st: &Store) -> Blueprint {
    let mut used: Vec<(usize, u64)> = (0..SLOTS)
        .filter(|&i| st.keys[i].load(Relaxed) != 0)
        .map(|i| (st.off[i].load(Relaxed) as usize - 1, st.keys[i].load(Relaxed)))
        .collect();
    used.sort_unstable();
    let end = st.next.load(Relaxed);
    let blocks = (0..used.len())
        .into_par_iter()
        .filter_map(|i| {
            let (o, k) = used[i];
            let size = used.get(i + 1).map_or(end, |x| x.0) - o;
            // The menu bits sit in the key, right below the two street bits.
            let top = 63 - k.leading_zeros();
            let nb = if (k >> (top - 2)) & 3 == 0 { K_PRE } else { K };
            let na = size / nb;
            let mut p = vec![0u8; size];
            let mut any = false;
            for b in 0..nb {
                let w: Vec<f32> = (0..na).map(|a| get(&st.avg[o + b * na + a])).collect();
                let sum: f32 = w.iter().sum();
                if sum < 5.0 {
                    continue; // too few visits to mean anything
                }
                any = true;
                // Drop sub-1.5% noise left over from early iterations.
                (0..na).for_each(|a| {
                    let f = w[a] / sum;
                    p[b * na + a] = if f < 0.015 { 0 } else { (f * 255.0).round() as u8 };
                });
            }
            any.then_some((k, Block { na: na as u8, p }))
        })
        .collect();
    Blueprint { blocks, old: false }
}

/// Raise-first-in frequency by seat, first to act up to the small blind, at 100bb: a quick sanity
/// check on training.
pub fn rfi(bp: &Blueprint, players: usize) -> Vec<f32> {
    (0..players - 1)
        .map(|folds| {
            let mut s = State::new(&vec![100 * BB; players]);
            (0..folds).for_each(|_| s.apply(Action::Fold));
            bp.chart(&s, |a| !matches!(a, Abs::Fold | Abs::Call)).1
        })
        .collect()
}

pub fn train(bk: &Buckets, cfg: &Config, out: &Path) -> std::io::Result<()> {
    let st = Store::new(400_000_000);
    let limps = limping();
    let t0 = Instant::now();
    let total = cfg.minutes * 60.0;
    // Discounted CFR in epochs: epoch e counts e^1.5 towards regrets and e^2 towards the average.
    // Good early-position ranges only emerge once the seats behind play well, so the random early
    // phase has to be forgotten quickly.
    let epochs = 200;
    let mut per = 20_000usize;
    let mut deals = 0usize;
    let mut e = 0;
    while t0.elapsed().as_secs_f32() < total {
        e += 1;
        let te = Instant::now();
        (0..cfg.threads * 8).into_par_iter().for_each(|j| {
            let mut w = Walker {
                st: &st,
                rake: cfg.rake,
                rng: Rng::new(cfg.seed ^ ((e as u64) << 20) ^ j as u64),
                deal: Deal { bucket: [[0; 4]; MAXP], strength: [0; MAXP] },
                prune: false,
                big: 0,
                limps: &limps,
                loose: false,
            };
            w.run(bk, per / (cfg.threads * 8));
        });
        deals += per;
        let dt = te.elapsed().as_secs_f32();
        if e % 10 == 0 || e == 1 {
            let bp = export(&st);
            let r: Vec<String> = rfi(&bp, 8).iter().map(|x| format!("{:.1}", x * 100.0)).collect();
            println!(
                "{:>5.1}m epoch {e} deals {:.1}M ({:.0}k/s) blocks {} floats {}M  RFI% UTG/UTG1/LJ/HJ/CO/BTN/SB {}",
                t0.elapsed().as_secs_f32() / 60.0,
                deals as f32 / 1e6,
                per as f32 / dt / 1e3,
                bp.blocks.len(),
                st.next.load(Relaxed) / 1_000_000,
                r.join(" ")
            );
            if e % 40 == 0 {
                bp.save(out)?;
            }
        }
        let d = e as f32 / (e as f32 + 1.0);
        st.scale(d.powf(1.5), d * d);
        if e <= 6 {
            let want = per as f32 / dt * total / epochs as f32;
            per = (per * 4).min(want as usize).max(5_000);
        }
    }
    export(&st).save(out)
}
