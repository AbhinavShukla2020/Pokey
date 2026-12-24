//! Is a pot learned badly because of its cards and sizes, or because it came up too rarely?
//!
//!   subpot BLUEPRINT PLAYERS "f f f r2.5 f r12.5 r27.5 c" MILLION_DEALS [VARIANT]
//!
//! Both ranges come from the file, hands that never get there at a weight of 0.02, as in the first
//! round of `deep`. From the flop on the pot is then trained by itself, with the same
//! buckets and bets as the full training but with far more deals. What each hand of the last caller is
//! worth here can be set beside its exact value and beside the file's own play, both from `deep`.
//! Variants change one thing: exact cards (exact), the hand before the flop beside the bucket (class),
//! more about the flop (board), a smaller small bet (small),
//! a raiser who holds random hands as often as in the full training (shake), a 3-bet to 10 (to10),
//! other random numbers (seed2 and so on).
//!
//! With a question mark at the end of a line that stops before the flop, the rest of the hand is
//! trained from there, that player's answer included, and set beside the file's.

use pokey_bot::{abstraction::*, blueprint::Blueprint, buckets::*, cards::*, eval::{bit, eval, mask}, game::*, rng::Rng};
use rayon::prelude::*;
use std::{collections::HashMap, path::Path};

const RAKE: Rake = Rake::MICRO;
const H: usize = 8;

struct Pot<'a> {
    bk: &'a Buckets,
    root: State,
    foe: usize,
    me: usize,
    held: [Vec<f32>; 2],
    variant: String,
    at: HashMap<u64, usize>,
    regret: Vec<f32>,
    avg: Vec<f32>,
    r: Rng,
    /// Decisions looked up in the file, and those it had no answer to, for the raiser and the caller.
    asked: [usize; 2],
    lost: [usize; 2],
}

#[derive(Clone, Copy, Default)]
struct Hand { two: (u8, u8), cards: u64, row: [u64; 4], strength: u32, live: bool }

impl Pot<'_> {
    /// What a decision may know of the cards.
    fn row(&self, board: &[u8], street: usize, c: (u8, u8), rows: &[Row; 3]) -> u64 {
        let b = rows[street].get(c.0, c.1) as u64;
        let v = self.variant.as_str();
        if v.contains("exact") {
            // The hand itself and every card by rank and suit pattern.
            let mut all = board[..3 + street].to_vec();
            all[..3].sort_unstable();
            let (k, map) = canon(&all);
            let f = |x: u8| (x & !3) | map[(x & 3) as usize];
            return k.wrapping_mul(0xA0761D6478BD642F) ^ (combo(f(c.0), f(c.1)) as u64 + 1).wrapping_mul(0xE7037ED1A0B428DB);
        }
        let mut k = b;
        if v.contains("class") {
            // The hand before the flop beside the bucket: a pair, a high card, or neither.
            let (x, y) = (rank(c.0).max(rank(c.1)), rank(c.0).min(rank(c.1)));
            k += 1000 * if x == y { 1 + x as u64 } else { 20 + (x.max(8) * 13 + y.max(8)) as u64 };
        }
        if v.contains("board") {
            // Ranks of ace, king and queen on the flop, and whether it is paired.
            let mut h = board[..3].iter().map(|&x| rank(x)).collect::<Vec<_>>();
            h.sort_unstable();
            k += 1_000_000 * (h[2].max(7) * 13 + h[1].max(7)) as u64;
        }
        k
    }

    fn deal(&mut self, side: usize, deck: &[u8], used: u64, rows: &[Row; 3]) -> Hand {
        let h = &self.held[side];
        let x = self.r.f32() * h[NC - 1];
        self.hand(h.partition_point(|&t| t <= x).min(NC - 1), deck, used, rows)
    }

    fn hand(&self, c: usize, bd: &[u8], used: u64, rows: &[Row; 3]) -> Hand {
        let c = COMBOS[c];
        let cards = bit(c.0) | bit(c.1);
        if cards & used != 0 { return Hand::default(); }
        Hand { two: c, cards, row: std::array::from_fn(|s| if s == 0 { CLASS[combo(c.0, c.1)] as u64 } else { self.row(bd, s - 1, c, rows) }), strength: eval(cards | mask(bd)), live: true }
    }

    fn sigma(&mut self, s: &State, m: &Menu, row: u64) -> (usize, [f32; MAX_ACTS]) {
        let k = key(s, m).wrapping_mul(0x9E3779B97F4A7C15) ^ row.wrapping_mul(0xD6E8FEB86659FD93).rotate_left(23);
        let next = self.regret.len();
        let at = *self.at.entry(k).or_insert(next);
        if at == next { self.regret.extend([0.0; MAX_ACTS]); self.avg.extend([0.0; MAX_ACTS]); }
        let mut o = [0.0; MAX_ACTS];
        let r = &self.regret[at..at + m.n];
        let sum: f32 = r.iter().map(|x| x.max(0.0)).sum();
        (0..m.n).for_each(|i| o[i] = if sum > 0.0 { r[i].max(0.0) / sum } else { 1.0 / m.n as f32 });
        (at, o)
    }

    fn end(&self, s: &State, p: usize, mine: &[Hand; H], other: &Hand) -> [f32; H] {
        std::array::from_fn(|h| {
            let mut st = [0; MAXP];
            st[p] = mine[h].strength;
            st[if p == self.me { self.foe } else { self.me }] = other.strength;
            s.payoffs(&st, RAKE)[p] / BB as f32
        })
    }

    fn menu(&self, s: &State) -> Menu {
        let mut m = menu(s);
        if self.variant.contains("to10") && s.street == 0 && s.raises == 1 {
            if let Some(i) = (0..m.n).find(|&i| m.abs[i] == Abs::Small) { m.act[i] = Action::RaiseTo(10 * BB); }
        }
        if self.variant.contains("small") && s.raises == 0 {
            // A quarter of the pot beside the usual bets.
            let to = (s.pot() / 4).max(BB);
            if let Some(i) = (0..m.n).find(|&i| m.abs[i] == Abs::Small) { m.act[i] = s.legalize(Action::RaiseTo(to)); }
        }
        m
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
            (0..m.n).for_each(|a| self.avg[at + a] += q[a]);
            let a = self.r.pick(&q[..m.n]);
            return self.walk(&next(a), p, mine, other);
        }
        let own: [(usize, [f32; MAX_ACTS]); H] = std::array::from_fn(|h| if mine[h].live { self.sigma(s, &m, mine[h].row[st]) } else { (0, [0.0; MAX_ACTS]) });
        let v: Vec<[f32; H]> = (0..m.n).map(|a| self.walk(&next(a), p, mine, other)).collect();
        let ev: [f32; H] = std::array::from_fn(|h| (0..m.n).map(|a| own[h].1[a] * v[a][h]).sum());
        for h in (0..H).filter(|&h| mine[h].live) { (0..m.n).for_each(|a| self.regret[own[h].0 + a] += v[a][h] - ev[h]); }
        ev
    }

    fn train(&mut self, deals: usize) {
        let mut deck: Vec<u8> = (0..52).collect();
        let epochs = 150;
        for e in 1..=epochs {
            for _ in 0..deals / epochs {
                self.r.partial_shuffle(&mut deck, 5);
                let bd: [u8; 5] = deck[..5].try_into().unwrap();
                let rows = [3, 4, 5].map(|k| self.bk.row(&bd[..k]));
                let mut s = self.root;
                s.see(&bd);
                for p in [self.me, self.foe] {
                    let o = self.deal((p == self.me) as usize, &bd, mask(&bd), &rows);
                    if !o.live { continue; }
                    let mine: [Hand; H] = std::array::from_fn(|_| self.deal((p == self.foe) as usize, &bd, mask(&bd) | o.cards, &rows));
                    self.walk(&s, p, &mine, &o);
                }
            }
            let d = e as f32 / (e as f32 + 1.0);
            self.regret.iter_mut().for_each(|x| *x *= d.powf(1.5));
            self.avg.iter_mut().for_each(|x| *x *= d * d);
        }
    }

    /// Average result of a class over folding, both sides playing what was learned.
    fn worth(&mut self, class: u8, paid: f32, deals: usize, file: Option<&Blueprint>, by_file: [bool; 2], first: Option<usize>) -> (f64, f64) {
        let own: Vec<usize> = (0..NC).filter(|&c| CLASS[c] == class).collect();
        let mut deck: Vec<u8> = (0..52).collect();
        let mut t = [0.0f64; 3];
        // The file's buckets are the plain ones.
        for _ in 0..deals {
            self.r.partial_shuffle(&mut deck, 5);
            let bd: [u8; 5] = deck[..5].try_into().unwrap();
            let rows = [3, 4, 5].map(|k| self.bk.row(&bd[..k]));
            // No such class: any hand, as often as it gets here.
            let a = if own.is_empty() { self.deal(0, &bd, mask(&bd), &rows) } else { let c = own[self.r.below(own.len())]; self.hand(c, &bd, mask(&bd), &rows) };
            if !a.live { continue; }
            let b = self.deal(1, &bd, mask(&bd) | a.cards, &rows);
            if !b.live { continue; }
            let mut s = self.root;
            s.see(&bd);
            if let Some(a) = first { s.apply(self.menu(&s).act[a]); }
            while !s.done {
                let m = self.menu(&s);
                let h = if s.to_act as usize == self.me { &a } else { &b };
                let hero = s.to_act as usize == self.me;
                if let Some(bp) = file.filter(|_| by_file[hero as usize]) {
                    let m = bp.menu(&s);
                    let a = if m.n == 1 { 0 } else {
                        self.asked[hero as usize] += 1;
                        match bp.strategy(&s, &m, if s.street == 0 { h.row[0] as usize } else { rows[s.street as usize - 1].get(h.two.0, h.two.1) }) { Some(p) => self.r.pick(&p[..m.n]), None => { self.lost[hero as usize] += 1; 0 } }
                    };
                    s.apply(m.act[a]);
                    continue;
                }
                let i = if m.n == 1 { 0 } else {
                    let at = self.sigma(&s, &m, h.row[s.street as usize]).0;
                    let q = &self.avg[at..at + m.n];
                    if q.iter().sum::<f32>() > 0.0 { self.r.pick(q) } else { 0 }
                };
                s.apply(m.act[i]);
            }
            let v = (self.end(&s, self.me, &[a; H], &b)[0] + paid) as f64;
            t = [t[0] + 1.0, t[1] + v, t[2] + v * v];
        }
        let mean = t[1] / t[0];
        (mean, ((t[2] / t[0] - mean * mean) / t[0]).sqrt())
    }
}

fn main() {
    let a: Vec<String> = std::env::args().skip(1).collect();
    let bp = Blueprint::load(Path::new(&a[0])).expect("blueprint");
    let bk = Buckets::load_or_build(&Path::new(env!("CARGO_MANIFEST_DIR")).join("data/cache"));
    let n: usize = a[1].parse().unwrap();
    let deals = (a[3].parse::<f32>().unwrap() * 1e6) as usize;
    let mut s = State::new(&vec![100 * BB; n]);
    let mut reach = vec![vec![1.0f32; NC]; n];
    // What training deals with: a random action now and then, on top of the usual one.
    let mut odd = reach.clone();
    let mut last = s;
    let whole = a[2].ends_with('?');
    for t in a[2].trim_end_matches('?').split_whitespace() {
        let x = s.legalize(match t { "f" => Action::Fold, "c" => Action::Call, t => Action::RaiseTo((t[1..].parse::<f32>().unwrap() * BB as f32).round() as i32) });
        let m = bp.menu_for(&s, x);
        let i = nearest(&s, &m, x);
        let p = s.to_act as usize;
        let ends = { let mut u = s; u.apply(x); u.street > 0 };
        let known = reach[p].iter().any(|&r| r > 0.02);
        for c in 0..NC {
            let q = bp.strategy(&s, &m, CLASS[c] as usize);
            odd[p][c] *= q.map_or(0.0, |q| q[i]) + 0.02 / m.n as f32;
            // As in `deep`: nobody's hand there gets lost, though it may hardly ever call.
            let f = q.map_or(0.0, |q| q[i]);
            let asked = q.map_or(false, |q| q[0] < 0.98) || ["AA", "KK", "QQ", "JJ", "TT", "99", "AKs", "AKo", "AQs", "AQo"].contains(&class_name(CLASS[c] as usize).as_str());
            reach[p][c] *= if ends && known { if asked && reach[p][c] > 0.02 { f.max(0.02) } else { 0.0 } } else { f };
        }
        last = s;
        s.apply(x);
    }
    if whole { last = s; }
    let me = last.to_act as usize;
    let foe = last.pf_agg as usize;
    let sum = |v: &[f32], cut: f32| v.iter().scan(0.0, |t, &x| { if x > cut { *t += x; } Some(*t) }).collect::<Vec<f32>>();
    let held = [sum(&reach[me], 0.0), sum(&reach[foe], 0.02)];
    let show: Vec<u8> = ["AA", "KK", "QQ", "JJ", "TT", "99", "AKs", "AKo", "AQs", "AQo"].iter().map(|x| (0..NC).find(|&c| class_name(CLASS[c] as usize) == *x).map(|c| CLASS[c]).unwrap()).collect();
    let paid = last.total[me] as f32 / BB as f32;
    let variants: Vec<String> = a[4..].to_vec();
    let share = |v: &[f32], w: &[f32]| 100.0 * (1.0 - v.iter().sum::<f32>() / w.iter().sum::<f32>());
    println!("random actions make up {:.1}% of the raiser's hands in training, {:.1}% of the other's before the answer", share(&reach[foe], &odd[foe]), if whole { share(&reach[me], &odd[me]) } else { 0.0 });
    let held_odd = [held[0].clone(), sum(&odd[foe], 0.0)];
    if whole { return replay(&bp, &bk, s, me, foe, held, held_odd, &reach[me], paid, deals, &variants); }
    let out: Vec<String> = variants.par_iter().map(|v| {
        let mut p = Pot { bk: &bk, root: s, foe, me, held: held.clone(), variant: v.clone(), at: HashMap::new(), regret: vec![], avg: vec![], r: Rng::new(7 + v.split_once("seed").map_or(0, |x| x.1.parse().unwrap())), asked: [0; 2], lost: [0; 2] };
        let t = std::time::Instant::now();
        let mut o = String::new();
        for part in [0.1, 1.0] {
            p.train((deals as f32 * part) as usize);
            o += &format!("{v}, {:.1}M deals, {:.0} s, {} rows:", deals as f32 * part / 1e6, t.elapsed().as_secs_f32(), p.at.len());
            for (name, by) in [("", [false, false]), ("  caller by the file", [false, true]), ("  raiser by the file", [true, false]), ("  both by the file", [true, true])] {
                if by != [false, false] && (part < 1.0 || v != "base") { continue; }
                (p.asked, p.lost) = ([0; 2], [0; 2]);
                o += name;
                for &c in &show { let (m, e) = p.worth(c, paid, 150_000, Some(&bp), by, None); o += &format!(" {} {m:.2}±{:.2}", class_name(c as usize), 2.0 * e); }
                let (m, e) = p.worth(u8::MAX, paid, 600_000, Some(&bp), by, None);
                o += &format!(" whole range {m:.2}±{:.2}", 2.0 * e);
                if by != [false, false] { o += &format!(" (no answer: raiser {}/{}, caller {}/{})", p.lost[0], p.asked[0], p.lost[1], p.asked[1]); }
                o += "\n";
            }
            p.at.clear(); p.regret.clear(); p.avg.clear();
        }
        o
    }).collect();
    print!("{}", out.join(""));
}

/// Train everything from a decision before the flop on, the ranges so far being the file's.
#[allow(clippy::too_many_arguments)]
fn replay(bp: &Blueprint, bk: &Buckets, root: State, me: usize, foe: usize, held: [Vec<f32>; 2], odd: [Vec<f32>; 2], reach: &[f32], paid: f32, deals: usize, variants: &[String]) {
    let mut classes: Vec<(f32, u8)> = vec![];
    for c in (0..NC).filter(|&c| reach[c] > 0.02) {
        match classes.iter_mut().find(|x| x.1 == CLASS[c]) { Some(x) => x.0 += reach[c], None => classes.push((reach[c], CLASS[c])) }
    }
    classes.sort_by(|a, b| b.0.total_cmp(&a.0));
    let total: f32 = classes.iter().map(|c| c.0).sum();
    let out: Vec<String> = variants.par_iter().map(|v| {
        let mut p = Pot { bk, root, foe, me, held: held.clone(), variant: v.clone(), at: HashMap::new(), regret: vec![], avg: vec![], r: Rng::new(7 + v.split_once("seed").map_or(0, |x| x.1.parse().unwrap())), asked: [0; 2], lost: [0; 2] };
        let t = std::time::Instant::now();
        if v.contains("shake") { p.held = odd.clone(); }
        p.train(deals);
        p.held = held.clone();
        let m = p.menu(&root);
        let mut o = format!("{v}: {:.1}M deals, {:.0} s, {} rows. {} to answer {} with {total:.0} combos. Rates by the file, then here; worth of each, then with the other player by the file\n", deals as f32 / 1e6, t.elapsed().as_secs_f32(), p.at.len(), position(root.n as usize, me), position(root.n as usize, foe));
        let (mut lost, mut all) = ([0.0f64; 2], [[0.0f32; MAX_ACTS]; 2]);
        for &(w, c) in &classes {
            let file = bp.strategy(&root, &bp.menu(&root), c as usize).unwrap_or([0.0; MAX_ACTS]);
            let at = p.sigma(&root, &m, c as u64).0;
            let sum: f32 = p.avg[at..at + m.n].iter().sum();
            let here: Vec<f32> = p.avg[at..at + m.n].iter().map(|x| x / sum.max(1e-9)).collect();
            let main = ["AA", "KK", "QQ", "JJ", "TT", "99", "AKs", "AKo", "AQs", "AQo"].contains(&class_name(c as usize).as_str());
            let every: Option<usize> = std::env::var("EVERY").ok().map(|x| x.parse().unwrap());
            let k = every.unwrap_or(if main { 100_000 } else { 20_000 });
            let mut full = format!("hand {} {w:.2} {}", class_name(c as usize), file[..m.n].iter().chain(&here).map(|x| format!("{x:.3}")).collect::<Vec<_>>().join(" "));
            let mut line = format!("  {:<4}{w:>5.1}", class_name(c as usize));
            for x in [&file[..m.n], &here[..]] { line += "  |"; for a in 0..m.n { line += &format!(" {:>3.0}", 100.0 * x[a]); } }
            for a in 0..m.n { all[0][a] += w * file[a]; all[1][a] += w * here[a]; }
            for (j, by) in [[false, false], [true, false]].into_iter().enumerate() {
                let v: Vec<(f64, f64)> = (0..m.n).map(|a| if m.abs[a] == Abs::Fold { (0.0, 0.0) } else { p.worth(c, paid, k, Some(bp), by, Some(a)) }).collect();
                let best = v.iter().map(|x| x.0).fold(f64::MIN, f64::max);
                let l = best - v.iter().zip(&file).map(|(v, f)| v.0 * *f as f64).sum::<f64>();
                lost[j] += l * w as f64;
                for x in &v { full += &format!(" {:.4} {:.4}", x.0, x.1); }
                line += "  |";
                for x in &v { line += &format!(" {:>6.2}", x.0); }
                line += &format!(" ±{:.2} loses {l:.2}", 2.0 * v.iter().map(|x| x.1).fold(0.0, f64::max));
            }
            if every.is_some() { o += &full; o += "\n"; } else if main || w * (1.0 - file[0].min(here[0])) > total * 0.01 { o += &line; o += "\n"; }
        }
        // For `deep`: what each hand answers here, and who calls a shove.
        if let (Ok(to), true) = (std::env::var("ANSWERS"), v == "base") {
            let mut u = root;
            u.apply(m.act[m.n - 1]);
            let um = p.menu(&u);
            let mut text = String::new();
            for c in 0..169u8 {
                let mut avg = |s: &State, m: &Menu, a: usize| { let at = p.sigma(s, m, c as u64).0; let q = &p.avg[at..at + m.n]; q[a] / q.iter().sum::<f32>().max(1e-9) };
                let (call, fold) = (avg(&root, &m, 1), avg(&root, &m, 0));
                let snap = if u.done { 0.0 } else { avg(&u, &um, 1) };
                text += &format!("{call} {} {snap}\n", (1.0 - call - fold).max(0.0));
            }
            std::fs::write(to, text).unwrap();
        }
        let show = |k: usize| (0..m.n).map(|a| format!("{:?} {:.0}%", m.abs[a], 100.0 * all[k][a] / total)).collect::<Vec<_>>().join(", ");
        o + &format!("  all: file {}; here {}; the file loses {:.2} bb a time, {:.2} against the file\n", show(0), show(1), lost[0] / total as f64, lost[1] / total as f64)
    }).collect();
    print!("{}", out.join(""));
}
