//! Values of every hand of two ranges on many flops, by the flop solver that the app uses on the device. For bot/eval/RANGES-3BB.md.
//!   pairflops JOBS.jsonl OUT_DIR [THREADS, default 2]
//! A line of JOBS: {"id", "board", "pot", "stack", "ranges": [169 weights, 169 weights], "target": 0.0014, "steady", "buckets": see Config in live.rs} in bb, out of position first; `combos`: true for 1326 weights a side.
//! Writes OUT_DIR/ID.json, complete or not at all: {id, exploit, iters, secs, mb, v: [[169 values], ..], n: [[169 weights of the other range that the hand meets], ..], w: [[..]]}. A value is what the hand
//! wins from the flop on in bb, the pot counted, what it puts in later taken off. What is there is not solved again. GUARD=PROGRAM is asked before every flop and every 25 rounds: while it fails, nothing starts and a solve under way waits; `secs` leaves the waiting out.
//! One flop needs one thread, so two flops run side by side.
use pokey_bot::{cards::*, game::Rake, live::{Config, LiveSolver}, solver::*};
use serde_json::{json, Value};
use std::{collections::HashMap, sync::atomic::{AtomicUsize, Ordering}, time::{Duration, Instant}};

fn apart(a: usize, b: usize) -> bool {
    let (x, y) = (COMBOS[a], COMBOS[b]);
    x.0 != y.0 && x.0 != y.1 && x.1 != y.0 && x.1 != y.1
}
fn list(v: &Value) -> Vec<f32> {
    v.as_array().unwrap().iter().map(|x| x.as_f64().unwrap() as f32).collect()
}
/// What each hand meets of a range given by combo.
fn met(c: usize, foe: &[(usize, f32)]) -> f32 {
    foe.iter().filter(|f| apart(c, f.0)).map(|f| f.1).sum()
}

/// Waits while GUARD says no; how long it waited. A solve that is under way stays in memory meanwhile.
fn wait() -> Duration {
    let t = Instant::now();
    if let Ok(g) = std::env::var("GUARD") {
        while !std::process::Command::new(&g).status().is_ok_and(|s| s.success()) {
            std::thread::sleep(Duration::from_secs(60));
        }
    }
    t.elapsed()
}

/// The flop solved to its goal; then `also` times as many rounds, one after the other, each with an answer of its own (ID@2 and so on).
fn solve(j: &Value, give: &mut dyn FnMut(&str, Value)) {
    let board = parse_cards(j["board"].as_str().unwrap()).unwrap();
    let ch = |k: &str| (j[k].as_f64().unwrap() * 100.0).round() as i32;
    let (pot, stack) = (ch("pot"), ch("stack"));
    let by_combo = j["combos"].as_bool() == Some(true);
    let ranges = [0, 1].map(|p| {
        let r = list(&j["ranges"][p]);
        (0..NC).map(|c| if by_combo { r[c] } else { r[CLASS[c] as usize] }).collect::<Range>()
    });
    let sizes = Sizes { bet: [vec![0.33, 0.75, 1.3], vec![0.5, 1.0, 1.5], vec![0.33, 0.75, 1.3]], raise: [vec![0.75], vec![0.75], vec![0.75]], allin_spr: j["allinSpr"].as_f64().unwrap() as f32, max_raises: 2 };
    let spot = Spot { board, pot, stacks: [stack; 2], bets: [0; 2], to_act: 0, raises: 0, ranges, rake: Rake::MICRO };
    let t = Instant::now();
    let mut s = LiveSolver::new(spot, &sizes, &[], Config { budget: 2_400_000_000, steady: j["steady"].as_u64().map_or(u32::MAX, |x| x as u32), buckets: j["buckets"].as_u64().unwrap_or(64) as usize, ..Default::default() }).expect("a range is empty");
    let target = j["target"].as_f64().unwrap() as f32;
    let mut e = 1.0;
    let mut idle = Duration::ZERO;
    let mut trail = vec![];
    while e > target && s.iters < 6000 {
        idle += wait();
        e = 2.5 * s.solve(25, Duration::MAX) + 0.001; // `distance` in lib.rs
        trail.push(json!([s.iters, e, (t.elapsed() - idle).as_secs_f32()]));
    }
    // `times`: that many times the rounds the goal took, and only that answer is given.
    let goal = s.iters;
    while s.iters < goal * j["times"].as_u64().unwrap_or(1) as u32 {
        idle += wait();
        e = 2.5 * s.solve(25, Duration::MAX) + 0.001;
    }
    let done = s.iters;
    give(j["id"].as_str().unwrap(), values(j, &s, e, (t.elapsed() - idle).as_secs_f32(), &trail));
    for x in j["also"].as_array().into_iter().flatten().filter_map(|x| x.as_u64()) {
        while s.iters < done * x as u32 {
            idle += wait();
            e = 2.5 * s.solve(25, Duration::MAX) + 0.001;
        }
        give(&format!("{}@{x}", j["id"].as_str().unwrap()), values(j, &s, e, (t.elapsed() - idle).as_secs_f32(), &trail));
    }
}

fn values(j: &Value, s: &LiveSolver, e: f32, secs: f32, trail: &[Value]) -> Value {
    // The first player's values are those of the first decision. The second one's are put together from what the first does.
    let root = s.probe(&[]).unwrap();
    let mut v = [vec![(0.0f64, 0.0f64); 169], vec![(0.0f64, 0.0f64); 169]];
    let mut w = [vec![0.0f64; 169], vec![0.0f64; 169]];
    let ip: Vec<(usize, f32)> = (0..NC).filter(|&c| s.spot.ranges[1][c] > 0.0 && !s.spot.board.contains(&COMBOS[c].0) && !s.spot.board.contains(&COMBOS[c].1)).map(|c| (c, s.spot.ranges[1][c])).collect();
    let oop: Vec<(usize, f32)> = root.hands.iter().map(|h| (h.combo, h.reach)).collect();
    let mut put = |p: usize, c: usize, x: f64, m: f64, r: f64| {
        let k = CLASS[c] as usize;
        v[p][k].0 += x * m;
        v[p][k].1 += m;
        w[p][k] += r * m;
    };
    for h in &root.hands {
        let x: f32 = h.strategy.iter().zip(&h.values).map(|(q, v)| q * v).sum();
        put(0, h.combo, x as f64, met(h.combo, &ip) as f64, h.reach as f64);
    }
    let mut sum: HashMap<usize, (f64, f64)> = HashMap::new();
    for a in 0..root.acts.len() {
        let foe: Vec<(usize, f32)> = root.hands.iter().map(|h| (h.combo, h.reach * h.strategy[a])).filter(|x| x.1 > 0.0).collect();
        let Some(n) = s.probe(&[a]) else { continue };
        for h in &n.hands {
            let m = met(h.combo, &foe) as f64;
            let x: f32 = h.strategy.iter().zip(&h.values).map(|(q, v)| q * v).sum();
            let e = sum.entry(h.combo).or_default();
            e.0 += x as f64 * m;
            e.1 += m;
        }
    }
    for &(c, r) in &ip {
        let (Some(&(x, m)), all) = (sum.get(&c), met(c, &oop) as f64) else { continue };
        if m > 0.0 { put(1, c, x / m, all, r as f64); }
    }
    let r = |x: f64| (x * 1e5).round() / 1e5;
    json!({"id": j["id"], "exploit": e, "iters": s.iters, "secs": secs, "mb": (s.memory() as f64 / 1e6).round(), "ev": [s.ev(0) / 100.0, s.ev(1) / 100.0], "trail": trail,
        "v": v.iter().map(|l| l.iter().map(|x| if x.1 > 0.0 { json!(r(x.0 / x.1 / 100.0)) } else { Value::Null }).collect::<Vec<_>>()).collect::<Vec<_>>(),
        "n": v.iter().map(|l| l.iter().map(|x| r(x.1)).collect::<Vec<_>>()).collect::<Vec<_>>(),
        "w": w.iter().zip(&v).map(|(w, v)| w.iter().zip(v).map(|(w, x)| if x.1 > 0.0 { r(w / x.1) } else { 0.0 }).collect::<Vec<_>>()).collect::<Vec<_>>()})
}

fn main() {
    let a: Vec<String> = std::env::args().collect();
    let jobs: Vec<Value> = std::fs::read_to_string(&a[1]).unwrap().lines().filter(|l| !l.trim().is_empty()).map(|l| serde_json::from_str(l).unwrap()).collect();
    let dir = std::path::PathBuf::from(&a[2]);
    std::fs::create_dir_all(&dir).unwrap();
    let next = AtomicUsize::new(0);
    std::thread::scope(|sc| {
        for _ in 0..a.get(3).map_or(2, |x| x.parse().unwrap()) {
            sc.spawn(|| loop {
                let Some(j) = jobs.get(next.fetch_add(1, Ordering::SeqCst)) else { return };
                let to = dir.join(format!("{}.json", j["id"].as_str().unwrap()));
                if to.exists() && j["also"].as_array().into_iter().flatten().all(|x| dir.join(format!("{}@{x}.json", j["id"].as_str().unwrap())).exists()) { continue; }
                wait();
                solve(j, &mut |id, o| {
                    let to = dir.join(format!("{id}.json"));
                    let new = to.with_extension("new");
                    std::fs::write(&new, o.to_string()).unwrap();
                    std::fs::rename(&new, &to).unwrap();
                    eprintln!("{id} {:.3}% {} rounds {:.0} s {} MB", o["exploit"].as_f64().unwrap() * 100.0, o["iters"], o["secs"].as_f64().unwrap(), o["mb"]);
                });
            });
        }
    });
}
