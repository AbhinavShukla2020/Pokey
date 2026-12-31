//! Flop solver for small machines: one thread, a phone's memory, no files. Solves the same game as
//! [`crate::solver::Solver`] with two economies.
//!
//! * On the river a hand's strategy depends on its strength against the other range (`buckets` steps),
//!   the turn card and what kind of river came, instead of its exact cards. Everything else stays
//!   exact: every hand is distinct on the flop and turn, and all payoffs, river included, are worked
//!   out hand against hand with card removal.
//! * Each iteration visits every turn card but only a few rivers for each, dealt from a shuffled
//!   deck so that all come round equally often.
//!
//! Turn and river averages are not kept, since those streets are solved again when they arrive. The
//! average value of every flop line is, which is what flop decisions are graded with.

use crate::cards::*;
use crate::clock::Instant;
use crate::eval::{bit, mask};
use crate::kernel::{line_up, matching as shares, play, spill, Board};
use crate::rng::Rng;
use crate::simd::V as Eight;
use crate::solver::*;
use std::time::Duration;

/// River betting trees of the same shape are worked through this many at a time.
const W: usize = 8;
type V = [f32; W];
const ZERO: V = [0.0; W];
const NONE: u16 = u16::MAX;
const PAIRS: [(u8, u8); 6] = [(0, 1), (0, 2), (0, 3), (1, 2), (1, 3), (2, 3)];

#[derive(Clone, Copy)]
enum End {
    Node(usize),
    /// Betting is over; see [`Street::leaves`] and [`Street::folds`].
    Leaf,
}

/// One decision; every child owns a slot in the reach and value tables.
struct Dec {
    player: usize,
    slot: usize,
    at: usize,
    kids: Vec<(usize, End)>,
}

/// All decisions of one street, parents before children.
#[derive(Default)]
struct Street {
    decs: Vec<Dec>,
    roots: Vec<usize>,
    /// Slot of each leaf.
    leaves: Vec<usize>,
    /// Slot of each fold, and what each player nets.
    folds: Vec<(usize, [f32; 2])>,
    slots: usize,
    size: usize,
}

/// A leaf of the flop or turn: more betting, or a showdown with all the money in.
enum Leaf<'a> {
    Deal(&'a Node),
    Show([i32; 2]),
}

impl Street {
    fn grow<'a>(&mut self, n: &'a Node, slot: usize, net: &dyn Fn(usize, [i32; 2]) -> [f32; 2], out: &mut Vec<Leaf<'a>>) -> usize {
        let me = self.decs.len();
        self.decs.push(Dec { player: n.player, slot, at: n.at, kids: vec![] });
        for k in &n.kids {
            let s = self.slots;
            self.slots += 1;
            let e = match k {
                Kid::Node(k) => End::Node(self.grow(k, s, net, out)),
                Kid::Fold(f, put) => {
                    self.folds.push((s, net(*f, *put)));
                    End::Leaf
                }
                Kid::Deal(k, _) => {
                    out.push(Leaf::Deal(k));
                    self.leaves.push(s);
                    End::Leaf
                }
                Kid::Show(put) => {
                    out.push(Leaf::Show(*put));
                    self.leaves.push(s);
                    End::Leaf
                }
            };
            self.decs[me].kids.push((s, e));
        }
        me
    }

    fn root<'a>(&mut self, n: &'a Node, net: &dyn Fn(usize, [i32; 2]) -> [f32; 2], out: &mut Vec<Leaf<'a>>) {
        let s = self.slots;
        self.slots += 1;
        self.roots.push(s);
        self.grow(n, s, net, out);
    }
}

enum Tip {
    Node,
    Fold([V; 2]),
    /// Half the pot after rake, and what each player put in.
    Show(V, V),
}

struct Turn {
    player: usize,
    slot: usize,
    /// Offset of the regrets, in vectors.
    at: usize,
    kids: Vec<(usize, Tip)>,
}

/// Up to [`W`] river trees of one shape.
struct Block {
    turns: Vec<Turn>,
    slots: usize,
    /// Slot 0 of a block without decisions is a showdown.
    show: Option<(V, V)>,
    /// Turn-table slot feeding each lane.
    lanes: Vec<usize>,
}

/// One complete board. Hands are listed weakest first.
struct Runout {
    board: Board,
    /// By the share of the other range beaten, so that a bucket means the same on every board.
    /// As hands are sorted, the hands of a bucket follow each other: end of each run, and its bucket.
    runs: [Vec<(u16, u8)>; 2],
}

/// Kinds of river told apart by [`kind`].
const KINDS: usize = 6;

/// Rivers that change a board in the same way: a flush card, a pair, or by the number
/// of higher cards on the board.
fn kind(before: &[Card], c: Card) -> u8 {
    let ranks = || before.iter().map(|&x| rank(x));
    if before.iter().filter(|&&x| suit(x) == suit(c)).count() >= 2 {
        0
    } else if ranks().any(|r| r == rank(c)) {
        1
    } else {
        2 + ranks().filter(|&r| r > rank(c)).count().min(3) as u8
    }
}

struct River {
    card: Card,
    /// Suit swaps that turn this card into others that need no work of their own.
    eq: Vec<usize>,
    /// See [`kind`].
    kind: usize,
}

struct TurnCard {
    card: Card,
    eq: Vec<usize>,
    /// Whether this solver works on the card; see [`LiveSolver::own`].
    mine: bool,
    /// Empty until needed.
    regret: Vec<f32>,
    rivers: Vec<River>,
    /// Regrets shared by all rivers of a kind (empty until one is dealt), and their visits.
    shared: Vec<(Vec<f32>, u32)>,
    /// Shuffled deck of rivers and the place in it.
    deck: Vec<u8>,
    next: usize,
}

/// Tuning, exposed for measurements.
#[derive(Clone, Debug)]
pub struct Config {
    pub buckets: usize,
    /// Rivers per turn card and iteration.
    pub rivers: usize,
    /// Memory allowed for river regrets, in bytes; fewer buckets are used when it is short.
    pub budget: usize,
    pub seed: u64,
    /// From this iteration on the slips get rarer, as one over the number of iterations.
    pub steady: u32,
}

impl Default for Config {
    fn default() -> Self {
        Config { buckets: 64, rivers: 3, budget: 200_000_000, seed: 1, steady: u32::MAX }
    }
}

pub struct LiveSolver {
    pub spot: Spot,
    pub root: Node,
    pub cfg: Config,
    hands: [Vec<Hand>; 2],
    same: [Vec<u16>; 2],
    plain: Board,
    perm: Vec<[Vec<u16>; 2]>,
    norm: f32,
    flop: Street,
    turn: Street,
    /// For each flop leaf: its turn tree, or its slot in the turn tables if all the money is in.
    route: Vec<Result<usize, usize>>,
    /// Lines that end in a river, or see one with all the money in.
    tips: usize,
    blocks: Vec<Block>,
    /// Vectors of river regrets per board and bucket.
    river_size: usize,
    cards: Vec<TurnCard>,
    runouts: Vec<Option<Box<Runout>>>,
    regret: Vec<f32>,
    avg: Vec<f32>,
    /// Weighted sums of each flop leaf's values, per player, and the sum of weights.
    leaf: [Vec<f32>; 2],
    weight: f32,
    /// The slips that went into the averages, weighted as they are.
    slips: f32,
    real: std::collections::HashMap<usize, usize>,
    rng: Rng,
    pub iters: u32,
    tmp: Tmp,
}

#[derive(Default)]
struct Tmp {
    fr: Vec<f32>,
    fv: Vec<f32>,
    fs: Vec<f32>,
    tr: Vec<f32>,
    tv: Vec<f32>,
    ts: Vec<f32>,
    cnt: Vec<f32>,
    one: Vec<f32>,
    /// Reach before the river and summed values after it, block by block, and whether anyone gets there.
    r: Vec<V>,
    sum: Vec<V>,
    any: Vec<bool>,
    f: Vec<V>,
    v: Vec<V>,
    /// Reach opposite an ending, and what [`Board::price`] makes of it.
    lanes: [Vec<V>; 3],
}

/// Discounts for positive and negative regrets on the `i`-th visit, as in DCFR.
fn fade(i: u32) -> (f32, f32) {
    let t = i as f32;
    (t.powf(1.5) / (t.powf(1.5) + 1.0), t.sqrt() / (t.sqrt() + 1.0))
}

fn swap(c: u8, (x, y): (u8, u8)) -> u8 {
    match c & 3 {
        s if s == x => (c & !3) | y,
        s if s == y => (c & !3) | x,
        _ => c,
    }
}

/// Cards still to come, those equal up to a swap of suits listed with the first of their kind.
fn reps(dead: u64, sym: &[(usize, (u8, u8))]) -> Vec<(Card, Vec<usize>)> {
    let mut out: Vec<(Card, Vec<usize>)> = vec![];
    for c in (0..52u8).filter(|&c| dead & bit(c) == 0) {
        let twin = sym.iter().find(|s| swap(c, s.1) < c).map(|s| (s.0, swap(c, s.1)));
        match twin.and_then(|(i, r)| out.iter_mut().find(|x| x.0 == r).map(|x| (i, x))) {
            Some((i, x)) => x.1.push(i),
            None => out.push((c, vec![])),
        }
    }
    out
}

/// While training, every flop action keeps a small chance, and one really seen a bigger one, so that
/// replies are learned even to bets the solver would not make. Gives `(k, e)`: play becomes `k x + e`.
fn slip(small: f32, na: usize, a: usize, real: Option<&usize>) -> (f32, f32) {
    let seen = if real.is_some() { TREMBLE } else { 0.0 };
    (1.0 - small - seen, small / na as f32 + if real == Some(&a) { seen } else { 0.0 })
}
const SLIP: f32 = 0.001;

/// Regret matching, action-major; also turns sums into averages.
fn matching(src: &[f32], n: usize, out: &mut [f32]) {
    fn go<const N: usize>(src: &[f32], n: usize, out: &mut [f32]) {
        let src: [&[f32]; N] = std::array::from_fn(|a| &src[a * n..][..n]);
        for i in (0..n).step_by(W) {
            let m = W.min(n - i);
            let r = src.map(|s| match s[i..].first_chunk::<W>() {
                Some(x) => *x,
                None => std::array::from_fn(|l| if l < m { s[i + l] } else { 0.0 }),
            });
            for (a, q) in play(&r).iter().enumerate() {
                match out[a * n + i..][..m].first_chunk_mut::<W>() {
                    Some(o) => *o = *q,
                    None => out[a * n + i..][..m].copy_from_slice(&q[..m]),
                }
            }
        }
    }
    match src.len() / n {
        1 => go::<1>(src, n, out),
        2 => go::<2>(src, n, out),
        3 => go::<3>(src, n, out),
        4 => go::<4>(src, n, out),
        5 => go::<5>(src, n, out),
        6 => go::<6>(src, n, out),
        7 => go::<7>(src, n, out),
        8 => go::<8>(src, n, out),
        x => unreachable!("{x} actions"),
    }
}

impl Street {
    /// Carry the opponent's reach from the roots to every slot, `p` being the player updated.
    fn down(&self, p: usize, no: usize, nh: usize, src: &[f32], sig: &mut [f32], reach: &mut [f32], real: Option<(&std::collections::HashMap<usize, usize>, f32)>) {
        for d in &self.decs {
            let n = if d.player == p { nh } else { no };
            let na = d.kids.len();
            matching(&src[d.at..d.at + na * n], n, &mut sig[d.at..d.at + na * n]);
            if let Some((real, small)) = real.filter(|_| d.player != p) {
                for a in 0..na {
                    let (k, e) = slip(small, na, a, real.get(&d.at));
                    sig[d.at + a * n..][..n].iter_mut().for_each(|x| *x = *x * k + e);
                }
            }
            for (a, &(s, _)) in d.kids.iter().enumerate() {
                let (lo, hi) = reach.split_at_mut(s * no);
                let (from, to) = (&lo[d.slot * no..][..no], &mut hi[..no]);
                if d.player == p {
                    to.copy_from_slice(from);
                } else {
                    let g = &sig[d.at + a * no..][..no];
                    for i in 0..no {
                        to[i] = from[i] * g[i];
                    }
                }
            }
        }
    }

    /// Bring values from the leaves back to the roots, updating regrets if asked.
    #[allow(clippy::too_many_arguments)]
    fn up(&self, p: usize, plain: &Board, lanes: &mut [Vec<V>; 3], reach: &[f32], sig: &[f32], val: &mut [f32], mut reg: Option<(&mut [f32], (f32, f32))>) {
        let (nh, no) = (plain.n()[p], plain.n()[1 - p]);
        let [x, won, all] = lanes;
        for set in self.folds.chunks(W) {
            let at: Vec<usize> = set.iter().map(|f| f.0 * no).collect();
            line_up(reach, &at, &mut x[..no]);
            x[no] = ZERO;
            plain.price(p, x, false, won, all);
            let pay: V = std::array::from_fn(|l| set.get(l).map_or(0.0, |f| f.1[p]));
            for v in &mut all[..nh] {
                for l in 0..W {
                    v[l] *= pay[l];
                }
            }
            let at: Vec<usize> = set.iter().map(|f| f.0 * nh).collect();
            spill(&all[..nh], val, &at);
        }
        for d in self.decs.iter().rev() {
            let (head, tail) = val.split_at_mut((d.slot + 1) * nh);
            let out = &mut head[d.slot * nh..];
            let off = (d.slot + 1) * nh;
            out.fill(0.0);
            for (a, &(s, _)) in d.kids.iter().enumerate() {
                let v = &tail[s * nh - off..][..nh];
                if d.player == p {
                    let g = &sig[d.at + a * nh..][..nh];
                    for i in 0..nh {
                        out[i] += g[i] * v[i];
                    }
                } else {
                    for i in 0..nh {
                        out[i] += v[i];
                    }
                }
            }
            if let (true, Some((reg, (pos, neg)))) = (d.player == p, reg.as_mut()) {
                for (a, &(s, _)) in d.kids.iter().enumerate() {
                    let v = &tail[s * nh - off..][..nh];
                    let r = &mut reg[d.at + a * nh..][..nh];
                    for i in 0..nh {
                        let k = if r[i] > 0.0 { *pos } else { *neg };
                        r[i] = r[i] * k + v[i] - out[i];
                    }
                }
            }
        }
    }
}

impl Runout {
    fn new(hands: &[Vec<Hand>; 2], same: &[Vec<u16>; 2], board: u64, buckets: usize) -> Runout {
        let board = Board::new(hands, same, board);
        let runs = [0, 1].map(|p: usize| {
            let mut sum = vec![0.0f32];
            board.ord[1 - p].iter().for_each(|&i| sum.push(sum[sum.len() - 1] + hands[1 - p][i as usize].w));
            let all = sum[sum.len() - 1].max(1e-9);
            let mut out: Vec<(u16, u8)> = vec![];
            for &[end, lo, hi] in &board.ties[p] {
                let share = (sum[lo as usize] + sum[hi as usize]) / 2.0 / all;
                let k = ((share * buckets as f32) as usize).min(buckets - 1) as u8;
                match out.last_mut().filter(|x| x.1 == k) {
                    Some(x) => x.0 = end,
                    None => out.push((end, k)),
                }
            }
            out
        });
        Runout { board, runs }
    }
}

#[inline(always)]
fn add(a: &mut V, b: &V) {
    (Eight::of(a) + Eight::of(b)).to(a);
}

impl Tip {
    /// Values of an ending from what [`Board::price`] found.
    fn pay(&self, p: usize, won: &[V], all: &[V], out: &mut [V]) {
        let n = out.len();
        let (won, all) = (&won[..n], &all[..n]);
        match self {
            Tip::Fold(pay) => {
                let pay = Eight::of(&pay[p]);
                for (o, all) in out.iter_mut().zip(all) {
                    (pay * Eight::of(all)).to(o);
                }
            }
            Tip::Show(half, put) => {
                let (half, put) = (Eight::of(half), Eight::of(put));
                for ((o, won), all) in out.iter_mut().zip(won).zip(all) {
                    (half * Eight::of(won) - put * Eight::of(all)).to(o);
                }
            }
            Tip::Node => unreachable!(),
        }
    }
}

impl Block {
    /// Play out one river for `p` against the opponent's reach `r`, given for every hand; values end up
    /// in `t.v` for the hands that are left.
    #[allow(clippy::too_many_arguments)]
    fn play(&self, b: &Runout, p: usize, nb: usize, reg: &mut [V], fade: (f32, f32), w: &[f32], r: &[V], t: &mut Tmp) {
        let (n, m) = (b.board.ord[p].len(), b.board.ord[1 - p].len());
        let Tmp { f, v, lanes: [x, won, all], .. } = t;
        let oo = &b.board.ord[1 - p][..];
        if let Some((half, put)) = self.show {
            for (x, &i) in x.iter_mut().zip(oo) {
                *x = r[i as usize];
            }
            x[m] = ZERO;
            b.board.price(p, x, true, won, all);
            return Tip::Show(half, put).pay(p, won, all, &mut v[..n]);
        }
        f[..nb].fill([1.0; W]);
        for d in &self.turns {
            let na = d.kids.len();
            if d.player == p {
                for k in &d.kids {
                    f.copy_within(d.slot * nb..(d.slot + 1) * nb, k.0 * nb);
                }
                continue;
            }
            let g = &reg[d.at * nb..][..na * nb];
            match na {
                1 => share::<1>(g, d, nb, f),
                2 => share::<2>(g, d, nb, f),
                3 => share::<3>(g, d, nb, f),
                4 => share::<4>(g, d, nb, f),
                5 => share::<5>(g, d, nb, f),
                6 => share::<6>(g, d, nb, f),
                7 => share::<7>(g, d, nb, f),
                8 => share::<8>(g, d, nb, f),
                x => unreachable!("{x} actions"),
            }
        }
        for d in self.turns.iter().rev() {
            let mut ready = false;
            for (s, tip) in &d.kids {
                if matches!(tip, Tip::Node) {
                    continue;
                }
                // The opponent's reach is the same whatever we do.
                if !ready || d.player != p {
                    let f = &f[s * nb..][..nb];
                    let mut i = 0;
                    for &(end, k) in &b.runs[1 - p] {
                        let g = Eight::of(&f[k as usize]);
                        for (x, &h) in x[i..end as usize].iter_mut().zip(&oo[i..]) {
                            (Eight::of(&r[h as usize]) * g).to(x);
                        }
                        i = end as usize;
                    }
                    x[m] = ZERO;
                    let show = if d.player == p { d.kids.iter().any(|k| matches!(k.1, Tip::Show(..))) } else { matches!(tip, Tip::Show(..)) };
                    b.board.price(p, x, show, won, all);
                    ready = true;
                }
                tip.pay(p, won, all, &mut v[s * n..][..n]);
            }
            let (head, tail) = v.split_at_mut((d.slot + 1) * n);
            let out = &mut head[d.slot * n..];
            let off = (d.slot + 1) * n;
            out.fill(ZERO);
            let na = d.kids.len();
            if d.player != p {
                for k in &d.kids {
                    let y = &tail[k.0 * n - off..][..n];
                    for i in 0..n {
                        add(&mut out[i], &y[i]);
                    }
                }
                continue;
            }
            let (runs, reg) = (&b.runs[p][..], &mut reg[d.at * nb..][..na * nb]);
            match na {
                1 => learn::<1>(runs, d, nb, reg, tail, off, out, fade, w),
                2 => learn::<2>(runs, d, nb, reg, tail, off, out, fade, w),
                3 => learn::<3>(runs, d, nb, reg, tail, off, out, fade, w),
                4 => learn::<4>(runs, d, nb, reg, tail, off, out, fade, w),
                5 => learn::<5>(runs, d, nb, reg, tail, off, out, fade, w),
                6 => learn::<6>(runs, d, nb, reg, tail, off, out, fade, w),
                7 => learn::<7>(runs, d, nb, reg, tail, off, out, fade, w),
                8 => learn::<8>(runs, d, nb, reg, tail, off, out, fade, w),
                x => unreachable!("{x} actions"),
            }
        }
    }
}

/// Share the reach `f` of every bucket among the actions of the other player.
fn share<const N: usize>(reg: &[V], d: &Turn, nb: usize, f: &mut [V]) {
    for i in 0..nb {
        let q = shares::<N>(std::array::from_fn(|a| Eight::of(&reg[a * nb + i])));
        let from = Eight::of(&f[d.slot * nb + i]);
        for a in 0..N {
            (from * q[a]).to(&mut f[d.kids[a].0 * nb + i]);
        }
    }
}

/// Our own decision: its value for every hand in `out`, and the new regrets of every bucket. The values
/// of slot `s` start at `s * n - off` in `val`.
#[allow(clippy::too_many_arguments)]
fn learn<const N: usize>(runs: &[(u16, u8)], d: &Turn, nb: usize, reg: &mut [V], val: &[V], off: usize, out: &mut [V], fade: (f32, f32), w: &[f32]) {
    let n = out.len();
    let y: [&[V]; N] = std::array::from_fn(|a| &val[d.kids[a].0 * n - off..][..n]);
    let w = &w[..n];
    let mut runs = runs.iter().peekable();
    let mut i = 0;
    let (zero, pos, neg) = (Eight::all(0.0), Eight::all(fade.0), Eight::all(fade.1));
    for k in 0..nb {
        let g: [Eight; N] = std::array::from_fn(|a| Eight::of(&reg[a * nb + k]));
        let mut sum = [zero; N];
        if let Some(&(end, _)) = runs.next_if(|r| r.1 as usize == k) {
            let q = shares::<N>(g);
            for i in i..end as usize {
                let v: [Eight; N] = std::array::from_fn(|a| Eight::of(&y[a][i]));
                let mut o = zero;
                for a in 0..N {
                    o = o + q[a] * v[a];
                }
                let w = Eight::all(w[i]);
                for a in 0..N {
                    sum[a] = sum[a] + w * (v[a] - o);
                }
                o.to(&mut out[i]);
            }
            i = end as usize;
        }
        for a in 0..N {
            (g[a] * g[a].pick(pos, neg) + sum[a]).to(&mut reg[a * nb + k]);
        }
    }
}

/// Lay out one river tree; returns its shape, so that equal ones can be worked on together.
fn shape(n: &Node, out: &mut String) {
    out.push((b'0' + n.player as u8) as char);
    for k in &n.kids {
        match k {
            Kid::Node(k) => {
                out.push('(');
                shape(k, out);
                out.push(')');
            }
            Kid::Fold(..) => out.push('f'),
            _ => out.push('s'),
        }
    }
}

struct Money<'a>(&'a Spot);

impl Money<'_> {
    fn fold(&self, f: usize, put: [i32; 2]) -> [f32; 2] {
        // The folder's unmatched opponent bet comes straight back, so it is not raked.
        let m = put[0].min(put[1]);
        let pot = (self.0.pot + 2 * m) as f32;
        [0, 1].map(|p| if p == f { -put[p] as f32 } else { pot - self.0.rake.of(pot) - m as f32 })
    }
    fn show(&self, put: [i32; 2]) -> (f32, f32) {
        let m = put[0].min(put[1]);
        let pot = (self.0.pot + 2 * m) as f32;
        ((pot - self.0.rake.of(pot)) * 0.5, m as f32)
    }
}

fn block(ns: &[&Node], money: &Money, at: &mut usize) -> (Vec<Turn>, usize) {
    fn rec(ns: &[&Node], slot: usize, money: &Money, at: &mut usize, slots: &mut usize, out: &mut Vec<Turn>) {
        let me = out.len();
        out.push(Turn { player: ns[0].player, slot, at: *at, kids: vec![] });
        let na = ns[0].kids.len();
        *at += na;
        for a in 0..na {
            let s = *slots;
            *slots += 1;
            let tip = match &ns[0].kids[a] {
                Kid::Node(_) => {
                    let ks: Vec<&Node> = ns.iter().map(|n| if let Kid::Node(k) = &n.kids[a] { &**k } else { unreachable!() }).collect();
                    rec(&ks, s, money, at, slots, out);
                    Tip::Node
                }
                Kid::Fold(..) => {
                    let mut v = [ZERO; 2];
                    for (l, n) in ns.iter().enumerate() {
                        if let Kid::Fold(f, put) = &n.kids[a] {
                            let x = money.fold(*f, *put);
                            (0..2).for_each(|p| v[p][l] = x[p]);
                        }
                    }
                    Tip::Fold(v)
                }
                _ => {
                    let (mut h, mut m) = (ZERO, ZERO);
                    for (l, n) in ns.iter().enumerate() {
                        if let Kid::Show(put) = &n.kids[a] {
                            (h[l], m[l]) = money.show(*put);
                        }
                    }
                    Tip::Show(h, m)
                }
            };
            out[me].kids.push((s, tip));
        }
    }
    let mut out = vec![];
    let mut slots = 1;
    rec(ns, 0, money, at, &mut slots, &mut out);
    (out, slots)
}

impl LiveSolver {
    /// Returns None if the board is not a flop or either range is empty on it.
    pub fn new(spot: Spot, sizes: &Sizes, line: &[Act], cfg: Config) -> Option<LiveSolver> {
        if spot.board.len() != 3 {
            return None;
        }
        let (hands, same, index) = deal_hands(&spot)?;
        let w: Vec<f32> = hands[1].iter().map(|h| h.w).collect();
        let norm: f32 = hands[0].iter().zip(compat(&hands[0], &hands[1], &same[0], &w)).map(|(h, c)| h.w * c).sum();
        if norm <= 0.0 {
            return None;
        }
        let dead = mask(&spot.board);
        let (mut sym, mut perm) = (vec![], vec![]);
        for pr in PAIRS {
            if mask(&spot.board.iter().map(|&c| swap(c, pr)).collect::<Vec<_>>()) != dead {
                continue;
            }
            let pm = [0, 1].map(|p| {
                hands[p]
                    .iter()
                    .map(|h| {
                        let j = index[p][combo(swap(h.a, pr), swap(h.b, pr))];
                        if j != NONE && (hands[p][j as usize].w - h.w).abs() <= 1e-4 * h.w { j } else { NONE }
                    })
                    .collect::<Vec<_>>()
            });
            if pm.iter().flatten().all(|&j| j != NONE) {
                sym.push((sym.len(), pr));
                perm.push(pm);
            }
        }

        let width = [[hands[0].len(), hands[1].len()]; 3];
        let mut b = Builder { spot: &spot, sizes: [sizes; 2], line, used: [0; 3], width };
        let root = b.build();
        let used = b.used;
        let real = real_line(&root, &spot, line);
        let money = Money(&spot);
        let net = |f: usize, put: [i32; 2]| money.fold(f, put);

        let (mut flop, mut turn) = (Street { size: used[0], ..Default::default() }, Street { size: used[1], ..Default::default() });
        let (mut ends, mut last) = (vec![], vec![]);
        flop.root(&root, &net, &mut ends);
        let mut route = vec![];
        for e in &ends {
            if let Leaf::Deal(n) = e {
                route.push(Ok(turn.roots.len()));
                turn.root(n, &net, &mut last);
            } else {
                route.push(Err(0));
            }
        }
        let mut tips = turn.leaves.clone();
        for (e, r) in ends.iter().zip(&mut route) {
            if let Leaf::Show(put) = e {
                *r = Err(turn.slots);
                tips.push(turn.slots);
                last.push(Leaf::Show(*put));
                turn.slots += 1;
            }
        }
        // Group the rivers by shape.
        let mut kinds: Vec<(String, Vec<usize>)> = vec![];
        for (i, l) in last.iter().enumerate() {
            let mut s = String::new();
            if let Leaf::Deal(n) = l {
                shape(n, &mut s);
            }
            match kinds.iter_mut().find(|k| k.0 == s) {
                Some(k) => k.1.push(i),
                None => kinds.push((s, vec![i])),
            }
        }
        let mut blocks = vec![];
        let mut river_size = 0;
        for lanes in kinds.iter().flat_map(|k| k.1.chunks(W)) {
            let ns: Vec<&Node> = lanes.iter().filter_map(|&i| if let Leaf::Deal(n) = &last[i] { Some(*n) } else { None }).collect();
            let slots: Vec<usize> = lanes.iter().map(|&i| tips[i]).collect();
            blocks.push(if ns.is_empty() {
                let (mut h, mut m) = (ZERO, ZERO);
                for (l, &i) in lanes.iter().enumerate() {
                    if let Leaf::Show(put) = last[i] {
                        (h[l], m[l]) = money.show(put);
                    }
                }
                Block { turns: vec![], slots: 1, show: Some((h, m)), lanes: slots }
            } else {
                let (turns, n) = block(&ns, &money, &mut river_size);
                Block { turns, slots: n, show: None, lanes: slots }
            });
        }

        let mut rng = Rng::new(cfg.seed);
        let cards: Vec<TurnCard> = reps(dead, &sym)
            .into_iter()
            .map(|(c, eq)| {
                let fix: Vec<_> = sym.iter().copied().filter(|s| swap(c, s.1) == c).collect();
                let rivers: Vec<River> = reps(dead | bit(c), &fix).into_iter().map(|(card, eq)| River { card, eq, kind: kind(&[&spot.board[..], &[c]].concat(), card) as usize }).collect();
                let mut deck: Vec<u8> = (0..rivers.len() as u8).collect();
                let n = deck.len();
                rng.partial_shuffle(&mut deck, n);
                TurnCard { card: c, eq, mine: true, regret: vec![], rivers, shared: vec![(vec![], 0); KINDS], deck, next: 0 }
            })
            .collect();
        let mut cfg = cfg;
        let each = (cards.len() * KINDS * river_size * W * 4).max(1);
        cfg.buckets = cfg.buckets.min(cfg.budget / each).clamp(8, 250);
        let avg = vec![0.0; used[0]];
        let leaf = [0, 1].map(|p| vec![0.0; route.len() * hands[p].len()]);
        let big = hands[0].len().max(hands[1].len());
        let slots = blocks.iter().map(|b| b.slots).max().unwrap_or(1);
        let nb = cfg.buckets;
        let tmp = Tmp {
            fr: vec![0.0; flop.slots * big],
            fv: vec![0.0; flop.slots * big],
            fs: vec![0.0; flop.size],
            tr: vec![0.0; turn.slots * big],
            tv: vec![0.0; turn.slots * big],
            ts: vec![0.0; turn.size],
            cnt: vec![0.0; big],
            one: vec![0.0; big],
            r: vec![ZERO; blocks.len() * (big + 1)],
            sum: vec![ZERO; blocks.len() * (big + 1)],
            any: vec![false; blocks.len()],
            lanes: [0; 3].map(|_| vec![ZERO; big + 1]),
            f: vec![ZERO; slots * nb],
            v: vec![ZERO; slots * big],
        };
        Some(LiveSolver {
            regret: avg.clone(),
            avg,
            leaf,
            weight: 0.0,
            slips: 0.0,
            spot,
            root,
            cfg,
            plain: Board::plain(&hands, &same),
            hands,
            same,
            perm,
            norm,
            flop,
            turn,
            route,
            tips: tips.len(),
            blocks,
            river_size,
            cards,
            runouts: (0..52 * 52).map(|_| None).collect(),
            real,
            rng,
            iters: 0,
            tmp,
        })
    }

    /// Shapes worked with, for measurements: river blocks and vectors of regrets per board and bucket.
    pub fn layout(&self) -> (usize, usize, usize) {
        (self.tips, self.blocks.len(), self.river_size)
    }

    /// Memory needed once every board has been seen, in bytes.
    pub fn memory(&self) -> usize {
        let boards: usize = self.cards.iter().map(|c| c.rivers.len()).sum();
        // Only the kinds of river that a turn card leaves: without two of a suit there is no flush card.
        let kinds: usize = self.cards.iter().map(|c| (0..KINDS).filter(|&k| c.rivers.iter().any(|r| r.kind == k)).count()).sum();
        kinds * self.river_size * self.cfg.buckets * W * 4
            + self.cards.len() * self.turn.size * 4
            + 1176.min(boards) * (self.hands[0].len() + self.hands[1].len()) * 13
            + (self.flop.slots + 2 * self.turn.slots + 2 * W * self.blocks.len()) * self.hands[0].len().max(self.hands[1].len()) * 4
    }

    /// Run up to `max` iterations or until time is up. Returns [`LiveSolver::gap`].
    pub fn solve(&mut self, max: u32, limit: Duration) -> f32 {
        let t0 = Instant::now();
        for _ in 0..max {
            for p in 0..2 {
                self.begin(p);
                self.work(p);
                self.end(p);
            }
            self.advance();
            if t0.elapsed() >= limit {
                break;
            }
        }
        self.gap()
    }

    // An iteration in steps, so that several solvers of the same spot, without shared memory, can each
    // do some of the turn cards. For both players in turn, one of them calls `begin`, `reach`, `work`,
    // `add` with the `values` of the others and `end`; the others call `follow`, `work` and `values`.
    // Then all of them `advance`. The answer is that of one solver but for the order of additions.

    /// Close an iteration: shuffle on to the next rivers.
    pub fn advance(&mut self) {
        for c in &mut self.cards {
            for _ in 0..self.cfg.rivers.min(c.deck.len()) {
                c.shared[c.rivers[c.deck[c.next] as usize].kind].1 += 1;
                c.next += 1;
                if c.next == c.deck.len() {
                    c.next = 0;
                    let n = c.deck.len();
                    self.rng.partial_shuffle(&mut c.deck, n);
                }
            }
        }
        self.iters += 1;
    }

    /// How many turn cards there are, and which of them this solver works on (all at first).
    pub fn turns(&self) -> usize {
        self.cards.len()
    }
    pub fn own(&mut self, card: usize, mine: bool) {
        self.cards[card].mine = mine;
    }

    /// Hand a turn card over to another solver: everything learned about it.
    pub fn take(&mut self, card: usize) -> Vec<f32> {
        let c = &mut self.cards[card];
        c.mine = false;
        let mut out = vec![];
        for v in std::iter::once(&mut c.regret).chain(c.shared.iter_mut().map(|s| &mut s.0)) {
            out.push(!v.is_empty() as u8 as f32);
            out.append(v);
            *v = vec![];
        }
        out
    }
    /// The same without giving it away, for a solve that is written down half way.
    pub fn copy(&self, card: usize) -> Vec<f32> {
        let c = &self.cards[card];
        let all = || std::iter::once(&c.regret).chain(c.shared.iter().map(|s| &s.0));
        let mut out = Vec::with_capacity(all().map(|v| v.len() + 1).sum());
        for v in all() {
            out.push(!v.is_empty() as u8 as f32);
            out.extend_from_slice(v);
        }
        out
    }
    /// Everything learned on the flop itself. With [`LiveSolver::copy`] of every turn card and the number of iterations that is the whole solve.
    pub fn notes(&self) -> Vec<f32> {
        [&[self.weight, self.slips][..], &self.regret, &self.avg, &self.leaf[0], &self.leaf[1]].concat()
    }
    /// Go on from there: for a solver of the same spot that has done nothing yet, before its cards are given. The decks are shuffled as
    /// often as they were, so the rounds that follow are the very ones that would have followed. False if the notes are of another spot.
    pub fn resume(&mut self, iters: u32, notes: &[f32]) -> bool {
        let sizes = [self.regret.len(), self.avg.len(), self.leaf[0].len(), self.leaf[1].len()];
        if self.iters > 0 || notes.len() != 2 + sizes.iter().sum::<usize>() {
            return false;
        }
        (self.weight, self.slips) = (notes[0], notes[1]);
        let mut from = &notes[2..];
        let [a, b] = &mut self.leaf;
        for v in [&mut self.regret, &mut self.avg, a, b] {
            let (x, rest) = from.split_at(v.len());
            v.copy_from_slice(x);
            from = rest;
        }
        (0..iters).for_each(|_| self.advance());
        true
    }
    pub fn give(&mut self, card: usize, mut from: &[f32]) {
        let c = &mut self.cards[card];
        c.mine = true;
        let river = self.river_size * self.cfg.buckets * W;
        for (i, v) in std::iter::once(&mut c.regret).chain(c.shared.iter_mut().map(|s| &mut s.0)).enumerate() {
            let n = if from[0] > 0.0 { [self.turn.size, river][(i > 0) as usize] } else { 0 };
            *v = from[1..1 + n].to_vec();
            from = &from[1 + n..];
        }
    }

    /// Reach of `p`'s opponent at the end of every flop line.
    pub fn reach(&self, p: usize) -> Vec<f32> {
        let no = self.hands[1 - p].len();
        self.flop.leaves.iter().flat_map(|&s| &self.tmp.fr[s * no..][..no]).copied().collect()
    }
    pub fn follow(&mut self, p: usize, reach: &[f32]) {
        let (nh, no) = (self.hands[p].len(), self.hands[1 - p].len());
        for (&s, r) in self.flop.leaves.iter().zip(reach.chunks_exact(no)) {
            self.tmp.fr[s * no..][..no].copy_from_slice(r);
            self.tmp.fv[s * nh..][..nh].fill(0.0);
        }
    }

    /// Values for `p` at the end of every flop line, from the turn cards worked on.
    pub fn values(&self, p: usize) -> Vec<f32> {
        let nh = self.hands[p].len();
        self.flop.leaves.iter().flat_map(|&s| &self.tmp.fv[s * nh..][..nh]).copied().collect()
    }
    pub fn add(&mut self, p: usize, values: &[f32]) {
        let nh = self.hands[p].len();
        for (&s, v) in self.flop.leaves.iter().zip(values.chunks_exact(nh)) {
            self.tmp.fv[s * nh..][..nh].iter_mut().zip(v).for_each(|(x, v)| *x += v);
        }
    }

    fn small(&self) -> f32 {
        SLIP * (self.cfg.steady as f32 / (self.iters.max(1) as f32)).min(1.0)
    }

    /// Weight of what came before in the averages.
    fn gam(&self) -> f32 {
        // Early play is poor, and the value of a line lasts longer than the play: forget it quickly.
        let n = self.iters as f32;
        (n / (n + 1.0)).powi(6)
    }

    /// Carry the reach of `p`'s opponent through the flop.
    pub fn begin(&mut self, p: usize) {
        let mut t = std::mem::take(&mut self.tmp);
        let o = 1 - p;
        let (nh, no) = (self.hands[p].len(), self.hands[o].len());
        let gam = self.gam();
        self.hands[o].iter().zip(&mut t.fr).for_each(|(h, r)| *r = h.w);
        self.flop.down(p, no, nh, &self.regret, &mut t.fs, &mut t.fr, Some((&self.real, self.small())));
        for d in self.flop.decs.iter().filter(|d| d.player == o) {
            let reach = &t.fr[d.slot * no..][..no];
            for a in 0..d.kids.len() {
                let (g, s) = (&mut self.avg[d.at + a * no..][..no], &t.fs[d.at + a * no..][..no]);
                for i in 0..no {
                    g[i] = g[i] * gam + s[i] * reach[i];
                }
            }
        }
        for &s in &self.flop.leaves {
            t.fv[s * nh..][..nh].fill(0.0);
        }
        self.tmp = t;
    }

    /// Play out our turn cards.
    pub fn work(&mut self, p: usize) {
        let mut t = std::mem::take(&mut self.tmp);
        let o = 1 - p;
        let (nh, no) = (self.hands[p].len(), self.hands[o].len());
        let nb = self.cfg.buckets;
        let k = self.cfg.rivers;
        for ti in 0..self.cards.len() {
            let c = &mut self.cards[ti];
            if !c.mine {
                continue;
            }
            if c.regret.is_empty() {
                c.regret = vec![0.0; self.turn.size];
            }
            let gone = |h: &Hand, c: u8| h.a == c || h.b == c;
            // Hand the reach over to this turn card.
            for (l, r) in self.route.iter().enumerate() {
                let s = match r {
                    Ok(i) => self.turn.roots[*i],
                    Err(s) => *s,
                };
                let from = &t.fr[self.flop.leaves[l] * no..][..no];
                let to = &mut t.tr[s * no..][..no];
                for (i, h) in self.hands[o].iter().enumerate() {
                    to[i] = if gone(h, c.card) { 0.0 } else { from[i] };
                }
            }
            self.turn.down(p, no, nh, &c.regret, &mut t.ts, &mut t.tr, None);
            // The lines of a block side by side, for all rivers of this turn card.
            let big = t.lanes[0].len();
            for (k, bl) in self.blocks.iter().enumerate() {
                let at: Vec<usize> = bl.lanes.iter().map(|s| s * no).collect();
                line_up(&t.tr, &at, &mut t.r[k * big..][..no]);
                t.any[k] = t.r[k * big..][..no].iter().any(|r| *r != ZERO);
                t.sum[k * big..][..nh].fill(ZERO);
            }
            t.cnt[..nh].fill(0.0);
            for j in 0..k.min(c.deck.len()) {
                let ri = c.deck[(c.next + j) % c.deck.len()] as usize;
                let rv = &c.rivers[ri];
                let (x, y) = (c.card.min(rv.card) as usize, c.card.max(rv.card) as usize);
                let dead = mask(&self.spot.board) | bit(c.card) | bit(rv.card);
                let b = self.runouts[x * 52 + y].get_or_insert_with(|| Box::new(Runout::new(&self.hands, &self.same, dead, nb)));
                let sh = &mut c.shared[rv.kind];
                if sh.0.is_empty() {
                    sh.0 = vec![0.0; self.river_size * nb * W];
                }
                // Safety: any four-byte-aligned run of floats is a run of float arrays.
                let reg = unsafe { std::slice::from_raw_parts_mut(sh.0.as_mut_ptr() as *mut V, sh.0.len() / W) };
                let f = fade(sh.1);
                let op = &b.board.ord[p];
                t.one.clear();
                t.one.extend(op.iter().map(|&i| self.hands[p][i as usize].w));
                let w = std::mem::take(&mut t.one);
                for &i in op {
                    t.cnt[i as usize] += 1.0;
                }
                for &e in &rv.eq {
                    let pm = &self.perm[e][p];
                    op.iter().for_each(|&i| t.cnt[pm[i as usize] as usize] += 1.0);
                }
                let (big, lr, mut la) = (t.lanes[0].len(), std::mem::take(&mut t.r), std::mem::take(&mut t.sum));
                for (k, bl) in self.blocks.iter().enumerate() {
                    if !t.any[k] {
                        continue;
                    }
                    bl.play(b, p, nb, reg, f, &w, &lr[k * big..][..no], &mut t);
                    let to = &mut la[k * big..][..nh];
                    for (v, &i) in t.v.iter().zip(op) {
                        add(&mut to[i as usize], v);
                    }
                    for &e in &rv.eq {
                        let pm = &self.perm[e][p];
                        for (v, &i) in t.v.iter().zip(op) {
                            add(&mut to[pm[i as usize] as usize], v);
                        }
                    }
                }
                (t.r, t.sum) = (lr, la);
                t.one = w;
            }
            // Each hand sees 46 rivers, 44 of which any given opposing hand allows.
            for x in &mut t.cnt[..nh] {
                *x = if *x > 0.0 { 46.0 / 44.0 / *x } else { 0.0 };
            }
            for (k, bl) in self.blocks.iter().enumerate() {
                let sum = &mut t.sum[k * big..][..nh];
                for (x, c) in sum.iter_mut().zip(&t.cnt) {
                    for l in 0..W {
                        x[l] *= c;
                    }
                }
                let at: Vec<usize> = bl.lanes.iter().map(|s| s * nh).collect();
                spill(sum, &mut t.tv, &at);
            }
            self.turn.up(p, &self.plain, &mut t.lanes, &t.tr, &t.ts, &mut t.tv, Some((&mut c.regret, fade(self.iters))));
            for (l, r) in self.route.iter().enumerate() {
                let s = match r {
                    Ok(i) => self.turn.roots[*i],
                    Err(s) => *s,
                };
                let from = &mut t.tv[s * nh..][..nh];
                for (v, h) in from.iter_mut().zip(&self.hands[p]) {
                    *v = if gone(h, c.card) { 0.0 } else { *v / 45.0 };
                }
                let to = &mut t.fv[self.flop.leaves[l] * nh..][..nh];
                to.iter_mut().zip(&*from).for_each(|(x, v)| *x += v);
                for &e in &c.eq {
                    let pm = &self.perm[e][p];
                    (0..nh).for_each(|i| to[i] += from[pm[i] as usize]);
                }
            }
        }
        self.tmp = t;
    }

    /// Bring the values of the turn cards back to the root and learn from them.
    pub fn end(&mut self, p: usize) {
        let mut t = std::mem::take(&mut self.tmp);
        let nh = self.hands[p].len();
        let gam = self.gam();
        if p == 0 {
            self.weight = self.weight * gam + 1.0;
            self.slips = self.slips * gam + self.small();
        }
        for (l, &s) in self.flop.leaves.iter().enumerate() {
            let to = &mut self.leaf[p][l * nh..][..nh];
            to.iter_mut().zip(&t.fv[s * nh..]).for_each(|(x, v)| *x = *x * gam + v);
        }
        self.flop.up(p, &self.plain, &mut t.lanes, &t.fr, &t.fs, &mut t.fv, Some((&mut self.regret, fade(self.iters))));
        self.tmp = t;
    }

    /// Reach of `p`'s opponent and values for `p` in every flop slot, for the average strategies.
    fn read(&self, p: usize) -> (Vec<f32>, Vec<f32>, Vec<f32>) {
        let o = 1 - p;
        let (nh, no) = (self.hands[p].len(), self.hands[o].len());
        let (mut r, mut v, mut s) = (vec![0.0; self.flop.slots * no], vec![0.0; self.flop.slots * nh], vec![0.0; self.flop.size]);
        self.hands[o].iter().zip(&mut r).for_each(|(h, r)| *r = h.w);
        self.flop.down(p, no, nh, &self.avg, &mut s, &mut r, None);
        for (l, &x) in self.flop.leaves.iter().enumerate() {
            for i in 0..nh {
                v[x * nh + i] = self.leaf[p][l * nh + i] / self.weight.max(1e-9);
            }
        }
        let mut lanes = [0; 3].map(|_| vec![ZERO; nh.max(no) + 1]);
        self.flop.up(p, &self.plain, &mut lanes, &r, &s, &mut v, None);
        (r, v, s)
    }

    fn mean(&self, p: usize, v: &[f32]) -> f32 {
        self.hands[p].iter().zip(v).map(|(h, v)| h.w * v).sum::<f32>() / self.norm
    }

    /// Average value of the spot for a player, in chips.
    pub fn ev(&self, p: usize) -> f32 {
        self.mean(p, &self.read(p).1)
    }

    /// What a player could still gain by choosing better on the flop alone, as a share of the pot,
    /// averaged over both. True exploitability is higher, since later streets are not perfect.
    pub fn gap(&self) -> f32 {
        let gain = |p: usize| {
            let nh = self.hands[p].len();
            let (_, v, _) = self.read(p);
            let mut b = v.clone();
            for d in self.flop.decs.iter().rev() {
                for i in 0..nh {
                    let kids = d.kids.iter().map(|k| b[k.0 * nh + i]);
                    b[d.slot * nh + i] = if d.player == p { kids.fold(f32::MIN, f32::max) } else { kids.sum() };
                }
            }
            self.mean(p, &b) - self.mean(p, &v)
        };
        (gain(0) + gain(1)) / 2.0 / (self.spot.pot + self.spot.bets[0] + self.spot.bets[1]) as f32
    }

    /// Take the slips of training back out of an average strategy.
    fn clean(&self, d: &Dec, sig: &mut [f32]) {
        let (na, n) = (d.kids.len(), self.hands[d.player].len());
        for a in 0..na {
            let (k, e) = slip(self.slips / self.weight.max(1e-9), na, a, self.real.get(&d.at));
            sig[a * n..][..n].iter_mut().for_each(|x| *x = ((*x - e) / k).max(0.0));
        }
        let raw = sig.to_vec();
        matching(&raw, n, sig);
    }

    /// Inspect a flop decision reached by child indices, like [`Solver::probe`].
    pub fn probe(&self, path: &[usize]) -> Option<Probe> {
        let (mut n, mut d) = (&self.root, 0);
        let mut mine = [0, 1].map(|p| self.hands[p].iter().map(|h| h.w).collect::<Vec<f32>>());
        for &a in path {
            let dec = &self.flop.decs[d];
            let nh = self.hands[dec.player].len();
            let na = dec.kids.len();
            if a >= na {
                return None;
            }
            let mut s = vec![0.0; na * nh];
            matching(&self.avg[dec.at..dec.at + na * nh], nh, &mut s);
            self.clean(dec, &mut s);
            mine[dec.player].iter_mut().zip(&s[a * nh..]).for_each(|(r, s)| *r *= s);
            let (Kid::Node(k), End::Node(e)) = (n.kids.get(a)?, dec.kids[a].1) else { return None };
            (n, d) = (k, e);
        }
        let dec = &self.flop.decs[d];
        let p = dec.player;
        let (nh, no) = (self.hands[p].len(), self.hands[1 - p].len());
        let (r, v, s) = self.read(p);
        let mut s = s[dec.at..][..dec.kids.len() * nh].to_vec();
        self.clean(dec, &mut s);
        let den = compat(&self.hands[p], &self.hands[1 - p], &self.same[p], &r[dec.slot * no..][..no]);
        let hands = (0..nh)
            .filter(|&i| mine[p][i] > 0.0 && den[i] > 1e-6)
            .map(|i| ProbeHand {
                combo: self.hands[p][i].combo,
                reach: mine[p][i],
                strategy: (0..n.acts.len()).map(|a| s[a * nh + i]).collect(),
                values: dec.kids.iter().map(|k| v[k.0 * nh + i] / den[i]).collect(),
            })
            .collect();
        Some(Probe { player: p, acts: n.acts.clone(), put: n.put, before: 0, hands })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::eval::eval;
    use crate::game::Rake;

    fn spot(board: &str, r0: &str, r1: &str, pot: i32, stack: i32) -> Spot {
        Spot {
            board: parse_cards(board).unwrap(),
            pot,
            stacks: [stack; 2],
            bets: [0; 2],
            to_act: 0,
            raises: 0,
            ranges: [parse_range(r0).unwrap(), parse_range(r1).unwrap()],
            rake: Rake::MICRO,
        }
    }

    /// Eight rivers priced at once agree with the exact solver's one at a time.
    #[test]
    fn endings_match_the_exact_solver() {
        let sp = spot("Th9h4c", "22+,A2s+,KTo+,QTs+,87s,76s", "55+,A8s+,AJo+,KQs,JTs,T9s,43s", 600, 1500);
        let (hands, same, _) = deal_hands(&sp).unwrap();
        let mut rng = Rng::new(3);
        for run in ["2d7s", "4h4d", "Jh8h", "AcKc"] {
            let bd = mask(&sp.board) | mask(&parse_cards(run).unwrap());
            let b = Board::new(&hands, &same, bd);
            for p in 0..2 {
                let o = 1 - p;
                let opp: Vec<f32> = hands[o].iter().map(|h| if bd & (bit(h.a) | bit(h.b)) == 0 { rng.f32() } else { 0.0 }).collect();
                let x: Vec<V> = b.ord[o].iter().map(|&i| [opp[i as usize]; W]).chain([ZERO]).collect();
                let mut out = vec![ZERO; b.ord[p].len()];
                let (mut won, mut all) = (out.clone(), out.clone());
                b.price(p, &x, true, &mut won, &mut all);
                Tip::Show([450.0; W], [170.0; W]).pay(p, &won, &all, &mut out);
                let sorted = |p: usize| {
                    let mut v: Vec<(u32, u16)> = b.ord[p].iter().map(|&i| (eval(bd | bit(hands[p][i as usize].a) | bit(hands[p][i as usize].b)), i)).collect();
                    v.sort_unstable();
                    v
                };
                let want = showdown(&hands[p], &hands[o], &sorted(p), &sorted(o), &same[p], &opp, 730.0, 280.0, -170.0);
                for (v, &i) in out.iter().zip(&b.ord[p]) {
                    assert!((v[5] - want[i as usize]).abs() < 0.1, "{} {}", v[5], want[i as usize]);
                }
                b.price(p, &x, false, &mut won, &mut all);
                Tip::Fold([[-50.0; W]; 2]).pay(p, &won, &all, &mut out);
                let want = compat(&hands[p], &hands[o], &same[p], &opp);
                for (v, &i) in out.iter().zip(&b.ord[p]) {
                    assert!((v[2] + 50.0 * want[i as usize]).abs() < 0.1);
                }
            }
        }
    }

    /// Same values and nearly the same play as the exact solver, on boards with and without
    /// interchangeable suits.
    #[test]
    fn close_to_exact() {
        for board in ["Kd8c5h", "Td9d4h", "9d6d2d"] {
            let sp = spot(board, "99+,AJs+,KQs,76s", "88+,ATs+,AQo,KQs,JTs", 2000, 5000);
            let sizes = Sizes { bet: [vec![0.5], vec![0.6], vec![0.75]], raise: [vec![], vec![], vec![]], allin_spr: 1.0, max_raises: 1 };
            let mut e = Solver::new(sp.clone(), &sizes, &[]).unwrap();
            let ex = e.solve(150, Duration::from_secs(120), 0.002);
            let mut s = LiveSolver::new(sp, &sizes, &[], Config::default()).unwrap();
            s.solve(400, Duration::MAX);
            assert!(s.memory() < 60_000_000);
            for p in 0..2 {
                assert!((s.ev(p) - e.ev(p)).abs() < 14.0, "{board}: {} {} (exact to {ex})", s.ev(p), e.ev(p));
            }
            let (x, y) = (e.probe(&[]).unwrap(), s.probe(&[]).unwrap());
            assert_eq!((x.acts, x.hands.len()), (y.acts, y.hands.len()));
            let loss: f32 = x.hands.iter().zip(&y.hands).map(|(x, y)| {
                let best = x.values.iter().copied().fold(f32::MIN, f32::max);
                x.reach * y.strategy.iter().zip(&x.values).map(|(s, v)| s * (best - v)).sum::<f32>()
            }).sum::<f32>() / x.hands.iter().map(|h| h.reach).sum::<f32>();
            assert!(loss < 6.0, "{board}: the play loses {loss} chips in a 2000 pot");
        }
    }

    /// Solvers that share out the turn cards, and pass some on half way, find what one alone finds.
    #[test]
    fn sharing_the_work_changes_nothing() {
        let new = || {
            let sp = spot("Td9d4h", "99+,AJs+,KQs,76s", "88+,ATs+,AQo,KQs,JTs", 2000, 5000);
            LiveSolver::new(sp, &Sizes::default(), &[], Config { budget: 20_000_000, ..Default::default() }).unwrap()
        };
        let (mut one, mut team) = (new(), [new(), new(), new()]);
        let n = one.turns();
        (0..n).for_each(|c| (0..3).for_each(|k| team[k].own(c, c % 3 == k)));
        one.solve(12, Duration::MAX);
        for i in 0..12 {
            if i == 5 {
                for c in [0, 3, 4] {
                    let x = team[c % 3].take(c);
                    team[2].give(c, &x);
                }
            }
            for p in 0..2 {
                let [a, rest @ ..] = &mut team;
                a.begin(p);
                let r = a.reach(p);
                a.work(p);
                for b in rest {
                    b.follow(p, &r);
                    b.work(p);
                    a.add(p, &b.values(p));
                }
                a.end(p);
            }
            team.iter_mut().for_each(|t| t.advance());
        }
        assert_eq!(one.iters, team[0].iters);
        assert!((one.gap() - team[0].gap()).abs() < 2e-3, "{} {}", one.gap(), team[0].gap());
        (0..2).for_each(|p| assert!((one.ev(p) - team[0].ev(p)).abs() < 3.0, "{} {}", one.ev(p), team[0].ev(p)));
    }

    /// A solve that is written down, thrown away and taken up again ends where it would have ended, to the last bit.
    #[test]
    fn taken_up_again_it_is_the_same_solve() {
        let new = || {
            let sp = spot("Td9d4h", "99+,AJs+,KQs,76s", "88+,ATs+,AQo,KQs,JTs", 2000, 5000);
            LiveSolver::new(sp, &Sizes::default(), &[], Config { budget: 20_000_000, ..Default::default() }).unwrap()
        };
        let mut whole = new();
        whole.solve(20, Duration::MAX);
        let mut first = new();
        first.solve(9, Duration::MAX);
        let (notes, cards) = (first.notes(), (0..first.turns()).map(|c| first.copy(c)).collect::<Vec<_>>());
        let mut then = new();
        assert!(!then.resume(first.iters, &notes[1..]));
        assert!(then.resume(first.iters, &notes));
        cards.iter().enumerate().for_each(|(c, x)| then.give(c, x));
        assert_eq!((then.iters, then.gap().to_bits()), (9, first.gap().to_bits()));
        then.solve(11, Duration::MAX);
        assert_eq!(then.notes(), whole.notes());
        assert!((0..whole.turns()).all(|c| then.copy(c) == whole.copy(c)));
    }

    /// Spots that begin facing a bet, and bets of an odd size that were really made.
    #[test]
    fn starts_facing_a_bet() {
        let mut sp = spot("Kd8c5h", "99+,AJs+,KQs,76s", "88+,ATs+,AQo,KQs,JTs", 1000, 5000);
        sp.bets = [400, 0];
        sp.stacks = [4600, 5000];
        sp.to_act = 1;
        sp.raises = 1;
        let mut s = LiveSolver::new(sp, &Sizes::default(), &[Act::To(1555)], Config::default()).unwrap();
        s.solve(30, Duration::MAX);
        let r = s.probe(&[]).unwrap();
        assert_eq!((r.player, r.acts[0]), (1, Act::Fold));
        let i = r.acts.iter().position(|&a| a == Act::To(1555)).unwrap();
        assert!(s.probe(&[i]).unwrap().hands.iter().all(|h| h.values.iter().all(|v| v.is_finite())));
        assert!(s.probe(&[0]).is_none());
    }
}
