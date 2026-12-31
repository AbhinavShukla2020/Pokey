//! `multilib BLUEPRINT.bin CACHE_DIR OUT_DIR [--list] [--sample] [--threads 1] [--effort 1] [--only id,id] [--minutes 6000]`
//!
//! Solves common pots with three to eight players and stores them for the trainer, one file per flop. Phones are far too
//! slow for a multiway flop. They solve turns and rivers themselves (`crowd.rs`), so only a few pots carry a turn and a
//! river, to have something to show at once.
//!
//! * A file that is complete, and was made from this very preflop strategy, solver and settings, is
//!   skipped, so the builder can be stopped and started again, and one command brings everything up to date.
//! * Works through the steps of `STEPS` in order, most useful first, and inside a step one flop for every matchup before
//!   the next, so that it is worth having whenever it is stopped.
//! * `--list` prints every spot with the size of each range and solves nothing. `--sample` keeps to the
//!   spots marked for the small set. `--effort 4` gives every solve four times the work.
//!
//! File (gzip): u32 header length, JSON header, then blocks the header points into. All numbers little-endian.
//! `head.streets[k]` is one solved street: `from: [street, line]` says which line of which earlier one it
//! follows, `hands`/`weights` (u16 each, weight 65535 = full) list every live player's range, and
//! `nodes[].off` points at `freq[acts][hands]` (u8, 200 = always), `ev[acts][hands]` (i16, `unit` bb, money
//! already in the pot not counted as ours), `noise[acts][hands]` (u8, `unit` bb: one standard error of the
//! distance to the best action, 255 = unknown) and `eq[hands]` (u8, 200 = wins always) in that order.
//!
//! A river with three or more players stored anew needs `bot/eval/river-steady/keep.mjs` afterwards, which takes away the marks that longer solves do not repeat (bot/eval/RIVER-STEADY.md); trainer/test/multiway/steady.test.mjs
//! fails until then.
//!
//! Accuracy, per street: `ref` is what the exact checker (`bot/exact`) found on test spots solved with as many rounds,
//! `crowd::left`; `gain` is what was found for each player of this very pot, on rivers and on turns with up to three players. On a flop that search
//! groups river hands and reads far too low, so it is not made there and `gain` is empty.

use pokey_bot::buckets::Buckets;
use pokey_bot::cards::*;
use pokey_bot::blueprint::Blueprint;
use pokey_bot::game::{position, Action, Rake, State};
use flate2::{read::GzDecoder, write::GzEncoder, Compression};
use pokey_engine::crowd::left;
use pokey_engine::multi::Multi;
use pokey_engine::street::{keep, End};
use pokey_engine::Engine;
use serde_json::{json, Value};
use std::io::{Read, Write};
use std::path::Path;
use std::time::{Duration, Instant};

/// Part of every file. A file of an older version is solved again.
const VERSION: u32 = 4;

struct Match {
    id: &'static str,
    title: &'static str,
    /// What kind of pot, for the lists in the app.
    kind: &'static str,
    players: usize,
    stack: i32,
    line: &'static str,
    /// A pot with the same story and one opponent, to compare with.
    solo: Option<&'static str>,
    flops: &'static [&'static str],
    /// How many of the flops are in the small set.
    sample: usize,
    /// How many of the flops come with a turn and a river.
    later: usize,
}

// Opens to 4 bb are what a raise at a live 1/2 or 2/5 table usually looks like ($8 and $20). 100 bb is
// $200 at 1/2 and $500 at 2/5, so one library serves both games.
const BOARDS: &[&str] = &["Kd8c5h", "9s8s6d", "Ah7h2c", "QsTd5s", "7c5d2h", "KhKc7s", "Js6s3s", "AdQc6s", "Tc7d2s", "8h8d4c"];
const FEW: &[&str] = &["Kd8c5h", "9s8s6d", "Ah7h2c", "Tc7d2s", "KhKc7s", "QsTd5s"];
const SOME: &[&str] = &["Kd8c5h", "9s8s6d", "Ah7h2c", "KhKc7s"];
const TWO: &[&str] = &["Kd8c5h", "9s8s6d"];
const STEPS: &[&[Match]] = &[
    // A raise and two callers, the button against both blinds, and the same with one opponent to compare with.
    &[
        Match { id: "btn-sb-bb", title: "BTN raises, both blinds call", kind: "raised pot", players: 6, stack: 100, line: "f f f r2.5 c c", solo: Some("btn-bb"), flops: BOARDS, sample: 3, later: 2 },
        Match { id: "co-btn-bb", title: "CO raises, BTN and BB call", kind: "raised pot", players: 6, stack: 100, line: "f f r2.5 c f c", solo: Some("co-bb"), flops: BOARDS, sample: 1, later: 2 },
        Match { id: "utg-btn-bb", title: "UTG raises, BTN and BB call", kind: "raised pot", players: 6, stack: 100, line: "r2.5 f f c f c", solo: Some("utg-bb"), flops: BOARDS, sample: 1, later: 1 },
        Match { id: "btn-bb", title: "BTN raises, BB calls", kind: "heads-up", players: 6, stack: 100, line: "f f f r2.5 f c", solo: None, flops: BOARDS, sample: 3, later: 0 },
        Match { id: "co-bb", title: "CO raises, BB calls", kind: "heads-up", players: 6, stack: 100, line: "f f r2.5 f f c", solo: None, flops: BOARDS, sample: 1, later: 0 },
        Match { id: "hj-co-btn", title: "HJ raises, CO and BTN call", kind: "raised pot", players: 6, stack: 100, line: "f r2.5 c c f f", solo: None, flops: FEW, sample: 0, later: 0 },
        Match { id: "co-btn-bb-4x", title: "CO raises to 4 bb, BTN and BB call", kind: "raised pot", players: 6, stack: 100, line: "f f r4 c f c", solo: None, flops: FEW, sample: 0, later: 0 },
        Match { id: "co-btn-sb-bb", title: "CO raises, BTN and both blinds call", kind: "raised pot", players: 6, stack: 100, line: "f f r2.5 c c c", solo: None, flops: FEW, sample: 1, later: 1 },
        Match { id: "utg-bb", title: "UTG raises, BB calls", kind: "heads-up", players: 6, stack: 100, line: "r2.5 f f f f c", solo: None, flops: FEW, sample: 0, later: 0 },
    ],
    // Limped pots.
    &[
        Match { id: "limp3", title: "BTN limps, SB calls, BB checks", kind: "limped pot", players: 6, stack: 100, line: "f f f c c x", solo: Some("limp-bb"), flops: BOARDS, sample: 1, later: 2 },
        Match { id: "limp4", title: "HJ and BTN limp, SB calls, BB checks", kind: "limped pot", players: 6, stack: 100, line: "f c f c c x", solo: None, flops: FEW, sample: 1, later: 1 },
        Match { id: "limp5", title: "Three players limp, SB calls, BB checks", kind: "limped pot", players: 6, stack: 100, line: "c f c c c x", solo: None, flops: SOME, sample: 0, later: 0 },
        Match { id: "limp-btn-bb", title: "UTG limps, BTN raises, BB and UTG call", kind: "raised pot", players: 6, stack: 100, line: "c f f r4.5 f c c", solo: None, flops: FEW, sample: 0, later: 0 },
        Match { id: "limp-bb", title: "BTN limps, BB checks", kind: "heads-up", players: 6, stack: 100, line: "f f f c f x", solo: None, flops: FEW, sample: 0, later: 0 },
    ],
    // 3-bet pots with a caller.
    &[
        Match { id: "squeeze", title: "HJ raises, CO calls, BTN 3-bets, both call", kind: "3-bet pot", players: 6, stack: 100, line: "f r2.5 c r11 f f c c", solo: None, flops: FEW, sample: 0, later: 1 },
        Match { id: "bb-squeeze", title: "CO raises, BTN calls, BB 3-bets, both call", kind: "3-bet pot", players: 6, stack: 100, line: "f f r2.5 c f r13 c c", solo: None, flops: FEW, sample: 0, later: 1 },
    ],
    // Five to eight players.
    &[
        Match { id: "raise5", title: "UTG raises, four players call", kind: "raised pot", players: 6, stack: 100, line: "r2.5 f c c c c", solo: None, flops: SOME, sample: 0, later: 0 },
        Match { id: "limp6", title: "Four players limp, SB calls, BB checks", kind: "limped pot", players: 8, stack: 100, line: "c f c f c c c x", solo: None, flops: SOME, sample: 0, later: 0 },
        Match { id: "limp8", title: "Everybody limps, BB checks", kind: "limped pot", players: 8, stack: 100, line: "c c c c c c c x", solo: None, flops: TWO, sample: 0, later: 0 },
    ],
];

const RAKE: Rake = Rake::MICRO;
/// Combos held less often than this, against the most common one, are left out: they cost as much to
/// solve as real hands and teach nothing.
const SLIVER: f32 = 0.05;
fn fnv(h: u64, b: &[u8]) -> u64 {
    b.iter().fold(h, |h, &x| (h ^ x as u64).wrapping_mul(0x100_0000_01b3))
}

fn action(s: &State, t: &str) -> Action {
    s.legalize(match t.as_bytes()[0] {
        b'f' => Action::Fold,
        b'r' => Action::RaiseTo((t[1..].parse::<f64>().unwrap() * 100.0).round() as i32),
        _ => Action::Call,
    })
}

/// The table on the flop and every seat's range, or why this line does not work.
fn deal(e: &mut Engine, m: &Match) -> Result<(State, Vec<Range>), String> {
    let line: Vec<&str> = m.line.split(' ').collect();
    let v: Value = serde_json::from_str(&e.call(&json!({"op": "preflop", "line": line, "players": m.players, "stack": m.stack}).to_string())).unwrap();
    if let Some(x) = v["error"].as_str() {
        return Err(x.into());
    }
    if v["over"] != true || v["known"] != true {
        return Err(format!("over {}, known {}", v["over"], v["known"]));
    }
    let mut s = State::new(&vec![m.stack * 100; m.players]);
    for t in &line {
        s.apply(action(&s, t));
    }
    if s.street != 1 || s.done {
        return Err("the line does not reach a flop".into());
    }
    let mut out = vec![vec![0.0; NC]; m.players];
    for p in (0..m.players).filter(|&p| s.is_live(p)) {
        // Our own strategy hardly ever limps along, so everybody who does, but for the small blind, plays
        // like the loose limper that the strategy was trained against.
        let along = m.kind == "limped pot" && p > 1;
        let r: Vec<f32> = (0..NC).map(|c| CLASS[c] as usize).map(|k| if along { pokey_bot::buckets::limper(k) } else { v["seats"][p]["reach"][k].as_f64().unwrap() as f32 }).collect();
        out[p] = trim(r);
        if out[p].iter().sum::<f32>() < 8.0 {
            return Err(format!("{} gets here with {:.1} combos", position(m.players, p), out[p].iter().sum::<f32>()));
        }
    }
    Ok((s, out))
}
/// Scale to a most common hand of one and drop the slivers.
fn trim(mut r: Range) -> Range {
    let top = r.iter().copied().fold(0.0, f32::max);
    r.iter_mut().for_each(|x| *x = if *x < SLIVER * top { 0.0 } else { *x / top });
    r
}

#[derive(Default)]
struct Out {
    streets: Vec<Value>,
    data: Vec<u8>,
    unit: f64,
    worst: [f64; 4],
}

impl Out {
    /// Solve one street, measure it, store it. Returns the lines that go on, most likely first.
    fn street(&mut self, bk: &Buckets, base: State, board: &[Card], ranges: &[Range], from: Value, chance: f32, effort: f64) -> Option<Vec<End>> {
        let t = Instant::now();
        let n = base.n as usize;
        let live: Vec<usize> = (0..n).filter(|&p| base.is_live(p)).collect();
        let m = Multi::new(base, board, ranges, RAKE, &[])?;
        let river = board.len() == 5;
        // Work in iterations, not seconds: a busy machine must not make a worse library.
        let iters = (effort * if river { 60_000.0 } else { 40_000.0 }) as u32;
        m.solve(bk, iters, Duration::from_secs(36_000), 1);
        let solved = t.elapsed();
        let pot = base.pot() as f64;
        println!("    {} {} its in {solved:.0?}, {} nodes", cards_name(board), m.iterations(), m.nodes.len());
        // The attacker needs time too: with too little the gain comes out too small and the solve looks too good. `ref`
        // makes up for that. On a flop no amount of time is enough, and with four or more players on a turn the search takes many
        // times as long as the solve.
        let hunt = (effort * if river { 16_000.0 } else { 10_000.0 }) as u32;
        let gains: Vec<_> = live.iter().filter(|_| river || board.len() == 4 && live.len() < 4).map(|&p| if base.can_act(p) { m.gain(bk, p, hunt, 9) } else { Default::default() }).collect();
        let checked = t.elapsed() - solved;
        println!("    {} solved in {solved:.0?}, checked in {checked:.0?}", cards_name(board));
        // A gain below zero is chance: the attacker found nothing.
        let gain: Vec<f64> = gains.iter().map(|g| (g.total.max(g.shared) / pot).max(0.0)).collect();
        let known = left(base.street, live.len(), m.iterations());
        let worst = gain.iter().copied().fold(known, f64::max);
        let k = board.len() - 2;
        self.worst[k] = self.worst[k].max(worst);
        let worth = m.worth(bk, [12_000, 24_000, 60_000][board.len() - 3], 5);
        let priced = t.elapsed() - solved - checked;

        let (lists, nodes, ends) = keep(&m, &worth, base, board, ranges, self.unit, 4000, &[], &mut self.data);
        println!("    {}: {} nodes ({} kept), {} its in {:.0?}, checked in {:.0?}, priced in {:.0?}; one player could gain {} % of the pot (reference {:.2}%), {:.1}% of later play untrained", cards_name(board), m.nodes.len(), nodes.len(), m.iterations(), solved, checked, priced,
            gain.iter().map(|x| format!("{:.2}", x * 100.0)).collect::<Vec<_>>().join(" / "), known * 100.0, gains.iter().map(|g| g.unknown).fold(0.0, f64::max) * 100.0);
        let r5 = |x: f64| (x * 1e5).round() / 1e5;
        self.streets.push(json!({
            "board": cards_name(board), "from": from, "chance": (chance as f64 * 1000.0).round() / 1000.0,
            "gain": gain.iter().map(|&x| r5(x)).collect::<Vec<_>>(), "ref": r5(known), "iters": m.iterations(), "ranges": lists, "nodes": nodes,
        }));
        Some(ends)
    }
}

/// A blank and a card that changes things: finishes a flush draw, or else tops or pairs the board.
fn next_cards(board: &[Card], n: usize) -> Vec<Card> {
    let ranks: Vec<usize> = board.iter().map(|&c| rank(c)).collect();
    let top = *ranks.iter().max().unwrap();
    let count = |s: usize| board.iter().filter(|&&c| suit(c) == s).count();
    let flush = (0..4).max_by_key(|&s| count(s)).unwrap();
    let live = count(flush) >= 2;
    let deck: Vec<Card> = (0..52u8).map(|k| ((k as usize * 23 + 11) % 52) as u8).filter(|c| !board.contains(c)).collect();
    let near = |r: usize| ranks.iter().filter(|&&x| x.abs_diff(r) <= 2).count();
    let find = |f: &dyn Fn(usize, usize) -> bool| deck.iter().copied().filter(|&c| f(rank(c), suit(c))).min_by_key(|&c| near(rank(c)));
    let mut out = vec![];
    for c in [
        find(&|r, s| r < top && !ranks.contains(&r) && !(live && s == flush)),
        find(&|r, s| live && s == flush && !ranks.contains(&r)),
        find(&|r, s| r > top && !(live && s == flush)),
        find(&|r, s| r == top && s != flush),
    ].into_iter().flatten() {
        if out.len() < n && !out.contains(&c) {
            out.push(c);
        }
    }
    out
}

fn main() {
    let a: Vec<String> = std::env::args().collect();
    let val = |k: &str| a.iter().position(|x| x == k).and_then(|i| a.get(i + 1));
    let has = |k: &str| a.iter().any(|x| x == k);
    let num = |k: &str, d: f64| val(k).map_or(d, |x| x.parse().unwrap());
    let sample = has("--sample");
    let effort = num("--effort", 1.0);
    let threads = num("--threads", 1.0) as usize;
    rayon::ThreadPoolBuilder::new().num_threads(threads).build_global().unwrap();
    let pre = Blueprint::load(Path::new(&a[1])).expect("cannot read the preflop strategy").to_bytes();
    // Which strategy, solver and plan a file was made with. The solver's own text is part of it.
    let made = format!("{:016x}", fnv(fnv(fnv(0xcbf2_9ce4_8422_2325, &pre), include_bytes!(concat!(env!("OUT_DIR"), "/multi.rs"))), format!("{VERSION} {effort} {sample}").as_bytes()));
    let mut e = Engine::default();
    e.load(&pre).unwrap();
    let picked: Vec<&Match> = STEPS.iter().copied().flatten().filter(|m| val("--only").map_or(true, |x| x.split(',').any(|y| y == m.id))).collect();
    if has("--list") {
        for m in &picked {
            match deal(&mut e, m) {
                Ok((s, r)) => println!("{:14} {:48} pot {:5.1}  {}", m.id, m.title, s.pot() as f32 / 100.0, (0..m.players).filter(|&p| s.is_live(p)).map(|p| format!("{} {:.0}", position(m.players, p), r[p].iter().sum::<f32>())).collect::<Vec<_>>().join(", ")),
                Err(x) => println!("{:14} {:48} NOT POSSIBLE: {x}", m.id, m.title),
            }
        }
        return;
    }
    let dir = Path::new(&a[3]);
    std::fs::create_dir_all(dir).unwrap();
    let bk = Buckets::load_or_build(Path::new(&a[2]));
    let t0 = Instant::now();
    let minutes = num("--minutes", 6000.0);
    let mut skipped = vec![];
    // Step by step, and in each one flop for every matchup, then the next.
    for (step, round) in (0..STEPS.len()).flat_map(|s| (0..BOARDS.len()).map(move |r| (s, r))) {
        for m in picked.iter().filter(|m| STEPS[step].iter().any(|x| x.id == m.id)) {
            let most = if sample { m.sample } else { m.flops.len() };
            let Some(flop) = m.flops[..most].get(round) else { continue };
            let id = format!("{}-{flop}", m.id);
            let file = dir.join(format!("{id}.bin"));
            if header(&file).is_some_and(|h| h["made"] == made.as_str()) {
                continue;
            }
            if t0.elapsed().as_secs_f64() / 60.0 > minutes {
                println!("out of time; run it again to go on");
                write_index(dir, &made);
                return;
            }
            let (s, ranges) = match deal(&mut e, m) {
                Ok(x) => x,
                Err(x) => {
                    skipped.push(format!("{}: {x}", m.id));
                    continue;
                }
            };
            println!("{id}");
            let t = Instant::now();
            let board = parse_cards(flop).unwrap();
            let mut o = Out { unit: if m.stack * m.players as i32 > 320 && s.live() > 3 { 0.02 } else { 0.01 }, ..Default::default() };
            let Some(ends) = o.street(&bk, s, &board, &ranges, Value::Null, 1.0, effort) else {
                skipped.push(format!("{id}: no solution"));
                continue;
            };
            for end in ends.iter().take((round < m.later || sample) as usize).filter(|x| x.chance > 0.02) {
                for c in next_cards(&board, 1) {
                    let b = [&board[..], &[c]].concat();
                    let r: Vec<Range> = end.reach.iter().map(|r| if r.iter().any(|&x| x > 0.0) { trim(r.clone()) } else { r.clone() }).collect();
                    let k = o.streets.len();
                    let Some(next) = o.street(&bk, end.state, &b, &r, json!([0, end.path]), end.chance, effort) else { continue };
                    for end in next.iter().take(1).filter(|x| x.chance > 0.05) {
                        for c in next_cards(&b, 1) {
                            let b = [&b[..], &[c]].concat();
                            let r: Vec<Range> = end.reach.iter().map(|r| if r.iter().any(|&x| x > 0.0) { trim(r.clone()) } else { r.clone() }).collect();
                            o.street(&bk, end.state, &b, &r, json!([k, end.path]), end.chance, effort);
                        }
                    }
                }
            }
            let seats: Vec<usize> = (0..m.players).filter(|&p| s.is_live(p)).collect();
            let head = json!({
                "v": VERSION, "made": made, "id": id, "match": m.id, "title": m.title, "kind": m.kind, "solo": m.solo.map(|x| format!("{x}-{flop}")),
                "players": m.players, "line": m.line.split(' ').collect::<Vec<_>>(), "seats": seats, "board": flop, "full": m.stack,
                "pot": s.pot() as f64 / 100.0, "stack": seats.iter().map(|&p| s.stack[p]).min().unwrap() as f64 / 100.0,
                "rake": [RAKE.pct, RAKE.cap / 100.0], "unit": o.unit, "worst": o.worst[1..].iter().map(|x| (x * 1e5).round() / 1e5).collect::<Vec<_>>(), "streets": o.streets,
            }).to_string().into_bytes();
            let mut b = (head.len() as u32).to_le_bytes().to_vec();
            b.extend(&head);
            b.extend(&o.data);
            let tmp = file.with_extension("tmp");
            let mut z = GzEncoder::new(vec![], Compression::best());
            z.write_all(&b).unwrap();
            let b = z.finish().unwrap();
            std::fs::write(&tmp, &b).unwrap();
            std::fs::rename(&tmp, &file).unwrap();
            println!("  {} streets, {:.0} kB, {:.0} s", o.streets.len(), b.len() as f64 / 1e3, t.elapsed().as_secs_f32());
            write_index(dir, &made);
        }
    }
    write_index(dir, &made);
    skipped.sort();
    skipped.dedup();
    skipped.iter().for_each(|x| println!("left out: {x}"));
}

fn header(file: &Path) -> Option<Value> {
    let mut b = vec![];
    GzDecoder::new(std::fs::File::open(file).ok()?).read_to_end(&mut b).ok()?;
    let n = u32::from_le_bytes(b.get(..4)?.try_into().ok()?) as usize;
    serde_json::from_slice(b.get(4..4 + n)?).ok()
}

/// What the app reads first. Files from an older strategy stay in it until they are replaced.
fn write_index(dir: &Path, made: &str) {
    let mut out = vec![];
    for f in std::fs::read_dir(dir).unwrap().flatten().map(|f| f.path()).filter(|f| f.extension().is_some_and(|x| x == "bin")) {
        let Some(h) = header(&f) else { continue };
        let place = STEPS.iter().copied().flatten().position(|m| h["match"] == m.id).unwrap_or(99);
        let streets: Vec<Value> = h["streets"].as_array().unwrap().iter().map(|s| json!([s["board"], s["gain"].as_array().unwrap().iter().filter_map(|x| x.as_f64()).fold(s["ref"].as_f64().unwrap_or(0.0), f64::max)])).collect();
        let mut x = json!({"streets": streets, "kb": std::fs::metadata(&f).unwrap().len() / 1024});
        for k in ["id", "match", "title", "kind", "solo", "players", "line", "seats", "board", "full", "pot", "stack", "rake", "worst"] {
            x[k] = h[k].clone();
        }
        if h["made"] != made {
            x["old"] = json!(true);
        }
        out.push((place, h["board"].as_str().unwrap().to_string(), x));
    }
    out.sort_by(|a, b| (a.0, &a.1).cmp(&(b.0, &b.1)));
    let text: Vec<String> = out.iter().map(|x| x.2.to_string()).collect();
    std::fs::write(dir.join("index.json"), format!("[\n{}\n]\n", text.join(",\n"))).unwrap();
}
