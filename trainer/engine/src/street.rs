//! One solved street of a pot with three or more players, in the form the trainer reads: stored files (`bin/multilib`,
//! which describes the numbers) and live solves (`crowd`) are written by the same code and read by the same script.

use crate::multi::{Multi, Worth};
use pokey_bot::cards::*;
use pokey_bot::eval::{bit, eval, mask};
use pokey_bot::game::{Action, State};
use pokey_bot::rng::Rng;
use serde_json::{json, Value};
use std::collections::HashMap;

/// Decisions reached less often than this are left out.
pub const RARE: f32 = 0.004;

/// Share of the pot each live player wins if the rest is dealt out, and the same for every hand of `me`.
pub fn equity(board: &[Card], reach: &[Range], live: &[usize], me: usize, hands: &[usize], runs: usize, rng: &mut Rng) -> (Vec<f64>, Vec<f32>) {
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
    for _ in 0..5 * runs {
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
    for _ in 0..if board.len() == 5 { runs * 3 / 8 } else { runs } {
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

/// A line that ends a street with enough players left: its path, chance, table state and ranges.
pub struct End {
    pub path: Vec<usize>,
    pub chance: f32,
    pub state: State,
    pub reach: Vec<Range>,
}

pub fn act(a: &Action, s: &State) -> Value {
    let p = s.to_act as usize;
    let facing = s.to_call() > 0;
    match a {
        Action::Fold => json!({"t": "f"}),
        Action::Call => json!({"t": if facing { "c" } else { "x" }}),
        Action::RaiseTo(x) if *x >= s.bet[p] + s.stack[p] => json!({"t": if s.cur_bet > 0 { "r" } else { "b" }, "to": *x as f64 / 100.0, "allin": true}),
        Action::RaiseTo(x) => json!({"t": if s.cur_bet > 0 { "r" } else { "b" }, "to": *x as f64 / 100.0}),
    }
}

/// Write down every decision of a street that comes up often enough: ranges and numbers go to `data`, the rest is returned as
/// (`ranges`, `nodes`) with the lines that go on to another street, most likely first. `unit` is in bb, `runs` the deals behind each equity.
/// The decisions along `line` are kept however rare they are.
#[allow(clippy::too_many_arguments)]
pub fn keep(m: &Multi, worth: &[Worth], base: State, board: &[Card], ranges: &[Range], unit: f64, runs: usize, line: &[usize], data: &mut Vec<u8>) -> (Value, Vec<Value>, Vec<End>) {
    let n = base.n as usize;
    let live: Vec<usize> = (0..n).filter(|&p| base.is_live(p)).collect();
    let dead = mask(board);
    let start: Vec<Range> = ranges.iter().map(|r| r.iter().enumerate().map(|(c, &w)| if dead & (bit(COMBOS[c].0) | bit(COMBOS[c].1)) == 0 { w } else { 0.0 }).collect()).collect();
    let mut lists = vec![];
    for &p in &live {
        let hands = m.combos(p);
        let off = data.len();
        hands.iter().for_each(|&c| data.extend((c as u16).to_le_bytes()));
        hands.iter().for_each(|&c| data.extend(((start[p][c] * 65535.0).round() as u16).to_le_bytes()));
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
        if odds >= RARE || line.starts_with(&path) {
            let now: Vec<usize> = (0..n).filter(|&q| s.is_live(q)).collect();
            let (all, own) = equity(board, &reach, &now, p, &hands, runs, &mut rng);
            let off = data.len();
            (0..na).for_each(|a| freq.iter().for_each(|f| data.push((f[a] * 200.0).round() as u8)));
            let x = &worth[id];
            x.ev[..na * w].iter().for_each(|&v| {
                let v = if v.is_nan() { i16::MIN } else { (v as f64 / 100.0 / unit).round().clamp(-32000.0, 32000.0) as i16 };
                data.extend(v.to_le_bytes());
            });
            x.noise[..na * w].iter().for_each(|&v| data.push((v as f64 / 100.0 / unit).ceil().min(255.0) as u8));
            own.iter().for_each(|&v| data.push(if v.is_nan() { 255 } else { (v * 200.0).round() as u8 }));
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
                if odds >= RARE || line.starts_with(&to) && live.iter().all(|&q| !t.is_live(q) || r[q].iter().any(|&x| x > 0.0)) {
                    todo.push((to, odds, t, r));
                }
            } else if !t.done && (t.live() > 2 || live.len() == 2) {
                ends.push(End { path: to, chance: odds, state: t, reach: r });
            }
        }
    }
    nodes.sort_by(|a, b| b["odds"].as_f64().unwrap().total_cmp(&a["odds"].as_f64().unwrap()));
    ends.sort_by(|a, b| b.chance.total_cmp(&a.chance));
    (json!(lists), nodes, ends)
}
