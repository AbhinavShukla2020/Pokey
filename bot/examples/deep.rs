//! What each answer to a deep re-raise is worth, with the later streets solved exactly.
//!
//!   deep BLUEPRINT PLAYERS "f f f r2.5 f r12.5 r27.5" FLOPS ROUNDS [FLOPS_FIRST_ROUNDS] [STACK] [ANSWERS]
//!
//! Two players must be left, one of them to act. Both ranges come from the file. The call is valued
//! by solving a spread of flops drawn by how common they are, with the luck of the draw taken out by
//! the pot share of each hand; the shove by the file's own calls. That is round 0. With more rounds
//! the answers move towards what pays, and so do the calls of a shove, to see where they settle. The
//! range of the player who made the last raise stays. Loss: what the file's answers give up against
//! the best one, in bb each time the hand gets there.
//!
//! With ANSWERS, a file from `subpot`, those answers take the place of the steps: ROUNDS 1 values both.
//!
//! Set SAVE to a file to keep every solved flop there. The same command then carries on where it was
//! stopped; use a new file when anything about the run changes.
//!
//! The last lines set the file's own play of the call beside it: a gap there means that the
//! later streets were learned badly, or that they are played badly now.

use pokey_bot::{abstraction::*, blueprint::Blueprint, buckets::*, cards::*, eval::{bit, eval, mask}, game::*, rng::Rng, solver::*};
use rayon::prelude::*;
use std::{path::Path, time::Duration};

const RAKE: Rake = Rake::MICRO;

/// Flops with every suit pattern counted once, thinned to `n` so that each stands for an equal share
/// of all deals and neighbours in rank and suit are spread out.
fn flops(n: usize, seed: u64) -> Vec<Vec<u8>> {
    let mut all: std::collections::BTreeMap<(usize, usize, usize, usize, u64), (Vec<u8>, f64)> = Default::default();
    for a in 0..52u8 { for b in 0..a { for c in 0..b {
        let f = [a, b, c];
        let key = canon(&f).0;
        let suits = f.iter().map(|&x| suit(x)).collect::<std::collections::HashSet<_>>().len();
        let k = (rank(a), suits, rank(b), rank(c), key);
        all.entry(k).or_insert((f.to_vec(), 0.0)).1 += 1.0;
    } } }
    let step = 22100.0 / n as f64;
    let mut next = Rng::new(seed).f32() as f64 * step;
    let mut at = 0.0;
    let mut out = vec![];
    for (f, w) in all.into_values() {
        at += w;
        while next < at && out.len() < n { out.push(f.clone()); next += step; }
    }
    out
}

fn main() {
    let a: Vec<String> = std::env::args().skip(1).collect();
    let bp = Blueprint::load(Path::new(&a[0])).expect("blueprint");
    let bk = Buckets::load_or_build(&Path::new(env!("CARGO_MANIFEST_DIR")).join("data/cache"));
    let n: usize = a[1].parse().unwrap();
    let (full, rounds): (usize, usize) = (a[3].parse().unwrap(), a[4].parse().unwrap());
    let few: usize = a.get(5).map_or(full, |x| x.parse().unwrap());
    let deep: i32 = a.get(6).map_or(100, |x| x.parse().unwrap());
    let mut s = State::new(&vec![deep * BB; n]);
    let mut reach = vec![vec![1.0f32; NC]; n];
    for t in a[2].split_whitespace() {
        let x = s.legalize(match t { "f" => Action::Fold, "c" => Action::Call, t => Action::RaiseTo((t[1..].parse::<f32>().unwrap() * BB as f32).round() as i32) });
        let m = bp.menu_for(&s, x);
        let i = nearest(&s, &m, x);
        let p = s.to_act as usize;
        for c in 0..NC { reach[p][c] *= bp.strategy(&s, &m, CLASS[c] as usize).map_or(0.0, |q| q[i]); }
        s.apply(x);
    }
    let (me, foe) = (s.to_act as usize, s.pf_agg as usize);
    assert!(s.live() == 2 && s.street == 0, "two players before the flop");
    let m = bp.menu(&s);
    let find = |x: Abs| (0..m.n).find(|&i| m.abs[i] == x);
    let (call, shove) = (find(Abs::Call).unwrap(), find(Abs::AllIn).unwrap());
    let small = find(Abs::Small);
    let mine: Vec<usize> = (0..NC).filter(|&c| reach[me][c] > 0.02).collect();
    let theirs: Vec<usize> = (0..NC).filter(|&c| reach[foe][c] > 0.02).collect();
    let bb = BB as f32;
    let cost = s.to_call() as f32 / bb;
    let pot = s.pot() as f32 / bb + cost;
    let behind = (s.max_to() - s.cur_bet) as f32 / bb;
    // Seats run from the small blind, but heads-up the big blind is seat 0 and speaks first too.
    let side = (me > foe) as usize;
    println!("{} against {}: {:.0} combos face {:.0}; call {cost} for a pot of {pot} with {behind} behind", position(n, me), position(n, foe),
        mine.iter().map(|&c| reach[me][c]).sum::<f32>(), theirs.iter().map(|&c| reach[foe][c]).sum::<f32>());

    let cards = |x: usize| bit(COMBOS[x].0) | bit(COMBOS[x].1);
    let free = |x: usize, y: usize| cards(x) & cards(y) == 0;
    let val = |c: usize, b: u64| if cards(c) & b != 0 { 0 } else { eval(cards(c) | b) };
    // Pot share of every hand against every other, over random boards.
    let t = theirs.len();
    let parts: Vec<Vec<[f32; 2]>> = (0..16u64).into_par_iter().map(|j| {
        let mut r = Rng::new(77 + j);
        let mut w = vec![[0.0f32; 2]; mine.len() * t];
        let mut deck: Vec<u8> = (0..52).collect();
        for _ in 0..2500 {
            r.partial_shuffle(&mut deck, 5);
            let b = mask(&deck[..5]);
            let o: Vec<u32> = theirs.iter().map(|&c| val(c, b)).collect();
            for (i, &c) in mine.iter().enumerate() {
                let x = val(c, b);
                if x == 0 { continue; }
                for (k, &y) in o.iter().enumerate() {
                    if y > 0 { let e = &mut w[i * t + k]; e[1] += 1.0; e[0] += if x > y { 1.0 } else if x == y { 0.5 } else { 0.0 }; }
                }
            }
        }
        w
    }).collect();
    let eq: Vec<f32> = (0..mine.len() * t).map(|i| { let (a, b) = parts.iter().map(|p| p[i]).fold((0.0, 0.0), |t, e| (t.0 + e[0], t.1 + e[1])); a / b.max(1.0) }).collect();
    // Hands of a class count as one, so that suits do not each get their own noise.
    let share = |i: usize, w: &dyn Fn(usize) -> f32| {
        let (mut e, mut d) = (0.0, 0.0);
        for j in (0..mine.len()).filter(|&j| CLASS[mine[j]] == CLASS[mine[i]]) {
            for (k, &y) in theirs.iter().enumerate() { if free(mine[j], y) { e += w(k) * eq[j * t + k]; d += w(k); } }
        }
        (e / d.max(1e-9), d)
    };

    let of = |c: usize, x: Option<usize>| x.map_or(0.0, |x| bp.strategy(&s, &m, CLASS[c] as usize).map_or(0.0, |q| q[x]));
    // Call, and shove. A small raise so deep commits as well, so it counts as a shove.
    let file: Vec<[f32; 2]> = mine.iter().map(|&c| [of(c, Some(call)), of(c, Some(shove)) + of(c, small)]).collect();
    let mut f = file.clone();
    let mut u = s;
    u.apply(m.act[shove]);
    let um = bp.menu(&u);
    let mut snap: Vec<f32> = theirs.iter().map(|&c| bp.strategy(&u, &um, CLASS[c] as usize).map_or(0.0, |q| q[1])).collect();
    let final_pot = 2.0 * behind + pot;
    let win = final_pot - RAKE.of(final_pot * bb) / bb;
    let shoved = |i: usize, snap: &[f32]| {
        let w = |k: usize| reach[foe][theirs[k]];
        let (_, all) = share(i, &w);
        let (e, called) = share(i, &|k| w(k) * snap[k]);
        let c = called / all;
        (1.0 - c) * (pot - cost) + c * (e * win - cost - behind)
    };

    let weight = |c: usize| reach[me][mine[c]];
    let total: f32 = (0..mine.len()).map(weight).sum();
    let mut classes: Vec<(f32, u8)> = vec![];
    for (i, &c) in mine.iter().enumerate() {
        match classes.iter_mut().find(|x| x.1 == CLASS[c]) { Some(x) => x.0 += weight(i), None => classes.push((weight(i), CLASS[c])) }
    }
    classes.sort_by(|a, b| b.0.total_cmp(&a.0));
    let top = ["AA", "KK", "QQ", "JJ", "TT", "99", "AKs", "AKo", "AQs", "AQo"];
    let mut show: Vec<u8> = top.iter().filter_map(|x| classes.iter().find(|c| class_name(c.1 as usize) == *x).map(|c| c.1)).collect();
    show.extend(classes.iter().filter(|c| !top.contains(&class_name(c.1 as usize).as_str())).take(8).map(|c| c.1));

    let sizes = Sizes { bet: [vec![0.25, 0.6], vec![0.6], vec![0.75]], raise: [vec![], vec![], vec![]], allin_spr: 2.3, max_raises: 2 };
    let save = std::env::var("SAVE").ok();
    let mut done: std::collections::HashMap<(usize, usize), (f32, Vec<(usize, [f32; 3])>)> = Default::default();
    for l in save.iter().filter_map(|p| std::fs::read_to_string(p).ok()).flat_map(|t| t.lines().map(String::from).collect::<Vec<_>>()) {
        // A line cut short by a stop lacks its end mark.
        let Some(l) = l.strip_suffix(" .") else { continue };
        let x: Vec<f32> = l.split(' ').map(|x| x.parse().unwrap()).collect();
        done.insert((x[0] as usize, x[1] as usize), (x[2], x[3..].chunks(4).map(|c| (c[0] as usize, [c[1], c[2], c[3]])).collect()));
    }
    let log = save.map(|p| std::sync::Mutex::new(std::fs::OpenOptions::new().create(true).append(true).open(p).unwrap()));
    for round in 0..=rounds {
        let boards = flops(if round == 0 || round == rounds { full } else { few }, 5 + if round == rounds { 0 } else { round as u64 });
        let mut range = [vec![0.0f32; NC], vec![0.0f32; NC]];
        // Hands that never call are kept in at a small weight, to get a value too. Those that the file
        // folds and that nobody would think of calling with are left out to save time.
        let asked = |i: usize| f[i][0].max(file[i][0]) > 0.02 || file[i][1] > 0.02 || show.contains(&CLASS[mine[i]]);
        mine.iter().enumerate().filter(|x| asked(x.0)).for_each(|(i, &c)| range[side][c] = reach[me][c] * f[i][0].max(0.02));
        theirs.iter().for_each(|&c| range[1 - side][c] = reach[foe][c]);
        let t0 = std::time::Instant::now();
        let solved: Vec<(f32, Vec<(usize, [f32; 3])>)> = boards.par_iter().enumerate().map(|(at, b)| {
            if let Some(x) = done.get(&(round, at)) { return x.clone(); }
            let spot = Spot { board: b.clone(), pot: (pot * bb).round() as i32, stacks: [(behind * bb).round() as i32; 2], bets: [0; 2], to_act: 0, raises: 0, ranges: range.clone(), rake: RAKE };
            let mut sol = Solver::new(spot, &sizes, &[]).unwrap();
            let ex = sol.solve(400, Duration::from_secs(900), 0.005);
            let dead = mask(b);
            let live: Vec<(usize, f32)> = theirs.iter().filter(|&&y| dead & cards(y) == 0).map(|&y| (y, reach[foe][y])).collect();
            let mut r = Rng::new(9);
            let runs: Vec<u64> = (0..200).map(|_| loop { let (x, y) = (r.below(52) as u8, r.below(52) as u8); if x != y && dead & (bit(x) | bit(y)) == 0 { break dead | bit(x) | bit(y); } }).collect();
            let opp: Vec<Vec<u32>> = live.iter().map(|&(y, _)| runs.iter().map(|&b| val(y, b)).collect()).collect();
            let rows = sol.hand_values(side).into_iter().map(|(c, _, ev)| {
                let own: Vec<u32> = runs.iter().map(|&b| val(c, b)).collect();
                let (mut e, mut d, mut w) = (0.0, 0.0, 0.0);
                for ((y, p), o) in live.iter().zip(&opp) {
                    if !free(c, *y) { continue; }
                    w += p;
                    for (x, o) in own.iter().zip(o) { if *x > 0 && *o > 0 { d += p; e += p * if x > o { 1.0 } else if x == o { 0.5 } else { 0.0 }; } }
                }
                (c, [w, ev / bb, e / d.max(1e-9)])
            }).collect::<Vec<_>>();
            if let Some(f) = &log {
                use std::io::Write;
                let text: String = rows.iter().map(|(c, v): &(usize, [f32; 3])| format!(" {c} {} {} {}", v[0], v[1], v[2])).collect();
                f.lock().unwrap().write_all(format!("\n{round} {at} {ex}{text} .\n").as_bytes()).unwrap();
            }
            (ex, rows)
        }).collect();
        let ex: Vec<f32> = solved.iter().map(|x| x.0).collect();
        println!("round {round}: {} flops in {:.0} s, solved to {:.2}% of the pot, {:.2}% at worst", boards.len(), t0.elapsed().as_secs_f32(), 100.0 * ex.iter().sum::<f32>() / ex.len() as f32, 100.0 * ex.iter().copied().fold(0.0, f32::max));
        let mut value = std::collections::HashMap::new();
        for &(_, cl) in &classes {
            let i = mine.iter().position(|&c| CLASS[c] == cl).unwrap();
            // One row per flop: weight, value and pot share of the class there.
            let o: Vec<[f32; 3]> = solved.iter().filter_map(|(_, rows)| {
                let v: Vec<[f32; 3]> = rows.iter().filter(|x| CLASS[x.0] == cl).map(|x| x.1).collect();
                let w: f32 = v.iter().map(|x| x[0]).sum();
                (w > 0.0).then(|| [w, v.iter().map(|x| x[0] * x[1]).sum::<f32>() / w, v.iter().map(|x| x[0] * x[2]).sum::<f32>() / w])
            }).collect();
            if o.len() < 3 {
                value.insert(cl, (-99.0, 0.0, shoved(i, &snap)));
                continue;
            }
            let w: f32 = o.iter().map(|x| x[0]).sum();
            let (mv, me) = (o.iter().map(|x| x[0] * x[1]).sum::<f32>() / w, o.iter().map(|x| x[0] * x[2]).sum::<f32>() / w);
            let b = o.iter().map(|x| x[0] * (x[1] - mv) * (x[2] - me)).sum::<f32>() / o.iter().map(|x| x[0] * (x[2] - me).powi(2)).sum::<f32>().max(1e-9);
            let ww: f32 = o.iter().map(|x| x[0] * x[0]).sum();
            let err = (o.iter().map(|x| x[0] * (x[1] - mv - b * (x[2] - me)).powi(2)).sum::<f32>() / w * ww / (w * w)).sqrt();
            value.insert(cl, (mv + b * (share(i, &|k| reach[foe][theirs[k]]).0 - me) - cost, err, shoved(i, &snap)));
        }
        let loss = |i: usize| { let (c, _, j) = value[&CLASS[mine[i]]]; c.max(j).max(0.0) - if file[i][0] > 0.0 { file[i][0] * c } else { 0.0 } - file[i][1] * j };
        if round == 0 || round == rounds {
            for &cl in &show {
                let i = mine.iter().position(|&c| CLASS[c] == cl).unwrap();
                let (c, e, j) = value[&cl];
                println!("  {:<4} call {c:>6.2} ±{:.2}  shove {j:>6.2} | file calls {:>3.0}% shoves {:>3.0}%, loses {:.2} | here calls {:>3.0}% shoves {:>3.0}%", class_name(cl as usize), 2.0 * e,
                    100.0 * file[i][0], 100.0 * file[i][1], loss(i), 100.0 * f[i][0], 100.0 * f[i][1]);
            }
            let tot = |f: &[[f32; 2]], k: usize| (0..mine.len()).map(|i| weight(i) * f[i][k]).sum::<f32>() / total * 100.0;
            println!("  all: file calls {:.0}% shoves {:.0}%, loses {:.2} bb a time; here calls {:.0}% shoves {:.0}%; a shove gets called by {:.0}%", tot(&file, 0), tot(&file, 1),
                (0..mine.len()).map(|i| weight(i) * loss(i)).sum::<f32>() / total, tot(&f, 0), tot(&f, 1),
                100.0 * (0..t).map(|k| reach[foe][theirs[k]] * snap[k]).sum::<f32>() / (0..t).map(|k| reach[foe][theirs[k]]).sum::<f32>());
        }
        if let Some(path) = a.get(7) {
            let v: Vec<Vec<f32>> = std::fs::read_to_string(path).unwrap().lines().map(|l| l.split(' ').map(|x| x.parse().unwrap()).collect()).collect();
            mine.iter().zip(&mut f).for_each(|(&c, f)| *f = [v[CLASS[c] as usize][0], v[CLASS[c] as usize][1]]);
            theirs.iter().zip(&mut snap).for_each(|(&c, s)| *s = v[CLASS[c] as usize][2]);
            continue;
        }
        // A step towards what pays: soft best answers, averaged in, the first ones forgotten soon.
        let step = 2.0 / (round as f32 + 3.0);
        for i in 0..mine.len() {
            let (c, _, j) = value[&CLASS[mine[i]]];
            let v = [c, j, 0.0].map(|v| v / 0.3);
            let top = v.iter().copied().fold(f32::MIN, f32::max);
            let e = v.map(|v| (v - top).exp());
            let z: f32 = e.iter().sum();
            (0..2).for_each(|k| f[i][k] += step * (e[k] / z - f[i][k]));
        }
        for k in 0..t {
            let (mut e, mut d) = (0.0, 0.0);
            for (i, &c) in mine.iter().enumerate() { if free(c, theirs[k]) { let w = weight(i) * f[i][1]; e += w * (1.0 - eq[i * t + k]); d += w; } }
            let v = e / d.max(1e-9) * win - behind;
            snap[k] += step * (1.0 / (1.0 + (-v / 0.3).exp()) - snap[k]);
        }
    }

    // The call with the file playing on.
    let mut u = s;
    u.apply(m.act[call]);
    println!("the call with the file playing both sides on:");
    for &cl in &show {
        let own: Vec<usize> = mine.iter().copied().filter(|&c| CLASS[c] == cl).collect();
        let v: Vec<[f64; 3]> = (0..16u64).into_par_iter().map(|j| {
            let mut r = Rng::new(j ^ 991);
            let mut o = [0.0; 3];
            let held: Vec<f32> = theirs.iter().scan(0.0, |t, &c| { *t += reach[foe][c]; Some(*t) }).collect();
            for _ in 0..20_000 {
                let c = own[r.below(own.len())];
                let x = r.f32() * held[t - 1];
                let y = theirs[held.partition_point(|&h| h <= x).min(t - 1)];
                if !free(c, y) { continue; }
                let mut deck: Vec<u8> = (0..52).filter(|&k| (cards(c) | cards(y)) & bit(k) == 0).collect();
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
                    for (p, c) in [(me, c), (foe, y)] { st[p] = eval(mask(&deck[..5]) | cards(c)); }
                    q.payoffs(&st, RAKE)[me]
                };
                let v = ((v + s.total[me] as f32) / bb) as f64;
                o = [o[0] + 1.0, o[1] + v, o[2] + v * v];
            }
            o
        }).collect();
        let v = v.iter().fold([0.0; 3], |a, b| [a[0] + b[0], a[1] + b[1], a[2] + b[2]]);
        let mean = v[1] / v[0];
        println!("  {:<4} {mean:>6.2} ±{:.2}", class_name(cl as usize), 2.0 * ((v[2] / v[0] - mean * mean) / v[0]).sqrt());
    }
}
