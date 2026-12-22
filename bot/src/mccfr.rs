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

/// Hands that the learning player holds at once. Which way a walk goes depends on the others' cards
/// only, so one walk can teach many hands. They meet the same opponents, board and replies, which
/// also makes hands that play alike share their luck instead of drifting apart.
const HANDS: usize = 8;
type Vals = [f32; HANDS];

const SLOTS: usize = 1 << 20;

pub struct Config {
    pub minutes: f32,
    pub rake: Rake,
    pub threads: usize,
    pub seed: u64,
    /// Start from a finished strategy and train only pots with many players, see [`Walker::crowded`].
    pub crowds: Option<Blueprint>,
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

#[derive(Default)]
struct Deal {
    bucket: [[u8; 4]; MAXP],
    strength: [u32; MAXP],
    /// The hands of the player who learns.
    mine: [([u8; 4], u32); HANDS],
}

struct Walker<'a> {
    st: &'a Store,
    rake: Rake,
    rng: Rng,
    deal: Deal,
    prune: bool,
    /// Seats that use the second size this hand: see [`second_size`].
    big: u16,
    limps: &'a [f32; 169],
    /// Seats that may limp in this hand if they find it pays. Our own strategy never does, but it
    /// must have an answer to a player who limps aces to trap. Forced limps alone do not teach that:
    /// against a fixed mix of hands it pays to raise too freely. These seats learn for themselves
    /// which hands to limp, so any such habit gets punished until it is gone.
    trap: u16,
    /// A table where players limp and call far too often. See [`Walker::crowded`].
    loose: bool,
    /// Every table is loose, and the rest of the strategy is finished.
    crowds: bool,
}

/// Share of deals at tables of 2, 3, .. 8 players. Every seat of a smaller table is also a seat of
/// the full one after some folds, so the full table alone would teach nearly all of it. But there
/// most deals end before the late seats and blinds, where the hard decisions are, have much to
/// do; shorter tables start right there and cost less per deal. Heads-up shares nothing.
const TABLES: [f32; 7] = [0.10, 0.06, 0.08, 0.10, 0.20, 0.10, 0.36];

/// The same when only pots with many players are trained.
const FULL: [f32; 7] = [0.0, 0.0, 0.10, 0.15, 0.25, 0.15, 0.35];

/// Opponents play a uniformly random action this often. Rare lines (limps, odd sizes) therefore
/// still get trained.
const TREMBLE: [f32; 4] = [0.02, 0.02, 0.02, 0.02];
/// Set in the key where a seat that may limp in decides. See [`Walker::trap`].
const TRAP: u64 = 1 << 62;
/// How often an opponent limps by hand, with three or more players: the better two thirds by raw
/// equity, strong hands as often as middling ones. Real limpers hold fewer strong hands, but a strategy
/// trained on that raises limpers too freely and loses to anyone who limps aces to trap.
fn limping() -> [f32; 169] {
    let pct = crate::buckets::preflop_percentiles();
    std::array::from_fn(|c| match pct[c] {
        x if x <= 0.35 => 0.0,
        _ => 0.06,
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
        if s.street > 0 {
            return s.live() >= 4;
        }
        s.pf_limpers + s.pf_callers >= 2 || s.raises >= 2 && {
            // A raise clears the count of callers. That several players came in before it shows in
            // how many still have to answer: behind one of them only others who are in, behind a
            // blind also the other blind, the opener, or both.
            let p = s.to_act as usize;
            answers(s) >= if s.pf_role[p] > 0 { 2 } else if s.n > 2 && p == 1 { 3 } else { 4 }
        }
    }

    /// Chance that an opponent limps, or calls a single raise, whatever the strategy says.
    fn habit(&self, s: &State, class: usize) -> f32 {
        let l = self.limps[class];
        match (s.n > 2 && s.street == 0 && s.to_call() > 0, s.raises, self.loose) {
            (true, 0, false) => l,
            (true, 0, true) => 8.0 * l,
            (true, 1, true) => 5.0 * l,
            _ => 0.0,
        }
    }

    fn end(&mut self, s: &State, p: usize) -> Vals {
        let bb = BB as f32;
        if !s.is_live(p) {
            return [-s.total[p] as f32 / bb; HANDS];
        }
        if s.live() == 1 {
            return [s.payoffs(&self.deal.strength, self.rake)[p] / bb; HANDS];
        }
        std::array::from_fn(|h| {
            self.deal.strength[p] = self.deal.mine[h].1;
            s.payoffs(&self.deal.strength, self.rake)[p] / bb
        })
    }

    /// Expected net result for `p` with each of its hands, in big blinds.
    fn walk(&mut self, s: &State, p: usize) -> Vals {
        if s.done || !s.is_live(p) {
            return self.end(s, p);
        }
        let m = menu_sized(s, self.big >> s.to_act & 1 == 1);
        let who = s.to_act as usize;
        let next = |a: usize| {
            let mut c = *s;
            c.apply(m.act[a]);
            c
        };
        if m.n == 1 {
            return self.walk(&next(0), p);
        }
        let street = s.street as usize;
        let nb = if street == 0 { K_PRE } else { K };
        let st = self.st;
        let ghost = phantom(s, &m);
        let trap = ghost.is_some() && self.trap >> who & 1 == 1;
        let ghost = ghost.filter(|_| !trap);
        let at = st.block(key(s, &m) | if trap { TRAP } else { 0 }, nb * m.n);
        let learn = !self.loose || Self::crowded(s);
        let play = |bucket: u8| {
            let at = at + bucket as usize * m.n;
            let mut sigma = [0.0; MAX_ACTS];
            matching(&st.regret[at..at + m.n], &mut sigma);
            if let Some(g) = ghost {
                sigma[g] = 0.0;
                let sum: f32 = sigma.iter().sum();
                if sum > 0.0 {
                    sigma.iter_mut().for_each(|x| *x /= sum);
                } else {
                    sigma[0] = 1.0;
                }
            }
            (at, sigma)
        };
        if who == p {
            let mine: [(usize, [f32; MAX_ACTS]); HANDS] = std::array::from_fn(|h| play(self.deal.mine[h].0[street]));
            let mut ev = [0.0; HANDS];
            let mut v = [[0.0; HANDS]; MAX_ACTS];
            let mut skip = [[false; HANDS]; MAX_ACTS];
            for a in 0..m.n {
                if Some(a) == ghost {
                    // Not an option for us, but whoever does limp needs to know how to go on, and
                    // so do the players who face them. Learn the branch without counting it.
                    skip[a] = [true; HANDS];
                    if self.rng.f32() < 0.25 {
                        self.walk(&next(a), p);
                    }
                    continue;
                }
                if self.prune && m.abs[a] != Abs::Fold {
                    skip[a] = std::array::from_fn(|h| get(&st.regret[mine[h].0 + a]) < -2000.0);
                    if skip[a] == [true; HANDS] {
                        continue;
                    }
                }
                v[a] = self.walk(&next(a), p);
                (0..HANDS).for_each(|h| ev[h] += if skip[a][h] { 0.0 } else { mine[h].1[a] * v[a][h] });
            }
            if learn {
                for a in 0..m.n {
                    for h in 0..HANDS {
                        if !skip[a][h] {
                            add(&st.regret[mine[h].0 + a], v[a][h] - ev[h]);
                        }
                    }
                }
            }
            ev
        } else {
            let (at, sigma) = play(self.deal.bucket[who][street]);
            for (a, x) in st.avg[at..at + m.n].iter().enumerate() {
                if sigma[a] > 0.0 && learn {
                    add(x, sigma[a]);
                }
            }
            let limp = if trap { 0.0 } else { self.habit(s, self.deal.bucket[who][0] as usize) };
            let forced = if limp > 0.0 && self.rng.f32() < limp {
                Some(1) // call
            } else if self.rng.f32() < TREMBLE[street] {
                Some(self.rng.below(m.n))
            } else {
                None
            };
            // Learn from the odd action what to do after it, but let earlier decisions count on what
            // the opponent really plays. Otherwise waiting for their mistakes looks worth something.
            // At a loose table the odd action is the point, and two walks each time would multiply.
            if let Some(a) = forced {
                let v = self.walk(&next(a), p);
                if self.loose {
                    return v;
                }
            }
            let a = self.rng.pick(&sigma[..m.n]);
            self.walk(&next(a), p)
        }
    }

    fn run(&mut self, bk: &Buckets, deals: usize) {
        let mut deck: Vec<u8> = (0..52).collect();
        for _ in 0..deals {
            let n = if self.crowds { self.rng.pick(&FULL) + 2 } else { self.rng.pick(&TABLES) + 2 };
            self.loose = self.crowds || n > 3 && self.rng.below(8) == 0;
            let depth = match self.rng.below(20) {
                0..=12 => 100,
                13..=15 => 40,
                16 | 17 => 20,
                _ => 200,
            };
            // The board, everyone's hand, then more hands for whoever learns.
            self.rng.partial_shuffle(&mut deck, 5 + 2 * n + 2 * (HANDS - 1));
            let bd = &deck[..5];
            let mask = bd.iter().fold(0, |m, &c| m | bit(c));
            let rows = [bk.row(&bd[..3]), bk.row(&bd[..4]), bk.row(bd)];
            let hand = |i: usize| {
                let (a, b) = (deck[5 + 2 * i], deck[6 + 2 * i]);
                let r = |s: usize| rows[s].get(a, b) as u8;
                ([CLASS[combo(a, b)], r(0), r(1), r(2)], eval(mask | bit(a) | bit(b)))
            };
            for p in 0..n {
                (self.deal.bucket[p], self.deal.strength[p]) = hand(p);
            }
            (1..HANDS).for_each(|h| self.deal.mine[h] = hand(n + h - 1));
            let mut root = State::new(&[depth * BB; MAXP][..n]);
            root.see(bd);
            self.big = (0..n).filter(|_| self.rng.below(4) == 0).fold(0, |m, p| m | 1 << p);
            self.trap = (0..n).filter(|_| !self.loose && self.rng.below(2) == 0).fold(0, |m, p| m | 1 << p);
            for p in 0..n {
                self.prune = self.rng.below(20) != 0;
                let own = (self.deal.bucket[p], self.deal.strength[p]);
                self.deal.mine[0] = own;
                self.walk(&root, p);
                self.deal.strength[p] = own.1;
            }
        }
    }
}

/// [`Walker::crowded`], read from a key of the latest rules.
fn crowded_key(k: u64) -> bool {
    let top = 63 - k.leading_zeros();
    if k >> (top - 2) & 3 > 0 {
        return k >> 22 & 7 >= 2;
    }
    let least = if k >> 14 & 3 > 0 { 2 } else if k >> 31 & 15 == 1 { 3 } else { 4 };
    (k >> 8 & 7) + (k >> 11 & 7) >= 2 || k >> 28 & 7 >= 2 && k >> 4 & 7 >= least
}

/// Put a finished strategy into an empty store. What is not trained further comes out as it went
/// in; the rest forgets its start after a few epochs.
fn load(st: &Store, bp: &Blueprint) {
    for (&k, b) in &bp.blocks {
        let at = st.block(k, b.p.len());
        let (regret, avg) = if crowded_key(k) { (0.1, 4e3) } else { (1e6, 1e8) };
        for (i, &x) in b.p.iter().enumerate() {
            st.regret[at + i].store((x as f32 * regret).to_bits(), Relaxed);
            st.avg[at + i].store((x as f32 * avg).to_bits(), Relaxed);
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
            if k & TRAP != 0 {
                return None; // when to limp in: not part of our strategy
            }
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
    Blueprint { blocks, rules: RULES }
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
    if let Some(bp) = &cfg.crowds {
        if bp.rules != RULES {
            return Err(std::io::Error::new(std::io::ErrorKind::InvalidInput, "the strategy to start from follows older rules"));
        }
        load(&st, bp);
    }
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
                deal: Deal::default(),
                prune: false,
                big: 0,
                trap: 0,
                limps: &limps,
                loose: false,
                crowds: cfg.crowds.is_some(),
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
            if e > 1 {
                bp.save(out)?; // a long run that is cut short still leaves something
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

#[cfg(test)]
mod tests {
    use super::*;

    /// Which pots count as crowded can be read from the key, and a strategy survives being loaded.
    #[test]
    fn starts_from_a_file() {
        let mut r = Rng::new(4);
        let mut bp = Blueprint::default();
        for _ in 0..100_000 {
            let mut s = State::new(&vec![10000; 2 + r.below(7)]);
            while !s.done {
                let m = menu_sized(&s, r.below(4) == 0);
                let k = key(&s, &m);
                assert_eq!(crowded_key(k), Walker::crowded(&s), "{s:?}");
                if m.n > 1 && bp.blocks.len() < 2000 {
                    let nb = if s.street == 0 { K_PRE } else { K };
                    bp.blocks.entry(k).or_insert_with(|| Block { na: m.n as u8, p: (0..nb * m.n).map(|i| if i % m.n == 0 { 55 } else if i % m.n == 1 { 200 } else { 0 }).collect() });
                }
                s.apply(m.act[r.below(m.n)]);
            }
        }
        let st = Store::new(8_000_000);
        load(&st, &bp);
        for e in 1..=300 {
            let d = e as f32 / (e as f32 + 1.0);
            st.scale(d.powf(1.5), d * d);
        }
        let out = export(&st);
        assert_eq!(out.blocks.len(), bp.blocks.len());
        assert!(bp.blocks.iter().all(|(k, b)| out.blocks[k].p == b.p));
    }
}
