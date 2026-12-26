//! Solve one decision of Practice again, far more exactly, with the full solver on every street (the app solves flops with the small one).
//!
//! `recheck < jobs.jsonl > answers.jsonl`, a job per line:
//!   {"id", "board": "Kd8c5h", "pot": 5.5, "stack": [97.5, 97.5], "ranges": [[[combo, weight], ...], ...], "steps": [0, 1, "Th", 0],
//!    "targets": [flop, turn, river] as shares of the pot, "minutes": for each street, "keep": 0.0005, "sizes": {"flopBet": [...], ...}}
//! The board is where the solve begins: a flop solves the whole hand down to the decision, a turn or river only from there on, with the
//! ranges given. At every new card the street is solved afresh with the bets the app uses there. Set RAYON_NUM_THREADS.

use pokey_bot::cards::*;
use pokey_bot::game::{Rake, BB};
use pokey_bot::solver::{Act, Sizes, Solver, Spot, Step};
use pokey_engine::{flop_sizes, turn_sizes};
use serde_json::{json, Value};
use std::io::{BufRead, Write};
use std::time::{Duration, Instant};

fn chips(x: f64) -> i32 {
    (x * BB as f64).round() as i32
}

/// The bets of a street: those of the app, or what the job names in their place.
fn sizes(street: usize, spr: f32, v: &Value) -> Sizes {
    let mut s = match street {
        0 => flop_sizes(spr),
        1 => turn_sizes(),
        _ => Sizes { bet: [vec![], vec![], vec![0.33, 0.75, 1.3]], raise: [vec![], vec![], vec![0.75]], allin_spr: 2.5, max_raises: 3 },
    };
    let own = |k: &str, to: &mut Vec<f32>| {
        if let Some(a) = v[k].as_array() {
            *to = a.iter().filter_map(|x| x.as_f64()).map(|x| x as f32).collect();
        }
    };
    let at = ["flop", "turn", "river"];
    for (i, n) in at.iter().enumerate().skip(street) {
        // Named by the street that is solved and the street of the bet: "flop.turnBet" is a turn bet inside a flop solve.
        own(&format!("{}.{n}Bet", at[street]), &mut s.bet[i]);
        own(&format!("{}.{n}Raise", at[street]), &mut s.raise[i]);
    }
    s
}

/// The last flop solved, for the next job on the same one: what it was asked, the solution, and what is told about it.
type Kept = Option<(String, Solver, Value)>;

fn run(v: &Value, last: &mut Kept) -> Result<Value, String> {
    let mut board = parse_cards(v["board"].as_str().unwrap_or(""))?;
    let mut pot = chips(v["pot"].as_f64().ok_or("no pot")?);
    let mut stacks = [0, 1].map(|i| chips(v["stack"][i].as_f64().unwrap_or(0.0)));
    let mut ranges = [0, 1].map(|p| {
        let mut r: Range = vec![0.0; NC];
        v["ranges"][p].as_array().into_iter().flatten().for_each(|x| r[x[0].as_u64().unwrap() as usize] = x[1].as_f64().unwrap() as f32);
        r
    });
    let keep = v["keep"].as_f64().unwrap_or(0.0005) as f32;
    let mut steps: Vec<Value> = v["steps"].as_array().cloned().unwrap_or_default();
    let mut log = vec![];
    let mut late: Option<(Solver, Value)> = None;
    loop {
        let street = board.len() - 3;
        let z = sizes(street, stacks[0].min(stacks[1]) as f32 / pot as f32, &v["sizes"]);
        let spot = Spot { board: board.clone(), pot, stacks, bets: [0; 2], to_act: 0, raises: 0, ranges: ranges.clone(), rake: Rake::MICRO };
        let (target, most) = (v["targets"][street].as_f64().unwrap_or(0.0005) as f32, v["minutes"][street].as_f64().unwrap_or(5.0));
        let name = json!([v["board"], v["pot"], v["stack"], v["ranges"], v["sizes"], target, most]).to_string();
        let held = street == 0 && last.as_ref().is_some_and(|l| l.0 == name);
        if !held {
            if street == 0 {
                *last = None; // its memory first
            }
            let mut s = Solver::new(spot, &z, &[]).ok_or("an empty range")?;
            let gb = s.memory() as f64 / 1e9;
            if gb > v["maxGb"].as_f64().unwrap_or(4.5) {
                return Err(format!("needs {gb:.1} GB"));
            }
            let t = Instant::now();
            let ex = s.solve(20000, Duration::from_secs_f64(most * 60.0), target);
            eprintln!("{} street {} off {:.4}% in {} s, {gb:.1} GB", v["id"], street + 1, ex * 100.0, t.elapsed().as_secs());
            let told = json!({"street": street + 1, "off": ex, "iters": s.iters, "seconds": t.elapsed().as_secs(), "gb": (gb * 100.0).round() / 100.0});
            if street == 0 { *last = Some((name, s, told)) } else { late = Some((s, told)) }
        }
        let (s, told) = if street == 0 { last.as_ref().map(|l| (&l.1, &l.2)) } else { late.as_ref().map(|l| (&l.0, &l.1)) }.unwrap();
        log.push(told.clone());
        let card = steps.iter().position(|x| x.is_string());
        let here: Vec<Step> = steps[..card.unwrap_or(steps.len())].iter().map(|x| Step::Act(x.as_u64().unwrap() as usize)).collect();
        // The least share of a range that took a step on the way, as the app counts it, and the ranges after the steps.
        let mut now = ranges.clone();
        let mut walk = vec![];
        for (i, st) in here.iter().enumerate() {
            let pr = s.prospects(&here[..i]).ok_or("no such line")?;
            let Step::Act(a) = *st else { unreachable!() };
            let all: f32 = pr.hands.iter().map(|h| h.reach).sum();
            let took: f32 = pr.hands.iter().map(|h| h.reach * h.strategy[a]).sum();
            walk.push(json!({"p": pr.player, "act": format!("{:?}", pr.acts[a]), "share": took / all}));
            let mut r: Range = vec![0.0; NC];
            pr.hands.iter().for_each(|h| r[h.combo] = h.reach * h.strategy[a]);
            now[pr.player] = r;
            if card == Some(i + 1) {
                let end = if pr.acts[a] == Act::Call { pr.put[0].max(pr.put[1]) } else { return Err("a card in the middle of a street".into()) };
                pot += 2 * end;
                stacks = stacks.map(|x| x - end);
            }
        }
        log.last_mut().unwrap()["walk"] = json!(walk);
        let Some(k) = card else {
            let pr = s.prospects(&here).ok_or("the line ends the hand")?;
            let put = pr.put[pr.player] as f32;
            return Ok(json!({"id": v["id"], "log": log, "player": pr.player, "pot": (pot + pr.put[0] + pr.put[1]) as f64 / BB as f64,
                "acts": pr.acts.iter().map(|a| match a { Act::Fold => json!("fold"), Act::Call => json!("call"), Act::To(x) => json!(*x as f64 / BB as f64) }).collect::<Vec<_>>(),
                "hands": pr.hands.iter().map(|h| json!([h.combo, h.reach, h.strategy, h.values.iter().map(|x| (x + put) / BB as f32).collect::<Vec<_>>()])).collect::<Vec<_>>()}));
        };
        let c = parse_cards(steps[k].as_str().unwrap())?[0];
        board.push(c);
        steps.drain(..=k);
        for r in &mut now {
            let top = r.iter().copied().fold(0.0, f32::max);
            for (i, w) in r.iter_mut().enumerate() {
                *w = if COMBOS[i].0 == c || COMBOS[i].1 == c || *w < keep * top { 0.0 } else { *w / top };
            }
        }
        ranges = now;
    }
}

fn main() {
    let mut last = None;
    for line in std::io::stdin().lock().lines() {
        let v: Value = serde_json::from_str(&line.unwrap()).unwrap();
        let out = run(&v, &mut last).unwrap_or_else(|e| json!({"id": v["id"], "error": e}));
        println!("{out}");
        std::io::stdout().flush().unwrap();
    }
}
