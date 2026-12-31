//! Is the distance true that the solver claims for a turn or a river? A best response counted out hand against hand, with a hand
//! evaluator and payoffs of its own: of the solver only the betting tree and the average play are read. See bot/eval/DEVICE-SPEED.md.
//!   cargo run --release --example devicecheck SPOTS.json pick|judge|all WAY [WAY ...]      (usual, or 16 or 32 for tables of so many bits)
use pokey_bot::cards::*;
use pokey_bot::solver::{Kid, Node, Solver, Step};
use pokey_engine::Engine;
use serde_json::{json, Value};

/// Strength of five cards; a card is rank * 4 + suit.
fn five(c: [u8; 5]) -> u32 {
    let mut r = c.map(|x| (x / 4) as u32);
    r.sort_unstable_by(|a, b| b.cmp(a));
    let mut n: Vec<(u32, u32)> = vec![];
    for x in r {
        match n.iter_mut().find(|y| y.1 == x) {
            Some(y) => y.0 += 1,
            None => n.push((1, x)),
        }
    }
    n.sort_unstable_by(|a, b| b.cmp(a));
    let flush = c.iter().all(|x| x % 4 == c[0] % 4);
    let high = if n.len() == 5 && r[0] - r[4] == 4 { Some(r[0]) } else if r == [12, 3, 2, 1, 0] { Some(3) } else { None };
    let kind = match (high.is_some(), flush, n[0].0, n.get(1).map_or(0, |x| x.0)) {
        (true, true, ..) => 8,
        (_, _, 4, _) => 7,
        (_, _, 3, 2) => 6,
        (_, true, ..) => 5,
        (true, ..) => 4,
        (_, _, 3, _) => 3,
        (_, _, 2, 2) => 2,
        (_, _, 2, _) => 1,
        _ => 0,
    };
    let order: Vec<u32> = high.map_or(n.iter().map(|x| x.1).collect(), |h| vec![h]);
    (0..5).fold(kind, |k, i| k * 13 + order.get(i).copied().unwrap_or(0))
}

fn seven(c: &[u8]) -> u32 {
    let mut top = 0;
    for i in 0..7 {
        for j in 0..i {
            let mut k = (0..7).filter(|&x| x != i && x != j).map(|x| c[x]);
            top = top.max(five(std::array::from_fn(|_| k.next().unwrap())));
        }
    }
    top
}

fn turned(c: u8, (x, y): (u8, u8)) -> u8 {
    if c % 4 == x { c - x + y } else if c % 4 == y { c - y + x } else { c }
}

struct Check<'a> {
    s: &'a Solver,
    /// Each player's hands: combo, cards, weight.
    hands: [Vec<(usize, u8, u8, f64)>; 2],
    /// Suits that can be swapped on this board, and none.
    swaps: Vec<(u8, u8)>,
}

/// For each hand of the player and each of the opponent: can both be there, and who wins (1, 0, -1).
struct Meet {
    both: Vec<f32>,
    win: Vec<f32>,
}

impl Check<'_> {
    fn meet(&self, p: usize, board: &[u8]) -> Meet {
        let (me, foe) = (&self.hands[p], &self.hands[1 - p]);
        let rank = |h: &(usize, u8, u8, f64)| if board.len() == 5 && !board.contains(&h.1) && !board.contains(&h.2) { seven(&[board, &[h.1, h.2]].concat()) } else { 0 };
        let (a, b): (Vec<u32>, Vec<u32>) = (me.iter().map(rank).collect(), foe.iter().map(rank).collect());
        let mut m = Meet { both: vec![], win: vec![] };
        for (h, &x) in me.iter().zip(&a) {
            for (o, &y) in foe.iter().zip(&b) {
                let ok = ![o.1, o.2].contains(&h.1) && ![o.1, o.2].contains(&h.2) && ![h.1, h.2, o.1, o.2].iter().any(|c| board.contains(c));
                m.both.push(ok as u8 as f32);
                m.win.push(if ok { (x > y) as i32 as f32 - (x < y) as i32 as f32 } else { 0.0 });
            }
        }
        m
    }

    /// Average play at a decision by hand; a river that was solved as the mirror image of another is read there.
    fn play(&self, steps: &[Step], n: &Node) -> Vec<Vec<f32>> {
        let hands = &self.hands[n.player];
        for &sw in &self.swaps {
            let st: Vec<Step> = steps.iter().map(|s| if let Step::Card(c) = *s { Step::Card(turned(c, sw)) } else { *s }).collect();
            if let Some(v) = self.s.policy(&st) {
                let at: std::collections::HashMap<usize, Vec<f32>> = v.into_iter().collect();
                return hands.iter().map(|h| at[&combo(turned(h.1, sw), turned(h.2, sw))].clone()).collect();
            }
        }
        vec![vec![1.0 / n.acts.len() as f32; n.acts.len()]; hands.len()]
    }

    /// Value of every hand of `p` times the weight of what it meets; `best`: `p` plays the best answer, not the solution.
    fn value(&self, p: usize, best: bool, n: &Node, steps: &mut Vec<Step>, board: &[u8], opp: &[f32], m: &Meet) -> Vec<f64> {
        let nh = self.hands[p].len();
        if opp.iter().all(|&x| x == 0.0) {
            return vec![0.0; nh];
        }
        let v = self.play(steps, n);
        let mut out = vec![if best && n.player == p { f64::MIN } else { 0.0 }; nh];
        for (a, k) in n.kids.iter().enumerate() {
            let own: Vec<f32>;
            let r = if n.player == p { opp } else { own = opp.iter().zip(&v).map(|(o, v)| o * v[a]).collect(); &own };
            steps.push(Step::Act(a));
            let x = self.kid(p, best, k, steps, board, r, m);
            steps.pop();
            for i in 0..nh {
                match (n.player == p, best) {
                    (true, true) => out[i] = out[i].max(x[i]),
                    (true, false) => out[i] += x[i] * v[i][a] as f64,
                    _ => out[i] += x[i],
                }
            }
        }
        out
    }

    fn kid(&self, p: usize, best: bool, k: &Kid, steps: &mut Vec<Step>, board: &[u8], r: &[f32], m: &Meet) -> Vec<f64> {
        let nh = self.hands[p].len();
        let sum = |t: &[f32], i: usize| t[i * r.len()..][..r.len()].iter().zip(r).map(|(x, y)| x * y).sum::<f32>() as f64;
        // 5% of the pot up to 4 big blinds of 100 chips, unless the spot has none.
        let after = |put: &[i32; 2]| {
            let low = put[0].min(put[1]) as f64;
            let pot = self.s.spot.pot as f64 + 2.0 * low;
            (pot - if self.s.spot.rake.of(100.0) > 0.0 { (0.05 * pot).min(400.0) } else { 0.0 }, low)
        };
        match k {
            Kid::Node(n) => self.value(p, best, n, steps, board, r, m),
            Kid::Fold(f, put) => {
                let (pot, low) = after(put);
                let x = if *f == p { -put[p] as f64 } else { pot - low };
                (0..nh).map(|i| x * sum(&m.both, i)).collect()
            }
            Kid::Show(put) if board.len() == 5 => {
                let (pot, low) = after(put);
                (0..nh).map(|i| (pot / 2.0 - low) * sum(&m.both, i) + pot / 2.0 * sum(&m.win, i)).collect()
            }
            _ => {
                let mut out = vec![0.0; nh];
                for c in (0..52u8).filter(|c| !board.contains(c)) {
                    let full = [board, &[c]].concat();
                    let m = self.meet(p, &full);
                    let r: Vec<f32> = r.iter().zip(&self.hands[1 - p]).map(|(r, h)| if h.1 == c || h.2 == c { 0.0 } else { *r }).collect();
                    let x = match k {
                        Kid::Deal(n, _) => {
                            steps.push(Step::Card(c));
                            let x = self.value(p, best, n, steps, &full, &r, &m);
                            steps.pop();
                            x
                        }
                        k => self.kid(p, best, k, steps, &full, &r, &m),
                    };
                    // Four cards of the 48 are in the two hands.
                    out.iter_mut().zip(&x).for_each(|(o, x)| *o += x / 44.0);
                }
                out
            }
        }
    }

    /// (value of the solution to each player, distance from the end), in chips.
    fn all(&self) -> ([f64; 2], f64) {
        let board = &self.s.spot.board;
        let mut got = [[0.0; 2]; 2];
        for p in 0..2 {
            let m = self.meet(p, board);
            let opp: Vec<f32> = self.hands[1 - p].iter().map(|h| h.3 as f32).collect();
            let norm: f64 = self.hands[p].iter().enumerate().map(|(i, h)| h.3 * m.both[i * opp.len()..][..opp.len()].iter().zip(&opp).map(|(x, y)| (x * y) as f64).sum::<f64>()).sum();
            for best in [false, true] {
                let v = self.value(p, best, &self.s.root, &mut vec![], board, &opp, &m);
                got[p][best as usize] = v.iter().zip(&self.hands[p]).map(|(v, h)| v * h.3).sum::<f64>() / norm;
            }
        }
        ([got[0][0], got[1][0]], (got[0][1] + got[1][1] - got[0][0] - got[1][0]) / 2.0)
    }
}

fn main() {
    let a: Vec<String> = std::env::args().skip(1).collect();
    let spots: Vec<Value> = serde_json::from_str(&std::fs::read_to_string(&a[0]).unwrap()).unwrap();
    let mut bad = 0;
    for x in spots.iter().filter(|x| a[1] == "all" || x["pick"].as_bool() == Some(a[1] == "pick")) {
        let mut first: Option<([f64; 2], f64)> = None;
        for way in &a[2..] {
            let mut e = Engine::default();
            let mut q = x["req"].clone();
            let goal = q["target"].as_f64().unwrap();
            (q["op"], q["bits"]) = (json!("solve"), json!(way.parse::<u64>().ok()));
            let r: Value = serde_json::from_str(&e.call(&q.to_string())).unwrap();
            assert!(r["error"].is_null(), "{r}");
            let step = if q["board"].as_str().unwrap().len() > 8 { 40 } else { 8 };
            let (mut said, mut rounds) = (1.0, 0);
            while said > goal && rounds < 6000 {
                let r: Value = serde_json::from_str(&e.call(&json!({"op": "more", "iters": step, "ms": 1e7}).to_string())).unwrap();
                (said, rounds) = (r["exploit"].as_f64().unwrap(), r["iters"].as_u64().unwrap());
            }
            let s = e.exact().unwrap();
            let hands = [0, 1].map(|p: usize| {
                let r = &s.spot.ranges[p];
                let top = r.iter().copied().fold(0.0, f32::max);
                (0..NC).filter(|&i| r[i] > top * 1e-3 && !s.spot.board.contains(&COMBOS[i].0) && !s.spot.board.contains(&COMBOS[i].1))
                    .map(|i| (i, COMBOS[i].0, COMBOS[i].1, (r[i] / top) as f64)).collect()
            });
            let mut b = s.spot.board.clone();
            b.sort_unstable();
            let swaps = [(0, 0), (0, 1), (0, 2), (0, 3), (1, 2), (1, 3), (2, 3)].into_iter().filter(|&w| {
                let mut t: Vec<u8> = b.iter().map(|&c| turned(c, w)).collect();
                t.sort_unstable();
                t == b
            }).collect();
            let (ev, far) = Check { s, hands, swaps }.all();
            let pot = s.spot.pot as f64;
            let own = [s.ev(0) as f64, s.ev(1) as f64];
            let first = *first.get_or_insert((ev, far));
            let apart = (ev[0] - first.0[0]).abs().max((ev[1] - first.0[1]).abs()) / pot;
            // The limits 3 and 4 of the plan.
            let ok = (far / pot - said).abs() < 1e-4 && apart <= (far + first.1) / pot + 1e-5 && (0..2).all(|p| (ev[p] - own[p]).abs() / pot < 1e-4);
            bad += !ok as u32;
            println!("{:<26} {way:<22} {rounds:>5} rounds, says {:.4}%, counted out {:.4}%; value {:.3} and {:.3} of the pot, {:.4}% from the first way {}",
                x["name"].as_str().unwrap(), said * 100.0, far / pot * 100.0, ev[0] / pot, ev[1] / pot, apart * 100.0, if ok { "ok" } else { "NOT OK" });
        }
    }
    println!("{bad} not ok");
    std::process::exit((bad > 0) as i32);
}
