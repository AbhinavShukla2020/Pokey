//! The bot must act legally and sensibly whatever the table does.

use pokey_bot::{eval::{bit, mask}, blueprint::Blueprint, bot::*, buckets::Buckets, cards::*, game::*, rng::Rng};
use std::path::Path;
use std::sync::LazyLock;
use std::time::Duration;

static BRAIN: LazyLock<Brain> = LazyLock::new(|| {
    let d = Path::new(env!("CARGO_MANIFEST_DIR")).join("data");
    Brain {
        bk: Buckets::load_or_build(&d.join("cache")),
        // Without a trained file every spot falls back to pot odds, which must also be safe.
        bp: Blueprint::load(&d.join("blueprint.bin")).unwrap_or_default(),
    }
});

fn quick() -> Settings {
    Settings { flop_time: Duration::from_millis(15), multi_time: Duration::from_millis(15), time: Duration::from_millis(15), ..Default::default() }
}

fn cards(s: &str) -> [u8; 2] {
    parse_cards(s).unwrap().try_into().unwrap()
}

/// Random players, table sizes, stacks and bet sizes: every decision is legal, mixes add up to
/// one, and no live opponent's range ever becomes empty.
#[test]
fn fuzz_full_hands() {
    let mut r = Rng::new(11);
    for _ in 0..400 {
        let n = 2 + r.below(7);
        let stacks: Vec<i32> = (0..n)
            .map(|_| {
                let hi = [500, 4000, 10000, 30000][r.below(4)];
                20 + r.below(hi) as i32
            })
            .collect();
        let mut deck: Vec<u8> = (0..52).collect();
        r.partial_shuffle(&mut deck, 5 + 2 * n);
        let hero = r.below(n);
        let mut bot = Bot::new(&BRAIN, quick(), r.next_u64());
        bot.new_hand(&stacks, hero, [deck[5], deck[6]]);
        let mut s = State::new(&stacks);
        let mut shown = 0;
        while !s.done && s.is_live(hero) {
            let want = [0, 3, 4, 5][s.street as usize];
            if want > shown {
                bot.on_board(&deck[shown..want]);
                shown = want;
            }
            let a = if s.to_act as usize == hero {
                let d = bot.decide();
                assert_eq!(s.legalize(d.action), d.action);
                let sum: f32 = d.mix.iter().map(|x| x.1).sum();
                assert!((sum - 1.0).abs() < 0.02, "{d:?}");
                d.action
            } else {
                let span = (s.max_to() - s.min_to()).max(0) as usize;
                s.legalize(match r.below(10) {
                    0 | 1 => Action::Fold,
                    2..=6 => Action::Call,
                    7 | 8 => Action::RaiseTo(s.min_to() + r.below(1 + span / 8) as i32),
                    _ => Action::RaiseTo(s.min_to() + r.below(1 + span) as i32),
                })
            };
            s.apply(a);
            bot.on_action(a);
            for p in (0..n).filter(|&p| p != hero && s.is_live(p)) {
                assert!(bot.ranges[p].iter().any(|&w| w > 0.0));
                assert!(bot.ranges[p].iter().all(|w| w.is_finite()));
            }
        }
    }
}

/// The river nuts never folds or just calls a shove away; air never calls one.
#[test]
fn river_extremes() {
    // With hardly any time too: the solver does its least work before it looks at the clock.
    let line = |hole: &str, ms: u64| {
        let mut b = Bot::new(&BRAIN, Settings { time: Duration::from_millis(ms), ..Default::default() }, 1);
        b.new_hand(&[10000, 10000], 0, cards(hole));
        let bd = parse_cards("AhKhQh2c7d").unwrap();
        b.on_action(Action::RaiseTo(250));
        b.on_action(Action::Call);
        for st in [&bd[..3], &bd[3..4], &bd[4..]] {
            b.on_board(st);
            b.decide();
            b.on_action(Action::Call);
            if st.len() == 3 || st[0] == bd[3] {
                b.on_action(Action::Call);
            }
        }
        // Villain overbets the river for an amount that is on no menu.
        b.on_action(Action::RaiseTo(1337));
        let d = b.decide();
        d.mix.iter().find(|x| x.0 == Action::Fold).map_or(0.0, |x| x.1)
    };
    for ms in [0, 300] {
        let (nuts, air) = (line("JhTh", ms), line("4c3s", ms));
        assert!(nuts < 0.001 && air > 0.9, "{ms} ms: folds {nuts} and {air}");
    }
}

/// Chance of folding when it is our turn after `acts`.
fn fold_after(stacks: &[i32], hero: usize, hole: &str, acts: &[Action]) -> f32 {
    let mut b = Bot::new(&BRAIN, quick(), 1);
    b.new_hand(stacks, hero, cards(hole));
    acts.iter().for_each(|&a| b.on_action(a));
    b.decide().mix.iter().find(|x| x.0 == Action::Fold).map_or(0.0, |x| x.1)
}

/// Big hands never fold to huge opens or shoves, and junk does not call them.
#[test]
fn oversized_preflop_bets() {
    let full = [10000; 6];
    for size in [800, 1000, 2500, 10000] {
        for hole in ["AhAd", "KhKd"] {
            assert_eq!(fold_after(&full, 3, hole, &[Action::RaiseTo(size)]), 0.0, "{hole} {size}");
        }
        assert_eq!(fold_after(&full, 3, "Jh7d", &[Action::RaiseTo(size)]), 1.0, "{size}");
    }
}

/// A short stack facing a shove can only win what it can match.
#[test]
fn short_stack_calls_are_priced_right() {
    let stacks = [10000, 2000, 10000, 10000, 10000, 10000];
    let acts = [Action::Fold, Action::Fold, Action::Fold, Action::RaiseTo(10000), Action::Fold];
    assert_eq!(fold_after(&stacks, 1, "7h2d", &acts), 1.0);
    assert_eq!(fold_after(&stacks, 1, "AhQd", &acts), 0.0);
}

/// Betting a size that was never solved must not wreck the re-solve when we get raised.
#[test]
fn own_odd_bet_size_survives_a_raise() {
    let set = Settings { flop_time: Duration::from_millis(700), ..Default::default() };
    let mut b = Bot::new(&BRAIN, set, 1);
    b.new_hand(&[10000; 6], 5, cards("AhKd"));
    [Action::Fold, Action::Fold, Action::Fold, Action::RaiseTo(250), Action::Fold, Action::Call].iter().for_each(|&a| b.on_action(a));
    b.on_board(&parse_cards("Ks7h2d").unwrap());
    b.on_action(Action::Call);
    b.decide();
    b.on_action(Action::RaiseTo(410));
    b.on_action(Action::RaiseTo(1230));
    let d = b.decide();
    let p = |a: Action| d.mix.iter().find(|x| x.0 == a).map_or(0.0, |x| x.1);
    assert!(p(Action::Fold) < 0.05, "{d:?}");
}

/// A villain who calls while the pot turns heads-up must have their range narrowed.
#[test]
fn closing_call_updates_the_range() {
    let mut b = Bot::new(&BRAIN, quick(), 1);
    b.new_hand(&[10000; 6], 5, cards("AhKd"));
    [Action::Fold, Action::Fold, Action::Fold, Action::RaiseTo(250), Action::Call, Action::Call].iter().for_each(|&a| b.on_action(a));
    b.on_board(&parse_cards("Ks7h2d").unwrap());
    b.on_action(Action::Call);
    b.on_action(Action::Call);
    b.on_action(Action::RaiseTo(400));
    let before = b.ranges[1].clone();
    b.on_action(Action::Fold);
    b.on_action(Action::Call);
    assert_eq!(b.state.street, 2);
    assert_ne!(before, b.ranges[1]);
}

/// Three or more players: odd bet sizes, a re-solve after our own bet is raised, and the hand-over
/// to the heads-up solver when somebody folds in the middle of a street.
#[test]
fn multiway_pots() {
    use Action::*;
    // Far less than the bot normally takes, yet enough for these clear cases.
    let set = Settings { multi_time: Duration::from_millis(1500), flop_time: Duration::from_millis(200), time: Duration::from_millis(200), ..Default::default() };
    let start = |hole: &str, board: &str| {
        let mut b = Bot::new(&BRAIN, set.clone(), 3);
        b.new_hand(&[10000; 6], 5, cards(hole));
        // Limped four ways: CO, button (us), both blinds.
        [Fold, Fold, Call, Call, Call, Call].into_iter().for_each(|a| b.on_action(a));
        b.on_board(&parse_cards(board).unwrap());
        b
    };
    let share = |d: &Decision, f: fn(&Action) -> bool| d.mix.iter().filter(|x| f(&x.0)).map(|x| x.1).sum::<f32>();
    let set8 = "8c8h";
    let mut b = start(set8, "8d5c2s");
    b.on_action(RaiseTo(1137)); // the small blind bets nearly 3x pot
    b.on_action(Fold);
    b.on_action(Call);
    let d = b.decide();
    assert_eq!(d.source, Source::Multiway);
    assert!(share(&d, |a| *a == Fold) < 0.01, "top set folds: {d:?}");
    let mut b = start("4h3d", "KsKd9c");
    b.on_action(RaiseTo(1137));
    b.on_action(Call);
    b.on_action(Call);
    assert!(share(&b.decide(), |a| *a == Fold) > 0.9, "air calls a huge bet");
    // We bet, get raised by an odd amount, raise again and one more folds: now it is heads-up.
    let mut b = start(set8, "8d5c2s");
    (0..3).for_each(|_| b.on_action(Call));
    assert_eq!(b.decide().source, Source::Multiway);
    b.on_action(RaiseTo(217));
    b.on_action(RaiseTo(911));
    b.on_action(Call);
    b.on_action(Fold);
    let d = b.decide();
    assert_eq!(d.source, Source::Multiway);
    assert!(share(&d, |a| *a == Fold) < 0.01, "{d:?}");
    b.on_action(RaiseTo(2900));
    b.on_action(Fold);
    b.on_action(RaiseTo(6100));
    let d = b.decide();
    assert_eq!(d.source, Source::Solver);
    assert!(share(&d, |a| *a == Fold) < 0.01, "{d:?}");
}

/// Heads-up, answers to raises that make no sense in equilibrium are still sensible.
#[test]
fn senseless_raises_get_real_answers() {
    use Action::*;
    let set = Settings { flop_time: Duration::from_millis(500), time: Duration::from_millis(500), ..Default::default() };
    for (hole, folds) in [("KhKd", false), ("7h7c", false), ("Jh6h", true)] {
        for to in [820, 1230, 4000, 9750] {
            let mut b = Bot::new(&BRAIN, set.clone(), 1);
            b.new_hand(&[10000; 6], 5, cards(hole));
            [Fold, Fold, Fold, RaiseTo(250), Fold, Call].iter().for_each(|&a| b.on_action(a));
            b.on_board(&parse_cards("Ks7s2d").unwrap());
            b.on_action(Call);
            b.decide();
            b.on_action(RaiseTo(181));
            b.on_action(RaiseTo(to));
            let d = b.decide();
            assert_eq!(d.source, Source::Solver);
            let p = |a: Action| d.mix.iter().find(|x| x.0 == a).map_or(0.0, |x| x.1);
            // Junk may bluff now and then, but it never calls.
            assert!(if folds { p(Fold) > 0.6 && p(Call) < 0.05 } else { p(Fold) < 0.03 }, "{hole} against {to}: {d:?}");
        }
    }
}

/// The best possible hand never folds, however little time there is.
#[test]
fn never_folds_the_nuts() {
    use Action::*;
    let set = Settings { multi_time: Duration::from_millis(1), flop_time: Duration::from_millis(1), time: Duration::from_millis(1), ..Default::default() };
    for seed in 0..40 {
        let mut b = Bot::new(&BRAIN, set.clone(), seed);
        b.new_hand(&[10000; 6], 5, cards("KhKd"));
        [Fold, Fold, Fold, RaiseTo(250), Call, Call].iter().for_each(|&a| b.on_action(a));
        b.on_board(&parse_cards("Ks7h2d").unwrap());
        [RaiseTo(700), RaiseTo(9750)].iter().for_each(|&a| b.on_action(a));
        let d = b.decide();
        assert!(d.action != Fold && d.mix.iter().all(|x| x.0 != Fold), "{d:?}");
        assert!((d.mix.iter().map(|x| x.1).sum::<f32>() - 1.0).abs() < 1e-3, "{d:?}");
    }
}

/// A limper is read as a typical limper: our own strategy never limps, so it has nothing to say.
#[test]
fn limpers_hold_limping_hands() {
    let mut b = Bot::new(&BRAIN, quick(), 1);
    b.new_hand(&[10000; 6], 5, cards("AhKd"));
    b.on_action(Action::Call);
    let w = |h: &str| { let c = cards(h); b.ranges[2][combo(c[0], c[1])] };
    assert!(w("9c8c") > 5.0 * w("7s2d"), "{} {}", w("9c8c"), w("7s2d"));
    assert!(w("9c8c") > w("AcAd") && w("AcAd") > w("7s2d"));
}

/// Three-way river, board Ks9h5d3c2s, about five big blinds to call into a pot of fifteen. We
/// check, and a player with nothing but weak hands makes a bet that is in the solved tree but was
/// never part of the solution. The answer has to come from a fresh solve, not from a corner of the
/// tree that nobody trained: from there top pair was folded, in one run every time.
#[test]
fn surprise_bets_get_real_answers() {
    use Action::*;
    let set = Settings { multi_time: Duration::from_millis(1200), ..Default::default() };
    for (hole, folds, seed) in [("AcKc", false, 0), ("AcKc", false, 1), ("QcJc", true, 0)] {
        let mut b = Bot::new(&BRAIN, set.clone(), seed);
        b.new_hand(&[4000; 6], 1, cards(hole));
        [Fold, Fold, RaiseTo(500), Call, Fold, Call].iter().for_each(|&a| b.on_action(a));
        for (k, street) in ["Ks9h5d", "3c", "2s"].iter().enumerate() {
            b.on_board(&parse_cards(street).unwrap());
            (0..3 * (k < 2) as usize).for_each(|_| b.on_action(Call));
        }
        b.ranges[1] = parse_range("AK,KQ,KJ,QQ,JJ,TT,QJ,JT,99,88").unwrap();
        b.ranges[4] = parse_range("88,77,66,44,JT,T8,87,76,64").unwrap();
        b.ranges[5] = parse_range("AA,AK,KQ,99,55,K9s,33").unwrap();
        let dead = mask(&parse_cards("Ks9h5d3c2s").unwrap());
        for r in &mut b.ranges {
            r.iter_mut().zip(COMBOS.iter()).for_each(|(w, &(x, y))| if dead & (bit(x) | bit(y)) != 0 { *w = 0.0 });
        }
        b.decide();
        b.on_action(Call);
        b.on_action(RaiseTo(b.state.pot() * 33 / 100));
        b.on_action(Call);
        let d = b.decide();
        let fold = d.mix.iter().find(|x| x.0 == Fold).map_or(0.0, |x| x.1);
        assert!(if folds { fold > 0.8 } else { fold < 0.1 }, "{hole}, seed {seed}: {d:?}");
    }
}

/// Five players in: a raise the solved tree may have no room for still narrows the raiser's range.
#[test]
fn a_raise_five_ways_is_read() {
    use Action::*;
    // A bet and a raise is a rare line: in half a second hardly any hand has learned to raise there.
    let set = Settings { multi_time: Duration::from_secs(3), ..quick() };
    let mut b = Bot::new(&BRAIN, set, 1);
    b.new_hand(&[10000; 6], 0, cards("AhKd"));
    [Fold, RaiseTo(300), Call, Call, Call, Call].iter().for_each(|&a| b.on_action(a));
    b.on_board(&parse_cards("Ks9h5d").unwrap());
    b.decide();
    b.on_action(RaiseTo(750));
    let before = b.ranges[1].clone();
    b.on_action(RaiseTo(2400));
    [Fold, Fold, Fold].iter().for_each(|&a| b.on_action(a));
    let share = |r: &[f32], h: &str| { let c = cards(h); r[combo(c[0], c[1])] / r.iter().sum::<f32>() };
    let gain = |h: &str| share(&b.ranges[1], h) / share(&before, h);
    // Groups, because any one strong hand may well prefer to call.
    let mean = |v: [&str; 6]| v.iter().map(|h| gain(h)).sum::<f32>() / 6.0;
    let (strong, junk) = (mean(["9c9d", "5c5h", "5c5s", "KhQh", "KcJc", "Kc9c"]), mean(["7c6c", "8c7c", "4c4s", "JcTc", "QcJc", "6c6h"]));
    assert!(strong > 2.0 * junk, "{strong} {junk}");
}
