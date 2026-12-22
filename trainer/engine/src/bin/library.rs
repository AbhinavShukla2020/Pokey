//! `library PREFLOP.bin OUT_DIR [--plan] [--minutes N] [--only id,id] [--target 0.0025] [--max-gb 6] [--cap 20]`
//!
//! Solves the flops of `trainer/library.json` exactly and stores every flop decision for the trainer, plus the main
//! turn decisions on a handful of turn cards for some of them.
//!
//! * Works through the `steps` in order, most useful first. A flop that is there, was solved with these very ranges
//!   and bet sizes and is exact enough is skipped, so the build can be stopped at any time and started again; one
//!   command brings everything up to date after the strategy before the flop has changed.
//! * A flop is written under another name and renamed when complete, so a half-written one is never seen.
//! * `--plan` solves nothing: it prints each matchup's line, ranges, memory, how often it comes up, and what is left to do.
//! * `--minutes` stops starting new flops after that time. `--cap` is the most minutes one flop may take.
//! * RAYON_NUM_THREADS sets the number of threads.
//!
//! File (gzip): u32 header length, JSON header, then per node `freq[acts][hands]` (u8, 200 = always) and
//! `ev[acts][hands]` (i16, 0.01 bb, money already in the pot not counted as ours, -32768 for a hand that never gets here).

use flate2::{read::GzDecoder, write::GzEncoder, Compression};
use pokey_bot::cards::*;
use pokey_bot::game::Rake;
use pokey_bot::solver::*;
use pokey_engine::{library_sizes, Engine};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};

const PLAN: &str = include_str!("../../../library.json");
/// Hands played less often than this take as long to solve as real ones and teach nothing.
const SLIVER: f32 = 0.06;
/// Nothing further than this from perfect play is stored.
const WORST: f32 = 0.01;

fn ask(e: &mut Engine, line: &[String]) -> Value {
    serde_json::from_str(&e.call(&json!({"op": "preflop", "line": line}).to_string())).unwrap()
}

/// A pair of ranges on the flop, from the strategy before it.
struct Match {
    id: String,
    line: Vec<String>,
    seats: [usize; 2],
    pot: i32,
    stack: i32,
    ranges: [Range; 2],
    /// Chance that a hand at a table of six gets here (cards of the players taken as independent).
    often: f32,
}

/// Fill in the raise sizes of a line: `R` is the one the strategy uses most, `L` its second, larger open.
fn resolve(e: &mut Engine, id: &str, plan: &str) -> Result<Match, String> {
    let mut line: Vec<String> = vec![];
    for t in plan.split(' ') {
        if t != "R" && t != "L" {
            line.push(t.into());
            continue;
        }
        let v = serde_json::from_str::<Value>(&e.call(&json!({"op": "preflop", "line": line, "big": t == "L"}).to_string())).unwrap();
        let acts = v["acts"].as_array().ok_or_else(|| format!("no decision after {}: {}", line.join(" "), v["error"]))?;
        let used = |i: usize| v["grid"].as_array().map_or(0.0, |g| g.iter().filter_map(|q| q[i].as_f64()).sum::<f64>());
        let best = (0..acts.len()).filter(|&i| acts[i]["t"] == "r" && acts[i]["allin"] != true).max_by(|&a, &b| used(a).total_cmp(&used(b)));
        let best = best.ok_or_else(|| format!("no raise after {}", line.join(" ")))?;
        line.push(format!("r{}", acts[best]["to"].as_f64().unwrap())); // "r10", as the app writes it, not "r10.0"
    }
    let v = ask(e, &line);
    if v["over"] != true || v["known"] != true {
        return Err(format!("{} is not a line this strategy knows", line.join(" ")));
    }
    let all = v["seats"].as_array().unwrap();
    let live: Vec<usize> = (0..all.len()).filter(|&i| all[i]["folded"] == false).collect();
    let &[a, b] = &live[..] else { return Err(format!("{} leaves {} players", line.join(" "), live.len())) };
    let reach = |p: usize| -> Vec<f32> { (0..169).map(|c| all[p]["reach"][c].as_f64().unwrap() as f32).collect() };
    let share = |r: &[f32]| (0..169).map(|c| r[c] * class_combos(c) as f32).sum::<f32>() / NC as f32;
    let range = |p: usize| -> Range { let r = reach(p); (0..NC).map(|c| r[CLASS[c] as usize]).map(|x| if x < SLIVER { 0.0 } else { x }).collect() };
    let ch = |x: &Value| (x.as_f64().unwrap() * 100.0).round() as i32;
    let m = Match {
        id: id.into(), seats: [a, b], pot: ch(&v["pot"]), stack: ch(&all[a]["stack"]).min(ch(&all[b]["stack"])),
        ranges: [range(a), range(b)], often: (0..all.len()).map(|p| share(&reach(p))).product(), line,
    };
    if m.stack < 100 || m.ranges.iter().any(|r| r.iter().sum::<f32>() < 5.0) {
        return Err(format!("{} leaves nothing to play for", m.line.join(" ")));
    }
    Ok(m)
}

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
    /// Values are rounded to this many hundredths of a big blind: finer than the solution is exact.
    grain: f32,
    stack: i32,
    nodes: Vec<Value>,
    data: Vec<u8>,
    /// Stored frequencies by steps, to know which hands still get to a later decision.
    played: HashMap<String, (usize, Vec<u8>)>,
}

fn name(steps: &[Step]) -> String {
    steps.iter().map(|x| format!("{x:?}.")).collect()
}

impl Out<'_> {
    /// Hands that never take one of the actions on the way, as far as the stored frequencies tell.
    fn gone(&self, steps: &[Step], p: usize) -> Vec<bool> {
        let mut out = vec![false; self.hands[p].len()];
        for (k, s) in steps.iter().enumerate() {
            let (Step::Act(a), Some((q, f))) = (s, self.played.get(&name(&steps[..k]))) else { continue };
            if *q == p {
                out.iter_mut().zip(&f[a * self.hands[p].len()..]).for_each(|(g, x)| *g |= *x == 0);
            }
        }
        out
    }

    /// Store a node and return it with each action's overall frequency.
    fn save(&mut self, steps: &[Step]) -> Option<(Probe, Vec<f32>)> {
        let pr = self.s.probe(steps)?;
        let (p, na, nh) = (pr.player, pr.acts.len(), self.hands[pr.player].len());
        let facing = pr.acts[0] == Act::Fold;
        let put = pr.put[p] as f32;
        let mut mix = vec![0.0; na];
        let (mut tot, mut ev) = (0.0, 0.0);
        let gone = self.gone(steps, p);
        let mut at: Vec<Option<&ProbeHand>> = vec![None; NC];
        for h in &pr.hands {
            at[h.combo] = Some(h);
            tot += h.reach;
            for a in 0..na {
                mix[a] += h.reach * h.strategy[a];
                ev += h.reach * h.strategy[a] * (h.values[a] + put);
            }
        }
        let rows: Vec<Option<&ProbeHand>> = (0..nh).map(|i| at[self.hands[p][i]].filter(|_| !gone[i])).collect();
        let off = self.data.len();
        let freq: Vec<u8> = (0..na).flat_map(|a| rows.iter().map(move |h| h.map_or(0, |h| (h.strategy[a] * 200.0).round() as u8))).collect();
        self.data.extend(&freq);
        self.played.insert(name(steps), (p, freq));
        for a in 0..na {
            for h in &rows {
                let v = h.map_or(i16::MIN, |h| (((h.values[a] + put) / self.grain).round() * self.grain).clamp(-32000.0, 32000.0) as i16);
                self.data.extend(v.to_le_bytes());
            }
        }
        mix.iter_mut().for_each(|x| *x /= tot.max(1e-9));
        let r3 = |x: f32| ((x * 1000.0).round() / 1000.0) as f64;
        self.nodes.push(json!({
            "s": steps.iter().map(|s| match s { Step::Act(i) => json!(i), Step::Card(c) => json!(card_name(*c)) }).collect::<Vec<_>>(),
            "p": p, "acts": pr.acts.iter().map(|a| act(a, facing)).collect::<Vec<_>>(),
            "off": off, "mix": mix.iter().map(|&x| r3(x)).collect::<Vec<_>>(), "ev": r3(ev / tot.max(1e-9) / 100.0),
        }));
        Some((pr, mix))
    }

    /// Walk one street from a node; returns the lines that lead to the next card with their chance.
    fn street(&mut self, steps: &mut Vec<Step>, chance: f32, min: f32, ends: &mut Vec<(Vec<Step>, f32)>) {
        if chance < min {
            return;
        }
        let Some((pr, mix)) = self.save(steps) else { return };
        for (i, a) in pr.acts.iter().enumerate() {
            let (put, other) = (pr.put[pr.player], pr.put[1 - pr.player]);
            let closes = *a == Act::Call && (put < other || (put == other && pr.player == 1));
            if *a == Act::Fold {
                continue;
            }
            steps.push(Step::Act(i));
            if closes {
                // With all the money in there is nothing left to decide.
                if other < self.stack {
                    ends.push((steps.clone(), chance * mix[i]));
                }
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

/// What decides whether a stored flop is still good.
fn origin(m: &Match, board: &[Card]) -> (Value, [Vec<usize>; 2]) {
    let hands = [0, 1].map(|p| (0..NC).filter(|&c| m.ranges[p][c] > 0.0 && !board.contains(&COMBOS[c].0) && !board.contains(&COMBOS[c].1)).collect::<Vec<_>>());
    let w = |p: usize| hands[p].iter().map(|&c| (m.ranges[p][c] * 1000.0).round() as i32).collect::<Vec<_>>();
    let z = library_sizes(m.stack as f32 / m.pot as f32);
    let r = |v: &[Vec<f32>; 3]| v.iter().map(|x| x.iter().map(|y| (*y as f64 * 100.0).round() / 100.0).collect::<Vec<_>>()).collect::<Vec<_>>();
    (json!({
        "line": m.line, "seats": m.seats, "pot": m.pot as f64 / 100.0, "stack": m.stack as f64 / 100.0, "hands": hands, "weights": [w(0), w(1)],
        "betting": {"bet": r(&z.bet), "raise": r(&z.raise), "allin": z.allin_spr, "raises": z.max_raises},
    }), hands)
}

fn header(file: &Path) -> Option<Value> {
    let mut b = vec![];
    GzDecoder::new(std::fs::File::open(file).ok()?).read_to_end(&mut b).ok()?;
    let n = u32::from_le_bytes(b.get(..4)?.try_into().ok()?) as usize;
    serde_json::from_slice(b.get(4..4 + n)?).ok()
}

/// Solved with these ranges and sizes, and as exactly as asked for (or as long as it was allowed to take)?
fn good(file: &Path, want: &Value, target: f32, turns: bool) -> bool {
    header(file).is_some_and(|h| {
        want.as_object().unwrap().iter().all(|(k, v)| h[k] == *v) && h["target"].as_f64().is_some_and(|t| t <= target as f64 * 1.001)
            && (!turns || h["turns"] == true)
    })
}

struct Job {
    m: usize,
    flop: String,
    file: PathBuf,
    turns: bool,
}

fn solve(m: &Match, j: &Job, target: f32, cap: f32, max_gb: f32) -> Result<String, String> {
    let board = parse_cards(&j.flop)?;
    let (mut head, hands) = origin(m, &board);
    let sizes = library_sizes(m.stack as f32 / m.pot as f32);
    let spot = Spot { board: board.clone(), pot: m.pot, stacks: [m.stack; 2], bets: [0; 2], to_act: 0, raises: 0, ranges: m.ranges.clone(), rake: Rake::MICRO };
    let t = Instant::now();
    let mut s = Solver::new(spot, &sizes, &[]).ok_or("a range is empty on this board")?;
    let gb = s.memory() as f32 / 1e9;
    if gb > max_gb {
        return Err(format!("needs {gb:.1} GB, more than --max-gb {max_gb}"));
    }
    let ex = s.solve(2000, Duration::from_secs_f32(cap * 60.0), target);
    if ex > WORST {
        return Err(format!("only within {:.2}% of the pot after {cap} minutes, not stored", ex * 100.0));
    }
    let mut o = Out { s: &s, hands, grain: (m.pot as f32 / 1000.0).round().max(1.0), stack: m.stack, nodes: vec![], data: vec![], played: HashMap::new() };
    let mut ends = vec![];
    o.street(&mut vec![], 1.0, 1e-4, &mut ends);
    ends.sort_by(|a, b| b.1.total_cmp(&a.1));
    let flop_nodes = o.nodes.len();
    for (path, chance) in ends.iter().take(if j.turns { 3 } else { 0 }).filter(|x| x.1 > 0.05) {
        for c in turns(&board) {
            // Some suits are solved as the mirror image of another one.
            let Some(c) = (0..4).map(|k| rank(c) as u8 * 4 + (c + k) % 4).find(|&c| {
                !board.contains(&c) && s.inspect(&[&path[..], &[Step::Card(c)]].concat(), false).is_some()
            }) else { continue };
            let mut p = path.clone();
            p.push(Step::Card(c));
            if !o.played.contains_key(&name(&p)) {
                o.street(&mut p, *chance, chance * 0.03, &mut vec![]);
            }
        }
    }
    let secs = t.elapsed().as_secs_f32();
    let more = json!({
        "id": format!("{}-{}", m.id, j.flop), "match": m.id, "board": j.flop, "exploit": ex, "target": target, "turns": j.turns,
        "iters": s.iters, "secs": secs.round(), "nodes": o.nodes, "ev": [s.ev(0) / 100.0, s.ev(1) / 100.0],
    });
    head.as_object_mut().unwrap().extend(more.as_object().unwrap().clone());
    let head = head.to_string().into_bytes();
    let mut z = GzEncoder::new(vec![], Compression::best());
    let put = |z: &mut GzEncoder<Vec<u8>>| -> std::io::Result<()> {
        z.write_all(&(head.len() as u32).to_le_bytes())?;
        z.write_all(&head)?;
        z.write_all(&o.data)
    };
    put(&mut z).map_err(|e| e.to_string())?;
    let b = z.finish().map_err(|e| e.to_string())?;
    let tmp = j.file.with_extension(format!("tmp{}", std::process::id()));
    std::fs::write(&tmp, &b).and_then(|_| std::fs::rename(&tmp, &j.file)).map_err(|e| {
        let _ = std::fs::remove_file(&tmp);
        format!("cannot write {}: {e}", j.file.display())
    })?;
    Ok(format!("{gb:.1} GB, {} rounds, within {:.2}% of the pot, {secs:.0} s, {} + {} decisions, {:.0} kB", s.iters, ex * 100.0, flop_nodes, o.nodes.len() - flop_nodes, b.len() as f32 / 1e3))
}

fn main() {
    let a: Vec<String> = std::env::args().skip(1).collect();
    let opt = |k: &str| a.iter().position(|x| x == k).map(|i| a.get(i + 1).unwrap_or_else(|| panic!("{k} needs a value")).clone());
    let num = |k: &str, or: f32| opt(k).map_or(or, |x| x.parse().unwrap_or_else(|_| panic!("{k} needs a number")));
    let (Some(preflop), Some(dir)) = (a.first(), a.get(1).map(Path::new)) else {
        eprintln!("library PREFLOP.bin OUT_DIR [--plan] [--minutes N] [--only id,id] [--target 0.0025] [--max-gb 6] [--cap 20]");
        std::process::exit(1);
    };
    for x in a[2..].iter().filter(|x| x.starts_with("--")) {
        assert!(["--plan", "--minutes", "--only", "--target", "--max-gb", "--cap"].contains(&x.as_str()), "unknown option {x}");
    }
    let (minutes, target, cap, max_gb) = (num("--minutes", 1e6), num("--target", 0.0025), num("--cap", 20.0), num("--max-gb", 6.0));
    let only = opt("--only");
    std::fs::create_dir_all(dir).unwrap();
    let plan: Value = serde_json::from_str(PLAN).unwrap();
    let mut e = Engine::default();
    e.load(&std::fs::read(preflop).expect("cannot read the preflop strategy")).expect("the preflop strategy does not fit this program");
    let mut ms: Vec<Match> = vec![];
    for (id, line) in plan["matches"].as_object().unwrap() {
        match resolve(&mut e, id, line.as_str().unwrap()) {
            Ok(m) => ms.push(m),
            Err(why) => println!("left out {id}: {why}"),
        }
    }
    let flops: Vec<&str> = plan["flops"].as_array().unwrap().iter().map(|x| x.as_str().unwrap()).collect();
    let with_turns = plan["turns"].as_u64().unwrap() as usize;

    if a.iter().any(|x| x == "--plan") {
        println!("{:<11} {:<30} {:>7} {:>7} {:>6} {:>6} {:>5} {:>6}", "matchup", "line", "in 1000", "pot bb", "oop", "ip", "GB", "solved");
        let mut order: Vec<&Match> = ms.iter().collect();
        order.sort_by(|a, b| b.often.total_cmp(&a.often));
        for m in order {
            let board = parse_cards("Kd8c5h").unwrap(); // no two suits alike: the most a flop can need
            let spot = Spot { board, pot: m.pot, stacks: [m.stack; 2], bets: [0; 2], to_act: 0, raises: 0, ranges: m.ranges.clone(), rake: Rake::MICRO };
            let gb = Solver::new(spot, &library_sizes(m.stack as f32 / m.pot as f32), &[]).unwrap().memory() as f32 / 1e9;
            let done = flops.iter().filter(|f| good(&dir.join(format!("{}-{f}.bin", m.id)), &origin(m, &parse_cards(f).unwrap()).0, target, false)).count();
            let n = |p: usize| m.ranges[p].iter().sum::<f32>();
            println!("{:<11} {:<30} {:>7.1} {:>7.1} {:>6.0} {:>6.0} {gb:>5.1} {done:>6}", m.id, m.line.join(" "), m.often * 1000.0, m.pot as f32 / 100.0, n(0), n(1));
        }
        println!("oop and ip: combos in each range. in 1000: hands at a table of six.");
    }

    // Every flop once, in the order of the steps.
    let mut jobs: Vec<Job> = vec![];
    for st in plan["steps"].as_array().unwrap() {
        let n = st["flops"].as_u64().unwrap() as usize;
        for (k, flop) in flops.iter().enumerate().take(n) {
            for id in st["matches"].as_array().unwrap().iter().map(|x| x.as_str().unwrap()) {
                if only.as_ref().is_some_and(|o| !o.split(',').any(|y| y == id)) {
                    continue;
                }
                let Some(m) = ms.iter().position(|m| m.id == id) else { continue };
                let file = dir.join(format!("{id}-{flop}.bin"));
                if !jobs.iter().any(|j| j.file == file) {
                    jobs.push(Job { m, flop: flop.to_string(), file, turns: k < with_turns });
                }
            }
        }
    }
    let all = jobs.len();
    jobs.retain(|j| !good(&j.file, &origin(&ms[j.m], &parse_cards(&j.flop).unwrap()).0, target, j.turns));
    println!("{all} flops in the plan, {} solved, {} to do", all - jobs.len(), jobs.len());
    if a.iter().any(|x| x == "--plan") {
        return;
    }
    let t0 = Instant::now();
    let (mut took, mut failed) = (0.0f32, 0);
    // Flops take about as long as their two ranges are big together.
    let work = |j: &Job| ms[j.m].ranges.iter().map(|r| r.iter().filter(|&&x| x > 0.0).count() as f32).sum::<f32>();
    let mut did = 0.0;
    for (k, j) in jobs.iter().enumerate() {
        if t0.elapsed().as_secs_f32() / 60.0 > minutes {
            println!("Time is up. The same command goes on from here.");
            break;
        }
        let t = Instant::now();
        let say = solve(&ms[j.m], j, target, cap, max_gb).unwrap_or_else(|why| {
            failed += 1;
            format!("FAILED, {why}")
        });
        took += t.elapsed().as_secs_f32();
        did += work(j);
        let left = took / did * jobs[k + 1..].iter().map(work).sum::<f32>() / 60.0;
        println!("[{}/{}] {} {}: {say}; about {left:.0} min left", k + 1, jobs.len(), ms[j.m].id, j.flop);
    }
    if failed > 0 {
        println!("{failed} flops failed; the same command tries them again.");
    }
}
