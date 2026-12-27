//! Playing a whole hand at a table: follows the public action, keeps a range for every seat, and
//! chooses an action for one seat at a time.
//!
//! Everything kept between requests is public (the action, the board, the ranges it implies and
//! solutions for whole ranges). Hole cards arrive only with the request of the seat that holds
//! them and are never stored, so no seat can profit from another seat's cards.
//!
//! Before the flop the blueprint decides. After it: heads-up turns and rivers are solved exactly,
//! range against range; turns and rivers with three or more players by the bot's multiway solver; flops by a sampling
//! solver that plays the current street in full and later streets in a coarse form. Weak player types follow simple
//! rules on equity and price instead.

use pokey_bot::abstraction::{eff_behind, nearest, phantom, Abs, Menu, MAX_ACTS};
use pokey_bot::blueprint::Blueprint;
use pokey_bot::buckets::{Buckets, PERCENTILE};
use pokey_bot::cards::*;
use pokey_bot::clock::Instant;
use pokey_bot::eval::{bit, eval, mask};
use pokey_bot::game::{Action, Rake, State, MAXP, PF_LIMP, PF_RAISE};
use pokey_bot::rng::Rng;
use pokey_bot::solver::{Act, Sizes, Solver, Spot, Step};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::rc::Rc;
use std::time::Duration;

use crate::multi::Multi;
use crate::{bb, cards, chips, num, range, round, Res};

/// Share of play put down to noise when reading an action, so ranges never collapse.
const DOUBT: f32 = 0.04;

/* ---------- the sampling solver ---------- */

struct Hand {
    combo: usize,
    cards: u64,
    w: f32,
}
enum Kid {
    Node(usize),
    Leave(State),
}
struct Node {
    player: usize,
    acts: Vec<Action>,
    kids: Vec<Kid>,
    at: usize,
}
/// How every combo ranks on a full board, and which bucket it plays from on that street.
struct Row {
    rank: Vec<u16>,
    bucket: Vec<u8>,
}
const K: usize = 24;

/// Boards met while sampling, worked out once each.
#[derive(Default)]
struct Rows {
    river: HashMap<u64, Rc<Row>>,
    turn: HashMap<u64, Rc<Row>>,
}
fn bucket(p: f32) -> u8 {
    ((p.powf(1.4) * K as f32) as usize).min(K - 1) as u8
}
impl Rows {
    fn river(&mut self, bd: u64) -> Rc<Row> {
        self.river
            .entry(bd)
            .or_insert_with(|| {
                let mut v: Vec<(u32, u16)> = (0..NC)
                    .filter_map(|c| {
                        let h = bit(COMBOS[c].0) | bit(COMBOS[c].1);
                        (h & bd == 0).then(|| (eval(bd | h), c as u16))
                    })
                    .collect();
                v.sort_unstable();
                let mut r = Row { rank: vec![0; NC], bucket: vec![0; NC] };
                let (mut i, n) = (0, v.len());
                while i < n {
                    let j = i + v[i..].iter().take_while(|x| x.0 == v[i].0).count();
                    let b = bucket((i + j) as f32 / (2 * n) as f32);
                    for x in &v[i..j] {
                        r.rank[x.1 as usize] = i as u16 + 1;
                        r.bucket[x.1 as usize] = b;
                    }
                    i = j;
                }
                Rc::new(r)
            })
            .clone()
    }
    /// Turn hands are ordered by the mean square of their final standing, which lifts draws.
    fn turn(&mut self, bd: u64, rng: &mut Rng) -> Rc<Row> {
        if let Some(r) = self.turn.get(&bd) {
            return r.clone();
        }
        let mut deck: Vec<u8> = (0..52).filter(|&c| bd & bit(c) == 0).collect();
        rng.partial_shuffle(&mut deck, 12);
        let (mut sum, mut n) = (vec![0.0f32; NC], vec![0.0f32; NC]);
        for &c in &deck[..12] {
            let r = self.river(bd | bit(c));
            for i in 0..NC {
                if r.rank[i] > 0 {
                    let x = r.rank[i] as f32 / NC as f32;
                    sum[i] += x * x;
                    n[i] += 1.0;
                }
            }
        }
        let mut v: Vec<(f32, usize)> = (0..NC).filter(|&i| n[i] > 0.0).map(|i| (sum[i] / n[i], i)).collect();
        v.sort_unstable_by(|a, b| a.0.total_cmp(&b.0));
        let mut r = Row { rank: vec![], bucket: vec![0; NC] };
        v.iter().enumerate().for_each(|(k, x)| r.bucket[x.1] = bucket(k as f32 / v.len() as f32));
        let r = Rc::new(r);
        self.turn.insert(bd, r.clone());
        r
    }
}

/// How a new card changes the board: pairs it, brings a third or fourth of a suit, or tops it.
fn public_class(before: &[Card], c: Card) -> usize {
    let same = before.iter().filter(|&&b| suit(b) == suit(c)).count();
    let pair = before.iter().any(|&b| rank(b) == rank(c));
    let over = before.iter().all(|&b| rank(b) < rank(c));
    pair as usize | (over as usize) << 1 | (same.saturating_sub(1).min(2)) << 2
}

struct Run {
    p: usize,
    t: f32,
    /// Hands of the player being trained that do not clash with the deal: index, showdown rank.
    idx: Vec<u32>,
    rank: Vec<u8>,
    ranks: usize,
    w: Vec<f32>,
    /// Buckets per later street, ours and the opponents'.
    own: [Vec<u8>; 2],
    foe: [[u8; 2]; MAXP],
    held: [usize; MAXP],
    strength: [u32; MAXP],
    class: [u64; 2],
}

struct Crowd {
    base: State,
    board: Vec<Card>,
    rake: Rake,
    hands: Vec<Vec<Hand>>,
    cum: Vec<Vec<f32>>,
    nodes: Vec<Node>,
    size: usize,
}
struct Mem {
    regret: Vec<f32>,
    avg: Vec<f32>,
    later: HashMap<u64, Vec<f32>>,
    rows: Rows,
    rng: Rng,
}

/// Bets on the street being solved, richest first; the first that keeps the tree small is used.
struct Size {
    bet: &'static [f32],
    raises: u8,
    spr: f32,
    /// A bet may be raised as long as fewer than this many players have called it, so that the first to face it
    /// always can: a set that may only call goes wrong. The decision being asked about always has its raise.
    callers: usize,
}
const SIZES: [Size; 4] = [
    Size { bet: &[0.33, 0.75], raises: 2, spr: 1.5, callers: 9 },
    Size { bet: &[0.5], raises: 2, spr: 1.5, callers: 9 },
    Size { bet: &[0.5], raises: 2, spr: 1.0, callers: 2 },
    Size { bet: &[0.6], raises: 2, spr: 0.0, callers: 1 },
];

fn options(s: &State, z: &Size, asked: bool) -> Vec<Action> {
    let call = s.to_call();
    let mut v = if call > 0 { vec![Action::Fold, Action::Call] } else { vec![Action::Call] };
    if !s.can_raise() {
        return v;
    }
    let callers = (0..s.n as usize).filter(|&q| q as u8 != s.agg && s.is_live(q) && s.bet[q] == s.cur_bet).count();
    if s.raises > 0 && callers >= z.callers && !asked {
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
    v.extend(to.into_iter().map(|x| s.legalize(Action::RaiseTo(x))));
    v.dedup();
    v
}

/// Options on streets after the one being solved: check, one bet, one raise, or all-in when close.
fn simple(s: &State) -> Vec<Action> {
    options(s, &Size { bet: &[0.66], raises: if s.live() > 2 { 1 } else { 2 }, spr: 0.8, callers: 9 }, false)
}

fn matched(reg: &[f32], width: usize, na: usize, row: usize, out: &mut [f32]) {
    let mut sum = 0.0;
    for a in 0..na {
        out[a] = reg[a * width + row].max(0.0);
        sum += out[a];
    }
    out[..na].iter_mut().for_each(|x| *x = if sum > 0.0 { *x / sum } else { 1.0 / na as f32 });
}

impl Crowd {
    fn new(base: State, board: &[Card], ranges: &[Range], rake: Rake) -> Option<Crowd> {
        let dead = mask(board);
        let n = base.n as usize;
        let hands: Vec<Vec<Hand>> = (0..n)
            .map(|p| {
                let all = COMBOS.iter().enumerate().map(|(c, &(a, b))| Hand { combo: c, cards: bit(a) | bit(b), w: ranges[p][c] });
                all.filter(|h| base.is_live(p) && h.w > 0.0 && h.cards & dead == 0).collect()
            })
            .collect();
        if (0..n).any(|p| base.is_live(p) && hands[p].is_empty()) {
            return None;
        }
        let cum = hands.iter().map(|h| h.iter().scan(0.0, |t, h| { *t += h.w; Some(*t) }).collect()).collect();
        let mut c = Crowd { base, board: board.to_vec(), rake, hands, cum, nodes: vec![], size: 0 };
        let cap = if base.live() == 2 { 60 } else { 160 };
        for z in &SIZES {
            c.nodes.clear();
            c.size = 0;
            if c.build(&base, z, cap).is_some() {
                return Some(c);
            }
        }
        c.nodes.clear();
        c.size = 0;
        c.build(&base, &SIZES[3], 4000).map(|_| c)
    }

    fn build(&mut self, s: &State, z: &Size, cap: usize) -> Option<usize> {
        if self.nodes.len() >= cap {
            return None;
        }
        let id = self.nodes.len();
        let player = s.to_act as usize;
        let acts = options(s, z, id == 0);
        let at = self.size;
        self.size += acts.len() * self.hands[player].len();
        self.nodes.push(Node { player, acts: acts.clone(), kids: vec![], at });
        let mut kids = vec![];
        for a in acts {
            let mut t = *s;
            t.apply(a);
            kids.push(if t.done || t.street != self.base.street { Kid::Leave(t) } else { Kid::Node(self.build(&t, z, cap)?) });
        }
        self.nodes[id].kids = kids;
        Some(id)
    }

    fn solve(&self, m: &mut Mem, limit: Duration, min: u32, max: u32) -> u32 {
        let t0 = Instant::now();
        let who: Vec<usize> = (0..self.base.n as usize).filter(|&p| self.base.can_act(p)).collect();
        let mut k = 0;
        while k < min || (k < max && t0.elapsed() < limit) {
            k += 1;
            for &p in &who {
                if let Some(r) = self.sample(m, p, k as f32) {
                    self.walk(m, 0, &r);
                }
                if k % 8 == 0 {
                    let reach = vec![k as f32; self.hands[p].len()];
                    self.average(m, 0, p, &reach);
                }
            }
        }
        k
    }

    fn sample(&self, m: &mut Mem, p: usize, t: f32) -> Option<Run> {
        let n = self.base.n as usize;
        let known = mask(&self.board);
        let live: Vec<usize> = (0..n).filter(|&q| q != p && self.base.is_live(q)).collect();
        let mut held = [0usize; MAXP];
        let mut used = 0;
        for tries in 0.. {
            if tries == 500 {
                return None;
            }
            used = known;
            let ok = live.iter().all(|&q| {
                let c = &self.cum[q];
                let x = m.rng.f32() * c[c.len() - 1];
                held[q] = c.partition_point(|&y| y <= x).min(c.len() - 1);
                let h = self.hands[q][held[q]].cards;
                let free = used & h == 0;
                used |= h;
                free
            });
            if ok {
                break;
            }
        }
        let root = self.board.len();
        let mut board = self.board.clone();
        while board.len() < 5 {
            let c = m.rng.below(52) as u8;
            if used & bit(c) == 0 {
                used |= bit(c);
                board.push(c);
            }
        }
        used &= !known;
        let last = m.rows.river(mask(&board));
        let idx: Vec<u32> = (0..self.hands[p].len()).filter(|&i| self.hands[p][i].cards & used == 0).map(|i| i as u32).collect();
        if idx.is_empty() {
            return None;
        }
        let mut own: [Vec<u8>; 2] = Default::default();
        let mut foe = [[0u8; 2]; MAXP];
        let mut class = [0u64; 2];
        for len in root + 1..=5 {
            let row = if len == 5 { last.clone() } else { m.rows.turn(mask(&board[..len]), &mut m.rng) };
            let s = len - root - 1;
            class[s] = public_class(&board[..len - 1], board[len - 1]) as u64;
            own[s] = idx.iter().map(|&i| row.bucket[self.hands[p][i as usize].combo]).collect();
            live.iter().for_each(|&q| foe[q][s] = row.bucket[self.hands[q][held[q]].combo]);
        }
        // Showdown ranks: opponents get odd numbers, our hands fall between or on them.
        let mut strength = [0u32; MAXP];
        let mut lv: Vec<u16> = live.iter().map(|&q| last.rank[self.hands[q][held[q]].combo]).collect();
        live.iter().zip(&lv).for_each(|(&q, &x)| strength[q] = x as u32);
        lv.sort_unstable();
        lv.dedup();
        let of = |x: u16| {
            let below = lv.partition_point(|&y| y < x);
            2 * below + (lv.get(below) == Some(&x)) as usize
        };
        let rank = idx.iter().map(|&i| of(last.rank[self.hands[p][i as usize].combo]) as u8).collect();
        live.iter().for_each(|&q| strength[q] = of(strength[q] as u16) as u32);
        let w = idx.iter().map(|&i| self.hands[p][i as usize].w).collect();
        Some(Run { p, t, idx, rank, ranks: 2 * lv.len() + 1, w, own, foe, held, strength, class })
    }

    fn walk(&self, m: &mut Mem, id: usize, r: &Run) -> Vec<f32> {
        let n = &self.nodes[id];
        let (na, w) = (n.acts.len(), self.hands[n.player].len());
        let mut sig = [0.0; 8];
        if n.player != r.p {
            matched(&m.regret[n.at..], w, na, r.held[n.player], &mut sig);
            let a = m.rng.pick(&sig[..na]);
            return self.next(m, &n.kids[a], r);
        }
        let vals: Vec<Vec<f32>> = n.kids.iter().map(|k| self.next(m, k, r)).collect();
        let mut out = vec![0.0; r.idx.len()];
        for (j, &i) in r.idx.iter().enumerate() {
            let i = i as usize;
            matched(&m.regret[n.at..], w, na, i, &mut sig);
            let v: f32 = (0..na).map(|a| sig[a] * vals[a][j]).sum();
            out[j] = v;
            (0..na).for_each(|a| m.regret[n.at + a * w + i] += r.t * (vals[a][j] - v));
        }
        out
    }

    fn next(&self, m: &mut Mem, k: &Kid, r: &Run) -> Vec<f32> {
        match k {
            Kid::Node(k) => self.walk(m, *k, r),
            Kid::Leave(s) => self.leave(m, s, r),
        }
    }

    /// Values once the betting on the solved street is over.
    fn leave(&self, m: &mut Mem, s: &State, r: &Run) -> Vec<f32> {
        let (p, n) = (r.p, r.idx.len());
        if !s.is_live(p) {
            return vec![-s.total[p] as f32; n];
        }
        if s.done {
            if s.live() == 1 {
                return vec![s.payoffs(&r.strength, self.rake)[p]; n];
            }
            let mut st = r.strength;
            let mut pay = [0.0; 2 * MAXP + 1];
            for (c, x) in pay[..r.ranks].iter_mut().enumerate() {
                st[p] = c as u32;
                *x = s.payoffs(&st, self.rake)[p];
            }
            return r.rank.iter().map(|&c| pay[c as usize]).collect();
        }
        let acts = simple(s);
        let na = acts.len();
        let depth = (s.street - self.base.street) as usize - 1;
        let after = |a: usize| {
            let mut t = *s;
            t.apply(acts[a]);
            t
        };
        if na == 1 {
            return self.leave(m, &after(0), r);
        }
        let who = s.to_act as usize;
        let key = {
            // Situations that are practically the same share what they learn.
            let call = s.to_call() as f32;
            let price = (call / s.pot() as f32 * 6.0).round() as u64;
            let spr = ((eff_behind(s) - s.cur_bet).max(1) as f32 / s.pot() as f32).log2().mul_add(1.5, 8.0).max(0.0).round() as u64;
            let mut h = 0u64;
            for x in [s.street as u64, who as u64, s.raises as u64, na as u64, s.folded as u64, s.allin as u64, r.class[depth], price, spr] {
                h = (h ^ x).wrapping_mul(0x9E37_79B9_7F4A_7C15);
                h ^= h >> 29;
            }
            h
        };
        let mut sig = [0.0; 8];
        if who != p {
            let reg = m.later.entry(key).or_insert_with(|| vec![0.0; K * na]);
            matched(reg, K, na, r.foe[who][depth] as usize, &mut sig);
            let a = m.rng.pick(&sig[..na]);
            return self.leave(m, &after(a), r);
        }
        let vals: Vec<Vec<f32>> = (0..na).map(|a| self.leave(m, &after(a), r)).collect();
        let reg = m.later.entry(key).or_insert_with(|| vec![0.0; K * na]);
        let mut table = [[0.0f32; 8]; K];
        table.iter_mut().enumerate().for_each(|(b, t)| matched(reg, K, na, b, t));
        let mut out = vec![0.0; n];
        for j in 0..n {
            let b = r.own[depth][j] as usize;
            out[j] = (0..na).map(|a| table[b][a] * vals[a][j]).sum();
            (0..na).for_each(|a| reg[a * K + b] += r.t * r.w[j] * (vals[a][j] - out[j]));
        }
        out
    }

    fn average(&self, m: &mut Mem, id: usize, p: usize, reach: &[f32]) {
        let n = &self.nodes[id];
        let na = n.acts.len();
        let w = reach.len();
        let mut down = vec![];
        if n.player == p {
            down = vec![0.0; na * w];
            let mut sig = [0.0; 8];
            for i in (0..w).filter(|&i| reach[i] > 0.0) {
                matched(&m.regret[n.at..], w, na, i, &mut sig);
                for a in 0..na {
                    down[a * w + i] = reach[i] * sig[a];
                    m.avg[n.at + a * w + i] += down[a * w + i];
                }
            }
        }
        for (a, k) in n.kids.iter().enumerate() {
            if let Kid::Node(k) = k {
                self.average(m, *k, p, if n.player == p { &down[a * w..][..w] } else { reach });
            }
        }
    }

    fn strategy(&self, m: &Mem, id: usize, combo: usize) -> Option<Vec<f32>> {
        let n = &self.nodes[id];
        let (na, w) = (n.acts.len(), self.hands[n.player].len());
        let i = self.hands[n.player].binary_search_by_key(&combo, |h| h.combo).ok()?;
        let v: Vec<f32> = (0..na).map(|a| m.avg[n.at + a * w + i]).collect();
        let sum: f32 = v.iter().sum();
        if sum > 0.0 {
            return Some(v.iter().map(|x| x / sum).collect());
        }
        let mut out = vec![0.0; na];
        matched(&m.regret[n.at..], w, na, i, &mut out);
        Some(out)
    }
}

const TURN_ROUNDS: u32 = 500;

/// Solve for this long, or up to three times as long until there are `least` rounds. `Multi::solve` alone would insist on 500 rounds however
/// long they take, and nobody at a table waits for that.
pub fn in_time(m: &Multi, board: &[Card], limit: Duration, least: u32, seed: u64) {
    let t0 = Instant::now();
    let bk = Buckets::near(board);
    while m.iterations() < 30_000 && (t0.elapsed() < limit || m.iterations() < least && t0.elapsed() < limit * 3) {
        let k = m.iterations();
        m.solve(&bk, k + 16, limit, seed ^ (k as u64) << 20);
    }
}

/// The sampler on its own, for `examples/crowdduel`, which sets it against the bot's solver.
#[doc(hidden)]
pub struct Sampler(Crowd, Mem);
#[doc(hidden)]
impl Sampler {
    pub fn new(base: State, board: &[Card], ranges: &[Range], rake: Rake, limit: Duration) -> (Sampler, u32) {
        let c = Crowd::new(base, board, ranges, rake).unwrap();
        let mut m = Mem { regret: vec![0.0; c.size], avg: vec![0.0; c.size], later: HashMap::new(), rows: Rows::default(), rng: Rng::new(3) };
        let k = c.solve(&mut m, limit, 64, u32::MAX);
        (Sampler(c, m), k)
    }
    fn id(&self, path: &[usize]) -> usize {
        path.iter().fold(0, |n, &i| if let Kid::Node(k) = self.0.nodes[n].kids[i] { k } else { panic!("path leaves the street") })
    }
    pub fn acts(&self, path: &[usize]) -> Vec<Action> {
        self.0.nodes[self.id(path)].acts.clone()
    }
    pub fn strategy(&self, path: &[usize], combo: usize) -> Option<Vec<f32>> {
        self.0.strategy(&self.1, self.id(path), combo)
    }
}

/* ---------- a street that has been solved ---------- */

enum Way {
    Exact(Box<Solver>, Vec<usize>),
    /// Three or more players on a turn or river: the bot's own solver.
    Multi(Box<Multi>, Vec<usize>),
    /// Any other flop or crowd: rougher, and far quicker to have something.
    Crowd(Box<Crowd>, Box<Mem>, usize),
}
struct Sol {
    way: Way,
    /// Most either of two players can put in on this street; bigger bets mean the same thing.
    eff: i32,
    iters: u32,
    /// Distance from equilibrium as a share of the pot, where it is known.
    exploit: Option<f32>,
}

impl Sol {
    fn acts(&self) -> Vec<Action> {
        match &self.way {
            Way::Exact(s, path) => s
                .at(path)
                .acts
                .iter()
                .map(|a| match *a {
                    Act::Fold => Action::Fold,
                    Act::Call => Action::Call,
                    Act::To(x) => Action::RaiseTo(x),
                })
                .collect(),
            Way::Multi(m, path) => m.at(path).acts.clone(),
            Way::Crowd(c, _, id) => c.nodes[*id].acts.clone(),
        }
    }
    fn strategy(&self, combo: usize) -> Option<Vec<f32>> {
        match &self.way {
            Way::Exact(s, path) => s.strategy(path, combo),
            Way::Multi(m, path) => m.strategy(path, combo),
            Way::Crowd(c, m, id) => c.strategy(m, *id, combo),
        }
    }
    /// Listed action nearest to a real one, and how far off its size is (log scale).
    fn near(&self, a: Action) -> Option<(usize, f32)> {
        let acts = self.acts();
        let Action::RaiseTo(x) = a else { return acts.iter().position(|y| *y == a).map(|i| (i, 0.0)) };
        let f = |v: i32| (v.min(self.eff).max(1) as f32).ln();
        (0..acts.len())
            .filter_map(|i| if let Action::RaiseTo(y) = acts[i] { Some((i, (f(y) - f(x)).abs())) } else { None })
            .min_by(|p, q| p.1.total_cmp(&q.1))
    }
    /// Follow action `i`; false when it leaves the street.
    fn go(&mut self, i: usize) -> bool {
        match &mut self.way {
            Way::Exact(s, path) => {
                let on = matches!(s.at(path).kids[i], pokey_bot::solver::Kid::Node(_));
                if on {
                    path.push(i);
                }
                on
            }
            Way::Multi(m, path) => {
                let on = m.has(path, i);
                if on {
                    path.push(i);
                }
                on
            }
            Way::Crowd(c, _, id) => match c.nodes[*id].kids[i] {
                Kid::Node(k) => {
                    *id = k;
                    true
                }
                _ => false,
            },
        }
    }
}

/* ---------- simple play from equity and price ---------- */

/// How a player who does not solve anything plays. The weak types judge their hand against any two
/// cards, whatever the betting has said: that is what makes them weak.
#[derive(Clone, Copy)]
struct Style {
    /// Equity wanted to call: a base, plus more for a dearer price and for every raise.
    call: f32,
    price: f32,
    raised: f32,
    /// Equity from which it bets and raises for value, and how often it does so without.
    bet: f32,
    raise: f32,
    bluff: f32,
    bluff_raise: f32,
    size: f32,
    blind: bool,
}
fn style(name: &str) -> Style {
    match name {
        "station" => Style { call: 0.3, price: 0.35, raised: 0.02, bet: 0.86, raise: 0.965, bluff: 0.05, bluff_raise: 0.0, size: 0.5, blind: true },
        "nit" => Style { call: 0.6, price: 0.5, raised: 0.06, bet: 0.82, raise: 0.965, bluff: 0.05, bluff_raise: 0.0, size: 0.6, blind: true },
        "maniac" => Style { call: 0.36, price: 0.45, raised: 0.04, bet: 0.6, raise: 0.85, bluff: 0.55, bluff_raise: 0.14, size: 0.9, blind: true },
        // Everyone else asks for the price against the ranges they face.
        _ => Style { call: 0.02, price: 1.0, raised: 0.0, bet: 0.62, raise: 0.82, bluff: 0.28, bluff_raise: 0.04, size: 0.6, blind: false },
    }
}

fn rise(x: f32, at: f32, width: f32) -> f32 {
    1.0 / (1.0 + ((at - x) / width).exp())
}

/// Fold, call or check, raise: chances for a hand with equity `e`.
fn simply(s: &State, z: &Style, e: f32) -> [f32; 3] {
    let call = s.to_call() as f32;
    // Equity against several players at once is smaller; against "any two cards" it is not counted.
    let bar = if z.blind { 0.0 } else { 1.0 / s.live() as f32 - 0.5 };
    if call == 0.0 {
        let b = if s.can_raise() { rise(e, z.bet + bar, 0.04).max(z.bluff * rise(0.45 + bar - e, 0.0, 0.05)) } else { 0.0 };
        return [0.0, 1.0 - b, b];
    }
    let price = call / (s.pot() as f32 + call);
    let again = (s.raises.max(1) - 1) as f32;
    let on = rise(e, z.call + z.price * price + z.raised * again, 0.025);
    let mut r = 0.0;
    if s.can_raise() {
        // A raise into a raise needs more.
        r = rise(e, z.raise + bar * 0.5 + 0.05 * again * (1.0 - z.raise) / 0.18, 0.4 * (1.0 - z.raise).min(0.075)).max(z.bluff_raise / (1.0 + again));
    }
    let r = r.min(1.0);
    [(1.0 - on) * (1.0 - r), on * (1.0 - r), r]
}

fn simple_size(s: &State, z: &Style) -> Action {
    let pot = (s.pot() + s.to_call()) as f32;
    let to = s.cur_bet + (pot * z.size) as i32;
    let max = s.max_to();
    s.legalize(Action::RaiseTo(if (max - s.cur_bet) as f32 <= 1.5 * (to - s.cur_bet) as f32 { max } else { to }))
}

/// Preflop habits of the weak types. `q` is the share of starting hands this one beats.
fn habits(kind: &str, s: &State, q: f32, mix: &mut Vec<(Action, f32)>) {
    let price = s.to_call() as f32 / 100.0;
    let free = s.to_call() == 0;
    let bets = s.raises as usize;
    let to = |x: i32| s.legalize(Action::RaiseTo(x));
    let std = to(if s.raises == 0 { 300 + 100 * s.pf_limpers as i32 } else { s.cur_bet * 3 });
    let (fold, call, raise) = match kind {
        "station" => {
            let in_ = if bets == 0 { 0.35 } else { (0.42 + 0.028 * price).min(0.95) };
            let r = rise(q, if bets == 0 { 0.95 } else { 0.99 }, 0.01) * 0.8;
            (1.0 - rise(q, in_, 0.04), rise(q, in_, 0.04), r)
        }
        "nit" => {
            let in_ = match bets { 0 => 0.84, 1 => 0.9, 2 => 0.965, _ => 0.985 };
            let r = rise(q, match bets { 0 => 0.84, 1 => 0.965, _ => 0.99 }, 0.01);
            (1.0 - rise(q, in_, 0.01), rise(q, in_, 0.01), r)
        }
        _ => {
            let in_ = (0.35 + 0.02 * price).min(0.93);
            let r = match bets { 0 => rise(q, 0.42, 0.05), 1 => rise(q, 0.86, 0.03).max(0.12), 2 => rise(q, 0.95, 0.01).max(0.04), _ => rise(q, 0.97, 0.01) };
            (1.0 - rise(q, in_, 0.04), rise(q, in_, 0.04), r)
        }
    };
    let r = if s.can_raise() { raise } else { 0.0 };
    *mix = vec![(Action::Call, (1.0 - r) * if free { 1.0 } else { call }), (std, r)];
    if !free {
        mix.push((Action::Fold, (1.0 - r) * fold));
    }
}

/* ---------- before the flop, where nobody trained ---------- */

/// Training starts every hand from an even split over all actions. Where nobody ever got with a hand the split is still
/// there to the last digit: that is no answer.
fn taught(bp: &Blueprint, s: &State, m: &Menu, c: usize) -> Option<[f32; MAX_ACTS]> {
    bp.strategy(s, m, c).filter(|q| m.n < 2 || q[..m.n].iter().any(|x| (x - q[0]).abs() > 1e-4))
}

/// The trained line that is most like one that began with a limp from a seat our own strategy never limps from.
/// A limper who is raised is in the place of the small blind who limped and was raised by the big blind. Whoever
/// raised the limper and is raised again is in the place of an opener who is 3-bet.
fn akin(s: &State) -> Option<State> {
    let p = s.to_act as usize;
    if s.street > 0 || s.n < 3 || s.pf_limpers == 0 || s.pf_callers > 0 {
        return None;
    }
    let play = |acts: &[Action]| {
        let mut t = State::new(&[eff_behind(s); 6]);
        for &a in acts {
            if t.done || t.legalize(a) != a {
                return None;
            }
            t.apply(a);
        }
        (!t.done).then_some(t)
    };
    let fold = Action::Fold;
    if s.raises == 1 && s.pf_role[p] == PF_LIMP && s.pf_limpers == 1 && s.cur_bet <= 600 {
        return play(&[fold, fold, fold, fold, Action::Call, Action::RaiseTo(s.cur_bet)]);
    }
    if s.raises == 2 && s.pf_role[p] == PF_RAISE && s.pf_opener as usize == p && s.pf_ratio <= 600 && p != 1 {
        // The same seat counted from the button, and the blind who 3-bets it. The size follows the ratio of the two raises.
        let at = if p == 0 { 6 } else { (p + 6).saturating_sub(s.n as usize).max(2) };
        let open = if eff_behind(s) <= 2700 { 210 } else if p == 0 { 300 } else { 250 };
        let mut acts = vec![fold; at - 2];
        acts.push(Action::RaiseTo(open));
        acts.extend(vec![fold; if p == 0 { 0 } else { 6 - at }]); // the seats behind, and the small blind
        acts.push(Action::RaiseTo(open * s.pf_ratio / 100));
        return play(&acts);
    }
    None
}

/// Pairs from queens up and ace-king: never folded where there is no answer.
fn premium(c: usize) -> bool {
    let (a, b) = (c / 13, c % 13);
    (a == b && a >= 10) || a.min(b) == 11 && a.max(b) == 12
}

/// Fold, call or check, raise, by strength against the price. `e` is the equity against the ranges still in. More of it is
/// asked for than the price where money is left to play for, since a weak hand seldom gets to see all five cards,
/// and the more so the more often it was raised.
fn by_price(s: &State, c: usize, e: f32) -> [f32; 3] {
    let call = s.to_call() as f32;
    let bar = 1.0 / s.live() as f32 - 0.5;
    let strong = premium(c) || PERCENTILE[c] >= 0.93;
    let up = if s.can_raise() && strong { rise(e, 0.6 + bar, 0.02) } else { 0.0 };
    if call == 0.0 {
        return [0.0, 1.0 - up, up];
    }
    let left = eff_behind(s) - s.bet[s.to_act as usize];
    let margin = if left as f32 <= call * 1.5 { 0.01 } else { 0.05 + 0.03 * s.raises as f32 };
    let on = if premium(c) { 1.0 } else { rise(e, call / (s.pot() as f32 + call) + margin, 0.015) };
    [(1.0 - on) * (1.0 - up), on * (1.0 - up), up]
}

/// Three times the bet, and more over every caller. All-in where that is most of the stack anyway.
fn by_three(s: &State) -> Action {
    let to = s.cur_bet * (30 + 9 * s.pf_callers as i32) / 10 + if s.raises == 0 { 100 * s.pf_limpers as i32 } else { 0 };
    s.legalize(Action::RaiseTo(if to as f32 > 0.4 * eff_behind(s) as f32 { s.max_to() } else { to }))
}

/* ---------- the hand ---------- */

pub struct Table {
    id: String,
    stacks: Vec<i32>,
    log: Vec<Value>,
    s: State,
    board: Vec<Card>,
    ranges: Vec<Range>,
    sol: Option<Sol>,
    /// Equity of every combo of a seat against the ranges it faces, at this point of the hand.
    eq: Option<(usize, usize, Vec<f32>)>,
    rng: Rng,
    rake: Rake,
}

fn read_action(s: &State, t: &str) -> Res<Action> {
    Ok(match t.as_bytes().first() {
        Some(b'f') => Action::Fold,
        Some(b'c') | Some(b'x') => Action::Call,
        Some(b'a') => Action::RaiseTo(s.max_to()),
        Some(b'r') | Some(b'b') => Action::RaiseTo(chips(t[1..].parse::<f64>().map_err(|_| format!("bad size in {t}"))?)),
        _ => return Err(format!("unknown action {t}")),
    })
}
fn say(s: &State, a: Action) -> String {
    match a {
        Action::Fold => "f".into(),
        Action::Call => if s.to_call() > 0 { "c" } else { "x" }.into(),
        Action::RaiseTo(x) => format!("{}{}", if s.cur_bet > 0 { "r" } else { "b" }, bb(x)),
    }
}
fn pairs(r: &Range) -> Value {
    let top = r.iter().copied().fold(0.0, f32::max);
    json!((0..NC).filter(|&c| r[c] > top * 0.004).map(|c| json!([c, round(r[c] / top, 1e4)])).collect::<Vec<_>>())
}

/// Leave out hands too rare to matter, harder when there are many, so solving stays quick.
fn trim(r: &Range, keep: usize) -> Range {
    let mut v: Vec<f32> = r.iter().copied().filter(|&x| x > 0.0).collect();
    v.sort_unstable_by(|a, b| b.total_cmp(a));
    let Some(&top) = v.first() else { return r.clone() };
    let cut = (top * 0.02).max(v.get(keep).copied().unwrap_or(0.0).min(top * 0.12));
    r.iter().map(|&x| if x >= cut { x } else { 0.0 }).collect()
}

/// Equity of every combo against independent opponents (the product of the single equities).
fn equities(board: &[Card], foes: &[&Range], runs: usize, rng: &mut Rng) -> Vec<f32> {
    let dead = mask(board);
    let need = 5 - board.len();
    let deck: Vec<u8> = (0..52).filter(|&c| dead & bit(c) == 0).collect();
    let outs: Vec<u64> = match need {
        0 => vec![0],
        1 => deck.iter().map(|&c| bit(c)).collect(),
        _ => (0..runs)
            .map(|_| {
                let mut m = 0u64;
                while m.count_ones() < need as u32 {
                    m |= bit(deck[rng.below(deck.len())]);
                }
                m
            })
            .collect(),
    };
    let k = foes.len();
    let (mut win, mut tot) = (vec![0.0f32; NC * k], vec![0.0f32; NC * k]);
    let mut v: Vec<(u32, u16)> = Vec::with_capacity(NC);
    for run in outs {
        let bd = dead | run;
        v.clear();
        v.extend((0..NC).filter_map(|c| {
            let h = bit(COMBOS[c].0) | bit(COMBOS[c].1);
            (h & bd == 0).then(|| (eval(bd | h), c as u16))
        }));
        v.sort_unstable();
        for (f, r) in foes.iter().enumerate() {
            let (mut all, mut by) = (0.0f32, [0.0f32; 52]);
            for x in &v {
                let c = x.1 as usize;
                all += r[c];
                by[COMBOS[c].0 as usize] += r[c];
                by[COMBOS[c].1 as usize] += r[c];
            }
            let (mut lt, mut lb) = (0.0f32, [0.0f32; 52]);
            let mut i = 0;
            while i < v.len() {
                let j = i + v[i..].iter().take_while(|x| x.0 == v[i].0).count();
                let (mut eq, mut eb) = (0.0f32, [0.0f32; 52]);
                for x in &v[i..j] {
                    let c = x.1 as usize;
                    eq += r[c];
                    eb[COMBOS[c].0 as usize] += r[c];
                    eb[COMBOS[c].1 as usize] += r[c];
                }
                for x in &v[i..j] {
                    let c = x.1 as usize;
                    let (a, b) = (COMBOS[c].0 as usize, COMBOS[c].1 as usize);
                    win[f * NC + c] += lt - lb[a] - lb[b] + (eq - eb[a] - eb[b] + r[c]) / 2.0;
                    tot[f * NC + c] += all - by[a] - by[b] + r[c];
                }
                lt += eq;
                (0..52).for_each(|q| lb[q] += eb[q]);
                i = j;
            }
        }
    }
    (0..NC).map(|c| (0..k).map(|f| if tot[f * NC + c] > 1e-6 { (win[f * NC + c] / tot[f * NC + c]).clamp(0.0, 1.0) } else { 0.5 }).product()).collect()
}

impl Table {
    fn new(id: &str, stacks: Vec<i32>, seed: u64, rake: Rake) -> Table {
        let n = stacks.len();
        Table {
            id: id.into(), s: State::new(&stacks), stacks, log: vec![], board: vec![], ranges: vec![vec![1.0; NC]; n],
            sol: None, eq: None, rng: Rng::new(seed), rake,
        }
    }

    /// Follow the hand up to the end of `log`: actions as text, board cards as text, or
    /// {"ranges": {seat: pairs}} where the page knows the ranges better (a stored flop).
    fn follow(&mut self, bp: &Blueprint, log: &[Value]) -> Res<()> {
        for v in &log[self.log.len()..] {
            if let Some(o) = v["ranges"].as_object() {
                for (k, r) in o {
                    let p: usize = k.parse().map_err(|_| "bad seat")?;
                    if let Some(x) = self.ranges.get_mut(p) {
                        *x = range(r)?;
                    }
                }
                self.sol = None;
            } else {
                let t = v.as_str().ok_or("bad entry in the hand")?;
                if t.as_bytes().first().is_some_and(|c| c.is_ascii_uppercase() || c.is_ascii_digit()) {
                    let cs = parse_cards(t)?;
                    let dead = mask(&cs);
                    self.board.extend(cs);
                    for r in &mut self.ranges {
                        r.iter_mut().zip(COMBOS.iter()).for_each(|(w, &(a, b))| if dead & (bit(a) | bit(b)) != 0 { *w = 0.0 });
                    }
                } else {
                    if self.s.done {
                        return Err("the hand is over".into());
                    }
                    let a = read_action(&self.s, t)?;
                    self.act(bp, a)?;
                }
            }
            self.eq = None;
            self.log.push(v.clone());
        }
        Ok(())
    }

    fn act(&mut self, bp: &Blueprint, a: Action) -> Res<()> {
        let s = self.s;
        let p = s.to_act as usize;
        match a {
            Action::Fold if s.to_call() == 0 => return Err("cannot fold for free".into()),
            Action::RaiseTo(x) if x <= s.cur_bet || x > s.max_to() || (x < s.min_to()) => return Err("illegal size".into()),
            _ => {}
        }
        let likely = s.street == 0 || self.likely(a);
        if a == Action::Fold {
            // The range of a player who is out no longer matters.
        } else if s.street == 0 {
            self.read_preflop(bp, a);
        } else if s.live() > 1 {
            self.read_postflop(a);
        }
        if let Some(sol) = &mut self.sol {
            let on = match sol.near(a) {
                Some((i, d)) if d < 0.1 && likely => sol.go(i),
                _ => false,
            };
            if !on {
                self.sol = None;
            }
        }
        self.s.apply(a);
        // A pot that has become heads-up on the turn or river is worth an exact solution.
        let crowd = matches!(self.sol, Some(Sol { way: Way::Crowd(..) | Way::Multi(..), .. }));
        if self.s.street != s.street || self.s.done || (crowd && self.s.live() == 2 && s.live() > 2) {
            self.sol = None;
        }
        debug_assert!(self.s.stack[p] >= 0);
        Ok(())
    }

    /// Whether the solution takes this action with a real share of the player's range. If it does not,
    /// nobody trained the replies either, and the spot is solved afresh from here.
    fn likely(&self, a: Action) -> bool {
        let Some((sol, i)) = self.sol.as_ref().and_then(|s| s.near(a).map(|x| (s, x.0))) else { return false };
        let (mut all, mut did) = (0.0, 0.0);
        for (c, &w) in self.ranges[self.s.to_act as usize].iter().enumerate().filter(|x| *x.1 > 0.0) {
            if let Some(p) = sol.strategy(c) {
                all += w;
                did += w * p[i];
            }
        }
        did > 0.03 * all
    }

    fn read_preflop(&mut self, bp: &Blueprint, a: Action) {
        let s = &self.s;
        let p = s.to_act as usize;
        let m = bp.menu_for(s, a);
        if m.n < 2 {
            return;
        }
        let i = nearest(s, &m, a);
        let limp = phantom(s, &m) == Some(i);
        let known = |s: &State, m: &Menu| (0..169).any(|c| taught(bp, s, m, c).is_some());
        // Where nobody trained, the line most like it says what the action means.
        let like = if limp || known(s, &m) { Some((*s, m, i)) } else {
            // A raise many times the last one is another thing than the raise trained there.
            akin(s).filter(|_| !matches!(a, Action::RaiseTo(x) if x > 6 * s.cur_bet)).and_then(|t| {
                let b = match a {
                    Action::RaiseTo(x) => t.legalize(Action::RaiseTo((x as f32 / s.cur_bet as f32 * t.cur_bet as f32) as i32)),
                    _ => a,
                };
                let m = bp.menu_for(&t, b);
                known(&t, &m).then(|| (t, m, nearest(&t, &m, b)))
            })
        };
        // Failing that, raises mean strong hands and calls decent ones: stronger with every raise, and for a very big one.
        let big = matches!(a, Action::RaiseTo(x) if x > 2500);
        let bar = match s.raises { 0 | 1 if !big => 0.85, 0..=2 => 0.93, _ => 0.96 };
        let f: Vec<f32> = (0..169)
            .map(|c| {
                if limp {
                    return crate::limper(c).max(DOUBT);
                }
                let x = match &like {
                    Some((t, m, i)) => taught(bp, t, m, c).map_or(0.0, |q| q[*i]),
                    None => match a {
                        Action::RaiseTo(_) => rise(PERCENTILE[c], bar, (1.0 - bar) / 3.0),
                        _ => rise(PERCENTILE[c], bar - 0.25, 0.1),
                    },
                };
                x * (1.0 - DOUBT) + DOUBT / m.n as f32
            })
            .collect();
        self.ranges[p].iter_mut().enumerate().for_each(|(c, w)| *w *= f[CLASS[c] as usize]);
    }

    fn read_postflop(&mut self, a: Action) {
        let p = self.s.to_act as usize;
        if let Some((sol, i)) = self.sol.as_ref().and_then(|s| s.near(a).map(|x| (s, x.0))) {
            let na = sol.acts().len() as f32;
            // Hands left out of the solution were too rare to matter and stay that way.
            for (c, w) in self.ranges[p].iter_mut().enumerate().filter(|x| *x.1 > 0.0) {
                *w *= sol.strategy(c).map_or(0.0, |v| v[i]) * (1.0 - DOUBT) + DOUBT / na;
            }
            return;
        }
        let k = match a { Action::Fold => 0, Action::Call => 1, _ => 2 };
        let z = style("");
        let e = self.equity(p, false);
        for (c, w) in self.ranges[p].iter_mut().enumerate() {
            *w *= simply(&self.s, &z, e[c])[k] * (1.0 - DOUBT) + DOUBT / 3.0;
        }
    }

    /// Equity of every combo for seat `p`, or against any two cards when `blind`.
    fn equity(&mut self, p: usize, blind: bool) -> Vec<f32> {
        let who = if blind { usize::MAX } else { p };
        if let Some((n, q, v)) = &self.eq {
            if *n == self.log.len() && *q == who {
                return v.clone();
            }
        }
        let any = vec![1.0; NC];
        let foes: Vec<&Range> = if blind { vec![&any] } else { (0..self.s.n as usize).filter(|&q| q != p && self.s.is_live(q)).map(|q| &self.ranges[q]).collect() };
        let v = equities(&self.board, &foes, 70, &mut self.rng);
        self.eq = Some((self.log.len(), who, v.clone()));
        v
    }

    /// Solve the rest of this street for every seat's whole range, if that has not been done.
    fn think(&mut self, ms: f64) {
        let s = &self.s;
        if self.sol.is_some() || s.done || s.street == 0 {
            return;
        }
        let limit = Duration::from_secs_f64(ms.clamp(1.0, 60_000.0) / 1000.0);
        let live: Vec<usize> = (0..s.n as usize).filter(|&p| s.is_live(p)).collect();
        let eff = live.iter().map(|&p| s.stack[p] + s.bet[p]).fold((0, 0), |(a, b), x| if x > a { (x, a) } else { (a, b.max(x)) }).1;
        if live.len() == 2 && s.street >= 2 {
            let seats = [live[0], live[1]];
            let turn = s.street == 2;
            let bets = seats.map(|p| s.bet[p]);
            let spot = Spot {
                board: self.board.clone(),
                pot: s.pot() - bets[0] - bets[1],
                stacks: seats.map(|p| s.stack[p]),
                bets,
                to_act: (s.to_act as usize == seats[1]) as usize,
                raises: s.raises,
                ranges: seats.map(|p| trim(&self.ranges[p], if turn { 260 } else { 500 })),
                rake: self.rake,
            };
            let sizes = Sizes {
                bet: [vec![], vec![0.66], if turn { vec![0.75] } else { vec![0.4, 1.0] }],
                raise: [vec![], vec![0.75], if turn { vec![] } else { vec![0.75] }],
                allin_spr: if turn { 1.2 } else { 2.0 },
                max_raises: 2,
            };
            if let Some(mut x) = Solver::new(spot, &sizes, &[]) {
                if x.memory() < 400_000_000 {
                    let mut ex = x.solve(400, limit, 0.004);
                    // However slow the device, never act on a handful of rounds.
                    if x.iters < 12 {
                        ex = x.solve(12 - x.iters, Duration::from_secs(60), 0.0);
                    }
                    let iters = x.iters;
                    self.sol = Some(Sol { way: Way::Exact(Box::new(x), vec![]), eff, iters, exploit: Some(ex) });
                    return;
                }
            }
        }
        let ranges: Vec<Range> = self.ranges.iter().map(|r| trim(r, 700)).collect();
        if live.len() > 2 && s.street >= 2 {
            if let Some(m) = Multi::new(*s, &self.board, &ranges, self.rake, &[]) {
                // On a turn it needs some hundred rounds before it beats the sampler: at 260 it still lost to it, at 600 it won
                // (examples/crowdduel). A slow device takes a little longer, and one that cannot get there uses the sampler.
                in_time(&m, &self.board, limit, if s.street == 2 { TURN_ROUNDS } else { 0 }, self.rng.next_u64());
                let iters = m.iterations();
                if s.street == 3 || iters >= TURN_ROUNDS * 3 / 4 {
                    self.sol = Some(Sol { way: Way::Multi(Box::new(m), vec![]), eff: i32::MAX, iters, exploit: None });
                    return;
                }
            }
        }
        if let Some(c) = Crowd::new(*s, &self.board, &ranges, self.rake) {
            let mut m = Mem { regret: vec![0.0; c.size], avg: vec![0.0; c.size], later: HashMap::new(), rows: Rows::default(), rng: Rng::new(self.rng.next_u64()) };
            let iters = c.solve(&mut m, limit, 64, 30_000);
            self.sol = Some(Sol { way: Way::Crowd(Box::new(c), Box::new(m), 0), eff: if live.len() == 2 { eff } else { i32::MAX }, iters, exploit: None });
        }
    }

    /// One seat's action from its own cards and what everybody can see.
    fn decide(&mut self, bp: &Blueprint, hole: [Card; 2], kind: &str, ms: f64) -> (Action, Vec<(Action, f32)>, &'static str) {
        let s = self.s;
        let p = s.to_act as usize;
        let c = combo(hole[0], hole[1]);
        let plain = matches!(kind, "station" | "nit" | "maniac" | "quick");
        let mut mix = vec![];
        let mut from = "simple";
        if s.street == 0 {
            if plain && kind != "quick" {
                habits(kind, &s, PERCENTILE[CLASS[c] as usize], &mut mix);
            } else {
                // A raise far beyond anything trained is priced instead.
                let odd = s.raises > 0 && if s.raises == 1 { s.pf_open_to > 700 + 150 * s.pf_limpers as i32 } else { s.pf_ratio > 1300 };
                let m = bp.menu(&s);
                let ph = phantom(&s, &m);
                let k = CLASS[c] as usize;
                if let Some(q) = taught(bp, &s, &m, k).filter(|_| !odd) {
                    mix = (0..m.n).filter(|&i| Some(i) != ph).map(|i| (m.act[i], q[i])).collect();
                    from = "blueprint";
                } else if let Some((t, tm, q)) = akin(&s).filter(|_| !odd).and_then(|t| {
                    let tm = bp.menu(&t);
                    taught(bp, &t, &tm, k).map(|q| (t, tm, q))
                }) {
                    // The raise is as many times the bet as it is there.
                    mix = (0..tm.n)
                        .map(|i| match tm.act[i] {
                            Action::RaiseTo(x) if tm.abs[i] == Abs::AllIn || x >= t.max_to() => (Action::RaiseTo(s.max_to()), q[i]),
                            Action::RaiseTo(x) => (Action::RaiseTo((x as f32 / t.cur_bet as f32 * s.cur_bet as f32) as i32), q[i]),
                            a => (a, q[i]),
                        })
                        .collect();
                    if premium(k) {
                        mix.iter_mut().filter(|x| x.0 == Action::Fold).for_each(|x| x.1 = 0.0);
                    }
                    from = "akin";
                }
            }
        } else if !plain {
            self.think(ms);
            if let Some(sol) = &self.sol {
                if let Some(v) = sol.strategy(c) {
                    from = if matches!(sol.way, Way::Exact(..)) { "solver" } else { "sampled" };
                    mix = sol.acts().into_iter().map(|a| s.legalize(a)).zip(v).collect();
                }
            }
        }
        // A chart that training hardly ever got to can say anything. Folding aces before the flop is wrong in all of them.
        if s.street == 0 && CLASS[c] == 168 && mix.len() > 1 {
            mix.retain(|x| x.0 != Action::Fold);
        }
        if mix.iter().map(|x| x.1).sum::<f32>() < 1e-3 {
            from = "simple";
            let z = style(kind);
            let e = self.equity(p, z.blind)[c];
            let v = if s.street == 0 { by_price(&s, CLASS[c] as usize, e) } else { simply(&s, &z, e) };
            mix = vec![(Action::Fold, v[0]), (Action::Call, v[1]), (if s.street == 0 { by_three(&s) } else { simple_size(&s, &z) }, v[2])];
        }
        mix.iter_mut().for_each(|x| x.0 = s.legalize(x.0));
        // Play out the mix, minus slivers that are more likely noise than strategy.
        let top = mix.iter().map(|x| x.1).fold(0.0, f32::max);
        let floor = if from == "sampled" { 0.1 } else { 0.03 };
        let w: Vec<f32> = mix.iter().map(|x| if x.1 < floor && top > 0.5 { 0.0 } else { x.1 }).collect();
        (mix[self.rng.pick(&w)].0, mix, from)
    }
}

fn describe(s: &State) -> Value {
    json!({
        "done": s.done, "street": s.street, "toAct": s.to_act, "pot": bb(s.pot()), "toCall": bb(s.to_call()),
        "minTo": bb(s.min_to()), "maxTo": bb(s.max_to()), "canRaise": s.can_raise(),
        "stacks": (0..s.n as usize).map(|p| bb(s.stack[p])).collect::<Vec<_>>(),
    })
}

/// One request: `{hand, stacks, log, do}` with do = state, think, decide or ranges. The hand is
/// followed on from the last request, or from its start when that does not fit.
pub fn run(t: &mut Option<Table>, bp: Option<&Blueprint>, v: &Value) -> Res<Value> {
    let what = v["do"].as_str().unwrap_or("state");
    if what == "review" {
        return review(v);
    }
    let bp = bp.ok_or("the preflop strategy has not been loaded")?;
    let id = v["hand"].as_str().unwrap_or("");
    let stacks: Vec<i32> = v["stacks"].as_array().ok_or("missing stacks")?.iter().map(|x| chips(x.as_f64().unwrap_or(0.0))).collect();
    if !(2..=MAXP).contains(&stacks.len()) || stacks.iter().any(|&x| x <= 0) {
        return Err("need 2 to 9 players with chips".into());
    }
    let empty = vec![];
    let log = v["log"].as_array().unwrap_or(&empty);
    let same = t.as_ref().is_some_and(|t| t.id == id && t.stacks == stacks && log.starts_with(&t.log));
    if !same {
        *t = Some(Table::new(id, stacks, num(v, "seed", 1.0) as u64, crate::rake(v)));
    }
    let table = t.as_mut().unwrap();
    if let Err(e) = table.follow(bp, log) {
        *t = None;
        return Err(e);
    }
    let ms = num(v, "ms", 700.0);
    let mut out = json!({});
    match what {
        "decide" => {
            let hole = cards(&v["cards"])?;
            if hole.len() != 2 || table.s.done || num(v, "seat", -1.0) != table.s.to_act as f64 {
                return Err("it is not that seat's turn".into());
            }
            let t0 = Instant::now();
            let (a, mix, from) = table.decide(bp, [hole[0], hole[1]], v["kind"].as_str().unwrap_or("balanced"), ms);
            out["act"] = json!(say(&table.s, a));
            out["mix"] = mix.iter().map(|x| json!([say(&table.s, x.0), round(x.1, 1e3)])).collect();
            out["from"] = json!(from);
            out["ms"] = json!(t0.elapsed().as_secs_f64() * 1000.0);
            out["iters"] = json!(table.sol.as_ref().map(|s| s.iters));
            out["exploit"] = json!(table.sol.as_ref().and_then(|s| s.exploit));
        }
        "think" => {
            table.think(ms);
            out["iters"] = json!(table.sol.as_ref().map(|s| s.iters));
        }
        "ranges" => {
            let live = (0..table.ranges.len()).filter(|&p| table.s.is_live(p));
            out["ranges"] = Value::Object(live.map(|p| (p.to_string(), pairs(&table.ranges[p]))).collect());
        }
        _ => out = describe(&table.s),
    }
    Ok(out)
}

/// Solve one heads-up street with the real bet sizes in the tree and read out every decision of
/// one player along the real line. Independent of any table.
fn review(v: &Value) -> Res<Value> {
    let board = cards(&v["board"])?;
    if !(4..=5).contains(&board.len()) {
        return Err("only turns and rivers can be solved here".into());
    }
    let turn = board.len() == 4;
    let two = |k: &str| [0, 1].map(|i| chips(v[k][i].as_f64().unwrap_or(0.0)));
    let me = num(v, "hero", 0.0) as usize & 1;
    let hole = cards(&v["cards"])?;
    if hole.len() != 2 {
        return Err("missing hole cards".into());
    }
    let mine = combo(hole[0], hole[1]);
    let mut ranges = [range(&v["ranges"][0])?, range(&v["ranges"][1])?].map(|r| trim(&r, if turn { 420 } else { 900 }));
    let top = ranges[me].iter().copied().fold(0.0, f32::max);
    ranges[me][mine] = ranges[me][mine].max(top * 0.01);
    let spot = Spot {
        board, pot: chips(num(v, "pot", 0.0)), stacks: two("stacks"), bets: two("bets"),
        to_act: num(v, "toAct", 0.0) as usize & 1, raises: num(v, "raises", 0.0) as u8, ranges: ranges.clone(), rake: crate::rake(v),
    };
    if spot.pot <= 0 {
        return Err("the pot must be positive".into());
    }
    let eff = (spot.stacks[0] + spot.bets[0]).min(spot.stacks[1] + spot.bets[1]);
    let line: Vec<Act> = v["line"]
        .as_array()
        .into_iter()
        .flatten()
        .map(|x| match x.as_str().unwrap_or("") {
            "f" => Act::Fold,
            "c" | "x" => Act::Call,
            t => Act::To(chips(t.get(1..).and_then(|t| t.parse().ok()).unwrap_or(0.0))),
        })
        .collect();
    let sizes = Sizes {
        bet: [vec![], vec![0.5, 1.0], v["riverBet"].as_array().map_or(if turn { vec![0.5, 1.3] } else { vec![0.33, 0.75, 1.3] }, |a| a.iter().filter_map(|x| x.as_f64()).map(|x| x as f32).collect())],
        raise: [vec![], vec![0.75], vec![0.75]],
        allin_spr: num(v, "allinSpr", if turn { 1.5 } else { 2.5 }) as f32,
        max_raises: if turn { 2 } else { 3 },
    };
    let mut s = Solver::new(spot, &sizes, &line).ok_or("one of the ranges is empty on this board")?;
    if s.memory() as f64 / 1e6 > num(v, "maxMb", 500.0) {
        return Err("this spot is too big to solve here".into());
    }
    let target = num(v, "target", if turn { 0.006 } else { 0.0015 }) as f32;
    let exploit = s.solve(4000, Duration::from_secs_f64(num(v, "ms", 9000.0) / 1000.0), target);
    let mut path: Vec<usize> = vec![];
    let mut reach = ranges;
    let mut nodes = vec![];
    for (k, a) in line.iter().enumerate() {
        let n = s.at(&path);
        let p = n.player;
        let want = if let Act::To(x) = *a { Act::To(x.min(eff)) } else { *a };
        let Some(i) = n.acts.iter().position(|x| *x == want) else { break };
        let on = matches!(n.kids[i], pokey_bot::solver::Kid::Node(_));
        if p == me {
            let steps: Vec<Step> = path.iter().map(|&i| Step::Act(i)).collect();
            // The values grades go by, see `node` in lib.rs.
            let pr = s.prospects(&steps).ok_or("the line left the tree")?;
            let facing = pr.acts[0] == Act::Fold;
            nodes.push(json!({
                "at": k, "chosen": i,
                "acts": pr.acts.iter().map(|a| crate::act_json(a, facing)).collect::<Vec<_>>(),
                "hands": pr.hands.iter().map(|h| json!([
                    h.combo, round(h.reach, 1e4),
                    h.strategy.iter().map(|&x| round(x, 1e3)).collect::<Vec<_>>(),
                    h.values.iter().map(|&x| round((x + pr.put[pr.player] as f32) / 100.0, 1e2)).collect::<Vec<_>>(),
                ])).collect::<Vec<_>>(),
                "foe": pairs(&reach[1 - me]),
            }));
        }
        for (c, w) in reach[p].iter_mut().enumerate().filter(|x| *x.1 > 0.0) {
            *w *= s.strategy(&path, c).map_or(0.0, |v| v[i]);
        }
        if !on {
            break;
        }
        path.push(i);
    }
    Ok(json!({"exploit": exploit, "iters": s.iters, "nodes": nodes}))
}
