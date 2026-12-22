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
use crate::eval::{bit, eval, mask};
use crate::rng::Rng;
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
    /// Betting is over; see [`Street::leaves`].
    Leaf,
    /// What each player nets.
    Fold([f32; 2]),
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
                Kid::Fold(f, put) => End::Fold(net(*f, *put)),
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
    ord: [Vec<u16>; 2],
    cards: [Vec<[u8; 2]>; 2],
    /// Number of opposing hands beaten, and beaten or tied.
    lo: [Vec<u16>; 2],
    hi: [Vec<u16>; 2],
    /// Where the same two cards sit in the other list.
    own: [Vec<u16>; 2],
    /// By the share of the other range beaten, so that a bucket means the same on every board.
    bucket: [Vec<u8>; 2],
    /// Which kind of river this is, given the turn. See [`kind`].
    kind: [u8; 2],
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
}

struct TurnCard {
    card: Card,
    eq: Vec<usize>,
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
}

impl Default for Config {
    fn default() -> Self {
        Config { buckets: 64, rivers: 3, budget: 200_000_000, seed: 1 }
    }
}

pub struct LiveSolver {
    pub spot: Spot,
    pub root: Node,
    pub cfg: Config,
    hands: [Vec<Hand>; 2],
    same: [Vec<u16>; 2],
    perm: Vec<[Vec<u16>; 2]>,
    norm: f32,
    flop: Street,
    turn: Street,
    /// For each flop leaf: its turn tree, or its slot in the turn tables if all the money is in.
    route: Vec<Result<usize, usize>>,
    /// Slots of the turn tables whose values come from rivers.
    tips: Vec<usize>,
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
    acc: Vec<f32>,
    cnt: Vec<f32>,
    one: Vec<f32>,
    r: Vec<V>,
    x: Vec<V>,
    f: Vec<V>,
    s: Vec<V>,
    v: Vec<V>,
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
fn slip(na: usize, a: usize, real: Option<&usize>) -> (f32, f32) {
    let seen = if real.is_some() { TREMBLE } else { 0.0 };
    (1.0 - SLIP - seen, SLIP / na as f32 + if real == Some(&a) { seen } else { 0.0 })
}
const SLIP: f32 = 0.001;

/// Regret matching, action-major; also turns sums into averages.
fn matching(src: &[f32], n: usize, out: &mut [f32]) {
    let na = src.len() / n;
    let u = 1.0 / na as f32;
    if na == 2 {
        let (a, b) = src.split_at(n);
        let (x, y) = out.split_at_mut(n);
        for i in 0..n {
            let (p, q) = (a[i].max(0.0), b[i].max(0.0));
            let s = p + q;
            let k = 1.0 / if s > 0.0 { s } else { 1.0 };
            x[i] = if s > 0.0 { p * k } else { u };
            y[i] = if s > 0.0 { q * k } else { u };
        }
        return;
    }
    for i in 0..n {
        let s: f32 = (0..na).map(|a| src[a * n + i].max(0.0)).sum();
        for a in 0..na {
            out[a * n + i] = if s > 0.0 { src[a * n + i].max(0.0) / s } else { u };
        }
    }
}

impl Street {
    /// Carry the opponent's reach from the roots to every slot, `p` being the player updated.
    fn down(&self, p: usize, no: usize, nh: usize, src: &[f32], sig: &mut [f32], reach: &mut [f32], real: Option<&std::collections::HashMap<usize, usize>>) {
        for d in &self.decs {
            let n = if d.player == p { nh } else { no };
            let na = d.kids.len();
            matching(&src[d.at..d.at + na * n], n, &mut sig[d.at..d.at + na * n]);
            if let Some(real) = real.filter(|_| d.player != p) {
                for a in 0..na {
                    let (k, e) = slip(na, a, real.get(&d.at));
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
    fn up(&self, p: usize, h: &[Vec<Hand>; 2], same: &[u16], reach: &[f32], sig: &[f32], val: &mut [f32], mut reg: Option<(&mut [f32], (f32, f32))>) {
        let (nh, no) = (h[p].len(), h[1 - p].len());
        for d in self.decs.iter().rev() {
            for &(s, e) in &d.kids {
                if let End::Fold(x) = e {
                    let r = &reach[s * no..][..no];
                    let v = &mut val[s * nh..][..nh];
                    v.copy_from_slice(&compat(&h[p], &h[1 - p], same, r));
                    v.iter_mut().for_each(|v| *v *= x[p]);
                }
            }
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
    fn new(hands: &[Vec<Hand>; 2], board: u64, buckets: usize, kind: [u8; 2]) -> Runout {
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
        let mut place = [vec![NONE; NC], vec![NONE; NC]];
        for p in 0..2 {
            list[p].iter().enumerate().for_each(|(j, x)| place[p][hands[p][x.1 as usize].combo] = j as u16);
        }
        let side = |p: usize| {
            let (me, foe) = (&list[p], &list[1 - p]);
            let (mut lo, mut hi) = (Vec::with_capacity(me.len()), Vec::with_capacity(me.len()));
            let (mut j, mut k) = (0, 0);
            for &(s, _) in me {
                while j < foe.len() && foe[j].0 < s {
                    j += 1;
                }
                while k < foe.len() && foe[k].0 <= s {
                    k += 1;
                }
                lo.push(j as u16);
                hi.push(k as u16);
            }
            let mut sum = vec![0.0f32];
            foe.iter().for_each(|x| sum.push(sum[sum.len() - 1] + hands[1 - p][x.1 as usize].w));
            let all = sum[foe.len()].max(1e-9);
            let bucket = lo.iter().zip(&hi).map(|(&l, &h): (&u16, &u16)| {
                (((sum[l as usize] + sum[h as usize]) / 2.0 / all * buckets as f32) as usize).min(buckets - 1) as u8
            }).collect();
            (lo, hi, bucket)
        };
        let (a, b) = (side(0), side(1));
        Runout {
            ord: [0, 1].map(|p| list[p].iter().map(|x| x.1).collect()),
            cards: [0, 1].map(|p| list[p].iter().map(|x| [hands[p][x.1 as usize].a, hands[p][x.1 as usize].b]).collect()),
            own: [0, 1].map(|p| list[p].iter().map(|x| place[1 - p][hands[p][x.1 as usize].combo]).collect()),
            lo: [a.0, b.0],
            hi: [a.1, b.1],
            bucket: [a.2, b.2],
            kind,
        }
    }
}

#[inline(always)]
fn add(a: &mut V, b: &V) {
    for l in 0..W {
        a[l] += b[l];
    }
}

/// The opponent's reach, in total and by card held (64 long so that no bounds need checking).
struct Mass {
    all: V,
    by: [V; 64],
}

impl Mass {
    fn new(co: &[[u8; 2]], x: &[V]) -> Mass {
        let mut m = Mass { all: ZERO, by: [ZERO; 64] };
        for (c, x) in co.iter().zip(x) {
            add(&mut m.all, x);
            add(&mut m.by[c[0] as usize & 63], x);
            add(&mut m.by[c[1] as usize & 63], x);
        }
        m
    }
}

/// Values of a river ending for each of `p`'s hands. `x` is the opponent's reach, weakest first.
fn ending(b: &Runout, p: usize, x: &[V], mass: &Mass, tip: &Tip, out: &mut [V]) {
    let (cp, co) = (&b.cards[p][..], &b.cards[1 - p][..]);
    let n = cp.len();
    let x = &x[..co.len()];
    let out = &mut out[..n];
    let own = &b.own[p][..n];
    let Mass { all, by } = mass;
    let held = |i: usize| if own[i] == NONE { &ZERO } else { &x[own[i] as usize] };
    match tip {
        Tip::Fold(pay) => {
            let pay = &pay[p];
            for i in 0..n {
                let (u, v, o) = (&by[cp[i][0] as usize & 63], &by[cp[i][1] as usize & 63], held(i));
                for l in 0..W {
                    out[i][l] = pay[l] * (all[l] - u[l] - v[l] + o[l]);
                }
            }
        }
        Tip::Show(half, put) => {
            // Weight beaten plus weight beaten or tied: each unit is worth half the pot. Hands of one
            // strength are priced once before the equal hands opposite are added, and once after.
            let mut z = ZERO;
            let mut zy = [ZERO; 64];
            let (lo, hi) = (&b.lo[p][..n], &b.hi[p][..n]);
            let (mut i, mut j) = (0, 0);
            while i < n {
                while j < lo[i] as usize {
                    add(&mut z, &x[j]);
                    add(&mut zy[co[j][0] as usize & 63], &x[j]);
                    add(&mut zy[co[j][1] as usize & 63], &x[j]);
                    j += 1;
                }
                let end = i + (i..n).take_while(|&k| (lo[k], hi[k]) == (lo[i], hi[i])).count();
                for i in i..end {
                    let (c, d) = (cp[i][0] as usize & 63, cp[i][1] as usize & 63);
                    let (u, v, s, t, o) = (&zy[c], &zy[d], &by[c], &by[d], held(i));
                    for l in 0..W {
                        out[i][l] = half[l] * (z[l] - u[l] - v[l]) - put[l] * (all[l] - s[l] - t[l] + o[l]);
                    }
                }
                while j < hi[i] as usize {
                    add(&mut z, &x[j]);
                    add(&mut zy[co[j][0] as usize & 63], &x[j]);
                    add(&mut zy[co[j][1] as usize & 63], &x[j]);
                    j += 1;
                }
                for i in i..end {
                    let (u, v, o) = (&zy[cp[i][0] as usize & 63], &zy[cp[i][1] as usize & 63], held(i));
                    for l in 0..W {
                        out[i][l] += half[l] * (z[l] - u[l] - v[l] + o[l]);
                    }
                }
                i = end;
            }
        }
        Tip::Node => unreachable!(),
    }
}

impl Block {
    /// Play out one river for `p` against the opponent's reach in `t.r`; values end up in `t.v`.
    #[allow(clippy::too_many_arguments)]
    fn play(&self, b: &Runout, p: usize, nb: usize, reg: &mut [V], fade: (f32, f32), w: &[f32], t: &mut Tmp) {
        let (n, m) = (b.ord[p].len(), b.ord[1 - p].len());
        let Tmp { r, x, f, s, v, .. } = t;
        if let Some((half, put)) = self.show {
            return ending(b, p, r, &Mass::new(&b.cards[1 - p], r), &Tip::Show(half, put), v);
        }
        let (bp, bo) = (&b.bucket[p][..n], &b.bucket[1 - p][..m]);
        f[..nb].fill([1.0; W]);
        for d in &self.turns {
            let na = d.kids.len();
            // Regret matching.
            let g = &reg[d.at * nb..][..na * nb];
            let q = &mut s[d.at * nb..][..na * nb];
            for i in 0..nb {
                let mut sum = ZERO;
                for a in 0..na {
                    for l in 0..W {
                        sum[l] += g[a * nb + i][l].max(0.0);
                    }
                }
                for a in 0..na {
                    for l in 0..W {
                        let y = g[a * nb + i][l].max(0.0) / if sum[l] > 0.0 { sum[l] } else { 1.0 };
                        q[a * nb + i][l] = if sum[l] > 0.0 { y } else { 1.0 / na as f32 };
                    }
                }
            }
            for (a, k) in d.kids.iter().enumerate() {
                let (lo, hi) = f.split_at_mut(k.0 * nb);
                let (from, to) = (&lo[d.slot * nb..][..nb], &mut hi[..nb]);
                if d.player == p {
                    to.copy_from_slice(from);
                } else {
                    for i in 0..nb {
                        for l in 0..W {
                            to[i][l] = from[i][l] * q[a * nb + i][l];
                        }
                    }
                }
            }
        }
        for d in self.turns.iter().rev() {
            let mut mass = None;
            for (s, tip) in &d.kids {
                if matches!(tip, Tip::Node) {
                    continue;
                }
                // The opponent's reach is the same whatever we do.
                if mass.is_none() || d.player != p {
                    let f = &f[s * nb..][..nb];
                    for j in 0..m {
                        let g = &f[bo[j] as usize];
                        for l in 0..W {
                            x[j][l] = r[j][l] * g[l];
                        }
                    }
                    mass = Some(Mass::new(&b.cards[1 - p], &x[..m]));
                }
                ending(b, p, &x[..m], mass.as_ref().unwrap(), tip, &mut v[s * n..][..n]);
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
            let q = &s[d.at * nb..][..na * nb];
            for (a, k) in d.kids.iter().enumerate() {
                let y = &tail[k.0 * n - off..][..n];
                let q = &q[a * nb..][..nb];
                for i in 0..n {
                    let g = &q[bp[i] as usize];
                    for l in 0..W {
                        out[i][l] += g[l] * y[i][l];
                    }
                }
            }
            for (a, k) in d.kids.iter().enumerate() {
                let y = &tail[k.0 * n - off..][..n];
                let g = &mut reg[(d.at + a) * nb..][..nb];
                for z in g.iter_mut() {
                    for l in 0..W {
                        z[l] *= if z[l] > 0.0 { fade.0 } else { fade.1 };
                    }
                }
                for i in 0..n {
                    let z = &mut g[bp[i] as usize];
                    for l in 0..W {
                        z[l] += w[i] * (y[i][l] - out[i][l]);
                    }
                }
            }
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
                let rivers: Vec<River> = reps(dead | bit(c), &fix).into_iter().map(|(card, eq)| River { card, eq }).collect();
                let mut deck: Vec<u8> = (0..rivers.len() as u8).collect();
                let n = deck.len();
                rng.partial_shuffle(&mut deck, n);
                TurnCard { card: c, eq, regret: vec![0.0; used[1]], rivers, shared: vec![(vec![], 0); KINDS], deck, next: 0 }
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
            acc: vec![0.0; turn.slots * big],
            cnt: vec![0.0; big],
            one: vec![0.0; big],
            r: vec![ZERO; big],
            x: vec![ZERO; big],
            f: vec![ZERO; slots * nb],
            s: vec![ZERO; river_size * nb],
            v: vec![ZERO; slots * big],
        };
        Some(LiveSolver {
            regret: avg.clone(),
            avg,
            leaf,
            weight: 0.0,
            spot,
            root,
            cfg,
            hands,
            same,
            perm,
            norm,
            flop,
            turn,
            route,
            tips,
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
        (self.tips.len(), self.blocks.len(), self.river_size)
    }

    /// Memory needed once every board has been seen, in bytes.
    pub fn memory(&self) -> usize {
        let boards: usize = self.cards.iter().map(|c| c.rivers.len()).sum();
        self.cards.len() * KINDS * self.river_size * self.cfg.buckets * W * 4
            + self.cards.len() * self.turn.size * 4
            + 1176.min(boards) * (self.hands[0].len() + self.hands[1].len()) * 11
            + (self.flop.slots + 3 * self.turn.slots) * self.hands[0].len().max(self.hands[1].len()) * 4
    }

    /// Run up to `max` iterations or until time is up. Returns [`LiveSolver::gap`].
    pub fn solve(&mut self, max: u32, limit: Duration) -> f32 {
        let t0 = Instant::now();
        for _ in 0..max {
            for p in 0..2 {
                self.pass(p);
            }
            for c in &mut self.cards {
                for _ in 0..self.cfg.rivers.min(c.deck.len()) {
                    let r = c.rivers[c.deck[c.next] as usize].card;
                    let k = self.runouts[c.card.min(r) as usize * 52 + c.card.max(r) as usize].as_ref().map_or(0, |b| b.kind[(c.card > r) as usize]);
                    c.shared[k as usize].1 += 1;
                    c.next += 1;
                    if c.next == c.deck.len() {
                        c.next = 0;
                        let n = c.deck.len();
                        self.rng.partial_shuffle(&mut c.deck, n);
                    }
                }
            }
            self.iters += 1;
            if t0.elapsed() >= limit {
                break;
            }
        }
        self.gap()
    }

    fn pass(&mut self, p: usize) {
        let mut t = std::mem::take(&mut self.tmp);
        let o = 1 - p;
        let (nh, no) = (self.hands[p].len(), self.hands[o].len());
        let nb = self.cfg.buckets;
        let n = self.iters as f32;
        // Early play is poor, and the value of a line lasts longer than the play: forget it quickly.
        let gam = (n / (n + 1.0)).powi(6);
        self.hands[o].iter().zip(&mut t.fr).for_each(|(h, r)| *r = h.w);
        self.flop.down(p, no, nh, &self.regret, &mut t.fs, &mut t.fr, Some(&self.real));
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
        let k = self.cfg.rivers;
        for ti in 0..self.cards.len() {
            let c = &mut self.cards[ti];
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
            for &s in &self.tips {
                t.acc[s * nh..][..nh].fill(0.0);
            }
            t.cnt[..nh].fill(0.0);
            for j in 0..k.min(c.deck.len()) {
                let ri = c.deck[(c.next + j) % c.deck.len()] as usize;
                let rv = &c.rivers[ri];
                let (x, y) = (c.card.min(rv.card) as usize, c.card.max(rv.card) as usize);
                let dead = mask(&self.spot.board) | bit(c.card) | bit(rv.card);
                let b = self.runouts[x * 52 + y].get_or_insert_with(|| Box::new(Runout::new(&self.hands, dead, nb, {
                    let on = |c: usize| [&self.spot.board[..], &[c as u8]].concat();
                    [kind(&on(x), y as u8), kind(&on(y), x as u8)]
                })));
                let sh = &mut c.shared[b.kind[(c.card > rv.card) as usize] as usize];
                if sh.0.is_empty() {
                    sh.0 = vec![0.0; self.river_size * nb * W];
                }
                // Safety: any four-byte-aligned run of floats is a run of float arrays.
                let reg = unsafe { std::slice::from_raw_parts_mut(sh.0.as_mut_ptr() as *mut V, sh.0.len() / W) };
                let f = fade(sh.1);
                let (op, oo) = (&b.ord[p], &b.ord[o]);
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
                for bl in &self.blocks {
                    let mut any = 0.0;
                    for l in 0..W {
                        match bl.lanes.get(l) {
                            Some(&s) => {
                                let from = &t.tr[s * no..][..no];
                                for (r, &i) in t.r.iter_mut().zip(oo) {
                                    r[l] = from[i as usize];
                                    any += r[l];
                                }
                            }
                            None => t.r[..oo.len()].iter_mut().for_each(|r| r[l] = 0.0),
                        }
                    }
                    if any == 0.0 {
                        continue;
                    }
                    bl.play(b, p, nb, reg, f, &w, &mut t);
                    for (l, &s) in bl.lanes.iter().enumerate() {
                        let to = &mut t.acc[s * nh..][..nh];
                        for (v, &i) in t.v.iter().zip(op) {
                            to[i as usize] += v[l];
                        }
                        for &e in &rv.eq {
                            let pm = &self.perm[e][p];
                            for (v, &i) in t.v.iter().zip(op) {
                                to[pm[i as usize] as usize] += v[l];
                            }
                        }
                    }
                }
                t.one = w;
            }
            // Each hand sees 46 rivers, 44 of which any given opposing hand allows.
            for x in &mut t.cnt[..nh] {
                *x = if *x > 0.0 { 46.0 / 44.0 / *x } else { 0.0 };
            }
            for &s in &self.tips {
                for i in 0..nh {
                    t.tv[s * nh + i] = t.acc[s * nh + i] * t.cnt[i];
                }
            }
            self.turn.up(p, &self.hands, &self.same[p], &t.tr, &t.ts, &mut t.tv, Some((&mut c.regret, fade(self.iters))));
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
        if p == 0 {
            self.weight = self.weight * gam + 1.0;
        }
        for (l, &s) in self.flop.leaves.iter().enumerate() {
            let to = &mut self.leaf[p][l * nh..][..nh];
            to.iter_mut().zip(&t.fv[s * nh..]).for_each(|(x, v)| *x = *x * gam + v);
        }
        self.flop.up(p, &self.hands, &self.same[p], &t.fr, &t.fs, &mut t.fv, Some((&mut self.regret, fade(self.iters))));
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
        self.flop.up(p, &self.hands, &self.same[p], &r, &s, &mut v, None);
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
            let (k, e) = slip(na, a, self.real.get(&d.at));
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
            let b = Runout::new(&hands, bd, 64, [0; 2]);
            for p in 0..2 {
                let o = 1 - p;
                let opp: Vec<f32> = hands[o].iter().map(|h| if bd & (bit(h.a) | bit(h.b)) == 0 { rng.f32() } else { 0.0 }).collect();
                let x: Vec<V> = b.ord[o].iter().map(|&i| [opp[i as usize]; W]).collect();
                let mut out = vec![ZERO; b.ord[p].len()];
                let mass = Mass::new(&b.cards[o], &x);
                ending(&b, p, &x, &mass, &Tip::Show([450.0; W], [170.0; W]), &mut out);
                let sorted = |p: usize| {
                    let mut v: Vec<(u32, u16)> = b.ord[p].iter().map(|&i| (eval(bd | bit(hands[p][i as usize].a) | bit(hands[p][i as usize].b)), i)).collect();
                    v.sort_unstable();
                    v
                };
                let want = showdown(&hands[p], &hands[o], &sorted(p), &sorted(o), &same[p], &opp, 730.0, 280.0, -170.0);
                for (v, &i) in out.iter().zip(&b.ord[p]) {
                    assert!((v[5] - want[i as usize]).abs() < 0.1, "{} {}", v[5], want[i as usize]);
                }
                ending(&b, p, &x, &mass, &Tip::Fold([[-50.0; W]; 2]), &mut out);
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
