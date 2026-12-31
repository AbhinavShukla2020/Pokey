//! `riverranges JOBS.json EFFORT OUT.json [SEED]`: rivers with several players solved again with given ranges, by the solver and the bets of the stored ones (bin/multilib.rs).
//! JOBS: [{name, line: "f f f r2.5 c c", board, ranges: {seat: [1326]}}]; flop and turn are checked through. OUT: {name: {nodes: [{path, acts, hands, freq, ev, noise}]}}, ev and noise in big blinds.
//! For bot/eval/THREE-SURE.md and RIVER-STEADY.md.
use pokey_bot::{buckets::Buckets, cards::*, game::*};
use pokey_engine::multi::Multi;
use serde_json::{json, Map, Value};
use std::time::Duration;

fn main() {
    let a: Vec<String> = std::env::args().collect();
    let jobs: Value = serde_json::from_str(&std::fs::read_to_string(&a[1]).unwrap()).unwrap();
    let effort: f64 = a[2].parse().unwrap();
    let seed: u64 = a.get(4).map_or(1, |x| x.parse().unwrap());
    let mut out = Map::new();
    for j in jobs.as_array().unwrap() {
        let mut s = State::new(&vec![10_000; 6]);
        for t in j["line"].as_str().unwrap().split(' ') {
            let x = match t.as_bytes()[0] {
                b'f' => Action::Fold,
                b'r' => Action::RaiseTo((t[1..].parse::<f64>().unwrap() * 100.0).round() as i32),
                _ => Action::Call,
            };
            s.apply(s.legalize(x));
        }
        while s.street < 3 {
            s.apply(Action::Call);
        }
        let board = parse_cards(j["board"].as_str().unwrap()).unwrap();
        let mut ranges: Vec<Range> = vec![vec![0.0; NC]; 6];
        for (seat, r) in j["ranges"].as_object().unwrap() {
            for (c, x) in r.as_array().unwrap().iter().enumerate() {
                ranges[seat.parse::<usize>().unwrap()][c] = x.as_f64().unwrap() as f32;
            }
        }
        let bk = Buckets::near(&board);
        let m = Multi::new(s, &board, &ranges, Rake::MICRO, &[]).unwrap();
        m.solve(&bk, (60_000.0 * effort) as u32, Duration::from_secs(36_000), seed);
        let worth = m.worth(&bk, 60_000, 4 + seed);
        let ids = m.ids();
        let gain: Vec<f64> = (0..6).filter(|&p| s.is_live(p)).map(|p| m.gain(&bk, p, 16_000, 9).total / s.pot() as f64 * 100.0).collect();
        let mut nodes = vec![];
        for (path, &id) in &ids {
            let n = m.at(path);
            let hands = m.combos(n.player);
            let freq: Vec<Vec<f32>> = hands.iter().map(|&c| m.strategy(path, c).map(|x| x.to_vec()).unwrap_or_default()).collect();
            let by = |x: &[f32]| -> Vec<Vec<f32>> { (0..hands.len()).map(|h| (0..n.acts.len()).map(|i| x[i * hands.len() + h] / 100.0).collect()).collect() };
            let (ev, noise) = (by(&worth[id].ev), by(&worth[id].noise));
            nodes.push(json!({"path": path, "seat": n.player, "acts": n.acts.iter().map(|x| format!("{x:?}")).collect::<Vec<_>>(), "hands": hands, "freq": freq, "ev": ev, "noise": noise}));
        }
        eprintln!("{} pot {} {} rounds, left {gain:.2?} % of the pot", j["name"], s.pot(), m.iterations());
        out.insert(j["name"].as_str().unwrap().into(), json!({"pot": s.pot(), "gain": gain, "nodes": nodes}));
    }
    std::fs::write(&a[3], Value::Object(out).to_string()).unwrap();
}
