//! What every play is worth to one hand against each single hand of the other player, by the answer it gets. Reads a
//! solution and changes nothing in it.
//!
//! The tree is walked once for the hand. The other player keeps to the solution; the hand goes on in the best way against
//! all of their hands together, as [`Solver::prospects`] values a play, so the numbers here add up to its values. Going by one hand
//! only, a river costs next to nothing: every card that was solved for others too is walked again with the suits changed.

use super::*;
use crate::eval::eval;
use std::cell::RefCell;
use std::collections::HashMap;

/// What the other player answers to a play: how often each of their hands does, and the hand's net chips from the root then.
pub struct Reply {
    pub act: Act,
    pub often: Vec<f32>,
    pub worth: Vec<f32>,
}

pub struct Play {
    /// One for each answer, or none where the play is not answered on this street: then `worth` has the values.
    pub replies: Vec<Reply>,
    pub worth: Vec<f32>,
    /// Cards follow without an answer first.
    pub deals: bool,
    /// Share of the other player's hands whose play was not worked out further on: the hand's own range hardly goes there.
    pub loose: f32,
}

pub struct Against {
    pub player: usize,
    pub put: i32,
    /// The other player's hands that can be there, with their weights: (combo, weight). The lists above are in this order.
    pub foe: Vec<(usize, f32)>,
    /// None where the solution holds nothing.
    pub plays: Vec<Option<Play>>,
}

/// Where the walk is. `side`: the part of the pot the hand wins at a showdown, by the other player's hand.
struct At<'a> {
    s: usize,
    slot: usize,
    hand: usize,
    side: &'a [f32],
}

struct Walk<'a> {
    s: &'a Solver,
    p: usize,
    /// A play of less than this share of the range was not worked out by the other side.
    rare: f32,
    sides: RefCell<HashMap<(u8, usize), std::rc::Rc<Vec<f32>>>>,
}

fn has(h: &Hand, c: u8) -> bool {
    h.a == c || h.b == c
}

impl Walk<'_> {
    fn wins(&self, board: u64, hand: usize) -> Vec<f32> {
        let h = &self.s.hands[self.p][hand];
        let mine = eval(board | bit(h.a) | bit(h.b));
        self.s.hands[1 - self.p]
            .iter()
            .map(|o| {
                let x = bit(o.a) | bit(o.b);
                if x & (board | bit(h.a) | bit(h.b)) != 0 {
                    return 0.0;
                }
                match mine.cmp(&eval(board | x)) {
                    std::cmp::Ordering::Greater => 1.0,
                    std::cmp::Ordering::Equal => 0.5,
                    _ => 0.0,
                }
            })
            .collect()
    }

    /// Values against each of their hands after action `a`, and the weight of those whose play is not known.
    fn after(&self, n: &Node, a: usize, at: &At, me: &[f32], foe: &[f32]) -> Option<(Vec<f32>, f32)> {
        let s = self.s;
        let won = |put: &[i32; 2]| {
            let m = put[0].min(put[1]);
            let pot = (s.spot.pot + 2 * m) as f32;
            (pot - s.spot.rake.of(pot), -m as f32)
        };
        match &n.kids[a] {
            Kid::Fold(f, put) => {
                let (pot, paid) = won(put);
                Some((vec![if *f == self.p { -put[self.p] as f32 } else { pot + paid }; foe.len()], 0.0))
            }
            Kid::Show(put) => {
                let (pot, paid) = won(put);
                Some((at.side.iter().map(|x| x * pot + paid).collect(), 0.0))
            }
            Kid::Node(k) => self.worth(k, at, me, foe),
            Kid::Deal(k, _) => self.cards(k, at, me, foe),
        }
    }

    fn worth(&self, n: &Node, at: &At, me: &[f32], foe: &[f32]) -> Option<(Vec<f32>, f32)> {
        let s = self.s;
        let all: f32 = foe.iter().sum();
        if all <= 0.0 {
            return Some((vec![0.0; foe.len()], 0.0));
        }
        let sig = s.average(at.s, at.slot, n)?;
        if n.player == self.p {
            let total: f32 = me.iter().sum();
            let mut best: Option<(f32, Vec<f32>, f32)> = None;
            for (a, q) in sig.chunks_exact(me.len()).enumerate() {
                let on: Vec<f32> = me.iter().zip(q).map(|(x, y)| x * y).collect();
                let (v, mut loose) = self.after(n, a, at, &on, foe)?;
                let sum = v.iter().zip(foe).map(|(x, y)| (x * y) as f64).sum::<f64>() as f32;
                if best.as_ref().map_or(true, |b| sum > b.0) {
                    let seldom = !(on.iter().sum::<f32>() >= self.rare * total && total > 0.0);
                    if seldom && matches!(n.kids[a], Kid::Node(_) | Kid::Deal(..)) {
                        loose = all;
                    }
                    best = Some((sum, v, loose));
                }
            }
            return best.map(|b| (b.1, b.2));
        }
        let mut out = vec![0.0; foe.len()];
        let mut loose = self.unmet(me, foe);
        for (a, q) in sig.chunks_exact(foe.len()).enumerate() {
            let on: Vec<f32> = foe.iter().zip(q).map(|(x, y)| x * y).collect();
            let (v, l) = self.after(n, a, at, me, &on)?;
            loose += l;
            out.iter_mut().zip(q).zip(&v).for_each(|((o, q), v)| *o += q * v);
        }
        Some((out, loose.min(all)))
    }

    /// Weight of their hands that share a card with every hand the player's range has here: they never had to answer it.
    fn unmet(&self, me: &[f32], foe: &[f32]) -> f32 {
        let (s, q) = (self.s, 1 - self.p);
        let den = compat(&s.hands[q], &s.hands[self.p], &s.same[q], me);
        foe.iter().zip(den).filter(|x| x.1 <= 1e-6).map(|x| x.0).sum()
    }

    /// Over all river cards.
    fn cards(&self, k: &Node, at: &At, me: &[f32], foe: &[f32]) -> Option<(Vec<f32>, f32)> {
        let (s, p, q) = (self.s, self.p, 1 - self.p);
        let board = mask(&s.spot.board);
        let mut out = vec![0.0; foe.len()];
        let mut loose = 0.0;
        for (c, eq) in s.reps(at.s, at.slot) {
            for e in std::iter::once(None).chain(eq.iter().map(|&e| Some(e))) {
                // The card another suit stands for: everything is looked up with the suits changed.
                let to = |who: usize, i: usize| e.map_or(i, |e| s.perm[e][who][i] as usize);
                let hand = to(p, at.hand);
                if has(&s.hands[p][hand], c) {
                    continue;
                }
                let turn = |who: usize, from: &[f32]| -> Vec<f32> {
                    (0..from.len()).map(|i| if has(&s.hands[who][i], c) { 0.0 } else { from[to(who, i)] }).collect()
                };
                let side = self.sides.borrow_mut().entry((c, hand)).or_insert_with(|| self.wins(board | bit(c), hand).into()).clone();
                let there = At { s: at.s + 1, slot: c as usize, hand, side: &side };
                let (v, l) = self.worth(k, &there, &turn(p, me), &turn(q, foe))?;
                loose += l;
                for i in 0..foe.len() {
                    let j = to(q, i);
                    if !has(&s.hands[q][j], c) {
                        out[i] += v[j];
                    }
                }
            }
        }
        // Neither player's two cards can come.
        let left = (52 - s.spot.board.len() - 4) as f32;
        out.iter_mut().for_each(|x| *x /= left);
        Some((out, loose / left))
    }
}

impl Solver {
    /// See [`Against`]. For a decision on the street the solve began with, turn or river; None elsewhere, for a hand that is not in the
    /// range the solve was given, and once an opponent was modelled.
    pub fn against(&self, path: &[usize], combo: usize, rare: f32) -> Option<Against> {
        if self.street < 2 || self.foe.is_some() {
            return None;
        }
        let mut reach = [0, 1].map(|p: usize| self.hands[p].iter().map(|h| h.w).collect::<Vec<f32>>());
        let mut n = &self.root;
        for &i in path {
            let sig = self.average(0, 0, n)?;
            let nh = self.hands[n.player].len();
            if i >= n.acts.len() {
                return None;
            }
            reach[n.player].iter_mut().zip(&sig[i * nh..]).for_each(|(r, s)| *r *= s);
            let Kid::Node(k) = &n.kids[i] else { return None };
            n = k;
        }
        let (p, q) = (n.player, 1 - n.player);
        let hand = self.hands[p].iter().position(|h| h.combo == combo)?;
        let [a, b] = [self.hands[p][hand].a, self.hands[p][hand].b];
        self.hands[q].iter().zip(&mut reach[q]).filter(|(h, _)| has(h, a) || has(h, b)).for_each(|(_, r)| *r = 0.0);
        let (me, foe) = (&reach[p], &reach[q]);
        let all: f32 = foe.iter().sum();
        if all <= 0.0 {
            return None;
        }
        let w = Walk { s: self, p, rare, sides: Default::default() };
        let board = mask(&self.spot.board);
        let side = if self.street == 3 {
            w.wins(board, hand)
        } else {
            // All-in on the turn: every river card counts the same.
            let mut sum = vec![0.0f32; foe.len()];
            for c in (0..52u8).filter(|&c| (board | bit(a) | bit(b)) & bit(c) == 0) {
                sum.iter_mut().zip(w.wins(board | bit(c), hand)).for_each(|(s, x)| *s += x);
            }
            sum.iter_mut().for_each(|x| *x /= 44.0);
            sum
        };
        let at = At { s: 0, slot: 0, hand, side: &side };
        let sig = self.average(0, 0, n)?;
        let keep: Vec<usize> = (0..foe.len()).filter(|&i| foe[i] > 0.0).collect();
        let pick = |v: &[f32]| keep.iter().map(|&i| v[i]).collect::<Vec<f32>>();
        let play = |a: usize| -> Option<Play> {
            let on: Vec<f32> = me.iter().zip(&sig[a * me.len()..]).map(|(x, y)| x * y).collect();
            let Kid::Node(k) = &n.kids[a] else {
                let (v, loose) = w.after(n, a, &at, &on, foe)?;
                return Some(Play { replies: vec![], worth: pick(&v), deals: matches!(n.kids[a], Kid::Deal(..)), loose: loose / all });
            };
            let theirs = self.average(0, 0, k)?;
            let mut loose = w.unmet(&on, foe);
            let mut replies = vec![];
            for (b, often) in theirs.chunks_exact(foe.len()).enumerate() {
                let left: Vec<f32> = foe.iter().zip(often).map(|(x, y)| x * y).collect();
                let (v, l) = w.after(k, b, &at, &on, &left)?;
                loose += l;
                replies.push(Reply { act: k.acts[b], often: pick(often), worth: pick(&v) });
            }
            Some(Play { replies, worth: vec![], deals: false, loose: (loose / all).min(1.0) })
        };
        let plays = (0..n.acts.len()).map(play).collect();
        Some(Against { player: p, put: n.put[p], foe: keep.iter().map(|&i| (self.hands[q][i].combo, foe[i])).collect(), plays })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Whatever a play is worth to a hand is the sum of what it is worth against each of theirs. Boards with suits that are alike count: there
    /// most rivers are looked up in others.
    #[test]
    fn adds_up_to_the_value_of_a_play() {
        for (board, stacks) in [("Th9h4c2d", 1500), ("Th9h4h2h", 900), ("QsTd5s8s", 4000), ("AcKc7d2d", 2500), ("Th9h4c2dKs", 2000)] {
            let spot = Spot {
                board: parse_cards(board).unwrap(),
                pot: 600,
                stacks: [stacks; 2],
                bets: [0; 2],
                to_act: 0,
                raises: 0,
                ranges: [parse_range("22+,A8s+,KTs+,QJs,87s,AQo").unwrap(), parse_range("55+,ATs+,KQs,JTs,98s,AJo+").unwrap()],
                rake: Rake::MICRO,
            };
            let mut s = Solver::new(spot, &Sizes::default(), &[]).unwrap();
            s.solve(120, Duration::from_secs(60), 0.0);
            let mut n = 0;
            for path in [vec![], vec![0], vec![1], vec![0, 1]] {
                let steps: Vec<Step> = path.iter().map(|&i| Step::Act(i)).collect();
                let pr = s.prospects(&steps).unwrap();
                for h in pr.hands.iter().step_by(7) {
                    let x = s.against(&path, h.combo, 0.05).unwrap();
                    let all: f32 = x.foe.iter().map(|f| f.1).sum();
                    for (a, y) in x.plays.iter().enumerate() {
                        let y = y.as_ref().unwrap();
                        let sum: f32 = if y.replies.is_empty() {
                            x.foe.iter().zip(&y.worth).map(|(f, v)| f.1 * v).sum()
                        } else {
                            y.replies.iter().map(|r| x.foe.iter().zip(r.often.iter().zip(&r.worth)).map(|(f, (q, v))| f.1 * q * v).sum::<f32>()).sum()
                        };
                        assert!((sum / all - h.values[a]).abs() < 1.0, "{board} {path:?} {} {a}: {} for {}", h.combo, sum / all, h.values[a]);
                        n += 1;
                    }
                }
            }
            assert!(n > 40, "{n}");
        }
    }
}
