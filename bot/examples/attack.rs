//! Trains an attacker against the frozen blueprint, one seat at a time.
//!
//!   attack BLUEPRINT PLAYERS STACK_BB SECONDS preflop|full [broken|nolimp] [lines]
//!
//! `lines` shows which preflop decisions the gain comes from.
//!
//! `broken` first spoils the blueprint (it folds to every preflop raise), to show that the method
//! finds a leak that is really there. `nolimp` stops the attacker from limping in.

use pokey_bot::{abstraction::*, attack::*, blueprint::Blueprint, buckets::*, cards::class_name, game::*};
use std::{path::Path, time::Duration};

fn main() {
    let a: Vec<String> = std::env::args().skip(1).collect();
    let bk = Buckets::load_or_build(&Path::new(env!("CARGO_MANIFEST_DIR")).join("data/cache"));
    let mut bp = Blueprint::load(Path::new(&a[0])).expect("blueprint");
    let n: usize = a[1].parse().unwrap();
    let stack = a[2].parse::<i32>().unwrap() * BB;
    let secs = Duration::from_secs_f32(a[3].parse().unwrap());
    if a.get(5).is_some_and(|x| x == "broken") {
        // Fold is the first action of any preflop block that faces a raise.
        let seat = if bp.rules == 1 { 3 } else { 4 };
        for (k, b) in &mut bp.blocks {
            let top = 63 - k.leading_zeros();
            let field = |skip: u32, bits: u32| k >> (top - skip - bits) & ((1 << bits) - 1);
            // Key layout: street 2, menu 5, seat 3 or 4, raises 3.
            if field(0, 2) == 0 && field(2, 5) & 1 << Abs::Fold as u64 != 0 && field(7 + seat, 3) >= 1 {
                b.p.chunks_mut(b.na as usize).for_each(|r| { r.fill(0); r[0] = 255; });
            }
        }
    }
    let mut sum = (0.0, 0.0);
    for seat in 0..n {
        let x = Setup { bk: &bk, bp: &bp, players: n, stack, rake: Rake::MICRO, seat, preflop_only: a[4] == "preflop", no_limps: a.get(5).is_some_and(|x| x == "nolimp") };
        let f = attack(&x, secs, secs / 3, 7);
        println!(
            "{:<4} attacker gains {:>6.2} ± {:.2} bb/100   (blueprint makes {:>7.2} here; {:.1}M test hands, {:.2}% unknown spots)",
            position(n, seat), f.gain, 1.96 * f.err, f.base, f.deals as f64 / 1e6, f.unknown * 100.0
        );
        if a.iter().any(|x| x == "lines") {
            for l in f.lines.iter().take(7).filter(|l| l.gain > 0.1) {
                let pct = |p: &[f64; MAX_ACTS]| l.menu.iter().zip(p).map(|(m, x)| format!("{m:?} {:.0}", x * 100.0)).collect::<Vec<_>>().join(" ");
                println!("     after '{}': {:.2}, reached {:.2}%; blueprint {}; attacker {}", l.path, l.gain, l.reach * 100.0, pct(&l.play[0]), pct(&l.play[1]));
                let mut h: Vec<usize> = (0..K_PRE).collect();
                h.sort_by(|&x, &y| l.by_hand[y].total_cmp(&l.by_hand[x]));
                let hands: Vec<String> = h.iter().take(14).map(|&c| format!("{} {:.2}", class_name(c), l.by_hand[c])).collect();
                println!("        {}", hands.join(", "));
            }
        }
        sum = (sum.0 + f.gain, sum.1 + f.err * f.err);
    }
    println!("average over seats: {:.2} ± {:.2} bb/100", sum.0 / n as f64, 1.96 * sum.1.sqrt() / n as f64);
}
