//! `pokey-exact follow SPEC..`: a turn with three players solved as on a device, then a river after everybody checked. Every action the
//! trainer would show is priced three ways and held against exact prices of the same play. See bot/eval/FOLLOW-UP.md.
//! Build with FAST_HELD=40000000. SPEC: lines `name T1`, `board Kd8c5h2s`, `river 9h`, `pot 7.5`, `agg 2` (-1: none), `seats 3`, then
//! for each seat `stack in combo:weight combo:weight ..`, all in bb. ROWS=file adds one line for each marked action, SEED=2 another solve.

use pokey_bot::{buckets::Buckets, cards::*, game::*};
use pokey_exact::{fast::{Multi, Then, Worth}, judge::Judge, later_menu, Exact, Fast};
use std::{io::Write, time::{Duration, Instant}};

/// Rounds until a device calls a street with three players settled, and what it then says is left to gain (`crowd.rs`).
const ENOUGH: [(u32, f64); 2] = [(3967, 0.0998), (877, 0.01)];
/// The line for a mark, as a share of the pot the street began with (`DOUBT` in multiway-lib.js).
const LINE: [f64; 2] = [0.05, 0.04];
const RARE: f64 = 0.004;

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
                if let (Some(f), true) = (&mut rows, now[a].1 || new[a].1) {
                    writeln!(f, "{name} {:?} {} {} {:.5} {:.3} {:?} shown {:.4}{} mended {:.4}{} learned {:.4} best {:.4}", d.path, d.seat, combo_name(c), weight, freq[a], node.acts[a], now[a].0 / pot, if now[a].1 { "*" } else { "" }, new[a].0 / pot, if new[a].1 { "*" } else { "" }, own[a], best[a]).unwrap();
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
    let m = Multi::new(s, &board, &ranges, Rake::MICRO, &[]).unwrap();
    let t = Instant::now();
    m.solve(&bk, ENOUGH[0].0, Duration::from_secs(36_000), seed);
    let solved = t.elapsed();
    let mut j = Judge::new(s, &board, &ranges, Rake::MICRO, &bk);
    j.least = 1e-5;
    let c = j.case(&m);
    let done: Vec<_> = (0..52).filter(|c| !board.contains(c)).map(|x| c.deal(x)).collect();
    let v = c.verdict(&done.iter().collect::<Vec<_>>());
    println!("\n{name} {} hands {:?}, {} decisions, solved in {solved:.0?}, judged in {:.0?}, most to win {:.2}% of the pot", file, (0..n).map(|p| m.combos(p).len()).collect::<Vec<_>>(), m.nodes.len(), t.elapsed() - solved, v.iter().map(|v| v.total).fold(0.0, f64::max) / s.pot() as f64 * 100.0);
    let list: Vec<Seat> = c.prices(&done.iter().collect::<Vec<_>>(), RARE).into_iter().map(|p| Seat { path: p.path, seat: p.seat, odds: p.odds, hands: p.hands, own: p.own, best: p.best }).collect();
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
    let m = Multi::new(s, &board, &ranges, Rake::MICRO, &[]).unwrap();
    m.solve(&bk, ENOUGH[1].0, Duration::from_secs(36_000), seed);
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
            if odds >= RARE && m.has(&path, i) {
                todo.push(([&path[..], &[i]].concat(), r, odds));
            }
        }
        list.push(Seat { seat: p, odds, hands: hands.iter().map(|&c| (c, reach[p][c] as f64 / all)).collect(), own: x.actions(&path, &play, false), best: x.actions(&path, &play, true), path });
    }
    hold(&name.replace('T', "R"), &m, &bk, &s, &list, &mut tabs[1]);
}

/// `pokey-exact follow stored SPEC..`: the marks the app gives on a stored river, held against exact prices of the same river solved again.
/// SPEC as above without `river`, then a line `marks` and for each mark `path(0.1 or -) combo action weight shown`, the loss in shares of the pot.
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
        let mut list: Vec<(Vec<usize>, usize, usize, f64, f64)> = marks.lines().map(|l| {
            let x: Vec<&str> = l.split(' ').collect();
            (if x[0] == "-" { vec![] } else { x[0].split('.').map(|x| x.parse().unwrap()).collect() }, x[1].parse().unwrap(), x[2].parse().unwrap(), x[3].parse().unwrap(), x[4].parse().unwrap())
        }).collect();
        list.sort_by(|a, b| a.0.cmp(&b.0));
        for seed in [1, 2] {
            let t = Instant::now();
            let m = Multi::new(s, &board, &ranges, Rake::MICRO, &[]).unwrap();
            m.solve(&bk, 60_000, Duration::from_secs(36_000), seed);
            let solved = t.elapsed();
            let x = Exact::new(s, &board, &ranges, Rake::MICRO, &|_, p| m.at(p).acts.clone(), &later_menu);
            let play = Fast::new(&x, &m, &bk);
            let (mut at, mut v) = (None, vec![]);
            let mut sum = [0.0f64; 6];
            for (path, combo, a, w, shown) in &list {
                if at.as_ref() != Some(path) {
                    v = x.actions(path, &play, true);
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
            }
            println!("{name} seed {seed}: {:.0} marks, wrong {:.2}% ({:.0}), under the line {:.2}%, cost off by {:.2}% of the pot; {n} players, solved in {solved:.0?}, all {:.0?}", sum[3], 100.0 * sum[1] / sum[0], sum[4], 100.0 * sum[2] / sum[0], 100.0 * sum[5] / sum[0], t.elapsed());
            std::io::stdout().flush().unwrap();
            all.push(sum);
        }
    }
    let t = |j: usize| all.iter().map(|x| x[j]).sum::<f64>();
    println!("ALL: {:.0} marks, wrong {:.2}% ({:.0}), under the line {:.2}%", t(3), 100.0 * t(1) / t(0), t(4), 100.0 * t(2) / t(0));
}

pub fn run(files: &[String]) {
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
