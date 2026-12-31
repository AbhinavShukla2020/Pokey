//! How a flop solve comes nearer to its goal, round by round:  rounds FILE [THREADS]
//! FILE holds one question of the app a line (`requestOf` in own-flop.js) with an `id`. Rounds do not depend on the device, so what is learned here about how many
//! are still to go holds on a phone. One line of JSON for each flop: {id, mb, seen: [[rounds, distance, milliseconds], ...]}.
use pokey_engine::Engine;
use serde_json::{json, Value};
use std::sync::atomic::{AtomicUsize, Ordering::SeqCst};
fn main() {
    let a: Vec<String> = std::env::args().collect();
    let text = std::fs::read_to_string(&a[1]).unwrap();
    let jobs: Vec<Value> = text.lines().filter(|l| !l.is_empty()).map(|l| serde_json::from_str(l).unwrap()).collect();
    let next = AtomicUsize::new(0);
    std::thread::scope(|s| {
        for _ in 0..a.get(2).map_or(1, |t| t.parse().unwrap()) {
            s.spawn(|| loop {
                let Some(q) = jobs.get(next.fetch_add(1, SeqCst)) else { return };
                let mut e = Engine::default();
                let mut ask = |v: Value| -> Value { serde_json::from_str(&e.call(&v.to_string())).unwrap() };
                let mut first = q.clone();
                first["op"] = json!("solve");
                let mb = ask(first)["mb"].clone();
                let mut seen = vec![];
                let t = std::time::Instant::now();
                loop {
                    let r = ask(json!({"op": "more", "iters": 8, "ms": 1e9}));
                    let d = r["exploit"].as_f64().expect("an answer");
                    seen.push(json!([r["iters"], d, t.elapsed().as_millis() as u64]));
                    if d <= q["target"].as_f64().unwrap() || seen.len() > 600 { break; }
                }
                println!("{}", json!({"id": q["id"], "mb": mb, "seen": seen}));
            });
        }
    });
}
