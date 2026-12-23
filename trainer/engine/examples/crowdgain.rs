//! `crowdgain RANGES(limped, raised or 3bet) BOARD PLAYERS ITERS,ITERS.. [HUNT]`: how much one player can still win against a live multiway solve after so many
//! rounds, by training that player against the others' fixed play (`Multi::gain`). On rivers that is exact but for the search itself, on turns
//! it agreed with `bot/exact` to 0.2% of the pot for three players. This is where `crowd::left` for four to eight players comes from.

use pokey_bot::{buckets::Buckets, cards::*, game::*};
use pokey_engine::multi::Multi;
use std::time::{Duration, Instant};

const LIMP: &str = "22-88,A2s-A9s,K2s-KJs,Q5s-QJs,J7s+,T7s+,96s+,86s+,75s+,64s+,54s,A2o-A9o,K8o-KJo,Q8o+,J8o+,T8o+,98o,87o";
const SB: &str = "22-77,A2s-A9s,K2s-KTs,Q2s-QJs,J5s+,T6s+,95s+,85s+,74s+,64s+,53s+,A2o-A9o,K5o-KJo,Q8o+,J8o+,T8o+,97o+,87o,76o";
const BB: &str = "22-66,A2s-A7s,K2s-K9s,Q2s-QTs,J2s-JTs,T2s+,92s+,82s+,72s+,62s+,52s+,42s+,32s,A2o-A8o,K2o-KTo,Q2o-QTo,J4o+,T5o+,95o+,85o+,74o+,64o+,53o+";
const CALL: &str = "22-JJ,A5s-AQs,K9s+,Q9s+,J9s+,T9s,98s,87s,76s,65s,AJo-AQo,KQo";
const OPEN: &str = "22+,A2s+,K8s+,Q9s+,J9s+,T8s+,98s,87s,76s,65s,ATo+,KJo+,QJo";

/// A 3-bet from the small blind that a player behind and the first raiser call, 11 bb each; the fourth is a caller between them.
const THREE: [&str; 4] = ["TT+,A2s-A5s,AJs+,KJs+,QJs,JTs,T9s,AQo+", "99-JJ,AJs-AQs,KQs,QJs,JTs,AQo", "66-QQ,A5s,ATs-AQs,KTs+,QTs+,JTs,T9s,98s,87s,AQo,KQo", "77-JJ,A5s,ATs-AQs,KJs+,QJs,JTs,T9s,98s,AQo"];

pub fn spot(kind: &str, board: &[Card], n: usize) -> (State, Vec<Range>) {
    let limped = kind == "limped";
    let mut s = State::new(&vec![10000; n]);
    if !limped {
        s.apply(Action::RaiseTo(if kind == "3bet" { 1100 } else { 250 }));
    }
    while s.street < board.len() as u8 - 2 {
        s.apply(Action::Call);
    }
    if kind == "3bet" {
        return (s, THREE[..n].iter().map(|r| parse_range(r).unwrap()).collect());
    }
    let of = |p| match (limped, p) { (true, 0) => SB, (true, 1) => BB, (true, _) => LIMP, (_, 2) => OPEN, _ => CALL };
    (s, (0..n).map(|p| parse_range(of(p)).unwrap()).collect())
}

fn main() {
    let a: Vec<String> = std::env::args().collect();
    let board = parse_cards(&a[2]).unwrap();
    let n: usize = a[3].parse().unwrap();
    let (s, ranges) = spot(&a[1], &board, n);
    let bk = Buckets::near(&board);
    let m = Multi::new(s, &board, &ranges, Rake::MICRO, &[]).unwrap();
    let hunt = a.get(5).map_or(20_000, |x| x.parse().unwrap());
    println!("{} {} players on {}, {} nodes", a[1], n, a[2], m.nodes.len());
    let mut spent = Duration::ZERO;
    for x in a[4].split(',') {
        let t = Instant::now();
        m.solve(&bk, x.parse().unwrap(), Duration::from_secs(36000), 1);
        spent += t.elapsed();
        let g: Vec<f64> = (0..n).map(|p| m.gain(&bk, p, hunt, 9).total / s.pot() as f64 * 100.0).collect();
        println!("  {x:>6} rounds {spent:7.1?}  worst {:.2}%  {}  {:.0} MB", g.iter().copied().fold(0.0, f64::max), g.iter().map(|x| format!("{x:.2}")).collect::<Vec<_>>().join("/"), m.memory() as f64 / 1e6);
    }
}
