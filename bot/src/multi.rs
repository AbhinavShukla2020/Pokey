//! Real-time solver for pots with three or more players (it also works with two).
//!
//! The street being played keeps every hand distinct and uses the real bet sizes. Later streets are
//! learned alongside it, with hands sharing strategies by bucket. Each iteration samples one hand
//! for every opponent and one runout, then updates the whole range of the player being trained.
//!
//! With more than two players no method guarantees an equilibrium, and an equilibrium does not
//! guarantee a profit. What this aims for, and what [`Multi::gain`] measures, is a set of
//! strategies that nobody can improve on much by changing their own play.

use crate::abstraction::{eff_behind, key, menu};
use crate::buckets::{Buckets, K};
use crate::cards::*;
use crate::eval::{bit, eval, mask};
use crate::flop::public_class;
use crate::game::*;
use crate::rng::Rng;
use rayon::prelude::*;
use std::collections::HashMap;
use std::sync::atomic::{AtomicU32, Ordering::Relaxed};
use std::sync::{Arc, RwLock};
use crate::clock::Instant;
use std::time::Duration;

struct Hand {
    combo: usize,
    cards: u64,
    w: f32,
}

enum Kid {
    Node(usize),
    /// The hand is over, or the next street begins.
    Leave(State),
}

pub struct Node {
    pub player: usize,
    pub acts: Vec<Action>,
    kids: Vec<Kid>,
    at: usize,
    lock: Option<Vec<f32>>,
    /// The action really taken here, on the path the hand has followed so far.
    real: Option<usize>,
}

type Block = Arc<[AtomicU32]>;

pub struct Multi {
    base: State,
    board: Vec<Card>,
    rake: Rake,
    hands: Vec<Vec<Hand>>,
    /// Running weight totals, for drawing hands.
    cum: Vec<Vec<f32>>,
    pub nodes: Vec<Node>,
    regret: Vec<AtomicU32>,
    avg: Vec<AtomicU32>,
    later: Vec<RwLock<HashMap<u64, Block>>>,
    iter: AtomicU32,
}

fn get(a: &AtomicU32) -> f32 {
    f32::from_bits(a.load(Relaxed))
}
fn add(a: &AtomicU32, x: f32) {
    a.store((get(a) + x).to_bits(), Relaxed);
}
fn zeros(n: usize) -> impl Iterator<Item = AtomicU32> {
    (0..n).map(|_| AtomicU32::new(0))
}

/// The average strategy of a later-street decision, as regrets with next to no weight behind them:
/// others play it as it is, and whoever trains on moves away quickly.
fn settled(b: &Block) -> Block {
    let half = b.len() / 2;
    let na = half / K;
    let mut v = vec![0.0f32; b.len()];
    for row in 0..K {
        for from in [half, 0] {
            let x: Vec<f32> = (0..na).map(|a| get(&b[from + a * K + row]).max(0.0)).collect();
            let sum: f32 = x.iter().sum();
            if sum > 0.0 {
                (0..na).for_each(|a| v[a * K + row] = x[a] / sum);
                break;
            }
        }
    }
    v.iter().map(|x| AtomicU32::new(x.to_bits())).collect()
}

/// One sampled deal, seen by the player being trained.
struct Run {
    p: usize,
    t: f32,
    learn: bool,
    /// Per hand that does not clash with the sampled cards: its row on each street from the root,
    /// its weight, and how it ranks against the opponents at showdown.
    rows: Vec<Vec<u32>>,
    w: Vec<f32>,
    rank: Vec<u8>,
    ranks: usize,
    /// Per opponent: row on each street, and showdown rank.
    foe: [[u32; 3]; MAXP],
    strength: [u32; MAXP],
    /// Kind of card that opened each street after the root.
    class: [u64; 3],
}

/// Bets considered on the street being solved, richest first; the first that fits is used.
struct Size {
    bet: &'static [f32],
    raises: u8,
    spr: f32,
}
const SIZES: [Size; 4] = [
    Size { bet: &[0.33, 0.75], raises: 2, spr: 1.5 },
    Size { bet: &[0.5], raises: 2, spr: 1.5 },
    Size { bet: &[0.5], raises: 1, spr: 1.0 },
    Size { bet: &[0.6], raises: 1, spr: 0.0 },
];
/// Chance that any hand takes the action we saw, however wrong that is in equilibrium. Without it
/// nothing would be learned about replying to an unexpected bet.
const TREMBLE: f32 = 0.02;
/// Work done however little time there is; a busy machine must not produce a random answer.
const MIN_ITERS: u32 = 150;
const MAX_NODES: usize = 1500;

fn options(s: &State, z: &Size) -> Vec<Action> {
    let call = s.to_call();
    let mut v = if call > 0 { vec![Action::Fold, Action::Call] } else { vec![Action::Call] };
    if !s.can_raise() {
        return v;
    }
    let max = eff_behind(s).min(s.max_to());
    let after = (s.pot() + call) as f32;
    let left = (max - s.cur_bet) as f32;
    let mut to = vec![];
    if left > 0.0 && s.raises <= z.raises {
        if s.raises < z.raises {
            for &f in if s.raises == 0 { z.bet } else { &[0.75] } {
                let x = (s.cur_bet + (after * f) as i32).max(s.min_to());
                to.push(if (x - s.cur_bet) as f32 > 0.67 * left { max } else { x });
            }
        }
        if left <= z.spr * after {
            to.push(max);
        }
    }
    to.sort_unstable();
    to.dedup();
    v.extend(to.into_iter().map(|x| s.legalize(Action::RaiseTo(x))));
    v
}

impl Multi {
    /// `base` is the table at the start of a street and `line` what has really happened since.
    pub fn new(base: State, board: &[Card], ranges: &[Range], rake: Rake, line: &[Action]) -> Option<Multi> {
        let mut m = SIZES.iter().find_map(|z| {
            Multi::with_menu(base, board, ranges, rake, MAX_NODES, &|s, hist| {
                let mut v = options(s, z);
                if let Some(&Action::RaiseTo(x)) = line.get(hist.len()).filter(|_| hist == &line[..hist.len()]) {
                    // The real size replaces any menu size too close to matter.
                    v.retain(|a| !matches!(a, Action::RaiseTo(y) if (*y as f32 / x as f32 - 1.0).abs() < 0.2));
                    v.push(Action::RaiseTo(x));
                }
                v
            })
        })?;
        let mut id = 0;
        for a in line {
            let n = &mut m.nodes[id];
            n.real = n.acts.iter().position(|x| x == a);
            match n.real.map(|i| &n.kids[i]) {
                Some(Kid::Node(k)) => id = *k,
                _ => break,
            }
        }
        Some(m)
    }

    /// Build with a custom menu, given the state and the actions so far on this street.
    pub fn with_menu(
        base: State,
        board: &[Card],
        ranges: &[Range],
        rake: Rake,
        max_nodes: usize,
        menu: &dyn Fn(&State, &[Action]) -> Vec<Action>,
    ) -> Option<Multi> {
        let dead = mask(board);
        let hands: Vec<Vec<Hand>> = (0..base.n as usize)
            .map(|p| {
                if !base.is_live(p) {
                    return vec![];
                }
                let all = COMBOS.iter().enumerate().map(|(c, &(a, b))| Hand { combo: c, cards: bit(a) | bit(b), w: ranges[p][c] });
                all.filter(|h| h.w > 0.0 && h.cards & dead == 0).collect()
            })
            .collect();
        if (0..base.n as usize).any(|p| base.is_live(p) && hands[p].is_empty()) {
            return None;
        }
        let cum = hands.iter().map(|h| h.iter().scan(0.0, |t, h| { *t += h.w; Some(*t) }).collect()).collect();
        let mut nodes = vec![];
        let mut size = 0;
        let mut b = Build { base, hands: &hands, menu, max_nodes, nodes: &mut nodes, size: &mut size };
        b.node(&base, &mut vec![])?;
        Some(Multi {
            base,
            board: board.to_vec(),
            rake,
            cum,
            nodes,
            regret: zeros(size).collect(),
            avg: zeros(size).collect(),
            hands,
            later: (0..64).map(|_| Default::default()).collect(),
            iter: AtomicU32::new(0),
        })
    }

    pub fn iterations(&self) -> u32 {
        self.iter.load(Relaxed)
    }

    fn actors(&self) -> Vec<usize> {
        (0..self.base.n as usize).filter(|&p| self.base.can_act(p)).collect()
    }

    pub fn solve(&self, bk: &Buckets, max_iters: u32, limit: Duration, seed: u64) {
        self.train(bk, &self.actors(), max_iters, limit, seed)
    }

    fn train(&self, bk: &Buckets, who: &[usize], max_iters: u32, limit: Duration, seed: u64) {
        let t0 = Instant::now();
        (0..rayon::current_num_threads()).into_par_iter().for_each(|j| {
            let mut rng = Rng::new(seed ^ (j as u64 + 1) << 32);
            for k in 1.. {
                let t = self.iter.fetch_add(1, Relaxed);
                if t >= max_iters || (t >= MIN_ITERS && t0.elapsed() >= limit) {
                    self.iter.fetch_sub(1, Relaxed);
                    break;
                }
                for &p in who {
                    if let Some(run) = self.sample(bk, p, t as f32 + 1.0, true, &mut rng) {
                        self.walk(0, &run, 1.0, &mut rng);
                    }
                    // Averages are taken over the whole street tree at once, so they carry no
                    // sampling noise. That is slow, hence only now and then.
                    if k % 24 == 0 {
                        let reach = vec![t as f32 + 1.0; self.hands[p].len()];
                        self.average(0, p, &reach);
                    }
                }
            }
        });
    }

    fn sample(&self, bk: &Buckets, p: usize, t: f32, learn: bool, rng: &mut Rng) -> Option<Run> {
        let n = self.base.n as usize;
        let known = mask(&self.board);
        let mut pick = [0usize; MAXP];
        // Draw every opponent's hand; any clash redraws them all, which keeps the odds right.
        let mut used = 0;
        for tries in 0.. {
            if tries == 500 {
                return None;
            }
            used = known;
            let ok = (0..n).filter(|&q| q != p && self.base.is_live(q)).all(|q| {
                let c = &self.cum[q];
                let x = rng.f32() * c[c.len() - 1];
                pick[q] = c.partition_point(|&y| y <= x).min(c.len() - 1);
                let h = self.hands[q][pick[q]].cards;
                let free = used & h == 0;
                used |= h;
                free
            });
            if ok {
                break;
            }
        }
        let mut board = self.board.clone();
        while board.len() < 5 {
            let c = rng.below(52) as u8;
            if used & bit(c) == 0 {
                used |= bit(c);
                board.push(c);
            }
        }
        used &= !known;
        let root = self.board.len();
        let full = mask(&board);
        let mut foe = [[0u32; 3]; MAXP];
        let mut strength = [0u32; MAXP];
        let live: Vec<usize> = (0..n).filter(|&q| q != p && self.base.is_live(q)).collect();
        for &q in &live {
            foe[q][0] = pick[q] as u32;
            strength[q] = eval(full | self.hands[q][pick[q]].cards);
        }
        let mine: Vec<(u32, &Hand)> =
            self.hands[p].iter().enumerate().filter(|(_, h)| h.cards & used == 0).map(|(i, h)| (i as u32, h)).collect();
        if mine.is_empty() {
            return None;
        }
        let mut rows = vec![mine.iter().map(|x| x.0).collect::<Vec<u32>>()];
        let mut class = [0; 3];
        for len in root + 1..=5 {
            let row = bk.row(&board[..len]);
            let s = len - root;
            class[s] = public_class(&board[..len - 1], board[len - 1]) as u64;
            let of = |h: &Hand| {
                let (a, b) = COMBOS[h.combo];
                row.get(a, b) as u32
            };
            rows.push(mine.iter().map(|x| of(x.1)).collect());
            live.iter().for_each(|&q| foe[q][s] = of(&self.hands[q][pick[q]]));
        }
        // Showdown ranks: opponents get odd numbers, our hands fall between or on them.
        let mut lv: Vec<u32> = live.iter().map(|&q| strength[q]).collect();
        lv.sort_unstable();
        lv.dedup();
        let rank_of = |x: u32| {
            let below = lv.partition_point(|&y| y < x);
            2 * below + (lv.get(below) == Some(&x)) as usize
        };
        let rank = mine.iter().map(|(_, h)| rank_of(eval(full | h.cards)) as u8).collect();
        live.iter().for_each(|&q| strength[q] = rank_of(strength[q]) as u32);
        let w = mine.iter().map(|x| x.1.w).collect();
        Some(Run { p, t, learn, rows, w, rank, ranks: 2 * lv.len() + 1, foe, strength, class })
    }

    /// Regret matching over `na` actions for one row.
    fn matched(reg: &[AtomicU32], width: usize, na: usize, row: usize, out: &mut [f32]) {
        let mut sum = 0.0;
        for a in 0..na {
            out[a] = get(&reg[a * width + row]).max(0.0);
            sum += out[a];
        }
        out[..na].iter_mut().for_each(|x| *x = if sum > 0.0 { *x / sum } else { 1.0 / na as f32 });
    }

    /// Strategy of one hand at a street node.
    fn play(&self, n: &Node, row: usize, learn: bool, out: &mut [f32]) {
        let (na, w) = (n.acts.len(), self.hands[n.player].len());
        if let Some(l) = &n.lock {
            (0..na).for_each(|a| out[a] = l[a * w + row]);
            return;
        }
        if !learn {
            let sum: f32 = (0..na).map(|a| get(&self.avg[n.at + a * w + row])).sum();
            if sum > 0.0 {
                (0..na).for_each(|a| out[a] = get(&self.avg[n.at + a * w + row]) / sum);
                return;
            }
        }
        Self::matched(&self.regret[n.at..], w, na, row, out);
    }

    /// Values of all our hands at a street node. `odds` corrects for sampling the real line more
    /// often than it is played.
    fn walk(&self, id: usize, r: &Run, odds: f32, rng: &mut Rng) -> Vec<f32> {
        let n = &self.nodes[id];
        let na = n.acts.len();
        let mut sig = [0.0; 16];
        let next = |a: usize, odds: f32, rng: &mut Rng| match &n.kids[a] {
            Kid::Node(k) => self.walk(*k, r, odds, rng),
            Kid::Leave(s) => self.leave(s, r, odds, rng),
        };
        if n.player != r.p {
            self.play(n, r.foe[n.player][0] as usize, r.learn, &mut sig);
            let Some(real) = n.real.filter(|_| r.learn) else {
                let a = rng.pick(&sig[..na]);
                return next(a, odds, rng);
            };
            sig[..na].iter_mut().for_each(|x| *x *= 1.0 - TREMBLE);
            sig[real] += TREMBLE;
            let a = if rng.f32() < 0.6 { real } else { rng.pick(&sig[..na]) };
            let drawn = 0.4 * sig[a] + if a == real { 0.6 } else { 0.0 };
            let x = sig[a] / drawn;
            let mut v = next(a, odds * x, rng);
            v.iter_mut().for_each(|v| *v *= x);
            return v;
        }
        let vals: Vec<Vec<f32>> = (0..na).map(|a| next(a, odds, rng)).collect();
        let w = self.hands[r.p].len();
        let mut out = vec![0.0; r.w.len()];
        for (j, &row) in r.rows[0].iter().enumerate() {
            let row = row as usize;
            self.play(n, row, r.learn, &mut sig);
            out[j] = (0..na).map(|a| sig[a] * vals[a][j]).sum();
            if r.learn && n.lock.is_none() {
                (0..na).for_each(|a| add(&self.regret[n.at + a * w + row], r.t * odds * (vals[a][j] - out[j])));
            }
        }
        out
    }

    /// Values once the betting on the street is over.
    fn leave(&self, s: &State, r: &Run, odds: f32, rng: &mut Rng) -> Vec<f32> {
        let m = r.w.len();
        let p = r.p;
        if !s.is_live(p) {
            return vec![-s.total[p] as f32; m];
        }
        if s.done {
            if s.live() == 1 {
                return vec![s.payoffs(&r.strength, self.rake)[p]; m];
            }
            let mut st = r.strength;
            let mut pay = [0.0; 2 * MAXP + 1];
            for (c, x) in pay[..r.ranks].iter_mut().enumerate() {
                st[p] = c as u32;
                *x = s.payoffs(&st, self.rake)[p];
            }
            return r.rank.iter().map(|&c| pay[c as usize]).collect();
        }
        let menu = menu(s);
        let na = menu.n;
        let depth = (s.street - self.base.street) as usize;
        let after = |a: usize| {
            let mut t = *s;
            t.apply(menu.act[a]);
            t
        };
        if na == 1 {
            return self.leave(&after(0), r, odds, rng);
        }
        let block = self.block(s, key(s, &menu), r.class[depth], na);
        let mut sig = [0.0; 16];
        let who = s.to_act as usize;
        if who != p {
            let row = r.foe[who][depth] as usize;
            Self::matched(&block, K, na, row, &mut sig);
            if r.learn {
                (0..na).for_each(|a| add(&block[(na + a) * K + row], r.t * odds * sig[a]));
            }
            let a = rng.pick(&sig[..na]);
            return self.leave(&after(a), r, odds, rng);
        }
        let vals: Vec<Vec<f32>> = (0..na).map(|a| self.leave(&after(a), r, odds, rng)).collect();
        let mut table = [[0.0f32; 8]; K];
        table.iter_mut().enumerate().for_each(|(b, t)| Self::matched(&block, K, na, b, t));
        let mut out = vec![0.0; m];
        for (j, &b) in r.rows[depth].iter().enumerate() {
            let sig = &table[b as usize];
            out[j] = (0..na).map(|a| sig[a] * vals[a][j]).sum();
            if r.learn {
                // Hands sharing a row count in proportion to how often they are held.
                (0..na).for_each(|a| add(&block[a * K + b as usize], r.t * odds * r.w[j] * (vals[a][j] - out[j])));
            }
        }
        out
    }

    /// Regrets, then summed strategies, of a later-street decision, shared by situations that are practically the same.
    fn block(&self, s: &State, key: u64, class: u64, na: usize) -> Block {
        let size = ((s.pot() as f32).log2() * 4.0).round() as u64;
        let mut h = key;
        for x in [s.folded as u64 | (s.allin as u64) << 16, s.to_act as u64 | class << 8 | size << 16 | (na as u64) << 32] {
            h = (h ^ x).wrapping_mul(0x9E37_79B9_7F4A_7C15);
            h ^= h >> 29;
        }
        let shard = &self.later[(h >> 58) as usize];
        if let Some(b) = shard.read().unwrap().get(&h) {
            return b.clone();
        }
        shard.write().unwrap().entry(h).or_insert_with(|| zeros(2 * K * na).collect()).clone()
    }

    fn average(&self, id: usize, p: usize, reach: &[f32]) {
        let n = &self.nodes[id];
        let na = n.acts.len();
        let go = |a: usize, reach: &[f32]| {
            if let Kid::Node(k) = n.kids[a] {
                self.average(k, p, reach);
            }
        };
        if n.player != p {
            (0..na).for_each(|a| go(a, reach));
            return;
        }
        let w = reach.len();
        let mut sig = [0.0; 16];
        let mut down = vec![0.0; na * w];
        for i in (0..w).filter(|&i| reach[i] > 0.0) {
            self.play(n, i, true, &mut sig);
            for a in 0..na {
                down[a * w + i] = reach[i] * sig[a];
                add(&self.avg[n.at + a * w + i], down[a * w + i]);
            }
        }
        (0..na).for_each(|a| go(a, &down[a * w..][..w]));
    }

    pub fn at(&self, path: &[usize]) -> &Node {
        &self.nodes[self.id(path)]
    }

    fn id(&self, path: &[usize]) -> usize {
        path.iter().fold(0, |n, &i| match self.nodes[n].kids[i] {
            Kid::Node(k) => k,
            _ => panic!("path leaves the street"),
        })
    }

    /// Path and table state of every decision on the street.
    pub fn states(&self) -> Vec<(Vec<usize>, State)> {
        let (mut out, mut todo) = (vec![], vec![(0, vec![], self.base)]);
        while let Some((id, path, s)) = todo.pop() {
            for (i, k) in self.nodes[id].kids.iter().enumerate() {
                if let Kid::Node(k) = k {
                    let (mut p, mut t) = (path.clone(), s);
                    p.push(i);
                    t.apply(self.nodes[id].acts[i]);
                    todo.push((*k, p, t));
                }
            }
            out.push((path, s));
        }
        out
    }

    /// Whether child `i` of a node is another decision on this street.
    pub fn has(&self, path: &[usize], i: usize) -> bool {
        matches!(self.at(path).kids[i], Kid::Node(_))
    }

    /// Average strategy of a combo at a street node.
    pub fn strategy(&self, path: &[usize], combo: usize) -> Option<Vec<f32>> {
        let n = self.at(path);
        let i = self.hands[n.player].binary_search_by_key(&combo, |h| h.combo).ok()?;
        let mut out = vec![0.0; n.acts.len()];
        self.play(n, i, false, &mut out);
        Some(out)
    }

    /// Fix the strategy at a street node: `strat(combo, action index)`, normalised here.
    pub fn lock(&mut self, path: &[usize], strat: impl Fn(usize, usize) -> f32) {
        let id = self.id(path);
        let n = &self.nodes[id];
        let (h, na) = (&self.hands[n.player], n.acts.len());
        let mut v = vec![0.0; na * h.len()];
        for (i, x) in h.iter().enumerate() {
            let row: Vec<f32> = (0..na).map(|a| strat(x.combo, a)).collect();
            let sum: f32 = row.iter().sum();
            (0..na).for_each(|a| v[a * h.len() + i] = if sum > 0.0 { row[a] / sum } else { 1.0 / na as f32 });
        }
        self.nodes[id].lock = Some(v);
    }

    /// Average chips won by a player from here on, relative to the start of the hand.
    fn value(&self, bk: &Buckets, p: usize, samples: usize, seed: u64) -> f64 {
        let (v, w) = (0..64u64)
            .into_par_iter()
            .map(|j| {
                let mut rng = Rng::new(seed ^ j << 40);
                let (mut v, mut w) = (0.0, 0.0);
                for _ in 0..samples / 64 {
                    let Some(r) = self.sample(bk, p, 1.0, false, &mut rng) else { continue };
                    v += self.walk(0, &r, 1.0, &mut rng).iter().zip(&r.w).map(|(v, w)| (v * w) as f64).sum::<f64>();
                    w += r.w.iter().map(|&w| w as f64).sum::<f64>();
                }
                (v, w)
            })
            .reduce(|| (0.0, 0.0), |a, b| (a.0 + b.0, a.1 + b.1));
        v / w
    }

    /// Chips a player could gain by changing only their own strategy, found by training them
    /// against the others' fixed play. The others keep their strategies on later streets too, where
    /// the attacker sees hands by bucket only, so before the river this is a lower bound. Lines the
    /// solve never reached are played at random by the others, which counts against them.
    pub fn gain(&self, bk: &Buckets, p: usize, limit: Duration, seed: u64) -> f64 {
        let nodes = self.nodes.iter().map(|n| {
            let w = self.hands[n.player].len();
            let mut out = [0.0; 16];
            let mut v = vec![0.0; n.acts.len() * w];
            for i in 0..w {
                self.play(n, i, false, &mut out);
                (0..n.acts.len()).for_each(|a| v[a * w + i] = out[a]);
            }
            let kids = n.kids.iter().map(|k| match k { Kid::Node(i) => Kid::Node(*i), Kid::Leave(s) => Kid::Leave(*s) }).collect();
            Node { player: n.player, acts: n.acts.clone(), kids, at: n.at, lock: Some(v), real: None }
        });
        let mut best = Multi {
            base: self.base,
            board: self.board.clone(),
            rake: self.rake,
            hands: self.hands.iter().map(|h| h.iter().map(|h| Hand { ..*h }).collect()).collect(),
            cum: self.cum.clone(),
            nodes: nodes.collect(),
            regret: zeros(self.regret.len()).collect(),
            avg: zeros(self.avg.len()).collect(),
            later: self.later.iter().map(|m| RwLock::new(m.read().unwrap().iter().map(|(k, b)| (*k, settled(b))).collect())).collect(),
            iter: AtomicU32::new(0),
        };
        // Everyone's average play first, then the same deals after the attacker has trained.
        let before = best.value(bk, p, 400_000, seed ^ 5);
        best.nodes.iter_mut().filter(|n| n.player == p).for_each(|n| n.lock = None);
        best.train(bk, &[p], u32::MAX, limit, seed);
        best.later.iter_mut().for_each(|m| m.get_mut().unwrap().values_mut().for_each(|b| *b = settled(b)));
        best.value(bk, p, 400_000, seed ^ 5) - before
    }
}

struct Build<'a> {
    base: State,
    hands: &'a [Vec<Hand>],
    menu: &'a dyn Fn(&State, &[Action]) -> Vec<Action>,
    max_nodes: usize,
    nodes: &'a mut Vec<Node>,
    size: &'a mut usize,
}

impl Build<'_> {
    fn node(&mut self, s: &State, hist: &mut Vec<Action>) -> Option<usize> {
        if self.nodes.len() >= self.max_nodes {
            return None;
        }
        let id = self.nodes.len();
        let player = s.to_act as usize;
        let mut acts = (self.menu)(s, hist);
        acts.sort_by_key(|a| match a { Action::Fold => -2, Action::Call => -1, Action::RaiseTo(x) => *x });
        acts.dedup();
        debug_assert!(acts.len() <= 16);
        let at = *self.size;
        *self.size += acts.len() * self.hands[player].len();
        self.nodes.push(Node { player, acts: acts.clone(), kids: vec![], at, lock: None, real: None });
        let mut kids = vec![];
        for a in acts {
            let mut t = *s;
            t.apply(a);
            kids.push(if t.done || t.street != self.base.street {
                Kid::Leave(t)
            } else {
                hist.push(a);
                let k = self.node(&t, hist);
                hist.pop();
                Kid::Node(k?)
            });
        }
        self.nodes[id].kids = kids;
        Some(id)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Folded money, side pots and showdown ranks agree with a direct count.
    #[test]
    fn all_in_values_match_equity() {
        // Three players all-in for different amounts on the turn: only the last one decides.
        let mut s = State::new(&[4000, 2000, 6000]);
        for a in [Action::RaiseTo(300), Action::Call, Action::Call, Action::Call, Action::Call, Action::Call] {
            s.apply(a);
        }
        assert_eq!(s.street, 2);
        s.apply(Action::RaiseTo(3700));
        s.apply(Action::Call);
        let board = parse_cards("Ah8d5c2s").unwrap();
        let hole = ["AcKc", "8h8s", "7h6h"].map(|h| parse_cards(h).unwrap());
        let ranges: Vec<Range> = hole
            .iter()
            .map(|h| { let mut r = vec![0.0; NC]; r[combo(h[0], h[1])] = 1.0; r })
            .collect();
        let m = Multi::new(s, &board, &ranges, Rake::NONE, &[]).unwrap();
        // Count every river by hand.
        let used = mask(&board) | hole.iter().fold(0, |x, h| x | mask(h));
        let rivers: Vec<u8> = (0..52).filter(|&c| used & bit(c) == 0).collect();
        let mut t = s;
        t.apply(Action::Call);
        let ev = rivers.iter().map(|&c| {
            let bd = mask(&board) | bit(c);
            let st: Vec<u32> = hole.iter().map(|h| eval(bd | mask(h))).collect();
            t.payoffs(&st, Rake::NONE)[2] as f64
        }).sum::<f64>() / rivers.len() as f64;
        let mut rng = Rng::new(1);
        let call = m.nodes[0].acts.iter().position(|a| *a == Action::Call).unwrap();
        let bk = Buckets::load_or_build(&std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("data/cache"));
        let (mut sum, mut n) = (0.0, 0);
        for _ in 0..40_000 {
            // No sample when the river is one of our own cards.
            let Some(r) = m.sample(&bk, 2, 1.0, false, &mut rng) else { continue };
            n += 1;
            let Kid::Leave(k) = &m.nodes[0].kids[call] else { panic!() };
            sum += m.leave(k, &r, 1.0, &mut rng)[0] as f64;
        }
        assert!((sum / n as f64 - ev).abs() < 60.0, "{} vs {ev}", sum / n as f64);
    }

    /// Nobody can gain much against a solved three-way river pot.
    #[test]
    fn three_way_river_is_stable() {
        let bk = Buckets::load_or_build(&std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("data/cache"));
        let mut s = State::new(&[3000; 3]);
        s.apply(Action::RaiseTo(500));
        (0..8).for_each(|_| s.apply(Action::Call));
        assert_eq!((s.street, s.live()), (3, 3));
        let r = parse_range("22+,A2s+,KTs+,QTs+,JTs,T9s,ATo+,KQo").unwrap();
        let m = Multi::new(s, &parse_cards("Ks9h5d3cTs").unwrap(), &[r.clone(), r.clone(), r], Rake::MICRO, &[]).unwrap();
        m.solve(&bk, 25_000, Duration::from_secs(20), 1);
        for p in 0..3 {
            let g = m.gain(&bk, p, Duration::from_secs(1), 3) / s.pot() as f64;
            assert!((-0.003..0.015).contains(&g), "player {p} could gain {g}");
        }
    }
}
