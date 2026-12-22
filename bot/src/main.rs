use pokey_bot::{buckets::Buckets, cards::*, flop::*, game::Rake, mccfr, solver::*};
use std::path::Path;
use std::time::{Duration, Instant};

fn main() {
    let a: Vec<String> = std::env::args().collect();
    let bk = Buckets::load_or_build(Path::new("data/cache"));
    if a.get(1).map(String::as_str) == Some("train") {
        let cfg = mccfr::Config { minutes: a[2].parse().unwrap(), rake: Rake::MICRO, threads: 4, seed: 1 };
        mccfr::train(&bk, &cfg, Path::new(&a[3])).unwrap();
    }
    if a.get(1).map(String::as_str) == Some("floptest") {
        let ranges = [
            parse_range("22-99,A2s-ATs,K7s+,Q8s+,J8s+,T8s+,97s+,86s+,75s+,65s,54s,A8o-AJo,KTo+,QTo+,JTo").unwrap(),
            parse_range("22+,A2s+,K5s+,Q8s+,J8s+,T8s+,97s+,87s,76s,65s,A8o+,KTo+,QTo+,JTo").unwrap(),
        ];
        let sz = Sizes {
            bet: [vec![0.33, 0.75], vec![0.75], vec![0.75]],
            raise: [vec![0.75], vec![], vec![]],
            allin_spr: 1.5,
            max_raises: 2,
        };
        let sp = Spot { board: parse_cards(&a[2]).unwrap(), pot: 550, stacks: [9750; 2], bets: [0; 2], to_act: 0, raises: 0, ranges, rake: Rake::MICRO };
        let secs: f32 = a[4].parse().unwrap();
        let mut ex = Solver::new(sp.clone(), &sz, &[]).unwrap();
        println!("exact tree {} MB", ex.memory() >> 20);
        let t = Instant::now();
        let e = ex.solve(2000, Duration::from_secs_f32(secs), 0.005);
        println!("exact: {} iters {:.0?} exploitability {:.2}% pot, EV {:.1} / {:.1}", ex.iters, t.elapsed(), e * 100.0, ex.ev(0), ex.ev(1));
        for ms in [500, 2000, 6000u64] {
            let f = FlopSolver::new(sp.clone(), &sz, &[]).unwrap();
            f.solve(&bk, u32::MAX, Duration::from_millis(ms), 1);
            let sum = |g: &dyn Fn(usize) -> Vec<f32>| {
                let mut v = vec![0.0; 3];
                let mut w = 0.0;
                for (c, x, _) in ex.range_strategy(&[1 - 1]) { let s = g(c); for i in 0..3 { v[i] += x * s[i]; } w += x; }
                v.iter().map(|x| format!("{:.1}", x / w * 100.0)).collect::<Vec<_>>().join("/")
            };
            println!("sampled {ms}ms: {} iters. IP vs check: exact {} sampled {}", f.iterations(), sum(&|c| ex.strategy(&[0], c).unwrap()), sum(&|c| f.strategy(&[0], c).unwrap()));
            // Quality: fix one player's whole flop strategy, let everything else re-optimise exactly.
            if ms == a[3].parse::<u64>().unwrap() {
                for p in 0..2 {
                    let mut l = Solver::new(sp.clone(), &sz, &[]).unwrap();
                    for path in street_paths(&f.root) {
                        if f.at(&path).player == p {
                            l.lock(&path, |c, a| f.strategy(&path, c).unwrap()[a]);
                        }
                    }
                    let e = l.solve(2000, Duration::from_secs_f32(secs), 0.005);
                    println!("  player {p} using sampled flop strategy: EV {:.1} vs {:.1} exact = loses {:.2}% pot (solve error {:.2}%)", l.ev(p), ex.ev(p), (ex.ev(p) - l.ev(p)) / 5.5, e * 100.0);
                }
            }
        }
    }
}
