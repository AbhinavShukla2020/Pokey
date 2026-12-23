//! Betting abstraction: which actions are considered at a decision, and which decisions share a
//! strategy. The public key is computed from any real state, so odd bet sizes, stack depths and
//! player counts met at the table still land on a trained entry.

use crate::game::*;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Abs {
    Fold,
    Call,
    /// The standard raise preflop; the small bet postflop.
    Small,
    /// The second size preflop, see [`second_size`]; the large bet postflop.
    Large,
    AllIn,
}

pub const MAX_ACTS: usize = 5;

#[derive(Clone, Copy, Debug)]
pub struct Menu {
    pub n: usize,
    pub abs: [Abs; MAX_ACTS],
    pub act: [Action; MAX_ACTS],
}

impl Menu {
    fn push(&mut self, a: Abs, x: Action) {
        self.abs[self.n] = a;
        self.act[self.n] = x;
        self.n += 1;
    }
    fn bits(&self) -> u64 {
        self.abs[..self.n].iter().fold(0, |m, &a| m | 1 << a as u64)
    }
}

/// Chips the player to act can actually win or lose from here: own stack, capped by the deepest
/// live opponent.
pub fn eff_behind(s: &State) -> i32 {
    let p = s.to_act as usize;
    let opp = (0..s.n as usize).filter(|&q| q != p && s.is_live(q)).map(|q| s.stack[q] + s.bet[q]).max().unwrap_or(0);
    (s.stack[p] + s.bet[p]).min(opp)
}

/// Whether the player to act has position on `q` postflop.
fn in_position(s: &State, q: u8) -> bool {
    s.to_act > q
}

/// Version of the bet sizes and keys below. A strategy only means something with the ones it was
/// trained on, so files carry theirs: go through [`crate::blueprint::Blueprint::menu`] and its
/// siblings to look into one. Changes so far:
/// 1. Tables of two and six.
/// 2. Tables of two to eight.
/// 3. The blinds 3-bet to 5 times an open when out of position, and 4 times is a line of its own,
///    told apart at 4.5. Heads-up shares no entry with bigger tables.
/// 4. Two players in a 3-bet pot or bigger know the high card of the flop: see [`State::see`].
pub const RULES: u8 = 4;

/// The bot's own options, by the latest rules.
pub fn menu(s: &State) -> Menu {
    menu_sized(s, false)
}

/// Whether a raise belongs to the separately trained second size of a spot: a 4bb open, or a blind's
/// 3-bet to 4 times the open instead of 5. Trained apart, an opponent's odd size is read as a
/// sensible range rather than as a mistake, and gets an answer of its own.
pub fn second_size(s: &State, to: i32, rules: u8) -> bool {
    match (s.street, s.raises) {
        (0, 0) => to - 100 * s.pf_limpers as i32 > 330,
        (0, 1) => rules >= 3 && blind_3bet(s) && s.pf_callers == 0 && to < s.cur_bet * 9 / 2,
        _ => false,
    }
}

/// A blind who has yet to put in more, facing a raise, deep and out of position.
fn blind_3bet(s: &State) -> bool {
    let p = s.to_act as usize;
    p <= 1 && s.pf_role[p] == PF_NONE && !in_position(s, s.pf_agg) && eff_behind(s) > 5000
}

/// Open-limping is something others do. It is in the menu so it can be recognised and trained
/// against, but it is never part of our own strategy, except from the small blind.
pub fn phantom(s: &State, m: &Menu) -> Option<usize> {
    let first_in = s.street == 0 && s.raises == 0 && s.pf_limpers == 0 && s.n > 2 && s.to_act > 1;
    (first_in && m.n > 2).then(|| (0..m.n).find(|&i| m.abs[i] == Abs::Call).unwrap())
}

pub fn menu_sized(s: &State, second: bool) -> Menu {
    menu_by(s, second, RULES)
}

/// `second` asks for the other size where there are two: see [`second_size`].
pub fn menu_by(s: &State, second: bool, rules: u8) -> Menu {
    menu_near(s, second, rules, [1.0; 2])
}

/// The menu with the limits for offering a raise and a shove moved by these factors. They depend on
/// exact chips, so a real size a little off the trained one can change the options on offer.
pub fn menu_near(s: &State, second: bool, rules: u8, [far, shove]: [f32; 2]) -> Menu {
    let mut m = Menu { n: 0, abs: [Abs::Fold; MAX_ACTS], act: [Action::Fold; MAX_ACTS] };
    let call = s.to_call();
    if call > 0 {
        m.push(Abs::Fold, Action::Fold);
    }
    m.push(Abs::Call, Action::Call);
    if !s.can_raise() {
        return m;
    }
    let eff = eff_behind(s);
    let max = s.max_to();
    let raise = |m: &mut Menu, a: Abs, to: i32, commit: f32| {
        let to = to.max(s.cur_bet + s.min_raise);
        if to < max && (to as f32) < commit * far * eff as f32 {
            m.push(a, Action::RaiseTo(to));
        }
    };
    if s.street == 0 {
        let short = eff <= 2700;
        match s.raises {
            0 => {
                let l = s.pf_limpers as i32;
                let blind = s.to_act <= 1 && s.n > 2;
                let std = if short { 210 } else if blind { 300 } else { 250 };
                if second && !short {
                    raise(&mut m, Abs::Large, 420 + l * 120, 0.4);
                } else {
                    raise(&mut m, Abs::Small, std + l * if blind { 120 } else { 100 }, 0.4);
                }
            }
            1 => {
                let ip = in_position(s, s.pf_agg);
                let x = match (ip, eff <= 5000) {
                    (true, false) => 30,
                    (false, false) => 40,
                    (true, true) => 23,
                    (false, true) => 27,
                };
                let blind = rules >= 3 && blind_3bet(s);
                let to = |x: i32| s.cur_bet * (x + 9 * s.pf_callers as i32) / 10;
                if blind && second && s.pf_callers == 0 {
                    raise(&mut m, Abs::Large, to(40), 0.4);
                } else {
                    raise(&mut m, Abs::Small, to(if blind { 50 } else { x }), 0.4);
                }
            }
            r => {
                let x = if in_position(s, s.pf_agg) { 22 } else { 24 };
                if r <= 3 {
                    raise(&mut m, Abs::Small, s.cur_bet * (x + 7 * s.pf_callers as i32) / 10, 0.4);
                }
            }
        }
        // Shoving is only sensible when it is not wildly oversized.
        if eff as f32 <= s.cur_bet as f32 * 12.0 * shove && (s.raises > 0 || eff as f32 <= 1600.0 * shove) {
            m.push(Abs::AllIn, Action::RaiseTo(max));
        }
    } else {
        let pot = (s.pot() + call) as f32;
        let hu = s.live() == 2;
        let size = |f: f32| s.cur_bet + (pot * f) as i32;
        if s.raises == 0 {
            if hu {
                raise(&mut m, Abs::Small, size(if s.street == 1 { 0.33 } else { 0.5 }), 0.65);
                raise(&mut m, Abs::Large, size(if s.street == 1 { 0.75 } else { 1.0 }), 0.65);
            } else {
                raise(&mut m, Abs::Small, size(0.5), 0.65);
            }
        } else if s.raises < 3 {
            raise(&mut m, Abs::Small, size(0.75), 0.6);
        }
        let left = (eff - s.cur_bet) as f32;
        if left <= pot * shove * if hu { 2.3 } else { 1.3 } || m.act[m.n - 1] == Action::Call {
            m.push(Abs::AllIn, Action::RaiseTo(max));
        }
    }
    m
}

/// How much bigger the bet to answer is than the trained one it stands for, after a re-raise before
/// the flop. A 3-bet to 8 bb where 7.5 was trained is the same decision, but the next raise can just
/// miss the limit for a small one, and the entry without that option belongs to much bigger bets.
/// Exactly 1 along trained lines.
pub fn over_trained(s: &State, rules: u8) -> f32 {
    if s.street > 0 || !(2..=3).contains(&s.raises) {
        return 1.0;
    }
    // Times the bet before, for a raise with that many callers in between, closest to the real one.
    let snap = |times: f32, base: &[f32], each: f32, callers: std::ops::RangeInclusive<usize>| {
        let all = callers.flat_map(|k| base.iter().map(move |b| b + each * k as f32));
        times / all.min_by(|a, b| (times / a).ln().abs().total_cmp(&(times / b).ln().abs())).unwrap()
    };
    let deep = eff_behind(s) > 5000;
    let last = s.pf_ratio as f32 / 100.0;
    let before = s.cur_bet as f32 / last;
    // Who called the bet before the last raise, or an earlier one, from the chips they put in.
    let called = |least: f32, most: f32| {
        (0..s.n as usize).filter(|&q| s.pf_role[q] == PF_CALL && (least..most).contains(&(s.total[q] as f32 * 1.01))).count()
    };
    let three_bet = |times: f32, by: u8, callers: std::ops::RangeInclusive<usize>| {
        let base: &[f32] = match (by > s.pf_opener, deep) {
            (true, true) => &[3.0],
            (true, false) => &[2.3, 3.0],
            (false, _) if by <= 1 && rules >= 3 => if deep { &[4.0, 5.0] } else { &[2.7, 4.0, 5.0] },
            (false, true) => &[4.0],
            (false, false) => &[2.7, 4.0],
        };
        snap(times, base, 0.9, callers)
    };
    let open = s.pf_open_to as f32;
    let all = called(open, f32::MAX);
    // An open to 3 where 2.5 was trained makes every later bet that much bigger. A smaller one is left
    // alone: it never takes away an option.
    let first = match (s.pf_limpers, eff_behind(s) <= 2700, s.pf_open_to > 330) {
        (0, false, true) => open / 420.0,
        (0, false, false) => open / if s.pf_opener <= 1 && s.n > 2 { 300.0 } else { 250.0 },
        _ => 1.0,
    };
    let sized = first.max(1.0) * match s.raises {
        2 => {
            // Whoever has put in the full 3-bet may have called the open as well.
            let sure = called(open, s.cur_bet as f32);
            three_bet(last, s.pf_agg, sure..=all)
        }
        _ => {
            let sure = called(open, before);
            let base: &[f32] = if s.pf_agg > s.pf_prev_agg { &[2.2] } else { &[2.4] };
            let four = called(before, s.cur_bet as f32);
            three_bet(before / open, s.pf_prev_agg, sure..=all) * snap(last, base, 0.7, four..=all)
        }
    };
    if (sized - 1.0).abs() < 0.02 { 1.0 } else { sized }
}

fn class(x: f32, cuts: &[f32]) -> u64 {
    cuts.iter().take_while(|&&c| x > c).count() as u64
}

/// Seat label: 0 = SB, 1 = BB, then by distance from the button, 2 = UTG at a table of eight up to
/// 7 = BTN. Once the first seats fold, a big table is the same game as a smaller one, give or take
/// the cards that the folded hands hold, so both use the same entries: UTG at a table of six is
/// LJ at a table of eight. Heads-up the button is the small blind and the big blind has nobody else's
/// chips to win, hence labels of their own.
fn label(s: &State, q: u8, rules: u8) -> u64 {
    match (s.n, q) {
        (_, NONE) => 15,
        (2, 0) => if rules < 3 { 1 } else { 9 },
        (2, _) => 8,
        (_, 0 | 1) => q as u64,
        (n, q) => (q + 8).saturating_sub(n).max(2) as u64,
    }
}

pub fn key(s: &State, m: &Menu) -> u64 {
    key_by(s, m, RULES)
}

/// Players besides the one to act who still have to answer the last raise, at most seven.
pub fn answers(s: &State) -> usize {
    (0..s.n as usize).filter(|&q| s.is_live(q) && s.acted >> q & 1 == 0 && q != s.to_act as usize).count().min(7)
}

pub fn key_by(s: &State, m: &Menu, rules: u8) -> u64 {
    if rules < 2 {
        return old_key(s, m);
    }
    let label = |s, q| label(s, q, rules);
    let mut k = 1u64;
    let mut put = |v: u64, bits: u32| {
        debug_assert!(v < 1 << bits);
        k = k << bits | v;
    };
    let p = s.to_act as usize;
    let eff = eff_behind(s) as f32;
    put(s.street as u64, 2);
    put(m.bits(), 5);
    if s.street == 0 {
        put(label(s, s.to_act), 4);
        put(s.raises.min(4) as u64, 3);
        put(label(s, s.pf_opener), 4);
        put(label(s, s.pf_agg), 4);
        put(if s.raises >= 2 { label(s, s.pf_prev_agg) } else { 15 }, 4);
        put(s.pf_role[p] as u64, 2);
        put(s.pf_limpers.min(5) as u64, 3);
        put(s.pf_callers.min(4) as u64, 3);
        // Position on the last limper: a small blind limp and a button limp are different spots.
        put((s.raises == 0 && s.pf_limpers > 0 && in_position(s, s.pf_last_limper)) as u64, 1);
        // Seats still to respond behind us, beyond what position already implies.
        put(answers(s) as u64, 3);
        // Price: open size, then 3-bet+ size relative to the raise before it.
        put(if s.raises == 0 { 0 } else { (s.pf_open_to - 100 * s.pf_limpers as i32 > 330) as u64 }, 1);
        let wide = if s.raises == 2 && rules >= 3 { 450.0 } else { 600.0 };
        put(if s.raises < 2 { 0 } else { class(s.pf_ratio as f32, &[wide]) }, 1);
        put(class(eff, &[2700.0, 6500.0, 14000.0]), 2);
    } else {
        let call = s.to_call() as f32;
        // Leave out the part of a bet that we are too short to match.
        let pot = (s.pot() - (s.cur_bet - s.max_to()).max(0)) as f32;
        put((s.live() - 2).min(4) as u64, 3);
        // Position: opponents still to act behind us in seat order.
        let behind = (p + 1..s.n as usize).filter(|&q| s.can_act(q)).count();
        put(behind.min(3) as u64, 2);
        put(if call == 0.0 { 0 } else { 1 + class(call / (pot - call), &[0.42, 0.8, 1.3]) }, 3);
        put(s.raises.min(3) as u64, 2);
        let left = (eff - s.cur_bet as f32).max(0.0) / (pot + call);
        put(class(left, &[0.0, 0.6, 1.3, 2.5, 4.5, 8.0, 14.0]), 3);
        put(s.pf_raises.min(3) as u64, 2);
        put(if s.prev_agg == NONE { 0 } else { 1 + (s.prev_agg as usize != p) as u64 }, 2);
        put(if s.pf_agg == NONE { 0 } else { 1 + (s.pf_agg as usize != p) as u64 }, 2);
        if rules >= 4 {
            // Buckets know how good a hand is against any two cards, not that an ace-high flop hits a
            // 3-bettor and spoils a pair of queens. Only for two players in a 3-bet pot or bigger:
            // there ranges are strong enough for it to matter, and few enough lines to afford it.
            put(if s.pf_raises >= 2 && s.live() == 2 { s.high as u64 } else { 0 }, 3);
        }
        // Opener's range: UTG and UTG1, LJ and HJ, CO and BTN, small or big blind, heads-up button.
        let hu = s.n == 2 && rules >= 3;
        put(match label(s, s.pf_opener) { 15 if hu => 6, 9 => 7, 2 | 3 => 1, 4 | 5 => 2, 6 | 7 => 3, 0 | 1 => 4, 8 => 5, _ => 0 }, 3);
    }
    k
}

fn old_label(s: &State, q: u8) -> u64 {
    match (s.n, q) {
        (_, NONE) => 7,
        (2, 0) => 1,
        (2, _) => 6,
        (_, 0 | 1) => q as u64,
        (n, q) => (q + 6).saturating_sub(n).max(2) as u64,
    }
}

/// Keys of strategy files trained before tables of seven and eight were (`POKEYBP1`). Kept so that
/// such a file still means what it meant.
fn old_key(s: &State, m: &Menu) -> u64 {
    let mut k = 1u64;
    let mut put = |v: u64, bits: u32| {
        debug_assert!(v < 1 << bits);
        k = k << bits | v;
    };
    let p = s.to_act as usize;
    let eff = eff_behind(s) as f32;
    put(s.street as u64, 2);
    put(m.bits(), 5);
    if s.street == 0 {
        put(old_label(s, s.to_act), 3);
        put(s.raises.min(4) as u64, 3);
        put(old_label(s, s.pf_opener), 3);
        put(old_label(s, s.pf_agg), 3);
        put(if s.raises >= 2 { old_label(s, s.pf_prev_agg) } else { 7 }, 3);
        put(s.pf_role[p] as u64, 2);
        put(s.pf_limpers.min(2) as u64, 2);
        put(s.pf_callers.min(2) as u64, 2);
        // Position on the last limper: a small blind limp and a button limp are different spots.
        put((s.raises == 0 && s.pf_limpers > 0 && in_position(s, s.pf_last_limper)) as u64, 1);
        // Seats still to respond behind us, beyond what position already implies.
        let live = (0..s.n as usize).filter(|&q| s.is_live(q) && s.acted >> q & 1 == 0 && q != p).count();
        put(live.min(5) as u64, 3);
        // Price: open size, then 3-bet+ size relative to the raise before it.
        put(if s.raises == 0 { 0 } else { (s.pf_open_to - 100 * s.pf_limpers as i32 > 330) as u64 }, 1);
        put(if s.raises < 2 { 0 } else { class(s.pf_ratio as f32, &[600.0]) }, 1);
        put(class(eff, &[2700.0, 6500.0, 14000.0]), 2);
    } else {
        let call = s.to_call() as f32;
        // Leave out the part of a bet that we are too short to match.
        let pot = (s.pot() - (s.cur_bet - s.max_to()).max(0)) as f32;
        put((s.live() - 2).min(2) as u64, 2);
        // Position: opponents still to act behind us in seat order.
        let behind = (p + 1..s.n as usize).filter(|&q| s.can_act(q)).count();
        put(behind.min(2) as u64, 2);
        put(if call == 0.0 { 0 } else { 1 + class(call / (pot - call), &[0.42, 0.8, 1.3]) }, 3);
        put(s.raises.min(3) as u64, 2);
        let left = (eff - s.cur_bet as f32).max(0.0) / (pot + call);
        put(class(left, &[0.0, 0.6, 1.3, 2.5, 4.5, 8.0, 14.0]), 3);
        put(s.pf_raises.min(3) as u64, 2);
        put(if s.prev_agg == NONE { 0 } else { 1 + (s.prev_agg as usize != p) as u64 }, 2);
        put(if s.pf_agg == NONE { 0 } else { 1 + (s.pf_agg as usize != p) as u64 }, 2);
        // Opener's range: early, late or blind.
        put(match old_label(s, s.pf_opener) { 7 => 0, 2 | 3 => 1, 4 | 5 => 2, _ => 3 }, 2);
    }
    k
}

/// The menu entry closest to a real action, measured on a log scale for raise sizes.
pub fn nearest(s: &State, m: &Menu, a: Action) -> usize {
    match a {
        Action::Fold => (0..m.n).find(|&i| m.abs[i] == Abs::Fold).unwrap_or(0),
        Action::Call => (0..m.n).find(|&i| m.abs[i] == Abs::Call).unwrap(),
        Action::RaiseTo(x) => {
            let base = if s.street == 0 { 0.0 } else { (s.pot() + s.to_call()) as f32 * 0.5 - s.cur_bet as f32 };
            let f = |v: i32| (v as f32 + base).max(1.0).ln();
            let cap = eff_behind(s);
            (0..m.n)
                .filter_map(|i| match m.act[i] {
                    Action::RaiseTo(y) => Some((i, (f(x.min(cap)) - f(y.min(cap))).abs())),
                    _ => None,
                })
                .min_by(|a, b| a.1.total_cmp(&b.1))
                .map(|x| x.0)
                .unwrap_or_else(|| (0..m.n).find(|&i| m.abs[i] == Abs::Call).unwrap())
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::rng::Rng;
    use std::collections::HashMap;

    /// Trained sizes stand for themselves, and a size a little off for its neighbour.
    #[test]
    fn real_sizes_stand_for_trained_ones() {
        let mut r = Rng::new(8);
        let (mut all, mut off) = (0, 0);
        for i in 0..60_000 {
            let stack = [10000, 20000, 4000][i % 3];
            let mut s = State::new(&vec![stack; 2 + r.below(7)]);
            while !s.done && s.street == 0 {
                let m = menu_sized(&s, r.below(4) == 0);
                if s.raises >= 2 && s.cur_bet < stack {
                    all += 1;
                    off += (over_trained(&s, RULES) != 1.0) as usize;
                }
                s.apply(m.act[r.below(m.n)]);
            }
        }
        println!("{off} of {all}");
        assert!(off * 200 < all, "{off} of {all}");
        let mut s = State::new(&[10000; 6]);
        [Action::Fold, Action::Fold, Action::RaiseTo(250), Action::RaiseTo(900), Action::Fold, Action::Fold].iter().for_each(|&a| s.apply(a));
        assert!((over_trained(&s, RULES) - 1.2).abs() < 0.01);
        s.apply(Action::RaiseTo(2160));
        assert!((over_trained(&s, RULES) - 1.2).abs() < 0.01);
        // The same with an open to 3 and everything after it in proportion.
        let mut s = State::new(&[10000; 6]);
        [Action::Fold, Action::Fold, Action::RaiseTo(300), Action::RaiseTo(900), Action::Fold, Action::Fold].iter().for_each(|&a| s.apply(a));
        assert!((over_trained(&s, RULES) - 1.2).abs() < 0.01);
        s.apply(Action::RaiseTo(2160));
        assert!((over_trained(&s, RULES) - 1.2).abs() < 0.01);
    }

    /// Every menu action is legal, and the key always determines the menu's shape.
    #[test]
    fn menus_are_legal_and_keys_consistent() {
        let mut r = Rng::new(3);
        let mut seen: HashMap<u64, u64> = HashMap::new();
        for it in 0..300_000 {
            let n = 2 + r.below(8);
            let mut s = State::new(&vec![[10000, 4000, 2000, 20000][it % 4]; n]);
            while !s.done {
                let m = menu_sized(&s, it % 3 == 0);
                assert!(m.n >= 1);
                for &a in &m.act[..m.n] {
                    assert_eq!(s.legalize(a), a, "{s:?}");
                }
                assert_eq!(*seen.entry(key(&s, &m)).or_insert(m.bits()), m.bits());
                for i in 0..m.n {
                    assert_eq!(nearest(&s, &m, m.act[i]), i);
                }
                s.apply(m.act[r.below(m.n)]);
            }
        }
        println!("{} public keys", seen.len());
        assert!(seen.len() < 800_000);
    }

    fn after(n: usize, acts: &[Action]) -> u64 {
        let mut s = State::new(&vec![10000; n]);
        acts.iter().for_each(|&a| s.apply(a));
        key(&s, &menu(&s))
    }

    /// Folds from the first seats turn a big table into a smaller one.
    #[test]
    fn short_tables_share_keys_with_folded_big_ones() {
        use Action::*;
        let lines: [&[Action]; 4] = [&[], &[RaiseTo(250)], &[RaiseTo(250), RaiseTo(800)], &[Call, RaiseTo(350)]];
        for n in 3..8 {
            for l in lines {
                let mut big = vec![Fold; 8 - n];
                big.extend(l);
                assert_eq!(after(n, l), after(8, &big), "{n} players after {l:?}");
            }
        }
        // Heads-up the order of the blinds differs, so nothing is shared.
        assert_ne!(after(2, &[]), after(3, &[Fold]));
        assert_ne!(after(2, &[RaiseTo(250)]), after(3, &[Fold, RaiseTo(250)]));
    }

    /// A 3-bet to 10 and one to 12.5 are different spots for the opener, and real sizes go to the closer.
    #[test]
    fn two_blind_3bets() {
        use Action::*;
        let open = [Fold, Fold, Fold, RaiseTo(250), Fold];
        let reply = |x: i32| {
            let mut l = open.to_vec();
            l.push(RaiseTo(x));
            after(6, &l)
        };
        assert_ne!(reply(1000), reply(1250));
        assert_eq!((reply(950), reply(1350)), (reply(1000), reply(1250)));
        let mut s = State::new(&[10000; 6]);
        open.iter().for_each(|&a| s.apply(a));
        assert_eq!(menu_sized(&s, false).act[2], RaiseTo(1250));
        assert_eq!(menu_sized(&s, true).act[2], RaiseTo(1000));
        assert!(second_size(&s, 1100, RULES) && !second_size(&s, 1150, RULES) && !second_size(&s, 1000, 2));
        // In position the usual 3 times stays.
        let mut s = State::new(&[10000; 6]);
        s.apply(RaiseTo(250));
        assert_eq!((menu_sized(&s, false).act[2], menu_sized(&s, true).act[2]), (RaiseTo(750), RaiseTo(750)));
    }

    /// Two players in a 3-bet pot know the high card of the flop; in smaller pots it changes nothing.
    #[test]
    fn high_card_counts_in_3bet_pots() {
        use Action::*;
        let on = |acts: &[Action], board: &str, rules: u8| {
            let mut s = State::new(&[10000; 6]);
            s.see(&crate::cards::parse_cards(board).unwrap());
            acts.iter().for_each(|&a| s.apply(a));
            assert_eq!(s.street, 1);
            key_by(&s, &menu(&s), rules)
        };
        let big = [Fold, Fold, Fold, RaiseTo(250), Fold, RaiseTo(1250), Call];
        let small = [Fold, Fold, Fold, RaiseTo(250), Fold, Call];
        assert_ne!(on(&big, "Ah7c2d", 4), on(&big, "Kh7c2d", 4));
        assert_eq!(on(&big, "Ah7c2d", 4), on(&big, "Ac9c3d2s", 4));
        assert_eq!(on(&big, "Ah7c2d", 3), on(&big, "Kh7c2d", 3));
        assert_eq!(on(&small, "Ah7c2d", 4), on(&small, "Kh7c2d", 4));
    }

    /// Heads-up shares no entry with bigger tables, on any street. The big blind used to share its
    /// reply to a limp with the one at a full table, where limpers are stronger.
    #[test]
    fn heads_up_shares_nothing() {
        let mut r = Rng::new(5);
        let mut seen: HashMap<u64, bool> = HashMap::new();
        for it in 0..300_000 {
            let n = if it % 2 == 0 { 2 } else { 3 + r.below(6) };
            let mut s = State::new(&vec![[10000, 4000, 2000, 20000][it / 2 % 4]; n]);
            while !s.done {
                let m = menu_sized(&s, it % 3 == 0);
                assert_eq!(*seen.entry(key(&s, &m)).or_insert(n == 2), n == 2, "{s:?}");
                s.apply(m.act[r.below(m.n)]);
            }
        }
    }

    /// What matters at a full table is told apart.
    #[test]
    fn full_table_keys_differ() {
        use Action::*;
        let mut keys = vec![];
        for early in 0..7 {
            keys.push(after(8, &vec![Fold; early])); // first in from every seat
        }
        for early in 0..6 {
            let mut l = vec![Fold; early];
            l.push(RaiseTo(250));
            keys.push(after(8, &l)); // facing an open from every seat
        }
        for c in 1..=4 {
            let mut l = vec![RaiseTo(250)];
            l.extend(vec![Call; c]);
            l.extend(vec![Fold; 6 - c]);
            keys.push(after(8, &l)); // big blind, with one to four callers
        }
        for c in 1..=5 {
            let mut l = vec![Call; c];
            l.extend(vec![Fold; 5 - c]);
            keys.push(after(8, &l)); // button, behind one to five limpers
        }
        for c in 2..=6 {
            let mut l = vec![Fold; 7 - c];
            l.extend(vec![Call; c + 1]);
            keys.push(after(8, &l)); // limped flops with three to seven in
        }
        let mut k = keys.clone();
        k.sort_unstable();
        k.dedup();
        assert_eq!(k.len(), keys.len() - 1, "only six and seven players on a flop may share");
    }
}
