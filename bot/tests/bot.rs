//! The bot must act legally and sensibly whatever the table does.

use pokey_bot::{blueprint::Blueprint, bot::*, buckets::Buckets, cards::*, game::*, rng::Rng};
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
    Settings { flop_time: Duration::from_millis(15), time: Duration::from_millis(15), ..Default::default() }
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
        let n = 2 + r.below(5);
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
    let line = |hole: &str| {
        let mut b = Bot::new(&BRAIN, Settings { time: Duration::from_millis(300), ..Default::default() }, 1);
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
    assert!(line("JhTh") < 0.001);
    assert!(line("4c3s") > 0.9);
}
