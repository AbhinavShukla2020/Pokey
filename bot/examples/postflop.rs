//! What each hand earns from the flop on: with the blueprint playing on, next to exact solutions of
//! the same flops for the same ranges. Shows which hands the blueprint plays above or below their
//! worth, and so where the values its preflop ranges rest on are off.
//!
//!   postflop BLUEPRINT FLOPS.txt [DEALS_PER_FLOP] [PLAYERS] [STACK]
//!
//! With ROWS set to a file, that file gets one line per flop, player and hand: board, player, hand,
//! combos, weight, the blueprint's value, the exact one and the error of the first.
//!
//! `eval/flop_values.py` makes FLOPS.txt from the flops solved for the trainer. Values are in bb.

use pokey_bot::{blueprint::Blueprint, buckets::*, cards::*, eval::{bit, eval, mask}, game::*, rng::Rng};
use rayon::prelude::*;
use std::path::Path;

struct Flop {
    board: Vec<u8>,
    seats: [usize; 2],
    line: Vec<String>,
    /// Combo, weight and exact value.
    hands: [Vec<(usize, f32, f32)>; 2],
}

fn main() {
    // SEED=2 deals other cards, to see how far a result is luck.
    let seed: u64 = std::env::var("SEED").map_or(0, |x| x.parse().unwrap());
    let a: Vec<String> = std::env::args().skip(1).collect();
    let bp = Blueprint::load(Path::new(&a[0])).expect("blueprint");
    let bk = Buckets::load_or_build(&Path::new(env!("CARGO_MANIFEST_DIR")).join("data/cache"));
    let deals: usize = a.get(2).map_or(2_000_000, |x| x.parse().unwrap());
    let players: usize = a.get(3).map_or(6, |x| x.parse().unwrap());
    let deep: i32 = a.get(4).map_or(100, |x| x.parse().unwrap());
    let mut flops: Vec<Flop> = vec![];
    for l in std::fs::read_to_string(&a[1]).expect("flops").lines() {
        let w: Vec<&str> = l.split_whitespace().collect();
        if w[0] == "board" {
            flops.push(Flop { board: parse_cards(w[1]).unwrap(), seats: [4, 5].map(|i| w[i].parse().unwrap()), line: w[6..].iter().map(|x| x.to_string()).collect(), hands: [vec![], vec![]] });
        } else {
            flops.last_mut().unwrap().hands[w[0].parse::<usize>().unwrap()].push((w[1].parse().unwrap(), w[2].parse().unwrap(), w[3].parse().unwrap()));
        }
    }
    let bb = BB as f32;
    let cards = |c: usize| bit(COMBOS[c].0) | bit(COMBOS[c].1);
    let save = std::env::var("ROWS").ok();
    let mut lines = String::new();
    // By player and class: weight, blueprint value, exact value; one entry per flop.
    let mut rows = vec![vec![vec![]; 169]; 2];
    for (f, x) in flops.iter().enumerate() {
        let mut s = State::new(&vec![deep * BB; players]);
        for t in &x.line {
            s.apply(s.legalize(match t.as_str() { "f" => Action::Fold, "c" | "x" => Action::Call, t => Action::RaiseTo((t[1..].parse::<f32>().unwrap() * bb).round() as i32) }));
        }
        assert!(s.street == 1 && x.seats.iter().all(|&p| s.is_live(p)));
        let dead = mask(&x.board);
        for me in 0..2 {
            let (who, foe) = (x.seats[me], &x.hands[1 - me]);
            let sums: Vec<f32> = foe.iter().scan(0.0, |t, h| { *t += h.1; Some(*t) }).collect();
            let sim = (0..32u64).into_par_iter().map(|j| {
                let mut r = Rng::new(seed << 50 ^ j ^ (f as u64) << 8 ^ (me as u64) << 40);
                let mut o = vec![[0.0f64; 3]; 169];
                for _ in 0..deals / 32 {
                    let c = x.hands[me][r.below(x.hands[me].len())].0;
                    let at = r.f32() * sums[sums.len() - 1];
                    let y = foe[sums.partition_point(|&t| t <= at).min(foe.len() - 1)].0;
                    if cards(c) & cards(y) != 0 { continue; }
                    let mut taken = dead | cards(c) | cards(y);
                    let mut bd = x.board.clone();
                    while bd.len() < 5 {
                        let k = r.below(52) as u8;
                        if taken & bit(k) == 0 { taken |= bit(k); bd.push(k); }
                    }
                    let rows = [3, 4, 5].map(|k| bk.row(&bd[..k]));
                    let mut q = s;
                    q.see(&bd);
                    while !q.done {
                        let h = COMBOS[if q.to_act as usize == who { c } else { y }];
                        let m = bp.menu(&q);
                        let a = if m.n == 1 { 0 } else { bp.strategy_of(&q, &m, CLASS[combo(h.0, h.1)] as usize, rows[q.street as usize - 1].get(h.0, h.1)).map_or(0, |p| r.pick(&p[..m.n])) };
                        q.apply(m.act[a]);
                    }
                    let mut st = [0; 9];
                    (st[who], st[x.seats[1 - me]]) = (eval(mask(&bd) | cards(c)), eval(mask(&bd) | cards(y)));
                    let v = if q.is_live(who) { q.payoffs(&st, Rake::MICRO)[who] } else { -(q.total[who] as f32) };
                    let v = ((v + s.total[who] as f32) / bb) as f64;
                    let e = &mut o[CLASS[c] as usize];
                    *e = [e[0] + 1.0, e[1] + v, e[2] + v * v];
                }
                o
            }).reduce(|| vec![[0.0; 3]; 169], |a, b| a.iter().zip(&b).map(|(a, b)| [a[0] + b[0], a[1] + b[1], a[2] + b[2]]).collect());
            for (k, t) in sim.iter().enumerate() {
                let e: Vec<_> = x.hands[me].iter().filter(|h| CLASS[h.0] as usize == k).collect();
                if t[0] < 2.0 || e.is_empty() { continue; }
                let mean = t[1] / t[0];
                let n = e.len() as f64;
                let exact = e.iter().map(|h| h.2 as f64).sum::<f64>() / n;
                if save.is_some() {
                    let b: String = x.board.iter().map(|&c| card_name(c)).collect();
                    lines += &format!("{b} {me} {} {n} {:.4} {mean:.4} {exact:.4} {:.4}\n", class_name(k), e.iter().map(|h| h.1 as f64).sum::<f64>() / n, ((t[2] / t[0] - mean * mean) / t[0]).sqrt());
                }
                rows[me][k].push([n, mean, e.iter().map(|h| h.2 as f64).sum::<f64>() / n, e.iter().map(|h| h.1 as f64).sum::<f64>() / n, (t[2] / t[0] - mean * mean) / t[0]]);
            }
        }
    }
    if let Some(p) = save {
        std::fs::write(p, lines).unwrap();
    }
    println!("{} flops, line {}", flops.len(), flops[0].line.join(" "));
    for me in 0..2 {
        let mut out = vec![];
        let mut t = [0.0; 3];
        for (k, o) in rows[me].iter().enumerate() {
            let z: f64 = o.iter().map(|x| x[0]).sum();
            if z == 0.0 { continue; }
            let m = |i: usize| o.iter().map(|x| x[0] * x[i]).sum::<f64>() / z;
            let (blue, exact, held) = (m(1), m(2), m(3));
            // Spread over the flops, or that of the deals where only few flops count.
            let e = o.iter().map(|x| (x[0] / z).powi(2) * ((x[1] - x[2] - blue + exact).powi(2) + x[4])).sum::<f64>().sqrt();
            o.iter().for_each(|x| { let w = x[0] * x[3]; t = [t[0] + w, t[1] + w * x[1], t[2] + w * x[2]]; });
            out.push((blue - exact, format!("{} {:.0}%: {blue:.2} exact {exact:.2} diff {:+.2}±{e:.2}", class_name(k), held * 100.0, blue - exact)));
        }
        println!("== seat {}: range earns {:.3}, exact {:.3}", flops[0].seats[me], t[1] / t[0], t[2] / t[0]);
        out.sort_by(|a, b| a.0.total_cmp(&b.0));
        out.iter().for_each(|x| println!("{}", x.1));
    }
}
