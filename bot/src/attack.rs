//! How exploitable is the blueprint? Every seat but one plays it, frozen, and the last seat is
//! trained for nothing but beating it. What that seat then wins over the blueprint's own play, on
//! fresh hands, is a lower bound on the blueprint's distance from equilibrium for that seat: a
//! cleverer attacker, or one with more bet sizes, could win more.

use crate::abstraction::*;
use crate::blueprint::Blueprint;
use crate::buckets::{Buckets, K, K_PRE};
use crate::cards::*;
use crate::eval::{bit, eval, mask};
use crate::game::*;
use crate::mccfr::{add, get, Store};
use crate::rng::Rng;
use rayon::prelude::*;
use crate::clock::Instant;
use std::time::Duration;

pub struct Setup<'a> {
    pub bk: &'a Buckets,
    pub bp: &'a Blueprint,
    pub players: usize,
    pub stack: i32,
    pub rake: Rake,
    /// Seat that attacks.
    pub seat: usize,
    /// Attack with preflop decisions only, playing the blueprint after the flop.
    pub preflop_only: bool,
    /// Never let the attacker open by limping, to see how much of its gain comes from that.
    pub no_limps: bool,
}

pub struct Finding {
    /// bb/100 won over the blueprint's own play, and the standard error.
    pub gain: f64,
    pub err: f64,
    /// What the blueprint itself makes in this seat, bb/100.
    pub base: f64,
    pub deals: usize,
    /// Share of the opponents' decisions the blueprint had no answer for.
    pub unknown: f64,
}

/// Weight of the starting strategy, in big blinds of regret.
const PRIOR: f32 = 60.0;

struct Walk<'a> {
    x: &'a Setup<'a>,
    st: &'a Store,
    rng: Rng,
    bucket: [[usize; 4]; MAXP],
    strength: [u32; MAXP],
    asked: usize,
    missing: usize,
}

impl Walk<'_> {
    fn deal(&mut self, deck: &mut [u8]) {
        let n = self.x.players;
        self.rng.partial_shuffle(deck, 5 + 2 * n);
        let bd = &deck[..5];
        let rows = [3, 4, 5].map(|k| self.x.bk.row(&bd[..k]));
        for p in 0..n {
            let (a, b) = (deck[5 + 2 * p], deck[6 + 2 * p]);
            self.strength[p] = eval(mask(bd) | bit(a) | bit(b));
            self.bucket[p][0] = CLASS[combo(a, b)] as usize;
            (0..3).for_each(|s| self.bucket[p][s + 1] = rows[s].get(a, b));
        }
    }

    fn blueprint(&mut self, s: &State, m: &Menu) -> [f32; MAX_ACTS] {
        let who = s.to_act as usize;
        self.asked += (who != self.x.seat) as usize;
        self.x.bp.strategy(s, m, self.bucket[who][s.street as usize]).unwrap_or_else(|| {
            // Never trained: check when free, otherwise fold.
            self.missing += (who != self.x.seat) as usize;
            let mut p = [0.0; MAX_ACTS];
            p[0] = 1.0;
            p
        })
    }

    fn slot(&self, s: &State, m: &Menu) -> usize {
        let nb = if s.street == 0 { K_PRE } else { K };
        self.st.block(key(s, m), nb * m.n) + self.bucket[self.x.seat][s.street as usize] * m.n
    }

    fn end(&self, s: &State) -> Option<f32> {
        let p = self.x.seat;
        if !s.is_live(p) {
            return Some(-s.total[p] as f32 / BB as f32);
        }
        s.done.then(|| s.payoffs(&self.strength, self.x.rake)[p] / BB as f32)
    }

    /// Sample one action for a seat that is not deciding for itself here.
    fn step(&mut self, s: &State, m: &Menu) -> State {
        let a = if m.n == 1 {
            0
        } else {
            let p = self.blueprint(s, m);
            self.rng.pick(&p[..m.n])
        };
        next(s, m.act[a])
    }

    fn train(&mut self, s: &State, reach: f32) -> f32 {
        if let Some(v) = self.end(s) {
            return v;
        }
        let m = menu(s);
        if s.to_act as usize != self.x.seat || m.n == 1 || (self.x.preflop_only && s.street > 0) {
            let t = self.step(s, &m);
            return self.train(&t, reach);
        }
        let at = self.slot(s, &m);
        // Start from the blueprint's own play and leave it only on real evidence, so that luck in
        // rarely seen spots does not make the attacker worse than what it attacks.
        let blue = self.blueprint(s, &m);
        let mut sig = [0.0; MAX_ACTS];
        (0..m.n).for_each(|a| sig[a] = (get(&self.st.regret[at + a]) + PRIOR * blue[a]).max(0.0));
        let sum: f32 = sig.iter().sum();
        (0..m.n).for_each(|a| sig[a] = if sum > 0.0 { sig[a] / sum } else { blue[a] });
        let mut v = [0.0; MAX_ACTS];
        let banned = self.x.no_limps.then(|| phantom(s, &m)).flatten();
        for a in (0..m.n).filter(|&a| Some(a) != banned) {
            v[a] = self.train(&next(s, m.act[a]), reach * sig[a]);
        }
        let ev: f32 = (0..m.n).map(|a| sig[a] * v[a]).sum();
        if let Some(a) = banned {
            v[a] = ev;
        }
        for a in 0..m.n {
            add(&self.st.regret[at + a], v[a] - ev);
            add(&self.st.avg[at + a], reach * sig[a]);
        }
        ev
    }

    /// Value of the attack and of the blueprint, facing the same cards and the same replies.
    fn compare(&mut self, s: &State) -> [f32; 2] {
        if let Some(v) = self.end(s) {
            return [v; 2];
        }
        let m = menu(s);
        if s.to_act as usize != self.x.seat || m.n == 1 || (self.x.preflop_only && s.street > 0) {
            let t = self.step(s, &m);
            return self.compare(&t);
        }
        let blue = self.blueprint(s, &m);
        let at = self.slot(s, &m);
        let w: Vec<f32> = (0..m.n).map(|a| get(&self.st.avg[at + a])).collect();
        let sum: f32 = w.iter().sum();
        let mut out = [0.0; 2];
        for a in 0..m.n {
            let p = [if sum > 0.0 { w[a] / sum } else { blue[a] }, blue[a]];
            if p != [0.0; 2] {
                let v = self.compare(&next(s, m.act[a]));
                (0..2).for_each(|i| out[i] += p[i] * v[i]);
            }
        }
        out
    }
}

fn next(s: &State, a: Action) -> State {
    let mut t = *s;
    t.apply(a);
    t
}

pub fn attack(x: &Setup, train: Duration, test: Duration, seed: u64) -> Finding {
    let st = Store::new(if x.preflop_only { 8_000_000 } else { 120_000_000 });
    let root = State::new(&[x.stack; MAXP][..x.players]);
    let jobs = rayon::current_num_threads();
    let walk = |j: usize, salt: u64| Walk {
        x,
        st: &st,
        rng: Rng::new(seed ^ salt << 32 ^ j as u64),
        bucket: [[0; 4]; MAXP],
        strength: [0; MAXP],
        asked: 0,
        missing: 0,
    };
    let deck = || (0..52).collect::<Vec<u8>>();
    // Later rounds count more, so the attacker forgets its clumsy start.
    let rounds = 40;
    for e in 1..=rounds {
        let t0 = Instant::now();
        (0..jobs).into_par_iter().for_each(|j| {
            let (mut w, mut d) = (walk(j, e as u64), deck());
            while t0.elapsed() < train / rounds {
                for _ in 0..64 {
                    w.deal(&mut d);
                    w.train(&root, 1.0);
                }
            }
        });
        let d = e as f32 / (e as f32 + 1.0);
        st.scale(d.powf(1.5), d * d);
    }
    let t0 = Instant::now();
    let parts: Vec<([f64; 3], [usize; 3])> = (0..jobs)
        .into_par_iter()
        .map(|j| {
            let (mut w, mut d) = (walk(j, 1 << 20), deck());
            let (mut t, mut n) = ([0.0; 3], 0);
            while t0.elapsed() < test {
                for _ in 0..64 {
                    w.deal(&mut d);
                    let [a, b] = w.compare(&root);
                    let g = (a - b) as f64;
                    t = [t[0] + g, t[1] + g * g, t[2] + b as f64];
                    n += 1;
                }
            }
            (t, [n, w.asked, w.missing])
        })
        .collect();
    let (mut t, mut c) = ([0.0; 3], [0; 3]);
    for (a, b) in parts {
        (0..3).for_each(|i| { t[i] += a[i]; c[i] += b[i]; });
    }
    let n = c[0] as f64;
    let mean = t[0] / n;
    Finding {
        gain: mean * 100.0,
        err: ((t[1] / n - mean * mean) / n).sqrt() * 100.0,
        base: t[2] / n * 100.0,
        deals: c[0],
        unknown: c[2] as f64 / c[1].max(1) as f64,
    }
}
