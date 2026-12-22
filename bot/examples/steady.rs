//! Are single hands right, not just the average? Lists preflop hands that enter the pot less often
//! than a weaker hand of the same kind, and what the choice is worth.
//!
//!   steady BLUEPRINT PLAYERS [DEALS]
//!
//! Compared are neighbours only: a pair and the next smaller pair, the same high card and suitedness
//! with the next smaller kicker, and suited with offsuit. Small kickers with an ace are left out,
//! where a straight makes the weaker kicker better. With DEALS, every hand next to a jump is also
//! played out that often each way against the strategy itself: a hand at 0% or 100% whose gain is
//! within the noise or below 0.03 bb is a toss-up that training happened to settle.

use pokey_bot::{abstraction::*, blueprint::Blueprint, buckets::*, cards::*, eval::{bit, eval, mask}, game::*, rng::Rng};
use rayon::prelude::*;
use std::path::Path;

fn class_of(hi: usize, lo: usize, suited: bool) -> usize {
    (0..NC).map(|c| (COMBOS[c], CLASS[c] as usize))
        .find(|((a, b), _)| rank(*a).max(rank(*b)) == hi && rank(*a).min(rank(*b)) == lo && (suit(*a) == suit(*b)) == (suited && hi != lo))
        .unwrap().1
}

/// (better, worse) neighbours.
fn pairs() -> Vec<(usize, usize)> {
    let mut v = vec![];
    for hi in 0..13 {
        if hi > 0 {
            v.push((class_of(hi, hi, false), class_of(hi - 1, hi - 1, false)));
        }
        for lo in 0..hi {
            v.push((class_of(hi, lo, true), class_of(hi, lo, false)));
            if lo > 0 && !(hi == 12 && lo <= 7) {
                for s in [true, false] {
                    v.push((class_of(hi, lo, s), class_of(hi, lo - 1, s)));
                }
            }
        }
    }
    v
}

struct Table<'a> { bk: &'a Buckets, bp: &'a Blueprint }

impl Table<'_> {
    fn pick(&self, s: &State, bucket: usize, r: &mut Rng) -> Action {
        let m = self.bp.menu(s);
        if m.n == 1 { return m.act[0]; }
        self.bp.strategy(s, &m, bucket).map_or(m.act[0], |p| m.act[r.pick(&p[..m.n])])
    }

    /// Gain in bb of entering the pot over folding, with its standard error.
    fn worth(&self, spot: &State, before: &[(State, Action)], class: usize, deals: usize, seed: u64) -> (f64, f64) {
        let jobs = 16;
        let hands: Vec<(u8, u8)> = (0..NC).filter(|&c| CLASS[c] as usize == class).map(|c| COMBOS[c]).collect();
        let me = spot.to_act as usize;
        let n = spot.n as usize;
        let m = self.bp.menu(spot);
        let blue = self.bp.strategy(spot, &m, class).unwrap();
        let ghost = phantom(spot, &m);
        // The usual way in, or a raise when the hand always folds.
        let way = (0..m.n).filter(|&a| m.abs[a] != Abs::Fold && Some(a) != ghost).max_by(|&a, &b| (blue[a], a).partial_cmp(&(blue[b], b)).unwrap()).unwrap();
        let t: Vec<[f64; 3]> = (0..jobs).into_par_iter().map(|j| {
            let mut r = Rng::new(seed ^ (j as u64) << 32);
            let mut t = [0.0; 3];
            while t[0] < (deals / jobs) as f64 {
                let (a, b) = hands[r.below(hands.len())];
                let mut deck: Vec<u8> = (0..52).filter(|&c| c != a && c != b).collect();
                r.partial_shuffle(&mut deck, 5 + 2 * n);
                let hole = |p: usize| if p == me { (a, b) } else { (deck[5 + 2 * p], deck[6 + 2 * p]) };
                let class = |p: usize| CLASS[combo(hole(p).0, hole(p).1)] as usize;
                // Keep the deal as often as the others would have acted as they did.
                let ok = before.iter().all(|(s, x)| {
                    let m = self.bp.menu_for(s, *x);
                    let q = self.bp.strategy(s, &m, class(s.to_act as usize)).map_or(1.0, |q| q[nearest(s, &m, *x)]);
                    r.f32() < q
                });
                if !ok { continue; }
                let bd = &deck[..5];
                let rows = [3, 4, 5].map(|k| self.bk.row(&bd[..k]));
                let mut s = *spot;
                s.apply(m.act[way]);
                while !s.done && s.is_live(me) {
                    let p = s.to_act as usize;
                    let k = if s.street == 0 { class(p) } else { rows[s.street as usize - 1].get(hole(p).0, hole(p).1) };
                    s.apply(self.pick(&s, k, &mut r));
                }
                let end = if !s.is_live(me) { -s.total[me] as f32 } else {
                    let st: Vec<u32> = (0..n).map(|p| eval(mask(bd) | bit(hole(p).0) | bit(hole(p).1))).collect();
                    s.payoffs(&st, Rake::MICRO)[me]
                };
                let v = ((end + spot.total[me] as f32) / BB as f32) as f64;
                t = [t[0] + 1.0, t[1] + v, t[2] + v * v];
            }
            t
        }).collect();
        let t = t.iter().fold([0.0; 3], |a, b| [a[0] + b[0], a[1] + b[1], a[2] + b[2]]);
        let mean = t[1] / t[0];
        (mean, ((t[2] / t[0] - mean * mean) / t[0]).sqrt())
    }
}

fn main() {
    let a: Vec<String> = std::env::args().skip(1).collect();
    let bp = Blueprint::load(Path::new(&a[0])).expect("blueprint");
    let n: usize = a[1].parse().unwrap();
    let deals: usize = a.get(2).map_or(0, |x| x.parse().unwrap());
    let bk = Buckets::load_or_build(&Path::new(env!("CARGO_MANIFEST_DIR")).join("data/cache"));
    let table = Table { bk: &bk, bp: &bp };
    // First in from every seat, then the big blind against an open from every seat.
    let mut spots: Vec<(String, State, Vec<(State, Action)>)> = vec![];
    let order: Vec<usize> = if n == 2 { vec![1] } else { (2..n).chain([0]).collect() };
    for vs in [false, true] {
        for i in 0..order.len() {
            let mut s = State::new(&vec![100 * BB; n]);
            let mut b = vec![];
            let mut go = |s: &mut State, x| { b.push((*s, x)); s.apply(x); };
            (0..i).for_each(|_| go(&mut s, Action::Fold));
            let mut name = position(n, order[i]).to_string();
            if vs {
                let m = bp.menu(&s);
                let x = m.act[(0..m.n).find(|&a| m.abs[a] == Abs::Small).unwrap()];
                go(&mut s, x);
                (i + 1..order.len()).for_each(|_| go(&mut s, Action::Fold));
                name = format!("BB against {name}");
            }
            spots.push((name, s, b));
        }
    }
    let pairs = pairs();
    let (mut bad, mut tossups, mut wrong, mut checked) = (0, 0, 0, 0);
    for (name, s, before) in &spots {
        let m = bp.menu(s);
        let ghost = phantom(s, &m);
        let f: Vec<f32> = (0..169).map(|c| bp.strategy(s, &m, c).map_or(0.0, |p| (0..m.n).filter(|&a| m.abs[a] != Abs::Fold && Some(a) != ghost).map(|a| p[a]).sum())).collect();
        let mut near = vec![];
        let mut out = vec![];
        for &(x, y) in &pairs {
            if f[y] > f[x] + 0.2 {
                out.push(format!("{} {:.0} below {} {:.0}", class_name(x), f[x] * 100.0, class_name(y), f[y] * 100.0));
            }
            if (f[y] - f[x]).abs() > 0.4 {
                near.extend([x, y]);
            }
        }
        bad += out.len();
        println!("{name}: {} out of order. {}", out.len(), out.join(", "));
        if deals > 0 {
            near.sort_unstable();
            near.dedup();
            let mut notes = vec![];
            for &c in &near {
                let (g, e) = table.worth(s, before, c, deals, c as u64);
                checked += 1;
                let pure = !(0.05..=0.95).contains(&f[c]);
                let toss = g.abs() < (2.0 * e).max(0.03);
                if pure && toss { tossups += 1; }
                let mistake = !toss && if g > 0.0 { f[c] < 0.5 } else { f[c] > 0.5 };
                if mistake { wrong += 1; }
                if pure && toss || mistake {
                    notes.push(format!("{} {:.0}% worth {g:+.3}±{:.3}{}", class_name(c), f[c] * 100.0, 2.0 * e, if mistake { " WRONG" } else { "" }));
                }
            }
            println!("    {}", notes.join(", "));
        }
    }
    println!("total: {bad} out of order; {checked} hands next to a jump played out, {tossups} pure but a toss-up, {wrong} clearly wrong");
}
