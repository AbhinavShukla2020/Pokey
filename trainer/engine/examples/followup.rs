//! What a play costs a hand, by two prices: with the hand's own average play afterwards (`Solver::probe`) and with its best play afterwards (`Solver::prospects`, what the app shows).
//!
//! `followup DEALS EVERY < turn.jsonl` (what bot/eval/size-late.mjs dealt): the street is solved as the app does it, and every decision of it is counted.
//! Weights: deals alike, the decisions of a deal alike, hands by how often they are held, the plays of a hand alike. Cost: behind the best play, as a share of the pot (of what a caller can win).
use pokey_bot::game::{Rake, BB};
use pokey_bot::solver::{Sizes, Solver, Spot, Step};
use pokey_engine::turn_sizes;
use serde_json::Value;
use std::io::BufRead;
use std::time::Duration;

fn main() {
    let a: Vec<usize> = std::env::args().skip(1).map(|x| x.parse().unwrap()).collect();
    let names = ["never (under 0.1%)", "0.1 to 5%", "5 to 15%", "15% and more"];
    // For each group: weight, cost by average, cost by best, apart by over 1%, wrong by average, wrong by best, wrong by average only.
    let mut t = [[0.0f64; 7]; 4];
    let (mut line, mut deals) = (0.0, 0);
    for l in std::io::stdin().lock().lines().step_by(a[1]).take(a[0]) {
        let r: Value = serde_json::from_str(&l.unwrap()).unwrap();
        let s = &r["start"];
        let turn = r["street"] == 2;
        line = if turn { 0.04 } else { 0.08 };
        let chips = |x: &Value| (x.as_f64().unwrap() * BB as f64).round() as i32;
        let ranges = [0, 1].map(|p| {
            let mut w = vec![0.0f32; 1326];
            for x in s["reach"][p].as_array().unwrap() {
                w[x[0].as_u64().unwrap() as usize] = x[1].as_f64().unwrap() as f32;
            }
            w
        });
        let board = s["board"].as_array().unwrap().iter().map(|x| x.as_u64().unwrap() as u8).collect();
        let spot = Spot { board, pot: chips(&s["pot"]), stacks: [chips(&s["stacks"][0]), chips(&s["stacks"][1])], bets: [0; 2], to_act: 0, raises: 0, ranges: ranges.clone(), rake: Rake::NONE };
        let sizes = if turn { Sizes { bet: [vec![], vec![0.5, 1.0, 1.5], vec![0.5, 1.3]], ..turn_sizes() } } else { Sizes { bet: [vec![], vec![], vec![0.33, 0.75, 1.3]], raise: [vec![], vec![], vec![0.75]], allin_spr: 1000.0, max_raises: 3 } };
        let pot = spot.pot;
        let mut x = Solver::new(spot, &sizes, &[]).unwrap();
        x.solve(5000, Duration::from_secs(120), if turn { 0.002 } else { 0.0001 });
        deals += 1;
        let mut all: Vec<Vec<usize>> = vec![vec![]];
        let mut found = vec![];
        while let Some(p) = all.pop() {
            let steps: Vec<Step> = p.iter().map(|&i| Step::Act(i)).collect();
            let Some(own) = x.probe(&steps) else { continue };
            (0..own.acts.len()).for_each(|i| all.push([&p[..], &[i]].concat()));
            found.push((own, x.prospects(&steps).unwrap()));
        }
        // Decisions that are reached: over 5% of the range is still there, as grade() wants it.
        let weight = |p: usize| ranges[p].iter().sum::<f32>();
        found.retain(|(o, _)| o.hands.iter().map(|h| h.reach).sum::<f32>() > 0.05 * weight(o.player) / ranges[o.player].iter().copied().fold(0.0, f32::max));
        for (o, b) in &found {
            let held: f64 = o.hands.iter().map(|h| h.reach as f64).sum();
            let stake = (pot + o.put[0] + o.put[1]) as f64;
            for (h, k) in o.hands.iter().zip(&b.hands) {
                let w = h.reach as f64 / held / found.len() as f64 / h.values.len() as f64;
                let top = |v: &[f32]| v.iter().copied().fold(f32::MIN, f32::max);
                for i in 0..h.values.len() {
                    let f = h.strategy[i];
                    let g = &mut t[if f < 0.001 { 0 } else if f < 0.05 { 1 } else if f < 0.15 { 2 } else { 3 }];
                    let (ca, cb) = ((top(&h.values) - h.values[i]) as f64 / stake, (top(&k.values) - k.values[i]) as f64 / stake);
                    let wrong = |c: f64| if f < 0.15 && c >= line { w } else { 0.0 };
                    for (to, y) in g.iter_mut().zip([w, w * ca, w * cb, if ca - cb > 0.01 { w } else { 0.0 }, wrong(ca), wrong(cb), if cb < line { wrong(ca) } else { 0.0 }]) {
                        *to += y;
                    }
                }
            }
        }
        eprintln!("{deals} {}", r["board"]);
    }
    println!("{deals} deals, wrong from {:.0}%", 100.0 * line);
    let all = [0, 1, 2, 3, 4, 5, 6].map(|k| t.iter().map(|g| g[k]).sum::<f64>());
    for (n, g) in names.iter().chain([&"all"]).zip(t.iter().chain([&all])) {
        let p = |x: f64| 100.0 * x / g[0].max(1e-12);
        println!("{n:20} {:5.1}% of plays | cost by average {:5.2}%, by best {:5.2}% | over 1% apart {:5.2}% | wrong by average {:5.2}%, by best {:5.2}% | wrong by average ONLY {:5.2}% of plays, {:5.2}% of the wrong ones", 100.0 * g[0] / all[0], p(g[1]), p(g[2]), p(g[3]), p(g[4]), p(g[5]), p(g[6]), 100.0 * g[6] / g[4].max(1e-12));
    }
}
