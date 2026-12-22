//! Bot-versus-bot matches, with simple models of the players found at micro and low stakes.

use crate::abstraction::eff_behind;
use crate::bot::*;
use crate::buckets::{Buckets, K};
use crate::cards::*;
use crate::eval::{bit, eval, mask};
use crate::game::*;
use crate::rng::Rng;
use rayon::prelude::*;

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Kind {
    /// The bot with live solving / from the blueprint alone.
    Search,
    Blueprint,
    /// Loose passive: limps and calls far too much, raises only big hands.
    Station,
    /// Plays few hands and only continues with strong ones.
    Nit,
    /// Loose and very aggressive.
    Maniac,
    /// Sensible tight-aggressive regular.
    Tag,
}

impl Kind {
    pub fn parse(s: &str) -> Result<Kind, String> {
        Ok(match s {
            "search" => Kind::Search,
            "blueprint" => Kind::Blueprint,
            "station" => Kind::Station,
            "nit" => Kind::Nit,
            "maniac" => Kind::Maniac,
            "tag" => Kind::Tag,
            _ => return Err(format!("unknown player '{s}' (search, blueprint, station, nit, maniac, tag)")),
        })
    }
}

/// Rough percentile of a preflop hand (1 = best), by a Chen-style score.
fn preflop_pct() -> [f32; 169] {
    let score = |cl: usize| {
        let (hi, lo) = ((cl / 13).max(cl % 13), (cl / 13).min(cl % 13));
        let v = |r: usize| [10.0, 8.0, 7.0, 6.0].get(12 - r).copied().unwrap_or((r + 2) as f32 / 2.0);
        if hi == lo {
            return (v(hi) * 2.0f32).max(5.0) + hi as f32 * 0.01;
        }
        let gap = hi - lo - 1;
        let suited = cl / 13 > cl % 13;
        v(hi) + if suited { 2.0 } else { 0.0 } - [0.0, 1.0, 2.0, 4.0, 5.0][gap.min(4)]
            + if gap <= 1 && hi < 10 { 1.0 } else { 0.0 }
            + lo as f32 * 0.08
    };
    let mut o: Vec<usize> = (0..169).collect();
    o.sort_by(|&a, &b| score(a).total_cmp(&score(b)));
    let mut out = [0.0; 169];
    let mut n = 0;
    for c in o {
        n += class_combos(c);
        out[c] = n as f32 / NC as f32;
    }
    out
}

pub struct Style {
    pct: [f32; 169],
}

impl Style {
    fn act(&self, k: Kind, s: &State, bk: &Buckets, board: &[Card], c: [Card; 2], r: &mut Rng) -> Action {
        let u = r.f32();
        let call = s.to_call();
        let pot = s.pot() as f32;
        let bet = |f: f32| Action::RaiseTo(s.cur_bet + ((pot + call as f32) * f) as i32);
        if s.street == 0 {
            let h = self.pct[CLASS[combo(c[0], c[1])] as usize];
            let late = (s.to_act as usize + 2 >= s.n as usize) as u32 as f32;
            // (enter, raise first in, 3-bet, continue against a raise, continue against a 3-bet)
            let (enter, rfi, tb, cont, cont3) = match k {
                Kind::Station => (0.55, 0.07, 0.025, 0.42, 0.12),
                Kind::Nit => (0.13, 0.12 + 0.05 * late, 0.025, 0.07, 0.03),
                Kind::Maniac => (0.60, 0.45, 0.16, 0.40, 0.18),
                _ => (0.18 + 0.2 * late, 0.18 + 0.2 * late, 0.06, 0.15, 0.05),
            };
            let deep = call as f32 > 0.35 * s.stack[s.to_act as usize] as f32;
            return match s.raises {
                0 if h > 1.0 - rfi => Action::RaiseTo(300 + 100 * s.pf_limpers as i32),
                0 if h > 1.0 - enter || call == 0 => Action::Call,
                1 if h > 1.0 - tb => Action::RaiseTo(s.cur_bet * 3 + 100),
                1 if h > 1.0 - cont && !deep => Action::Call,
                2.. if h > 0.985 => Action::RaiseTo(s.cur_bet * 5 / 2),
                2.. if h > 1.0 - cont3 * if deep { 0.5 } else { 1.0 } => Action::Call,
                _ => Action::Fold,
            };
        }
        // Strength relative to all hands on this board, discounted as the field and action grow.
        let q = bk.get(board, c[0], c[1]) as f32 / (K - 1) as f32;
        let q = q - 0.04 * (s.live() as f32 - 2.0);
        let price = call as f32 / (pot + call as f32);
        if call == 0 {
            let (value, bluff) = match k {
                Kind::Station => (0.88, 0.03),
                Kind::Nit => (0.82, 0.08),
                Kind::Maniac => (0.45, 0.5),
                _ => (0.70, if s.prev_agg == s.to_act { 0.4 } else { 0.12 }),
            };
            return if q > value || u < bluff { bet(if k == Kind::Maniac { 0.9 } else { 0.6 }) } else { Action::Call };
        }
        let heat = 0.08 * (s.raises as f32 - 1.0);
        let (raise, cont) = match k {
            Kind::Station => (0.96, 0.28 + 0.5 * price),
            Kind::Nit => (0.95, 0.58 + 0.9 * price),
            Kind::Maniac => (0.80, 0.25 + 0.7 * price),
            _ => (0.92, 0.42 + 0.9 * price),
        };
        if q > raise + heat * 0.3 || (k == Kind::Maniac && u < 0.12) {
            bet(0.9)
        } else if q > cont + heat {
            Action::Call
        } else {
            Action::Fold
        }
    }
}

pub struct Report {
    pub hands: usize,
    /// Per seat in the lineup: bb/100 and its standard error.
    pub rate: Vec<(f64, f64)>,
}

/// Play `deals` deals. Every deal is replayed once per seat rotation with the same cards, so luck
/// largely cancels out: each player gets every position and every hand once.
pub fn play(brain: &Brain, lineup: &[Kind], deals: usize, stack: i32, set: &Settings, seed: u64) -> Report {
    let n = lineup.len();
    let style = Style { pct: preflop_pct() };
    let search = lineup.contains(&Kind::Search);
    let one = |d: usize| -> Vec<f64> {
        let mut r = Rng::new(seed.wrapping_mul(0x5851F42D4C957F2D) ^ d as u64);
        let mut deck: Vec<u8> = (0..52).collect();
        r.partial_shuffle(&mut deck, 5 + 2 * n);
        let mut won = vec![0.0; n];
        for rot in 0..n {
            let who = |seat: usize| (seat + rot) % n;
            let net = hand(brain, &style, &deck, &(0..n).map(|s| lineup[who(s)]).collect::<Vec<_>>(), stack, set, &mut r);
            (0..n).for_each(|s| won[who(s)] += net[s] as f64 / BB as f64 / n as f64);
        }
        won
    };
    // Solves are already parallel inside; hands without solving are spread over the cores.
    let res: Vec<Vec<f64>> =
        if search { (0..deals).map(one).collect() } else { (0..deals).into_par_iter().map(one).collect() };
    let m = deals as f64;
    let rate = (0..n)
        .map(|p| {
            let mean = res.iter().map(|x| x[p]).sum::<f64>() / m;
            let var = res.iter().map(|x| (x[p] - mean).powi(2)).sum::<f64>() / (m - 1.0).max(1.0);
            (mean * 100.0, (var / m).sqrt() * 100.0)
        })
        .collect();
    Report { hands: deals * n, rate }
}

fn hand(brain: &Brain, style: &Style, deck: &[u8], kinds: &[Kind], stack: i32, set: &Settings, r: &mut Rng) -> [f32; MAXP] {
    let n = kinds.len();
    let stacks = vec![stack; n];
    let mut s = State::new(&stacks);
    let cards = |p: usize| [deck[5 + 2 * p], deck[6 + 2 * p]];
    let mut bots: Vec<Option<Bot>> = (0..n)
        .map(|p| {
            matches!(kinds[p], Kind::Search | Kind::Blueprint).then(|| {
                let set = Settings { search: kinds[p] == Kind::Search, ..set.clone() };
                let mut b = Bot::new(brain, set, r.next_u64());
                b.new_hand(&stacks, p, cards(p));
                b
            })
        })
        .collect();
    let mut shown = 0;
    while !s.done {
        let want = [0, 3, 4, 5][s.street as usize];
        if want > shown {
            bots.iter_mut().flatten().for_each(|b| b.on_board(&deck[shown..want]));
            shown = want;
        }
        let p = s.to_act as usize;
        let a = match &mut bots[p] {
            Some(b) => b.decide().action,
            None => style.act(kinds[p], &s, &brain.bk, &deck[..shown], cards(p), r),
        };
        let mut a = s.legalize(a);
        if let Action::RaiseTo(x) = a {
            // Nobody leaves a crumb behind.
            if x as f32 > 0.8 * eff_behind(&s) as f32 {
                a = Action::RaiseTo(s.max_to());
            }
        }
        s.apply(a);
        bots.iter_mut().enumerate().for_each(|(q, b)| {
            // Only follow the hand while still in it.
            if let Some(b) = b.as_mut().filter(|_| s.is_live(q) || q == p) {
                b.on_action(a);
            }
        });
    }
    let bd = mask(&deck[..5]);
    let st: Vec<u32> = (0..n).map(|p| eval(bd | bit(cards(p)[0]) | bit(cards(p)[1]))).collect();
    s.payoffs(&st, set.rake)
}
