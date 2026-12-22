//! Measures how far the solvers are from true equilibrium.
//!
//!   audit export N        N random river spots as JSON for eval/lp_check.py (an independent solver)
//!   audit sizes N         EV given up by considering only the bot's bet sizes
//!   audit flop N SECONDS  EV lost by the fast flop solver, against exact flop solutions

use pokey_bot::{buckets::Buckets, cards::*, flop::*, game::Rake, rng::Rng, solver::*};
use std::time::{Duration, Instant};

const OOP: &str = "22-JJ,A2s-AQs,K8s+,Q9s+,J8s+,T8s+,97s+,86s+,76s,65s,A9o-AQo,KTo+,QTo+,JTo";
const IP: &str = "55+,A2s+,K7s+,Q8s+,J8s+,T8s+,98s,87s,76s,A7o+,K9o+,QTo+,JTo";

fn spot(r: &mut Rng, cards: usize, pot: i32, stack: i32, ranges: [Range; 2], rake: Rake) -> Spot {
    let mut deck: Vec<u8> = (0..52).collect();
    r.partial_shuffle(&mut deck, cards);
    Spot { board: deck[..cards].to_vec(), pot, stacks: [stack; 2], bets: [0; 2], to_act: 0, raises: 0, ranges, rake }
}

fn json(n: &Node) -> String {
    let kids: Vec<String> = n
        .kids
        .iter()
        .map(|k| match k {
            Kid::Node(k) => json(k),
            Kid::Show(p) => format!("{{\"show\":[{},{}]}}", p[0], p[1]),
            Kid::Fold(f, p) => format!("{{\"fold\":{f},\"put\":[{},{}]}}", p[0], p[1]),
            Kid::Deal(..) => unreachable!(),
        })
        .collect();
    format!("{{\"player\":{},\"kids\":[{}]}}", n.player, kids.join(","))
}

/// Keep a random share of a range, so the linear program stays small.
fn thin(r: &mut Rng, s: &str, share: f32) -> Range {
    parse_range(s).unwrap().into_iter().map(|w| if r.f32() < share { w * (0.25 + 0.75 * r.f32()) } else { 0.0 }).collect()
}

fn main() {
    let a: Vec<String> = std::env::args().collect();
    let n: usize = a[2].parse().unwrap();
    let mut r = Rng::new(77);
    match a[1].as_str() {
        "export" => {
            let mut out = vec![];
            for i in 0..n {
                let ranges = [thin(&mut r, OOP, 0.22), thin(&mut r, IP, 0.22)];
                let sp = spot(&mut r, 5, 1000, [500, 1000, 2500, 6000][i % 4], ranges.clone(), Rake::NONE);
                let mut s = Solver::new(sp.clone(), &Sizes::default(), &[]).unwrap();
                let ex = s.solve(20_000, Duration::from_secs(4), 0.0002);
                let hands = |p: usize| {
                    let v: Vec<String> = (0..NC)
                        .filter(|&c| ranges[p][c] > 0.0 && !sp.board.contains(&COMBOS[c].0) && !sp.board.contains(&COMBOS[c].1))
                        .map(|c| format!("[{},{},{}]", COMBOS[c].0, COMBOS[c].1, ranges[p][c]))
                        .collect();
                    v.join(",")
                };
                out.push(format!(
                    "{{\"board\":{:?},\"pot\":{},\"hands\":[[{}],[{}]],\"tree\":{},\"ev\":[{},{}],\"exploitability\":{}}}",
                    sp.board, sp.pot, hands(0), hands(1), json(&s.root), s.ev(0), s.ev(1), ex * sp.pot as f32
                ));
            }
            println!("[{}]", out.join(",\n"));
        }
        "sizes" => {
            // One player keeps the bot's sizes while the opponent may use a much richer set.
            let turn = Sizes { bet: [vec![], vec![0.5, 1.0], vec![0.75]], raise: [vec![], vec![0.75], vec![0.75]], allin_spr: 2.0, max_raises: 2 };
            let river = Sizes::default();
            let fine = vec![0.2, 0.33, 0.5, 0.75, 1.0, 1.5, 2.2];
            let rich = Sizes { bet: [vec![], vec![0.25, 0.5, 0.75, 1.1, 1.7], vec![0.33, 0.75, 1.5]], raise: [vec![], vec![0.6, 1.2], vec![0.75]], allin_spr: 9.0, max_raises: 2 };
            let rich_river = Sizes { bet: [vec![], vec![], fine], raise: [vec![], vec![], vec![0.5, 0.9, 1.5]], allin_spr: 99.0, max_raises: 3 };
            for (name, cards, small, big) in [("river", 5, &river, &rich_river), ("turn", 4, &turn, &rich)] {
                let mut loss = [0.0f32; 2];
                let mut worst = 0.0f32;
                for i in 0..n {
                    let ranges = [parse_range(OOP).unwrap(), parse_range(IP).unwrap()];
                    let sp = spot(&mut r, cards, 1300, [2600, 5200, 9300][i % 3], ranges, Rake::NONE);
                    let ev = |s: [&Sizes; 2]| {
                        let mut x = Solver::with_sizes(sp.clone(), s, &[]).unwrap();
                        let e = x.solve(3000, Duration::from_secs(12), 0.001);
                        (x.ev(0), x.ev(1), e)
                    };
                    let full = ev([big, big]);
                    let l = [(full.0 - ev([small, big]).0) / 13.0, (full.1 - ev([big, small]).1) / 13.0];
                    println!("{name} {} stack {}: bot sizes cost OOP {:+.2}% / IP {:+.2}% of pot (solve error {:.2}%)", cards_name(&sp.board), sp.stacks[0] / 100, l[0], l[1], full.2 * 100.0);
                    (0..2).for_each(|p| loss[p] += l[p]);
                    worst = worst.max(l[0]).max(l[1]);
                }
                println!("{name}: average cost {:.2}% of pot, worst {:.2}%", (loss[0] + loss[1]) / (2 * n) as f32, worst);
            }
        }
        "flop" => {
            let secs: f32 = a[3].parse().unwrap();
            let bk = Buckets::load_or_build(&std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("data/cache"));
            let sz = Sizes { bet: [vec![0.33, 0.75], vec![0.75], vec![0.75]], raise: [vec![0.75], vec![], vec![]], allin_spr: 1.5, max_raises: 2 };
            let (mut tot, mut cnt) = (0.0, 0);
            for i in 0..n {
                let (o, p, pot, st) = [
                    ("99+,ATs+,A5s-A4s,KTs+,QJs,AQo+", "66-JJ,A9s-AQs,KTs+,QTs+,JTs,T9s,98s,AQo", 2300, 8900),
                    ("22-99,ATs-A8s,KTs-KQs,QTs+,J9s+,T9s,98s,87s,76s,AJo", "77+,ATs+,KTs+,QJs,JTs,AJo+,KQo", 1100, 4500),
                ][i % 2];
                let sp = spot(&mut r, 3, pot, st, [parse_range(o).unwrap(), parse_range(p).unwrap()], Rake::MICRO);
                let mut ex = Solver::new(sp.clone(), &sz, &[]).unwrap();
                let e = ex.solve(2000, Duration::from_secs_f32(secs), 0.002);
                let mut line = format!("{} pot {} (exact to {:.2}%):", cards_name(&sp.board), pot / 100, e * 100.0);
                for ms in [500u64, 1500, 5000] {
                    let t = Instant::now();
                    let f = FlopSolver::new(sp.clone(), &sz, &[]).unwrap();
                    f.solve(&bk, u32::MAX, Duration::from_millis(ms), 1);
                    let mut l = [0.0; 2];
                    // Play the fast solver's flop strategy; everything after re-optimises exactly.
                    for (q, l) in l.iter_mut().enumerate() {
                        let mut x = Solver::new(sp.clone(), &sz, &[]).unwrap();
                        for path in street_paths(&f.root).into_iter().filter(|p| f.at(p).player == q) {
                            x.lock(&path, |c, a| f.strategy(&path, c).unwrap()[a]);
                        }
                        x.solve(2000, Duration::from_secs_f32(secs), 0.002);
                        *l = (ex.ev(q) - x.ev(q)) / pot as f32 * 100.0;
                    }
                    line += &format!("  {ms}ms/{} its {:+.2}%/{:+.2}%", f.iterations(), l[0], l[1]);
                    if ms == 1500 {
                        tot += l[0] + l[1];
                        cnt += 2;
                    }
                    let _ = t;
                }
                println!("{line}");
            }
            println!("average loss at 1.5 s: {:.2}% of pot", tot / cnt as f32);
        }
        _ => panic!("export, sizes or flop"),
    }
}
