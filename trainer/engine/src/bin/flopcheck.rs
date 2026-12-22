//! Measures the small flop solver (`pokey_bot::live`) against the exact one on the same betting tree.
//!
//! `flopcheck ref SPOT MINUTES DIR`: solve exactly and keep the flop decisions as a reference.
//! `flopcheck cmp SPOT SECONDS BUCKETS RIVERS DIR`: solve fast and compare at several times.
//! `flopcheck base SPOT MINUTES DIR`: the exact solver stopped at the library's 0.6%, compared likewise.
//! `flopcheck twin SPOT SECONDS`: two fast runs compared with each other.
//! `flopcheck loss SPOT SECONDS,SECONDS MINUTES [SLOW]`: hold one player to the fast flop strategy in
//! the exact solver, let everything else adapt, and see what that costs.
//! Set RAYON_NUM_THREADS for the exact solver.

use pokey_bot::cards::*;
use pokey_bot::flop::street_paths;
use pokey_bot::game::Rake;
use pokey_bot::live::{Config, LiveSolver};
use pokey_bot::solver::*;
use pokey_engine::Engine;
use serde_json::{json, Value};
use std::time::{Duration, Instant};

/// Name, preflop line, seats (out of position first), flop, stack left in bb (0: as the line leaves it),
/// and the least preflop weight a hand needs, which keeps the exact solve within memory.
const SPOTS: &[(&str, &str, [usize; 2], &str, i32, f32)] = &[
    ("srp-utg", "r2.5 f f f f c", [1, 2], "Jc9c7h", 0, 0.06),
    ("srp-btn", "f f f r2.5 f c", [1, 5], "Kd8c5h", 0, 0.3),
    ("srp-mono", "f f r2.5 f f c", [1, 4], "9d6d2d", 0, 0.3),
    ("srp-deep", "r2.5 f f f f c", [1, 2], "Ad8d5c", 197, 0.06),
    ("srp-short", "f f f r2.5 f c", [1, 5], "QhJd4c", 22, 0.3),
    ("limp", "f f f f c x", [0, 1], "9h6c4h", 0, 0.5),
    ("3bet-wet", "f f f r2.5 f r11 c", [1, 5], "Td9h4h", 0, 0.06),
    ("3bet-dry", "f f f r2.5 r10 f c", [0, 5], "Ad7c3d", 0, 0.06),
    ("3bet-pair", "f f r2.5 r7.5 f f c", [4, 5], "9c9d4h", 0, 0.06),
    ("4bet-dry", "f f f r2.5 f r11 r24 c", [1, 5], "Kd8c5h", 0, 0.06),
];

/// Seconds of processor time used by this thread; the wall clock says little on a busy machine.
fn cpu() -> f64 {
    #[cfg(target_os = "macos")]
    {
        extern "C" {
            fn clock_gettime_nsec_np(id: u32) -> u64;
        }
        return unsafe { clock_gettime_nsec_np(16) } as f64 / 1e9;
    }
    #[cfg(not(target_os = "macos"))]
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_secs_f64()
}

fn spot(name: &str) -> (Spot, Sizes) {
    let s = SPOTS.iter().find(|s| s.0 == name).expect("no such spot");
    let mut e = Engine::default();
    e.load(&std::fs::read(concat!(env!("CARGO_MANIFEST_DIR"), "/../web/data/preflop.bin")).unwrap()).unwrap();
    let line: Vec<&str> = s.1.split(' ').collect();
    let v: Value = serde_json::from_str(&e.call(&json!({"op": "preflop", "line": line}).to_string())).unwrap();
    let range = |p: usize| -> Vec<f32> {
        (0..NC).map(|c| v["seats"][p]["reach"][CLASS[c] as usize].as_f64().unwrap() as f32).map(|x| if x < s.5 { 0.0 } else { x }).collect()
    };
    let ch = |x: &Value| (x.as_f64().unwrap() * 100.0).round() as i32;
    let pot = ch(&v["pot"]);
    let stack = ch(&v["seats"][s.2[0]]["stack"]).min(ch(&v["seats"][s.2[1]]["stack"]));
    let stack = if s.4 > 0 { s.4 * 100 } else { stack };
    let sizes = pokey_engine::flop_sizes(stack as f32 / pot as f32);
    let spot = Spot { board: parse_cards(s.3).unwrap(), pot, stacks: [stack; 2], bets: [0; 2], to_act: 0, raises: 0, ranges: [range(s.2[0]), range(s.2[1])], rake: Rake::MICRO };
    (spot, sizes)
}

type Node = (Vec<usize>, Probe);

fn dump(nodes: &[Node], ev: [f32; 2], ex: f32) -> Value {
    json!({"ev": ev, "exploit": ex, "nodes": nodes.iter().map(|(p, x)| json!({
        "path": p, "player": x.player, "acts": x.acts.iter().map(|a| format!("{a:?}")).collect::<Vec<_>>(), "put": x.put,
        "hands": x.hands.iter().map(|h| json!([h.combo, h.reach, h.strategy, h.values])).collect::<Vec<_>>(),
    })).collect::<Vec<_>>()})
}

fn undump(v: &Value) -> (Vec<Node>, [f32; 2]) {
    let f = |v: &Value| v.as_f64().unwrap_or(0.0) as f32;
    let fs = |v: &Value| v.as_array().unwrap().iter().map(f).collect::<Vec<f32>>();
    let nodes = v["nodes"].as_array().unwrap().iter().map(|n| {
        let path = n["path"].as_array().unwrap().iter().map(|x| x.as_u64().unwrap() as usize).collect();
        let hands = n["hands"].as_array().unwrap().iter().map(|h| ProbeHand { combo: h[0].as_u64().unwrap() as usize, reach: f(&h[1]), strategy: fs(&h[2]), values: fs(&h[3]) }).collect();
        let acts = vec![Act::Fold; n["acts"].as_array().unwrap().len()];
        (path, Probe { player: n["player"].as_u64().unwrap() as usize, acts, put: [n["put"][0].as_i64().unwrap() as i32, n["put"][1].as_i64().unwrap() as i32], before: 0, hands })
    }).collect();
    (nodes, [f(&v["ev"][0]), f(&v["ev"][1])])
}

/// How the app marks an answer (see `grade` in model.js): 0 best or good, 1 inaccuracy, 2 mistake, 3 blunder.
fn grade(h: &ProbeHand, a: usize, pot: f32) -> usize {
    let top = h.strategy.iter().copied().fold(0.0, f32::max);
    let share = (h.values.iter().copied().fold(f32::MIN, f32::max) - h.values[a]) / pot;
    if h.strategy[a] >= top - 1e-6 || h.strategy[a] >= 0.15 || share < 0.005 { 0 } else if share < 0.025 { 1 } else if share < 0.08 { 2 } else { 3 }
}

/// Compare every flop decision, weighted by how often the hand gets there in the exact solution.
fn compare(a: &[Node], b: &dyn Fn(&[usize]) -> Option<Probe>, pot: f32, full: bool) {
    // [weight, action frequency gap, per-hand frequency gap, hand value error, action value error,
    //  loss by reference values, hands off by more than 1% / 3% of the pot, wrong best action]
    let mut tot = [0.0f64; 13];
    let mut chance = std::collections::HashMap::from([(vec![], 1.0f64)]);
    for (path, x) in a {
        let Some(y) = b(path) else { continue };
        let at: std::collections::HashMap<usize, &ProbeHand> = y.hands.iter().map(|h| (h.combo, h)).collect();
        let na = x.acts.len();
        let (mut fx, mut fy, mut t) = (vec![0.0f64; na], vec![0.0f64; na], [0.0f64; 13]);
        for h in &x.hands {
            let Some(g) = at.get(&h.combo) else { continue };
            let w = h.reach as f64;
            t[0] += w;
            let (mut vx, mut vy, mut gap) = (0.0, 0.0, 0.0);
            let best = h.values.iter().copied().fold(f32::MIN, f32::max);
            for i in 0..na {
                fx[i] += w * h.strategy[i] as f64;
                fy[i] += w * g.strategy[i] as f64;
                gap += (h.strategy[i] - g.strategy[i]).abs() / 2.0;
                vx += h.strategy[i] * h.values[i];
                vy += g.strategy[i] * g.values[i];
                t[5] += w * (g.strategy[i] * (best - h.values[i]) / pot) as f64;
                t[4] += w * ((h.values[i] - g.values[i]).abs() / pot / na as f32) as f64;
            }
            let now = pot + (x.put[0] + x.put[1]) as f32;
            for i in 0..na {
                let (p, q) = (grade(h, i, now), grade(g, i, now));
                let share = w / na as f64;
                t[9] += share * (p == q) as u8 as f64;
                t[10] += share * (p.abs_diff(q) >= 2) as u8 as f64;
                // Right answers marked as mistakes or blunders, and the reverse.
                t[11] += share * (p == 0 && q >= 2) as u8 as f64;
                t[12] += share * (p >= 2 && q == 0) as u8 as f64;
            }
            let e = (vx - vy).abs() / pot;
            t[2] += w * gap as f64;
            t[3] += w * e as f64;
            t[6] += w * (e > 0.01) as u8 as f64;
            t[7] += w * (e > 0.03) as u8 as f64;
            // Does the fast solver's favourite cost more than 1% of the pot by the reference?
            let pick = (0..na).max_by(|&i, &j| g.values[i].total_cmp(&g.values[j])).unwrap();
            t[8] += w * ((best - h.values[pick]) / pot > 0.01) as u8 as f64;
        }
        if t[0] < 1e-6 {
            continue;
        }
        t[1] = t[0] * fx.iter().zip(&fy).map(|(p, q)| (p - q).abs() / t[0] / 2.0).sum::<f64>();
        let p = |v: &[f64]| v.iter().map(|x| format!("{:.0}", 100.0 * x / t[0])).collect::<Vec<_>>().join("/");
        if full {
            println!("  {path:?} line {:.1}%: exact {} fast {} | hand gap {:.1}% | value err {:.2}% act {:.2}% of pot | >1%: {:.0}% >3%: {:.0}% | loss {:.2}% | bad pick {:.0}%",
                100.0 * chance[path], p(&fx), p(&fy), 100.0 * t[2] / t[0], 100.0 * t[3] / t[0], 100.0 * t[4] / t[0], 100.0 * t[6] / t[0], 100.0 * t[7] / t[0], 100.0 * t[5] / t[0], 100.0 * t[8] / t[0]);
        }
        let c = chance[path];
        for i in 0..na {
            chance.insert([&path[..], &[i]].concat(), c * fx[i] / t[0]);
        }
        (0..13).for_each(|i| tot[i] += t[i] / t[0] * c);
    }
    let q = |i: usize| 100.0 * tot[i] / tot[0];
    println!("  all: range mix off {:.1}%, hand mix off {:.1}%, value err {:.2}%, action value err {:.2}% of pot, >1%: {:.1}%, >3%: {:.1}%, loss {:.3}%, bad pick {:.1}%\n  grades: same {:.1}%, two or more steps apart {:.2}%, good called a mistake {:.2}%, a mistake called good {:.2}%", q(1), q(2), q(3), q(4), q(6), q(7), q(5), q(8), q(9), q(10), q(11), q(12));
}

fn main() {
    let a: Vec<String> = std::env::args().collect();
    let (sp, sizes) = spot(&a[2]);
    let pot = sp.pot as f32;
    let num = |i: usize, d: f64| a.get(i).and_then(|x| x.parse().ok()).unwrap_or(d);
    let fast = || {
        let t0 = Instant::now();
        let cfg = Config { buckets: num(4, 64.0) as usize, rivers: num(5, 3.0) as usize, ..Default::default() };
        let mut s = LiveSolver::new(sp.clone(), &sizes, &[], cfg).unwrap();
        println!("fast: {:.0} MB, {} buckets, ready in {:.2} s", s.memory() as f32 / 1e6, s.cfg.buckets, t0.elapsed().as_secs_f32());
        println!("river lines, blocks, regret rows: {:?}", s.layout());
        s.solve(1, Duration::ZERO);
        s
    };
    match a[1].as_str() {
        "ref" => {
            let t0 = Instant::now();
            let mut s = Solver::new(sp.clone(), &sizes, &[]).unwrap();
            println!("{}: pot {pot}, stack {}, {:.2} GB, hands {:?}", a[2], sp.stacks[0], s.memory() as f32 / 1e9, [0, 1].map(|p: usize| sp.ranges[p].iter().filter(|&&x| x > 0.0).count()));
            let mut ex = 1.0;
            while t0.elapsed().as_secs_f64() < num(3, 5.0) * 60.0 && ex > 0.0015 {
                ex = s.solve(25, Duration::from_secs(3600), 0.0);
                println!("{} iterations, {:.0} s, {:.3}% of the pot", s.iters, t0.elapsed().as_secs_f32(), ex * 100.0);
            }
            let nodes: Vec<Node> = street_paths(&s.root).into_iter().filter_map(|p| {
                let st: Vec<Step> = p.iter().map(|&i| Step::Act(i)).collect();
                s.probe(&st).map(|x| (p, x))
            }).collect();
            std::fs::write(format!("{}/{}.json", a[4], a[2]), dump(&nodes, [s.ev(0), s.ev(1)], ex).to_string()).unwrap();
        }
        // Two runs that differ only in the order of the rivers: how much of an answer is chance?
        "twin" => {
            let run = |seed: u64| {
                let cfg = Config { buckets: num(4, 64.0) as usize, rivers: num(5, 3.0) as usize, seed, ..Default::default() };
                let mut s = LiveSolver::new(sp.clone(), &sizes, &[], cfg).unwrap();
                let c = cpu();
                while cpu() - c < num(3, 20.0) {
                    s.solve(4, Duration::MAX);
                }
                s
            };
            let (x, y) = (run(1), run(2));
            let nodes: Vec<Node> = street_paths(&x.root).into_iter().filter_map(|p| x.probe(&p).map(|n| (p, n))).collect();
            compare(&nodes, &|p| y.probe(p), pot, true);
        }
        // The exact solver stopped where the stored library stops: the yardstick for `cmp`.
        "base" => {
            let v: Value = serde_json::from_slice(&std::fs::read(format!("{}/{}.json", a[4], a[2])).unwrap()).unwrap();
            let (nodes, _) = undump(&v);
            let mut s = Solver::new(sp.clone(), &sizes, &[]).unwrap();
            let ex = s.solve(400, Duration::from_secs_f64(num(3, 10.0) * 60.0), 0.006);
            println!("{}: exact solver stopped at {:.3}% after {} iterations", a[2], ex * 100.0, s.iters);
            compare(&nodes, &|p| s.probe(&p.iter().map(|&i| Step::Act(i)).collect::<Vec<_>>()), pot, false);
        }
        "cmp" => {
            let v: Value = serde_json::from_slice(&std::fs::read(format!("{}/{}.json", a[6], a[2])).unwrap()).unwrap();
            let (nodes, ev) = undump(&v);
            let mut s = fast();
            let max = num(3, 45.0);
            let mut spent = 0.0;
            for t in [5.0, 10.0, 20.0, 45.0, 90.0, 180.0, 600.0].into_iter().filter(|&t| t <= max) {
                while spent < t {
                    let c = cpu();
                    s.solve(4, Duration::MAX);
                    spent += cpu() - c;
                }
                println!("{} at {spent:.1} s of processor time: {} iterations, gap {:.3}%, ev {:.1} {:.1} (exact {:.1} {:.1}, off {:.2}% {:.2}% of pot, exact solved to {:.2}%)", a[2], s.iters, s.gap() * 100.0, s.ev(0), s.ev(1), ev[0], ev[1],
                    (s.ev(0) - ev[0]) / pot * 100.0, (s.ev(1) - ev[1]) / pot * 100.0, v["exploit"].as_f64().unwrap() * 100.0);
                compare(&nodes, &|p| s.probe(p), pot, t == max);
            }
        }
        _ => {
            // On this machine WebAssembly runs at about SLOW times the native cost.
            let slow = num(5, 1.25);
            let times: Vec<f64> = a[3].split(',').filter_map(|x| x.parse().ok()).collect();
            let mut f = LiveSolver::new(sp.clone(), &sizes, &[], Config::default()).unwrap();
            println!("{}: {} pots behind, hands {:?}, fast solver {:.0} MB", a[2], sp.stacks[0] / sp.pot, [0, 1].map(|p: usize| sp.ranges[p].iter().filter(|&&x| x > 0.0).count()), f.memory() as f32 / 1e6);
            let mut spent = 0.0;
            // Everything the fast solver says at each time.
            let plays: Vec<(u32, f32, [f32; 2], Vec<Node>)> = times.iter().map(|&t| {
                while spent < t {
                    let c = cpu();
                    f.solve(1, Duration::MAX);
                    spent += (cpu() - c) * slow;
                }
                let nodes = street_paths(&f.root).into_iter().filter_map(|p| f.probe(&p).map(|x| (p, x))).collect();
                (f.iters, f.gap(), [f.ev(0), f.ev(1)], nodes)
            }).collect();
            let mut s = Solver::new(sp.clone(), &sizes, &[]).unwrap();
            println!("  exact solver {:.2} GB", s.memory() as f32 / 1e9);
            let settle = |s: &mut Solver, target: f32, most: u32, minutes: f64| {
                let t0 = Instant::now();
                let (mut ex, n) = (1.0, s.iters);
                while ex > target && s.iters < n + most && t0.elapsed().as_secs_f64() < minutes * 60.0 {
                    ex = s.solve(15, Duration::from_secs(3600), 0.0);
                }
                (ex, [s.ev(0), s.ev(1)], s.iters - n, t0.elapsed().as_secs_f32())
            };
            let (ex, base, n, secs) = settle(&mut s, 0.001, 400, num(4, 12.0));
            println!("  exact: ev {:.1} {:.1}, solved to {:.3}% of the pot, {n} iterations, {secs:.0} s", base[0], base[1], ex * 100.0);
            let exact: Vec<Node> = street_paths(&s.root).into_iter().filter_map(|p| {
                s.probe(&p.iter().map(|&i| Step::Act(i)).collect::<Vec<_>>()).map(|x| (p, x))
            }).collect();
            for (&t, (iters, gap, ev, nodes)) in times.iter().zip(&plays) {
                let cost = [0, 1].map(|p: usize| {
                    s.restart();
                    for (path, x) in nodes.iter().filter(|x| x.1.player == p) {
                        let at: std::collections::HashMap<usize, &Vec<f32>> = x.hands.iter().map(|h| (h.combo, &h.strategy)).collect();
                        s.lock(path, |c, i| at.get(&c).map_or(0.0, |v| v[i]));
                    }
                    let (ex, e, ..) = settle(&mut s, 0.001, 120, num(4, 12.0));
                    ((base[p] - e[p]) / pot * 100.0, ex * 100.0)
                });
                println!("{} {t} s: {iters} iterations, gap {:.3}%, shown {:.2}% | a best response takes {:.3}% and {:.3}% of the pot, mean {:.3}% (re-solved to {:.3}% {:.3}%) | value off {:.2}% {:.2}%",
                    a[2], gap * 100.0, pokey_engine::distance(*gap) * 100.0, cost[0].0, cost[1].0, (cost[0].0 + cost[1].0) / 2.0, cost[0].1, cost[1].1, (ev[0] - base[0]) / pot * 100.0, (ev[1] - base[1]) / pot * 100.0);
                compare(&exact, &|p| nodes.iter().find(|x| x.0 == p).map(|x| Probe { player: x.1.player, acts: x.1.acts.clone(), put: x.1.put, before: 0, hands: x.1.hands.iter().map(|h| ProbeHand { combo: h.combo, reach: h.reach, strategy: h.strategy.clone(), values: h.values.clone() }).collect() }), pot, false);
            }
        }
    }
}
