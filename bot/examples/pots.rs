//! Where the play after the flop loses against exact solutions, and what would repair it.
//!
//!   pots BLUEPRINT FLOPS.txt MILLION_DEALS VARIANT[+..] ..
//!
//! FLOPS.txt comes from `eval/flop_values.py`: exact values of every hand on some flops of one line.
//! The pot is trained by itself from the flop on, for the same two ranges and with far more visits than
//! it gets in the full training. Then the file and that training are set beside the exact values, for the
//! whole range and by kind of hand, and mixed by player and by street to see where the difference arises.
//!
//! Variants, joined by a plus:
//!   base    the buckets, keys and bets of the full training
//!   own     each of the flops keeps rows of its own and only they are dealt, so nothing is shared
//!   hand    on the flop every hand counts for itself (with own)
//!   turn    on the turn every hand and card for itself (with own)
//!   river   the same on the river
//!   same    exactly the bets of `ownflops`; tiny: only checks and all-ins, on every street
//!   class   the hand before the flop beside the bucket
//!   best    on turn and river 99 and up, AK, AQ and suited aces each beside the bucket
//!   kind    on turn and river five sorts of hands beside the bucket
//!   front   on the flop every hand before the flop beside the bucket
//!   few     on the flop only the twenty hands of `best` beside the bucket
//!   later   on turn and river every pair of opener and 3-bettor by itself
//!   lines   the same on the flop too
//!   fifth   with every: pots with a second size or another depth teach a fifth; `fifth2` second sizes only
//!   full    as front on every street; for one line alone, or it takes too much memory
//!   like    the bets that the exact solutions allow
//!   mix     deals from every line that shares these entries: blinds against late openers, both sizes
//!   limp    also pots where a limper raised again, which share the entries too
//!   every   deals from every way into a 3-bet pot between two at 100 bb, by the file's own play;
//!           with deep also from the other depths, with squeeze also those with a cold caller
//!   second  with every also pots with a second size before the flop, half of the deals of a seat
//!   odd     random actions of opponents teach a twentieth, as in the full training
//!   overlap no training: which pots share the entries of the line judged (with every beside it)
//!   prune   bad actions are skipped as in the full training
//!   shake   opponents act at random now and then, at full weight
//!   regrets, averages   start from the file's play in place of nothing: as regrets, as averages
//!   light   averages again, at a hundredth of the weight
//!   late    fade as slowly as a training from a finished file does
//!   any     whoever learns holds random cards, as in the full training, also hands that never get here
//!   reach   the same, but each hand teaches as much as it gets here
//!   past    the same, counting its own choices after the flop too
//!   classes no training: how far the file is off for every hand before the flop
//!   steer   walks weigh as they do in the full training, which draws 3-bets more often than they come:
//!           2 for those that teach the 3-bettor, 0.43 for the caller's
//!   seed2   other random numbers: repeats differ by more than the error shown, which is that of measuring
//!   0.1     a tenth of the deals
//!   noraise / onebet / bets: single parts of that: no raises after the flop, one bet size there

use pokey_bot::{abstraction::*, blueprint::Blueprint, buckets::*, cards::*, eval::{bit, eval, mask}, game::*, rng::Rng};
use rayon::prelude::*;
use std::{collections::HashMap, path::Path};

const RAKE: Rake = Rake::MICRO;
const H: usize = 8;

struct Flop { board: Vec<u8>, hands: [Vec<(usize, f32, f32)>; 2] }

/// A way into the pot: how common (`alone`: if nobody used second sizes), who is in (first to act, then second) and what they hold.
struct Way { w: f32, depth: i32, plain: bool, other: bool, alone: f32, root: State, seats: [usize; 2], held: [Vec<f32>; 2] }

/// The first way is the one judged. The others share its entries in the full training.
struct Line { ways: Vec<Way>, found: usize, flops: Vec<Flop>, srp: bool }

struct Pot<'a> {
    bk: &'a Buckets,
    bp: &'a Blueprint,
    l: &'a Line,
    v: Kinds,
    way: usize,
    skip: bool,
    weight: f32,
    /// Chance that the learner's own choices after the flop led here, by hand.
    own: [f32; H],
    at: HashMap<u64, usize, std::hash::BuildHasherDefault<MulHash>>,
    regret: Vec<f32>,
    avg: Vec<f32>,
    r: Rng,
    /// The flop dealt, with `own`.
    flop: u64,
}

#[derive(Clone, Copy, Default)]
struct Kinds { own: bool, hand: bool, class: bool, best: bool, kind: bool, front: bool, full: bool, second: bool, odd: bool, few: bool, turn: bool, river: bool, same: bool, tiny: bool, fifth: bool, fifth2: bool, later: bool, lines: bool, noraise: bool, onebet: bool, sizes: bool, mix: bool, limp: bool, prune: bool, shake: bool, regrets: bool, averages: bool, light: bool, late: bool, steer: bool, every: bool, deep: bool, squeeze: bool, any: bool, reach: bool, past: bool }

#[derive(Clone, Copy, Default)]
struct Hand { two: (u8, u8), row: [u64; 4], strength: u32, live: bool, w: f32 }

/// One of the twenty hands that decide most in 3-bet pots, or 0: 99 and up, ace-king, ace-queen and
/// suited aces.
fn best(c: usize) -> u64 {
    let (x, y) = (rank(COMBOS[c].0).max(rank(COMBOS[c].1)) as u64, rank(COMBOS[c].0).min(rank(COMBOS[c].1)) as u64);
    let suited = suit(COMBOS[c].0) == suit(COMBOS[c].1);
    if x == y { if x >= 7 { x - 6 } else { 0 } } else if x == 12 && suited { 7 + y } else if x == 12 && y >= 10 { 9 + y } else { 0 }
}

/// JJ and up, other pairs, ace-king and ace-queen, other aces, the rest.
fn sort5(c: usize) -> u64 {
    let (x, y) = (rank(COMBOS[c].0).max(rank(COMBOS[c].1)), rank(COMBOS[c].0).min(rank(COMBOS[c].1)));
    if x == y { if x >= 9 { 1 } else { 2 } } else if x == 12 { if y >= 10 { 3 } else { 4 } } else { 0 }
}

impl Pot<'_> {
    fn hand(&self, c: usize, bd: &[u8; 5], used: u64, rows: &[Row; 3]) -> Hand {
        let two = COMBOS[c];
        let cards = bit(two.0) | bit(two.1);
        if cards & used != 0 { return Hand::default(); }
        let row = std::array::from_fn(|s| {
            if s == 0 { return 0; }
            let mut k = rows[s - 1].get(two.0, two.1) as u64;
            if self.v.class {
                let (x, y) = (rank(two.0).max(rank(two.1)), rank(two.0).min(rank(two.1)));
                k += 1000 * if x == y { 1 + x as u64 } else { 20 + (x.max(8) * 13 + y.max(8)) as u64 };
            }
            if self.v.full || self.v.front && s == 1 { k += 1000 * (1 + CLASS[c] as u64); }
            if s == 1 && self.v.few { k += 1000 * best(c); }
            if s > 1 && self.v.best { k += 1000 * best(c); }
            if s > 1 && self.v.kind { k += 1000 * sort5(c); }
            if self.v.hand && s == 1 { k = 100_000 + c as u64; }
            if self.v.turn && s == 2 { k = 200_000 + c as u64 + NC as u64 * bd[3] as u64; }
            // Order of turn and river does not count for the cards, but the pots tell them apart.
            if self.v.river && s == 3 { k = 1_000_000 + c as u64 + NC as u64 * (bd[3].min(bd[4]) as u64 * 52 + bd[3].max(bd[4]) as u64); }
            k + 10_000_000 * self.flop
        });
        Hand { two, row, strength: eval(cards | mask(bd)), live: true, w: 1.0 }
    }

    fn deal(&mut self, side: usize, bd: &[u8; 5], used: u64, rows: &[Row; 3]) -> Hand {
        let h = &self.l.ways[self.way].held[side];
        let x = self.r.f32() * h[NC - 1];
        self.hand(h.partition_point(|&t| t <= x).min(NC - 1), bd, used, rows)
    }

    fn board(&mut self, deck: &mut Vec<u8>) -> [u8; 5] {
        if self.v.own { let f = self.r.below(self.l.flops.len()); return self.runout(f); }
        self.r.partial_shuffle(deck, 5);
        deck[..5].try_into().unwrap()
    }

    fn runout(&mut self, f: usize) -> [u8; 5] {
        if self.v.own { self.flop = 1 + f as u64; }
        let b = &self.l.flops[f].board;
        let mut bd = [b[0], b[1], b[2], 0, 0];
        let mut used = mask(b);
        for i in 3..5 { loop { let k = self.r.below(52) as u8; if used & bit(k) == 0 { used |= bit(k); bd[i] = k; break; } } }
        bd
    }

    fn sigma(&mut self, s: &State, m: &Menu, row: u64) -> (usize, [f32; MAX_ACTS]) {
        // Seats count from the button, so that a table's size does not matter.
        let apart = if self.v.lines || self.v.later && s.street > 1 { 1 + s.pf_opener as u64 * 16 + s.pf_agg as u64 } else { 0 };
        let k = (key(s, m) ^ apart.wrapping_mul(0xA24BAED4963EE407)).wrapping_mul(0x9E3779B97F4A7C15) ^ (row + 1).wrapping_mul(0xD6E8FEB86659FD93).rotate_left(23);
        let next = self.regret.len();
        let at = *self.at.entry(k).or_insert(next);
        if at == next { self.regret.extend([0.0; MAX_ACTS]); self.avg.extend([0.0; MAX_ACTS]);
            // As `--reraised` starts from a finished file: that holds only average play, which stands
            // in for the regrets as well.
            if self.v.regrets || self.v.averages || self.v.light {
                if let Some(b) = self.bp.blocks.get(&key(s, m)) {
                    let p = &b.p[row as usize % 1000 * m.n..][..m.n];
                    for (i, &x) in p.iter().enumerate() {
                        if self.v.regrets { self.regret[at + i] = x as f32; }
                        if self.v.averages || self.v.light { self.avg[at + i] = if self.v.light { 0.1 } else { 10.0 } * x as f32; }
                    }
                }
            }
        }
        let mut o = [0.0; MAX_ACTS];
        let r = &self.regret[at..at + m.n];
        let sum: f32 = r.iter().map(|x| x.max(0.0)).sum();
        (0..m.n).for_each(|i| o[i] = if sum > 0.0 { r[i].max(0.0) / sum } else { 1.0 / m.n as f32 });
        (at, o)
    }

    fn end(&self, s: &State, p: usize, mine: &[Hand; H], other: &Hand) -> [f32; H] {
        let [a, b] = self.l.ways[self.way].seats;
        std::array::from_fn(|h| {
            let mut st = [0; MAXP];
            st[p] = mine[h].strength;
            st[if p == a { b } else { a }] = other.strength;
            s.payoffs(&st, RAKE)[p] / BB as f32
        })
    }

    fn menu(&self, s: &State) -> Menu {
        let m = menu(s);
        if s.street > 0 && (self.v.same || self.v.tiny) {
            // The very options of the solver behind `ownflops`; tiny: only checks and all-ins.
            let (call, max) = (s.to_call(), s.max_to().min(s.cur_bet + s.stack.iter().zip(&s.bet).take(s.n as usize).enumerate().filter(|(q, _)| s.is_live(*q)).map(|(_, (x, b))| x + b - s.cur_bet).min().unwrap()));
            let mut o = Menu { n: 0, ..m };
            let mut push = |a: Abs, x: Action| { (o.abs[o.n], o.act[o.n]) = (a, x); o.n += 1; };
            if call > 0 { push(Abs::Fold, Action::Fold); }
            push(Abs::Call, Action::Call);
            if max > s.cur_bet {
                let (after, left) = ((s.pot() + call) as f32, (max - s.cur_bet) as f32);
                let mut to = vec![];
                if self.v.same && s.raises < 2 {
                    let f: &[f32] = match (s.raises, s.street) { (0, 1) => &[0.33, 0.75], (0, 2) => &[0.5], (0, _) => &[0.75], (_, 1) => &[0.6], _ => &[] };
                    for &x in f {
                        let t = (s.cur_bet + (after * x) as i32).max((s.cur_bet + s.min_raise.max(100)).min(max));
                        to.push(if (t - s.cur_bet) as f32 > 0.67 * left { max } else { t });
                    }
                }
                if if self.v.tiny { s.raises < 1 } else { left <= 2.0 * after * if s.raises >= 2 { 2.0 } else { 1.0 } } { to.push(max); }
                to.sort_unstable();
                to.dedup();
                let mut some = 0;
                for t in to { push(if t == max { Abs::AllIn } else if some == 0 { some = 1; Abs::Small } else { Abs::Large }, Action::RaiseTo(t)); }
            }
            return o;
        }
        if s.street == 0 || !(self.v.noraise || self.v.onebet || self.v.sizes) { return m; }
        // Built anew in the same order: fold, call, small, large, all-in.
        let pot = (s.pot() + s.to_call()) as f32;
        let mut o = Menu { n: 0, ..m };
        for i in 0..m.n {
            let (a, mut x) = (m.abs[i], m.act[i]);
            if self.v.noraise && s.street > 1 && s.raises > 0 && a == Abs::Small { continue; }
            if self.v.onebet && s.street > 1 && s.raises == 0 && a == Abs::Large { continue; }
            if self.v.sizes && s.raises == 0 && s.street > 1 && a == Abs::Small {
                let f = if s.street == 3 || self.l.srp { 0.75 } else { 0.5 };
                x = s.legalize(Action::RaiseTo((pot * f) as i32));
            }
            (o.abs[o.n], o.act[o.n]) = (a, x);
            o.n += 1;
        }
        o
    }

    fn walk(&mut self, s: &State, p: usize, mine: &[Hand; H], other: &Hand) -> [f32; H] {
        if s.done { return self.end(s, p, mine, other); }
        let m = self.menu(s);
        let who = s.to_act as usize;
        let st = s.street as usize;
        let next = |a: usize| { let mut c = *s; c.apply(m.act[a]); c };
        if m.n == 1 { return self.walk(&next(0), p, mine, other); }
        if who != p {
            let (at, q) = self.sigma(s, &m, other.row[st]);
            (0..m.n).for_each(|a| self.avg[at + a] += self.weight * q[a]);
            if self.v.shake && self.r.f32() < 0.02 { let a = self.r.below(m.n); let w = self.weight; if self.v.odd { self.weight *= 0.05; } self.walk(&next(a), p, mine, other); self.weight = w; }
            let a = self.r.pick(&q[..m.n]);
            return self.walk(&next(a), p, mine, other);
        }
        let own: [(usize, [f32; MAX_ACTS]); H] = std::array::from_fn(|h| if mine[h].live { self.sigma(s, &m, mine[h].row[st]) } else { (0, [0.0; MAX_ACTS]) });
        let mut v = [[0.0; H]; MAX_ACTS];
        let mut skip = [[false; H]; MAX_ACTS];
        for a in 0..m.n {
            if self.v.prune && self.skip && m.abs[a] != Abs::Fold {
                skip[a] = std::array::from_fn(|h| !mine[h].live || self.regret[own[h].0 + a] < -2000.0);
                if skip[a] == [true; H] { continue; }
            }
            let past = self.own;
            if self.v.past { (0..H).for_each(|h| self.own[h] *= own[h].1[a]); }
            v[a] = self.walk(&next(a), p, mine, other);
            self.own = past;
        }
        let ev: [f32; H] = std::array::from_fn(|h| (0..m.n).map(|a| if skip[a][h] { 0.0 } else { own[h].1[a] * v[a][h] }).sum());
        for h in (0..H).filter(|&h| mine[h].live) { (0..m.n).filter(|&a| !skip[a][h]).for_each(|a| self.regret[own[h].0 + a] += self.weight * (mine[h].w * self.own[h]).max(if self.v.reach { 0.02 } else { 0.0 }) * (v[a][h] - ev[h])); }
        ev
    }

    fn train(&mut self, deals: usize) {
        let mut deck: Vec<u8> = (0..52).collect();
        let epochs = 150;
        for e in 1..=epochs {
            for _ in 0..deals / epochs {
                let bd = self.board(&mut deck);
                let bk = self.bk;
                let rows = [3, 4, 5].map(|k| bk.row(&bd[..k]));
                // First the line itself, then the eight that `mix` adds, then those that `limp` adds.
                let ways: Vec<f32> = self.l.ways.iter().enumerate().map(|(i, x)| if i > 8 && !self.v.limp || i > 0 && i < 9 && !self.v.mix { 0.0 } else if i == 0 && !self.v.mix { self.l.ways.iter().skip(1).take(8).map(|x| x.w).sum::<f32>().max(1.0) } else { x.w }).collect();
                let ways: Vec<f32> = if self.v.every {
                    self.l.ways.iter().enumerate().map(|(i, x)| if i >= self.l.found && (self.v.deep || x.depth == 100) && (self.v.squeeze || x.plain) && (self.v.second || !x.other) { if self.v.second { x.w } else { x.alone } } else { 0.0 }).collect()
                } else { ways.into_iter().take(self.l.found).collect() };
                self.way = if self.v.every || self.v.mix || self.v.limp { self.r.pick(&ways) } else { 0 };
                let mut s = self.l.ways[self.way].root;
                s.see(&bd);
                for side in 0..2 {
                    self.skip = self.r.below(20) != 0;
                    self.weight = if self.v.steer { [2.0, 0.43][side] } else { 1.0 };
                    let x = &self.l.ways[self.way];
                    if (self.v.fifth || self.v.fifth2) && x.other || self.v.fifth && x.depth != 100 { self.weight *= 0.2; }
                    let o = self.deal(1 - side, &bd, mask(&bd), &rows);
                    if !o.live { continue; }
                    let used = mask(&bd) | bit(o.two.0) | bit(o.two.1);
                    let mine: [Hand; H] = std::array::from_fn(|_| {
                        if !self.v.any { return self.deal(side, &bd, used, &rows); }
                        let c = loop { let c = self.r.below(NC); if (bit(COMBOS[c].0) | bit(COMBOS[c].1)) & used == 0 { break c; } };
                        let mut h = self.hand(c, &bd, used, &rows);
                        if self.v.reach {
                            let t = &self.l.ways[self.way].held[side];
                            h.w = (t[c] - if c > 0 { t[c - 1] } else { 0.0 }).max(0.02);
                        }
                        h
                    });
                    self.walk(&s, self.l.ways[self.way].seats[side], &mine, &o);
                }
            }
            let e = if self.v.late { e + 100 } else { e };
            let d = e as f32 / (e as f32 + 1.0);
            self.regret.iter_mut().for_each(|x| *x *= d.powf(1.5));
            self.avg.iter_mut().for_each(|x| *x *= d * d);
        }
        self.way = 0;
    }

    /// Play every flop out, the file deciding where `by[side][street]` says so. Per flop and side:
    /// for each kind of hand the number of deals, the sum of results and that of exact values.
    fn play(&mut self, bp: &Blueprint, by: [[bool; 4]; 2], deals: usize) -> Tally {
        let mut t = Tally::default();
        for f in 0..self.l.flops.len() {
            let fl = &self.l.flops[f];
            let sums = [0, 1].map(|x: usize| fl.hands[x].iter().scan(0.0, |t, h| { *t += h.1; Some(*t) }).collect::<Vec<f32>>());
            let mut one = [[[0.0f64; 4]; KINDS.len()]; 2];
            let mut n = 0.0;
            for _ in 0..deals {
                let bd = self.runout(f);
                let bk = self.bk;
                let rows = [3, 4, 5].map(|k| bk.row(&bd[..k]));
                let pick = |r: &mut Rng, x: usize| { let at = r.f32() * sums[x][sums[x].len() - 1]; fl.hands[x][sums[x].partition_point(|&t| t <= at).min(sums[x].len() - 1)] };
                let two = [pick(&mut self.r, 0), pick(&mut self.r, 1)];
                let a = self.hand(two[0].0, &bd, mask(&bd), &rows);
                if !a.live { continue; }
                let b = self.hand(two[1].0, &bd, mask(&bd) | bit(a.two.0) | bit(a.two.1), &rows);
                if !b.live { continue; }
                let hs = [a, b];
                let mut s = self.l.ways[0].root;
                s.see(&bd);
                while !s.done {
                    let side = (s.to_act as usize == self.l.ways[0].seats[1]) as usize;
                    let st = s.street as usize;
                    let h = &hs[side];
                    let a = if by[side][st] {
                        let m = bp.menu(&s);
                        let i = if m.n == 1 { 0 } else { bp.strategy_of(&s, &m, CLASS[two[side].0] as usize, rows[st - 1].get(h.two.0, h.two.1)).map_or(0, |p| self.r.pick(&p[..m.n])) };
                        t.act(f, side, &s, m.abs[i], two[side].1);
                        m.act[i]
                    } else {
                        let m = self.menu(&s);
                        let i = if m.n == 1 { 0 } else {
                            let at = self.sigma(&s, &m, h.row[st]).0;
                            let q = &self.avg[at..at + m.n];
                            if q.iter().sum::<f32>() > 0.0 { self.r.pick(q) } else { 0 }
                        };
                        t.act(f, side, &s, m.abs[i], two[side].1);
                        m.act[i]
                    };
                    s.apply(a);
                }
                let mut st = [0; MAXP];
                (0..2).for_each(|x| st[self.l.ways[0].seats[x]] = hs[x].strength);
                let v = s.payoffs(&st, RAKE);
                n += 1.0;
                for x in 0..2 {
                    let p = self.l.ways[0].seats[x];
                    let v = ((v[p] + self.l.ways[0].root.total[p] as f32) / BB as f32) as f64;
                    let k = kind(&fl.board, hs[x].two);
                    let e = &mut one[x][k];
                    let d = v - two[x].2 as f64;
                    let q = &mut t.pre[x][sort(hs[x].two)];
                    *q = [q[0] + 1.0, q[1] + d];
                    *e = [e[0] + 1.0, e[1] + v, e[2] + two[x].2 as f64, e[3] + d * d];
                }
            }
            for x in 0..2 { for k in 0..KINDS.len() { (0..4).for_each(|i| t.sum[x][k][i] += one[x][k][i] / n); } }
            t.n += n;
            t.flops += 1.0;
        }
        t
    }
}

impl Pot<'_> {
    /// Who else visits the entries of the line judged, by the file's play: the share of every kind of pot
    /// in all visits there, each entry counting by how much the line itself uses it.
    fn overlap(&mut self, bp: &Blueprint, deals: usize) -> String {
        let me = (self.l.ways[0].seats, self.l.ways[0].root.pot());
        let name = |x: &Way| match (x.depth, x.plain, x.other) { (100, true, false) if (x.seats, x.root.pot()) == me => "itself", (100, true, false) => "other 100 bb lines", (100, true, true) => "100 bb, a second size", (100, false, _) => "100 bb, dead money", (200, ..) => "200 bb", (40, ..) => "40 bb", _ => "20 bb" };
        let from = self.l.found;
        let all: Vec<f32> = self.l.ways.iter().enumerate().map(|(i, x)| if i >= from { x.w } else { 0.0 }).collect();
        type Seen = std::collections::BTreeMap<&'static str, f64>;
        let mut seen: HashMap<(usize, u64), Seen> = HashMap::new();
        let mut line: HashMap<(usize, u64), f64> = HashMap::new();
        let mut deck: Vec<u8> = (0..52).collect();
        for n in 0..2 * deals {
            self.way = if n < deals { 0 } else { self.r.pick(&all) };
            let bd = self.board(&mut deck);
            let bk = self.bk;
            let rows = [3, 4, 5].map(|k| bk.row(&bd[..k]));
            let a = self.deal(0, &bd, mask(&bd), &rows);
            if !a.live { continue; }
            let b = self.deal(1, &bd, mask(&bd) | bit(a.two.0) | bit(a.two.1), &rows);
            if !b.live { continue; }
            let x = &self.l.ways[self.way];
            let mut s = x.root;
            s.see(&bd);
            while !s.done {
                let h = if s.to_act as usize == x.seats[1] { &b } else { &a };
                let (m, st) = (bp.menu(&s), s.street as usize);
                let i = if m.n == 1 { 0 } else {
                    let k = (st, key(&s, &m));
                    if n < deals { *line.entry(k).or_default() += 1.0; } else { *seen.entry(k).or_default().entry(name(x)).or_default() += 1.0; }
                    bp.strategy(&s, &m, rows[st - 1].get(h.two.0, h.two.1)).map_or(0, |p| self.r.pick(&p[..m.n]))
                };
                s.apply(m.act[i]);
            }
        }
        self.way = 0;
        let mut o = String::new();
        for st in 1..4 {
            let mut t = Seen::new();
            let total: f64 = line.iter().filter(|x| x.0.0 == st).map(|x| x.1).sum();
            for (k, w) in line.iter().filter(|x| x.0.0 == st) {
                if let Some(v) = seen.get(k) { let z: f64 = v.values().sum(); for (n, x) in v { *t.entry(n).or_default() += w / total * x / z; } }
            }
            o += &format!("{}: {}\n", ["", "flop", "turn", "river"][st], t.iter().map(|(n, x)| format!("{n} {:.0}%", 100.0 * x)).collect::<Vec<_>>().join(", "));
        }
        o
    }

    /// By hand before the flop, both sides by the file: on the solved flops how far it is off, with an
    /// error that counts the flops as a sample of all flops, and what it earns over all boards.
    fn classes(&mut self, bp: &Blueprint, deals: usize) -> String {
        let nf = self.l.flops.len();
        let mut off = vec![vec![[0.0f64; 2]; nf]; 338];
        let mut all = vec![[0.0f64; 3]; 338];
        let mut deck: Vec<u8> = (0..52).collect();
        for d in 0..2 * deals {
            let solved = d % 2 == 0;
            let f = d / 2 % nf;
            let bd = if solved { self.runout(f) } else { self.r.partial_shuffle(&mut deck, 5); deck[..5].try_into().unwrap() };
            let bk = self.bk;
            let rows = [3, 4, 5].map(|k| bk.row(&bd[..k]));
            let mut c = [0; 2];
            for x in 0..2 {
                let h = &self.l.ways[0].held[x];
                let t = self.r.f32() * h[NC - 1];
                c[x] = h.partition_point(|&y| y <= t).min(NC - 1);
            }
            let a = self.hand(c[0], &bd, mask(&bd), &rows);
            if !a.live { continue; }
            let b = self.hand(c[1], &bd, mask(&bd) | bit(a.two.0) | bit(a.two.1), &rows);
            if !b.live { continue; }
            let hs = [a, b];
            let mut s = self.l.ways[0].root;
            s.see(&bd);
            while !s.done {
                let side = (s.to_act as usize == self.l.ways[0].seats[1]) as usize;
                let m = bp.menu(&s);
                let row = rows[s.street as usize - 1].get(hs[side].two.0, hs[side].two.1);
                let i = if m.n == 1 { 0 } else { bp.strategy(&s, &m, row).map_or(0, |p| self.r.pick(&p[..m.n])) };
                s.apply(m.act[i]);
            }
            let mut st = [0; MAXP];
            (0..2).for_each(|x| st[self.l.ways[0].seats[x]] = hs[x].strength);
            let v = s.payoffs(&st, RAKE);
            for x in 0..2 {
                let p = self.l.ways[0].seats[x];
                let v = ((v[p] + self.l.ways[0].root.total[p] as f32) / BB as f32) as f64;
                let k = x * 169 + CLASS[c[x]] as usize;
                if solved {
                    let Some(e) = self.l.flops[f].hands[x].iter().find(|h| h.0 == c[x]) else { continue };
                    let o = &mut off[k][f];
                    *o = [o[0] + 1.0, o[1] + v - e.2 as f64];
                } else { let o = &mut all[k]; *o = [o[0] + 1.0, o[1] + v, o[2] + v * v]; }
            }
        }
        let mut out = String::new();
        for k in 0..338 {
            let [n, v, q] = all[k];
            let m: Vec<f64> = off[k].iter().filter(|o| o[0] > 0.0).map(|o| o[1] / o[0]).collect();
            if n < 100.0 || m.len() < 3 { continue; }
            let w = m.len() as f64;
            let mean = m.iter().sum::<f64>() / w;
            let sd = (m.iter().map(|x| (x - mean).powi(2)).sum::<f64>() / (w - 1.0)).sqrt();
            let h = &self.l.ways[0].held[k / 169];
            let rate = (0..NC).filter(|&c| CLASS[c] as usize == k % 169).map(|c| h[c] - if c > 0 { h[c - 1] } else { 0.0 }).fold(0.0, f32::max);
            out += &format!("class {} {} {:.3} {:.4} {:.4} {:.4} {:.4}\n", k / 169, class_name(k % 169), rate, v / n, ((q / n - (v / n).powi(2)) / n).sqrt(), mean, sd / w.sqrt());
        }
        out
    }
}

const KINDS: [&str; 8] = ["two pair+", "overpair", "top pair", "2nd pair", "low pair", "flush draw", "straight draw", "nothing"];

const SORTS: [&str; 10] = ["AA-QQ", "JJ-99", "88-22", "AK AQ", "A9s-A6s", "K9s-K2s", "suited, low", "suited, high", "offsuit", "A5s-A2s"];

/// The hand before the flop.
fn sort(h: (u8, u8)) -> usize {
    let (x, y) = (rank(h.0).max(rank(h.1)), rank(h.0).min(rank(h.1)));
    match (x, y, suit(h.0) == suit(h.1)) {
        (x, y, _) if x == y => if x >= 10 { 0 } else if x >= 7 { 1 } else { 2 },
        (12, 10.., _) => 3,
        (12, ..=3, true) => 9,
        (12, ..=7, true) => 4,
        (11, ..=7, true) => 5,
        (..=8, _, true) => 6,
        (_, _, true) => 7,
        _ => 8,
    }
}

fn kind(b: &[u8], h: (u8, u8)) -> usize {
    let mut t: Vec<usize> = b.iter().map(|&c| rank(c)).collect();
    t.sort_unstable_by(|a, b| b.cmp(a));
    let (x, y) = (rank(h.0), rank(h.1));
    let hit = |r: usize| t.contains(&r);
    let suited = (0..4).map(|s| b.iter().filter(|&&c| suit(c) == s).count() + [h.0, h.1].iter().filter(|&&c| suit(c) == s).count()).max().unwrap();
    let own = [x, y].iter().filter(|&&r| hit(r)).count();
    let trips = [x, y].iter().any(|&r| t.iter().filter(|&&q| q == r).count() == 2);
    let ranks = t.iter().chain(&[x, y]).fold(0u32, |m, &r| m | 1 << (r + 1) | (r == 12) as u32);
    let run = (0..10).map(|i| (ranks >> i & 31).count_ones()).max().unwrap();
    if suited == 5 || run == 5 || trips || own == 2 { return 0; }
    if x == y { return if x > t[0] { 1 } else if x > t[1] { 3 } else { 4 }; }
    if own == 1 { let r = if hit(x) { x } else { y }; return if r == t[0] { 2 } else if r == t[1] { 3 } else { 4 }; }
    if suited == 4 { 5 } else if run == 4 { 6 } else { 7 }
}

#[derive(Default)]
struct Tally {
    n: f64,
    flops: f64,
    sum: [[[f64; 4]; KINDS.len()]; 2],
    /// By street, side and whether facing a bet: how often fold, call or check, small, large, all-in.
    acts: [[[[f64; 5]; 3]; 2]; 4],
    /// By hand before the flop, see `sort`.
    pre: [[[f64; 2]; SORTS.len()]; 2],
    /// Flop answers of the second player: to a check, a small and a large bet.
    reply: [[f64; 5]; 3],
}

impl Tally {
    fn act(&mut self, _f: usize, side: usize, s: &State, a: Abs, _w: f32) {
        self.acts[s.street as usize][side][s.raises.min(2) as usize][a as usize] += 1.0;
        if s.street == 1 && side == 1 && s.raises < 2 {
            let big = s.raises == 1 && s.cur_bet * 2 > s.pot() - s.cur_bet;
            self.reply[if s.raises == 0 { 0 } else { 1 + big as usize }][a as usize] += 1.0;
        }
    }

    fn show(&self, name: &str, full: bool) -> String {
        let mut o = format!("{name:<34}");
        for x in 0..2 {
            let t = self.sum[x].iter().fold([0.0; 4], |a, k| std::array::from_fn(|i| a[i] + k[i]));
            let e = (t[3] / self.flops / self.n).sqrt();
            o += &format!(" | side {x}: {:.3} exact {:.3} diff {:+.3} ±{:.3}", t[1] / self.flops, t[2] / self.flops, (t[1] - t[2]) / self.flops, 2.0 * e);
        }
        o += "\n";
        if full {
            for x in 0..2 {
                o += &format!("    side {x}, bb lost per kind, times how often:");
                for (k, t) in self.sum[x].iter().enumerate() { if t[0] > 0.0 { o += &format!("  {} {:.0}% {:+.2} ({:+.3})", KINDS[k], 100.0 * t[0] / self.flops, (t[1] - t[2]) / t[0], (t[1] - t[2]) / self.flops); } }
                o += "\n";
            }
            for x in 0..2 {
                o += &format!("    side {x} by hand held, bb off:");
                for (k, t) in self.pre[x].iter().enumerate() { if t[0] > 30.0 { o += &format!("  {} {:.0}% {:+.2}", SORTS[k], 100.0 * t[0] / self.n, t[1] / t[0]); } }
                o += "\n";
            }
            for (k, a) in self.reply.iter().enumerate() {
                let z: f64 = a.iter().sum::<f64>().max(1.0);
                o += &format!("    side 1 on the flop after {} ({:.0}%): fold {:.0} call/check {:.0} raise or bet {:.0}\n", ["a check", "a small bet", "a large bet"][k], 100.0 * z / self.n, 100.0 * a[0] / z, 100.0 * a[1] / z, 100.0 * (a[2] + a[3] + a[4]) / z);
            }
            for st in 1..4 { for x in 0..2 { for r in 0..3 {
                let a = self.acts[st][x][r];
                let z: f64 = a.iter().sum();
                if z > 0.0 { o += &format!("    {} side {x} {}: fold {:.0} call/check {:.0} small {:.0} large {:.0} all-in {:.0}  ({:.2} a hand)\n", ["", "flop", "turn", "river"][st], ["first in", "facing a bet", "facing a raise"][r], 100.0 * a[0] / z, 100.0 * a[1] / z, 100.0 * a[2] / z, 100.0 * a[3] / z, 100.0 * a[4] / z, z / self.n); }
            } } }
        }
        o
    }
}

fn ways(bp: &Blueprint, s: &State, reach: Vec<Vec<f32>>, w: f32, depth: i32, (other, times): (bool, f32), crowd: &mut f32, out: &mut Vec<Way>) {
    if s.done || w < 3e-6 { return; }
    if s.street > 0 {
        if s.live() == 2 && s.pf_raises == 2 {
            let a = s.to_act as usize;
            let mut t = *s;
            t.apply(Action::Call);
            let b = t.to_act as usize;
            let plain = s.pf_opener as usize == a || s.pf_opener as usize == b;
            // Dead money from somebody who called and then gave up.
            let dead = (0..6).filter(|&p| p != a && p != b && s.total[p] > BB).count();
            let held = [a, b].map(|p| reach[p].iter().scan(0.0, |t, x| { *t += x; Some(*t) }).collect());
            out.push(Way { w, depth, plain: plain && dead == 0, other, alone: w * times, root: *s, seats: [a, b], held });
        }
        if s.live() > 2 && s.pf_raises == 2 { *crowd += w; }
        return;
    }
    // Every seat uses the second size, where there is one, in half of the deals.
    let (usual, second) = (bp.menu(s), bp.menu_sized(s, true));
    let two = second.act[..second.n] != usual.act[..usual.n];
    let (w, times) = if two { (w / 2.0, 2.0 * times) } else { (w, times) };
    for (m, half) in [(usual, false), (second, true)] {
    if half && !two { continue; }
    let p = s.to_act as usize;
    let old: f32 = reach[p].iter().sum();
    let q: Vec<Option<[f32; MAX_ACTS]>> = (0..169).map(|k| bp.strategy(s, &m, k)).collect();
    for i in 0..m.n {
        let mut r = reach.clone();
        for c in 0..NC { r[p][c] *= q[CLASS[c] as usize].map_or(0.0, |q| q[i]); }
        let new: f32 = r[p].iter().sum();
        if new > 0.0 {
            let mut t = *s;
            t.apply(m.act[i]);
            ways(bp, &t, r, w * new / old, depth, (other || half, times), crowd, out);
        }
    }
    }
}

fn main() {
    let a: Vec<String> = std::env::args().skip(1).collect();
    let bp = Blueprint::load(Path::new(&a[0])).expect("blueprint");
    let bk = Buckets::load_or_build(&Path::new(env!("CARGO_MANIFEST_DIR")).join("data/cache"));
    let mut line: Option<Line> = None;
    for l in std::fs::read_to_string(&a[1]).expect("flops").lines() {
        let w: Vec<&str> = l.split_whitespace().collect();
        if w[0] == "board" {
            let board = parse_cards(w[1]).unwrap();
            let l = line.get_or_insert_with(|| {
                let mut s = State::new(&[100 * BB; 6]);
                for t in &w[6..] { s.apply(s.legalize(match *t { "f" => Action::Fold, "c" | "x" => Action::Call, t => Action::RaiseTo((t[1..].parse::<f32>().unwrap() * BB as f32).round() as i32) })); }
                assert!(s.street == 1);
                Line { ways: vec![Way { w: 1.0, depth: 100, plain: true, other: false, alone: 1.0, root: s, seats: [4, 5].map(|i| w[i].parse().unwrap()), held: [vec![], vec![]] }], found: 0, flops: vec![], srp: s.pf_raises == 1 }
            });
            l.flops.push(Flop { board, hands: [vec![], vec![]] });
        } else {
            line.as_mut().unwrap().flops.last_mut().unwrap().hands[w[0].parse::<usize>().unwrap()].push((w[1].parse().unwrap(), w[2].parse().unwrap(), w[3].parse().unwrap()));
        }
    }
    let mut line = line.unwrap();
    let deals = (a[2].parse::<f32>().unwrap() * 1e6) as usize;
    let each: usize = std::env::var("PLAY").map_or(100_000, |x| x.parse().unwrap());
    let held = [0, 1].map(|x: usize| {
        let mut w = vec![0.0f32; NC];
        for f in &line.flops { for h in &f.hands[x] { w[h.0] = w[h.0].max(h.1); } }
        w.iter().scan(0.0, |t, x| { *t += x; Some(*t) }).collect::<Vec<f32>>()
    });
    line.ways[0].held = held;
    if line.ways[0].root.pf_raises == 2 {
        // The blinds' 3-bets of both sizes against the two late openers. How often it folds to the
        // opener at a table of six, and that a quarter of the seats 3-bet small, is put in by hand.
        let mut all = vec![];
        for (open, first) in [("f f r2.5 f", 0.55), ("f f f r2.5", 0.4)] { for sb in [true, false] { for (to, part) in [("r12.5", 0.75), ("r10", 0.25)] {
            let l = if sb { format!("{open} {to} f c") } else { format!("{open} f {to} c") };
            let mut s = State::new(&[100 * BB; 6]);
            let mut reach = vec![vec![1.0f32; NC]; 6];
            for t in l.split(' ') {
                let x = s.legalize(match t { "f" => Action::Fold, "c" => Action::Call, t => Action::RaiseTo((t[1..].parse::<f32>().unwrap() * BB as f32).round() as i32) });
                let m = bp.menu_for(&s, x);
                let i = nearest(&s, &m, x);
                let p = s.to_act as usize;
                for c in 0..NC { reach[p][c] *= bp.strategy(&s, &m, CLASS[c] as usize).map_or(0.0, |q| q[i]); }
                s.apply(x);
            }
            let seats = [!sb as usize, s.pf_opener as usize];
            let sum = |p: usize| reach[p].iter().sum::<f32>() / NC as f32;
            let w = first * part * sum(seats[0]) * sum(seats[1]);
            all.push(Way { depth: 100, plain: true, other: false, alone: 1.0, w, root: s, seats, held: seats.map(|p| reach[p].iter().scan(0.0, |t, x| { *t += x; Some(*t) }).collect()) });
        } } }
        // Somebody limps, a late opener raises, the limper raises again. Limpers are the hands that
        // training makes limp now and then, and players who limp to trap, half of the seats: those with a
        // strong hand, half the time, a guess. One to three seats could have been the limper.
        let pct = preflop_percentiles();
        let strong = |c: usize| ["AA", "KK", "QQ", "JJ", "TT", "99", "88", "AKs", "AKo", "AQs"].contains(&class_name(c).as_str());
        for (l, first) in [("c f r3.5 f f f", 0.9), ("c f f r3.5 f f", 0.7), ("f c f r3.5 f f", 0.7), ("f f c r3.5 f f", 0.6)] {
            let mut s = State::new(&[100 * BB; 6]);
            let mut reach = vec![vec![1.0f32; NC]; 6];
            let mut limper = 0;
            for t in l.split(' ') {
                let p = s.to_act as usize;
                if t == "c" {
                    limper = p;
                    for c in 0..NC { let k = CLASS[c] as usize; reach[p][c] = 0.94 * 0.06 * (pct[k] > 0.35) as u8 as f32 + if strong(k) { 0.25 } else { 0.0 }; }
                    s.apply(Action::Call);
                    continue;
                }
                let x = if t == "f" { Action::Fold } else { let m = bp.menu(&s); m.act[(0..m.n).find(|&i| m.abs[i] == Abs::Small).unwrap()] };
                if t != "f" { let m = bp.menu(&s); let i = nearest(&s, &m, x); for c in 0..NC { reach[p][c] *= bp.strategy(&s, &m, CLASS[c] as usize).map_or(0.0, |q| q[i]); } }
                s.apply(x);
            }
            for a in [Abs::Small, Abs::Call] {
                let m = bp.menu(&s);
                let Some(i) = (0..m.n).find(|&i| m.abs[i] == a) else { break };
                let p = s.to_act as usize;
                for c in 0..NC { reach[p][c] *= bp.strategy(&s, &m, CLASS[c] as usize).map_or(0.0, |q| q[i]); }
                s.apply(m.act[i]);
            }
            if s.street != 1 || s.live() != 2 { println!("no such pot after {l}"); continue; }
            let seats = [limper, s.pf_opener as usize];
            let sum = |p: usize| reach[p].iter().sum::<f32>() / NC as f32;
            all.push(Way { depth: 100, plain: true, other: false, alone: 1.0, w: first * sum(seats[0]) * sum(seats[1]), root: s, seats, held: seats.map(|p| reach[p].iter().scan(0.0, |t, x| { *t += x; Some(*t) }).collect()) });
        }
        let z: f32 = all.iter().map(|x| x.w).sum();
        for x in &all { println!("way {:?} pot {}: {:.0}% of the deals, {:.0} and {:.0} combos", x.seats, x.root.pot(), 100.0 * x.w / z, x.held[0][NC - 1], x.held[1][NC - 1]); }
        line.ways[0].w = 0.0;
        line.ways.extend(all);
    }
    line.found = line.ways.len();
    if a[3..].iter().any(|x| x.contains("every")) {
        // Every way into a 3-bet pot between two, as the file plays a table of six at all depths.
        let mut crowd = 0.0;
        for (depth, part) in [(100, 0.65), (40, 0.15), (20, 0.1), (200, 0.1)] {
            let s = State::new(&[depth * BB; 6]);
            ways(&bp, &s, vec![vec![1.0; NC]; 6], part, depth, (false, 1.0), &mut crowd, &mut line.ways);
        }
        let all = &line.ways[line.found..];
        let sum = |f: &dyn Fn(&Way) -> bool| 100.0 * all.iter().filter(|x| f(x)).map(|x| x.w).sum::<f32>() / all.iter().map(|x| x.w).sum::<f32>();
        let mine: Vec<&Way> = all.iter().filter(|x| x.depth == 100 && x.plain && x.seats == line.ways[0].seats).collect();
        let whole: f32 = all.iter().map(|x| x.w).sum();
        for x in &mine { println!("pot {}: {:.2}% of the deals{}", x.root.pot(), 100.0 * x.w / whole, if x.root.pot() == line.ways[0].root.pot() { ", the one judged" } else { "" }); }
        println!("three or more see the flop in {:.1}% of the 3-bet pots; {:.0}% of the pots between two have a second size somewhere", 100.0 * crowd / (crowd + all.iter().map(|x| x.w).sum::<f32>()), sum(&|x| x.other));
        println!("{} ways into such pots: {:.0}% at 100 bb without a cold caller, {:.0}% at 100 with one, {:.0}% at 40, {:.0}% at 20, {:.0}% at 200; the line judged, both sizes, {:.1}%", all.len(),
            sum(&|x| x.depth == 100 && x.plain), sum(&|x| x.depth == 100 && !x.plain), sum(&|x| x.depth == 40), sum(&|x| x.depth == 20), sum(&|x| x.depth == 200), sum(&|x| x.depth == 100 && x.plain && x.seats == line.ways[0].seats));
    }
    println!("{} flops, {:?}", line.flops.len(), a[3..].join(" "));
    a[3..].par_iter().for_each(|name| {
        let on = |x: &str| name.split('+').any(|k| k == x);
        let like = on("like");
        let v = Kinds { own: on("own") || on("hand"), hand: on("hand"), class: on("class"), best: on("best"), kind: on("kind"), front: on("front"), full: on("full"), second: on("second"), odd: on("odd"), few: on("few"), turn: on("turn"), river: on("river"), same: on("same"), tiny: on("tiny"), fifth: on("fifth"), fifth2: on("fifth2"), later: on("later"), lines: on("lines"), noraise: like || on("noraise"), onebet: like || on("onebet"), sizes: like || on("bets"), mix: on("mix"), limp: on("limp"), prune: on("prune"), shake: on("shake"), regrets: on("regrets"), averages: on("averages"), light: on("light"), late: on("late"), steer: on("steer"), every: on("every"), deep: on("deep"), squeeze: on("squeeze"), any: on("any") || on("reach") || on("past"), reach: on("reach") || on("past"), past: on("past") };
        let mut p = Pot { bk: &bk, bp: &bp, l: &line, v, way: 0, skip: false, weight: 1.0, own: [1.0; H], at: Default::default(), regret: vec![], avg: vec![], r: Rng::new(7 + name.split('+').find_map(|k| k.strip_prefix("seed")?.parse::<u64>().ok()).unwrap_or(0)), flop: 0 };
        let mut o = String::new();
        let (y, x) = ([true; 4], [false; 4]);
        if name == "overlap" {
            o += &p.overlap(&bp, each);
        } else if name == "classes" {
            o += &p.classes(&bp, each);
        } else if name == "file" {
            o += &p.play(&bp, [y, y], each).show("the file itself", true);
        } else {
            let t = std::time::Instant::now();
            // A number among the parts asks for that share of the deals.
            let deals = (deals as f32 * name.split('+').find_map(|k| k.parse::<f32>().ok()).unwrap_or(1.0)) as usize;
            p.train(deals);
            o += &format!("== {name}: {deals} deals in {:.0} s, {} rows\n", t.elapsed().as_secs_f32(), p.at.len());
            o += &p.play(&bp, [x, x], each).show("trained alone", true);
            if on("base") && name.len() < 5 {
                for (n, by) in [("side 0 by the file", [y, x]), ("side 1 by the file", [x, y])] { o += &p.play(&bp, by, each).show(n, false); }
                for st in 1..4 {
                    let mut only = [false; 4];
                    only[st] = true;
                    o += &p.play(&bp, [only, only], each).show(&format!("only the {} by the file", ["", "flop", "turn", "river"][st]), false);
                    for (side, by) in [(0, [only, x]), (1, [x, only])] { o += &p.play(&bp, by, each).show(&format!("  of side {side}"), false); }
                }
            }
        }
        print!("{o}");
    });
}
