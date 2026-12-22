//! Real-time flop solver. A full flop tree is too big to solve while a table waits, so this keeps
//! every hand distinct on the flop, where the decision is, and lets hands share strategies by
//! bucket on the turn and river, which are re-solved exactly when they arrive.
//!
//! Each iteration samples one turn and river (public chance sampling) and updates whole ranges.

use crate::buckets::{Buckets, K};
use crate::cards::*;
use crate::eval::{bit, eval, mask};
use crate::rng::Rng;
use crate::solver::*;
use rayon::prelude::*;
use std::collections::HashMap;
use std::sync::atomic::{AtomicU32, Ordering::Relaxed};
use crate::clock::Instant;
use std::time::Duration;

/// Public runout classes that keep their own buckets: flush card, paired board, overcard, blank.
const CLASSES: usize = 4;

pub struct FlopSolver {
    pub spot: Spot,
    pub root: Node,
    hands: [Vec<Hand>; 2],
    same: [Vec<u16>; 2],
    regret: [Vec<AtomicU32>; 3],
    avg: Vec<AtomicU32>,
    locked: HashMap<usize, Vec<f32>>,
    real: HashMap<usize, usize>,
    iter: AtomicU32,
    /// A modelled opponent: total weight seen per row (to turn regrets into values), then their
    /// expected play once [`FlopSolver::exploit`] has worked it out.
    foe: Option<(usize, Lean)>,
    seen: [Vec<AtomicU32>; 3],
    model: [Vec<f32>; 3],
}

#[inline]
fn get(a: &AtomicU32) -> f32 {
    f32::from_bits(a.load(Relaxed))
}
#[inline]
fn add(a: &AtomicU32, x: f32) {
    a.store((get(a) + x).to_bits(), Relaxed);
}

/// One sampled runout.
struct Run {
    /// Row index of every hand per street; NONE when blocked by the runout.
    row: [[Vec<u32>; 2]; 2],
    ord: [Vec<(u32, u16)>; 2],
    t: f32,
}
/// Work done however little time there is; a busy machine must not produce a random answer.
const MIN_ITERS: u32 = 60;
const BLOCKED: u32 = u32::MAX;

pub(crate) fn public_class(before: &[Card], c: Card) -> usize {
    let suited = before.iter().filter(|&&x| suit(x) == suit(c)).count();
    if suited >= 2 {
        0
    } else if before.iter().any(|&x| rank(x) == rank(c)) {
        1
    } else if before.iter().all(|&x| rank(x) < rank(c)) {
        2
    } else {
        3
    }
}

impl FlopSolver {
    pub fn new(spot: Spot, sizes: &Sizes, line: &[Act]) -> Option<FlopSolver> {
        if spot.board.len() != 3 {
            return None;
        }
        let (hands, same, _) = deal_hands(&spot)?;
        let w = K * CLASSES;
        let width = [[hands[0].len(), hands[1].len()], [w; 2], [w; 2]];
        let mut b = Builder { spot: &spot, sizes: [sizes; 2], line, used: [0; 3], width };
        let root = b.build();
        let real = real_line(&root, &spot, line);
        let mk = |n: usize| (0..n).map(|_| AtomicU32::new(0)).collect::<Vec<_>>();
        let regret = b.used.map(mk);
        let avg = mk(b.used[0]);
        Some(FlopSolver { spot, root, hands, same, regret, avg, locked: HashMap::new(), real, iter: AtomicU32::new(0), foe: None, seen: Default::default(), model: Default::default() })
    }

    /// Declare a modelled opponent before the first [`FlopSolver::solve`].
    pub fn expect(&mut self, foe: usize, lean: Lean) {
        self.foe = Some((foe, lean));
        self.seen = [0, 1, 2].map(|s| (0..self.regret[s].len()).map(|_| AtomicU32::new(0)).collect());
    }

    /// Turn the solution so far into a model of the declared opponent and start over against it.
    /// Call [`FlopSolver::solve`] again afterwards. See [`Solver::exploit`].
    pub fn exploit(&mut self) {
        let Some((foe, lean)) = self.foe else { return };
        let mut model = [0, 1, 2].map(|s| vec![0.0f32; self.regret[s].len()]);
        let mut todo = vec![(&self.root, 0)];
        while let Some((n, s)) = todo.pop() {
            for k in &n.kids {
                match k {
                    Kid::Node(k) => todo.push((k, s)),
                    Kid::Deal(k, _) => todo.push((k, s + 1)),
                    _ => {}
                }
            }
            if n.player != foe {
                continue;
            }
            let na = n.acts.len();
            let w = if s == 0 { self.hands[foe].len() } else { K * CLASSES };
            let pot = (self.spot.pot + n.put[0] + n.put[1]) as f32;
            let (mut g, mut q, mut o) = (vec![0.0; na], vec![0.0; na], vec![0.0; na]);
            for r in 0..w {
                let seen = get(&self.seen[s][n.at + r]);
                let src = if s == 0 { &self.avg } else { &self.regret[s] };
                (0..na).for_each(|a| g[a] = get(&src[n.at + a * w + r]).max(0.0));
                let sum: f32 = g.iter().sum();
                g.iter_mut().for_each(|x| *x = if sum > 0.0 { *x / sum } else { 1.0 / na as f32 });
                (0..na).for_each(|a| q[a] = if seen > 0.0 { get(&self.regret[s][n.at + a * w + r]) / seen / pot } else { 0.0 });
                crate::exploit::model(&g, &q, |a| lean.theta(&n.acts, a), &mut o);
                (0..na).for_each(|a| model[s][n.at + a * w + r] = o[a]);
            }
        }
        self.model = model;
        self.seen = Default::default();
        self.regret.iter().chain([&self.avg]).flatten().for_each(|x| x.store(0, Relaxed));
        self.iter.store(0, Relaxed);
    }

    pub fn iterations(&self) -> u32 {
        self.iter.load(Relaxed)
    }

    pub fn solve(&self, bk: &Buckets, max_iters: u32, limit: Duration, seed: u64) {
        let t0 = Instant::now();
        (0..rayon::current_num_threads()).into_par_iter().for_each(|j| {
            let mut rng = Rng::new(seed ^ (j as u64) << 32);
            let dead = mask(&self.spot.board);
            let mut deck: Vec<u8> = (0..52).filter(|&c| dead & bit(c) == 0).collect();
            loop {
                let t = self.iter.fetch_add(1, Relaxed);
                if t >= max_iters || (t >= MIN_ITERS && t0.elapsed() >= limit) {
                    self.iter.fetch_sub(1, Relaxed);
                    break;
                }
                rng.partial_shuffle(&mut deck, 2);
                let run = self.sample(bk, deck[0], deck[1], t);
                for p in 0..2 {
                    let reach: Vec<f32> = self.hands[1 - p].iter().map(|h| h.w).collect();
                    self.walk(&self.root, p, &reach, 0, &run);
                }
            }
        });
    }

    fn sample(&self, bk: &Buckets, t: Card, r: Card, iter: u32) -> Run {
        let mut bd = self.spot.board.clone();
        let mut row = [[vec![], vec![]], [vec![], vec![]]];
        let mut dead = 0;
        for (s, c) in [t, r].into_iter().enumerate() {
            let cls = public_class(&bd, c);
            bd.push(c);
            dead |= bit(c);
            let tab = bk.row(&bd);
            for p in 0..2 {
                row[s][p] = self.hands[p]
                    .iter()
                    .map(|h| {
                        if dead & (bit(h.a) | bit(h.b)) != 0 { BLOCKED } else { (cls * K + tab.get(h.a, h.b)) as u32 }
                    })
                    .collect();
            }
        }
        let m = mask(&bd);
        let ord = [0, 1].map(|p| {
            let mut v: Vec<(u32, u16)> = self.hands[p]
                .iter()
                .enumerate()
                .filter(|(i, _)| row[1][p][*i] != BLOCKED)
                .map(|(i, h)| (eval(m | bit(h.a) | bit(h.b)), i as u16))
                .collect();
            v.sort_unstable();
            v
        });
        Run { row, ord, t: iter as f32 + 1.0 }
    }

    /// Strategy of every hand at a node, action-major, from regret matching.
    fn sigma(&self, n: &Node, s: usize, run: &Run) -> Vec<f32> {
        let (na, nh) = (n.acts.len(), self.hands[n.player].len());
        if s == 0 {
            if let Some(l) = self.locked.get(&n.at) {
                return l.clone();
            }
        }
        let w = if s == 0 { nh } else { K * CLASSES };
        let reg = &self.regret[s][n.at..n.at + na * w];
        let mut out = vec![0.0; na * nh];
        for i in 0..nh {
            let r = if s == 0 { i } else { run.row[s - 1][n.player][i] as usize };
            if r == BLOCKED as usize {
                continue;
            }
            let mut sum = 0.0;
            for a in 0..na {
                let x = get(&reg[a * w + r]).max(0.0);
                out[a * nh + i] = x;
                sum += x;
            }
            for a in 0..na {
                out[a * nh + i] = if sum > 0.0 { out[a * nh + i] / sum } else { 1.0 / na as f32 };
            }
            if let Some((_, l)) = self.foe.filter(|f| f.0 == n.player && !self.model[s].is_empty()) {
                for a in 0..na {
                    let x = &mut out[a * nh + i];
                    *x = *x * (1.0 - l.trust) + self.model[s][n.at + a * w + r] * l.trust;
                }
            }
        }
        out
    }

    fn walk(&self, n: &Node, p: usize, opp: &[f32], s: usize, run: &Run) -> Vec<f32> {
        let nh = self.hands[p].len();
        let ns = self.hands[n.player].len();
        let sig = self.sigma(n, s, run);
        let locked = s == 0 && self.locked.contains_key(&n.at);
        let mut out = vec![0.0f32; nh];
        if n.player == p {
            let vals: Vec<Vec<f32>> = n.kids.iter().map(|k| self.kid(k, p, opp, s, run)).collect();
            for (a, v) in vals.iter().enumerate() {
                let g = &sig[a * nh..][..nh];
                (0..nh).for_each(|i| out[i] += g[i] * v[i]);
            }
            if !locked {
                let w = if s == 0 { nh } else { K * CLASSES };
                if self.foe.is_some_and(|f| f.0 == p) && !self.seen[s].is_empty() {
                    let den = compat(&self.hands[p], &self.hands[1 - p], &self.same[p], opp);
                    for i in 0..nh {
                        let r = if s == 0 { i as u32 } else { run.row[s - 1][p][i] };
                        if r != BLOCKED {
                            let own = if s == 0 { 1.0 } else { self.hands[p][i].w };
                            add(&self.seen[s][n.at + r as usize], run.t * own * den[i]);
                        }
                    }
                }
                for (a, v) in vals.iter().enumerate() {
                    let reg = &self.regret[s][n.at + a * w..][..w];
                    if s == 0 {
                        (0..nh).for_each(|i| add(&reg[i], run.t * (v[i] - out[i])));
                    } else {
                        let row = &run.row[s - 1][p];
                        for i in (0..nh).filter(|&i| row[i] != BLOCKED) {
                            // Hands sharing a row count in proportion to how often they are held.
                            add(&reg[row[i] as usize], run.t * self.hands[p][i].w * (v[i] - out[i]));
                        }
                    }
                }
            }
        } else {
            if s == 0 && !locked {
                for (a, g) in self.avg[n.at..n.at + n.acts.len() * ns].chunks(ns).enumerate() {
                    (0..ns).for_each(|i| add(&g[i], run.t * sig[a * ns + i] * opp[i]));
                }
            }
            let real = if s == 0 && !locked { self.real.get(&n.at).copied() } else { None };
            for (a, k) in n.kids.iter().enumerate() {
                let r = onward(&sig[a * ns..][..ns], opp, a, real);
                let v = self.kid(k, p, &r, s, run);
                out.iter_mut().zip(&v).for_each(|(o, x)| *o += x);
            }
        }
        out
    }

    /// Move to the next street's sampled card: drop blocked hands and correct for sampling odds.
    fn deal(&self, p: usize, opp: &[f32], s: usize, run: &Run, f: impl Fn(&[f32]) -> Vec<f32>) -> Vec<f32> {
        let r: Vec<f32> =
            opp.iter().zip(&run.row[s][1 - p]).map(|(&x, &b)| if b == BLOCKED { 0.0 } else { x }).collect();
        let mut v = f(&r);
        let w = [49.0 / 45.0, 48.0 / 44.0][s];
        v.iter_mut().zip(&run.row[s][p]).for_each(|(x, &b)| *x = if b == BLOCKED { 0.0 } else { *x * w });
        v
    }

    fn kid(&self, k: &Kid, p: usize, opp: &[f32], s: usize, run: &Run) -> Vec<f32> {
        let sp = &self.spot;
        match k {
            Kid::Node(n) => self.walk(n, p, opp, s, run),
            Kid::Deal(n, _) => self.deal(p, opp, s, run, |r| self.walk(n, p, r, s + 1, run)),
            Kid::Fold(f, put) => {
                let m = put[0].min(put[1]);
                let pot = (sp.pot + 2 * m) as f32;
                let x = if *f == p { -put[p] as f32 } else { pot - sp.rake.of(pot) - m as f32 };
                let mut v = compat(&self.hands[p], &self.hands[1 - p], &self.same[p], opp);
                v.iter_mut().for_each(|v| *v *= x);
                v
            }
            Kid::Show(put) => self.show(p, opp, s, run, *put),
        }
    }

    fn show(&self, p: usize, opp: &[f32], s: usize, run: &Run, put: [i32; 2]) -> Vec<f32> {
        if s < 2 {
            return self.deal(p, opp, s, run, |r| self.show(p, r, s + 1, run, put));
        }
        let m = put[0].min(put[1]);
        let pot = (self.spot.pot + 2 * m) as f32;
        let net = pot - self.spot.rake.of(pot);
        let m = m as f32;
        let (h, o) = (&self.hands[p], &self.hands[1 - p]);
        showdown(h, o, &run.ord[p], &run.ord[1 - p], &self.same[p], opp, net - m, net * 0.5 - m, -m)
    }

    pub fn at(&self, path: &[usize]) -> &Node {
        path.iter().fold(&self.root, |n, &i| match &n.kids[i] {
            Kid::Node(k) => k,
            _ => panic!("path leaves the flop"),
        })
    }

    /// Average strategy of a combo at a flop node.
    pub fn strategy(&self, path: &[usize], combo: usize) -> Option<Vec<f32>> {
        let n = self.at(path);
        let nh = self.hands[n.player].len();
        let i = self.hands[n.player].iter().position(|h| h.combo == combo)?;
        if let Some(l) = self.locked.get(&n.at) {
            return Some((0..n.acts.len()).map(|a| l[a * nh + i]).collect());
        }
        let v: Vec<f32> = (0..n.acts.len()).map(|a| get(&self.avg[n.at + a * nh + i])).collect();
        let sum: f32 = v.iter().sum();
        Some(v.iter().map(|x| if sum > 0.0 { x / sum } else { 1.0 / v.len() as f32 }).collect())
    }

    /// Fix the strategy at a flop node; see [`Solver::lock`].
    pub fn lock(&mut self, path: &[usize], strat: impl Fn(usize, usize) -> f32) {
        let n = self.at(path);
        let (at, pl, na) = (n.at, n.player, n.acts.len());
        let nh = self.hands[pl].len();
        let mut v = vec![0.0; na * nh];
        for i in 0..nh {
            let row: Vec<f32> = (0..na).map(|a| strat(self.hands[pl][i].combo, a)).collect();
            let sum: f32 = row.iter().sum();
            (0..na).for_each(|a| v[a * nh + i] = if sum > 0.0 { row[a] / sum } else { 1.0 / na as f32 });
        }
        self.locked.insert(at, v);
    }
}

/// Paths of every decision node on the root street.
pub fn street_paths(root: &Node) -> Vec<Vec<usize>> {
    fn rec(n: &Node, cur: &mut Vec<usize>, out: &mut Vec<Vec<usize>>) {
        out.push(cur.clone());
        for (i, k) in n.kids.iter().enumerate() {
            if let Kid::Node(k) = k {
                cur.push(i);
                rec(k, cur, out);
                cur.pop();
            }
        }
    }
    let mut out = vec![];
    rec(root, &mut vec![], &mut out);
    out
}
