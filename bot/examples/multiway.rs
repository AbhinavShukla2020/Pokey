//! Checks the multiway solver.
//!
//!   multiway duel N SECONDS   two players, where the right answer is known: EV lost against the
//!                             exact solver (river, turn and flop spots)
//!   multiway trio N SECONDS   three or four players on the river: what each could still gain by
//!                             changing only their own play, next to the same number when
//!                             everyone plays the blueprint (BLUEPRINT=file)
//!   multiway field SPOTS ATTACK_ITERATIONS PLAYERS STREETS EFFORTS
//!                             the same gain for any number of players and street (3 river, 2 turn, 1 flop):
//!                             raised, 3-bet, short, limped and uneven stacks in turn. Efforts are
//!                             iterations, or processor seconds like 50c. The attacker sees every hand
//!                             and card of the next street; the figure that groups them is shown beside it
//!   multiway draws N SECONDS  how often draws fold to a flop bet, over N seeds
//!   multiway floor N         how few iterations still get clear decisions right, over N seeds
//!   multiway speed            iterations per second in typical spots

use pokey_bot::{abstraction::menu, blueprint::Blueprint, buckets::Buckets, cards::*, game::*, multi::Multi, rng::Rng, solver::*};
use std::time::Duration;

const OOP: &str = "22-JJ,A2s-AQs,K8s+,Q9s+,J8s+,T8s+,97s+,86s+,76s,65s,A9o-AQo,KTo+,QTo+,JTo";
const IP: &str = "55+,A2s+,K7s+,Q8s+,J8s+,T8s+,98s,87s,76s,A7o+,K9o+,QTo+,JTo";
const TIGHT: &str = "22-JJ,ATs-AQs,A5s,KTs+,QTs+,JTs,T9s,98s,87s,76s,AJo-AQo,KQo";

/// Table at the start of `street`, `n` players in for `put` each, everyone `stack` deep.
fn table(n: usize, street: u8, put: i32, stack: i32) -> State {
    uneven(&vec![stack; n], street, put)
}

fn uneven(stacks: &[i32], street: u8, put: i32) -> State {
    let mut s = State::new(stacks);
    s.apply(if put > BB { Action::RaiseTo(put) } else { Action::Call });
    while s.street < street {
        s.apply(Action::Call);
    }
    s
}

/// Action `a` of a node, in the order the multiway tree keeps them.
fn b_act(s: &State, a: usize) -> Action {
    let m = menu(s);
    let mut v = m.act[..m.n].to_vec();
    v.sort_by_key(|a| match a { Action::Fold => -2, Action::Call => -1, Action::RaiseTo(x) => *x });
    v[a]
}

/// Processor time used so far by all threads. Unlike the clock, it does not depend on what else is running.
fn cpu_seconds() -> f64 {
    unsafe extern "C" {
        fn clock() -> u64;
    }
    // SAFETY: standard C function without arguments; ticks are microseconds on macOS and Linux.
    unsafe { clock() as f64 / 1e6 }
}

fn main() {
    let a: Vec<String> = std::env::args().collect();
    let bk = Buckets::load_or_build(&std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("data/cache"));
    let num = |i: usize| a.get(i).map_or(1.0, |x| x.parse::<f32>().unwrap());
    let effort = a.get(3).and_then(|x| x.parse::<f32>().ok()).unwrap_or(0.0).max(10_000.0) as u32;
    let (n, secs) = (num(2) as usize, Duration::from_secs_f32(num(3)));
    let mut r = Rng::new(5);
    let mut deal = |k: usize| {
        let mut deck: Vec<u8> = (0..52).collect();
        r.partial_shuffle(&mut deck, k);
        deck[..k].to_vec()
    };
    match a[1].as_str() {
        "duel" => {
            for (name, cards) in [("river", 5), ("turn", 4), ("flop", 3)] {
                for i in 0..n {
                    let board = deal(cards);
                    let (put, stack) = [(1000, 3000), (600, 3500), (900, 2500)][i % 3];
                    let s = table(2, cards as u8 - 2, put, stack);
                    let ranges = [parse_range(if cards == 3 { TIGHT } else { OOP }).unwrap(), parse_range(if cards == 3 { TIGHT } else { IP }).unwrap()];
                    let spot = Spot { board: board.clone(), pot: 2 * put, stacks: [stack - put; 2], bets: [0; 2], to_act: 0, raises: 0, ranges: ranges.clone(), rake: Rake::MICRO };
                    let sz = Sizes { bet: [vec![0.33, 0.75], vec![0.5], vec![0.75]], raise: [vec![0.75], vec![0.75], vec![0.75]], allin_spr: 1.5, max_raises: 2 };
                    let exact = |f: &dyn Fn(&mut Solver)| {
                        let mut x = Solver::new(spot.clone(), &sz, &[]).unwrap();
                        f(&mut x);
                        let e = x.solve(3000, Duration::from_secs(if cards == 3 { 15 } else { 5 }), 0.001);
                        (x, e)
                    };
                    let (full, err) = exact(&|_| ());
                    // Same menu as the exact tree.
                    let find = |root: &Node, h: &[Action]| -> Vec<Action> {
                        let conv = |a: &Act| match *a { Act::Fold => Action::Fold, Act::Call => Action::Call, Act::To(x) => Action::RaiseTo(x) };
                        let mut n = root;
                        for a in h {
                            let i = n.acts.iter().position(|x| conv(x) == *a).unwrap();
                            let Kid::Node(k) = &n.kids[i] else { panic!() };
                            n = k;
                        }
                        n.acts.iter().map(conv).collect()
                    };
                    let m = Multi::with_menu(s, &board, &ranges, Rake::MICRO, 9999, &|_, h| find(&full.root, h)).unwrap();
                    m.solve(&bk, u32::MAX, secs, 1);
                    let mut loss = [0.0; 2];
                    for (q, l) in loss.iter_mut().enumerate() {
                        let (x, _) = exact(&|x| {
                            for path in pokey_bot::flop::street_paths(&full.root).into_iter().filter(|p| full.at(p).player == q) {
                                x.lock(&path, |c, a| m.strategy(&path, c).map_or(0.0, |v| v[a]));
                            }
                        });
                        *l = (full.ev(q) - x.ev(q)) / (2 * put) as f32 * 100.0;
                    }
                    let g: Vec<f64> = (0..2).map(|p| m.gain(&bk, p, effort, 9).total / (2 * put) as f64 * 100.0).collect();
                    println!("{name} {} spr {:.1}: {} its, loses {:+.2}% / {:+.2}% of pot (exact to {:.2}%), attackers gain {:+.2}% / {:+.2}%", cards_name(&board), (stack - put) as f32 / (2 * put) as f32, m.iterations(), loss[0], loss[1], err * 100.0, g[0], g[1]);
                }
            }
        }
        "trio" => {
            let file = std::env::var("BLUEPRINT").unwrap_or(concat!(env!("CARGO_MANIFEST_DIR"), "/data/blueprint.bin").into());
            let bp = Blueprint::load(std::path::Path::new(&file)).expect("blueprint");
            let (mut sums, mut count) = ([0.0; 2], 0);
            for i in 0..n {
                let k = 3 + i % 2;
                let board = deal(5);
                let (put, stack) = [(500, 3000), (800, 2500), (300, 4000)][i % 3];
                let mut s = table(k, 3, put, stack);
                s.see(&board);
                let ranges: Vec<Range> = (0..k).map(|p| parse_range([OOP, TIGHT, IP, OOP][p]).unwrap()).collect();
                let m = Multi::new(s, &board, &ranges, Rake::MICRO, &[]).unwrap();
                m.solve(&bk, u32::MAX, secs, 1);
                let mut b = Multi::with_menu(s, &board, &ranges, Rake::MICRO, 100_000, &|s, _| {
                    let m = menu(s);
                    m.act[..m.n].to_vec()
                })
                .unwrap();
                let row = bk.row(&board);
                for (path, st) in b.states() {
                    let me = menu(&st);
                    let play: Vec<Option<Vec<f32>>> =
                        (0..NC).map(|c| if row.get(COMBOS[c].0, COMBOS[c].1) >= pokey_bot::buckets::K { None } else { bp.strategy(&st, &me, row.get(COMBOS[c].0, COMBOS[c].1)).map(|p| p[..me.n].to_vec()) }).collect();
                    b.lock(&path, |c, a| play[c].as_ref().map_or(1.0, |p| p[me.act[..me.n].iter().position(|x| *x == b_act(&st, a)).unwrap()]));
                }
                let mut say = |m: &Multi, which: usize| {
                    let g: Vec<f64> = (0..k).map(|p| m.gain(&bk, p, 40_000, 9).total / s.pot() as f64 * 100.0).collect();
                    sums[which] += g.iter().sum::<f64>();
                    g.iter().map(|x| format!("{x:+.2}%")).collect::<Vec<_>>().join(" ")
                };
                let (x, y) = (say(&m, 0), say(&b, 1));
                count += k;
                println!("{k} players {}: {} nodes, {} its, each could gain {x} of pot; blueprint {y}", cards_name(&board), m.nodes.len(), m.iterations());
            }
            println!("average: solver {:.2}% of pot, blueprint {:.2}%", sums[0] / count as f64, sums[1] / count as f64);
        }
        "field" => {
            // field SPOTS ATTACK_ITERATIONS PLAYERS STREETS EFFORTS (iterations, or processor seconds like 20c)
            let list = |i: usize, d: &str| a.get(i).map_or(d, |x| x).split(',').map(|x| x.parse::<u32>().unwrap()).collect::<Vec<_>>();
            for street in list(5, "2,1") {
                for k in list(4, "3,4").into_iter().map(|k| k as usize) {
                    let efforts: Vec<&str> = a.get(6).map_or("10c,40c,160c", |x| x).split(',').collect();
                    let mut sums = vec![[0.0; 6]; efforts.len()];
                    let mut r = Rng::new(street as u64 * 100 + k as u64);
                    for i in 0..n {
                        let mut deck: Vec<u8> = (0..52).collect();
                        r.partial_shuffle(&mut deck, 5);
                        let board = &deck[..street as usize + 2];
                        // Raised, 3-bet, short, limped, and raised with uneven stacks.
                        let (put, stack) = [(250, 10000), (900, 10000), (500, 4000), (100, 10000), (300, 0)][i % 5];
                        let s = if stack > 0 { table(k, street as u8, put, stack) } else { uneven(&[10000, 3000, 6000, 1500, 10000, 4000, 8000, 2500][..k], street as u8, put) };
                        let ranges: Vec<Range> = (0..k).map(|p| parse_range([OOP, TIGHT, IP][p % 3]).unwrap()).collect();
                        for (j, &effort_name) in efforts.iter().enumerate() {
                            let t = std::time::Instant::now();
                            let m = Multi::new(s, board, &ranges, Rake::MICRO, &[]).unwrap();
                            let cpu = effort_name.strip_suffix('c').map(|x| x.parse::<f64>().unwrap());
                            if let Some(cpu) = cpu {
                                // Find the speed on a throwaway copy, then solve in one go.
                                let trial = Multi::new(s, board, &ranges, Rake::MICRO, &[]).unwrap();
                                let start = cpu_seconds();
                                trial.solve(&bk, 2000, Duration::from_secs(600), 1);
                                let each = (cpu_seconds() - start) / 2000.0;
                                m.solve(&bk, ((cpu / each) as u32).max(1000), Duration::from_secs(3600), 1);
                            } else {
                                m.solve(&bk, effort_name.parse().unwrap(), Duration::from_secs(3600), 1);
                            }
                            let its = m.iterations();
                            let took = t.elapsed();
                            let g: Vec<_> = (0..k).map(|p| m.gain(&bk, p, effort, 9)).collect();
                            let mean = |f: &dyn Fn(&pokey_bot::multi::Gain) -> f64| g.iter().map(f).sum::<f64>() / k as f64;
                            let x = [mean(&|g| g.total / s.pot() as f64 * 100.0), mean(&|g| g.street / s.pot() as f64 * 100.0), mean(&|g| g.unknown * 100.0), took.as_secs_f64(), g.iter().map(|g| g.total / s.pot() as f64 * 100.0).fold(f64::MIN, f64::max), mean(&|g| g.shared / s.pot() as f64 * 100.0)];
                            (0..6).for_each(|i| sums[j][i] += x[i] / n as f64);
                            println!("street {street}, {k} players {} spr {:.1}: {its} its in {took:.1?}, gain {:.2}% of pot (worst player {:.2}%; grouping hands as we do {:.2}%; {:.2}% on this street alone), {:.1}% unknown, {} blocks", cards_name(board), s.stack.iter().max().unwrap().to_owned() as f32 / s.pot() as f32, x[0], x[4], x[5], x[1], x[2], m.blocks());
                        }
                    }
                    for (e, x) in efforts.iter().zip(sums) {
                        println!("== street {street}, {k} players, {n} spots, effort {e} ({:.1} s): gain {:.2}% of pot (worst player {:.2}%; grouping hands as we do {:.2}%; {:.2}% on this street alone), {:.1}% unknown", x[3], x[0], x[4], x[5], x[1], x[2]);
                    }
                }
            }
        }
        "floor" => {
            // floor SEEDS: how often clear decisions come out badly wrong after a given number of iterations
            let weak = "88,77,66,44,JT,T8,87,76,64";
            let wide = "22+,A2s+,K8s+,Q9s+,J8s+,T8s+,97s+,86s+,76s,65s,A9o+,KTo+,QTo+,JTo";
            // Street, chips in, stack, line, ranges, whose hand it is by its place in the line, and hands with the
            // right answer: folds, or does not.
            type Case<'a> = (&'a str, &'a str, i32, i32, Vec<Action>, Vec<&'a str>, Vec<(&'a str, bool)>);
            use Action::*;
            let cases: Vec<Case> = vec![
                ("river 3", "Ks9h5d3c2s", 500, 4000, vec![Call, RaiseTo(500), Call], vec!["AK,KQ,KJ,QQ,JJ,TT,QJ,JT,99,88", weak, "AA,AK,KQ,99,55,K9s,33"], vec![("AcKc", false), ("QcJc", true)]),
                ("flop 3", "Ks7s2d", 300, 10000, vec![RaiseTo(600)], vec![wide; 3], vec![("KhKd", false), ("AhKh", false), ("AsJs", false), ("Jh6h", true)]),
                ("turn 4", "Ks7s2d9h", 300, 10000, vec![RaiseTo(800)], vec![wide; 4], vec![("KhKd", false), ("AhKh", false), ("5h4h", true)]),
                ("flop 5", "Ks9h5d", 300, 10000, vec![RaiseTo(750)], vec![wide; 5], vec![("9c9d", false), ("AhKh", false), ("7c6h", true)]),
                ("river 5", "Ks9h5d3c2s", 300, 10000, vec![RaiseTo(750), Call], vec![wide; 5], vec![("9c9d", false), ("QcJc", true)]),
                ("flop 8", "Ks9h5d", 300, 10000, vec![RaiseTo(1200), Call], vec![wide; 8], vec![("9c9d", false), ("8c7h", true)]),
                ("turn 8", "Ks9h5d3c", 300, 10000, vec![RaiseTo(1200), Call], vec![wide; 8], vec![("9c9d", false), ("QcJc", true)]),
            ];
            for (name, board, put, stack, line, ranges, hands) in cases {
                let board = parse_cards(board).unwrap();
                let s = table(ranges.len(), board.len() as u8 - 2, put, stack);
                let ranges: Vec<Range> = ranges.iter().map(|r| parse_range(r).unwrap()).collect();
                for its in [100, 300, 1000, 3000] {
                    let (mut bad, mut worst, mut time, mut nodes) = (0, 0.0f32, 0.0, 0);
                    for seed in 0..n as u64 {
                        let m = Multi::new(s, &board, &ranges, Rake::MICRO, &line).unwrap();
                        let t = cpu_seconds();
                        m.solve(&bk, its, Duration::from_secs(600), seed);
                        time += cpu_seconds() - t;
                        nodes = m.nodes.len();
                        let mut path = vec![];
                        for a in &line {
                            path.push(m.at(&path).acts.iter().position(|x| x == a).unwrap());
                        }
                        for (h, folds) in &hands {
                            let c = parse_cards(h).unwrap();
                            if let Some(v) = m.strategy(&path, combo(c[0], c[1])) {
                                let off = if *folds { 1.0 - v[0] } else { v[0] };
                                bad += (off > 0.1) as usize;
                                worst = worst.max(off);
                            }
                        }
                    }
                    println!("{name} players, {nodes} nodes, {its} its ({:.1} processor seconds): {bad} of {} clear answers off by over 10%, worst {:.0}%", time / n as f64, n * hands.len(), worst * 100.0);
                }
            }
        }
        "draws" => {
            // draws SEEDS SECONDS: how often draws fold to a bet on two-tone flops, by number of players
            let hands = ["6h5h", "7h6h", "8h7h", "Jh8h", "QhTh", "Ah5h", "JhTd", "QsJd", "8s7s", "9s9d", "AcKd", "5c5s"];
            for board in ["Ks9h4h", "Tc8h3h", "Ah7h2c"] {
                let bd = parse_cards(board).unwrap();
                for frac in [0.33, 0.67] {
                    for k in 2..=4 {
                        let s = table(k, 1, 300, 10000);
                        let bet = Action::RaiseTo((s.pot() as f32 * frac) as i32);
                        // The first player bets, everyone folds or calls in turn; the hand is held by the second.
                        let ranges: Vec<Range> = (0..k).map(|p| parse_range([IP, OOP, IP, OOP][p]).unwrap()).collect();
                        let mut rows = vec![vec![]; hands.len()];
                        for seed in 0..n as u64 {
                            let m = Multi::new(s, &bd, &ranges, Rake::MICRO, &[bet]).unwrap();
                            m.solve(&bk, u32::MAX, secs, seed);
                            let i = m.at(&[]).acts.iter().position(|a| *a == bet).unwrap();
                            for (h, r) in hands.iter().zip(&mut rows) {
                                let c = parse_cards(h).unwrap();
                                r.push(m.strategy(&[i], combo(c[0], c[1])).map_or("  -".into(), |v| format!("{:3.0}", v[0] * 100.0)));
                            }
                        }
                        println!("{board}, {k} players, bet {frac} of pot, fold %: {}", hands.iter().zip(&rows).map(|(h, r)| format!("{h} {}", r.join("/"))).collect::<Vec<_>>().join("  "));
                    }
                }
            }
        }
        _ => {
            for k in 3..=8 {
                for street in 1..=3 {
                    let s = table(k, street, 300, 10000);
                    let ranges: Vec<Range> = (0..k).map(|p| parse_range([OOP, TIGHT, IP][p % 3]).unwrap()).collect();
                    let t = std::time::Instant::now();
                    let m = Multi::new(s, &deal(street as usize + 2), &ranges, Rake::MICRO, &[]).unwrap();
                    let built = t.elapsed();
                    m.solve(&bk, u32::MAX, Duration::from_secs(1), 1);
                    println!("{k} players street {street}: {} nodes built in {:.0?}, {} its/s", m.nodes.len(), built, m.iterations());
                }
            }
        }
    }
}
