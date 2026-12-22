//! `worth BLUEPRINT CACHE_DIR OUT.json [SAMPLES]`: what every preflop action is worth, in big blinds,
//! for every starting hand in the common spots. Each action is played out many times against
//! opponents holding the hands they would really have, everyone following the strategy from there.

use pokey_bot::abstraction::*;
use pokey_bot::blueprint::Blueprint;
use pokey_bot::buckets::Buckets;
use pokey_bot::cards::*;
use pokey_bot::eval::{bit, eval, mask};
use pokey_bot::game::*;
use pokey_bot::rng::Rng;
use rayon::prelude::*;
use serde_json::{json, Map, Value};
use std::path::Path;

struct Spot {
    s: State,
    line: Vec<String>,
    /// Chance of each class for every seat, given what it has done.
    reach: Vec<[f32; 169]>,
}

fn act(sp: &Spot, bp: &Blueprint, i: usize) -> Spot {
    let (s, m) = (&sp.s, bp.menu(&sp.s));
    let p = s.to_act as usize;
    let limp = phantom(s, &m) == Some(i);
    let mut reach = sp.reach.clone();
    for c in 0..169 {
        reach[p][c] *= if limp { pokey_engine::limper(c) } else { bp.strategy(s, &m, c).map_or(0.0, |q| q[i]) };
    }
    let mut line = sp.line.clone();
    line.push(match m.act[i] {
        Action::Fold => "f".into(),
        Action::Call => if s.to_call() > 0 { "c".into() } else { "x".into() },
        Action::RaiseTo(x) => if m.abs[i] == Abs::AllIn { "a".into() } else { format!("r{}", x as f64 / 100.0) },
    });
    let mut t = *s;
    t.apply(m.act[i]);
    Spot { s: t, line, reach }
}

/// Spots worth knowing: up to `voluntary` entries into the pot before the decision.
fn collect(sp: Spot, bp: &Blueprint, players: usize, limpers: usize, out: &mut Vec<Spot>) {
    let s = &sp.s;
    if s.done || s.street > 0 {
        return;
    }
    let m = bp.menu(s);
    if m.n < 2 || bp.strategy(s, &m, 168).is_none() && bp.strategy(s, &m, 100).is_none() {
        return;
    }
    let entries = s.pf_raises as usize + s.pf_callers as usize + s.pf_limpers as usize;
    for i in 0..m.n {
        let keep = match m.abs[i] {
            Abs::Fold => true,
            Abs::Call if s.to_call() == 0 => false,
            Abs::Call => {
                let limp = s.raises == 0;
                let blind = limp && s.to_act == 0 && s.n > 2;
                // One caller of an open, or a limp; calls of 3-bets end the preflop action we study.
                if limp { blind || (s.pf_limpers as usize) < limpers } else { s.pf_raises == 1 && s.pf_callers == 0 && s.pf_limpers == 0 && players > 2 }
            }
            Abs::Small => s.pf_raises < 3 && (s.pf_raises == 0 || s.pf_limpers == 0),
            Abs::Large | Abs::AllIn => false,
        };
        if keep && entries < 4 {
            collect(act(&sp, bp, i), bp, players, limpers, out);
        }
    }
    out.push(sp);
}

/// Everyone, us included, follows the strategy to the end of the hand.
fn play(mut s: State, bp: &Blueprint, bucket: &[[usize; 4]; MAXP], strength: &[u32; MAXP], hero: usize, rake: Rake, rng: &mut Rng) -> f32 {
    while !s.done && s.is_live(hero) {
        let m = bp.menu(&s);
        let p = s.to_act as usize;
        let i = if m.n == 1 { 0 } else {
            match bp.strategy(&s, &m, bucket[p][s.street as usize]) {
                Some(mut q) => {
                    if let Some(l) = phantom(&s, &m) { q[l] = 0.0; }
                    if q[..m.n].iter().sum::<f32>() > 0.0 { rng.pick(&q[..m.n]) } else { 0 }
                }
                None => 0,
            }
        };
        s.apply(m.act[i]);
    }
    if !s.is_live(hero) { -s.total[hero] as f32 } else { s.payoffs(strength, rake)[hero] }
}

/// Is every action's gap to the best one known to about 0.03 bb, or clearly large?
fn settled(sum: &[f64], prod: &[Vec<f64>], n: usize) -> bool {
    let n = n as f64;
    let best = (0..sum.len()).max_by(|&a, &b| sum[a].total_cmp(&sum[b])).unwrap();
    (0..sum.len()).all(|a| {
        let gap = (sum[best] - sum[a]) / n;
        let var = (prod[a][a] + prod[best][best] - 2.0 * prod[a][best]) / n - gap * gap;
        let err = (var.max(0.0) / n).sqrt() / BB as f64;
        let gap = gap / BB as f64;
        err < 0.03 || (gap > 0.6 && gap > 5.0 * err)
    })
}

fn value(sp: &Spot, bk: &Buckets, bp: &Blueprint, samples: usize) -> Value {
    let s = &sp.s;
    let m = bp.menu(s);
    let me = s.to_act as usize;
    let n = s.n as usize;
    let keep: Vec<usize> = (0..m.n).filter(|&i| Some(i) != phantom(s, &m)).collect();
    // Hands each opponent can hold, as cumulative weights over combos.
    let cum: Vec<Vec<f32>> = (0..n).map(|q| {
        let mut t = 0.0;
        (0..NC).map(|c| { t += sp.reach[q][CLASS[c] as usize]; t }).collect()
    }).collect();
    if (0..n).any(|q| q != me && cum[q][NC - 1] <= 0.0) {
        return Value::Null;
    }
    let own: Vec<Vec<usize>> = (0..169).map(|k| (0..NC).filter(|&c| CLASS[c] as usize == k).collect()).collect();
    let rows: Vec<Vec<f64>> = (0..169usize).into_par_iter().map(|k| {
        let mut rng = Rng::new(0x51ab ^ (k as u64) << 24 ^ sp.line.len() as u64);
        let mut sum = vec![0.0f64; keep.len()];
        // Sums of products between actions, to know how sure each gap is.
        let mut prod = vec![vec![0.0f64; keep.len()]; keep.len()];
        let mut got = vec![0.0f64; keep.len()];
        let mut n_done = 0;
        let mut bucket = [[0usize; 4]; MAXP];
        let mut strength = [0u32; MAXP];
        while n_done < samples && !(n_done >= 4000 && n_done % 4000 == 0 && settled(&sum, &prod, n_done)) {
            let mut hole = [0usize; MAXP];
            let mut used;
            // Deal everyone at once and start over on any clash, which keeps the odds exact.
            'deal: loop {
                hole[me] = own[k][rng.below(own[k].len())];
                let (a, b) = COMBOS[hole[me]];
                used = bit(a) | bit(b);
                for q in 0..n {
                    if q == me { continue; }
                    let t = rng.f32() * cum[q][NC - 1];
                    let c = cum[q].partition_point(|&x| x <= t).min(NC - 1);
                    let (a, b) = COMBOS[c];
                    if used & (bit(a) | bit(b)) != 0 { continue 'deal; }
                    used |= bit(a) | bit(b);
                    hole[q] = c;
                }
                break;
            }
            let mut bd = [0u8; 5];
            for i in 0..5 {
                loop {
                    let c = rng.below(52) as u8;
                    if used & bit(c) == 0 { used |= bit(c); bd[i] = c; break; }
                }
            }
            let rows = [3, 4, 5].map(|k| bk.row(&bd[..k]));
            for q in 0..n {
                let (a, b) = COMBOS[hole[q]];
                bucket[q][0] = CLASS[hole[q]] as usize;
                (0..3).for_each(|t| bucket[q][t + 1] = rows[t].get(a, b));
                strength[q] = eval(mask(&bd) | bit(a) | bit(b));
            }
            for (j, &i) in keep.iter().enumerate() {
                if m.abs[i] == Abs::Fold { continue; }
                let mut t = *s;
                t.apply(m.act[i]);
                t.see(&bd);
                got[j] = (play(t, bp, &bucket, &strength, me, Rake::MICRO, &mut rng) + s.total[me] as f32) as f64;
            }
            for j in 0..keep.len() {
                sum[j] += got[j];
                (0..keep.len()).for_each(|i| prod[j][i] += got[j] * got[i]);
            }
            n_done += 1;
        }
        sum.iter().map(|x| x / n_done as f64 / BB as f64).collect()
    }).collect();
    // Hundredths of a big blind, one list per action.
    json!((0..keep.len()).map(|j| rows.iter().map(|r| (r[j] * 100.0).round() as i32).collect::<Vec<_>>()).collect::<Vec<_>>())
}

fn main() {
    let a: Vec<String> = std::env::args().collect();
    let bp = Blueprint::load(Path::new(&a[1])).expect("cannot read the blueprint");
    let bk = Buckets::load_or_build(Path::new(&a[2]));
    let samples: usize = a.get(4).map_or(30_000, |x| x.parse().unwrap());
    let mut out = Map::new();
    for (n, stack, limpers) in [(6usize, 100, 1), (6, 40, 0), (6, 20, 0), (2, 100, 0), (2, 40, 0), (2, 20, 0)] {
        let mut spots = vec![];
        let s = State::new(&vec![stack * BB; n]);
        collect(Spot { s, line: vec![], reach: vec![[1.0; 169]; n] }, &bp, n, limpers, &mut spots);
        // Shallow games: opens and answers to them only.
        spots.retain(|x| stack == 100 || x.s.pf_raises + x.s.pf_callers + x.s.pf_limpers <= 2);
        let t = std::time::Instant::now();
        if a.get(5).is_some() { println!("{n} players, {stack} bb: {} spots", spots.len()); continue; }
        for sp in &spots {
            let v = value(sp, &bk, &bp, samples);
            if !v.is_null() { out.insert(format!("{n}|{stack}|{}", sp.line.join(" ")), v); }
        }
        println!("{n} players, {stack} bb: {} spots, {:.0} s", spots.len(), t.elapsed().as_secs_f32());
    }
    let txt: Vec<String> = out.iter().map(|(k, v)| format!("{}:{}", json!(k), v)).collect();
    std::fs::write(&a[3], format!("{{\n{}\n}}\n", txt.join(",\n"))).unwrap();
}
