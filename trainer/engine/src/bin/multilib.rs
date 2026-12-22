//! `multilib BLUEPRINT.bin CACHE_DIR OUT_DIR [--list] [--sample] [--threads 3] [--effort 1] [--only id,id] [--minutes 6000]`
//!
//! Solves common pots with three to eight players and stores them for the trainer, one file per flop,
//! with the most likely turns and rivers after it. Phones are too slow to solve these themselves.
//!
//! * A file that is complete, and was made from this very preflop strategy, solver and settings, is
//!   skipped, so the builder can be stopped and started again, and one command brings everything up to date.
//! * `--list` prints every spot with the size of each range and solves nothing. `--sample` keeps to the
//!   spots marked for the small set. `--effort 4` gives every solve four times the work.
//!
//! File: u32 header length, JSON header, then blocks the header points into. All numbers little-endian.
//! `head.streets[k]` is one solved street: `from: [street, line]` says which line of which earlier one it
//! follows, `hands`/`weights` (u16 each, weight 65535 = full) list every live player's range, and
//! `nodes[].off` points at `freq[acts][hands]` (u8, 200 = always), `ev[acts][hands]` (i16, `unit` bb, money
//! already in the pot not counted as ours), `noise[acts][hands]` (u8, `unit` bb: one standard error of the
//! distance to the best action, 255 = unknown) and `eq[hands]` (u8, 200 = wins always) in that order.

use pokey_bot::buckets::Buckets;
use pokey_bot::cards::*;
use pokey_bot::eval::{bit, eval, mask};
use pokey_bot::blueprint::Blueprint;
use pokey_bot::game::{position, Action, Rake, State};
use pokey_bot::rng::Rng;
use pokey_bot::{abstraction, buckets, cards, clock, game, rng};
use pokey_engine::Engine;
use serde_json::{json, Value};
use std::collections::HashMap;
use std::path::Path;
use std::time::{Duration, Instant};

mod eval {
    pub use pokey_bot::eval::*;
}
#[allow(dead_code, unused_imports)]
mod multi {
    include!(concat!(env!("OUT_DIR"), "/multi.rs"));
}
use multi::Multi;

/// Counts towards whether a stored file is still good: raise it when the format or the plan changes.
const VERSION: u32 = 3;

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
}

// Opens to 4 bb are what a raise at a live 1/2 or 2/5 table usually looks like ($8 and $20). 100 bb is
// $200 at 1/2 and $500 at 2/5, so one library serves both games.
const BOARDS: &[&str] = &["Kd8c5h", "9s8s6d", "Ah7h2c", "QsTd5s", "7c5d2h", "KhKc7s", "Js6s3s", "AdQc6s", "Tc7d2s", "8h8d4c"];
const FEW: &[&str] = &["Kd8c5h", "9s8s6d", "Ah7h2c", "Tc7d2s", "KhKc7s", "QsTd5s"];
const MATCHES: &[Match] = &[
    Match { id: "btn-sb-bb", title: "BTN raises, both blinds call", kind: "raised pot", players: 6, stack: 100, line: "f f f r2.5 c c", solo: Some("btn-bb"), flops: BOARDS, sample: 3 },
    Match { id: "co-btn-bb", title: "CO raises, BTN and BB call", kind: "raised pot", players: 6, stack: 100, line: "f f r2.5 c f c", solo: Some("co-bb"), flops: BOARDS, sample: 1 },
    Match { id: "utg-btn-bb", title: "UTG raises, BTN and BB call", kind: "raised pot", players: 6, stack: 100, line: "r2.5 f f c f c", solo: Some("utg-bb"), flops: BOARDS, sample: 1 },
    Match { id: "hj-co-btn", title: "HJ raises, CO and BTN call", kind: "raised pot", players: 6, stack: 100, line: "f r2.5 c c f f", solo: None, flops: FEW, sample: 0 },
    Match { id: "co-btn-bb-4x", title: "CO raises to 4 bb, BTN and BB call", kind: "raised pot", players: 6, stack: 100, line: "f f r4 c f c", solo: None, flops: FEW, sample: 0 },
    Match { id: "co-btn-sb-bb", title: "CO raises, BTN and both blinds call", kind: "raised pot", players: 6, stack: 100, line: "f f r2.5 c c c", solo: None, flops: FEW, sample: 1 },
    Match { id: "limp-btn-bb", title: "UTG limps, BTN raises, BB and UTG call", kind: "raised pot", players: 6, stack: 100, line: "c f f r4.5 f c c", solo: None, flops: FEW, sample: 0 },
    Match { id: "limp3", title: "BTN limps, SB calls, BB checks", kind: "limped pot", players: 6, stack: 100, line: "f f f c c x", solo: Some("limp-bb"), flops: BOARDS, sample: 1 },
    Match { id: "limp4", title: "HJ and BTN limp, SB calls, BB checks", kind: "limped pot", players: 6, stack: 100, line: "f c f c c x", solo: None, flops: FEW, sample: 1 },
    Match { id: "limp5", title: "Three players limp, SB calls, BB checks", kind: "limped pot", players: 6, stack: 100, line: "c f c c c x", solo: None, flops: FEW, sample: 0 },
    Match { id: "limp6", title: "Four players limp, SB calls, BB checks", kind: "limped pot", players: 8, stack: 100, line: "c f c f c c c x", solo: None, flops: FEW, sample: 0 },
    Match { id: "limp8", title: "Everybody limps, BB checks", kind: "limped pot", players: 8, stack: 100, line: "c c c c c c c x", solo: None, flops: FEW, sample: 0 },
    Match { id: "squeeze", title: "HJ raises, CO calls, BTN 3-bets, both call", kind: "3-bet pot", players: 6, stack: 100, line: "f r2.5 c r11 f f c c", solo: None, flops: FEW, sample: 0 },
    Match { id: "bb-squeeze", title: "CO raises, BTN calls, BB 3-bets, both call", kind: "3-bet pot", players: 6, stack: 100, line: "f f r2.5 c f r13 c c", solo: None, flops: FEW, sample: 0 },
    // The same stories with one opponent, solved the same way, so that the two can be set side by side.
    Match { id: "btn-bb", title: "BTN raises, BB calls", kind: "heads-up", players: 6, stack: 100, line: "f f f r2.5 f c", solo: None, flops: BOARDS, sample: 3 },
    Match { id: "co-bb", title: "CO raises, BB calls", kind: "heads-up", players: 6, stack: 100, line: "f f r2.5 f f c", solo: None, flops: BOARDS, sample: 1 },
    Match { id: "utg-bb", title: "UTG raises, BB calls", kind: "heads-up", players: 6, stack: 100, line: "r2.5 f f f f c", solo: None, flops: BOARDS, sample: 0 },
    Match { id: "limp-bb", title: "BTN limps, BB checks", kind: "heads-up", players: 6, stack: 100, line: "f f f c f x", solo: None, flops: BOARDS, sample: 0 },
];

const RAKE: Rake = Rake::MICRO;
/// Combos held less often than this, against the most common one, are left out: they cost as much to
/// solve as real hands and teach nothing.
const SLIVER: f32 = 0.05;
/// Decisions reached less often than this are not stored.
const RARE: f32 = 0.004;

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

/// Share of the pot each live player wins if the rest is dealt out, and the same for every hand of `me`.
fn equity(board: &[Card], reach: &[Range], live: &[usize], me: usize, hands: &[usize], rng: &mut Rng) -> (Vec<f64>, Vec<f32>) {
    let lists: Vec<Vec<(usize, f32)>> = live
        .iter()
        .map(|&p| {
            let mut t = 0.0;
            reach[p].iter().enumerate().filter(|x| *x.1 > 0.0).map(|(c, w)| { t += w; (c, t) }).collect()
        })
        .collect();
    let base = mask(board);
    let cards = |c: usize| bit(COMBOS[c].0) | bit(COMBOS[c].1);
    // One hand each for the players in `who`, none sharing a card, then the rest of the board.
    let sample = |who: &[usize], rng: &mut Rng| -> Option<(Vec<u64>, u64)> {
        'again: for _ in 0..3000 {
            let mut used = base;
            let mut out = vec![];
            for &i in who {
                let l = &lists[i];
                let x = rng.f32() * l[l.len() - 1].1;
                let h = cards(l[l.partition_point(|y| y.1 <= x).min(l.len() - 1)].0);
                if used & h != 0 {
                    continue 'again;
                }
                used |= h;
                out.push(h);
            }
            let mut b = base;
            while b.count_ones() < 5 {
                let c = bit(rng.below(52) as u8);
                if used & c == 0 {
                    used |= c;
                    b |= c;
                }
            }
            return Some((out, b));
        }
        None
    };
    let mut all = vec![0.0; live.len()];
    let every: Vec<usize> = (0..live.len()).collect();
    let mut n = 0.0;
    for _ in 0..20_000 {
        let Some((h, b)) = sample(&every, rng) else { break };
        let v: Vec<u32> = h.iter().map(|h| eval(h | b)).collect();
        let top = *v.iter().max().unwrap();
        let k = v.iter().filter(|&&x| x == top).count() as f64;
        v.iter().enumerate().filter(|x| *x.1 == top).for_each(|(i, _)| all[i] += 1.0 / k);
        n += 1.0;
    }
    all.iter_mut().for_each(|x| *x /= f64::max(n, 1.0));
    let others: Vec<usize> = every.iter().copied().filter(|&i| live[i] != me).collect();
    let (mut win, mut tot) = (vec![0.0f32; hands.len()], vec![0.0f32; hands.len()]);
    for _ in 0..if board.len() == 5 { 1500 } else { 4000 } {
        let Some((h, b)) = sample(&others, rng) else { break };
        let v: Vec<u32> = h.iter().map(|h| eval(h | b)).collect();
        let top = *v.iter().max().unwrap();
        let k = v.iter().filter(|&&x| x == top).count() as f32;
        let used = h.iter().fold(b, |x, h| x | h);
        for (i, &c) in hands.iter().enumerate() {
            let c = cards(c);
            if used & c == 0 {
                let x = eval(c | b);
                win[i] += if x > top { 1.0 } else if x == top { 1.0 / (k + 1.0) } else { 0.0 };
                tot[i] += 1.0;
            }
        }
    }
    (all, win.iter().zip(&tot).map(|(w, t)| if *t > 0.0 { w / t } else { f32::NAN }).collect())
}

#[derive(Default)]
struct Out {
    streets: Vec<Value>,
    data: Vec<u8>,
    unit: f64,
    worst: [f64; 4],
}

/// A line that ends a street with enough players left: its path, chance, table state and ranges.
struct End {
    path: Vec<usize>,
    chance: f32,
    state: State,
    reach: Vec<Range>,
}

fn act(a: &Action, s: &State) -> Value {
    let p = s.to_act as usize;
    let facing = s.to_call() > 0;
    match a {
        Action::Fold => json!({"t": "f"}),
        Action::Call => json!({"t": if facing { "c" } else { "x" }}),
        Action::RaiseTo(x) if *x >= s.bet[p] + s.stack[p] => json!({"t": if s.cur_bet > 0 { "r" } else { "b" }, "to": *x as f64 / 100.0, "allin": true}),
        Action::RaiseTo(x) => json!({"t": if s.cur_bet > 0 { "r" } else { "b" }, "to": *x as f64 / 100.0}),
    }
}

impl Out {
    fn at(&self) -> usize {
        self.data.len()
    }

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
        // The attacker needs time too: with too little the gain comes out too small and the solve looks too good.
        // With four players and 6,000 it found less than nothing for some seats, so it grows with every player past three.
        let hunt = (effort * (live.len().max(3) - 2).pow(2) as f64 * if river { 16_000.0 } else { 6_000.0 }) as u32;
        let gains: Vec<_> = live.iter().map(|&p| if base.can_act(p) { m.gain(bk, p, hunt, 9) } else { Default::default() }).collect();
        let checked = t.elapsed() - solved;
        println!("    {} solved in {solved:.0?}, checked in {checked:.0?}", cards_name(board));
        // A gain below zero is chance: the attacker found nothing.
        let gain: Vec<f64> = gains.iter().map(|g| (g.total.max(g.shared) / pot).max(0.0)).collect();
        let worst = gain.iter().copied().fold(0.0, f64::max);
        let k = board.len() - 2;
        self.worst[k] = self.worst[k].max(worst);
        let worth = m.worth(bk, [12_000, 24_000, 60_000][board.len() - 3], 5);
        let priced = t.elapsed() - solved - checked;

        let dead = mask(board);
        let start: Vec<Range> = ranges.iter().map(|r| r.iter().enumerate().map(|(c, &w)| if dead & (bit(COMBOS[c].0) | bit(COMBOS[c].1)) == 0 { w } else { 0.0 }).collect()).collect();
        let mut lists = vec![];
        for &p in &live {
            let hands = m.combos(p);
            let off = self.at();
            hands.iter().for_each(|&c| self.data.extend((c as u16).to_le_bytes()));
            hands.iter().for_each(|&c| self.data.extend(((start[p][c] * 65535.0).round() as u16).to_le_bytes()));
            lists.push(json!({"n": hands.len(), "off": off}));
        }
        let mut nodes = vec![];
        let mut ends = vec![];
        let mut rng = Rng::new(77);
        // Every line, with how often it comes up and both what everybody holds and what is in the middle.
        let ids: HashMap<Vec<usize>, usize> = m.ids();
        let mut todo = vec![(vec![], 1.0f32, base, start)];
        while let Some((path, odds, s, reach)) = todo.pop() {
            let id = ids[&path];
            let p = s.to_act as usize;
            let node = &m.nodes[id];
            let hands = m.combos(p);
            let w = hands.len();
            let na = node.acts.len();
            let freq: Vec<Vec<f32>> = hands.iter().map(|&c| m.strategy(&path, c).unwrap()).collect();
            let mine: f32 = hands.iter().map(|&c| reach[p][c]).sum();
            let mix: Vec<f32> = (0..na).map(|a| hands.iter().zip(&freq).map(|(&c, f)| reach[p][c] * f[a]).sum::<f32>() / mine.max(1e-9)).collect();
            if odds >= RARE {
                let now: Vec<usize> = (0..n).filter(|&q| s.is_live(q)).collect();
                let (all, own) = equity(board, &reach, &now, p, &hands, &mut rng);
                let off = self.at();
                (0..na).for_each(|a| freq.iter().for_each(|f| self.data.push((f[a] * 200.0).round() as u8)));
                let x = &worth[id];
                x.ev[..na * w].iter().for_each(|&v| {
                    let v = if v.is_nan() { i16::MIN } else { (v as f64 / 100.0 / self.unit).round().clamp(-32000.0, 32000.0) as i16 };
                    self.data.extend(v.to_le_bytes());
                });
                x.noise[..na * w].iter().for_each(|&v| self.data.push((v as f64 / 100.0 / self.unit).ceil().min(255.0) as u8));
                own.iter().for_each(|&v| self.data.push(if v.is_nan() { 255 } else { (v * 200.0).round() as u8 }));
                let r3 = |x: f64| (x * 1000.0).round() / 1000.0;
                nodes.push(json!({
                    "s": path, "p": live.iter().position(|&q| q == p), "acts": node.acts.iter().map(|a| act(a, &s)).collect::<Vec<_>>(),
                    "bets": live.iter().map(|&q| s.bet[q] as f64 / 100.0).collect::<Vec<_>>(), "stacks": live.iter().map(|&q| s.stack[q] as f64 / 100.0).collect::<Vec<_>>(),
                    "in": live.iter().map(|&q| s.is_live(q) as u8).collect::<Vec<_>>(), "pot": s.pot() as f64 / 100.0, "call": s.to_call() as f64 / 100.0,
                    "off": off, "mix": mix.iter().map(|&x| r3(x as f64)).collect::<Vec<_>>(), "odds": r3(odds as f64),
                    "eq": live.iter().map(|q| now.iter().position(|x| x == q).map(|i| r3(all[i]))).collect::<Vec<_>>(),
                }));
            }
            for a in 0..na {
                let mut t = s;
                t.apply(node.acts[a]);
                let mut r = reach.clone();
                hands.iter().zip(&freq).for_each(|(&c, f)| r[p][c] *= f[a]);
                let mut to = path.clone();
                to.push(a);
                let odds = odds * mix[a];
                if m.has(&path, a) {
                    if odds >= RARE {
                        todo.push((to, odds, t, r));
                    }
                } else if !t.done && (t.live() > 2 || live.len() == 2) {
                    ends.push(End { path: to, chance: odds, state: t, reach: r });
                }
            }
        }
        nodes.sort_by(|a, b| b["odds"].as_f64().unwrap().total_cmp(&a["odds"].as_f64().unwrap()));
        ends.sort_by(|a, b| b.chance.total_cmp(&a.chance));
        println!("    {}: {} nodes ({} kept), {} its in {:.0?}, checked in {:.0?}, priced in {:.0?}; one player could gain {} % of the pot, {:.1}% of later play untrained", cards_name(board), m.nodes.len(), nodes.len(), m.iterations(), solved, checked, priced,
            gain.iter().map(|x| format!("{:.2}", x * 100.0)).collect::<Vec<_>>().join(" / "), gains.iter().map(|g| g.unknown).fold(0.0, f64::max) * 100.0);
        let r5 = |x: f64| (x * 1e5).round() / 1e5;
        self.streets.push(json!({
            "board": cards_name(board), "from": from, "chance": (chance as f64 * 1000.0).round() / 1000.0,
            "gain": gain.iter().map(|&x| r5(x)).collect::<Vec<_>>(), "iters": m.iterations(), "ranges": lists, "nodes": nodes,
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
    let threads = num("--threads", 3.0) as usize;
    rayon::ThreadPoolBuilder::new().num_threads(threads).build_global().unwrap();
    let pre = Blueprint::load(Path::new(&a[1])).expect("cannot read the preflop strategy").to_bytes();
    // Which strategy, solver and plan a file was made with. The solver's own text is part of it.
    let made = format!("{:016x}", fnv(fnv(fnv(0xcbf2_9ce4_8422_2325, &pre), include_bytes!(concat!(env!("OUT_DIR"), "/multi.rs"))), format!("{VERSION} {effort} {sample}").as_bytes()));
    let mut e = Engine::default();
    e.load(&pre).unwrap();
    let picked: Vec<&Match> = MATCHES.iter().filter(|m| val("--only").map_or(true, |x| x.split(',').any(|y| y == m.id))).collect();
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
    let (turn_lines, turn_cards, river_lines, river_cards) = if sample { (1, 1, 1, 1) } else { (2, 3, 1, 2) };
    let mut skipped = vec![];
    // Breadth first: one flop for every matchup, then the next.
    for round in 0..BOARDS.len() {
        for m in &picked {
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
            for end in ends.iter().take(turn_lines).filter(|x| x.chance > 0.02) {
                for c in next_cards(&board, turn_cards) {
                    let b = [&board[..], &[c]].concat();
                    let r: Vec<Range> = end.reach.iter().map(|r| if r.iter().any(|&x| x > 0.0) { trim(r.clone()) } else { r.clone() }).collect();
                    let k = o.streets.len();
                    let Some(next) = o.street(&bk, end.state, &b, &r, json!([0, end.path]), end.chance, effort) else { continue };
                    for end in next.iter().take(river_lines).filter(|x| x.chance > 0.05) {
                        for c in next_cards(&b, river_cards) {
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
    let b = std::fs::read(file).ok()?;
    let n = u32::from_le_bytes(b.get(..4)?.try_into().ok()?) as usize;
    serde_json::from_slice(b.get(4..4 + n)?).ok()
}

/// What the app reads first. Files from an older strategy stay in it until they are replaced.
fn write_index(dir: &Path, made: &str) {
    let mut out = vec![];
    for f in std::fs::read_dir(dir).unwrap().flatten().map(|f| f.path()).filter(|f| f.extension().is_some_and(|x| x == "bin")) {
        let Some(h) = header(&f) else { continue };
        let place = MATCHES.iter().position(|m| h["match"] == m.id).unwrap_or(99);
        let streets: Vec<Value> = h["streets"].as_array().unwrap().iter().map(|s| json!([s["board"], s["gain"].as_array().unwrap().iter().filter_map(|x| x.as_f64()).fold(0.0, f64::max)])).collect();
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
