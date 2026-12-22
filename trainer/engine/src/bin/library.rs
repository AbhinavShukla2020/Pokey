//! `library PREFLOP.bin OUT_DIR [MINUTES [MATCH,MATCH]]`: solve popular flops exactly and store every flop decision,
//! plus the main turn decisions on a handful of turn cards, for the trainer.
//!
//! File: u32 header length, JSON header, then per node `freq[acts][hands]` (u8, 200 = always) and
//! `ev[acts][hands]` (i16, 0.01 bb, money already in the pot not counted as ours).

use pokey_bot::cards::*;
use pokey_bot::game::Rake;
use pokey_bot::solver::*;
use pokey_engine::Engine;
use serde_json::{json, Value};
use std::path::Path;
use std::time::{Duration, Instant};

struct Match {
    id: &'static str,
    /// Preflop line, 6-max from UTG.
    line: &'static str,
    oop: usize,
    ip: usize,
    flops: &'static [&'static str],
}

const MATCHES: &[Match] = &[
    Match { id: "btn-bb", line: "f f f r2.5 f c", oop: 1, ip: 5, flops: &["Kd8c5h", "Ah7h2c", "9s8s6d", "QhJd4c", "7c5d2h", "KhKc7s", "Td9h4h", "Js6s3s", "AdQc6s", "5h5c3d", "Tc7d2s", "8h4h3c"] },
    Match { id: "co-bb", line: "f f r2.5 f f c", oop: 1, ip: 4, flops: &["Kd8c5h", "Ah9d4d", "Jh8h5c", "Qs7d3c", "6h5h2d", "TsTd6c", "AsKd8h", "9d6d2d"] },
    Match { id: "utg-bb", line: "r2.5 f f f f c", oop: 1, ip: 2, flops: &["Ks7d2c", "Ad8d5c", "Jc9c7h", "Qh6s4d", "8s5d3h", "AcJs4h"] },
    Match { id: "sb-bb", line: "f f f f r3 c", oop: 0, ip: 1, flops: &["Kh9c4s", "Ac6d3h", "8d7c4c", "QsTd5s", "Jd4h2c", "7h7d3s", "9d8h5d", "KsJc8s", "6c4s2h", "AhTh5c"] },
    Match { id: "hj-bb", line: "f r2.5 f f f c", oop: 1, ip: 3, flops: &["Kh8s4c", "Ac7c3h", "JdTd6s", "Qc5h2s", "8c7s4c", "9h9c4d", "AsQh7d", "6s4s3h"] },
    Match { id: "utg-btn", line: "r2.5 f f c f f", oop: 2, ip: 5, flops: &["Kc7h3d", "As9c4s", "JhTc7d", "Qd8s8h", "6h5s2c", "AdKs5h"] },
    Match { id: "sb-bb3", line: "f f f f r3 r9 c", oop: 0, ip: 1, flops: &["Kd9s4h", "Ah6c2c", "Tc8c5d", "QhJs3d", "7s6d3c", "JcJd8h"] },
    Match { id: "co-sb3", line: "f f r2.5 f r10 f c", oop: 0, ip: 4, flops: &["Kh7c4d", "AcTd3s", "Js9d5s", "Qs6h2d", "8d6c4h", "5d5h9c"] },
    Match { id: "limp-bb", line: "f f f f c x", oop: 0, ip: 1, flops: &["Kd7s3c", "9h6c4h", "Ad8s5d", "JhTc6s"] },
    Match { id: "btn-bb3", line: "f f f r2.5 f r11 c", oop: 1, ip: 5, flops: &["Kd8c5h", "Ah7h2c", "9s8s6d", "QhJd4c", "7c5d2h", "Td9h4h", "AdQc6s", "8h4h3c"] },
    Match { id: "btn-sb3", line: "f f f r2.5 r10 f c", oop: 0, ip: 5, flops: &["Ks8d5c", "Ad7c3d", "JhTs6h", "Qc8h3s", "6d5s2c", "9c9d4h"] },
    Match { id: "co-btn3", line: "f f r2.5 r7.5 f f c", oop: 4, ip: 5, flops: &["Kc8d4h", "As9s5d", "QdJh5c", "Th8h3d", "7s6c2d", "AhKd6c"] },
    Match { id: "btn-bb4", line: "f f f r2.5 f r11 r24 c", oop: 1, ip: 5, flops: &["Kd8c5h", "Ah9s4c", "Jc8d3c", "7h5c2d"] },
];

fn act(a: &Act, facing: bool) -> Value {
    match a {
        Act::Fold => json!({"t": "f"}),
        Act::Call => json!({"t": if facing { "c" } else { "x" }}),
        Act::To(x) => json!({"t": if facing { "r" } else { "b" }, "to": *x as f64 / 100.0}),
    }
}

struct Out<'a> {
    s: &'a Solver,
    hands: [Vec<usize>; 2],
    nodes: Vec<Value>,
    data: Vec<u8>,
}

impl Out<'_> {
    /// Store a node and return it with each action's overall frequency.
    fn save(&mut self, steps: &[Step]) -> Option<(Probe, Vec<f32>, f32)> {
        let pr = self.s.probe(steps)?;
        let (p, na) = (pr.player, pr.acts.len());
        let facing = pr.acts[0] == Act::Fold;
        let put = pr.put[p] as f32;
        let mut mix = vec![0.0; na];
        let (mut tot, mut ev) = (0.0, 0.0);
        let at: std::collections::HashMap<usize, &ProbeHand> = pr.hands.iter().map(|h| (h.combo, h)).collect();
        for h in &pr.hands {
            tot += h.reach;
            for a in 0..na {
                mix[a] += h.reach * h.strategy[a];
                ev += h.reach * h.strategy[a] * (h.values[a] + put);
            }
        }
        let off = self.data.len();
        for a in 0..na {
            for c in &self.hands[p] {
                self.data.push(at.get(c).map_or(0, |h| (h.strategy[a] * 200.0).round() as u8));
            }
        }
        for a in 0..na {
            for c in &self.hands[p] {
                let v = at.get(c).map_or(i16::MIN, |h| (h.values[a] + put).round().clamp(-32000.0, 32000.0) as i16);
                self.data.extend(v.to_le_bytes());
            }
        }
        mix.iter_mut().for_each(|x| *x /= tot.max(1e-9));
        let r3 = |x: f32| ((x * 1000.0).round() / 1000.0) as f64;
        self.nodes.push(json!({
            "s": steps.iter().map(|s| match s { Step::Act(i) => json!(i), Step::Card(c) => json!(card_name(*c)) }).collect::<Vec<_>>(),
            "p": p, "acts": pr.acts.iter().map(|a| act(a, facing)).collect::<Vec<_>>(),
            "put": pr.put.map(|x| x as f64 / 100.0), "before": pr.before as f64 / 100.0,
            "off": off, "mix": mix.iter().map(|&x| r3(x)).collect::<Vec<_>>(), "ev": r3(ev / tot.max(1e-9) / 100.0),
        }));
        Some((pr, mix, tot))
    }

    /// Walk one street from a node; returns the lines that lead to the next card with their chance.
    fn street(&mut self, steps: &mut Vec<Step>, chance: f32, min: f32, ends: &mut Vec<(Vec<Step>, f32)>) {
        if chance < min {
            return;
        }
        let Some((pr, mix, _)) = self.save(steps) else { return };
        for (i, a) in pr.acts.iter().enumerate() {
            let (put, other) = (pr.put[pr.player], pr.put[1 - pr.player]);
            let closes = *a == Act::Call && (put < other || (put == other && pr.player == 1));
            if *a == Act::Fold {
                continue;
            }
            steps.push(Step::Act(i));
            if closes {
                ends.push((steps.clone(), chance * mix[i]));
            } else {
                self.street(steps, chance * mix[i].max(0.01), min, ends);
            }
            steps.pop();
        }
    }
}

/// A varied handful of turn cards: completes a flush, pairs the board, brings an overcard, blanks.
fn turns(board: &[Card]) -> Vec<Card> {
    let mut out: Vec<Card> = vec![];
    let ranks: Vec<usize> = board.iter().map(|&c| rank(c)).collect();
    let top = *ranks.iter().max().unwrap();
    let suits = |s: usize| board.iter().filter(|&&c| suit(c) == s).count();
    let flush = (0..4).max_by_key(|&s| suits(s)).unwrap();
    let mut add = |f: &dyn Fn(usize, usize) -> bool, n: usize| {
        let mut left = n;
        for k in 0..52u8 {
            // Walk the deck in a scattered but fixed order.
            let c = ((k as usize * 23 + 11) % 52) as u8;
            if left > 0 && !board.contains(&c) && !out.contains(&c) && f(rank(c), suit(c)) {
                out.push(c);
                left -= 1;
            }
        }
    };
    let live = suits(flush) >= 2;
    add(&|r, s| live && s == flush && !ranks.contains(&r), 2);
    add(&|r, s| r > top && !(live && s == flush), 2);
    add(&|r, s| ranks.contains(&r) && !(live && s == flush), 1);
    add(&|r, s| r < top && !ranks.contains(&r) && !(live && s == flush), 3);
    out
}

fn main() {
    let a: Vec<String> = std::env::args().collect();
    let (dir, minutes) = (Path::new(&a[2]), a.get(3).map_or(600.0, |x| x.parse().unwrap()));
    std::fs::create_dir_all(dir).unwrap();
    let mut e = Engine::default();
    e.load(&std::fs::read(&a[1]).expect("cannot read the preflop strategy")).unwrap();
    let t0 = Instant::now();
    let most = MATCHES.iter().map(|m| m.flops.len()).max().unwrap();
    // Breadth first: one flop for every matchup, then the next.
    for round in 0..most {
        for m in MATCHES.iter().filter(|m| a.get(4).map_or(true, |x| x.split(',').any(|y| y == m.id))) {
            let Some(flop) = m.flops.get(round) else { continue };
            let file = dir.join(format!("{}-{}.bin", m.id, flop));
            if file.exists() || t0.elapsed().as_secs_f32() / 60.0 > minutes {
                continue;
            }
            let line: Vec<&str> = m.line.split(' ').collect();
            let v: Value = serde_json::from_str(&e.call(&json!({"op": "preflop", "line": line}).to_string())).unwrap();
            assert!(v["over"] == true, "{}: {v}", m.id);
            // Slivers of range cost as much to solve as real hands and teach nothing.
            let range = |p: usize| -> Vec<f32> {
                (0..NC).map(|c| v["seats"][p]["reach"][CLASS[c] as usize].as_f64().unwrap() as f32).map(|x| if x < 0.06 { 0.0 } else { x }).collect()
            };
            let ch = |x: &Value| (x.as_f64().unwrap() * 100.0).round() as i32;
            let board = parse_cards(flop).unwrap();
            let pot = ch(&v["pot"]);
            let stack = ch(&v["seats"][m.oop]["stack"]).min(ch(&v["seats"][m.ip]["stack"]));
            let spr = stack as f32 / pot as f32;
            let sizes = if spr > 6.0 {
                Sizes { bet: [vec![0.33, 0.75], vec![0.75], vec![0.75]], raise: [vec![0.75], vec![], vec![]], allin_spr: 1.0, max_raises: 2 }
            } else if spr > 2.0 {
                Sizes { bet: [vec![0.33, 0.75], vec![0.5], vec![0.75]], raise: [vec![0.6], vec![], vec![]], allin_spr: 2.0, max_raises: 2 }
            } else {
                Sizes { bet: [vec![0.25, 0.5], vec![0.5], vec![0.5]], raise: [vec![], vec![], vec![]], allin_spr: 3.0, max_raises: 2 }
            };
            let spot = Spot { board: board.clone(), pot, stacks: [stack; 2], bets: [0; 2], to_act: 0, raises: 0, ranges: [range(m.oop), range(m.ip)], rake: Rake::MICRO };
            let t = Instant::now();
            let mut s = Solver::new(spot.clone(), &sizes, &[]).unwrap();
            let gb = s.memory() as f32 / 1e9;
            let ex = s.solve(400, Duration::from_secs(420), 0.006);
            let hands = [0, 1].map(|p| (0..NC).filter(|&c| spot.ranges[p][c] > 0.0 && !board.contains(&COMBOS[c].0) && !board.contains(&COMBOS[c].1)).collect::<Vec<_>>());
            let mut o = Out { s: &s, hands: hands.clone(), nodes: vec![], data: vec![] };
            let mut ends = vec![];
            o.street(&mut vec![], 1.0, 1e-4, &mut ends);
            ends.sort_by(|a, b| b.1.total_cmp(&a.1));
            let flop_nodes = o.nodes.len();
            for (path, chance) in ends.iter().take(4).filter(|x| x.1 > 0.02) {
                for c in turns(&board) {
                    // Some suits are solved as the mirror image of another one.
                    let Some(c) = (0..4).map(|k| rank(c) as u8 * 4 + (c + k) % 4).find(|&c| {
                        !board.contains(&c) && s.inspect(&[&path[..], &[Step::Card(c)]].concat(), false).is_some()
                    }) else { continue };
                    let mut p = path.clone();
                    p.push(Step::Card(c));
                    let key: Vec<String> = p.iter().map(|x| format!("{x:?}")).collect();
                    if o.nodes.iter().any(|n| n["k"] == json!(key)) {
                        continue;
                    }
                    let first = o.nodes.len();
                    o.street(&mut p, *chance, chance * 0.02, &mut vec![]);
                    if let Some(n) = o.nodes.get_mut(first) {
                        n["k"] = json!(key);
                    }
                }
            }
            o.nodes.iter_mut().for_each(|n| drop(n.as_object_mut().unwrap().remove("k")));
            let w = |p: usize| hands[p].iter().map(|&c| (spot.ranges[p][c] * 1000.0).round() as i32).collect::<Vec<_>>();
            let head = json!({
                "id": format!("{}-{}", m.id, flop), "match": m.id, "line": line, "seats": [m.oop, m.ip], "board": flop,
                "pot": pot as f64 / 100.0, "stack": stack as f64 / 100.0, "exploit": ex,
                "hands": hands, "weights": [w(0), w(1)], "nodes": o.nodes,
                "ev": [s.ev(0) / 100.0, s.ev(1) / 100.0],
            }).to_string().into_bytes();
            let mut b = (head.len() as u32).to_le_bytes().to_vec();
            b.extend(&head);
            b.extend(&o.data);
            let tmp = file.with_extension("tmp");
            std::fs::write(&tmp, &b).unwrap();
            std::fs::rename(&tmp, &file).unwrap();
            println!("{} {flop}: {gb:.1} GB, {} iters, {:.2}% of the pot, {:.0} s, {} + {} nodes, {:.0} kB", m.id, s.iters, ex * 100.0, t.elapsed().as_secs_f32(), flop_nodes, o.nodes.len() - flop_nodes, b.len() as f32 / 1e3);
        }
    }
}
