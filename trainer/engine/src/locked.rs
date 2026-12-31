//! What to do on a river against a player who does one thing differently from the solution, always.
//!
//! The river is solved. Then every decision of the other player is written down as a fixed play (below), and the best answer to exactly that play is worked out by walking the tree
//! once: every hand against every hand, no rounds, no model of what they might do instead. So it is only as good as the assumption, and it is an answer to this player alone.
//!
//! How the fixed play is made. A hand's strength is what it is worth at showdown. `share` is between 0 and 1; 0 is the solution itself.
//! * [`How::Folds`]: wherever they face a bet or raise, that share of their calls is folded instead, the weakest hands first. Raises stay.
//! * [`How::Calls`]: there, that share of their folds is called instead, the strongest hands first. Raises stay.
//! * [`How::Bluffs`]: a bluff is a bet or raise with a hand that beats less than half of what goes on against it in the solution. Each is made that much less often.
//! * [`How::Strong`]: at every decision that share of their bets and raises is not made, the weakest hands first.
//!
//! A bet that is not made is a check. A raise that is not made becomes whatever else the hand does in the solution, and where it always raises, the better of call and fold.
//! A hand that now gets to a decision where the solution (nearly) never has it plays there what is best against the solution. Nobody's play is known for it, and the averages of a solve
//! say nothing about such hands.
use pokey_bot::cards::*;
use pokey_bot::eval::{bit, eval, mask};
use pokey_bot::solver::{Act, Kid, Node, Solver};
use std::collections::HashMap;

#[derive(Clone, Copy, PartialEq, Debug)]
pub enum How {
    Folds,
    Calls,
    Bluffs,
    Strong,
}

impl How {
    pub fn named(s: &str) -> Option<How> {
        Some(match s {
            "folds" => How::Folds,
            "calls" => How::Calls,
            "bluffs" => How::Bluffs,
            "strong" => How::Strong,
            _ => return None,
        })
    }
}

type Path = Vec<usize>;
/// By action, then hand.
type Play = Vec<Vec<f64>>;
pub type Plays = HashMap<Path, Play>;

/// A hand of ours that has under this share of its weight left in the solution is one that never gets there.
const NEVER: f64 = 0.02;
/// Our play is kept where it is worth within this share of the pot of the best one. Many plays of a solution are worth exactly the same; a switch between them would say nothing.
pub const SAME: f64 = 0.0025;

/// One player's side of a walk: what each hand earns, in chips from the root, times the weight of the hands it can meet.
#[derive(Default)]
pub struct Worth {
    /// With the solution's play all the way.
    pub solver: Vec<f64>,
    /// With the play that is shown: the solution's, but for hands that gain more than [`SAME`] by another one.
    pub now: Vec<f64>,
    /// With the best play for every hand.
    pub best: Vec<f64>,
}

/// What a decision looks like for the player who answers.
pub struct Seen {
    /// Weight of the other player's hands that each hand can meet here.
    pub meets: Vec<f64>,
    /// The play that is shown, and what each action is worth with it from there on, as in [`Worth`].
    pub now: Play,
    pub acts: Vec<Vec<f64>>,
    pub worth: Worth,
}

pub struct River<'a> {
    s: &'a Solver,
    pub hands: [Vec<(usize, f64)>; 2],
    rank: [Vec<u32>; 2],
    /// For each hand of player 0 against each of player 1: 0 cannot meet, 1 loses, 2 ties, 3 wins.
    meet: Vec<u8>,
    /// The solution.
    pub plays: Plays,
}

fn act_of(n: &Node, what: fn(&Act) -> bool) -> Option<usize> {
    n.acts.iter().position(what)
}
fn aggro(a: &Act) -> bool {
    matches!(a, Act::To(_))
}

impl<'a> River<'a> {
    /// None on any other street than the river.
    pub fn new(s: &'a Solver) -> Option<River<'a>> {
        if s.spot.board.len() != 5 {
            return None;
        }
        let hands = [0, 1].map(|p| s.hand_values(p).into_iter().map(|(c, w, _)| (c, w as f64)).collect::<Vec<_>>());
        let of = |c: usize| bit(COMBOS[c].0) | bit(COMBOS[c].1);
        let board = mask(&s.spot.board);
        let rank = [0, 1].map(|p: usize| hands[p].iter().map(|h| eval(board | of(h.0))).collect::<Vec<_>>());
        let mut meet = Vec::with_capacity(hands[0].len() * hands[1].len());
        for (i, a) in hands[0].iter().enumerate() {
            for (j, b) in hands[1].iter().enumerate() {
                meet.push(if of(a.0) & of(b.0) != 0 { 0 } else { 2 + (rank[0][i] > rank[1][j]) as u8 - (rank[0][i] < rank[1][j]) as u8 });
            }
        }
        let mut r = River { s, hands, rank, meet, plays: HashMap::new() };
        let mut paths = vec![];
        nodes(&s.root, &mut vec![], &mut |p, _| paths.push(p.to_vec()));
        for p in paths {
            let l = s.range_strategy(&p);
            let na = s.at(&p).acts.len();
            r.plays.insert(p, (0..na).map(|a| l.iter().map(|x| x.2[a] as f64).collect()).collect());
        }
        Some(r)
    }

    fn weights(&self, p: usize) -> Vec<f64> {
        self.hands[p].iter().map(|h| h.1).collect()
    }

    fn pot(&self) -> f64 {
        (self.s.spot.pot + self.s.spot.bets[0] + self.s.spot.bets[1]) as f64
    }

    /// For every hand of `p`: the weight of `other` that it beats, ties and loses to.
    pub fn split(&self, p: usize, other: &[f64]) -> Vec<[f64; 3]> {
        let n1 = self.hands[1].len();
        let mut out = vec![[0.0; 4]; self.hands[p].len()];
        for i in 0..self.hands[0].len() {
            let row = &self.meet[i * n1..][..n1];
            if p == 0 {
                for (m, x) in row.iter().zip(other) {
                    out[i][*m as usize] += x;
                }
            } else if other[i] > 0.0 {
                for (o, m) in out.iter_mut().zip(row) {
                    o[*m as usize] += other[i];
                }
            }
        }
        out.into_iter().map(|x| if p == 0 { [x[3], x[2], x[1]] } else { [x[1], x[2], x[3]] }).collect()
    }

    /// What `p` earns below `n` when the other player, who holds `other` there, plays `foe`. `seen` gets every decision of `p`.
    pub fn answer(&self, p: usize, foe: &Plays, n: &Node, at: &mut Path, other: &[f64], seen: &mut HashMap<Path, Seen>) -> Worth {
        let mut kids: Vec<Worth> = vec![];
        for (a, k) in n.kids.iter().enumerate() {
            let there: Vec<f64> = if n.player == p { other.to_vec() } else { other.iter().zip(&foe[at.as_slice()][a]).map(|(x, y)| x * y).collect() };
            kids.push(match k {
                Kid::Node(k) => {
                    at.push(a);
                    let w = self.answer(p, foe, k, at, &there, seen);
                    at.pop();
                    w
                }
                k => {
                    // Money that nobody matched comes back and is not raked.
                    let (put, folds) = match k {
                        Kid::Fold(f, put) => (put, Some(*f)),
                        Kid::Show(put) => (put, None),
                        _ => unreachable!("a river has no card to come"),
                    };
                    let m = put[0].min(put[1]);
                    let pot = (self.s.spot.pot + 2 * m) as f32;
                    let net = (pot - self.s.spot.rake.of(pot)) as f64;
                    let v: Vec<f64> = self.split(p, &there).iter().map(|[w, t, l]| match folds {
                        Some(f) if f == p => -(put[p] as f64) * (w + t + l),
                        Some(_) => (net - m as f64) * (w + t + l),
                        None => (w + t / 2.0) * net - m as f64 * (w + t + l),
                    }).collect();
                    Worth { solver: v.clone(), now: v.clone(), best: v }
                }
            });
        }
        let nh = self.hands[p].len();
        if n.player != p {
            let add = |f: fn(&Worth) -> &Vec<f64>| (0..nh).map(|i| kids.iter().map(|k| f(k)[i]).sum()).collect();
            return Worth { solver: add(|w| &w.solver), now: add(|w| &w.now), best: add(|w| &w.best) };
        }
        let play = &self.plays[at.as_slice()];
        let meets: Vec<f64> = self.split(p, other).iter().map(|x| x.iter().sum()).collect();
        let (mut out, mut now) = (Worth { solver: vec![0.0; nh], now: vec![0.0; nh], best: vec![0.0; nh] }, play.clone());
        for i in 0..nh {
            let top = |f: fn(&Worth) -> &Vec<f64>| kids.iter().enumerate().fold((0, f64::MIN), |t, (a, k)| if f(k)[i] > t.1 { (a, f(k)[i]) } else { t });
            let (a, most) = top(|w| &w.now);
            let kept: f64 = kids.iter().zip(play).map(|(k, s)| s[i] * k.now[i]).sum();
            let switch = most - kept > SAME * self.pot() * meets[i];
            if switch {
                now.iter_mut().enumerate().for_each(|(b, x)| x[i] = (a == b) as u8 as f64);
            }
            out.solver[i] = kids.iter().zip(play).map(|(k, s)| s[i] * k.solver[i]).sum();
            out.now[i] = if switch { most } else { kept };
            out.best[i] = top(|w| &w.best).1;
        }
        let acts = kids.into_iter().map(|k| k.now).collect();
        seen.insert(at.clone(), Seen { meets, now, acts, worth: Worth { solver: out.solver.clone(), now: out.now.clone(), best: out.best.clone() } });
        out
    }

    /// The whole river for `p` against `foe`: the average of each of the three, in chips from the root, and every decision of `p`.
    pub fn against(&self, p: usize, foe: &Plays) -> ([f64; 3], HashMap<Path, Seen>) {
        let mut seen = HashMap::new();
        let other = self.weights(1 - p);
        let w = self.answer(p, foe, &self.s.root, &mut vec![], &other, &mut seen);
        let met: f64 = self.split(p, &other).iter().zip(&self.hands[p]).map(|(x, h)| x.iter().sum::<f64>() * h.1).sum();
        ([&w.solver, &w.now, &w.best].map(|v| v.iter().zip(&self.hands[p]).map(|(v, h)| v * h.1).sum::<f64>() / met), seen)
    }

    /// What the play `ours` of `p` is worth against `foe`: by decision of `p`, for every hand, as in [`Worth`].
    pub fn holding(&self, p: usize, ours: &Plays, foe: &Plays) -> (f64, HashMap<Path, Seen>) {
        let r = River { s: self.s, hands: self.hands.clone(), rank: Default::default(), meet: self.meet.clone(), plays: ours.clone() };
        let ([x, ..], seen) = r.against(p, foe);
        (x, seen)
    }

    /// What is left of `p`'s hands after `at` when they play `plays`.
    pub fn reach(&self, p: usize, plays: &Plays, at: &[usize]) -> Vec<f64> {
        let mut r = self.weights(p);
        for (k, &a) in at.iter().enumerate() {
            if self.s.at(&at[..k]).player == p {
                r.iter_mut().zip(&plays[&at[..k]][a]).for_each(|(r, x)| *r *= x);
            }
        }
        r
    }

    /// The play of `foe` who strays from the solution in one way, see above.
    pub fn strays(&self, foe: usize, how: How, share: f64) -> Plays {
        let share = share.clamp(0.0, 1.0);
        let mut out = self.plays.clone();
        if share == 0.0 {
            return out;
        }
        let (_, best) = self.against(foe, &self.plays);
        let mut order: Vec<usize> = (0..self.hands[foe].len()).collect();
        order.sort_by_key(|&i| self.rank[foe][i]); // weakest first
        let full = self.weights(foe);
        let mut list = vec![];
        nodes(&self.s.root, &mut vec![], &mut |p, n| if n.player == foe { list.push(p.to_vec()) });
        for at in list {
            let n = self.s.at(&at);
            let mine = self.reach(foe, &self.plays, &at);
            let play = out.get_mut(&at).unwrap();
            let (fold, call) = (act_of(n, |a| *a == Act::Fold), act_of(n, |a| *a == Act::Call).unwrap());
            let bets: Vec<usize> = (0..n.acts.len()).filter(|&a| aggro(&n.acts[a])).collect();
            // By hand: how much of `from` is moved, when `share` of all of it is, in this order.
            let first = |from: &[f64], order: &mut dyn Iterator<Item = usize>| {
                let order: Vec<usize> = order.collect();
                let mut left = share * from.iter().zip(&mine).map(|(f, m)| f * m).sum::<f64>();
                let (mut gone, mut k) = (vec![0.0; from.len()], 0);
                while k < order.len() && left > 0.0 {
                    let same = order[k..].iter().take_while(|&&i| self.rank[foe][i] == self.rank[foe][order[k]]).count();
                    let group = &order[k..k + same]; // hands of one strength go together
                    let w: f64 = group.iter().map(|&i| from[i] * mine[i]).sum();
                    let part = if w > left { left / w } else { 1.0 };
                    group.iter().for_each(|&i| gone[i] = part);
                    left -= w * part;
                    k += same;
                }
                gone
            };
            // Bets and raises not made, by hand and action, as a share of them.
            let mut drop = |cut: &dyn Fn(usize, usize) -> f64| {
                for i in 0..mine.len() {
                    let gone: f64 = bets.iter().map(|&a| {
                        let x = play[a][i] * cut(a, i);
                        play[a][i] -= x;
                        x
                    }).sum();
                    if gone <= 0.0 {
                        continue;
                    }
                    let Some(f) = fold else {
                        play[call][i] += gone;
                        continue;
                    };
                    let rest = self.plays[&at][f][i] + self.plays[&at][call][i];
                    let calls = if rest > 0.01 { self.plays[&at][call][i] / rest } else { (best[&at].acts[call][i] > best[&at].acts[f][i]) as u8 as f64 };
                    play[call][i] += gone * calls;
                    play[f][i] += gone * (1.0 - calls);
                }
            };
            match (how, fold) {
                (How::Folds, Some(f)) | (How::Calls, Some(f)) => {
                    let (from, to) = if how == How::Folds { (call, f) } else { (f, call) };
                    let gone = if how == How::Folds { first(&play[from], &mut order.iter().copied()) } else { first(&play[from], &mut order.iter().rev().copied()) };
                    for (i, g) in gone.iter().enumerate() {
                        let x = play[from][i] * g;
                        play[from][i] -= x;
                        play[to][i] += x;
                    }
                }
                (How::Folds, None) | (How::Calls, None) => {}
                (How::Strong, _) => {
                    let all: Vec<f64> = (0..mine.len()).map(|i| bets.iter().map(|&a| self.plays[&at][a][i]).sum()).collect();
                    let gone = first(&all, &mut order.iter().copied());
                    drop(&|_, i| gone[i]);
                }
                (How::Bluffs, _) => {
                    let mut bluff = HashMap::new();
                    for &a in &bets {
                        let mut to = at.clone();
                        to.push(a);
                        let mut on = self.reach(1 - foe, &self.plays, &to);
                        if let Some(f) = act_of(self.s.at(&to), |a| *a == Act::Fold) {
                            on.iter_mut().zip(&self.plays[&to][f]).for_each(|(x, f)| *x *= 1.0 - f);
                        }
                        bluff.insert(a, self.split(foe, &on).iter().map(|[w, t, l]| w + t / 2.0 < 0.5 * (w + t + l) - 1e-9).collect::<Vec<_>>());
                    }
                    drop(&|a, i| if bluff[&a][i] { share } else { 0.0 });
                }
            }
            // Hands that the solution never has here.
            let now = &best[&at].now;
            let top = &best[&at].acts;
            for i in 0..mine.len() {
                if mine[i] < NEVER * full[i] {
                    let b = (0..now.len()).fold(0, |b, a| if top[a][i] > top[b][i] { a } else { b });
                    play.iter_mut().enumerate().for_each(|(a, x)| x[i] = (a == b) as u8 as f64);
                }
            }
        }
        out
    }
}

/// Every decision, parents first.
pub fn nodes<'n>(n: &'n Node, at: &mut Path, f: &mut dyn FnMut(&[usize], &'n Node)) {
    f(at, n);
    for (a, k) in n.kids.iter().enumerate() {
        if let Kid::Node(k) = k {
            at.push(a);
            nodes(k, at, f);
            at.pop();
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use pokey_bot::game::Rake;
    use pokey_bot::solver::{Sizes, Spot};
    use std::time::Duration;

    const LONG: Duration = Duration::from_secs(60);
    const ALL: [How; 4] = [How::Folds, How::Calls, How::Bluffs, How::Strong];

    fn spot(board: &str, a: &str, b: &str, rake: Rake) -> Spot {
        Spot { board: parse_cards(board).unwrap(), pot: 1000, stacks: [2500, 2200], bets: [0; 2], to_act: 0, raises: 0, ranges: [parse_range(a).unwrap(), parse_range(b).unwrap()], rake }
    }
    fn solved(sp: Spot) -> Solver {
        let mut s = Solver::new(sp, &Sizes { allin_spr: 1000.0, ..Default::default() }, &[]).unwrap();
        s.solve(4000, LONG, 0.0001);
        s
    }
    /// Three rivers: one with suits that are alike, one with a flush, one in the middle of a street with a bet out.
    fn rivers() -> Vec<Solver> {
        let (a, b) = ("22+,A2s+,K9s+,QTs+,J9s+,T8s+,97s+,87s,76s,65s,ATo+,KTo+,QJo", "33-TT,A2s-AJs,K8s+,Q9s+,J9s+,T8s+,98s,87s,76s,A9o-AJo,KTo+,QTo+,JTo");
        let mut mid = spot("Kh9s4c2d7s", a, b, Rake::MICRO);
        mid.bets = [600, 0];
        mid.to_act = 1;
        mid.raises = 1;
        mid.stacks = [1900, 2200];
        vec![solved(spot("Kh9s4c2d7s", a, b, Rake::MICRO)), solved(spot("Ah8h3h5cJd", a, b, Rake::NONE)), solved(mid)]
    }

    /// With the play unchanged, the walk finds what the solver itself finds: the same value, and what either player could still gain.
    #[test]
    fn unchanged_is_the_solution() {
        for s in rivers() {
            let r = River::new(&s).unwrap();
            let mut gain = 0.0;
            for p in 0..2 {
                for how in ALL {
                    assert_eq!(r.strays(1 - p, how, 0.0), r.plays);
                }
                let ([solver, now, best], _) = r.against(p, &r.plays);
                assert!((solver - s.ev(p) as f64).abs() < 0.02, "{solver} {}", s.ev(p));
                assert!(best >= now && now >= solver - 1e-9, "{solver} {now} {best}");
                gain += (best - solver) / 2.0;
            }
            let ex = s.exploitability() as f64;
            assert!((gain - ex).abs() < 0.02 && ex < 0.2, "{gain} {ex}");
        }
    }

    /// Against each fixed play: the value of the solution's play and of the best answer are those of the solver itself with the other player locked, a program of its own.
    #[test]
    fn the_best_answer_is_the_solvers_too() {
        for mut s in rivers() {
            for foe in 0..2 {
                for how in ALL {
                    for share in [0.25, 0.5, 1.0] {
                        let r = River::new(&s).unwrap();
                        let plays = r.strays(foe, how, share);
                        let ([solver, now, best], seen) = r.against(1 - foe, &plays);
                        assert!(best + 1e-9 >= now && now + 1e-9 >= solver, "{how:?} {share}: {solver} {now} {best}");
                        assert!(best - now < 3.0 * SAME * 1600.0, "{now} {best}");
                        for x in seen.values() {
                            (0..x.meets.len()).for_each(|i| assert!((x.now.iter().map(|a| a[i]).sum::<f64>() - 1.0).abs() < 1e-3));
                        }
                        let hands = r.hands[foe].clone();
                        let at: HashMap<usize, usize> = hands.iter().enumerate().map(|(i, h)| (h.0, i)).collect();
                        let mut list = vec![];
                        nodes(&s.root, &mut vec![], &mut |p, n| if n.player == foe { list.push(p.to_vec()) });
                        for p in &list {
                            let l = &plays[p];
                            (0..hands.len()).for_each(|i| assert!((l.iter().map(|a| a[i]).sum::<f64>() - 1.0).abs() < 1e-3 && l.iter().all(|a| a[i] > -1e-9)));
                            s.lock(p, |c, a| l[a][at[&c]] as f32);
                        }
                        let (ev, ex) = (s.ev(1 - foe) as f64, s.exploitability() as f64);
                        assert!((ev - solver).abs() < 0.03, "{how:?} {share}: {ev} {solver}");
                        assert!((ev + 2.0 * ex - best).abs() < 0.05, "{how:?} {share}: {} {best}", ev + 2.0 * ex);
                        unlock(&mut s);
                    }
                }
            }
        }
    }

    /// The solver has no way to take a lock off without forgetting its averages, so it is solved again.
    fn unlock(s: &mut Solver) {
        *s = solved_like(s);
    }
    fn solved_like(s: &Solver) -> Solver {
        let mut n = Solver::new(s.spot.clone(), &Sizes { allin_spr: 1000.0, ..Default::default() }, &[]).unwrap();
        n.solve(400, LONG, 0.002);
        n
    }

    /// The best play against one player, held against others: the value is the solver's own with both of them locked. It wins most against the player it was made for, less against half of the change,
    /// and nothing against the solution.
    #[test]
    fn a_play_held_against_others() {
        for mut s in rivers() {
            for foe in 0..2 {
                let r = River::new(&s).unwrap();
                let made = r.strays(foe, How::Folds, 0.5);
                let ([solver, now, _], seen) = r.against(1 - foe, &made);
                let ours: Plays = seen.into_iter().map(|(at, x)| (at, x.now)).collect();
                assert!((r.holding(1 - foe, &ours, &made).0 - now).abs() < 1e-6);
                let full = now - solver;
                let less = |plays: &Plays| r.holding(1 - foe, &ours, plays).0 - r.against(1 - foe, plays).0[0];
                let (half, none) = (less(&r.strays(foe, How::Folds, 0.25)), less(&r.plays));
                // The solution is only solved so far: what can still be won against it is twice its distance.
                assert!(none <= 2.0 * s.exploitability() as f64 + 0.05, "{none}");
                // On one of these rivers one player has no call left to fold: nothing changes, and all three are the same.
                if full > 0.01 * s.spot.pot as f64 {
                    assert!(half < full && half > none && none < 0.0, "{full} {half} {none}");
                } else {
                    assert!((half - full).abs() < 1e-6 && (none - full).abs() < 1e-6, "{full} {half} {none}");
                }
                let theirs = r.strays(foe, How::Folds, 0.25);
                let value = r.holding(1 - foe, &ours, &theirs).0;
                let hands = r.hands.clone();
                let mut list = vec![];
                nodes(&s.root, &mut vec![], &mut |p, n| list.push((p.to_vec(), n.player)));
                for (at, p) in list {
                    let l = if p == foe { &theirs[&at] } else { &ours[&at] };
                    s.lock(&at, |c, a| l[a][hands[p].iter().position(|h| h.0 == c).unwrap()] as f32);
                }
                assert!((s.ev(1 - foe) as f64 - value).abs() < 0.03, "{} {value}", s.ev(1 - foe));
                unlock(&mut s);
            }
        }
    }

    /// The share is what it says, the right hands move, and the answer goes the way it must.
    #[test]
    fn moves_the_right_hands() {
        for s in rivers() {
            let r = River::new(&s).unwrap();
            for foe in 0..2 {
                let mut list = vec![];
                nodes(&s.root, &mut vec![], &mut |p, n| if n.player == foe { list.push((p.to_vec(), n)) });
                for (at, n) in list {
                    let mine = r.reach(foe, &r.plays, &at);
                    let sum = |x: &[f64]| x.iter().zip(&mine).map(|(a, b)| a * b).sum::<f64>();
                    if mine.iter().zip(&r.hands[foe]).any(|(m, h)| *m > 0.0 && *m < NEVER * h.1) {
                        continue; // hands of the last rule are in it
                    }
                    let was = &r.plays[&at];
                    if let Some(f) = act_of(n, |a| *a == Act::Fold) {
                        let c = act_of(n, |a| *a == Act::Call).unwrap();
                        let less = r.strays(foe, How::Folds, 0.5);
                        assert!((sum(&less[&at][c]) - 0.5 * sum(&was[c])).abs() < 1e-6 * sum(&mine));
                        let more = r.strays(foe, How::Calls, 0.5);
                        assert!((sum(&more[&at][f]) - 0.5 * sum(&was[f])).abs() < 1e-6 * sum(&mine));
                        // No hand that folds now is stronger than one that still calls all of its calls.
                        let top = (0..mine.len()).filter(|&i| mine[i] > 0.0 && less[&at][f][i] > was[f][i] + 1e-9).map(|i| r.rank[foe][i]).max();
                        let low = (0..mine.len()).filter(|&i| mine[i] > 0.0 && was[c][i] > 1e-4 && (less[&at][c][i] - was[c][i]).abs() < 1e-9).map(|i| r.rank[foe][i]).min();
                        assert!(top.is_none() || low.is_none() || top <= low);
                    }
                    let bets = |p: &Play| (0..n.acts.len()).filter(|&a| aggro(&n.acts[a])).map(|a| sum(&p[a])).sum::<f64>();
                    assert!((bets(&r.strays(foe, How::Strong, 0.75)[&at]) - 0.25 * bets(was)).abs() < 1e-6 * sum(&mine));
                    assert!(bets(&r.strays(foe, How::Bluffs, 1.0)[&at]) <= bets(was) + 1e-9);
                }
            }
        }
    }

    /// The textbook river: against somebody who folds more, all air bets; against somebody who calls more, none of it. Against a bet that is never a bluff the catcher folds.
    #[test]
    fn textbook() {
        let sp = || Spot { board: parse_cards("Ah9c8d2s2h").unwrap(), pot: 1000, stacks: [1000; 2], bets: [0; 2], to_act: 0, raises: 0, ranges: [parse_range("KK").unwrap(), parse_range("AA,4c3c,4d3d,4s3s").unwrap()], rake: Rake::NONE };
        let mut sz = Sizes { allin_spr: 0.0, ..Default::default() };
        sz.bet[2] = vec![1.0];
        let mut s = Solver::new(sp(), &sz, &[]).unwrap();
        s.solve(4000, LONG, 0.0002);
        let r = River::new(&s).unwrap();
        let h = |c: &str| parse_cards(c).map(|c| combo(c[0], c[1])).unwrap();
        let air = r.hands[1].iter().position(|x| x.0 == h("4c3c")).unwrap();
        let bets = |how| r.against(1, &r.strays(0, how, 0.5)).1[&vec![0]].now[1][air];
        assert_eq!((bets(How::Folds), bets(How::Calls)), (1.0, 0.0));
        let ([was, now, _], seen) = r.against(0, &r.strays(1, How::Bluffs, 1.0));
        assert!(now > was + 5.0, "{was} {now}");
        assert!(seen[&vec![0, 1]].now[0].iter().all(|&x| x == 1.0), "kings fold");
    }
}
