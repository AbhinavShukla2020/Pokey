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
    /// A big (4bb+) open preflop; the large bet postflop.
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

/// The bot's own options.
pub fn menu(s: &State) -> Menu {
    menu_sized(s, false)
}

/// The options that contain a real action. Big opens belong to a separately trained line, so that
/// an opponent's 4bb open is read as a sensible opening range rather than as a mistake.
pub fn menu_for(s: &State, a: Action) -> Menu {
    menu_sized(s, matches!(a, Action::RaiseTo(x) if is_big_open(s, x)))
}

fn is_big_open(s: &State, to: i32) -> bool {
    s.street == 0 && s.raises == 0 && to - 100 * s.pf_limpers as i32 > 330
}

/// Open-limping is something others do. It is in the menu so it can be recognised and trained
/// against, but it is never part of our own strategy, except from the small blind.
pub fn phantom(s: &State, m: &Menu) -> Option<usize> {
    let first_in = s.street == 0 && s.raises == 0 && s.pf_limpers == 0 && s.n > 2 && s.to_act > 1;
    (first_in && m.n > 2).then(|| (0..m.n).find(|&i| m.abs[i] == Abs::Call).unwrap())
}

pub fn menu_sized(s: &State, big_open: bool) -> Menu {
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
        if to < max && (to as f32) < commit * eff as f32 {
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
                if big_open && !short {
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
                raise(&mut m, Abs::Small, s.cur_bet * (x + 9 * s.pf_callers as i32) / 10, 0.4);
            }
            r => {
                let x = if in_position(s, s.pf_agg) { 22 } else { 24 };
                if r <= 3 {
                    raise(&mut m, Abs::Small, s.cur_bet * (x + 7 * s.pf_callers as i32) / 10, 0.4);
                }
            }
        }
        // Shoving is only sensible when it is not wildly oversized.
        if eff <= s.cur_bet * 12 && (s.raises > 0 || eff <= 1600) {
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
        if left <= pot * if hu { 2.3 } else { 1.3 } || m.act[m.n - 1] == Action::Call {
            m.push(Abs::AllIn, Action::RaiseTo(max));
        }
    }
    m
}

fn class(x: f32, cuts: &[f32]) -> u64 {
    cuts.iter().take_while(|&&c| x > c).count() as u64
}

/// Seat label: 0 = SB, 1 = BB, then by distance from the button, 2 = UTG at a table of eight up to
/// 7 = BTN. Once the first seats fold, a big table is the same game as a smaller one, give or take
/// the cards that the folded hands hold, so both use the same entries: UTG at a table of six is
/// LJ at a table of eight. Heads-up the button is the small blind, hence a label of its own.
fn label(s: &State, q: u8) -> u64 {
    match (s.n, q) {
        (_, NONE) => 15,
        (2, 0) => 1,
        (2, _) => 8,
        (_, 0 | 1) => q as u64,
        (n, q) => (q + 8).saturating_sub(n).max(2) as u64,
    }
}

pub fn key(s: &State, m: &Menu) -> u64 {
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
        let live = (0..s.n as usize).filter(|&q| s.is_live(q) && s.acted >> q & 1 == 0 && q != p).count();
        put(live.min(7) as u64, 3);
        // Price: open size, then 3-bet+ size relative to the raise before it.
        put(if s.raises == 0 { 0 } else { (s.pf_open_to - 100 * s.pf_limpers as i32 > 330) as u64 }, 1);
        put(if s.raises < 2 { 0 } else { class(s.pf_ratio as f32, &[600.0]) }, 1);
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
        // Opener's range: UTG and UTG1, LJ and HJ, CO and BTN, small or big blind, heads-up button.
        put(match label(s, s.pf_opener) { 2 | 3 => 1, 4 | 5 => 2, 6 | 7 => 3, 0 | 1 => 4, 8 => 5, _ => 0 }, 3);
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
pub fn old_key(s: &State, m: &Menu) -> u64 {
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
