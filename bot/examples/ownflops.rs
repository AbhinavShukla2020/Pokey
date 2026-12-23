//! Exact values on some flops for the ranges that a file itself brings there, for `postflop` and `pots`.
//!
//!   ownflops BLUEPRINT PLAYERS STACK "f f f r2.5 f r12.5 c" BOARD .. > FLOPS.txt
//!
//! Same bets as the flops solved for the trainer. Hands that get there less than once in a hundred
//! times are left out, but aces to queens and ace-king stay in at a weight of 0.02, to get a value too.

use pokey_bot::{abstraction::*, blueprint::Blueprint, cards::*, game::*, solver::*};
use std::{io::Write, path::Path, time::Duration};

fn main() {
    let a: Vec<String> = std::env::args().skip(1).collect();
    let bp = Blueprint::load(Path::new(&a[0])).expect("blueprint");
    let (n, deep): (usize, i32) = (a[1].parse().unwrap(), a[2].parse().unwrap());
    let mut s = State::new(&vec![deep * BB; n]);
    let mut reach = vec![vec![1.0f32; NC]; n];
    for t in a[3].split_whitespace() {
        let x = s.legalize(match t { "f" => Action::Fold, "c" => Action::Call, t => Action::RaiseTo((t[1..].parse::<f32>().unwrap() * BB as f32).round() as i32) });
        let m = bp.menu_for(&s, x);
        let i = nearest(&s, &m, x);
        let p = s.to_act as usize;
        for c in 0..NC { reach[p][c] *= bp.strategy(&s, &m, CLASS[c] as usize).map_or(0.0, |q| q[i]); }
        s.apply(x);
    }
    assert!(s.live() == 2 && s.street == 1, "two players on the flop");
    let first = s.to_act as usize;
    let second = (0..n).find(|&p| p != first && s.is_live(p)).unwrap();
    let seats = [first, second];
    let range = seats.map(|p| (0..NC).map(|c| {
        let w = reach[p][c];
        if ["AA", "KK", "QQ", "AKs", "AKo"].contains(&class_name(CLASS[c] as usize).as_str()) { w.max(0.02) } else if w < 0.01 { 0.0 } else { w }
    }).collect::<Vec<f32>>());
    let (pot, stack) = (s.total.iter().sum::<i32>(), deep * BB - s.total[first]);
    let bb = BB as f32;
    eprintln!("seats {seats:?}, {:.0} and {:.0} combos, pot {}, behind {}", range[0].iter().sum::<f32>(), range[1].iter().sum::<f32>(), pot as f32 / bb, stack as f32 / bb);
    let sizes = Sizes { bet: [vec![0.33, 0.75], vec![0.5], vec![0.75]], raise: [vec![0.6], vec![], vec![]], allin_spr: 2.0, max_raises: 2 };
    // TINY=1: only checks and all-ins, a game that is easy to check in another way.
    let sizes = if std::env::var("TINY").is_ok() { Sizes { bet: [vec![], vec![], vec![]], raise: [vec![], vec![], vec![]], allin_spr: 1000.0, max_raises: 1 } } else { sizes };
    // How far from exact is near enough, as a share of the pot.
    let exact = std::env::var("EXACT").map_or(0.0025, |x| x.parse().unwrap());
    for b in &a[4..] {
        let t = std::time::Instant::now();
        let spot = Spot { board: parse_cards(b).unwrap(), pot, stacks: [stack; 2], bets: [0; 2], to_act: 0, raises: 0, ranges: [range[0].clone(), range[1].clone()], rake: Rake::MICRO };
        let mut sol = Solver::new(spot, &sizes, &[]).unwrap();
        let left = sol.solve(400, Duration::from_secs(1800), exact);
        let mut o = format!("board {b} {} {} {first} {second} {}\n", pot as f32 / bb, stack as f32 / bb, a[3]);
        for side in 0..2 {
            for (c, w, v) in sol.hand_values(side) { if w > 0.0 { o += &format!("{side} {c} {w:.3} {:.4}\n", v / bb); } }
        }
        print!("{o}");
        std::io::stdout().flush().unwrap();
        eprintln!("{b}: {:.0} s, solved to {:.2}% of the pot", t.elapsed().as_secs_f32(), 100.0 * left);
    }
}
