//! The test of the device's flop solver for typed flops (trainer/test/flops/typed-flops.json, "second").
//! `typed fast OUT.json FILE.bin SECONDS`: solves the flop of FILE with one thread and the settings under test, and writes its flop play.
//! `typed cost OUT.json FILE.bin SECONDS MAX_GB FAST.json`: holds one player at a time to that play in the exact solver, to see what it truly costs.
use flate2::read::GzDecoder;
use pokey_bot::cards::*;
use pokey_bot::flop::street_paths;
use pokey_bot::game::Rake;
use pokey_bot::live::{Config, LiveSolver};
use pokey_bot::solver::*;
use serde_json::{json, Value};
use std::io::Read;
use std::time::{Duration, Instant};

type Nodes = Vec<(Vec<usize>, Probe)>;
fn out(n: &Nodes) -> Value {
    json!(n.iter().map(|(p, x)| json!({"s": p, "p": x.player, "hands": x.hands.iter().map(|h| json!([h.combo, h.strategy, h.values.iter().map(|v| v + x.put[x.player] as f32).collect::<Vec<_>>()])).collect::<Vec<_>>()})).collect::<Vec<_>>())
}

fn main() {
    let a: Vec<String> = std::env::args().collect();
    let num = |i: usize, d: f64| a.get(i).and_then(|x| x.parse().ok()).unwrap_or(d);
    let mut b = vec![];
    let raw = std::fs::read(&a[3]).unwrap();
    if raw[0] == 0x1f { GzDecoder::new(&raw[..]).read_to_end(&mut b).unwrap(); } else { b = raw; }
    let n = u32::from_le_bytes(b[..4].try_into().unwrap()) as usize;
    let h: Value = serde_json::from_slice(&b[4..4 + n]).unwrap();
    let mut ranges = [vec![0.0f32; NC], vec![0.0f32; NC]];
    for p in 0..2 {
        for (c, w) in h["hands"][p].as_array().unwrap().iter().zip(h["weights"][p].as_array().unwrap()) {
            ranges[p][c.as_u64().unwrap() as usize] = w.as_f64().unwrap() as f32 / 1000.0;
        }
    }
    let ch = |v: &Value| (v.as_f64().unwrap() * 100.0).round() as i32;
    let list = |v: &Value| -> [Vec<f32>; 3] { [0, 1, 2].map(|i| v[i].as_array().unwrap().iter().map(|x| x.as_f64().unwrap() as f32).collect()) };
    let bt = &h["betting"];
    let sizes = Sizes { bet: list(&bt["bet"]), raise: list(&bt["raise"]), allin_spr: bt["allin"].as_f64().unwrap() as f32, max_raises: bt["raises"].as_u64().unwrap() as u8 };
    let (pot, stack) = (ch(&h["pot"]), ch(&h["stack"]));
    let spot = Spot { board: parse_cards(h["board"].as_str().unwrap()).unwrap(), pot, stacks: [stack; 2], bets: [0; 2], to_act: 0, raises: 0, ranges, rake: Rake::MICRO };
    if a[1] == "fast" {
        let mut f = LiveSolver::new(spot, &sizes, &[], Config { budget: 240_000_000, steady: 150, ..Default::default() }).unwrap();
        let (mb, t0) = (f.memory() as f64 / 1e6, Instant::now());
        let mut e = 1.0;
        while e > 0.0012 && t0.elapsed().as_secs_f64() < num(4, 600.0) { e = 2.5 * f.solve(10, Duration::MAX) + 0.001; }
        let nodes: Nodes = street_paths(&f.root).into_iter().filter_map(|p| f.probe(&p).map(|x| (p, x))).collect();
        let secs = t0.elapsed().as_secs_f32();
        eprintln!("{} {mb:.0} MB, {} iterations, {secs:.0} s, estimate {:.3}%", h["id"], f.iters, e * 100.0);
        std::fs::write(&a[2], json!({"id": h["id"], "mb": mb, "plays": [{"shown": e, "iters": f.iters, "secs": secs, "nodes": out(&nodes)}]}).to_string()).unwrap();
        return;
    }
    let mut o: Value = serde_json::from_slice(&std::fs::read(&a[6]).unwrap()).unwrap();
    let mut s = Solver::new(spot, &sizes, &[]).unwrap().with_width(Width::Full);
    if s.memory() as f64 / 1e9 > num(5, 5.0) { s = s.with_width(Width::Half); }
    let gb = s.memory() as f64 / 1e9;
    assert!(gb <= num(5, 5.0), "{gb} GB");
    let settle = |s: &mut Solver, target: f32, share: f64| {
        let t = Instant::now();
        let mut ex = 1.0;
        while ex > target && t.elapsed().as_secs_f64() < num(4, 900.0) * share { ex = s.solve(25, Duration::from_secs(3600), 0.0); }
        (ex, [s.ev(0), s.ev(1)], t.elapsed().as_secs_f32())
    };
    let (ex, base, secs) = settle(&mut s, 0.0005, 0.5);
    eprintln!("{} exact, {gb:.1} GB, to {:.3}% in {secs:.0} s", h["id"], ex * 100.0);
    o["exact"] = json!({"exploit": ex, "gb": gb, "secs": secs});
    let plays: Vec<Value> = o["plays"][0]["nodes"].as_array().unwrap().clone();
    let mut cost = vec![];
    for p in 0..2usize {
        s.restart(); // drops the locks too
        for y in plays.iter().filter(|y| y["p"].as_u64().unwrap() as usize == p) {
            let path: Vec<usize> = y["s"].as_array().unwrap().iter().map(|x| x.as_u64().unwrap() as usize).collect();
            let at: std::collections::HashMap<usize, Vec<f32>> = y["hands"].as_array().unwrap().iter()
                .map(|q| (q[0].as_u64().unwrap() as usize, q[1].as_array().unwrap().iter().map(|v| v.as_f64().unwrap() as f32).collect())).collect();
            s.lock(&path, |c, i| at.get(&c).map_or(0.0, |v| v[i]));
        }
        let (ex, e, secs) = settle(&mut s, 0.0007, 0.25);
        cost.push(json!({"p": p, "loss": (base[p] - e[p]) / pot as f32, "exploit": ex, "secs": secs}));
        eprintln!("  player {p} loses {:.3}% of the pot (solved to {:.3}%, {secs:.0} s)", (base[p] - e[p]) / pot as f32 * 100.0, ex * 100.0);
        o["cost"] = json!(cost);
        std::fs::write(&a[2], o.to_string()).unwrap();
    }
}
