//! The exact solver against numbers from its first version (before the tables of `kernel.rs`), which
//! worked through the tree one hand and one ending at a time.

use pokey_bot::cards::*;
use pokey_bot::eval::{eval, mask};
use pokey_bot::game::Rake;
use pokey_bot::solver::*;
use std::time::Duration;

/// Board, bets, player to act, pot, stacks, iterations; then values, distance from perfect play as a
/// share of the pot, and how often each action is taken at the root.
type Case = (&'static str, [i32; 2], usize, i32, [i32; 2], u32, [f32; 2], f32, &'static [f32]);
const CASES: &[Case] = &[
    ("Th9h4c2d7s", [0, 0], 0, 600, [2500, 2500], 1500, [247.68, 307.20], 0.00004, &[0.641, 0.274, 0.085, 0.000]),
    ("QsQd5c5h5d", [0, 0], 0, 1000, [900, 900], 1500, [390.78, 486.68], 0.00001, &[0.451, 0.000, 0.549]),
    ("Th9h4c2d", [0, 0], 0, 600, [1500, 1500], 400, [257.14, 276.25], 0.00048, &[0.674, 0.324, 0.002, 0.000]),
    ("9d6d2dKd", [0, 0], 0, 800, [2000, 2000], 400, [277.48, 455.55], 0.00035, &[1.000, 0.000, 0.000, 0.000]),
    ("AcKc7h7s", [300, 0], 1, 600, [1200, 1500], 400, [140.37, 375.86], 0.00010, &[0.072, 0.670, 0.257]),
    ("Kd8c5h", [0, 0], 0, 2000, [2500, 2500], 150, [824.71, 982.36], 0.00101, &[0.690, 0.310]),
    ("9d6d2d", [0, 0], 0, 2000, [2500, 2500], 150, [789.97, 1032.55], 0.00076, &[0.901, 0.099]),
];

#[test]
fn agrees_with_the_first_version() {
    let ranges = ["22+,A2s+,KTo+,QTs+,87s,76s", "55+,A8s+,AJo+,KQs,JTs,T9s"].map(|r| parse_range(r).unwrap());
    for &(board, bets, to_act, pot, stacks, iters, ev, ex, mix) in CASES {
        let spot = Spot { board: parse_cards(board).unwrap(), pot, stacks, bets, to_act, raises: to_act as u8, ranges: ranges.clone(), rake: Rake::MICRO };
        let sizes = if board.len() == 6 {
            Sizes { bet: [vec![0.5], vec![0.75], vec![0.75]], raise: [vec![], vec![], vec![]], allin_spr: 1.0, max_raises: 1 }
        } else {
            Sizes::default()
        };
        let mut s = Solver::new(spot, &sizes, &[]).unwrap();
        let now = s.solve(iters, Duration::MAX, 0.0);
        println!("{board}: {:.2} {:.2}, {now:.5} (was {ev:?}, {ex:.5})", s.ev(0), s.ev(1));
        assert!(now < ex * 1.3 + 0.00002, "{board}: {now} from perfect play, was {ex}");
        for p in 0..2 {
            assert!((s.ev(p) - ev[p]).abs() < 0.1 + 0.002 * pot as f32, "{board}: value {} was {}", s.ev(p), ev[p]);
        }
        let hands = s.probe(&[]).unwrap().hands;
        let all: f32 = hands.iter().map(|h| h.reach).sum();
        for (a, want) in mix.iter().enumerate() {
            let x = hands.iter().map(|h| h.reach * h.strategy[a]).sum::<f32>() / all;
            assert!((x - want).abs() < 0.03, "{board}: action {a} taken {x}, was {want}");
        }
    }
}

/// Ranges so small that some turns and rivers leave a player no hand at all.
#[test]
fn boards_that_leave_nobody() {
    let ranges = ["AhAd,KhKs", "QcQd,JhTh"].map(|r| parse_range(r).unwrap());
    for board in ["Ac7d2s", "Ac7d2sKd", "Ac7d2sKdQs"] {
        let spot = Spot { board: parse_cards(board).unwrap(), pot: 1000, stacks: [1500; 2], bets: [0; 2], to_act: 0, raises: 0, ranges: ranges.clone(), rake: Rake::NONE };
        let mut s = Solver::new(spot.clone(), &Sizes::default(), &[]).unwrap();
        let ex = s.solve(300, Duration::MAX, 0.0);
        assert!((-1e-6..0.004).contains(&ex), "{board}: {ex}");
        assert!((s.ev(0) + s.ev(1) - 1000.0).abs() < 1.0, "{board}: {} {}", s.ev(0), s.ev(1));
        let ev = s.ev(0);
        s.exploit(1, Lean { fold: 1.0, trust: 0.8, ..Default::default() }, 30, Duration::MAX);
        assert!(s.ev(0).is_finite());
        if board.len() == 6 {
            let mut l = pokey_bot::live::LiveSolver::new(spot, &Sizes::default(), &[], Default::default()).unwrap();
            let gap = l.solve(300, Duration::MAX);
            assert!(gap < 0.01 && (l.ev(0) - ev).abs() < 20.0, "{gap}: {} {ev}", l.ev(0));
        }
    }
}

/// Worth of the place `at` (reached by `steps`) to each hand in `mine`, times the hands it can meet, counted out hand by
/// hand from the rules: the other player keeps to the solution, `p` always does what is best. Shares no code with the
/// solver but the strategies it is asked about.
fn worth(s: &Solver, at: &Node, steps: &[Step], p: usize, mine: &[usize], theirs: &[f32]) -> Vec<Vec<f64>> {
    let pot = s.spot.pot as f64;
    let seen = s.inspect(steps, false);
    (0..at.acts.len())
        .map(|a| {
            let mut left = theirs.to_vec();
            if at.player != p {
                let of: std::collections::HashMap<usize, f32> = seen.iter().flat_map(|x| &x.hands).map(|h| (h.combo, h.strategy[a])).collect();
                left.iter_mut().enumerate().for_each(|(c, w)| *w *= of.get(&c).copied().unwrap_or(0.0));
            }
            let next = [steps, &[Step::Act(a)]].concat();
            let board: Vec<Card> = s.spot.board.iter().copied().chain(steps.iter().filter_map(|x| if let Step::Card(c) = x { Some(*c) } else { None })).collect();
            let meet = |h: usize, board: &[Card], f: &dyn Fn(usize) -> f64| -> f64 {
                let (x, y) = COMBOS[h];
                (0..NC).filter(|&o| left[o] > 0.0).filter(|&o| { let (u, v) = COMBOS[o]; ![x, y].contains(&u) && ![x, y].contains(&v) && !board.contains(&u) && !board.contains(&v) }).map(|o| left[o] as f64 * f(o)).sum()
            };
            let show = |h: usize, o: usize, board: &[Card], put: &[i32; 2]| -> f64 {
                let of = |c: usize| eval(mask(board) | mask(&[COMBOS[c].0, COMBOS[c].1]));
                let (win, lose) = (pot + put[1 - p] as f64, -(put[p] as f64));
                match of(h).cmp(&of(o)) { std::cmp::Ordering::Greater => win, std::cmp::Ordering::Less => lose, _ => (win + lose) / 2.0 }
            };
            let free = |h: usize, c: Card| !board.contains(&c) && COMBOS[h].0 != c && COMBOS[h].1 != c;
            match &at.kids[a] {
                Kid::Node(k) => best_of(k.player == p, worth(s, k, &next, p, mine, &left)),
                Kid::Fold(who, put) => mine.iter().map(|&h| meet(h, &board, &|_| if *who == p { -(put[p] as f64) } else { pot + put[1 - p] as f64 })).collect(),
                Kid::Show(put) if board.len() == 5 => mine.iter().map(|&h| meet(h, &board, &|o| show(h, o, &board, put))).collect(),
                Kid::Show(put) => mine.iter().map(|&h| (0..52).filter(|&c| free(h, c)).map(|c| { let b = [&board[..], &[c]].concat(); meet(h, &b, &|o| show(h, o, &b, put)) }).sum::<f64>() / 44.0).collect(),
                Kid::Deal(k, _) => {
                    let mut sum = vec![0.0; mine.len()];
                    for c in (0..52).filter(|c| !board.contains(c)) {
                        let left: Vec<f32> = left.iter().enumerate().map(|(o, &w)| if COMBOS[o].0 == c || COMBOS[o].1 == c { 0.0 } else { w }).collect();
                        let v = best_of(k.player == p, worth(s, k, &[&next[..], &[Step::Card(c)]].concat(), p, mine, &left));
                        mine.iter().enumerate().filter(|(_, &h)| free(h, c)).for_each(|(i, _)| sum[i] += v[i] / 44.0);
                    }
                    sum
                }
            }
        })
        .collect()
}
fn best_of(own: bool, v: Vec<Vec<f64>>) -> Vec<f64> {
    (0..v[0].len()).map(|i| if own { v.iter().map(|x| x[i]).fold(f64::MIN, f64::max) } else { v.iter().map(|x| x[i]).sum() }).collect()
}

/// What an action is worth when the hand is played as well as can be from there on, against every line counted out by hand.
/// Four different suits on the turn, so that no card is the mirror image of another. Rounds are few on purpose: the worth
/// of an action must be right for whatever strategy the other player has.
#[test]
fn worth_of_an_action_counted_out() {
    let ranges = ["AA:0.5,KJs,QTs,87s,65s,A5s:0.3", "KK,TT,AQs,J9s,76s"].map(|r| parse_range(r).unwrap());
    let small = Sizes { bet: [vec![], vec![0.75], vec![0.75]], raise: [vec![], vec![0.75], vec![]], allin_spr: 1.0, max_raises: 1 };
    for board in ["Th9d4c2s", "Th9d4c2s7h"] {
        let spot = Spot { board: parse_cards(board).unwrap(), pot: 600, stacks: [1500; 2], bets: [0; 2], to_act: 0, raises: 0, ranges: ranges.clone(), rake: Rake::NONE };
        let mut s = Solver::new(spot, &small, &[]).unwrap();
        s.solve(30, Duration::MAX, 0.0);
        let (mut checked, mut apart) = (0, 0.0f32);
        for steps in [vec![], vec![Step::Act(0)], vec![Step::Act(1)], vec![Step::Act(0), Step::Act(1)]] {
            let node = s.at(&steps.iter().map(|x| if let Step::Act(i) = x { *i } else { unreachable!() }).collect::<Vec<_>>());
            let (own, x) = (s.probe(&steps).unwrap(), s.prospects(&steps).unwrap());
            let p = x.player;
            // The other player's hands at this point.
            let mut theirs: Vec<f32> = s.spot.ranges[1 - p].iter().enumerate().map(|(c, &w)| if s.spot.board.contains(&COMBOS[c].0) || s.spot.board.contains(&COMBOS[c].1) { 0.0 } else { w }).collect();
            for k in 0..steps.len() {
                let up = s.inspect(&steps[..k], false).unwrap();
                let Step::Act(a) = steps[k] else { unreachable!() };
                if up.player != p {
                    let of: std::collections::HashMap<usize, f32> = up.hands.iter().map(|h| (h.combo, h.strategy[a])).collect();
                    theirs.iter_mut().enumerate().for_each(|(c, w)| *w *= of.get(&c).copied().unwrap_or(0.0));
                }
            }
            let mine: Vec<usize> = x.hands.iter().map(|h| h.combo).collect();
            let real = worth(&s, node, &steps, p, &mine, &theirs);
            for (i, (h, o)) in x.hands.iter().zip(&own.hands).enumerate() {
                let (a, b) = COMBOS[h.combo];
                let met: f64 = (0..NC).filter(|&c| ![COMBOS[c].0, COMBOS[c].1].iter().any(|c| [a, b].contains(c))).map(|c| theirs[c] as f64).sum();
                for (k, v) in h.values.iter().enumerate() {
                    let r = (real[k][i] / met) as f32;
                    assert!((v - r).abs() < 0.3, "{board} {steps:?} action {k} hand {}: {v} counted {r}", h.combo);
                    assert!(o.values[k] < v + 0.05);
                    apart = apart.max(v - o.values[k]);
                    checked += 1;
                }
            }
        }
        println!("{board}: {checked} values agree; the solution's own play is up to {apart:.0} chips below");
        assert!(checked > 100 && apart > 5.0);
    }
}
