//! Is calling or shoving right against a 4-bet? Values the big blind's two answers for each hand,
//! once with the blueprint playing the later streets and once with exact flop solutions.
//!
//!   fourbet BLUEPRINT "f f f r2.5 f r12.5 r27.5" FLOPS ROUNDS SECONDS_PER_FLOP
//!
//! With ROUNDS above 1 the big blind's calling and shoving ranges, and the 4-bettor's calls of a
//! shove, then move towards what pays, to see where they settle. The 4-betting range stays put.

use pokey_bot::{blueprint::Blueprint, buckets::*, cards::*, eval::{bit, eval, mask}, game::*, rng::Rng, solver::*, abstraction::*};
use rayon::prelude::*;
use std::{path::Path, time::Duration};

const RAKE: Rake = Rake::MICRO;

fn main() {
    let a: Vec<String> = std::env::args().skip(1).collect();
    let bp = Blueprint::load(Path::new(&a[0])).expect("blueprint");
    let bk = Buckets::load_or_build(&Path::new(env!("CARGO_MANIFEST_DIR")).join("data/cache"));
    let (flops, rounds, secs): (usize, usize, f32) = (a[2].parse().unwrap(), a[3].parse().unwrap(), a[4].parse().unwrap());
    let line: Vec<&str> = a[1].split_whitespace().collect();
    let n = if line[0] == "f" { 6 } else { 2 };
    let mut s = State::new(&vec![100 * BB; n]);
    let mut reach = vec![vec![1.0f32; NC]; n];
    for t in &line {
        let x = s.legalize(match *t { "f" => Action::Fold, "c" => Action::Call, t => Action::RaiseTo((t[1..].parse::<f32>().unwrap() * BB as f32) as i32) });
        let m = bp.menu_for(&s, x);
        let i = nearest(&s, &m, x);
        let p = s.to_act as usize;
        for c in 0..NC {
            reach[p][c] *= bp.strategy(&s, &m, CLASS[c] as usize).map_or(0.0, |q| q[i]);
        }
        s.apply(x);
    }
    let me = s.to_act as usize;
    let foe = s.pf_agg as usize;
    let m = bp.menu(&s);
    let find = |x: Abs| (0..m.n).find(|&i| m.abs[i] == x).unwrap();
    let (call, shove) = (find(Abs::Call), find(Abs::AllIn));
    let mine: Vec<usize> = (0..NC).filter(|&c| reach[me][c] > 0.02).collect();
    let theirs: Vec<usize> = (0..NC).filter(|&c| reach[foe][c] > 0.02).collect();
    let bb = BB as f32;
    let cost = s.to_call() as f32 / bb;
    let pot = s.pot() as f32 / bb + cost;
    let behind = (s.max_to() as f32) / bb - s.cur_bet as f32 / bb;
    println!("{} combos face {} combos; call {cost} into {pot}, {behind} behind", mine.iter().map(|&c| reach[me][c]).sum::<f32>().round(), theirs.iter().map(|&c| reach[foe][c]).sum::<f32>().round());

    // Pot share of every hand against every other, over random boards.
    let free = |x: usize, y: usize| (bit(COMBOS[x].0) | bit(COMBOS[x].1)) & (bit(COMBOS[y].0) | bit(COMBOS[y].1)) == 0;
    let parts: Vec<Vec<[f32; 2]>> = (0..32u64).into_par_iter().map(|j| {
        let mut r = Rng::new(77 + j);
        let mut w = vec![[0.0f32; 2]; mine.len() * theirs.len()];
        let mut deck: Vec<u8> = (0..52).collect();
        for _ in 0..1500 {
            r.partial_shuffle(&mut deck, 5);
            let b = mask(&deck[..5]);
            let v = |c: usize| { let k = bit(COMBOS[c].0) | bit(COMBOS[c].1); if k & b != 0 { 0 } else { eval(k | b) } };
            let o: Vec<u32> = theirs.iter().map(|&c| v(c)).collect();
            for (i, &c) in mine.iter().enumerate() {
                let x = v(c);
                if x == 0 { continue; }
                for (k, &y) in o.iter().enumerate() {
                    if y > 0 { let e = &mut w[i * theirs.len() + k]; e[1] += 1.0; e[0] += if x > y { 1.0 } else if x == y { 0.5 } else { 0.0 }; }
                }
            }
        }
        w
    }).collect();
    let eq = |i: usize, k: usize| { let (a, b) = parts.iter().map(|p| p[i * theirs.len() + k]).fold((0.0, 0.0), |t, e| (t.0 + e[0], t.1 + e[1])); a / b.max(1.0) };
    let eq: Vec<f32> = (0..mine.len()).flat_map(|i| (0..theirs.len()).map(move |k| (i, k))).map(|(i, k)| eq(i, k)).collect();
    let share = |i: usize, w: &dyn Fn(usize) -> f32| { let (mut t, mut d) = (0.0, 0.0); for (k, &y) in theirs.iter().enumerate() { if free(mine[i], y) { t += w(k) * eq[i * theirs.len() + k]; d += w(k); } } (t / d.max(1e-9), d) };

    // Starting point: the blueprint's own answers, and its reply to a shove.
    let of = |c: usize, x: usize| bp.strategy(&s, &m, CLASS[c] as usize).map_or(0.0, |q| q[x]);
    let mut f: Vec<[f32; 2]> = mine.iter().map(|&c| [of(c, call), of(c, shove)]).collect();
    let mut t = s;
    t.apply(m.act[shove]);
    let tm = bp.menu(&t);
    let mut snap: Vec<f32> = theirs.iter().map(|&c| bp.strategy(&t, &tm, CLASS[c] as usize).map_or(0.0, |q| q[1])).collect();
    let final_pot = 2.0 * (behind + (pot + 0.0) / 2.0);
    let shoved = |i: usize, snap: &[f32]| {
        let w = |k: usize| reach[foe][theirs[k]];
        let (_, all) = share(i, &w);
        let (e, called) = share(i, &|k| w(k) * snap[k]);
        let c = called / all;
        (1.0 - c) * (pot - cost) + c * (e * (final_pot - RAKE.of(final_pot * bb) / bb) - cost - behind)
    };

    // The call, with the blueprint playing on.
    let mut u = s;
    u.apply(m.act[call]);
    let names = ["AA", "KK", "QQ", "JJ", "TT", "99", "AKs", "AKo", "AQs", "AQo", "AJs", "KQs", "A5s"];
    let blue = |class: &str| {
        let own: Vec<usize> = mine.iter().copied().filter(|&c| class_name(CLASS[c] as usize) == class).collect();
        let v: Vec<[f64; 3]> = (0..32u64).into_par_iter().map(|j| {
            let mut r = Rng::new(j ^ 991);
            let mut o = [0.0; 3];
            let w: Vec<f32> = theirs.iter().map(|&c| reach[foe][c]).collect();
            let sum: f32 = w.iter().sum();
            for _ in 0..12_000 {
                let c = own[r.below(own.len())];
                let mut x = r.f32() * sum;
                let y = theirs[w.iter().position(|w| { x -= w; x <= 0.0 }).unwrap_or(0)];
                if !free(c, y) { continue; }
                let used = bit(COMBOS[c].0) | bit(COMBOS[c].1) | bit(COMBOS[y].0) | bit(COMBOS[y].1);
                let mut deck: Vec<u8> = (0..52).filter(|&k| used & bit(k) == 0).collect();
                r.partial_shuffle(&mut deck, 5);
                let rows = [3, 4, 5].map(|k| bk.row(&deck[..k]));
                let mut q = u;
                q.see(&deck[..5]);
                while !q.done {
                    let h = COMBOS[if q.to_act as usize == me { c } else { y }];
                    let m = bp.menu(&q);
                    let a = if m.n == 1 { 0 } else { bp.strategy(&q, &m, rows[q.street as usize - 1].get(h.0, h.1)).map_or(0, |p| r.pick(&p[..m.n])) };
                    q.apply(m.act[a]);
                }
                let v = if !q.is_live(me) { -(q.total[me] as f32) } else {
                    let mut st = vec![0; n];
                    for (p, c) in [(me, c), (foe, y)] { st[p] = eval(mask(&deck[..5]) | bit(COMBOS[c].0) | bit(COMBOS[c].1)); }
                    q.payoffs(&st, RAKE)[me]
                };
                let v = ((v + s.total[me] as f32) / bb) as f64;
                o = [o[0] + 1.0, o[1] + v, o[2] + v * v];
            }
            o
        }).collect();
        let t = v.iter().fold([0.0; 3], |a, b| [a[0] + b[0], a[1] + b[1], a[2] + b[2]]);
        (t[1] / t[0], ((t[2] / t[0] - (t[1] / t[0]).powi(2)) / t[0]).sqrt())
    };
    let blues: Vec<Option<(f64, f64)>> = names.iter().map(|x| mine.iter().any(|&c| class_name(CLASS[c] as usize) == *x).then(|| blue(x))).collect();

    // The call, solved. The same random flops each round; the luck of the flops is taken out by
    // comparing with the pot share of the hand, whose average over all flops is known.
    let mut r = Rng::new(5);
    let boards: Vec<Vec<u8>> = (0..flops).map(|_| { let mut d: Vec<u8> = (0..52).collect(); r.partial_shuffle(&mut d, 3); d[..3].to_vec() }).collect();
    let sizes = Sizes { bet: [vec![0.25, 0.6], vec![0.6], vec![0.75]], raise: [vec![], vec![], vec![]], allin_spr: 2.3, max_raises: 2 };
    for round in 0..rounds {
        let mut range = vec![0.0f32; NC];
        mine.iter().zip(&f).for_each(|(&c, f)| range[c] = (reach[me][c] * f[0]).max(0.03 * reach[me][c]));
        let mut vil = vec![0.0f32; NC];
        theirs.iter().for_each(|&c| vil[c] = reach[foe][c]);
        let mut rows: Vec<Vec<[f32; 4]>> = vec![vec![]; mine.len()]; // weight, value, share, exploitability
        let mut worst = 0.0f32;
        for b in &boards {
            let spot = Spot { board: b.clone(), pot: (pot * bb) as i32, stacks: [(behind * bb) as i32; 2], bets: [0; 2], to_act: 0, raises: 0, ranges: [range.clone(), vil.clone()], rake: RAKE };
            let mut sol = Solver::new(spot, &sizes, &[]).unwrap();
            worst = worst.max(sol.solve(400, Duration::from_secs_f32(secs), 0.004));
            let st = sol.range_strategy(&[]);
            let dead = mask(b);
            let live: Vec<(usize, f32)> = theirs.iter().filter(|&&y| dead & (bit(COMBOS[y].0) | bit(COMBOS[y].1)) == 0).map(|&y| (y, vil[y])).collect();
            // Pot share on this flop from random turns and rivers.
            let mut rr = Rng::new(9);
            let runs: Vec<u64> = (0..150).map(|_| loop { let (x, y) = (rr.below(52) as u8, rr.below(52) as u8); if x != y && dead & (bit(x) | bit(y)) == 0 { break dead | bit(x) | bit(y); } }).collect();
            let val = |c: usize, b: u64| { let k = bit(COMBOS[c].0) | bit(COMBOS[c].1); if k & b != 0 { 0 } else { eval(k | b) } };
            let opp: Vec<Vec<u32>> = live.iter().map(|&(y, _)| runs.iter().map(|&b| val(y, b)).collect()).collect();
            for ((c, v), (_, _, q)) in sol.action_values().into_iter().zip(st) {
                let i = mine.iter().position(|&x| x == c).unwrap();
                let ev: f32 = v.iter().zip(&q).map(|(v, q)| v * q).sum::<f32>() / bb;
                let own: Vec<u32> = runs.iter().map(|&b| val(c, b)).collect();
                let (mut e, mut d, mut w) = (0.0, 0.0, 0.0);
                for ((y, p), o) in live.iter().zip(&opp) {
                    if !free(c, *y) { continue; }
                    w += p;
                    for (x, o) in own.iter().zip(o) {
                        if *x > 0 && *o > 0 { d += p; e += p * if x > o { 1.0 } else if x == o { 0.5 } else { 0.0 }; }
                    }
                }
                rows[i].push([w, ev, e / d, 0.0]);
            }
        }
        let called: Vec<(f32, f32)> = (0..mine.len()).map(|i| {
            let true_share = share(i, &|k| reach[foe][theirs[k]]).0;
            // Pool the hand's class, so that suits do not each get their own noise.
            let o: Vec<[f32; 4]> = (0..mine.len()).filter(|&j| CLASS[mine[j]] == CLASS[mine[i]]).flat_map(|j| rows[j].iter().copied()).collect();
            if o.is_empty() {
                return (-cost, 0.0); // too rare to have been solved
            }
            let w: f32 = o.iter().map(|x| x[0]).sum();
            let (mv, me) = (o.iter().map(|x| x[0] * x[1]).sum::<f32>() / w, o.iter().map(|x| x[0] * x[2]).sum::<f32>() / w);
            let cov: f32 = o.iter().map(|x| x[0] * (x[1] - mv) * (x[2] - me)).sum::<f32>() / o.iter().map(|x| x[0] * (x[2] - me).powi(2)).sum::<f32>().max(1e-9);
            let res = (o.iter().map(|x| x[0] * (x[1] - mv - cov * (x[2] - me)).powi(2)).sum::<f32>() / w / (flops as f32).min(o.len() as f32)).sqrt();
            (mv + cov * (true_share - me) - cost, res)
        }).collect();
        let jam: Vec<f32> = (0..mine.len()).map(|i| shoved(i, &snap)).collect();
        println!("round {round}: solved to {:.2}% of the pot at worst. Values in bb over folding", worst * 100.0);
        for (x, b) in names.iter().zip(&blues) {
            let ix: Vec<usize> = (0..mine.len()).filter(|&i| class_name(CLASS[mine[i]] as usize) == *x).collect();
            if ix.is_empty() { continue; }
            let av = |v: &dyn Fn(usize) -> f32| ix.iter().map(|&i| v(i)).sum::<f32>() / ix.len() as f32;
            let b = b.unwrap();
            println!("  {x:<4} call {:>6.2} ±{:.2} (blueprint play {:>6.2} ±{:.2}); shove {:>6.2}; now calls {:>3.0}% shoves {:>3.0}%",
                av(&|i| called[i].0), 2.0 * av(&|i| called[i].1), b.0, 2.0 * b.1, av(&|i| jam[i]), 100.0 * av(&|i| f[i][0]), 100.0 * av(&|i| f[i][1]));
        }
        let tot = |k: usize| mine.iter().zip(&f).map(|(&c, f)| reach[me][c] * f[k]).sum::<f32>() / mine.iter().map(|&c| reach[me][c]).sum::<f32>() * 100.0;
        println!("  whole range: calls {:.0}%, shoves {:.0}%", tot(0), tot(1));
        // A step towards what pays: soft best answers, averaged in.
        let step = 1.0 / (round as f32 + 2.0);
        for i in 0..mine.len() {
            let v = [called[i].0, jam[i], 0.0].map(|v| (v / 0.4).clamp(-60.0, 200.0));
            let top = v.iter().copied().fold(f32::MIN, f32::max);
            let e = v.map(|v| (v - top).exp());
            let z: f32 = e.iter().sum();
            (0..2).for_each(|k| f[i][k] += step * (e[k] / z - f[i][k]));
        }
        for k in 0..theirs.len() {
            let (mut e, mut d) = (0.0, 0.0);
            for (i, &c) in mine.iter().enumerate() { if free(c, theirs[k]) { let w = reach[me][c] * f[i][1]; e += w * (1.0 - eq[i * theirs.len() + k]); d += w; } }
            let v = e / d.max(1e-9) * (final_pot - RAKE.of(final_pot * bb) / bb) - behind;
            snap[k] += step * (1.0 / (1.0 + (-v / 0.4).exp()) - snap[k]);
        }
    }
}
