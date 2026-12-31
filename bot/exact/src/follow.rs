//! `pokey-exact follow SPEC..`: a turn with three players solved as on a device, then a river after everybody checked. Every action the
//! trainer would show is priced three ways and held against exact prices of the same play. See bot/eval/FOLLOW-UP.md.
//! Build with FAST_HELD=40000000. SPEC: lines `name T1`, `board Kd8c5h2s`, `river 9h`, `pot 7.5`, `agg 2` (-1: none), `seats 3`, then
//! for each seat `stack in combo:weight combo:weight ..`, all in bb. ROWS=file adds one line for each action, SEED=2 another solve.

use pokey_bot::{buckets::Buckets, cards::*, game::*};
use pokey_exact::{fast::{Multi, Then, Worth}, judge::Judge, later_menu, Exact, Fast};
use std::{io::Write, time::{Duration, Instant}};

/// Rounds until a device calls a street with three players settled, and what it then says is left to gain (`crowd.rs`).
const ENOUGH: [(u32, f64); 2] = [(3967, 0.0998), (877, 0.01)];
/// The line for a mark, as a share of the pot the street began with (`DOUBT` in multiway-lib.js).
const LINE: [f64; 2] = [0.05, 0.04];
const RARE: f64 = 0.004;
/// OFTEN=0.00001 writes down rarer decisions too.
fn often() -> f64 {
    std::env::var("OFTEN").map_or(RARE, |x| x.parse().unwrap())
}

struct Seat {
    path: Vec<usize>,
    seat: usize,
    odds: f64,
    hands: Vec<(usize, f64)>,
    own: Vec<Vec<f64>>,
    best: Vec<Vec<f64>>,
}

fn chips(x: f64) -> i32 {
    (x * 100.0).round() as i32
}
fn trim(r: &mut Range) {
    let top = r.iter().copied().fold(0.0, f32::max);
    r.iter_mut().for_each(|x| *x = if *x < 0.02 * top { 0.0 } else { *x / top });
}
/// The table as `crowd.rs` sets it up.
fn table(street: u8, pot: i32, stacks: &[i32], put: &[i32], agg: Option<u8>) -> State {
    let k = stacks.len();
    let dead = pot - put.iter().sum::<i32>();
    let mut s = State {
        n: (k + (dead > 0) as usize) as u8, street, to_act: 0, done: false, raises: 0, folded: 0, allin: 0, acted: 0, stack: [0; MAXP], bet: [0; MAXP], total: [0; MAXP],
        cur_bet: 0, min_raise: BB, agg: NONE, prev_agg: agg.unwrap_or(NONE), pf_agg: NONE, pf_prev_agg: NONE, pf_opener: NONE, pf_role: [PF_NONE; MAXP], pf_last_limper: NONE, ..State::new(&[100, 100])
    };
    for p in 0..k {
        (s.stack[p], s.total[p]) = (stacks[p], put[p]);
    }
    if dead > 0 {
        s.total[k] = dead;
        s.folded |= 1 << k;
    }
    s
}

/// By how often the play is made: never, up to 5%, up to 20%, more, all.
const HOW: [&str; 5] = ["never", "to 5%", "to 20%", "more", "all"];
#[derive(Clone, Default)]
struct Count {
    /// Marks, those truly under 1% of the pot, those truly under the line: weights, then plain numbers.
    v: [[f64; 6]; 5],
}

struct Tab {
    /// Marks by today's prices and by the mended ones; for today's also with the exact price going on as learned.
    now: Count,
    mended: Count,
    learned: Count,
}

fn hold(name: &str, m: &Multi, bk: &Buckets, s: &State, list: &[Seat], tab: &mut Tab) {
    let k = (s.street == 3) as usize;
    let pot = s.pot() as f64;
    let deals = (ENOUGH[k].0 as usize / 8).max(120);
    let (a, t) = (m.worth_then(bk, deals, 5, Then::Average), Instant::now());
    let b = m.worth_then(bk, deals, 5, Then::Best);
    let took = t.elapsed();
    let ids = m.ids();
    let mut rows = std::env::var("ROWS").ok().map(|f| std::fs::OpenOptions::new().create(true).append(true).open(f).unwrap());
    let (mut here, mut fixed, mut off) = (Count::default(), Count::default(), [0.0f64; 5]);
    let mut mass = 0.0;
    for d in list {
        let node = m.at(&d.path);
        let id = ids[&d.path];
        let na = node.acts.len();
        let w = m.combos(node.player).len();
        assert_eq!(m.combos(node.player), d.hands.iter().map(|x| x.0).collect::<Vec<_>>());
        let fold = |a: usize| node.acts[a] == Action::Fold;
        // How much of the range takes each action here, and the least taken bet or raise on the way here (1: none).
        let share_of = |path: &[usize]| -> Vec<f64> {
            let x = list.iter().find(|x| x.path == path).unwrap();
            let t: f64 = x.hands.iter().map(|h| h.1).sum();
            (0..m.at(path).acts.len()).map(|a| x.hands.iter().map(|h| h.1 * m.strategy(path, h.0).unwrap()[a] as f64).sum::<f64>() / t).collect()
        };
        let mix = share_of(&d.path); // decisions on the way are in the list, since they come up more often
        let way = (0..d.path.len()).filter(|&k| matches!(m.at(&d.path[..k]).acts[d.path[k]], Action::RaiseTo(_))).map(|k| share_of(&d.path[..k])[d.path[k]]).fold(1.0, f64::min);
        for (i, &(c, share)) in d.hands.iter().enumerate().filter(|x| x.1 .1 > 0.0) {
            let freq = m.strategy(&d.path, c).unwrap();
            let shown = |x: &Worth| -> Vec<(f64, bool)> {
                let ev: Vec<f64> = (0..na).map(|a| if fold(a) { 0.0 } else { x.ev[a * w + i] as f64 }).collect();
                let top = ev.iter().copied().fold(f64::MIN, f64::max);
                (0..na).map(|a| {
                    // Kept as whole hundredths of a big blind in one byte: 255 is as good as unknown.
                    let noise = x.noise[a * w + i] as f64;
                    let noise = if noise.ceil() >= 255.0 || !noise.is_finite() { f64::INFINITY } else { noise.ceil() };
                    let line = (2.0 * ENOUGH[k].1.max(LINE[k] / 2.0) * pot + 2.0 * noise).max(5.0);
                    (top - ev[a], top - ev[a] > line)
                }).collect()
            };
            let true_loss = |v: &[Vec<f64>]| -> Vec<f64> {
                let top = v.iter().map(|v| v[i]).fold(f64::MIN, f64::max);
                v.iter().map(|v| (top - v[i]) / pot).collect()
            };
            let (now, new, own, best) = (shown(&a[id]), shown(&b[id]), true_loss(&d.own), true_loss(&d.best));
            let weight = d.odds * share;
            for a in 0..na {
                let f = freq[a] as f64;
                let how = if f < 0.005 { 0 } else if f <= 0.05 { 1 } else if f <= 0.2 { 2 } else { 3 };
                let mut put = |c: &mut Count, truth: f64| {
                    for h in [how, 4] {
                        let x = [1.0, (truth < 0.01) as u8 as f64, (truth < LINE[k]) as u8 as f64];
                        (0..3).for_each(|j| { c.v[h][j] += weight * x[j]; c.v[h][3 + j] += x[j]; });
                    }
                };
                if now[a].1 {
                    put(&mut here, best[a]);
                    put(&mut tab.now, best[a]);
                    put(&mut tab.learned, own[a]);
                }
                if new[a].1 {
                    put(&mut fixed, best[a]);
                    put(&mut tab.mended, best[a]);
                }
                if best[a].is_finite() && own[a].is_finite() {
                    mass += weight;
                    for (j, x) in [now[a].0 / pot - best[a], new[a].0 / pot - best[a], now[a].0 / pot - own[a], new[a].0 / pot - best[a], own[a] - best[a]].into_iter().enumerate() {
                        off[j] += weight * if j == 3 { x } else { x.abs() };
                    }
                }
                if let Some(f) = &mut rows {
                    writeln!(f, "{name} {:?} {} {} {:.3e} {:.3} {:?} shown {:.4}{} mended {:.4}{} learned {:.4} best {:.4} mix {:.5} way {:.5}", d.path, d.seat, combo_name(c), weight, freq[a], node.acts[a], now[a].0 / pot, if now[a].1 { "*" } else { "" }, new[a].0 / pot, if new[a].1 { "*" } else { "" }, own[a], best[a], mix[a], way).unwrap();
                }
            }
        }
    }
    let p = |c: &Count| format!("{:.0} marks, wrong {:.2}% ({:.0}), under the line {:.2}%", c.v[4][3], 100.0 * c.v[4][1] / c.v[4][0], c.v[4][4], 100.0 * c.v[4][2] / c.v[4][0]);
    println!("{name}: now {} | mended {} | mended prices took {took:.1?}", p(&here), p(&fixed));
    println!("    off on average, % of the pot: now from best {:.2}, mended from best {:.2} (mean {:+.2}), now from learned {:.2}; learned from best {:.2}", off[0] / mass * 100.0, off[1] / mass * 100.0, off[3] / mass * 100.0, off[2] / mass * 100.0, off[4] / mass * 100.0);
    std::io::stdout().flush().unwrap();
}

fn combo_name(c: usize) -> String {
    let n = |c: Card| format!("{}{}", b"23456789TJQKA"[c as usize / 4] as char, b"cdhs"[c as usize % 4] as char);
    n(COMBOS[c].1) + &n(COMBOS[c].0)
}

/// START: for the first rounds everybody plays the street in one fixed way: 1 mostly checks and calls, 2 mostly the biggest bet, 3 everything alike.
/// The work a device does comes after that. Two seeds begin alike, so that they agree says little about bets nobody makes.
fn begin(m: &mut Multi, bk: &Buckets, rounds: u32, seed: u64) -> u32 {
    let how: usize = std::env::var("START").map_or(0, |x| x.parse().unwrap());
    if how == 0 {
        return 0;
    }
    for (path, _) in m.states() {
        let acts = m.at(&path).acts.clone();
        let to = if how == 1 { acts.iter().position(|a| *a == Action::Call).unwrap() } else { acts.len() - 1 };
        m.lock(&path, |_, a| if how == 3 { 1.0 } else if a == to { 0.9 } else { 0.1 / (acts.len() - 1).max(1) as f32 });
    }
    m.solve(bk, rounds, Duration::from_secs(36_000), seed);
    m.unlock();
    rounds
}

fn spot(file: &str, tabs: &mut [Tab; 2]) {
    let text = std::fs::read_to_string(file).unwrap();
    let mut lines = text.lines();
    let mut get = |k: &str| lines.next().unwrap().strip_prefix(k).unwrap().trim().to_string();
    let (name, board, river) = (get("name"), parse_cards(&get("board")).unwrap(), parse_cards(&get("river")).unwrap()[0]);
    let (pot, agg) = (chips(get("pot").parse().unwrap()), get("agg").parse::<i32>().unwrap());
    let n: usize = get("seats").parse().unwrap();
    let (mut stacks, mut put, mut ranges) = (vec![], vec![], vec![]);
    for l in lines {
        let mut x = l.split(' ');
        stacks.push(chips(x.next().unwrap().parse().unwrap()));
        put.push(chips(x.next().unwrap().parse().unwrap()));
        let mut r = vec![0.0f32; NC];
        x.for_each(|x| { let (c, w) = x.split_once(':').unwrap(); r[c.parse::<usize>().unwrap()] = w.parse().unwrap(); });
        trim(&mut r);
        ranges.push(r);
    }
    assert_eq!(ranges.len(), n);
    let s = table(2, pot, &stacks, &put, u8::try_from(agg).ok());
    ranges.resize(s.n as usize, vec![0.0; NC]);
    let seed: u64 = std::env::var("SEED").map_or(1, |x| x.parse().unwrap());
    let bk = Buckets::near(&board);
    let mut m = Multi::new(s, &board, &ranges, Rake::MICRO, &[]).unwrap();
    let t = Instant::now();
    let first = begin(&mut m, &bk, ENOUGH[0].0 / 10, seed);
    m.solve(&bk, first + ENOUGH[0].0, Duration::from_secs(36_000), seed);
    let solved = t.elapsed();
    let mut j = Judge::new(s, &board, &ranges, Rake::MICRO, &bk);
    j.least = 1e-5;
    let c = j.case(&m);
    let done: Vec<_> = (0..52).filter(|c| !board.contains(c)).map(|x| c.deal(x)).collect();
    let v = c.verdict(&done.iter().collect::<Vec<_>>());
    println!("\n{name} {} hands {:?}, {} decisions, solved in {solved:.0?}, judged in {:.0?}, most to win {:.2}% of the pot", file, (0..n).map(|p| m.combos(p).len()).collect::<Vec<_>>(), m.nodes.len(), t.elapsed() - solved, v.iter().map(|v| v.total).fold(0.0, f64::max) / s.pot() as f64 * 100.0);
    let list: Vec<Seat> = c.prices(&done.iter().collect::<Vec<_>>(), often()).into_iter().map(|p| Seat { path: p.path, seat: p.seat, odds: p.odds, hands: p.hands, own: p.own, best: p.best }).collect();
    hold(&name, &m, &bk, &s, &list, &mut tabs[0]);

    // The river after three checks.
    let mut r = s;
    let mut at = vec![];
    while !r.done && r.street == 2 {
        let p = r.to_act as usize;
        let i = m.at(&at).acts.iter().position(|a| *a == Action::Call).unwrap();
        m.combos(p).into_iter().for_each(|c| ranges[p][c] *= m.strategy(&at, c).unwrap()[i]);
        at.push(i);
        r.apply(Action::Call);
    }
    let s = table(3, pot, &stacks, &put, None);
    assert!(s.pot() == r.pot());
    let board = [&board[..], &[river]].concat();
    ranges.iter_mut().for_each(|r| {
        (0..NC).filter(|&c| COMBOS[c].0 == river || COMBOS[c].1 == river).for_each(|c| r[c] = 0.0);
        if r.iter().any(|&x| x > 0.0) {
            trim(r);
        }
    });
    let bk = Buckets::near(&board);
    let mut m = Multi::new(s, &board, &ranges, Rake::MICRO, &[]).unwrap();
    let first = begin(&mut m, &bk, ENOUGH[1].0 / 10, seed);
    m.solve(&bk, first + ENOUGH[1].0, Duration::from_secs(36_000), seed);
    let x = Exact::new(s, &board, &ranges, Rake::MICRO, &|_, p| m.at(p).acts.clone(), &later_menu);
    let play = Fast::new(&x, &m, &bk);
    let mut list = vec![];
    let mut todo = vec![(vec![], ranges.clone(), 1.0f64)];
    while let Some((path, reach, odds)) = todo.pop() {
        let node = m.at(&path);
        let p = node.player;
        let hands = m.combos(p);
        let all: f64 = hands.iter().map(|&c| reach[p][c] as f64).sum();
        for i in 0..node.acts.len() {
            let mut r = reach.clone();
            hands.iter().for_each(|&c| r[p][c] *= m.strategy(&path, c).unwrap()[i]);
            let odds = odds * hands.iter().map(|&c| r[p][c] as f64).sum::<f64>() / all;
            if odds >= often() && m.has(&path, i) {
                todo.push(([&path[..], &[i]].concat(), r, odds));
            }
        }
        list.push(Seat { seat: p, odds, hands: hands.iter().map(|&c| (c, reach[p][c] as f64 / all)).collect(), own: x.actions(&path, &play, false), best: x.actions(&path, &play, true), path });
    }
    hold(&name.replace('T', "R"), &m, &bk, &s, &list, &mut tabs[1]);
}

/// `pokey-exact follow stored SPEC..`: the marks the app gives on a stored river, held against exact prices of the same river solved again.
/// SPEC as above without `river`, then a line `marks` and for each mark `path(0.1 or -) combo action weight shown room`, the loss in shares
/// of the pot and what is left of it after two standard errors: a mark stays with a wider line if `room` is over it.
fn stored(files: &[String]) {
    let mut all = vec![];
    for file in files {
        let text = std::fs::read_to_string(file).unwrap();
        let (head, marks) = text.split_once("\nmarks\n").unwrap();
        let mut lines = head.lines();
        let mut get = |k: &str| lines.next().unwrap().strip_prefix(k).unwrap().trim().to_string();
        let (name, board) = (get("name"), parse_cards(&get("board")).unwrap());
        let (pot, agg, n) = (chips(get("pot").parse().unwrap()), get("agg").parse::<i32>().unwrap(), get("seats").parse::<usize>().unwrap());
        let (mut stacks, mut put, mut ranges) = (vec![], vec![], vec![]);
        for l in lines {
            let mut x = l.split(' ');
            stacks.push(chips(x.next().unwrap().parse().unwrap()));
            put.push(chips(x.next().unwrap().parse().unwrap()));
            let mut r = vec![0.0f32; NC];
            x.for_each(|x| { let (c, w) = x.split_once(':').unwrap(); r[c.parse::<usize>().unwrap()] = w.parse().unwrap(); });
            trim(&mut r);
            ranges.push(r);
        }
        assert_eq!(ranges.len(), n);
        let s = table(3, pot, &stacks, &put, u8::try_from(agg).ok());
        ranges.resize(s.n as usize, vec![0.0; NC]);
        let bk = Buckets::near(&board);
        let mut list: Vec<(Vec<usize>, usize, usize, f64, f64, f64)> = marks.lines().map(|l| {
            let x: Vec<&str> = l.split(' ').collect();
            (if x[0] == "-" { vec![] } else { x[0].split('.').map(|x| x.parse().unwrap()).collect() }, x[1].parse().unwrap(), x[2].parse().unwrap(), x[3].parse().unwrap(), x[4].parse().unwrap(), x[5].parse().unwrap())
        }).collect();
        list.sort_by(|a, b| a.0.cmp(&b.0));
        for seed in [1, 2] {
            let t = Instant::now();
            let m = Multi::new(s, &board, &ranges, Rake::MICRO, &[]).unwrap();
            m.solve(&bk, 60_000, Duration::from_secs(36_000), seed);
            let solved = t.elapsed();
            // With four players and wide ranges the exact price takes hours. There the mended price stands in for it, from 60,000 deals of its own.
            let sampled = (n > 3).then(|| m.worth_then(&bk, 60_000, 11, Then::Best));
            let x = Exact::new(s, &board, &ranges, Rake::MICRO, &|_, p| m.at(p).acts.clone(), &later_menu);
            let play = Fast::new(&x, &m, &bk);
            let (mut at, mut v) = (None, vec![]);
            let mut sum = [0.0f64; 6];
            let wider = [0.04, 0.05, 0.06, 0.08, 0.1];
            let mut left = [[0.0f64; 5]; 5];
            for (path, combo, a, w, shown, room) in &list {
                if at.as_ref() != Some(path) {
                    v = match &sampled {
                        Some(w) => {
                            let w = &w[m.ids()[path]];
                            let k = m.combos(m.at(path).player).len();
                            m.at(path).acts.iter().zip(w.ev.chunks(k)).map(|(a, v)| if *a == Action::Fold { vec![0.0; k] } else { v.iter().map(|&x| x as f64).collect() }).collect()
                        }
                        None => x.actions(path, &play, true),
                    };
                    at = Some(path.clone());
                }
                let i = m.combos(m.at(path).player).iter().position(|c| c == combo).unwrap();
                let truth = (v.iter().map(|v| v[i]).fold(f64::MIN, f64::max) - v[*a][i]) / s.pot() as f64;
                if !truth.is_finite() {
                    println!("no exact price: {path:?} {}", combo_name(*combo));
                    continue;
                }
                let y = [*w, w * (truth < 0.01) as u8 as f64, w * (truth < LINE[1]) as u8 as f64, 1.0, (truth < 0.01) as u8 as f64, w * (shown - truth).abs()];
                (0..6).for_each(|j| sum[j] += y[j]);
                for (k, line) in wider.iter().enumerate().filter(|x| room > x.1) {
                    let y = [1.0, *w, w * (truth < 0.01) as u8 as f64, w * (truth < 0.04) as u8 as f64, w * (truth < *line) as u8 as f64];
                    (0..5).for_each(|j| left[k][j] += y[j]);
                }
            }
            println!("{name} seed {seed}: {:.0} marks, wrong {:.2}% ({:.0}), under the line {:.2}%, cost off by {:.2}% of the pot; {n} players{}, solved in {solved:.0?}, all {:.0?}", sum[3], 100.0 * sum[1] / sum[0], sum[4], 100.0 * sum[2] / sum[0], 100.0 * sum[5] / sum[0], if sampled.is_some() { " (truth sampled)" } else { "" }, t.elapsed());
            for (l, x) in wider.iter().zip(&left) {
                println!("    line {:.0}%: {:.0} marks, {:.1}% of their weight; truly under 1% {:.2}%, under 4% {:.2}%, under the line {:.2}%", l * 100.0, x[0], 100.0 * x[1] / sum[0], 100.0 * x[2] / x[1], 100.0 * x[3] / x[1], 100.0 * x[4] / x[1]);
            }
            std::io::stdout().flush().unwrap();
            all.push(sum);
        }
    }
    let t = |j: usize| all.iter().map(|x| x[j]).sum::<f64>();
    println!("ALL: {:.0} marks, wrong {:.2}% ({:.0}), under the line {:.2}%", t(3), 100.0 * t(1) / t(0), t(4), 100.0 * t(2) / t(0));
}

/// `pokey-exact follow outside COSTS RANGES..`: a turn of `gtopen-three` solved by the trainer's engine with the same bets on the turn, and its marks held
/// against what another solver says they cost. COSTS: a line `# board .. | pot N | behind [a, b, c] |`, then `path combo action weight learned best`,
/// path and action as x, c, f or chips put in on the street, costs in % of the pot. RANGES: a file whose second line is `# ranges: a | b | c`.
fn outside(costs: &str, ranges: &str) {
    let text = std::fs::read_to_string(costs).unwrap();
    let head = text.lines().next().unwrap();
    let part = |k: &str| head.split('|').find_map(|x| x.trim().trim_start_matches("# ").strip_prefix(k)).unwrap().trim().to_string();
    let board = parse_cards(&part("board")).unwrap();
    let pot: i32 = part("pot").parse().unwrap();
    let behind: Vec<i32> = part("behind").trim_matches(|c| c == '[' || c == ']').split(',').map(|x| x.trim().parse().unwrap()).collect();
    let rs = std::fs::read_to_string(ranges).unwrap();
    let ranges: Vec<Range> = rs.lines().nth(1).unwrap().strip_prefix("# ranges:").unwrap().split('|').map(|x| parse_range(x.trim()).unwrap()).collect();
    // Other solver's cost by path, combo and action.
    let mut them = std::collections::HashMap::new();
    let mut acts: std::collections::HashMap<String, Vec<String>> = Default::default();
    for l in text.lines().skip(1) {
        let x: Vec<&str> = l.split(' ').collect();
        them.insert((x[0].to_string(), x[1].parse::<usize>().unwrap(), x[2].to_string()), (x[3].parse::<f64>().unwrap(), x[5].parse::<f64>().unwrap() / 100.0));
        let v = acts.entry(x[0].to_string()).or_default();
        if !v.iter().any(|y| y == x[2]) {
            v.push(x[2].to_string());
        }
    }
    let put = pot / 3;
    let mut s = State::new(&behind.iter().map(|x| x + put).collect::<Vec<_>>());
    s.apply(Action::RaiseTo(put));
    while s.street < 2 {
        s.apply(Action::Call);
    }
    assert_eq!(s.pot(), pot);
    let say = |a: &Action, s: &State| match a { Action::Fold => "f".to_string(), Action::Call => if s.to_call() > 0 { "c" } else { "x" }.into(), Action::RaiseTo(x) => x.to_string() };
    let name = |hist: &[Action]| {
        let (mut t, mut v) = (s, vec![]);
        for a in hist {
            v.push(say(a, &t));
            t.apply(*a);
        }
        if v.is_empty() { "-".to_string() } else { v.join(".") }
    };
    let menu = |t: &State, hist: &[Action]| -> Vec<Action> {
        match acts.get(&name(hist)) {
            Some(v) => v.iter().map(|x| match x.as_str() { "f" => Action::Fold, "x" | "c" => Action::Call, x => Action::RaiseTo(x.parse().unwrap()) }).collect(),
            None => if t.to_call() > 0 { vec![Action::Fold, Action::Call] } else { vec![Action::Call] },
        }
    };
    let bk = Buckets::near(&board);
    let deals = (ENOUGH[0].0 as usize / 8).max(120);
    // MORE=16: so many times the rounds of a device.
    let more: u32 = std::env::var("MORE").map_or(1, |x| x.parse().unwrap());
    let runs: Vec<_> = [1, 2].iter().map(|&seed| {
        let m = Multi::with_menu(s, &board, &ranges, Rake::MICRO, 4000, &menu).unwrap();
        m.solve(&bk, more * ENOUGH[0].0, Duration::from_secs(36_000), seed);
        let (a, b) = (m.worth_then(&bk, deals, 5, Then::Average), m.worth_then(&bk, deals, 5, Then::Best));
        (m, a, b)
    }).collect();
    println!("{} {} decisions, {} without outside figures", part("board"), runs[0].0.nodes.len(), runs[0].0.states().iter().filter(|(p, _)| { let mut t = vec![]; (0..p.len()).for_each(|i| t.push(runs[0].0.at(&p[..i]).acts[p[i]])); !acts.contains_key(&name(&t)) }).count());
    // WATCH=x:900:QhTh follows one play: its price, and what the others do about it.
    if let Ok(w) = std::env::var("WATCH") {
        let x: Vec<&str> = w.split(':').collect();
        let c = { let c = parse_cards(x[2]).unwrap(); combo(c[0], c[1]) };
        for (m, a, b) in &runs {
            for (path, t) in m.states() {
                let mut hist = vec![];
                (0..path.len()).for_each(|i| hist.push(m.at(&path[..i]).acts[path[i]]));
                let at = name(&hist);
                let node = m.at(&path);
                if at == x[0] {
                    let i = m.combos(node.player).iter().position(|&y| y == c).unwrap();
                    let k = m.combos(node.player).len();
                    let id = m.ids()[&path];
                    println!("    {at}: {}", node.acts.iter().enumerate().map(|(j, y)| format!("{} {:.0}% of the time, worth {:.1} as learned, {:.1} at best", say(y, &t), 100.0 * m.strategy(&path, c).unwrap()[j], a[id].ev[j * k + i] / pot as f32 * 100.0, b[id].ev[j * k + i] / pot as f32 * 100.0)).collect::<Vec<_>>().join("; "));
                } else if at.starts_with(&format!("{}.{}", x[0], x[1])) && path.len() <= 4 {
                    let hands = m.combos(node.player);
                    let w: f32 = hands.iter().map(|&h| ranges[node.player][h]).sum();
                    println!("      after {at}, player {}: {}", node.player, node.acts.iter().enumerate().map(|(j, y)| format!("{} {:.1}%", say(y, &t), 100.0 * hands.iter().map(|&h| ranges[node.player][h] * m.strategy(&path, h).unwrap()[j]).sum::<f32>() / w)).collect::<Vec<_>>().join(", "));
                }
            }
        }
    }
    for (what, best) in [("today", false), ("mended", true)] {
        for (which, calls) in [("all", false), ("checks and calls", true)] {
            for rule in ["the app's line, one solve", "over 20% in both solves"] {
                let (mut n, mut w, mut ten, mut one, mut lost) = (0, 0.0, 0.0, 0.0, 0);
                let mut list = vec![];
                for (path, _) in runs[0].0.states() {
                    let mut hist = vec![];
                    (0..path.len()).for_each(|i| hist.push(runs[0].0.at(&path[..i]).acts[path[i]]));
                    let mut t = s;
                    hist.iter().for_each(|a| t.apply(*a));
                    let node = runs[0].0.at(&path);
                    let combos = runs[0].0.combos(node.player);
                    let at = name(&hist);
                    let loss = |r: &(Multi, Vec<Worth>, Vec<Worth>), a: usize, i: usize| {
                        let x = &(if best { &r.2 } else { &r.1 })[r.0.ids()[&path]];
                        let ev = |a: usize| if node.acts[a] == Action::Fold { 0.0 } else { x.ev[a * combos.len() + i] as f64 };
                        let line = (2.0 * ENOUGH[0].1.max(LINE[0] / 2.0) * pot as f64 + 2.0 * x.noise[a * combos.len() + i] as f64).max(5.0);
                        ((0..node.acts.len()).map(ev).fold(f64::MIN, f64::max) - ev(a), line)
                    };
                    let ls: Vec<Vec<Vec<(f64, f64)>>> = runs.iter().map(|r| (0..node.acts.len()).map(|a| (0..combos.len()).map(|i| loss(r, a, i)).collect()).collect()).collect();
                    for (a, act) in node.acts.iter().enumerate().filter(|x| !calls || *x.1 == Action::Call) {
                        for (i, &c) in combos.iter().enumerate() {
                            let (x, y) = (ls[0][a][i], ls[1][a][i]);
                            let marked = if rule.starts_with("over") { x.0.min(y.0) > 0.2 * pot as f64 } else { x.0 > x.1 };
                            if !marked {
                                continue;
                            }
                            let Some(&(wt, truth)) = them.get(&(at.clone(), c, say(act, &t))) else { lost += 1; continue };
                            if wt < 1e-6 {
                                continue;
                            }
                            n += 1;
                            w += wt;
                            ten += wt * (truth < 0.1) as u8 as f64;
                            one += wt * (truth < 0.01) as u8 as f64;
                            if truth < 0.1 {
                                let whole = |r: &Multi| combos.iter().map(|&c| { let g = them.get(&(at.clone(), c, say(act, &t))).map_or(0.0, |x| x.0); (g, g * r.strategy(&path, c).unwrap()[a] as f64) }).fold((0.0, 0.0), |a, b| (a.0 + b.0, a.1 + b.1));
                                let part = |r: &Multi| { let x = whole(r); 100.0 * x.1 / x.0 };
                                list.push((wt, format!("{at} {} {} (made by {:.2} and {:.2}% of the range): {:.1} and {:.1}, outside {:.1}", combo_name(c), say(act, &t), part(&runs[0].0), part(&runs[1].0), x.0 / pot as f64 * 100.0, y.0 / pot as f64 * 100.0, truth * 100.0)));
                            }
                        }
                    }
                }
                println!("  {what:<7} {which:<17} {rule:<27} {n} marks, truly under 10% {:.2}%, under 1% {:.2}%; {lost} without a figure", 100.0 * ten / w, 100.0 * one / w);
                list.sort_by(|a, b| b.0.total_cmp(&a.0));
                if rule.starts_with("over") {
                    list.iter().take(5).for_each(|x| println!("      {:.1e} {}", x.0, x.1));
                }
            }
        }
    }
}

/// `pokey-exact follow far SPEC..`: what each player can still win against a street with the rounds of a device, and with TIMES (1,4,16) as many.
/// Exact: a best reply on this street and later ones, every river card dealt. "Here" changes this street alone, "later" the river alone.
/// WHICH: 2 the turn, 3 the river after three checks, 23 both. The river's ranges come from the turn with the first of TIMES.
fn far(files: &[String]) {
    let times: Vec<u32> = std::env::var("TIMES").map_or(vec![1, 4, 16], |x| x.split(',').map(|x| x.parse().unwrap()).collect());
    let which = std::env::var("WHICH").unwrap_or("23".into());
    let seed: u64 = std::env::var("SEED").map_or(1, |x| x.parse().unwrap());
    for file in files {
        let text = std::fs::read_to_string(file).unwrap();
        let mut lines = text.lines().take_while(|l| *l != "marks").peekable();
        let mut get = |k: &str| lines.next_if(|l| l.starts_with(k)).map(|l| l[k.len()..].trim().to_string());
        let (name, board, river) = (get("name").unwrap(), parse_cards(&get("board").unwrap()).unwrap(), get("river").map(|x| parse_cards(&x).unwrap()[0]));
        let (pot, agg, n) = (chips(get("pot").unwrap().parse().unwrap()), get("agg").unwrap().parse::<i32>().unwrap(), get("seats").unwrap().parse::<usize>().unwrap());
        let (mut stacks, mut put, mut ranges) = (vec![], vec![], vec![]);
        for l in lines {
            let mut x = l.split(' ');
            stacks.push(chips(x.next().unwrap().parse().unwrap()));
            put.push(chips(x.next().unwrap().parse().unwrap()));
            let mut r = vec![0.0f32; NC];
            x.for_each(|x| { let (c, w) = x.split_once(':').unwrap(); r[c.parse::<usize>().unwrap()] = w.parse().unwrap(); });
            trim(&mut r);
            ranges.push(r);
        }
        assert_eq!(ranges.len(), n);
        let pct = |v: &dyn Fn(usize) -> f64| (0..n).map(|p| format!("{:.2}", v(p) / pot as f64 * 100.0)).collect::<Vec<_>>().join(" ");
        let street = board.len() as u8 - 2;
        let s = table(street, pot, &stacks, &put, u8::try_from(agg).ok());
        ranges.resize(s.n as usize, vec![0.0; NC]);
        let on_river = |s: State, board: &[Card], ranges: &[Vec<f32>], name: &str| {
            let bk = Buckets::near(board);
            let m = Multi::new(s, board, ranges, Rake::MICRO, &[]).unwrap();
            let x = Exact::new(s, board, ranges, Rake::MICRO, &|_, p| m.at(p).acts.clone(), &later_menu);
            let mut spent = 0.0;
            for &k in &times {
                let t = crate::cpu();
                m.solve(&bk, k * ENOUGH[1].0, Duration::from_secs(36_000), seed ^ (m.iterations() as u64) << 20);
                spent += crate::cpu() - t;
                // Sampled: a best reply trained against the others' play, 200,000 rounds each. The only figure with four players, where the exact one takes hours.
                if n > 3 || std::env::var("BOTH").is_ok() {
                    let g: Vec<f64> = (0..n).map(|p| m.gain(&bk, p, 200_000, 9).total as f64).collect();
                    println!("{name} river x{k}: worst {:.2}% sampled | {} | {} rounds, {spent:.1} s of processor time", g.iter().fold(0.0, |a, &b| f64::max(a, b)) / pot as f64 * 100.0, pct(&|p| g[p]), m.iterations());
                }
                if n > 3 {
                    continue;
                }
                let g = x.gains(&Fast::new(&x, &m, &bk), false);
                println!("{name} river x{k}: worst {:.2}% | {} | {} rounds, {spent:.1} s of processor time", g.iter().map(|g| g.total).fold(0.0, f64::max) / pot as f64 * 100.0, pct(&|p| g[p].total), m.iterations());
            }
        };
        if street == 3 {
            on_river(s, &board, &ranges, &name);
            continue;
        }
        let bk = Buckets::near(&board);
        let m = Multi::new(s, &board, &ranges, Rake::MICRO, &[]).unwrap();
        let mut spent = 0.0;
        for (i, &k) in times.iter().enumerate() {
            if i > 0 && !which.contains('2') {
                break;
            }
            let t = crate::cpu();
            m.solve(&bk, k * ENOUGH[0].0, Duration::from_secs(36_000), seed ^ (m.iterations() as u64) << 20);
            spent += crate::cpu() - t;
            let [groups, single] = m.numbers().map(|x| x as f64 / 1e6);
            println!("{name} turn x{k}: {spent:.0} s of processor time, {groups:.1} million numbers in groups, {single:.1} million of single hands");
            if std::env::var("COUNT").is_ok() {
                continue;
            }
            if which.contains('2') {
                let mut j = Judge::new(s, &board, &ranges, Rake::MICRO, &bk);
                j.least = 1e-5;
                let c = j.case(&m);
                let done: Vec<_> = (0..52).filter(|c| !board.contains(c)).map(|x| c.deal(x)).collect();
                let v = c.verdict(&done.iter().collect::<Vec<_>>());
                if let Ok(x) = std::env::var("AGAIN") {
                    // What the app shows: this turn, and each river solved again from the ranges it is reached with.
                    let mut j = Judge::new(s, &board, &ranges, Rake::MICRO, &bk);
                    (j.least, j.again, j.again_own) = (std::env::var("LEAST").map_or(1e-5, |x| x.parse().unwrap()), [None, Some(x.parse().unwrap())], true);
                    let (c, t) = (j.case(&m), Instant::now());
                    let done: Vec<_> = (0..52).filter(|c| !board.contains(c)).map(|x| c.deal(x)).collect();
                    let v = c.verdict(&done.iter().collect::<Vec<_>>());
                    let worst = v.iter().map(|v| v.total).fold(0.0, f64::max) / pot as f64 * 100.0;
                    println!("{name} seed {seed} joined x{k}, rivers again {x}: worst {:.3}%, under 1.5: {} | {} | here alone {} | later alone {} | {} ends, left out at most {} | {:.0?}", worst, if worst < 1.5 { "yes" } else { "no" }, pct(&|p| v[p].total), pct(&|p| v[p].street), pct(&|p| v[p].later), c.leaves(), pct(&|p| c.missed()[p]), t.elapsed());
                }
                println!("{name} turn x{k}: worst {:.2}% | {} | here alone {} | later alone {} | {} rounds, {spent:.0} s of processor time", v.iter().map(|v| v.total).fold(0.0, f64::max) / pot as f64 * 100.0, pct(&|p| v[p].total), pct(&|p| v[p].street), pct(&|p| v[p].later), m.iterations());
            }
            if i == 0 && which.contains('3') {
                let mut ranges = ranges.clone();
                let river = river.unwrap();
                let (mut r, mut at) = (s, vec![]);
                while !r.done && r.street == 2 {
                    let p = r.to_act as usize;
                    let i = m.at(&at).acts.iter().position(|a| *a == Action::Call).unwrap();
                    m.combos(p).into_iter().for_each(|c| ranges[p][c] *= m.strategy(&at, c).unwrap()[i]);
                    at.push(i);
                    r.apply(Action::Call);
                }
                ranges.iter_mut().for_each(|r| {
                    (0..NC).filter(|&c| COMBOS[c].0 == river || COMBOS[c].1 == river).for_each(|c| r[c] = 0.0);
                    if r.iter().any(|&x| x > 0.0) {
                        trim(r);
                    }
                });
                on_river(table(3, pot, &stacks, &put, None), &[&board[..], &[river]].concat(), &ranges, &name);
            }
        }
        std::io::stdout().flush().unwrap();
    }
}

pub fn run(files: &[String]) {
    if files.first().is_some_and(|x| x == "far") {
        return far(&files[1..]);
    }
    if files.first().is_some_and(|x| x == "outside") {
        return files[1..].chunks(2).for_each(|x| outside(&x[0], &x[1]));
    }
    if files.first().is_some_and(|x| x == "stored") {
        return stored(&files[1..]);
    }
    let new = || Tab { now: Count::default(), mended: Count::default(), learned: Count::default() };
    let mut tabs = [new(), new()];
    files.iter().for_each(|f| spot(f, &mut tabs));
    for (name, t) in ["turns", "rivers"].iter().zip(&tabs) {
        println!("\nALL {name}");
        for (what, c) in [("as shown now, truth going on as well as it can", &t.now), ("as shown now, truth going on as learned", &t.learned), ("mended, truth going on as well as it can", &t.mended)] {
            println!("  {what}");
            for (h, v) in HOW.iter().zip(&c.v).filter(|x| x.1[0] > 0.0) {
                println!("    {h:>7}: {:>6.0} marks, {:>5.1}% of their weight | wrong (under 1% of the pot) {:.2}% ({:.0}) | under the line {:.2}% ({:.0})", v[3], 100.0 * v[0] / c.v[4][0], 100.0 * v[1] / v[0], v[4], 100.0 * v[2] / v[0], v[5]);
            }
        }
    }
}
