//! Compares the fast multiway solver with exact numbers. Run with RAYON_NUM_THREADS=3.
//!
//!   pokey-exact rivers [SECONDS,..]   full ranges, three players (and one spot with four)
//!   pokey-exact turns [SECONDS,..]    narrow ranges, every river dealt
//!   pokey-exact draws SECONDS SEEDS   draws facing a bet on the turn: folding too often?
//!
//! Gains are the most one player could win by changing only their own play, in % of the pot.

use pokey_bot::{buckets::Buckets, cards::*, game::*};
use pokey_exact::{fast::Multi, *};
use std::time::{Duration, Instant};

const OOP: &str = "22-JJ,A2s-AQs,K8s+,Q9s+,J8s+,T8s+,97s+,86s+,76s,65s,A9o-AQo,KTo+,QTo+,JTo";
const IP: &str = "55+,A2s+,K7s+,Q8s+,J8s+,T8s+,98s,87s,76s,A7o+,K9o+,QTo+,JTo";
const TIGHT: &str = "22-JJ,ATs-AQs,A5s,KTs+,QTs+,JTs,T9s,98s,87s,76s,AJo-AQo,KQo";

struct Spot {
    name: &'static str,
    board: &'static str,
    put: i32,
    stacks: Vec<i32>,
    ranges: Vec<String>,
}

fn table(stacks: &[i32], put: i32, street: u8) -> State {
    let mut s = State::new(stacks);
    s.apply(Action::RaiseTo(put));
    while s.street < street {
        s.apply(Action::Call);
    }
    s
}

fn pct(v: &[f64], pot: f64) -> String {
    v.iter().map(|x| format!("{:.2}", x / pot * 100.0)).collect::<Vec<_>>().join("/")
}
fn worst(v: &[f64]) -> f64 {
    v.iter().copied().fold(f64::MIN, f64::max)
}
fn cb(h: &str) -> usize {
    let c = parse_cards(h).unwrap();
    combo(c[0], c[1])
}

fn compare(bk: &Buckets, sp: &Spot, secs: &[f32], solve: f64) {
    let board = parse_cards(sp.board).unwrap();
    let s = table(&sp.stacks, sp.put, board.len() as u8 - 2);
    let ranges: Vec<Range> = sp.ranges.iter().map(|r| parse_range(r).unwrap()).collect();
    let rake = Rake::MICRO;
    let pot = s.pot() as f64;
    let make = || Multi::new(s, &board, &ranges, rake, &[]).unwrap();
    let shape = make();
    let build = || Exact::new(s, &board, &ranges, rake, &|_, p| shape.at(p).acts.clone(), &later_menu);
    let mut x = build();
    let t = Instant::now();
    println!("\n{} {} | pot {pot} stacks {:?} | {:?} combos | {} nodes on the street, {} in all", sp.name, sp.board, &s.stack[..s.n as usize], x.seats.iter().map(|&p| x.hands[p].w.len()).collect::<Vec<_>>(), shape.nodes.len(), x.nodes.len());
    let mut evs = vec![];
    for &sec in secs {
        let m = make();
        m.solve(bk, u32::MAX, Duration::from_secs_f32(sec), 1);
        let est: Vec<_> = x.seats.iter().map(|&p| m.gain(bk, p, 40_000, 9)).collect();
        let f = Fast::new(&x, &m, bk);
        let g = x.gains(&f, true);
        let of = |f: &dyn Fn(&Gain) -> f64| g.iter().map(f).collect::<Vec<_>>();
        let total = of(&|g| g.total);
        let e: Vec<f64> = est.iter().map(|g| g.total).collect();
        println!("  {sec:>4} s {:>7} its | worst exact {:.2}% estimate {:.2}% | exact {} estimate {}", m.iterations(), worst(&total) / pot * 100.0, worst(&e) / pot * 100.0, pct(&total, pot), pct(&e, pot));
        if board.len() == 4 {
            println!("         turn alone: exact {} estimate {} | river alone: exact {} | unknown {}", pct(&of(&|g| g.street), pot), pct(&est.iter().map(|g| g.street).collect::<Vec<_>>(), pot), pct(&of(&|g| g.later), pot), est.iter().map(|g| format!("{:.1}%", g.unknown * 100.0)).collect::<Vec<_>>().join("/"));
        }
        evs = of(&|g| g.ev);
        if board.len() == 4 && solve > 0.0 && sec == secs[secs.len() - 1] {
            // At the table the river is solved again when it comes: keep the turn play, solve every river.
            let mut y = build();
            y.fixed = f.first();
            y.solve(3000, Duration::from_secs_f64(solve / 3.0), pot * 0.002);
            let g: Vec<f64> = y.gains(&Solved, false).iter().map(|g| g.total).collect();
            println!("         same turn play, every river then solved exactly ({} its): {}", y.iter, pct(&g, pot));
        }
    }
    if solve > 0.0 {
        let left = x.solve(3000, Duration::from_secs_f64(solve), pot * if board.len() == 4 { 0.002 } else { 0.001 });
        let v: Vec<f64> = x.seats.iter().map(|&p| x.ev(p, &Solved, [false; 2])).collect();
        println!("  exact solve: {} its, worst gain {:.2}% | values {} | fast values {}", x.iter, left / pot * 100.0, pct(&v, pot), pct(&evs, pot));
    }
    println!("  [{:.0?}]", t.elapsed());
}

fn main() {
    let a: Vec<String> = std::env::args().collect();
    let bk = Buckets::load_or_build(&std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../data/cache"));
    let secs: Vec<f32> = a.get(2).map_or("1,5,30", |x| x).split(',').map(|x| x.parse().unwrap()).collect();
    let solve: f64 = a.get(3).map_or(120.0, |x| x.parse().unwrap());
    let only = std::env::var("ONLY").unwrap_or_default();
    let wide = || vec![OOP.to_string(), TIGHT.into(), IP.into()];
    match a[1].as_str() {
        "rivers" => {
            let narrow: Vec<String> = ["KK,99,KQs,KJs,QJs,JTs,A5s,T9s", "55,KQs,KTs,ATs,QJs,87s,A9s", "KK,AKs,KTs,QTs,98s,A4s,JTs", "TT,AQs,KJs,QJs,87s,A5s,K9s"].map(String::from).to_vec();
            let spots = [
                Spot { name: "dry", board: "Ks8d4c2h7s", put: 500, stacks: vec![3000; 3], ranges: wide() },
                Spot { name: "flush", board: "Jh9h4c3hQd", put: 800, stacks: vec![4000; 3], ranges: wide() },
                Spot { name: "paired, deep", board: "QsQd7c4h2s", put: 300, stacks: vec![10000; 3], ranges: wide() },
                Spot { name: "straights", board: "Ts9s8d3c2h", put: 1000, stacks: vec![3000; 3], ranges: wide() },
                Spot { name: "one short stack", board: "AhTh6c5d3s", put: 600, stacks: vec![5000, 1100, 5000], ranges: wide() },
                Spot { name: "one already all-in", board: "Kc9d6s6h2c", put: 900, stacks: vec![5000, 900, 5000], ranges: wide() },
                Spot { name: "four players, small ranges", board: "Ks9h5d3cTs", put: 500, stacks: vec![2500; 4], ranges: narrow },
            ];
            spots.iter().filter(|s| s.name.contains(&only)).for_each(|s| compare(&bk, s, &secs, solve));
        }
        "turns" => {
            let spots = [
                Spot { name: "dry", board: "Kh7d2c4s", put: 600, stacks: vec![3000; 3], ranges: ["77,44,KQs,KJs,KTs,A7s,87s,76s,A5s,JTs,QJs", "22,KQs,KJo,A7s,78s,65s,A3s,QTs,99", "KK,77,AKs,KQo,KJs,65s,A5s,QJs,JJ"].map(String::from).to_vec() },
                Spot { name: "two-tone", board: "Qh8h4c2s", put: 600, stacks: vec![4000; 3], ranges: DRAWS.map(String::from).to_vec() },
                Spot { name: "deep", board: "Qh8h4c2s", put: 600, stacks: vec![8600; 3], ranges: DRAWS.map(String::from).to_vec() },
                Spot { name: "paired", board: "9s9d5hKc", put: 1000, stacks: vec![4000; 3], ranges: ["55,A9s,T9s,KQs,KJs,QJs,JTs,87s,77,A5s", "98s,KQs,KTs,AJs,QTs,66,88,76s", "KK,J9s,AKs,KJo,A5s,QJs,TT,87s"].map(String::from).to_vec() },
                Spot { name: "flush, one short", board: "Jh9h5c3h", put: 700, stacks: vec![4000, 1500, 4000], ranges: ["55,JTs,KJs,A9s,AhKh,Ah2h,8h7h,QhTh,QTs,T8s,AhKd,AhQc", "99,QJs,J8s,KhQh,7h6h,T9s,AhTc,QTs,KTs", "JJ,AJs,KJo,Ah5h,KhTh,Th8h,AhKs,T8s,87s,TT"].map(String::from).to_vec() },
                Spot { name: "connected, shallow", board: "Ts8d7h3c", put: 1200, stacks: vec![3600; 3], ranges: ["88,JTs,T9s,A8s,J9s,65s,QJs,97s,A9s,KQs", "77,KTs,T7s,96s,QJs,98s,AJs,J8s,66", "TT,ATs,KTo,J9s,A9s,QJs,JJ,54s"].map(String::from).to_vec() },
            ];
            spots.iter().filter(|s| s.name.contains(&only)).for_each(|s| compare(&bk, s, &secs, solve));
        }
        "draws" => draws(&bk, secs[0], solve as u64),
        _ => panic!("rivers, turns or draws"),
    }
}

const DRAWS: [&str; 3] = [
    "88,44,AQs,KQs,QJs,QTs,A8s,Ah5h,Th9h,JTs,J9s,65s,KdJd",
    "22,65s,KQs,QJs,Q9s,98s,Ah3h,AhJh,KhTh,7h6h,JhTh,JTs,J9s,T9s,99",
    "QQ,AQs,KQs,QTs,JJ,Ah7h,Kh9h,Jh9h,65s,JTs,T9s,A8s",
];

fn draws(bk: &Buckets, secs: f32, seeds: u64) {
    // Flush draws, then straight draws: on the first board 65 has eight outs (3 or 7) and JT four; on
    // the second JT, 76 and T7 are open-ended.
    let spots = [("Qh8h4c2s", DRAWS, ["Ah3h", "KhTh", "7h6h", "JhTh", "6d5d", "6c5c", "JdTd"], ["Ah7h", "Kh9h", "Jh9h", "6h5h", "6d5d", "6c5c", "JdTd"]),
        ("Kd9d8s3c", ["99,33,AKs,KQs,KJs,K9s,Ad5d,JTs,QJs,76s,A9s,QdTd,K8s", "88,KQs,KTs,A9s,T9s,AdTd,Ad4d,QdJd,7d6d,JTs,76s,T7s,JJ", "KK,AKs,KJs,QQ,Ad6d,Qd2d,JdTd,7d5d,JTs,76s,98s"], ["AdTd", "Ad4d", "QdJd", "7d6d", "JhTh", "7h6h", "Tc7c"], ["Ad6d", "Qd2d", "JdTd", "7d5d", "JhTh", "7h6h", "7c6c"])];
    for (b, r, second, third) in spots {
        let board = parse_cards(b).unwrap();
        let ranges: Vec<Range> = r.iter().map(|r| parse_range(r).unwrap()).collect();
        for stack in [3000, 8000] {
            let s = table(&[stack; 3], 600, 2);
            let pot = s.pot() as f64;
            for frac in [1.0 / 3.0, 2.0 / 3.0] {
                // First player checks or makes this bet; a bet may be raised once. Others may bet when checked to.
                let bet = (pot * frac) as i32;
                let menu = |s: &State| {
                    let mut v = if s.to_call() > 0 { vec![Action::Fold, Action::Call] } else { vec![Action::Call] };
                    if s.can_raise() && s.raises < 2 {
                        let to = if s.raises == 0 { bet } else { s.cur_bet + ((s.pot() + s.to_call()) as f32 * 0.75) as i32 };
                        v.push(Action::RaiseTo(if to as f32 > 0.7 * s.max_to() as f32 { s.max_to() } else { to }));
                    }
                    v
                };
                let mut x = Exact::new(s, &board, &ranges, Rake::MICRO, &|s, _| menu(s), &later_menu);
                let t = Instant::now();
                let left = x.solve(400, Duration::from_secs(900), pot * 0.002);
                println!("\n{b}, {stack} deep, bet {bet} into {pot} | {:?} combos, {} nodes | exact solve {} its, {:.2}% left, {:.0?}", x.hands.iter().map(|h| h.w.len()).collect::<Vec<_>>(), x.nodes.len(), x.iter, left / pot * 100.0, t.elapsed());
                let fasts: Vec<Fast> = (0..seeds)
                    .map(|seed| {
                        let m = Multi::with_menu(s, &board, &ranges, Rake::MICRO, 6000, &|s, _| menu(s)).unwrap();
                        m.solve(bk, u32::MAX, Duration::from_secs_f32(secs), seed + 1);
                        let f = Fast::new(&x, &m, bk);
                        println!("  fast seed {seed}: {} its, exact gains {}", m.iterations(), pct(&x.gains(&f, false).iter().map(|g| g.total).collect::<Vec<_>>(), pot));
                        f
                    })
                    .collect();
                for (who, path, list) in [("next to act", vec![1], &second), ("last, after a fold", vec![1, 0], &third), ("last, after a call", vec![1, 1], &third)] {
                    let p = x.nodes[x.find(&path)].state.to_act as usize;
                    // How often the line is reached: total weight of the bet.
                    let bets = |y: &dyn Play| { let t = x.table(&[], y); let h = &x.hands[0]; h.w.iter().zip(&t[1]).map(|(w, b)| w * b).sum::<f64>() / h.w.iter().sum::<f64>() };
                    let freq = |y: &dyn Play, i: usize| x.table(&path, y)[0][i] * 100.0;
                    // What folding gives up: best other action minus folding, in % of the pot. Against fixed play.
                    let cost = |y: &dyn Play, best: bool| -> Vec<f64> { let v = x.actions(&path, y, best); (0..v[0].len()).map(|i| (v[1..].iter().map(|v| v[i]).fold(f64::MIN, f64::max) - v[0][i]) / pot * 100.0).collect() };
                    let ex = cost(&Solved, false);
                    let fa: Vec<(Vec<f64>, Vec<f64>)> = fasts.iter().map(|f| (cost(f, false), cost(f, true))).collect();
                    // When there is a bet, how often the second player then folds or calls.
                    let then = |y: &dyn Play| { let t = x.table(&[1], y); let h = &x.hands[1]; h.w.iter().zip(&t[path.get(1).copied().unwrap_or(0)]).map(|(w, b)| w * b).sum::<f64>() / h.w.iter().sum::<f64>() * if path.len() > 1 { 1.0 } else { 0.0 } };
                    println!("  {who}: first player bets {:.0}% exact, {} fast; the second then does this {:.1}% exact, {} fast", bets(&Solved) * 100.0, fasts.iter().map(|f| format!("{:.0}%", bets(f) * 100.0)).collect::<Vec<_>>().join("/"), then(&Solved) * 100.0, fasts.iter().map(|f| format!("{:.1}%", then(f) * 100.0)).collect::<Vec<_>>().join("/"));
                    println!("    hand  fold% exact / fast by seed      not folding wins (% of pot): in exact play / against fast, own river play fast / best");
                    let mut mean = [0.0; 2];
                    // What the fast solver loses by folding, and by not folding, against its own opponents.
                    let mut lost = [0.0; 2];
                    for h in list {
                        let i = x.hands[p].combo.iter().position(|&c| c == cb(h)).unwrap();
                        let f: Vec<f64> = fasts.iter().map(|f| freq(f, i)).collect();
                        mean[0] += freq(&Solved, i) / list.len() as f64;
                        mean[1] += f.iter().sum::<f64>() / f.len() as f64 / list.len() as f64;
                        for (f, c) in f.iter().zip(&fa) {
                            let share = 1.0 / (fasts.len() * list.len()) as f64;
                            lost[0] += share * f / 100.0 * c.1[i].max(0.0);
                            lost[1] += share * (1.0 - f / 100.0) * (-c.1[i]).max(0.0);
                        }
                        let j = |k: &dyn Fn(&(Vec<f64>, Vec<f64>)) -> f64| fa.iter().map(|x| format!("{:+.1}", k(x))).collect::<Vec<_>>().join(" ");
                        println!("    {h}  {:3.0} / {}   {:+.1} / {} / {}", freq(&Solved, i), f.iter().map(|x| format!("{x:3.0}")).collect::<Vec<_>>().join(" "), ex[i], j(&|x| x.0[i]), j(&|x| x.1[i]));
                    }
                    println!("    mean fold {:.0}% exact, {:.0}% fast; fast play loses {:.2}% of the pot by folding, {:.2}% by not folding", mean[0], mean[1], lost[0], lost[1]);
                }
            }
        }
    }
}
