//! Builds a poker quiz with exact answers: random spots reached inside fully solved flop trees.
//! Writes `quiz.txt` (questions only) and `key.json` (strategies and values) to a directory.
//!
//!     cargo run --release --example quiz -- OUT_DIR SPOTS_PER_CELL SECONDS_PER_BOARD

use pokey_bot::{cards::*, game::Rake, rng::Rng, solver::*};
use std::fmt::Write as _;
use std::time::Duration;

struct Scene {
    story: &'static str,
    names: [&'static str; 2],
    oop: &'static str,
    ip: &'static str,
    pot: i32,
    stack: i32,
}

const SCENES: [Scene; 3] = [
    Scene {
        story: "UTG raises to 2.5bb, BB calls, everyone else folds",
        names: ["BB", "UTG"],
        oop: "22-JJ,A2s-AQs,KTs+,QTs+,J9s+,T9s,98s,87s,76s,65s,AQo,KQo",
        ip: "55+,A2s+,KTs+,QTs+,JTs,T9s,ATo+,KJo+",
        pot: 550,
        stack: 9750,
    },
    Scene {
        story: "BTN raises to 2.5bb, SB 3-bets to 11bb, BB folds, BTN calls",
        names: ["SB", "BTN"],
        oop: "99+,ATs+,A5s-A4s,KTs+,QJs,JTs,AQo+,KQo",
        ip: "66-JJ,A9s-AQs,KTs+,QTs+,J9s+,T9s,98s,87s,76s,AJo-AQo,KQo",
        pot: 2300,
        stack: 8900,
    },
    Scene {
        story: "CO raises to 2.5bb, BTN 3-bets to 8bb, blinds fold, CO calls",
        names: ["CO", "BTN"],
        oop: "66-JJ,A9s-AQs,A5s,KTs+,QJs,JTs,T9s,98s,AQo,KQo",
        ip: "99+,ATs+,A5s-A4s,KQs,JTs,AQo+",
        pot: 1750,
        stack: 9200,
    },
];

fn bb(x: i32) -> String {
    let s = format!("{:.2}", x as f32 / 100.0);
    s.trim_end_matches('0').trim_end_matches('.').to_string()
}

fn main() {
    let a: Vec<String> = std::env::args().collect();
    let out = std::path::Path::new(&a[1]);
    let per: usize = a[2].parse().unwrap();
    let secs: f32 = a[3].parse().unwrap();
    let sizes = Sizes { bet: [vec![0.33, 0.75], vec![0.75], vec![0.75]], raise: [vec![0.75], vec![], vec![]], allin_spr: 1.5, max_raises: 2 };
    let mut r = Rng::new(20261222);
    // Six boards, two per scene; each cell is (street, facing a bet or not).
    let mut need = [[per; 2]; 3];
    let (mut txt, mut key) = (String::new(), String::from("[\n"));
    let mut id = 0;
    let boards = 6;
    for b in 0..boards {
        let sc = &SCENES[b % 3];
        let mut deck: Vec<u8> = (0..52).collect();
        r.partial_shuffle(&mut deck, 3);
        let flop = deck[..3].to_vec();
        let ranges = [parse_range(sc.oop).unwrap(), parse_range(sc.ip).unwrap()];
        let sp = Spot { board: flop.clone(), pot: sc.pot, stacks: [sc.stack; 2], bets: [0; 2], to_act: 0, raises: 0, ranges, rake: Rake::MICRO };
        let mut s = Solver::new(sp, &sizes, &[]).unwrap();
        let ex = s.solve(2000, Duration::from_secs_f32(secs), 0.003);
        eprintln!("{} on {}: {} MB, {} iterations, exploitable for {:.2}% of the pot", sc.story, cards_name(&flop), s.memory() >> 20, s.iters, ex * 100.0);
        // An even share of every cell from every board.
        let mut quota = need.map(|c| c.map(|n| n.div_ceil(boards - b)));
        let mut tries = 0;
        while quota.iter().flatten().any(|&q| q > 0) && tries < 60_000 {
            tries += 1;
            // Walk down the tree: mostly as the solution plays, sometimes exploring.
            let mut steps = vec![];
            let mut board = flop.clone();
            let mut tale = vec![String::new()];
            let target = r.below(3);
            let Some(mut n) = s.inspect(&steps, false) else { break };
            let found = loop {
                let here = board.len() - 3;
                let facing = (n.acts[0] == Act::Fold) as usize;
                let deep = r.below(3) == 0;
                if here == target && quota[here][facing] > 0 && (deep || facing == 1) {
                    break Some((n, here, facing));
                }
                let tot: f32 = n.hands.iter().map(|h| h.reach).sum();
                let p: Vec<f32> = (0..n.acts.len())
                    .map(|i| n.hands.iter().map(|h| h.reach * h.strategy[i]).sum::<f32>() / tot + 0.05)
                    .collect();
                let i = r.pick(&p);
                let who = sc.names[n.player];
                let street = board.len() - 3;
                let t = tale.last_mut().unwrap();
                let sep = if t.is_empty() { "" } else { ", " };
                let _ = match n.acts[i] {
                    Act::Fold => break None,
                    Act::Call if facing == 0 => write!(t, "{sep}{who} checks"),
                    Act::Call => write!(t, "{sep}{who} calls"),
                    Act::To(x) if facing == 0 => write!(t, "{sep}{who} bets {}bb", bb(x)),
                    Act::To(x) => write!(t, "{sep}{who} raises to {}bb", bb(x)),
                };
                steps.push(Step::Act(i));
                n = match s.inspect(&steps, false) {
                    Some(n) => n,
                    None => {
                        // Either the hand is over or the next card is due.
                        if street == 2 {
                            break None;
                        }
                        let c = r.below(52) as u8;
                        steps.push(Step::Card(c));
                        match s.inspect(&steps, false) {
                            Some(n) if !board.contains(&c) => {
                                board.push(c);
                                tale.push(String::new());
                                n
                            }
                            _ => break None,
                        }
                    }
                };
            };
            let Some((_, street, facing)) = found else { continue };
            let n = s.probe(&steps).unwrap();
            let w: Vec<f32> = n.hands.iter().map(|h| h.reach).collect();
            let h = &n.hands[r.pick(&w)];
            let pot = sc.pot + n.put[0] + n.put[1];
            let hi = h.values.iter().copied().fold(f32::MIN, f32::max);
            let lo = h.values.iter().copied().fold(f32::MAX, f32::min);
            // The choice has to matter: at least 5% of the pot between best and worst.
            if hi - lo < 0.05 * pot as f32 {
                continue;
            }
            quota[street][facing] -= 1;
            need[street][facing] -= 1;
            id += 1;
            let call = n.put[1 - n.player] - n.put[n.player];
            let labels: Vec<String> = n
                .acts
                .iter()
                .map(|x| match x {
                    Act::Fold => "fold".into(),
                    Act::Call if facing == 0 => "check".into(),
                    Act::Call => format!("call {}", bb(call)),
                    Act::To(x) => {
                        let verb = if facing == 0 { "bet" } else { "raise to" };
                        let allin = n.before + *x >= sc.stack;
                        format!("{verb} {}{}", bb(*x), if allin { " (all-in)" } else { "" })
                    }
                })
                .collect();
            let (x, y) = COMBOS[h.combo];
            let me = sc.names[n.player];
            let _ = writeln!(txt, "=== Spot {id} ===\nPreflop: {}.\n{} range: {}\n{} range: {}", sc.story, sc.names[0], sc.oop, sc.names[1], sc.ip);
            for (k, t) in tale.iter().enumerate() {
                let name = ["Flop", "Turn", "River"][k];
                let cards = if k == 0 { cards_name(&board[..3]) } else { card_name(board[2 + k]) };
                let _ = writeln!(txt, "{name} {cards}: {}", if t.is_empty() { "(first to act)" } else { t });
            }
            let _ = writeln!(
                txt,
                "You are {me} ({}) with {}{}. Pot now {}bb, you have {}bb behind.\nAllowed actions: {}\n",
                if n.player == 0 { "out of position" } else { "in position" },
                card_name(y), card_name(x), bb(pot), bb(sc.stack - n.put[n.player]),
                labels.join(" | ")
            );
            let nums = |v: &[f32], k: f32| v.iter().map(|x| format!("{:.5}", x * k)).collect::<Vec<_>>().join(",");
            let _ = write!(
                key,
                "{}{{\"id\":{id},\"street\":{street},\"facing\":{facing},\"pot\":{pot},\"actions\":[{}],\"gto\":[{}],\"ev_pct_pot\":[{}],\"solve_error_pct\":{:.3}}}",
                if id > 1 { ",\n" } else { "" },
                labels.iter().map(|l| format!("\"{l}\"")).collect::<Vec<_>>().join(","),
                nums(&h.strategy, 1.0),
                nums(&h.values.iter().map(|v| v - hi).collect::<Vec<_>>(), 100.0 / pot as f32),
                ex * 100.0
            );
        }
    }
    key.push_str("\n]\n");
    std::fs::create_dir_all(out).unwrap();
    std::fs::write(out.join("quiz.txt"), txt).unwrap();
    std::fs::write(out.join("key.json"), key).unwrap();
    eprintln!("{id} spots, unfilled cells: {need:?}");
}
