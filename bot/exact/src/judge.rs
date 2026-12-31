//! What one player could win against the fast solver's play, for wide ranges and from the flop on.
//!
//! The others' play is fixed, so a best response needs no solving: one pass over all cards and lines
//! gives, for every player and hand, the value of their own play and of the best reply. Nothing is
//! grouped. Two things are not exact, and both are reported: lines the others hardly ever take are
//! left out (`least`, with a bound on what that can change), and on the flop the turn cards may be a
//! sample.

use crate::fast::Multi;
use crate::showdown::Hands;
use pokey_bot::{abstraction, buckets::*, cards::*, eval::*, game::*};
use rayon::prelude::*;
use std::sync::{Mutex, OnceLock};

/// Exactly three players are dealt in.
const N: usize = 3;
/// 52 cards, padded to whole vectors.
const W: usize = 56;

/// Weights of a set of hands: total, by card, by pair of cards.
#[derive(Clone)]
struct Set {
    n: f32,
    s: [f32; W],
    m: [[f32; W]; 52],
}
impl Set {
    const EMPTY: Set = Set { n: 0.0, s: [0.0; W], m: [[0.0; W]; 52] };
    #[inline]
    fn add(&mut self, (a, b): (u8, u8), x: f32) {
        let (a, b) = (a as usize, b as usize);
        self.n += x;
        self.s[a] += x;
        self.s[b] += x;
        self.m[a][b] += x;
        self.m[b][a] += x;
    }
    #[inline]
    fn free(&self, a: usize, b: usize) -> f32 {
        self.n - self.s[a] - self.s[b] + self.m[a][b]
    }
}

/// Weight of the pairs from two sets that clash neither with hand (a, b) nor with each other, before
/// identical pairs are put back in. See `showdown.rs`.
#[inline]
fn pairs(x: &Set, y: &Set, a: usize, b: usize) -> f32 {
    let (xa, xb, ya, yb) = (&x.m[a], &x.m[b], &y.m[a], &y.m[b]);
    let mut lanes = [0.0f32; 8];
    for k in 0..W / 8 {
        for l in 0..8 {
            let c = k * 8 + l;
            lanes[l] += (x.s[c] - xa[c] - xb[c]) * (y.s[c] - ya[c] - yb[c]);
        }
    }
    let shared = lanes.iter().sum::<f32>() - (x.s[a] - xb[a]) * (y.s[a] - yb[a]) - (x.s[b] - xa[b]) * (y.s[b] - ya[b]);
    x.free(a, b) * y.free(a, b) - shared
}

struct Scratch {
    /// First opponent's hands weighted by payoff, one set for each class of the second's hands below.
    z: [Set; 3],
    /// Second opponent's hands: all, weaker than ours, level with ours.
    y: [Set; 3],
    /// Hands both hold.
    same: Set,
    twin: Vec<f32>,
}
thread_local!(static SCRATCH: std::cell::RefCell<Box<Scratch>> = std::cell::RefCell::new(Box::new(Scratch {
    z: [Set::EMPTY; 3], y: [Set::EMPTY; 3], same: Set::EMPTY, twin: vec![0.0; NC],
})));

/// Hands on a full board, weakest first, with their rank, by player.
type Order = [Vec<(u32, u32)>; N];
type Reach = [Vec<f32>; N];

struct Foe<'a> {
    h: &'a Hands,
    r: &'a [f32],
    order: &'a [(u32, u32)],
}

/// The same payoff whatever the cards.
fn flat(me: &Hands, f: [Foe; 2], pay: f32) -> Vec<f32> {
    SCRATCH.with_borrow_mut(|t| {
        let Scratch { z, y, same, twin } = &mut **t;
        z[0] = Set::EMPTY;
        y[0] = Set::EMPTY;
        *same = Set::EMPTY;
        twins(&f, twin);
        for (i, &x) in f[0].r.iter().enumerate().filter(|x| *x.1 > 0.0) {
            z[0].add(f[0].h.cards[i], x);
            same.add(f[0].h.cards[i], twin[f[0].h.combo[i]]);
        }
        f[1].r.iter().enumerate().filter(|x| *x.1 > 0.0).for_each(|(i, &x)| y[0].add(f[1].h.cards[i], x));
        me.cards.iter().map(|&(a, b)| pay * (pairs(&z[0], &y[0], a as usize, b as usize) + same.free(a as usize, b as usize))).collect()
    })
}

/// Product of the two opponents' weights by combo.
fn twins(f: &[Foe; 2], twin: &mut [f32]) {
    twin.fill(0.0);
    f[0].h.combo.iter().zip(f[0].r).for_each(|(&c, &x)| twin[c] = x);
    let mut both = vec![];
    f[1].h.combo.iter().zip(f[1].r).for_each(|(&c, &x)| both.push((c, twin[c] * x)));
    twin.fill(0.0);
    both.into_iter().for_each(|(c, x)| twin[c] = x);
}

/// Values of our hands at showdown. `pay` by class of the first opponent's hand and then the second's:
/// 0 stronger than ours, 1 weaker, 2 level.
fn showdown(me: &Hands, mine: &[(u32, u32)], mut f: [Foe; 2], mut pay: [[f32; 3]; 3]) -> Vec<f32> {
    if (0..3).all(|j| pay[0][j] == pay[1][j] && pay[0][j] == pay[2][j]) {
        // Only the second one's hand matters: let them be first.
        f.swap(0, 1);
        pay = std::array::from_fn(|i| std::array::from_fn(|j| pay[j][i]));
    }
    // By class of the first: weight in each of the three sums (all, weaker, level hands of the second).
    let z_of: [[f32; 3]; 3] = std::array::from_fn(|i| [pay[i][0], pay[i][1] - pay[i][0], pay[i][2] - pay[i][0]]);
    let used: [bool; 3] = std::array::from_fn(|d| (0..3).any(|i| z_of[i][d] != 0.0));
    let mut out = vec![0.0; me.w.len()];
    SCRATCH.with_borrow_mut(|t| {
        let Scratch { z, y, same, twin } = &mut **t;
        for d in (0..3).filter(|&d| used[d]) {
            z[d] = Set::EMPTY;
            y[d] = Set::EMPTY;
        }
        *same = Set::EMPTY;
        twins(&f, twin);
        let first = |z: &mut [Set; 3], same: &mut Set, i: u32, from: Option<usize>, to: usize| {
            let i = i as usize;
            let x = f[0].r[i];
            if x > 0.0 {
                for d in (0..3).filter(|&d| used[d]) {
                    let w = z_of[to][d] - from.map_or(0.0, |c| z_of[c][d]);
                    if w != 0.0 {
                        z[d].add(f[0].h.cards[i], x * w);
                    }
                }
                let t = twin[f[0].h.combo[i]];
                if t > 0.0 {
                    same.add(f[0].h.cards[i], t * (pay[to][to] - from.map_or(0.0, |c| pay[c][c])));
                }
            }
        };
        let second = |y: &mut [Set; 3], i: u32, d: usize, sign: f32| {
            let x = f[1].r[i as usize];
            if x > 0.0 && used[d] {
                y[d].add(f[1].h.cards[i as usize], sign * x);
            }
        };
        f[0].order.iter().for_each(|x| first(z, same, x.1, None, 0));
        f[1].order.iter().for_each(|x| second(y, x.1, 0, 1.0));
        let (mut p, mut q) = ([0; 2], [0; 2]); // start and end of the level hands
        let mut last = 0;
        for &(rank, i) in mine {
            if rank != last {
                last = rank;
                let o = f[0].order;
                o[p[0]..p[1]].iter().for_each(|x| first(z, same, x.1, Some(2), 1));
                p[0] = p[1];
                while p[0] < o.len() && o[p[0]].0 < rank {
                    first(z, same, o[p[0]].1, Some(0), 1);
                    p[0] += 1;
                }
                p[1] = p[0];
                while p[1] < o.len() && o[p[1]].0 == rank {
                    first(z, same, o[p[1]].1, Some(0), 2);
                    p[1] += 1;
                }
                if used[1] || used[2] {
                    let o = f[1].order;
                    if used[2] {
                        // Level hands are few: start afresh, which also keeps rounding out.
                        y[2] = Set::EMPTY;
                    }
                    o[q[0]..q[1]].iter().for_each(|x| second(y, x.1, 1, 1.0));
                    q[0] = q[1];
                    while q[0] < o.len() && o[q[0]].0 < rank {
                        second(y, o[q[0]].1, 1, 1.0);
                        q[0] += 1;
                    }
                    q[1] = q[0];
                    while q[1] < o.len() && o[q[1]].0 == rank {
                        second(y, o[q[1]].1, 2, 1.0);
                        q[1] += 1;
                    }
                }
            }
            let i = i as usize;
            let (a, b) = (me.cards[i].0 as usize, me.cards[i].1 as usize);
            let mut v = same.free(a, b) + if used[0] { pairs(&z[0], &y[0], a, b) } else { 0.0 };
            if used[1] {
                v += pairs(&z[1], &y[1], a, b);
            }
            if used[2] && q[1] > q[0] {
                v += pairs(&z[2], &y[2], a, b);
            }
            out[i] = v;
        }
    });
    out
}

/// By player: value of each hand with their own play, and with the best reply, times the others' weights.
type Vals = [[Vec<f32>; 2]; N];

fn add(to: &mut Vals, v: &Vals, x: f32) {
    to.iter_mut().flatten().zip(v.iter().flatten()).for_each(|(o, v)| o.iter_mut().zip(v).for_each(|(o, v)| *o += v * x));
}

/// A solve whose play is being followed.
struct Source<'a> {
    m: &'a Multi,
    street: u8,
    /// Cards on the board when it was made.
    cards: usize,
    /// By player: which of our hands its hands are.
    at: [Vec<usize>; N],
}

pub struct Judge<'a> {
    pub base: State,
    pub board: Vec<Card>,
    pub hands: [Hands; N],
    seats: [usize; N],
    rake: Rake,
    bk: &'a Buckets,
    /// Lines the others take less often than this are left out.
    pub least: f64,
    /// Solve again with this many iterations when the turn, and when the river, comes.
    pub again: [Option<u32>; 2],
    /// Lines rarer than this keep the play learned earlier instead of being solved again.
    pub again_from: f64,
    /// Offer the sizes of a street solved for itself when solving again, as the app does, and not those of a street inside a bigger solve.
    pub again_own: bool,
    orders: Vec<OnceLock<Order>>,
    /// At most how much the lines left out are worth, by player, in chips.
    missed: Mutex<[f64; N]>,
}

/// Where the first street ends and cards come.
struct Leaf {
    state: State,
    reach: Reach,
}
enum Tree {
    /// Player, their strategy by action and hand, and what follows.
    Act(usize, Vec<f32>, Vec<Tree>),
    End(Vals),
    Leaf(usize),
}

/// Results for one next card: by leaf.
pub struct Dealt {
    pub card: Card,
    vals: Vec<Vals>,
}

#[derive(Clone, Copy, Debug, Default)]
pub struct Verdict {
    pub ev: f64,
    /// Best reply on every street, on the first only, and on later ones only.
    pub total: f64,
    pub street: f64,
    pub later: f64,
}

/// The first street of a solve, ready to be judged card by card.
pub struct Case<'a> {
    pub j: &'a Judge<'a>,
    src: Source<'a>,
    tree: Tree,
    leaves: Vec<Leaf>,
}

impl<'a> Judge<'a> {
    pub fn new(base: State, board: &[Card], ranges: &[Range], rake: Rake, bk: &'a Buckets) -> Judge<'a> {
        assert!((3..=4).contains(&board.len()) && board.len() == base.street as usize + 2, "flop or turn only");
        let live: Vec<usize> = (0..base.n as usize).filter(|&p| base.is_live(p)).collect();
        let seats: [usize; N] = live.try_into().expect("three players");
        let dead = mask(board);
        let hands = seats.map(|p| {
            let mut h = Hands { combo: vec![], cards: vec![], bits: vec![], w: vec![] };
            for (c, &(a, b)) in COMBOS.iter().enumerate() {
                let m = bit(a) | bit(b);
                if ranges[p][c] > 0.0 && m & dead == 0 {
                    h.combo.push(c);
                    h.cards.push((a, b));
                    h.bits.push(m);
                    h.w.push(ranges[p][c] as f64);
                }
            }
            h
        });
        Judge { base, board: board.to_vec(), hands, seats, rake, bk, least: 1e-6, again: [None; 2], again_from: 5e-4, again_own: false, orders: (0..52 * 52).map(|_| OnceLock::new()).collect(), missed: Default::default() }
    }

    fn start(&self) -> Reach {
        std::array::from_fn(|k| self.hands[k].w.iter().map(|&x| x as f32).collect())
    }

    fn order(&self, board: &[Card]) -> &Order {
        let new = &board[self.board.len()..];
        let (a, b) = if new.len() == 2 { (new[0].min(new[1]), new[0].max(new[1])) } else { (0, new[0]) };
        self.orders[a as usize * 52 + b as usize].get_or_init(|| {
            let full = mask(board);
            std::array::from_fn(|k| {
                let h = &self.hands[k];
                let mut o: Vec<(u32, u32)> =
                    h.bits.iter().enumerate().filter(|x| x.1 & full == 0).map(|(i, &b)| (eval(full | b), i as u32)).collect();
                o.sort_unstable();
                o
            })
        })
    }

    fn end(&self, s: &State, board: &[Card], reach: &Reach) -> Vals {
        std::array::from_fn(|k| {
            let p = self.seats[k];
            let [f, g] = [(k + 1) % N, (k + 2) % N];
            let foe = |q: usize, order| Foe { h: &self.hands[q], r: &reach[q], order };
            let v = if !s.is_live(p) || s.live() == 1 {
                let x = if s.is_live(p) { s.payoffs(&[0; MAXP], self.rake)[p] } else { -s.total[p] as f32 };
                flat(&self.hands[k], [foe(f, &[]), foe(g, &[])], x)
            } else {
                let o = self.order(board);
                // Our strength is 1; stronger, weaker and level opponents have 2, 0 and 1.
                let pay = [2, 0, 1].map(|a| {
                    [2, 0, 1].map(|b| {
                        let mut st = [0u32; MAXP];
                        (st[p], st[self.seats[f]], st[self.seats[g]]) = (1, a, b);
                        s.payoffs(&st, self.rake)[p]
                    })
                });
                showdown(&self.hands[k], &o[k], [foe(f, &o[f]), foe(g, &o[g])], pay)
            };
            [v.clone(), v]
        })
    }

    fn source(&self, m: &'a Multi, s: &State, board: &[Card], reach: &Reach) -> Source<'a> {
        Self::source_of(m, &self.hands, s, board, reach)
    }

    fn source_of<'b>(m: &'b Multi, hands: &[Hands; N], s: &State, board: &[Card], reach: &Reach) -> Source<'b> {
        let dead = mask(board);
        let at = std::array::from_fn(|k| (0..reach[k].len()).filter(|&i| reach[k][i] > 0.0 && hands[k].bits[i] & dead == 0).collect());
        Source { m, street: s.street, cards: board.len(), at }
    }

    /// Strategy at a decision, by action and hand. Hands the solve did not have play evenly.
    fn play(&self, src: &Source, s: &State, path: &[usize], board: &[Card], na: usize) -> Vec<f32> {
        let k = self.seats.iter().position(|&p| p == s.to_act as usize).unwrap();
        let w = self.hands[k].w.len();
        let mut out = vec![1.0 / na as f32; na * w];
        let at = &src.at[k];
        if s.street == src.street {
            for &i in at {
                let v = src.m.strategy(path, self.hands[k].combo[i]).unwrap();
                let sum: f32 = v.iter().sum();
                (0..na).for_each(|a| out[a * w + i] = v[a] / sum);
            }
        } else {
            let v = src.m.later_play(self.bk, s, &board[src.cards..]);
            assert_eq!(v.len(), na * at.len(), "hands differ");
            for (j, &i) in at.iter().enumerate() {
                (0..na).for_each(|a| out[a * w + i] = v[a * at.len() + j]);
            }
        }
        out
    }

    fn zero(&self) -> Vals {
        std::array::from_fn(|k| std::array::from_fn(|_| vec![0.0; self.hands[k].w.len()]))
    }

    /// By player: how often the other two get here, compared with how they started.
    fn others(&self, reach: &Reach) -> [f64; N] {
        let share: [f64; N] = std::array::from_fn(|k| reach[k].iter().map(|&x| x as f64).sum::<f64>() / self.hands[k].w.iter().sum::<f64>());
        [share[1] * share[2], share[0] * share[2], share[0] * share[1]]
    }

    /// Whether anybody's reply here still matters; if not, note how much that could be.
    fn matters(&self, s: &State, reach: &Reach, odds: f64) -> bool {
        let others = self.others(reach);
        if others.iter().any(|&x| x >= self.least) {
            return true;
        }
        let most = self.seats.map(|p| (s.stack[p] + s.total[p]) as f64);
        let mut m = self.missed.lock().unwrap();
        for k in 0..N {
            // No more than all of our chips lost, or everybody's won.
            m[k] += odds * others[k] * (most.iter().sum::<f64>());
        }
        false
    }

    /// Everything from a decision, the end of a hand, or the end of a street on.
    fn node(&self, src: &Source, s: &State, path: &mut Vec<usize>, board: &[Card], reach: &Reach, odds: f64) -> Vals {
        if s.done && (s.live() == 1 || board.len() == 5) {
            return self.end(s, board, reach);
        }
        if !self.matters(s, reach, odds) {
            return self.zero();
        }
        if s.done || board.len() < s.street as usize + 2 {
            let free: Vec<Card> = (0..52).filter(|c| !board.contains(c)).collect();
            let share = 1.0 / (52 - board.len() - 2 * N) as f32;
            return free
                .par_iter()
                .fold(|| self.zero(), |mut out, &c| {
                    add(&mut out, &self.after(src, s, board, c, reach, odds * share as f64), share);
                    out
                })
                .reduce(|| self.zero(), |mut a, b| { add(&mut a, &b, 1.0); a });
        }
        let acts: Vec<Action> = if s.street == src.street { src.m.at(path).acts.clone() } else { let m = abstraction::menu(s); m.act[..m.n].to_vec() };
        let next = |a: usize, path: &mut Vec<usize>, reach: &Reach| {
            let mut t = *s;
            t.apply(acts[a]);
            path.push(a);
            let v = self.node(src, &t, path, board, reach, odds);
            path.pop();
            v
        };
        if acts.len() == 1 {
            return next(0, path, reach);
        }
        let k = self.seats.iter().position(|&p| p == s.to_act as usize).unwrap();
        let sig = self.play(src, s, path, board, acts.len());
        let vals = (0..acts.len()).map(|a| next(a, path, &Self::down(reach, k, &sig, a))).collect();
        self.join(k, &sig, vals)
    }

    fn down(reach: &Reach, k: usize, sig: &[f32], a: usize) -> Reach {
        let mut r = reach.clone();
        let w = r[k].len();
        r[k].iter_mut().zip(&sig[a * w..]).for_each(|(x, s)| *x *= s);
        r
    }

    /// Values at a decision of player `k` from those after each action.
    fn join(&self, k: usize, sig: &[f32], vals: Vec<Vals>) -> Vals {
        let w = self.hands[k].w.len();
        let mut out = self.zero();
        for q in (0..N).filter(|&q| q != k) {
            for v in 0..2 {
                vals.iter().for_each(|x| out[q][v].iter_mut().zip(&x[q][v]).for_each(|(o, x)| *o += x));
            }
        }
        for i in 0..w {
            out[k][0][i] = vals.iter().enumerate().map(|(a, x)| sig[a * w + i] * x[k][0][i]).sum();
            out[k][1][i] = vals.iter().map(|x| x[k][1][i]).fold(f32::MIN, f32::max);
        }
        out
    }

    /// Card `c` comes.
    fn after(&self, src: &Source, s: &State, board: &[Card], c: Card, reach: &Reach, odds: f64) -> Vals {
        let mut board = board.to_vec();
        board.push(c);
        let hit = |k: usize, i: usize| self.hands[k].cards[i].0 == c || self.hands[k].cards[i].1 == c;
        let mut r = reach.clone();
        for (k, r) in r.iter_mut().enumerate() {
            r.iter_mut().enumerate().filter(|x| hit(k, x.0)).for_each(|x| *x.1 = 0.0);
        }
        let mut v = match self.again[board.len() - 4] {
            Some(its) if !s.done && self.others(&r).iter().any(|&x| x >= self.again_from) => {
                let mut ranges = vec![vec![0.0; NC]; s.n as usize];
                for k in 0..N {
                    self.hands[k].combo.iter().zip(&r[k]).for_each(|(&c, &x)| ranges[self.seats[k]][c] = x);
                }
                let menu = |s: &State, _: &[Action]| { let m = abstraction::menu(s); m.act[..m.n].to_vec() };
                let new = if self.again_own { Multi::new(*s, &board, &ranges, self.rake, &[]) } else { Multi::with_menu(*s, &board, &ranges, self.rake, 9999, &menu) };
                match new {
                    Some(m) => {
                        m.solve(self.bk, its, std::time::Duration::from_secs(3600), 1 + c as u64);
                        let src = Self::source_of(&m, &self.hands, s, &board, &r);
                        self.node(&src, s, &mut vec![], &board, &r, odds)
                    }
                    // Somebody has no hands left that fit the board.
                    None => self.node(src, s, &mut vec![], &board, &r, odds),
                }
            }
            _ => self.node(src, s, &mut vec![], &board, &r, odds),
        };
        for (k, v) in v.iter_mut().enumerate() {
            for v in v {
                v.iter_mut().enumerate().filter(|x| hit(k, x.0)).for_each(|x| *x.1 = 0.0);
            }
        }
        v
    }

    pub fn case(&'a self, m: &'a Multi) -> Case<'a> {
        *self.missed.lock().unwrap() = [0.0; N];
        let src = self.source(m, &self.base, &self.board, &self.start());
        let mut leaves = vec![];
        let tree = self.first(&src, self.base, &mut vec![], self.start(), &mut leaves);
        Case { j: self, src, tree, leaves }
    }

    fn first(&self, src: &Source, s: State, path: &mut Vec<usize>, reach: Reach, leaves: &mut Vec<Leaf>) -> Tree {
        if s.done && s.live() == 1 {
            return Tree::End(self.end(&s, &self.board, &reach));
        }
        if s.done || s.street > self.base.street {
            leaves.push(Leaf { state: s, reach });
            return Tree::Leaf(leaves.len() - 1);
        }
        let acts = &src.m.at(path).acts;
        let sig = self.play(src, &s, path, &self.board, acts.len());
        let k = self.seats.iter().position(|&p| p == s.to_act as usize).unwrap();
        let kids = acts.iter().enumerate().map(|(a, &x)| {
            let mut t = s;
            t.apply(x);
            path.push(a);
            let n = self.first(src, t, path, Self::down(&reach, k, &sig, a), leaves);
            path.pop();
            n
        });
        Tree::Act(k, sig.clone(), kids.collect())
    }
}

/// Four ways to play for the player looked at: own play, best everywhere, best first street, best later.
type Four = [Vec<f64>; 4];

/// See [`Case::prices`].
pub struct Priced {
    pub path: Vec<usize>,
    pub seat: usize,
    pub odds: f64,
    pub hands: Vec<(usize, f64)>,
    pub own: Vec<Vec<f64>>,
    pub best: Vec<Vec<f64>>,
}

impl Case<'_> {
    pub fn leaves(&self) -> usize {
        self.leaves.len()
    }

    /// Chips by which the lines left out could change each player's values, at most.
    pub fn missed(&self) -> [f64; N] {
        *self.j.missed.lock().unwrap()
    }

    /// Everything that can happen after this card.
    pub fn deal(&self, card: Card) -> Dealt {
        let odds = 1.0 / (52 - self.j.board.len() - 2 * N) as f64;
        Dealt { card, vals: self.leaves.par_iter().map(|l| self.j.after(&self.src, &l.state, &self.j.board, card, &l.reach, odds)).collect() }
    }

    fn up(&self, t: &Tree, k: usize, leaf: &[Four]) -> Four {
        match t {
            Tree::End(v) => {
                let v: Vec<f64> = v[k][0].iter().map(|&x| x as f64).collect();
                [v.clone(), v.clone(), v.clone(), v]
            }
            Tree::Leaf(i) => leaf[*i].clone(),
            Tree::Act(q, sig, kids) => {
                let v: Vec<Four> = kids.iter().map(|t| self.up(t, k, leaf)).collect();
                let w = self.j.hands[k].w.len();
                std::array::from_fn(|x| {
                    (0..w)
                        .map(|i| {
                            if *q != k {
                                v.iter().map(|v| v[x][i]).sum()
                            } else if x == 1 || x == 2 {
                                v.iter().map(|v| v[x][i]).fold(f64::MIN, f64::max)
                            } else {
                                v.iter().enumerate().map(|(a, v)| sig[a * w + i] as f64 * v[x][i]).sum()
                            }
                        })
                        .collect()
                })
            }
        }
    }

    /// Values by leaf for player `k`, averaged over a set of cards.
    fn mean(&self, k: usize, cards: &[&Dealt]) -> Vec<Four> {
        let free = 52 - self.j.board.len();
        // Every deal leaves this many cards to come; a sample stands for all of them.
        let x = free as f64 / cards.len() as f64 / (free - 2 * N) as f64;
        (0..self.leaves.len())
            .map(|l| {
                let mut two = [vec![0.0f64; self.j.hands[k].w.len()], vec![0.0; self.j.hands[k].w.len()]];
                for d in cards {
                    two.iter_mut().zip(&d.vals[l][k]).for_each(|(o, v)| o.iter_mut().zip(v).for_each(|(o, &v)| *o += v as f64 * x));
                }
                let [own, best] = two;
                [own.clone(), best.clone(), own, best]
            })
            .collect()
    }

    fn norm(&self, k: usize) -> f64 {
        let start = self.j.start();
        let [f, g] = [(k + 1) % N, (k + 2) % N].map(|q| Foe { h: &self.j.hands[q], r: &start[q], order: &[] });
        flat(&self.j.hands[k], [f, g], 1.0).iter().zip(&self.j.hands[k].w).map(|(&m, w)| m as f64 * w).sum()
    }

    /// By player, from these cards. With a sample the best reply knows which cards are in it, which
    /// makes the gain too big: see `split` for the other side.
    pub fn verdict(&self, cards: &[&Dealt]) -> [Verdict; N] {
        std::array::from_fn(|k| {
            let v = self.up(&self.tree, k, &self.mean(k, cards));
            let n = self.norm(k);
            let e = v.map(|v| v.iter().zip(&self.j.hands[k].w).map(|(v, w)| v * w).sum::<f64>() / n);
            Verdict { ev: e[0], total: e[1] - e[0], street: e[2] - e[0], later: e[3] - e[0] }
        })
    }

    /// First-street replies picked on one half of the cards and paid on the other, both ways round:
    /// too small on average, because half a sample picks worse than all cards would.
    pub fn split(&self, cards: &[&Dealt]) -> [f64; N] {
        let half = [0, 1].map(|r| cards.iter().enumerate().filter(|x| x.0 % 2 == r).map(|x| *x.1).collect::<Vec<_>>());
        std::array::from_fn(|k| {
            let v = half.each_ref().map(|h| self.mean(k, h));
            let n = self.norm(k);
            let sum = |v: &[f64]| v.iter().zip(&self.j.hands[k].w).map(|(v, w)| v * w).sum::<f64>() / n;
            [(0, 1), (1, 0)].iter().map(|&(a, b)| {
                let (_, paid) = self.follow(&self.tree, k, &v[a], &v[b]);
                sum(&paid) - sum(&self.up(&self.tree, k, &v[b])[0])
            }).sum::<f64>() / 2.0
        })
    }

    /// Best values by `pick`, and what the same choices earn by `pay`.
    fn follow(&self, t: &Tree, k: usize, pick: &[Four], pay: &[Four]) -> (Vec<f64>, Vec<f64>) {
        match t {
            Tree::End(v) => { let v: Vec<f64> = v[k][0].iter().map(|&x| x as f64).collect(); (v.clone(), v) }
            Tree::Leaf(i) => (pick[*i][1].clone(), pay[*i][1].clone()),
            Tree::Act(q, _, kids) => {
                let v: Vec<_> = kids.iter().map(|t| self.follow(t, k, pick, pay)).collect();
                (0..self.j.hands[k].w.len())
                    .map(|i| {
                        if *q != k {
                            return (v.iter().map(|v| v.0[i]).sum::<f64>(), v.iter().map(|v| v.1[i]).sum::<f64>());
                        }
                        let a = (0..v.len()).max_by(|&a, &b| v[a].0[i].total_cmp(&v[b].0[i])).unwrap();
                        (v[a].0[i], v[a].1[i])
                    })
                    .unzip()
            }
        }
    }

    /// What each action on the first street is worth to each hand, in chips from the start of the hand: going on by its own
    /// average play, and going on as well as it can on every street. By the way to the decision; only decisions that come up at least
    /// `often` of the time. Per decision: seat, odds, hands with their weight there, and both values by action and then hand.
    pub fn prices(&self, cards: &[&Dealt], often: f64) -> Vec<Priced> {
        let mut out = vec![];
        for k in 0..N {
            let leaf = self.mean(k, cards);
            let mut todo = vec![(vec![], &self.tree, self.j.start(), 1.0)];
            while let Some((path, t, reach, odds)) = todo.pop() {
                let Tree::Act(q, sig, kids) = t else { continue };
                let share = |r: &Vec<f32>| r.iter().map(|&x| x as f64).sum::<f64>();
                let here = share(&reach[*q]);
                for (a, t) in kids.iter().enumerate() {
                    let r = Judge::down(&reach, *q, sig, a);
                    let odds = odds * share(&r[*q]) / here;
                    if odds >= often {
                        todo.push(([&path[..], &[a]].concat(), t, r, odds));
                    }
                }
                if *q != k {
                    continue;
                }
                let h = &self.j.hands[k];
                let foes = [(k + 1) % N, (k + 2) % N].map(|q| Foe { h: &self.j.hands[q], r: &reach[q], order: &[] });
                let mass = flat(h, foes, 1.0);
                let v: Vec<Four> = kids.iter().map(|t| self.up(t, k, &leaf)).collect();
                let of = |x: usize| v.iter().map(|v| v[x].iter().zip(&mass).map(|(v, &m)| if m > 0.0 { v / m as f64 } else { f64::NAN }).collect()).collect();
                out.push(Priced { path, seat: self.j.seats[k], odds, hands: h.combo.iter().zip(&reach[k]).map(|(&c, &r)| (c, r as f64 / here)).collect(), own: of(0), best: of(1) });
            }
        }
        out
    }

    /// Standard error of each player's total gain, leaving out one card at a time.
    pub fn error(&self, cards: &[&Dealt]) -> [f64; N] {
        let m = cards.len();
        let free = 52 - self.j.board.len();
        if m < 3 || m >= free {
            return [if m >= free { 0.0 } else { f64::NAN }; N];
        }
        let v: Vec<[f64; N]> = (0..m)
            .map(|i| self.verdict(&cards.iter().enumerate().filter(|x| x.0 != i).map(|x| *x.1).collect::<Vec<_>>()).map(|v| v.total))
            .collect();
        std::array::from_fn(|k| {
            let mean = v.iter().map(|v| v[k]).sum::<f64>() / m as f64;
            let var = v.iter().map(|v| (v[k] - mean).powi(2)).sum::<f64>() * (m - 1) as f64 / m as f64;
            // Cards are drawn without putting them back.
            (var * (1.0 - m as f64 / free as f64)).sqrt()
        })
    }
}
