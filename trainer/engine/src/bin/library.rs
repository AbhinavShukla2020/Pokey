//! `library PREFLOP.bin OUT_DIR [--plan] [--minutes N] [--only id,id] [--steps 1,3] [--target 0.0025] [--max-gb 6] [--cap 20] [--max-mb 40] [--sample]`
//!
//! Solves the flops of `trainer/library.json` exactly, down to the last river, and stores every flop decision for the
//! trainer. The app solves turns and rivers when they come, from the ranges a flop line ends with. For the first flops
//! of the matchups under `turns` a handful of turn cards is solved here in the same way, only more exactly, so that
//! there are turns to see at once.
//!
//! * Works through the `steps` in order, most useful first. A flop that is there, was solved with these very ranges
//!   and bet sizes and is exact enough is skipped, so the build can be stopped at any time and started again; one
//!   command brings everything up to date after the strategy before the flop has changed.
//! * A flop is written under another name and renamed when complete, so a half-written one is never seen.
//! * `--plan` solves nothing: it prints each matchup's line, ranges, memory, how often it comes up, and what is left to do.
//! * `--only` keeps to the matchups named, `--steps` to the steps of those numbers.
//! * `--minutes` stops starting new flops after that time. `--cap` is the most minutes one flop may take.
//! * `--max-mb` stops once the flops in OUT_DIR take that much room. `--sample` solves only the first flop of every matchup.
//! * RAYON_NUM_THREADS sets the number of threads.
//!
//! File (gzip): u32 header length, JSON header, then per node `freq[acts][hands]` (u8, 200 = always) and
//! `ev[acts][hands]` (i16, 0.01 bb, money already in the pot not counted as ours, -32768 for a hand that never gets here).

use flate2::{read::GzDecoder, write::GzEncoder, Compression};
use pokey_bot::cards::*;
use pokey_bot::game::Rake;
use pokey_bot::solver::*;
use pokey_engine::{flop_sizes, turn_sizes, Engine};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};

const PLAN: &str = include_str!("../../../library.json");
/// Hands played less often than this take as long to solve as real ones and teach nothing.
const SLIVER: f32 = 0.06;
/// Nothing further than this from perfect play is stored.
const WORST: f32 = 0.003;
/// With fewer combos than this on one side a pot is too rare to teach anything and is left out; below `THIN` the plan says so.
const FEWEST: f32 = 15.0;
const THIN: f32 = 30.0;

fn ask(e: &mut Engine, line: &[String], players: usize) -> Value {
    serde_json::from_str(&e.call(&json!({"op": "preflop", "line": line, "players": players}).to_string())).unwrap()
}

/// The size of the table a matchup of the plan is for, and its line: `"R f c .."` at a table of six, or
/// `{"players": 7, "line": ".."}` where a seat plays that six do not have.
fn planned(x: &Value) -> (usize, &str) {
    match x.as_str() {
        Some(l) => (6, l),
        None => (x["players"].as_u64().expect("players") as usize, x["line"].as_str().expect("line")),
    }
}

/// A pair of ranges on the flop, from the strategy before it.
struct Match {
    id: String,
    players: usize,
    line: Vec<String>,
    seats: [usize; 2],
    pot: i32,
    stack: i32,
    ranges: [Range; 2],
    /// Chance that a hand at this table gets here (cards of the players taken as independent).
    often: f32,
}

impl Match {
    /// Combos of the side that has fewer.
    fn fewest(&self) -> f32 {
        self.ranges.iter().map(|r| r.iter().sum::<f32>()).fold(f32::INFINITY, f32::min)
    }
}

/// Fill in the raise sizes of a line: `R` is the one the strategy uses most, `L` its second, larger open.
fn resolve(e: &mut Engine, id: &str, players: usize, plan: &str) -> Result<Match, String> {
    let mut line: Vec<String> = vec![];
    for t in plan.split(' ') {
        if t != "R" && t != "L" {
            line.push(t.into());
            continue;
        }
        let v = serde_json::from_str::<Value>(&e.call(&json!({"op": "preflop", "line": line, "players": players, "big": t == "L"}).to_string())).unwrap();
        let acts = v["acts"].as_array().ok_or_else(|| format!("no decision after {}: {}", line.join(" "), v["error"]))?;
        let used = |i: usize| v["grid"].as_array().map_or(0.0, |g| g.iter().filter_map(|q| q[i].as_f64()).sum::<f64>());
        let best = (0..acts.len()).filter(|&i| acts[i]["t"] == "r" && acts[i]["allin"] != true).max_by(|&a, &b| used(a).total_cmp(&used(b)));
        let best = best.ok_or_else(|| format!("no raise after {}", line.join(" ")))?;
        line.push(format!("r{}", acts[best]["to"].as_f64().unwrap())); // "r10", as the app writes it, not "r10.0"
    }
    let v = ask(e, &line, players);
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
        id: id.into(), players, seats: [a, b], pot: ch(&v["pot"]), stack: ch(&all[a]["stack"]).min(ch(&all[b]["stack"])),
        ranges: [range(a), range(b)], often: (0..all.len()).map(|p| share(&reach(p))).product(), line,
    };
    if m.stack < 100 {
        return Err(format!("{} leaves nothing to play for", m.line.join(" ")));
    }
    if m.fewest() < FEWEST {
        return Err(format!("after {} one side has only {:.0} combos", m.line.join(" "), m.fewest()));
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

struct Out {
    hands: [Vec<usize>; 2],
    /// Weights in the ranges before the flop, in thousandths, as they are stored.
    weights: [Vec<i32>; 2],
    pot: i32,
    stack: i32,
    nodes: Vec<Value>,
    data: Vec<u8>,
    /// Stored frequencies by steps: who acts, and `[acts][hands]`.
    played: HashMap<String, (usize, Vec<u8>)>,
}

fn name(steps: &[Step]) -> String {
    steps.iter().map(|x| format!("{x:?}.")).collect()
}

impl Out {
    /// A player's hands after these steps, worked out from the stored numbers exactly as the app does it.
    fn reach(&self, steps: &[Step], p: usize) -> Vec<f32> {
        let nh = self.hands[p].len();
        let mut out: Vec<f32> = self.weights[p].iter().map(|&w| w as f32 / 1000.0).collect();
        for (k, s) in steps.iter().enumerate() {
            match s {
                Step::Card(c) => (0..nh).filter(|&i| [COMBOS[self.hands[p][i]].0, COMBOS[self.hands[p][i]].1].contains(c)).for_each(|i| out[i] = 0.0),
                Step::Act(a) => {
                    let Some((q, f)) = self.played.get(&name(&steps[..k])) else { continue };
                    if *q == p {
                        for i in 0..nh {
                            let all: u32 = (0..f.len() / nh).map(|b| f[b * nh + i] as u32).sum();
                            out[i] *= f[a * nh + i] as f32 / all.max(1) as f32;
                        }
                    }
                }
            }
        }
        out
    }

    /// Store the decision `steps` into the solution `s`, which itself begins after `base`. Returns how often each
    /// action is taken, or None where there is no decision: the hand is over or the next card has to come.
    fn save(&mut self, s: &Solver, base: &[Step], steps: &[Step]) -> Option<Vec<f32>> {
        let pr = s.prospects(steps)?; // what grades go by, see `node` in lib.rs
        let at = [base, steps].concat();
        let (p, na, nh) = (pr.player, pr.acts.len(), self.hands[pr.player].len());
        let facing = pr.acts[0] == Act::Fold;
        let put = pr.put[p] as f32;
        let mut mix = vec![0.0; na];
        let (mut tot, mut ev) = (0.0, 0.0);
        let here = self.reach(&at, p);
        let mut by: Vec<Option<&ProbeHand>> = vec![None; NC];
        pr.hands.iter().for_each(|h| by[h.combo] = Some(h));
        // A hand that never gets here, as far as the stored numbers tell, takes no room when packed.
        let rows: Vec<Option<&ProbeHand>> = (0..nh).map(|i| by[self.hands[p][i]].filter(|_| here[i] > 0.0)).collect();
        // Averages over the hands as stored, so that they are the ones the app works out.
        for (h, w) in rows.iter().zip(&here).filter_map(|(h, w)| h.map(|h| (h, w))) {
            tot += w;
            for a in 0..na {
                mix[a] += w * h.strategy[a];
                ev += w * h.strategy[a] * (h.values[a] + put);
            }
        }
        let off = self.data.len();
        let freq: Vec<u8> = (0..na).flat_map(|a| rows.iter().map(move |h| h.map_or(0, |h| (h.strategy[a] * 200.0).round() as u8))).collect();
        self.data.extend(&freq);
        self.played.insert(name(&at), (p, freq));
        // Values finer than a thousandth of the pot are finer than the solution is exact.
        let grain = (self.pot as f32 / 1000.0).round().max(1.0);
        for a in 0..na {
            for h in &rows {
                let v = h.map_or(i16::MIN, |h| (((h.values[a] + put) / grain).round() * grain).clamp(-32000.0, 32000.0) as i16);
                self.data.extend(v.to_le_bytes());
            }
        }
        mix.iter_mut().for_each(|x| *x /= tot.max(1e-9));
        let r3 = |x: f32| (x as f64 * 1000.0).round() / 1000.0;
        self.nodes.push(json!({
            "s": at.iter().map(|s| match s { Step::Act(i) => json!(i), Step::Card(c) => json!(card_name(*c)) }).collect::<Vec<_>>(),
            "p": p, "acts": pr.acts.iter().map(|a| act(a, facing)).collect::<Vec<_>>(),
            "off": off, "mix": mix.iter().map(|&x| r3(x)).collect::<Vec<_>>(), "ev": r3(ev / tot.max(1e-9) / 100.0),
        }));
        Some(mix)
    }

    /// Every decision of the street from here on. Collects the lines that lead to the next card,
    /// with their chance and the chips each player has put in.
    fn street(&mut self, s: &Solver, base: &[Step], steps: &mut Vec<Step>, chance: f32, ends: &mut Vec<(Vec<Step>, f32, i32)>) {
        let Some(mix) = self.save(s, base, steps) else {
            if let Some((last, up)) = steps.split_last() {
                let pr = s.inspect(up, false).unwrap();
                let Step::Act(i) = last else { unreachable!() };
                let put = pr.put[0].max(pr.put[1]);
                if pr.acts[*i] == Act::Call && put < self.stack {
                    ends.push((steps.clone(), chance, put));
                }
            }
            return;
        };
        for (i, m) in mix.into_iter().enumerate() {
            steps.push(Step::Act(i));
            self.street(s, base, steps, chance * m, ends);
            steps.pop();
        }
    }

    /// Solve one turn after a flop line and store its decisions, with the ranges, sizes and pot that the app would use.
    fn turn(&mut self, board: &[Card], line: &[Step], put: i32, card: Card) -> Option<f32> {
        let base = [line, &[Step::Card(card)]].concat();
        let ranges = [0, 1].map(|p| {
            let r = self.reach(&base, p);
            let top = r.iter().copied().fold(0.0, f32::max);
            let mut out: Range = vec![0.0; NC];
            self.hands[p].iter().zip(&r).filter(|x| *x.1 > top * 0.01).for_each(|(&c, x)| out[c] = x / top);
            out
        });
        let spot = Spot { board: [board, &[card]].concat(), pot: self.pot + 2 * put, stacks: [self.stack - put; 2], bets: [0; 2], to_act: 0, raises: 0, ranges, rake: Rake::MICRO };
        let mut s = Solver::new(spot, &turn_sizes(), &[])?;
        let ex = s.solve(600, Duration::from_secs(120), 0.003);
        self.street(&s, &base, &mut vec![], 1.0, &mut vec![]);
        Some(ex)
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
    let z = flop_sizes(m.stack as f32 / m.pot as f32);
    let r = |v: &[Vec<f32>; 3]| v.iter().map(|x| x.iter().map(|y| (*y as f64 * 100.0).round() / 100.0).collect::<Vec<_>>()).collect::<Vec<_>>();
    let mut o = json!({
        "line": m.line, "seats": m.seats, "pot": m.pot as f64 / 100.0, "stack": m.stack as f64 / 100.0, "hands": hands, "weights": [w(0), w(1)],
        "betting": {"bet": r(&z.bet), "raise": r(&z.raise), "allin": z.allin_spr, "raises": z.max_raises},
    });
    // Files for a table of six stay as they always were.
    if m.players != 6 {
        o["players"] = json!(m.players);
    }
    (o, hands)
}

fn header(file: &Path) -> Option<Value> {
    let mut b = vec![];
    GzDecoder::new(std::fs::File::open(file).ok()?).read_to_end(&mut b).ok()?;
    let n = u32::from_le_bytes(b.get(..4)?.try_into().ok()?) as usize;
    serde_json::from_slice(b.get(4..4 + n)?).ok()
}

/// Solved with these ranges and sizes, and at least as exactly as asked for?
fn good(file: &Path, want: &Value, target: f32, turns: bool) -> bool {
    header(file).is_some_and(|h| {
        want.as_object().unwrap().iter().all(|(k, v)| h[k] == *v) && h["players"] == want["players"] && h["target"].as_f64().is_some_and(|t| t <= target as f64 * 1.001)
            && (!turns || h["turns"] == true)
    })
}

struct Job {
    /// Place of its step in the plan, from 1.
    step: usize,
    m: usize,
    flop: String,
    file: PathBuf,
    /// Store turns too.
    turns: bool,
}

fn solve(m: &Match, j: &Job, target: f32, cap: f32, max_gb: f32) -> Result<String, String> {
    let board = parse_cards(&j.flop)?;
    let (mut head, hands) = origin(m, &board);
    let sizes = flop_sizes(m.stack as f32 / m.pot as f32);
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
    let weights = [0, 1].map(|p| hands[p].iter().map(|&c| (m.ranges[p][c] * 1000.0).round() as i32).collect());
    let mut o = Out { hands, weights, pot: m.pot, stack: m.stack, nodes: vec![], data: vec![], played: HashMap::new() };
    let mut ends = vec![];
    o.street(&s, &[], &mut vec![], 1.0, &mut ends);
    let (iters, ev, flop_nodes) = (s.iters, [s.ev(0) / 100.0, s.ev(1) / 100.0], o.nodes.len());
    drop(s);
    let mut worst = 0.0f32;
    if j.turns {
        ends.sort_by(|a, b| b.1.total_cmp(&a.1));
        for (line, _, put) in ends.iter().take(2) {
            for c in turns(&board) {
                worst = worst.max(o.turn(&board, line, *put, c).unwrap_or(0.0));
            }
        }
    }
    let secs = t.elapsed().as_secs_f32();
    let more = json!({
        "id": format!("{}-{}", m.id, j.flop), "match": m.id, "board": j.flop, "exploit": ex, "target": target, "turns": j.turns, "turn_exploit": worst,
        "iters": iters, "secs": secs.round(), "nodes": o.nodes, "ev": ev,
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
    Ok(format!("{gb:.1} GB, {} rounds, within {:.2}% of the pot, {secs:.0} s, {} + {} decisions, {:.0} kB", iters, ex * 100.0, flop_nodes, o.nodes.len() - flop_nodes, b.len() as f32 / 1e3))
}

fn main() {
    let a: Vec<String> = std::env::args().skip(1).collect();
    let opt = |k: &str| a.iter().position(|x| x == k).map(|i| a.get(i + 1).unwrap_or_else(|| panic!("{k} needs a value")).clone());
    let num = |k: &str, or: f32| opt(k).map_or(or, |x| x.parse().unwrap_or_else(|_| panic!("{k} needs a number")));
    let (Some(preflop), Some(dir)) = (a.first(), a.get(1).map(Path::new)) else {
        eprintln!("library PREFLOP.bin OUT_DIR [--plan] [--minutes N] [--only id,id] [--steps 1,3] [--target 0.0025] [--max-gb 6] [--cap 20] [--max-mb 40] [--sample]");
        std::process::exit(1);
    };
    for x in a[2..].iter().filter(|x| x.starts_with("--")) {
        assert!(["--plan", "--minutes", "--only", "--steps", "--target", "--max-gb", "--cap", "--sample", "--max-mb"].contains(&x.as_str()), "unknown option {x}");
    }
    let (minutes, target, cap, max_gb) = (num("--minutes", 1e6), num("--target", 0.0025), num("--cap", 20.0), num("--max-gb", 6.0));
    let max_mb = num("--max-mb", 1e6);
    let only = opt("--only");
    let steps: Option<Vec<usize>> = opt("--steps").map(|x| x.split(',').map(|y| y.parse().expect("--steps needs numbers")).collect());
    std::fs::create_dir_all(dir).unwrap();
    let plan: Value = serde_json::from_str(PLAN).unwrap();
    let mut e = Engine::default();
    e.load(&std::fs::read(preflop).expect("cannot read the preflop strategy")).expect("the preflop strategy does not fit this program");
    let mut ms: Vec<Match> = vec![];
    for (id, line) in plan["matches"].as_object().unwrap() {
        let (players, line) = planned(line);
        match resolve(&mut e, id, players, line) {
            Ok(m) => {
                if m.fewest() < THIN {
                    println!("few hands in {id}: one side has {:.0} combos after {}", m.fewest(), m.line.join(" "));
                }
                ms.push(m)
            }
            Err(why) => println!("left out {id}: {why}"),
        }
    }
    let flops: Vec<&str> = plan["flops"].as_array().unwrap().iter().map(|x| x.as_str().unwrap()).collect();

    let deep = plan["turns"]["flops"].as_u64().unwrap() as usize;
    let with_turns: Vec<&str> = plan["turns"]["matches"].as_array().unwrap().iter().map(|x| x.as_str().unwrap()).collect();

    if a.iter().any(|x| x == "--plan") {
        println!("{:<11} {:<30} {:>7} {:>7} {:>6} {:>6} {:>5} {:>6}", "matchup", "line", "in 1000", "pot bb", "oop", "ip", "GB", "solved");
        let mut order: Vec<&Match> = ms.iter().collect();
        order.sort_by(|a, b| b.often.total_cmp(&a.often));
        for m in order {
            let board = parse_cards("Kd8c5h").unwrap(); // no two suits alike: the most a flop can need
            let spot = Spot { board, pot: m.pot, stacks: [m.stack; 2], bets: [0; 2], to_act: 0, raises: 0, ranges: m.ranges.clone(), rake: Rake::MICRO };
            let gb = Solver::new(spot, &flop_sizes(m.stack as f32 / m.pot as f32), &[]).unwrap().memory() as f32 / 1e9;
            let done = flops.iter().filter(|f| good(&dir.join(format!("{}-{f}.bin", m.id)), &origin(m, &parse_cards(f).unwrap()).0, target, false)).count();
            let n = |p: usize| m.ranges[p].iter().sum::<f32>();
            println!("{:<11} {:<30} {:>7.1} {:>7.1} {:>6.0} {:>6.0} {gb:>5.1} {done:>6}", m.id, m.line.join(" "), m.often * 1000.0, m.pot as f32 / 100.0, n(0), n(1));
        }
        println!("oop and ip: combos in each range. in 1000: hands at the table the line is for.");
    }

    // Every flop once, in the order of the steps.
    let mut jobs: Vec<Job> = vec![];
    let mut whats: Vec<&str> = vec![];
    for st in plan["steps"].as_array().unwrap() {
        whats.push(st["what"].as_str().unwrap_or(""));
        if steps.as_ref().is_some_and(|s| !s.contains(&whats.len())) {
            continue;
        }
        let n = if a.iter().any(|x| x == "--sample") { 1 } else { st["flops"].as_u64().unwrap() as usize };
        for (k, flop) in flops.iter().enumerate().take(n) {
            for id in st["matches"].as_array().unwrap().iter().map(|x| x.as_str().unwrap()) {
                if only.as_ref().is_some_and(|o| !o.split(',').any(|y| y == id)) {
                    continue;
                }
                let Some(m) = ms.iter().position(|m| m.id == id) else { continue };
                let file = dir.join(format!("{id}-{flop}.bin"));
                if !jobs.iter().any(|j| j.file == file) {
                    jobs.push(Job { step: whats.len(), m, flop: flop.to_string(), file, turns: k < deep && with_turns.contains(&id) });
                }
            }
        }
    }
    let all = jobs.len();
    // Everything stored counts, also what other steps have solved.
    let room = || std::fs::read_dir(dir).unwrap().flatten().filter(|f| f.path().extension().is_some_and(|x| x == "bin")).filter_map(|f| f.metadata().ok()).map(|x| x.len()).sum::<u64>() as f32 / 1e6;
    let planned: Vec<usize> = jobs.iter().map(|j| j.step).collect();
    jobs.retain(|j| !good(&j.file, &origin(&ms[j.m], &parse_cards(&j.flop).unwrap()).0, target, j.turns));
    println!("{all} flops in the plan, {} solved, {} to do; {:.1} MB stored", all - jobs.len(), jobs.len(), room());
    for (i, what) in whats.iter().enumerate() {
        let [n, left] = [planned.iter().filter(|&&s| s == i + 1).count(), jobs.iter().filter(|j| j.step == i + 1).count()];
        if n > 0 {
            println!("  step {:>2}: {:>3} of {n:>3} solved. {what}", i + 1, n - left);
        }
    }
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
        if room() >= max_mb {
            println!("The flops take {:.1} MB, as much as --max-mb allows. Shorten the plan or give more room.", room());
            break;
        }
        let t = Instant::now();
        let say = solve(&ms[j.m], j, target, cap, max_gb).unwrap_or_else(|why| {
            failed += 1;
            format!("FAILED, {why}")
        });
        took += t.elapsed().as_secs_f32();
        did += work(j);
        let left = took / did * jobs[k + 1..].iter().map(work).sum::<f32>().abs() / 60.0;
        println!("[{}/{}, step {}] {} {}: {say}; about {left:.0} min left, {:.1} MB", k + 1, jobs.len(), j.step, ms[j.m].id, j.flop, room());
    }
    if failed > 0 {
        println!("{failed} flops failed; the same command tries them again.");
    }
}
