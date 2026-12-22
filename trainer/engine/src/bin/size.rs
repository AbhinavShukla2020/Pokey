use pokey_bot::{cards::*, game::Rake, solver::*};
use pokey_engine::Engine;
use std::time::{Duration, Instant};
fn main() {
    let a: Vec<String> = std::env::args().collect();
    let mut e = Engine::default();
    e.load(&std::fs::read("../web/data/preflop.bin").unwrap()).unwrap();
    for (line, oop, ip, pot, st) in [("\"f\",\"f\",\"f\",\"r2.5\",\"f\",\"c\"", 1, 5, 550, 9750), ("\"f\",\"f\",\"f\",\"r2.5\",\"f\",\"r11\",\"c\"", 1, 5, 2250, 8900), ("\"f\",\"f\",\"f\",\"f\",\"c\",\"x\"", 0, 1, 200, 9900)] {
        let v: serde_json::Value = serde_json::from_str(&e.call(&format!("{{\"op\":\"preflop\",\"line\":[{line}]}}"))).unwrap();
        let r = |p: usize| -> Vec<f32> { (0..1326).map(|c| v["seats"][p]["reach"][CLASS[c] as usize].as_f64().unwrap() as f32).map(|x| if x < 0.02 { 0.0 } else { x }).collect() };
        for (nm, sizes) in [
            ("33/75 t75 r75", Sizes { bet: [vec![0.33, 0.75], vec![0.75], vec![0.75]], raise: [vec![0.75], vec![0.75], vec![]], allin_spr: 1.5, max_raises: 2 }),
            ("33/75 t60/120 r75", Sizes { bet: [vec![0.33, 0.75], vec![0.6, 1.2], vec![0.75]], raise: [vec![0.75], vec![0.75], vec![]], allin_spr: 1.5, max_raises: 2 }),
        ] {
            let spot = Spot { board: parse_cards("Kd8c5h").unwrap(), pot, stacks: [st; 2], bets: [0; 2], to_act: 0, raises: 0, ranges: [r(oop), r(ip)], rake: Rake::MICRO };
            let mut s = Solver::new(spot, &sizes, &[]).unwrap();
            println!("{line} {nm}: {:.1} GB, hands {} {}", s.memory() as f32 / 1e9, r(oop).iter().filter(|x| **x > 0.0).count(), r(ip).iter().filter(|x| **x > 0.0).count());
            if a.len() > 1 { let t = Instant::now(); let x = s.solve(12, Duration::from_secs(60), 0.0); println!("  {} iters {:.1}s ex {:.2}%", s.iters, t.elapsed().as_secs_f32(), x * 100.0); }
        }
    }
}
