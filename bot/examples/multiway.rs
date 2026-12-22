//! Checks the multiway solver.
//!
//!   multiway duel N SECONDS   two players, where the right answer is known: EV lost against the
//!                             exact solver (river, turn and flop spots)
//!   multiway trio N SECONDS   three or four players on the river: what each could still gain by
//!                             changing only their own play, next to the same number when
//!                             everyone plays the blueprint (BLUEPRINT=file)
//!   multiway field N SECONDS  the same gain on turns and flops with three and four players, after
//!                             1/16, 1/4 and all of 160,000 iterations; each attack gets SECONDS
//!   multiway draws N SECONDS  how often draws fold to a flop bet, over N seeds
//!   multiway speed            iterations per second in typical spots

use pokey_bot::{abstraction::menu, blueprint::Blueprint, buckets::Buckets, cards::*, game::*, multi::Multi, rng::Rng, solver::*};
use std::time::Duration;

const OOP: &str = "22-JJ,A2s-AQs,K8s+,Q9s+,J8s+,T8s+,97s+,86s+,76s,65s,A9o-AQo,KTo+,QTo+,JTo";
const IP: &str = "55+,A2s+,K7s+,Q8s+,J8s+,T8s+,98s,87s,76s,A7o+,K9o+,QTo+,JTo";
const TIGHT: &str = "22-JJ,ATs-AQs,A5s,KTs+,QTs+,JTs,T9s,98s,87s,76s,AJo-AQo,KQo";

/// Table at the start of `street`, `n` players in for `put` each, everyone `stack` deep.
fn table(n: usize, street: u8, put: i32, stack: i32) -> State {
    let mut s = State::new(&vec![stack; n]);
    s.apply(Action::RaiseTo(put));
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
                let s = table(k, 3, put, stack);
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
            // field SPOTS ATTACK_ITERATIONS PLAYERS STREETS EFFORTS (iterations, or seconds like 8s)
            let list = |i: usize, d: &str| a.get(i).map_or(d, |x| x).split(',').map(|x| x.parse::<u32>().unwrap()).collect::<Vec<_>>();
            for street in list(5, "2,1") {
                for k in list(4, "3,4").into_iter().map(|k| k as usize) {
                    let efforts: Vec<&str> = a.get(6).map_or("2s,8s,30s", |x| x).split(',').collect();
                    let mut sums = vec![[0.0; 5]; efforts.len()];
                    let mut r = Rng::new(street as u64 * 100 + k as u64);
                    for i in 0..n {
                        let mut deck: Vec<u8> = (0..52).collect();
                        r.partial_shuffle(&mut deck, 5);
                        let board = &deck[..street as usize + 2];
                        let (put, stack) = [(250, 10000), (900, 10000), (500, 4000)][i % 3];
                        let s = table(k, street as u8, put, stack);
                        let ranges: Vec<Range> = (0..k).map(|p| parse_range([OOP, TIGHT, IP][p % 3]).unwrap()).collect();
                        for (j, &effort_name) in efforts.iter().enumerate() {
                            let (its, limit) = match effort_name.strip_suffix('s') {
                                Some(x) => (u32::MAX, x.parse().unwrap()),
                                None => (effort_name.parse().unwrap(), 3600.0),
                            };
                            let t = std::time::Instant::now();
                            let m = Multi::new(s, board, &ranges, Rake::MICRO, &[]).unwrap();
                            m.solve(&bk, its, Duration::from_secs_f32(limit), 1);
                            let its = m.iterations();
                            let took = t.elapsed();
                            let g: Vec<_> = (0..k).map(|p| m.gain(&bk, p, effort, 9)).collect();
                            let mean = |f: &dyn Fn(&pokey_bot::multi::Gain) -> f64| g.iter().map(f).sum::<f64>() / k as f64;
                            let x = [mean(&|g| g.total / s.pot() as f64 * 100.0), mean(&|g| g.street / s.pot() as f64 * 100.0), mean(&|g| g.unknown * 100.0), took.as_secs_f64(), g.iter().map(|g| g.total / s.pot() as f64 * 100.0).fold(f64::MIN, f64::max)];
                            (0..5).for_each(|i| sums[j][i] += x[i] / n as f64);
                            println!("street {street}, {k} players {} spr {:.1}: {its} its in {took:.1?}, gain {:.2}% of pot (worst player {:.2}%; {:.2}% on this street alone), {:.1}% unknown, {} blocks", cards_name(board), (stack - put) as f32 / s.pot() as f32, x[0], x[4], x[1], x[2], m.blocks());
                        }
                    }
                    for (e, x) in efforts.iter().zip(sums) {
                        println!("== street {street}, {k} players, {n} spots, effort {e} ({:.1} s): gain {:.2}% of pot (worst player {:.2}%; {:.2}% on this street alone), {:.1}% unknown", x[3], x[0], x[4], x[1], x[2]);
                    }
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
            for k in 3..=6 {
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
