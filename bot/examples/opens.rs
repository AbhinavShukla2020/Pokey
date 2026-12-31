//! What each action of one decision before the flop is worth, by the way the pot goes on, everybody playing the file.
//!
//!   opens BLUEPRINT PLAYERS "LINE" THOUSAND_DEALS [SEED] [HANDS="T9s 22 .."] > VALUES.txt
//!
//! LINE is what happened before the decision ("" for the first seat). Every deal gives all seats cards, folded ones too, and is
//! played out once for every action. Lines: `ACTION HAND WAY DEALS SUM SQUARES`, where WAY is the line before the flop with
//! dots, ending in `!` when the hand was over there. SUM is in bb, over folding now. `chart HAND FREQUENCIES` has the file's choice.

use pokey_bot::{abstraction::*, blueprint::Blueprint, buckets::*, cards::*, eval::{bit, eval, mask}, game::*, rng::Rng};
use rayon::prelude::*;
use std::{collections::BTreeMap, path::Path};

fn token(s: &State, m: &Menu, i: usize) -> String {
    match m.act[i] {
        Action::Fold => "f".into(),
        Action::Call => if s.to_call() > 0 { "c".into() } else { "x".into() },
        Action::RaiseTo(x) => if m.abs[i] == Abs::AllIn { "a".into() } else { format!("r{}", x as f64 / 100.0) },
    }
}

fn main() {
    let a: Vec<String> = std::env::args().skip(1).collect();
    let bp = Blueprint::load(Path::new(&a[0])).expect("blueprint");
    let bk = Buckets::load_or_build(&Path::new(env!("CARGO_MANIFEST_DIR")).join("data/cache"));
    let n: usize = a[1].parse().unwrap();
    let deals = a[3].parse::<usize>().unwrap() * 1000;
    let seed: u64 = a.get(4).map_or(1, |x| x.parse().unwrap());
    // RAISE=3: what is asked is a raise to so many bb, and nothing else.
    let raise: Option<i32> = std::env::var("RAISE").ok().map(|x| (x.parse::<f32>().unwrap() * BB as f32).round() as i32);
    let only: Vec<String> = std::env::var("HANDS").map_or(vec![], |x| x.split_whitespace().map(String::from).collect());
    let mut s = State::new(&vec![100 * BB; n]);
    let mut reach = vec![vec![1.0f32; NC]; n];
    // OPENS=FILE: how often each hand (`HAND SHARE` a line, all 169) makes the first raise, in the place of the file's own shares.
    let opens: Option<Vec<f32>> = std::env::var("OPENS").ok().map(|f| {
        let mut g = vec![-1.0f32; 169];
        for l in std::fs::read_to_string(f).unwrap().lines() { let (h, x) = l.split_once(' ').unwrap(); g[(0..169).find(|&k| class_name(k) == h).unwrap()] = x.parse().unwrap(); }
        assert!(g.iter().all(|x| (0.0..=1.0).contains(x)), "169 shares");
        g
    });
    for t in a[2].split_whitespace() {
        let x = s.legalize(match t { "f" => Action::Fold, "c" | "x" => Action::Call, t => Action::RaiseTo((t[1..].parse::<f32>().unwrap() * BB as f32).round() as i32) });
        let m = bp.menu_for(&s, x);
        let i = nearest(&s, &m, x);
        let p = s.to_act as usize;
        let given = if matches!(x, Action::RaiseTo(_)) && s.pf_raises == 0 { &opens } else { &None };
        for c in 0..NC { reach[p][c] *= given.as_ref().map_or_else(|| bp.strategy(&s, &m, CLASS[c] as usize).map_or(0.0, |q| q[i]), |g| g[CLASS[c] as usize]); }
        s.apply(x);
    }
    let m = bp.menu(&s);
    let me = s.to_act as usize;
    let cum: Vec<Vec<f32>> = reach.iter().map(|r| r.iter().scan(0.0, |t, x| { *t += x; Some(*t) }).collect()).collect();
    println!("# {} players, seat {}, to call {}", n, position(n, me), s.to_call() as f32 / BB as f32);
    let out: Vec<String> = (0..169usize).into_par_iter().filter(|&k| only.is_empty() || only.contains(&class_name(k))).map(|k| {
        let mut r = Rng::new(seed.wrapping_mul(0x9E37_79B9) ^ (k as u64) << 24);
        let own: Vec<usize> = (0..NC).filter(|&c| CLASS[c] as usize == k).collect();
        let mut got: BTreeMap<(usize, String), [f64; 3]> = BTreeMap::new();
        let limp = phantom(&s, &m);
        for _ in 0..deals {
            let (mut hole, mut used);
            'deal: loop {
                hole = [0usize; MAXP];
                hole[me] = own[r.below(own.len())];
                used = bit(COMBOS[hole[me]].0) | bit(COMBOS[hole[me]].1);
                for q in (0..n).filter(|&q| q != me) {
                    let t = r.f32() * cum[q][NC - 1];
                    let c = cum[q].partition_point(|&x| x <= t).min(NC - 1);
                    let b = bit(COMBOS[c].0) | bit(COMBOS[c].1);
                    if used & b != 0 { continue 'deal; }
                    used |= b;
                    hole[q] = c;
                }
                break;
            }
            let mut bd = [0u8; 5];
            for x in &mut bd { loop { let c = r.below(52) as u8; if used & bit(c) == 0 { used |= bit(c); *x = c; break; } } }
            let mut rows = None;
            let mut strength = [0u32; MAXP];
            for q in 0..n { strength[q] = eval(mask(&bd) | bit(COMBOS[hole[q]].0) | bit(COMBOS[hole[q]].1)); }
            for i in (0..m.n).filter(|&i| m.abs[i] != Abs::Fold && Some(i) != limp && (raise.is_none() || matches!(m.act[i], Action::RaiseTo(_)))) {
                let mut t = s;
                let mut way = String::new();
                t.apply(raise.map_or(m.act[i], |x| t.legalize(Action::RaiseTo(x))));
                t.see(&bd);
                while !t.done && t.is_live(me) {
                    let m = bp.menu(&t);
                    let p = t.to_act as usize;
                    let class = CLASS[hole[p]] as usize;
                    let j = if m.n == 1 { 0 } else {
                        let b = if t.street == 0 { class } else {
                            let rows = rows.get_or_insert_with(|| [3, 4, 5].map(|k| bk.row(&bd[..k])));
                            rows[t.street as usize - 1].get(COMBOS[hole[p]].0, COMBOS[hole[p]].1)
                        };
                        bp.strategy_of(&t, &m, class, b).map_or(0, |mut q| {
                            if let Some(l) = phantom(&t, &m) { q[l] = 0.0; }
                            if q[..m.n].iter().sum::<f32>() > 0.0 { r.pick(&q[..m.n]) } else { 0 }
                        })
                    };
                    if t.street == 0 { way += "."; way += &token(&t, &m, j); }
                    t.apply(m.act[j]);
                }
                if t.street == 0 && (!t.is_live(me) || t.live() == 1) { way += "!"; }
                let v = if t.is_live(me) { t.payoffs(&strength, Rake::MICRO)[me] } else { -t.total[me] as f32 };
                let v = ((v + s.total[me] as f32) / BB as f32) as f64;
                let e = got.entry((i, way)).or_default();
                *e = [e[0] + 1.0, e[1] + v, e[2] + v * v];
            }
        }
        let name = class_name(k);
        let q = bp.strategy(&s, &m, k).unwrap_or_default();
        let mut o = format!("chart {name} {}\n", (0..m.n).map(|i| format!("{}:{:.3}", token(&s, &m, i), q[i])).collect::<Vec<_>>().join(" "));
        for ((i, way), e) in got { o += &format!("{} {name} {} {} {:.3} {:.1}\n", token(&s, &m, i), if way.is_empty() { "." } else { &way }, e[0], e[1], e[2]); }
        o
    }).collect();
    print!("{}", out.concat());
}
