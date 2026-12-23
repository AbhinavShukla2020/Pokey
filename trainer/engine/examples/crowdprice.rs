//! `crowdprice RANGES BOARD PLAYERS ROUNDS SAMPLES,SAMPLES..`: what pricing a live multiway street with fewer deals costs. The strategy
//! is solved once; every pricing is compared with one from 24,000 other deals of the same strategy, over all hands and actions at the
//! decisions that come up, weighted by how often. Errors are in % of the pot.

use pokey_bot::{buckets::Buckets, cards::*, game::*};
use pokey_engine::multi::*;
use std::time::{Duration, Instant};

#[path = "crowdgain.rs"]
#[allow(dead_code)]
mod gain;

fn main() {
    let a: Vec<String> = std::env::args().collect();
    let board = parse_cards(&a[2]).unwrap();
    let (s, ranges) = gain::spot(&a[1], &board, a[3].parse().unwrap());
    let bk = Buckets::near(&board);
    let pot = s.pot() as f64;
    let m = Multi::new(s, &board, &ranges, Rake::MICRO, &[]).unwrap();
    m.solve(&bk, a[4].parse().unwrap(), Duration::from_secs(36000), 77);
    let truth = m.worth(&bk, 24_000, 991);
    let ids = m.ids();
    println!("{} on {}, {} rounds", a[1], a[2], m.iterations());
    for x in a[5].split(',') {
        let t = Instant::now();
        let w = m.worth(&bk, x.parse().unwrap(), 5);
        let took = t.elapsed();
        let mut off: Vec<(f64, f64)> = vec![];
        let mut todo = vec![(vec![], ranges.clone(), 1.0f32)];
        while let Some((path, reach, odds)) = todo.pop() {
            let (node, id) = (m.at(&path), ids[&path]);
            let hands = m.combos(node.player);
            let all: f32 = hands.iter().map(|&c| reach[node.player][c]).sum();
            for i in 0..node.acts.len() {
                let mut r = reach.clone();
                for (j, &c) in hands.iter().enumerate() {
                    let at = i * hands.len() + j;
                    let d = (w[id].ev[at] - truth[id].ev[at]) as f64 / pot;
                    if d.is_finite() && node.acts[i] != Action::Fold {
                        off.push((d.abs(), (odds * reach[node.player][c] / all) as f64));
                    }
                    r[node.player][c] *= m.strategy(&path, c).unwrap()[i];
                }
                let odds = odds * hands.iter().map(|&c| r[node.player][c]).sum::<f32>() / all.max(1e-9);
                if odds > 0.01 && m.has(&path, i) {
                    todo.push(([&path[..], &[i]].concat(), r, odds));
                }
            }
        }
        off.sort_by(|a, b| a.0.total_cmp(&b.0));
        let all: f64 = off.iter().map(|x| x.1).sum();
        let at = |q: f64| off.iter().scan(0.0, |t, x| { *t += x.1; Some((*t, x.0)) }).find(|x| x.0 >= q * all).unwrap().1 * 100.0;
        println!("  {x:>6} deals {took:6.1?}: off by {:.2}% on average, half within {:.2}%, 95% within {:.2}%", off.iter().map(|x| x.0 * x.1).sum::<f64>() / all * 100.0, at(0.5), at(0.95));
    }
}
