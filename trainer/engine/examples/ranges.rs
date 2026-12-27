//! `ranges LINES.json CHARTS..`: what the two players of every line hold on the flop, by each of the charts (packed .bin or .bp files).
//! LINES: {name: "f f f r2.5 f c"}, sizes written out. Prints {chart: {name: {known, ranges: [[169], [169]]}}}, chances from 0 to 1.
//! Where a chart was trained with another raise size, the engine takes its nearest, as the app would.
use pokey_bot::blueprint::Blueprint;
use pokey_engine::Engine;
use serde_json::{json, Map, Value};

fn main() {
    let a: Vec<String> = std::env::args().skip(1).collect();
    let lines: Map<String, Value> = serde_json::from_str(&std::fs::read_to_string(&a[0]).unwrap()).unwrap();
    let mut out = Map::new();
    for f in &a[1..] {
        let raw = std::fs::read(f).unwrap();
        let raw = if raw[0] == 0x1f { Blueprint::load(std::path::Path::new(f)).unwrap().to_bytes() } else { raw };
        let mut e = Engine::default();
        e.load(&raw).unwrap();
        let mut by = Map::new();
        for (name, line) in &lines {
            let line: Vec<&str> = line.as_str().unwrap().split(' ').collect();
            let v: Value = serde_json::from_str(&e.call(&json!({"op": "preflop", "line": line, "players": 6}).to_string())).unwrap();
            let Some(all) = v["seats"].as_array() else {
                by.insert(name.clone(), json!({"known": false, "error": v["error"]}));
                continue;
            };
            let r: Vec<Value> = all.iter().filter(|s| s["folded"] == false).map(|s| s["reach"].clone()).collect();
            let live: Vec<usize> = (0..all.len()).filter(|&i| all[i]["folded"] == false).collect();
            // The last call, as its player had it: what each hand did there, and how often it came there.
            let at = line.iter().rposition(|t| *t == "c").unwrap();
            let d: Value = serde_json::from_str(&e.call(&json!({"op": "preflop", "line": line[..at], "players": 6}).to_string())).unwrap();
            let who = d["seat"].as_u64().unwrap() as usize;
            by.insert(name.clone(), json!({"known": v["known"], "over": v["over"], "ranges": r, "acts": d["acts"], "grid": d["grid"], "came": d["seats"][who]["reach"], "toCall": d["toCall"], "caller": who, "live": live}));
        }
        out.insert(f.clone(), Value::Object(by));
    }
    println!("{}", Value::Object(out));
}
