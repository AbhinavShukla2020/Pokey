//! `crowdgrade RANGES BOARD PLAYERS LONG SHORT,SHORT..`: what grading by a short live solve would do, judged by a long one of the same
//! spot. An answer is marked wrong when its loss is beyond `2 * left + 2 * noise`, `left` at least 2% of the pot (web/js/multiway-lib.js). Counted over all hands and
//! answers at decisions that come up, weighted by how often: marks for answers that the long solve finds fine (it makes them a tenth of the
//! time, or finds their loss below 1% of the pot), and how many of the costly answers (over a tenth, or a quarter, of the pot) are marked.
//! MARKS=file writes every answer graded, for another judge: decision, action, combo, loss and limit in % of the pot, marked or not. SEED=n
//! (77) deals the short solves. They keep to the memory of a browser, HELD=40 million numbers; the long one has 250.

use pokey_bot::{buckets::Buckets, cards::*, game::*};
use pokey_engine::{crowd::left, multi::*};
use std::time::Duration;

#[path = "crowdgain.rs"]
#[allow(dead_code)]
mod gain;

fn main() {
    let a: Vec<String> = std::env::args().collect();
    let board = parse_cards(&a[2]).unwrap();
    let n: usize = a[3].parse().unwrap();
    let (s, ranges) = gain::spot(&a[1], &board, n);
    let bk = Buckets::near(&board);
    let pot = s.pot() as f32;
    let solve = |its: u32, samples: usize, seed: u64| {
        let m = Multi::new(s, &board, &ranges, Rake::MICRO, &[]).unwrap();
        m.solve(&bk, its, Duration::from_secs(36000), seed);
        let w = m.worth(&bk, samples, seed + 5);
        (m, w)
    };
    let held: usize = std::env::var("HELD").map_or(40, |x| x.parse().unwrap());
    let long: u32 = a[4].parse().unwrap();
    let (best, truth) = solve(long, 24_000, 1);
    // How often every hand comes to every decision in the long solve.
    let mut places = vec![];
    let ids = best.ids();
    let mut todo = vec![(vec![], ranges.clone(), 1.0f32)];
    while let Some((path, reach, odds)) = todo.pop() {
        let node = best.at(&path);
        let p = node.player;
        let hands = best.combos(p);
        let all: f32 = hands.iter().map(|&c| reach[p][c]).sum();
        for i in 0..node.acts.len() {
            let mut r = reach.clone();
            hands.iter().for_each(|&c| r[p][c] *= best.strategy(&path, c).unwrap()[i]);
            let odds = odds * hands.iter().map(|&c| r[p][c]).sum::<f32>() / all.max(1e-9);
            if odds > 0.01 && best.has(&path, i) {
                let mut to = path.clone();
                to.push(i);
                todo.push((to, r, odds));
            }
        }
        places.push((path, reach, odds, all));
    }
    println!("{} {n} players on {}, judged by {long} rounds, {} decisions", a[1], a[2], places.len());
    for x in a[5].split(',') {
        let its: u32 = x.parse().unwrap();
        MOST_HELD.store(held * 1_000_000, std::sync::atomic::Ordering::Relaxed);
        let (m, w) = solve(its, (its as usize / 8).max(120), std::env::var("SEED").map_or(77, |x| x.parse().unwrap()));
        let share = left(s.street, n, its).max(0.02) as f32;
        let mut list = String::new();
        let (mut marks, mut false_, mut costly, mut hit, mut big, mut big_hit, mut all) = (0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0);
        for (path, reach, odds, sum) in &places {
            let id = ids[path];
            let node = m.at(path);
            let hands = m.combos(node.player);
            let (na, k) = (node.acts.len(), hands.len());
            for (i, &c) in hands.iter().enumerate() {
                let weight = odds * reach[node.player][c] / sum;
                let of = |w: &Worth, a: usize| w.ev[a * k + i];
                let top = |w: &Worth| (0..na).map(|a| of(w, a)).fold(f32::MIN, f32::max);
                let freq = best.strategy(path, c).unwrap();
                for a in 0..na {
                    let loss = top(&w[id]) - of(&w[id], a);
                    let real = (top(&truth[id]) - of(&truth[id], a)) / pot;
                    let sure = loss > 2.0 * share * pot + 2.0 * w[id].noise[a * k + i];
                    let line: String = path.iter().map(|x| format!(".{x}")).collect();
                    list += &format!("r{line} {a} {c} {:.3} {:.3} {}\n", loss / pot * 100.0, (2.0 * share * pot + 2.0 * w[id].noise[a * k + i]) / pot * 100.0, sure as u8);
                    all += weight;
                    marks += weight * sure as u8 as f32;
                    false_ += weight * (sure && (freq[a] > 0.1 || real < 0.01)) as u8 as f32;
                    costly += weight * (real > 0.1) as u8 as f32;
                    hit += weight * (sure && real > 0.1) as u8 as f32;
                    big += weight * (real > 0.25) as u8 as f32;
                    big_hit += weight * (sure && real > 0.25) as u8 as f32;
                }
            }
        }
        if let Ok(f) = std::env::var("MARKS") {
            std::fs::write(format!("{f}-{its}.txt"), list).unwrap();
        }
        println!("  {its:>6} rounds, left {:4.1}%: marks {:4.1}% of answers, wrongly {:.3}%; finds {:3.0}% of losses over a tenth of the pot, {:3.0}% over a quarter; {} nodes, {:.0} MB", share * 100.0, marks / all * 100.0, false_ / all * 100.0, hit / costly * 100.0, big_hit / big * 100.0, m.nodes.len(), m.memory() as f64 / 1e6);
    }
}
