//! No-limit hold'em betting state for 2-9 players. Chips are integers; one big blind is 100.
//!
//! Seats are numbered in postflop acting order. With 3+ players seat 0 is the small blind, seat 1
//! the big blind and the last seat the button. Heads-up, seat 0 is the big blind and seat 1 the
//! button, who posts the small blind and acts first preflop.

pub const MAXP: usize = 9;
pub const BB: i32 = 100;
pub const SB: i32 = 50;
pub const NONE: u8 = 255;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Action {
    Fold,
    /// Check, or call the current bet (all-in for less if short).
    Call,
    /// Bet or raise so that the total put in on this street is this many chips.
    RaiseTo(i32),
}

#[derive(Clone, Copy, Debug)]
pub struct Rake {
    pub pct: f32,
    pub cap: f32,
}

impl Rake {
    pub const NONE: Rake = Rake { pct: 0.0, cap: 0.0 };
    /// Typical of NL10-NL50 online: 5% capped at 4bb, no flop no drop.
    pub const MICRO: Rake = Rake { pct: 0.05, cap: 400.0 };
    #[inline]
    pub fn of(&self, pot: f32) -> f32 {
        (pot * self.pct).min(self.cap)
    }
}

/// Usual name of a seat. Early seats are named from UTG on, the others back from the button, so a
/// name means nearly the same at every table size.
pub fn position(n: usize, seat: usize) -> &'static str {
    match (n, seat) {
        (2, 0) => "BB",
        (_, 0) => "SB",
        (2, _) => "BTN",
        (_, 1) => "BB",
        (6.., 2) => "UTG",
        (8.., 3) => "UTG1",
        (9, 4) => "UTG2",
        _ => ["BTN", "CO", "HJ", "LJ"][n - 1 - seat],
    }
}

/// What a seat has done voluntarily preflop.
pub const PF_NONE: u8 = 0;
pub const PF_LIMP: u8 = 1;
pub const PF_CALL: u8 = 2;
pub const PF_RAISE: u8 = 3;

#[derive(Clone, Copy, Debug)]
pub struct State {
    pub n: u8,
    /// 0 preflop, 1 flop, 2 turn, 3 river.
    pub street: u8,
    pub to_act: u8,
    pub done: bool,
    /// Raises on this street (blinds do not count, an opening bet does).
    pub raises: u8,
    pub folded: u16,
    pub allin: u16,
    pub acted: u16,
    pub stack: [i32; MAXP],
    pub bet: [i32; MAXP],
    pub total: [i32; MAXP],
    pub cur_bet: i32,
    pub min_raise: i32,
    /// Last aggressor on this street / on the previous street.
    pub agg: u8,
    pub prev_agg: u8,
    // Preflop summary, used by the abstraction.
    pub pf_raises: u8,
    pub pf_opener: u8,
    pub pf_agg: u8,
    pub pf_prev_agg: u8,
    pub pf_role: [u8; MAXP],
    pub pf_limpers: u8,
    pub pf_last_limper: u8,
    pub pf_callers: u8,
    /// Size of the first raise, and of the latest one relative to the bet it raised (x100).
    pub pf_open_to: i32,
    pub pf_ratio: i32,
    /// Highest card of the flop, for the strategy to look at: 1 up to nine, 2 ten or jack, 3 queen,
    /// 4 king, 5 ace. 0 before the flop. The game itself deals no cards, so whoever does sets it.
    pub high: u8,
}

impl State {
    pub fn new(stacks: &[i32]) -> State {
        let n = stacks.len();
        assert!((2..=MAXP).contains(&n), "need 2-9 players");
        let mut s = State {
            n: n as u8,
            street: 0,
            to_act: if n == 2 { 1 } else { 2 },
            done: false,
            raises: 0,
            folded: 0,
            allin: 0,
            acted: 0,
            stack: [0; MAXP],
            bet: [0; MAXP],
            total: [0; MAXP],
            cur_bet: BB,
            min_raise: BB,
            agg: NONE,
            prev_agg: NONE,
            pf_raises: 0,
            pf_opener: NONE,
            pf_agg: NONE,
            pf_prev_agg: NONE,
            pf_role: [PF_NONE; MAXP],
            pf_limpers: 0,
            pf_last_limper: NONE,
            pf_callers: 0,
            pf_open_to: 0,
            pf_ratio: 0,
            high: 0,
        };
        s.stack[..n].copy_from_slice(stacks);
        assert!(stacks.iter().all(|&x| x > 0), "stacks must be positive");
        let (sb, bb) = if n == 2 { (1, 0) } else { (0, 1) };
        s.put(sb, SB);
        s.put(bb, BB);
        if s.allin >> s.to_act & 1 == 1 {
            s.advance(s.to_act as usize);
        }
        s
    }

    /// Tell the strategy what it may know of the board.
    pub fn see(&mut self, board: &[u8]) {
        self.high = board.iter().take(3).map(|c| c >> 2).max().map_or(0, |r| match r { 0..=7 => 1, 8 | 9 => 2, r => r - 7 });
    }

    #[inline]
    fn put(&mut self, p: usize, amt: i32) {
        let x = amt.min(self.stack[p]);
        self.stack[p] -= x;
        self.bet[p] += x;
        self.total[p] += x;
        if self.stack[p] == 0 {
            self.allin |= 1 << p;
        }
    }

    #[inline]
    pub fn pot(&self) -> i32 {
        self.total[..self.n as usize].iter().sum()
    }
    #[inline]
    pub fn live(&self) -> u32 {
        self.n as u32 - self.folded.count_ones()
    }
    #[inline]
    pub fn is_live(&self, p: usize) -> bool {
        self.folded >> p & 1 == 0
    }
    #[inline]
    pub fn can_act(&self, p: usize) -> bool {
        (self.folded | self.allin) >> p & 1 == 0
    }
    /// Chips the player to act must add to call (capped by their stack).
    #[inline]
    pub fn to_call(&self) -> i32 {
        let p = self.to_act as usize;
        (self.cur_bet - self.bet[p]).max(0).min(self.stack[p])
    }
    /// The most the player to act can raise to.
    #[inline]
    pub fn max_to(&self) -> i32 {
        let p = self.to_act as usize;
        self.bet[p] + self.stack[p]
    }
    #[inline]
    pub fn min_to(&self) -> i32 {
        (self.cur_bet + self.min_raise).min(self.max_to())
    }
    /// Whether a raise is possible: chips behind the call, somebody who could respond, and the
    /// betting still open to us (an all-in for less than a full raise does not reopen it).
    pub fn can_raise(&self) -> bool {
        let p = self.to_act as usize;
        self.acted >> p & 1 == 0 && self.max_to() > self.cur_bet && (0..self.n as usize).any(|q| q != p && self.can_act(q))
    }

    /// Force an action into something legal.
    pub fn legalize(&self, a: Action) -> Action {
        match a {
            Action::Fold if self.to_call() == 0 => Action::Call,
            Action::RaiseTo(_) if !self.can_raise() => Action::Call,
            Action::RaiseTo(x) => Action::RaiseTo(x.clamp(self.min_to(), self.max_to())),
            a => a,
        }
    }

    pub fn apply(&mut self, a: Action) {
        debug_assert!(!self.done);
        let p = self.to_act as usize;
        match a {
            Action::Fold => self.folded |= 1 << p,
            Action::Call => {
                if self.street == 0 && self.cur_bet > self.bet[p] {
                    if self.raises == 0 {
                        self.pf_limpers += 1;
                        self.pf_last_limper = p as u8;
                        self.pf_role[p] = PF_LIMP;
                    } else {
                        self.pf_callers += 1;
                        self.pf_role[p] = PF_CALL;
                    }
                }
                self.put(p, self.cur_bet - self.bet[p]);
            }
            Action::RaiseTo(to) => {
                debug_assert!(to > self.cur_bet && to <= self.max_to(), "illegal raise to {to}: {self:?}");
                if self.street == 0 {
                    if self.raises == 0 {
                        self.pf_opener = p as u8;
                        self.pf_open_to = to;
                    }
                    self.pf_ratio = to * 100 / self.cur_bet;
                    self.pf_prev_agg = self.pf_agg;
                    self.pf_agg = p as u8;
                    self.pf_role[p] = PF_RAISE;
                    self.pf_raises += 1;
                    self.pf_callers = 0;
                }
                let full = to - self.cur_bet >= self.min_raise || (self.raises == 0 && self.street > 0);
                self.min_raise = self.min_raise.max(to - self.cur_bet);
                self.put(p, to - self.bet[p]);
                self.cur_bet = to;
                self.raises += 1;
                self.agg = p as u8;
                if full {
                    self.acted = 0;
                }
            }
        }
        self.acted |= 1 << p;
        self.advance(p);
    }

    fn advance(&mut self, p: usize) {
        let n = self.n as usize;
        if self.live() == 1 {
            self.done = true;
            return;
        }
        for k in 1..=n {
            let q = (p + k) % n;
            if self.can_act(q) && (self.acted >> q & 1 == 0 || self.bet[q] < self.cur_bet) {
                // Nobody left to bet against and nothing to call: the betting is over.
                let others = (0..n).any(|r| r != q && self.can_act(r));
                if !others && self.bet[q] >= self.cur_bet.min(self.max_other_bet(q)) {
                    break;
                }
                self.to_act = q as u8;
                return;
            }
        }
        // Betting round complete.
        let can = (0..n).filter(|&q| self.can_act(q)).count();
        if self.street == 3 || can <= 1 {
            self.done = true;
            return;
        }
        self.street += 1;
        self.bet = [0; MAXP];
        self.cur_bet = 0;
        self.min_raise = BB;
        self.acted = 0;
        self.raises = 0;
        self.prev_agg = self.agg;
        self.agg = NONE;
        self.to_act = (0..n).find(|&q| self.can_act(q)).unwrap() as u8;
    }

    fn max_other_bet(&self, p: usize) -> i32 {
        (0..self.n as usize).filter(|&q| q != p && self.is_live(q)).map(|q| self.bet[q]).max().unwrap_or(0)
    }

    /// Net chips won by each player at the end of the hand. `strength` is only read for live
    /// players at a showdown. Handles side pots, uncalled bets, splits and rake.
    pub fn payoffs(&self, strength: &[u32], rake: Rake) -> [f32; MAXP] {
        debug_assert!(self.done);
        let n = self.n as usize;
        let mut out = [0f32; MAXP];
        for p in 0..n {
            out[p] = -self.total[p] as f32;
        }
        // Return the uncalled part of the biggest contribution.
        let mut contrib = self.total;
        let top = (0..n).max_by_key(|&p| contrib[p]).unwrap();
        let second = (0..n).filter(|&p| p != top).map(|p| contrib[p]).max().unwrap();
        out[top] += (contrib[top] - second) as f32;
        contrib[top] = second;
        let pot: i32 = contrib[..n].iter().sum();
        // No flop, no drop: a hand folded out preflop is not raked.
        let folded_out = self.live() == 1;
        let fee = if self.street == 0 && folded_out { 0.0 } else { rake.of(pot as f32) };
        let keep = 1.0 - fee / pot as f32;
        if folded_out {
            let w = (0..n).find(|&p| self.is_live(p)).unwrap();
            out[w] += pot as f32 * keep;
            return out;
        }
        let mut prev = 0;
        let mut carry = 0;
        while let Some(level) = contrib[..n].iter().copied().filter(|&c| c > prev).min() {
            let layer: i32 = contrib[..n].iter().map(|&c| c.min(level) - c.min(prev)).sum::<i32>() + carry;
            carry = 0;
            let mut best = 0;
            let mut winners = 0u16;
            for p in 0..n {
                if self.is_live(p) && contrib[p] >= level {
                    if winners == 0 || strength[p] > best {
                        best = strength[p];
                        winners = 1 << p;
                    } else if strength[p] == best {
                        winners |= 1 << p;
                    }
                }
            }
            if winners == 0 {
                // Dead money above every live stack goes to the players already in the pot below.
                carry = layer;
                let live_max = (0..n).filter(|&p| self.is_live(p)).map(|p| contrib[p]).max().unwrap();
                let b = (0..n).filter(|&p| self.is_live(p) && contrib[p] == live_max).map(|p| strength[p]).max().unwrap();
                let w: Vec<usize> =
                    (0..n).filter(|&p| self.is_live(p) && contrib[p] == live_max && strength[p] == b).collect();
                if contrib[..n].iter().all(|&c| c <= level) {
                    w.iter().for_each(|&p| out[p] += carry as f32 * keep / w.len() as f32);
                    return out;
                }
            } else {
                let share = layer as f32 * keep / winners.count_ones() as f32;
                for p in 0..n {
                    if winners >> p & 1 == 1 {
                        out[p] += share;
                    }
                }
            }
            prev = level;
        }
        out
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::rng::Rng;
    use Action::*;

    #[test]
    fn walk_and_simple_pot() {
        let mut s = State::new(&[10000; 6]);
        assert_eq!(s.to_act, 2);
        for _ in 0..5 {
            s.apply(Fold);
        }
        assert!(s.done);
        let p = s.payoffs(&[0; 9], Rake::MICRO);
        assert_eq!((p[0], p[1]), (-50.0, 50.0));

        let mut s = State::new(&[10000; 6]);
        (0..3).for_each(|_| s.apply(Fold)); // utg, hj, co
        s.apply(RaiseTo(250));
        s.apply(Fold);
        s.apply(Call);
        assert_eq!((s.street, s.to_act, s.pot()), (1, 1, 550));
        s.apply(Call);
        s.apply(RaiseTo(400));
        s.apply(Fold);
        let p = s.payoffs(&[0; 9], Rake { pct: 0.1, cap: 1e9 });
        assert_eq!(p[5], 550.0 * 0.9 - 250.0);
    }

    #[test]
    fn seat_names() {
        let names = |n: usize| (0..n).map(|q| position(n, q)).collect::<Vec<_>>().join(" ");
        assert_eq!(names(2), "BB BTN");
        assert_eq!(names(3), "SB BB BTN");
        assert_eq!(names(5), "SB BB HJ CO BTN");
        assert_eq!(names(6), "SB BB UTG HJ CO BTN");
        assert_eq!(names(7), "SB BB UTG LJ HJ CO BTN");
        assert_eq!(names(8), "SB BB UTG UTG1 LJ HJ CO BTN");
        assert_eq!(names(9), "SB BB UTG UTG1 UTG2 LJ HJ CO BTN");
    }

    #[test]
    fn heads_up_order() {
        let mut s = State::new(&[10000, 10000]);
        assert_eq!((s.to_act, s.bet[1], s.bet[0]), (1, 50, 100));
        s.apply(Call);
        assert_eq!(s.to_act, 0); // big blind has the option
        s.apply(Call);
        assert_eq!((s.street, s.to_act), (1, 0));
    }

    #[test]
    fn short_all_in_does_not_reopen() {
        let mut s = State::new(&[10000, 10000, 700]);
        s.apply(RaiseTo(200)); // button
        s.apply(RaiseTo(500)); // small blind: a full raise of 300
        s.apply(Call);
        s.apply(RaiseTo(700)); // button all-in, only 200 more
        assert_eq!((s.to_act, s.can_raise()), (0, false));
        assert_eq!(s.legalize(RaiseTo(3000)), Call);
        s.apply(Call);
        assert!(!s.can_raise());
    }

    #[test]
    fn side_pots() {
        let mut s = State::new(&[1000, 2000, 3000]);
        s.apply(RaiseTo(3000));
        s.apply(Call);
        s.apply(Call);
        assert!(s.done);
        // Short stack best, middle second: main pot 3000, side pot 2000, 1000 returned.
        let p = s.payoffs(&[3, 2, 1], Rake::NONE);
        assert_eq!(&p[..3], &[2000.0, 0.0, -2000.0]);
        let p = s.payoffs(&[2, 2, 1], Rake::NONE);
        assert_eq!(&p[..3], &[500.0, 1500.0, -2000.0]);
    }

    /// Random legal play always ends, conserves chips and never goes negative.
    #[test]
    fn fuzz_conservation() {
        let mut r = Rng::new(7);
        for _ in 0..300_000 {
            let n = 2 + r.below(8);
            let stacks: Vec<i32> = (0..n)
                .map(|_| {
                    let hi = if r.below(2) == 0 { 300 } else { 20000 };
                    1 + r.below(hi) as i32
                })
                .collect();
            let mut s = State::new(&stacks);
            let mut steps = 0;
            while !s.done {
                assert!(s.can_act(s.to_act as usize));
                let a = match r.below(6) {
                    0 => Fold,
                    1..=3 => Call,
                    _ => RaiseTo(s.min_to() + r.below(1 + (s.max_to() - s.min_to()).max(0) as usize / 4) as i32),
                };
                s.apply(s.legalize(a));
                steps += 1;
                assert!(steps < 500);
            }
            let st: Vec<u32> = (0..n).map(|_| r.below(4) as u32).collect();
            let p = s.payoffs(&st, Rake::NONE);
            let sum: f32 = p[..n].iter().sum();
            assert!(sum.abs() < 0.5, "sum {sum} {p:?} {s:?}");
            for i in 0..n {
                assert!(p[i] >= -(stacks[i] as f32) - 0.01);
                assert_eq!(s.stack[i] + s.total[i], stacks[i]);
            }
        }
    }
}
