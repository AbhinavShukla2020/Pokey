//! Are single hands right, not just the average? Lists preflop hands that enter the pot less often
//! than a weaker hand of the same kind, and what the choice is worth.
//!
//!   steady BLUEPRINT PLAYERS [DEALS]
//!   steady BLUEPRINT PLAYERS line "f f f r2.5 f r11 r24 c"
//!
//!   steady BLUEPRINT PLAYERS crowds [DEALS]
//!   steady BLUEPRINT PLAYERS limpers DEALS [STACK] [MOST_LIMPERS]
//!   steady BLUEPRINT PLAYERS raised [STACK]
//!   steady BLUEPRINT PLAYERS opens DEALS
//!   steady BLUEPRINT PLAYERS choice "r2.5 f f f f r12.5" DEALS [HANDS,HANDS|all] [STACK]
//!
//! The last form gives, for pots with many players, how far on average a hand falls behind weaker
//! ones of its kind, in percent. With DEALS it also plays every hand out that often, twice, and gives
//! what the choice between folding and coming in loses, in bb per decision. The file never
//! limps first, so limpers are given the hands of ordinary ones. The second form shows what the players hold along one line of play.
//!
//! `limpers` shows how often each seat raises or limps behind, by who limped first and how many did,
//! and what it loses against the best of folding, limping behind and raising when the limpers are
//! ordinary players: see `pokey_bot::buckets::limper`. `raised` shows what the file's limpers do when
//! they are raised. With STICKY=1 they call raises as often as most people do.
//!
//! `opens` checks single hands: every first raise, by seat, with what it gains over folding. It names
//! each hand that opens less than a weaker neighbour, or that clearly plays the losing way.
//!
//! `choice` values each way to go on after a line, over folding, for single hands, and adds up what
//! the strategy loses there against the best of them.
//!
//! Compared are neighbours only: a pair and the next smaller pair, the same high card and suitedness
//! with the next smaller kicker, and suited with offsuit. Small kickers with an ace are left out,
//! where a straight makes the weaker kicker better. With DEALS, every hand next to a jump is also
//! played out that often each way against the strategy itself: a hand at 0% or 100% whose gain is
//! within the noise or below 0.03 bb is a toss-up that training happened to settle.

use pokey_bot::{abstraction::*, blueprint::Blueprint, buckets::*, cards::*, eval::{bit, eval, mask}, game::*, rng::Rng};
use rayon::prelude::*;
use std::path::Path;
use std::sync::atomic::{AtomicUsize, Ordering::Relaxed};

fn class_of(hi: usize, lo: usize, suited: bool) -> usize {
    (0..NC).map(|c| (COMBOS[c], CLASS[c] as usize))
        .find(|((a, b), _)| rank(*a).max(rank(*b)) == hi && rank(*a).min(rank(*b)) == lo && (suit(*a) == suit(*b)) == (suited && hi != lo))
        .unwrap().1
}

/// How often each decision has no strategy when raises are 0.75 to 1.35 times the trained sizes.
fn unknown(bp: &Blueprint, n: usize) -> (f64, String) {
    let mut r = Rng::new(11);
    let mut lost: std::collections::HashMap<String, usize> = Default::default();
    let (mut all, mut none) = (0, 0);
    for _ in 0..200_000 {
        let mut s = State::new(&vec![100 * BB; n]);
        let mut deck: Vec<u8> = (0..52).collect();
        r.partial_shuffle(&mut deck, 2 * n);
        let mut line = String::new();
        while !s.done && s.street == 0 {
            let p = s.to_act as usize;
            let m = bp.menu(&s);
            let q = bp.strategy(&s, &m, CLASS[combo(deck[2 * p], deck[2 * p + 1])] as usize);
            all += 1;
            let Some(q) = q else {
                none += 1;
                *lost.entry(line).or_default() += 1;
                break;
            };
            let a = match m.act[r.pick(&q[..m.n])] {
                Action::RaiseTo(x) if x < s.max_to() => s.legalize(Action::RaiseTo((x as f32 * (0.75 + 0.6 * r.f32())) as i32)),
                a => a,
            };
            line += match a { Action::Fold => "f", Action::Call => "c", _ => "r" };
            s.apply(a);
        }
    }
    let mut l: Vec<_> = lost.into_iter().collect();
    l.sort_by_key(|x| std::cmp::Reverse(x.1));
    (none as f64 / all as f64, l.iter().take(5).map(|x| format!("{} ({})", x.0, x.1)).collect::<Vec<_>>().join(", "))
}

/// The strategy along one line, weighted by the hands each player still has there.
fn line(bp: &Blueprint, n: usize, text: &str) {
    let mut s = State::new(&vec![100 * BB; n]);
    let mut reach = vec![[1.0f32; 169]; n];
    for t in text.split_whitespace().map(Some).chain([None]) {
        if s.done || s.street > 0 { break; }
        let p = s.to_act as usize;
        let a = t.map(|t| s.legalize(match t { "f" => Action::Fold, "c" | "x" => Action::Call, "a" => Action::RaiseTo(s.max_to()), t => Action::RaiseTo((t[1..].parse::<f32>().unwrap() * BB as f32) as i32) }));
        let m = a.map_or_else(|| bp.menu(&s), |a| bp.menu_for(&s, a));
        let q: Vec<_> = (0..169).map(|c| bp.strategy(&s, &m, c).unwrap_or([0.0; MAX_ACTS])).collect();
        let hands = |a: usize| (0..169).map(|c| class_combos(c) as f32 * reach[p][c] * q[c][a]).collect::<Vec<_>>();
        let sum: f32 = (0..169).map(|c| class_combos(c) as f32 * reach[p][c]).sum();
        println!("{} has {sum:.0} combos", position(n, p));
        for a in (0..m.n).filter(|&a| m.abs[a] != Abs::Fold || s.raises > 0) {
            let h = hands(a);
            let mut o: Vec<usize> = (0..169).filter(|&c| h[c] > 0.3).collect();
            o.sort_by(|&x, &y| h[y].total_cmp(&h[x]));
            let k: f32 = h.iter().sum();
            let list = if m.abs[a] == Abs::Fold { String::new() } else { o.iter().map(|&c| format!("{} {:.1}", class_name(c), h[c])).collect::<Vec<_>>().join(", ") };
            println!("  {:?}: {:.0}%, {k:.0} combos: {list}", m.act[a], 100.0 * k / sum.max(1e-6));
        }
        let Some(a) = a else { break };
        let i = nearest(&s, &m, a);
        (0..169).for_each(|c| reach[p][c] *= q[c][i]);
        s.apply(a);
    }
}

/// How far hands fall behind the weaker ones of their kind when it comes to entering the pot.
fn disorder(bp: &Blueprint, s: &State) -> f32 {
    let m = bp.menu(s);
    let f: Vec<f32> = (0..169).map(|c| bp.strategy(s, &m, c).map_or(0.0, |p| 1.0 - p[0])).collect();
    let (mut t, mut all) = (0.0, 0.0);
    for hi in 0..13 {
        for suited in [true, false] {
            let mut top = 0.0f32;
            // An ace makes straights with small cards, so its kickers have no clear order.
            for lo in (0..hi).filter(|_| hi < 12) {
                let c = class_of(hi, lo, suited);
                let w = class_combos(c) as f32;
                t += w * (top - f[c]).max(0.0);
                all += w;
                top = top.max(f[c]);
            }
        }
    }
    t / all * 100.0
}

fn crowds(bp: &Blueprint, n: usize, deals: usize) {
    let bk = (deals > 0).then(|| Buckets::load_or_build(&Path::new(env!("CARGO_MANIFEST_DIR")).join("data/cache")));
    let mut lines = vec![("one caller".to_string(), 1, 1), ("no caller".to_string(), 1, 0)];
    lines.extend((2..n - 2).map(|k| (format!("{k} callers"), 1, k)));
    lines.extend((1..n - 1).map(|k| (format!("{k} limpers"), 0, k)));
    for (name, raise, k) in lines {
        // Whoever comes in sits as late as possible, then the player next to act, with the blinds
        // folding, and the big blind.
        let mut out = vec![];
        for last in [n - 1, n] {
            let mut v = vec![];
            let mut latest = None;
            for skip in 0..n - 2 {
                let mut s = State::new(&vec![100 * BB; n]);
                let mut b = vec![];
                let mut go = |s: &mut State, x| { b.push((*s, x)); s.apply(x); };
                let mut left = k + raise;
                (0..skip).for_each(|_| go(&mut s, Action::Fold));
                if raise == 1 { let m = bp.menu(&s); go(&mut s, m.act[(0..m.n).find(|&a| m.abs[a] == Abs::Small).unwrap()]); left -= 1; }
                while left > 0 && s.to_act as usize >= 2 && s.street == 0 { go(&mut s, Action::Call); left -= 1; }
                if left > 0 || s.to_act < 2 && last == n - 1 { continue; }
                if last == n { while s.to_act != 1 && !s.done { go(&mut s, Action::Fold); } if s.to_call() == 0 { continue; } }
                v.push(disorder(bp, &s));
                latest = Some((s, b));
            }
            if v.is_empty() { continue; }
            let lost = bk.as_ref().zip(latest).map_or(String::new(), |(bk, (s, b))| Table { bk, bp, missing: AtomicUsize::new(0), sticky: sticky() }.lost(&s, &b, deals));
            out.push(format!("{:.1}{lost}", v.iter().sum::<f32>() / v.len() as f32));
        }
        println!("{name}: {}", out.join(" next to act, ") + if raise == 1 { " big blind" } else { "" });
    }
}

/// What ordinary limpers do when somebody raises them and everyone in between folds.
fn raised(bp: &Blueprint, n: usize, stack: i32) {
    for first in 2..n {
        for by in (first + 1..n).chain([0, 1]) {
            let mut s = State::new(&vec![stack * BB; n]);
            while s.to_act as usize != by {
                s.apply(if s.to_act as usize == first { Action::Call } else { Action::Fold });
            }
            let m = bp.menu(&s);
            let Some(a) = (0..m.n).find(|&a| m.abs[a] == Abs::Small) else { continue };
            s.apply(m.act[a]);
            while s.to_act as usize != first { s.apply(Action::Fold); }
            let q = bp.menu(&s);
            let mut t = [0.0; 4];
            for c in 0..169 {
                let w = class_combos(c) as f64 * limper(c) as f64;
                let Some(p) = bp.strategy(&s, &q, c) else { continue };
                t[3] += w;
                (0..q.n).for_each(|a| t[match q.abs[a] { Abs::Fold => 0, Abs::Call => 1, _ => 2 }] += w * p[a] as f64);
            }
            println!("{} limps, {} raises to {}: folds {:.0}% calls {:.0}% raises {:.0}%", position(n, first), position(n, by), s.cur_bet as f32 / BB as f32, t[0] / t[3] * 100.0, t[1] / t[3] * 100.0, t[2] / t[3] * 100.0);
        }
    }
}

fn limpers(bp: &Blueprint, n: usize, deals: usize, stack: i32, most: usize) {
    let bk = Buckets::load_or_build(&Path::new(env!("CARGO_MANIFEST_DIR")).join("data/cache"));
    let table = Table { bk: &bk, bp, missing: AtomicUsize::new(0), sticky: sticky() };
    for k in 1..=(n - 3).min(most) {
        for first in 2..n {
            // The limpers sit next to each other, and everyone up to us folds.
            let mut s = State::new(&vec![stack * BB; n]);
            let mut b = vec![];
            let go = |s: &mut State, b: &mut Vec<_>, x| { b.push((*s, x)); s.apply(x); };
            (2..first).for_each(|_| go(&mut s, &mut b, Action::Fold));
            if first + k > n { continue; }
            (0..k).for_each(|_| go(&mut s, &mut b, Action::Call));
            loop {
                let hero = s.to_act as usize;
                let m = bp.menu(&s);
                let free = s.to_call() == 0;
                let (mut rate, mut loss, mut var, mut earns, mut good) = ([0.0; 3], 0.0, 0.0, 0.0, 0.0);
                for c in 0..169 {
                    let w = class_combos(c) as f64 / NC as f64;
                    let Some(q) = bp.strategy(&s, &m, c) else { continue };
                    // Fold or check, limp, raise.
                    let kind = |a: usize| match m.abs[a] { Abs::Fold => 0, Abs::Call => 1, _ => 2 };
                    (0..m.n).for_each(|a| rate[kind(a)] += w * q[a] as f64);
                    if deals == 0 { continue; }
                    let v = |seed: u64| (0..m.n).map(|a| if m.abs[a] == Abs::Fold { (0.0, 0.0) } else { table.worth_of(&s, &b, c, deals, seed + c as u64, Some(a)) }).collect::<Vec<_>>();
                    let (x, y) = (v(0), v(1000));
                    let lost = |x: &[(f64, f64)], y: &[(f64, f64)]| {
                        let best = (0..m.n).max_by(|&a, &b| x[a].0.total_cmp(&x[b].0)).unwrap();
                        y[best].0 - (0..m.n).map(|a| q[a] as f64 * y[a].0).sum::<f64>()
                    };
                    loss += w * (lost(&x, &y) + lost(&y, &x)) / 2.0;
                    earns += w * (0..m.n).map(|a| q[a] as f64 * (x[a].0 + y[a].0) / 2.0).sum::<f64>();
                    let best = (0..m.n).max_by(|&a, &b| (x[a].0 + y[a].0).total_cmp(&(x[b].0 + y[b].0))).unwrap();
                    good += if kind(best) == 2 { w } else { 0.0 };
                    var += w * w * (0..m.n).map(|a| x[a].1.powi(2)).sum::<f64>();
                }
                println!(
                    "{k} from {:<4} {:<4} raises {:>4.1}% {} {:>4.1}% loses {loss:.3} ± {:.3} earns {earns:+.3}, {:.0}% of hands do best to raise",
                    position(n, first), position(n, hero), rate[2] * 100.0, if free { "checks" } else { "limps" }, rate[1] * 100.0, var.sqrt(), good * 100.0
                );
                if hero == 1 { break; }
                go(&mut s, &mut b, Action::Fold);
            }
        }
    }
}

fn choice(bp: &Blueprint, n: usize, text: &str, deals: usize, only: &str, stack: i32) {
    let only = if only == "all" { "" } else { only };
    let bk = Buckets::load_or_build(&Path::new(env!("CARGO_MANIFEST_DIR")).join("data/cache"));
    let table = Table { bk: &bk, bp, missing: AtomicUsize::new(0), sticky: sticky() };
    let mut s = State::new(&vec![stack * BB; n]);
    let mut b = vec![];
    for t in text.split_whitespace() {
        let a = s.legalize(match t { "f" => Action::Fold, "c" => Action::Call, "a" => Action::RaiseTo(s.max_to()), t => Action::RaiseTo((t[1..].parse::<f32>().unwrap() * BB as f32) as i32) });
        b.push((s, a));
        s.apply(a);
    }
    let me = s.to_act;
    let m = bp.menu(&s);
    println!("{} after {text}: {:?}", position(n, me as usize), &m.act[..m.n]);
    let (mut lost, mut all) = (0.0, 0.0);
    for c in 0..169 {
        if !only.is_empty() && !only.split(',').any(|x| x == class_name(c)) { continue; }
        // How often we hold it here.
        let held: f64 = b.iter().filter(|x| x.0.to_act == me).map(|(s, a)| { let m = bp.menu_for(s, *a); bp.strategy(s, &m, c).map_or(0.0, |q| q[nearest(s, &m, *a)] as f64) }).product();
        if only.is_empty() && held < 0.02 { continue; }
        let Some(q) = bp.strategy(&s, &m, c) else { println!("{} no strategy", class_name(c)); continue };
        let value = |seed: usize| (0..m.n).map(|a| if m.abs[a] == Abs::Fold { (0.0, 0.0) } else { table.worth_of(&s, &b, c, deals / 2, (seed + c + 1000 * a) as u64, Some(a)) }).collect::<Vec<_>>();
        let (x, y) = (value(0), value(500_000));
        // One half says which way is best, the other what it is worth, or noise would look like a loss.
        let gap = |x: &[(f64, f64)], y: &[(f64, f64)]| {
            let best = (0..m.n).max_by(|&a, &b| x[a].0.total_cmp(&x[b].0)).unwrap();
            y[best].0 - (0..m.n).map(|a| q[a] as f64 * y[a].0).sum::<f64>()
        };
        let loss = (gap(&x, &y) + gap(&y, &x)) / 2.0;
        let v: Vec<(f64, f64)> = x.iter().zip(&y).map(|(x, y)| ((x.0 + y.0) / 2.0, (x.1.powi(2) + y.1.powi(2)).sqrt() / 2.0)).collect();
        let w = held * class_combos(c) as f64;
        lost += w * loss;
        all += w;
        println!("{} held {:.0}%: {} loses {:.2}", class_name(c), held * 100.0, (0..m.n).map(|a| format!("{:.0}% {:+.2}±{:.2}", q[a] * 100.0, v[a].0, v[a].1)).collect::<Vec<_>>().join(" | "), loss);
    }
    println!("loses {:.3} bb per decision", lost / all.max(1e-9));
}

fn opens(bp: &Blueprint, n: usize, deals: usize) {
    let bk = Buckets::load_or_build(&Path::new(env!("CARGO_MANIFEST_DIR")).join("data/cache"));
    let table = Table { bk: &bk, bp, missing: AtomicUsize::new(0), sticky: sticky() };
    let mut s = State::new(&vec![100 * BB; n]);
    let mut b = vec![];
    let pairs = pairs();
    while s.to_act > 1 {
        let m = bp.menu(&s);
        let up = (0..m.n).find(|&a| m.abs[a] == Abs::Small).unwrap();
        let f: Vec<f64> = (0..169).map(|c| bp.strategy(&s, &m, c).map_or(0.0, |q| q[up] as f64)).collect();
        // Only hands that are neither always folded nor surrounded by the same choice need a look.
        let near = |c: usize| pairs.iter().any(|&(x, y)| (x == c || y == c) && (f[x] - f[y]).abs() > 0.1) || f[c] > 0.02 && f[c] < 0.98;
        let v: Vec<Option<(f64, f64)>> = (0..169).map(|c| near(c).then(|| table.worth_of(&s, &b, c, deals, c as u64, Some(up)))).collect();
        let show = |c: usize| format!("{} {:.0}% {}", class_name(c), f[c] * 100.0, v[c].map_or("".into(), |(g, e)| format!("{g:+.3}±{e:.3}")));
        let all: f64 = (0..169).map(|c| class_combos(c) as f64 * f[c]).sum::<f64>() / NC as f64;
        let mut lost = 0.0;
        let mut wrong = vec![];
        for c in 0..169 {
            let Some((g, e)) = v[c] else { continue };
            let l = if g > 0.0 { (1.0 - f[c]) * g } else { -f[c] * g };
            if g.abs() > 2.0 * e && l > 0.01 { wrong.push((l, show(c))); lost += l * class_combos(c) as f64 / NC as f64; }
        }
        wrong.sort_by(|a, b| b.0.total_cmp(&a.0));
        println!("{} opens {:.1}%; clear mistakes cost {:.2} bb/100 of its deals", position(n, s.to_act as usize), all * 100.0, lost * 100.0);
        println!("  clearly the wrong way: {}", wrong.iter().map(|x| x.1.clone()).collect::<Vec<_>>().join(", "));
        println!("  out of order: {}", pairs.iter().filter(|&&(x, y)| f[y] > f[x] + 0.2).map(|&(x, y)| format!("{} below {}", show(x), show(y))).collect::<Vec<_>>().join("; "));
        b.push((s, Action::Fold));
        s.apply(Action::Fold);
    }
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

struct Table<'a> { bk: &'a Buckets, bp: &'a Blueprint, missing: AtomicUsize, sticky: bool }

/// With STICKY=1 in the environment, whoever limped plays a raise like most people do: they let go
/// of the weakest three limps in ten, raise again with what the file does, and call with the rest.
fn sticky() -> bool { std::env::var("STICKY").is_ok_and(|x| x == "1") }

/// Of the hands that ordinary players limp, the share ranked below this one.
fn below(class: usize) -> f64 {
    static T: std::sync::LazyLock<Vec<f64>> = std::sync::LazyLock::new(|| {
        let w = |c: usize| class_combos(c) as f64 * limper(c) as f64;
        let all: f64 = (0..169).map(w).sum();
        (0..169).map(|c| (0..169).filter(|&x| PERCENTILE[x] < PERCENTILE[c]).map(w).sum::<f64>() / all).collect()
    });
    T[class]
}

impl Table<'_> {
    fn pick(&self, s: &State, bucket: usize, r: &mut Rng) -> Action {
        let m = self.bp.menu(s);
        if m.n == 1 { return m.act[0]; }
        let Some(p) = self.bp.strategy(s, &m, bucket) else {
            self.missing.fetch_add(1, Relaxed);
            return m.act[0];
        };
        let a = r.pick(&p[..m.n]);
        if self.sticky && s.street == 0 && s.raises == 1 && s.pf_role[s.to_act as usize] == PF_LIMP && matches!(m.abs[a], Abs::Fold | Abs::Call) {
            return if below(bucket) < 0.3 { Action::Fold } else { Action::Call };
        }
        m.act[a]
    }

    /// What folding or coming in at the file's rates loses against the better of the two, over all
    /// hands. One half of the deals says which is better and the other what it is worth, so that
    /// noise does not count as a loss.
    fn lost(&self, spot: &State, before: &[(State, Action)], deals: usize) -> String {
        let m = self.bp.menu(spot);
        let (mut sum, mut var, mut all) = (0.0, 0.0, 0.0);
        let mut worst = vec![];
        for c in 0..169 {
            let Some(q) = self.bp.strategy(spot, &m, c) else { continue };
            let enter = 1.0 - q[0] as f64;
            let w = class_combos(c) as f64;
            let [a, b] = [0, 1000].map(|k| self.worth(spot, before, c, deals, c as u64 + k));
            let loss = |sign: f64, g: f64| (if sign > 0.0 { 1.0 - enter } else { -enter }) * g;
            let l = (loss(a.0, b.0) + loss(b.0, a.0)) / 2.0;
            sum += w * l;
            var += (w * (a.1.powi(2) + b.1.powi(2)).sqrt() / 2.0).powi(2);
            all += w;
            worst.push((w * l, format!("{} {:.0}% {:+.2}", class_name(c), enter * 100.0, (a.0 + b.0) / 2.0)));
        }
        worst.sort_by(|x, y| y.0.total_cmp(&x.0));
        let worst: Vec<_> = worst.into_iter().take(6).map(|x| x.1).collect();
        let none = self.missing.load(Relaxed) as f64 / (2 * 169 * deals) as f64;
        format!(" (loses {:.3}, noise at most {:.3}, {:.1}% of deals reach a spot without a strategy; {})", sum / all, var.sqrt() / all, none * 100.0, worst.join(", "))
    }

    /// Gain in bb of entering the pot over folding, with its standard error.
    fn worth(&self, spot: &State, before: &[(State, Action)], class: usize, deals: usize, seed: u64) -> (f64, f64) {
        self.worth_of(spot, before, class, deals, seed, None)
    }

    /// The same for one way in, or the usual one.
    fn worth_of(&self, spot: &State, before: &[(State, Action)], class: usize, deals: usize, seed: u64, way: Option<usize>) -> (f64, f64) {
        let jobs = 16;
        let hands: Vec<(u8, u8)> = (0..NC).filter(|&c| CLASS[c] as usize == class).map(|c| COMBOS[c]).collect();
        let me = spot.to_act as usize;
        let n = spot.n as usize;
        let m = self.bp.menu(spot);
        let blue = self.bp.strategy(spot, &m, class).unwrap();
        let ghost = phantom(spot, &m);
        // The usual way in, or a raise when the hand always folds.
        let way = way.unwrap_or_else(|| (0..m.n).filter(|&a| m.abs[a] != Abs::Fold && Some(a) != ghost).max_by(|&a, &b| (blue[a], a).partial_cmp(&(blue[b], b)).unwrap()).unwrap());
        // Running totals over the hands each player still holds after what they did.
        let held: Vec<Vec<f32>> = (0..n).map(|p| {
            let mut w = vec![1.0f32; 169];
            for (s, x) in before.iter().filter(|(s, _)| s.to_act as usize == p) {
                if s.raises == 0 && p > 1 && *x == Action::Call {
                    (0..169).for_each(|c| w[c] *= limper(c));
                    continue;
                }
                let m = self.bp.menu_for(s, *x);
                let i = nearest(s, &m, *x);
                for c in 0..169 { w[c] *= self.bp.strategy(s, &m, c).map_or(1.0, |q| q[i]); }
            }
            (0..NC).scan(0.0, |t, k| { *t += w[CLASS[k] as usize]; Some(*t) }).collect()
        }).collect();
        let t: Vec<[f64; 3]> = (0..jobs).into_par_iter().map(|j| {
            let mut r = Rng::new(seed ^ (j as u64) << 32);
            let mut t = [0.0; 3];
            while t[0] < (deals / jobs) as f64 {
                let (a, b) = hands[r.below(hands.len())];
                // Draw everybody's hand from their range, again from the start when two share a card.
                let mut hands = vec![(a, b); n];
                let mut used = bit(a) | bit(b);
                let ok = (0..n).filter(|&p| p != me).all(|p| {
                    let x = r.f32() * held[p][NC - 1];
                    hands[p] = COMBOS[held[p].partition_point(|&t| t <= x).min(NC - 1)];
                    let h = bit(hands[p].0) | bit(hands[p].1);
                    let free = used & h == 0;
                    used |= h;
                    free
                });
                if !ok { continue; }
                let hole = |p: usize| hands[p];
                let class = |p: usize| CLASS[combo(hole(p).0, hole(p).1)] as usize;
                let mut deck: Vec<u8> = (0..52).filter(|&c| used & bit(c) == 0).collect();
                r.partial_shuffle(&mut deck, 5);
                let bd = &deck[..5];
                let rows = [3, 4, 5].map(|k| self.bk.row(&bd[..k]));
                let mut s = *spot;
                s.see(bd);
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
    if a.get(2).is_some_and(|x| x == "line") {
        return line(&bp, n, &a[3]);
    }
    if a.get(2).is_some_and(|x| x == "choice") {
        return choice(&bp, n, &a[3], a.get(4).map_or(20_000, |x| x.parse().unwrap()), a.get(5).map_or("", |x| x), a.get(6).map_or(100, |x| x.parse().unwrap()));
    }
    if a.get(2).is_some_and(|x| x == "opens") {
        return opens(&bp, n, a.get(3).map_or(100_000, |x| x.parse().unwrap()));
    }
    if a.get(2).is_some_and(|x| x == "limpers") {
        return limpers(&bp, n, a.get(3).map_or(0, |x| x.parse().unwrap()), a.get(4).map_or(100, |x| x.parse().unwrap()), a.get(5).map_or(4, |x| x.parse().unwrap()));
    }
    if a.get(2).is_some_and(|x| x == "raised") {
        return raised(&bp, n, a.get(3).map_or(100, |x| x.parse().unwrap()));
    }
    if a.get(2).is_some_and(|x| x == "crowds") {
        return crowds(&bp, n, a.get(3).map_or(0, |x| x.parse().unwrap()));
    }
    let deals: usize = a.get(2).map_or(0, |x| x.parse().unwrap());
    let bk = Buckets::load_or_build(&Path::new(env!("CARGO_MANIFEST_DIR")).join("data/cache"));
    let table = Table { bk: &bk, bp: &bp, missing: AtomicUsize::new(0), sticky: sticky() };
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
    // The big blind with a caller in between.
    for i in 0..order.len().saturating_sub(1) {
        for j in i + 1..order.len() {
            let mut s = State::new(&vec![100 * BB; n]);
            let mut b = vec![];
            for k in 0..order.len() {
                let m = bp.menu(&s);
                let x = if k == i { m.act[(0..m.n).find(|&a| m.abs[a] == Abs::Small).unwrap()] } else if k == j { Action::Call } else { Action::Fold };
                b.push((s, x));
                s.apply(x);
            }
            spots.push((format!("BB against {} and {}", position(n, order[i]), position(n, order[j])), s, b));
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
    let (u, l) = unknown(&bp, n);
    println!("no strategy at {:.3}% of decisions with odd sizes: {l}", u * 100.0);
    println!("total: {bad} out of order; {checked} hands next to a jump played out, {tossups} pure but a toss-up, {wrong} clearly wrong");
}
