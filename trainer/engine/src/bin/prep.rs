//! `prep BLUEPRINT OUT`: the preflop part of a blueprint for the browser, limited to lines that can
//! realistically come up, uncompressed.
use pokey_bot::abstraction::{menu_sized, Abs};
use pokey_bot::blueprint::Blueprint;
use pokey_bot::cards::class_combos;
use pokey_bot::game::State;
use std::collections::HashMap;
use std::path::Path;

/// Every action keeps at least this chance, so mistakes people make are covered too.
const FLOOR: f32 = 0.03;
const REACH: f32 = 3e-6;

fn walk(bp: &Blueprint, s: &State, reach: f32, keep: &mut HashMap<u64, f32>) {
    if s.done || s.street > 0 || reach < REACH {
        return;
    }
    let first_in = s.raises == 0;
    for big in [false, true] {
        if big && !first_in {
            continue;
        }
        let m = menu_sized(s, big);
        let k = bp.key(s, &m);
        if !bp.blocks.contains_key(&k) {
            continue;
        }
        let r = keep.entry(k).or_insert(0.0);
        if big && *r >= reach {
            continue;
        }
        *r = r.max(reach);
        let mut f = vec![0.0f32; m.n];
        for c in 0..169 {
            if let Some(p) = bp.strategy(s, &m, c) {
                (0..m.n).for_each(|i| f[i] += p[i] * class_combos(c) as f32 / 1326.0);
            }
        }
        for i in 0..m.n {
            if big && m.abs[i] != Abs::Large {
                continue;
            }
            let mut t = *s;
            t.apply(m.act[i]);
            walk(bp, &t, reach * f[i].max(FLOOR), keep);
        }
    }
}

fn main() {
    let a: Vec<String> = std::env::args().collect();
    let mut bp = Blueprint::load(Path::new(&a[1])).expect("cannot read the blueprint");
    let mut keep = HashMap::new();
    // A table of eight contains every smaller one but heads-up. Old files know no more than six.
    for n in [2usize, if bp.old { 6 } else { 8 }] {
        for st in [2000, 4000, 10000, 20000] {
            walk(&bp, &State::new(&vec![st; n]), 1.0, &mut keep);
        }
    }
    bp.blocks.retain(|k, _| keep.contains_key(k));
    let b = bp.to_bytes();
    println!("{} preflop spots, {:.1} MB", bp.blocks.len(), b.len() as f32 / 1e6);
    std::fs::write(&a[2], b).expect("cannot write");
}
