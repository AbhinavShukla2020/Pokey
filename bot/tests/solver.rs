//! The exact solver against numbers from its first version (before the tables of `kernel.rs`), which
//! worked through the tree one hand and one ending at a time.

use pokey_bot::cards::*;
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
