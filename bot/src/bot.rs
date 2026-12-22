//! The player. Follows a hand action by action, keeps a range for every seat, and decides:
//! preflop and multiway pots from the blueprint, heads-up pots by solving the actual spot.

use crate::abstraction::{menu, menu_for, nearest};
use crate::blueprint::Blueprint;
use crate::buckets::Buckets;
use crate::cards::*;
use crate::eval::{bit, eval, mask};
use crate::flop::FlopSolver;
use crate::game::*;
use crate::rng::Rng;
use crate::solver::{Act, Line, Sizes, Solver, Spot};
use std::time::Duration;

#[derive(Clone, Debug)]
pub struct Settings {
    pub rake: Rake,
    /// Solve heads-up postflop spots live. Off = blueprint only (fast).
    pub search: bool,
    pub flop_time: Duration,
    pub time: Duration,
    /// Stop a turn/river solve once exploitability is below this fraction of the pot.
    pub target: f32,
}

impl Default for Settings {
    fn default() -> Self {
        Settings {
            rake: Rake::MICRO,
            search: true,
            flop_time: Duration::from_millis(1500),
            time: Duration::from_millis(4000),
            target: 0.005,
        }
    }
}

pub struct Brain {
    pub bk: Buckets,
    pub bp: Blueprint,
}

enum Sol {
    Flop(FlopSolver),
    Exact(Box<Solver>),
}

impl Sol {
    fn acts(&self, path: &[usize]) -> &[Act] {
        match self {
            Sol::Flop(s) => &s.at(path).acts,
            Sol::Exact(s) => &s.at(path).acts,
        }
    }
    /// Whether child `i` of a node is another decision on this street.
    fn has(&self, path: &[usize], i: usize) -> bool {
        let n = match self {
            Sol::Flop(s) => s.at(path),
            Sol::Exact(s) => s.at(path),
        };
        matches!(n.kids[i], crate::solver::Kid::Node(_))
    }
    fn strategy(&self, path: &[usize], c: usize) -> Option<Vec<f32>> {
        match self {
            Sol::Flop(s) => s.strategy(path, c),
            Sol::Exact(s) => s.strategy(path, c),
        }
    }
}

/// A heads-up street being solved: where it started and what has happened since.
struct Search {
    seats: [usize; 2],
    spot: Spot,
    line: Line,
    /// Table state before each action of `line`.
    before: Vec<State>,
    sol: Option<Sol>,
    /// Strategies we already acted on this street; re-solves must keep them fixed.
    played: Vec<(usize, Vec<Act>, Vec<Option<Vec<f32>>>)>,
}

impl Search {
    /// The most either player can have in on this street.
    fn eff(&self) -> i32 {
        let s = &self.spot;
        (s.stacks[0] + s.bets[0]).min(s.stacks[1] + s.bets[1])
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Source {
    Blueprint,
    Solver,
    /// Untrained spot: pot odds against the estimated ranges.
    Equity,
}

#[derive(Clone, Debug)]
pub struct Decision {
    pub action: Action,
    /// The full mixed strategy the action was drawn from.
    pub mix: Vec<(Action, f32)>,
    pub source: Source,
}

pub struct Bot<'a> {
    brain: &'a Brain,
    pub set: Settings,
    rng: Rng,
    pub state: State,
    pub board: Vec<Card>,
    pub hero: usize,
    pub cards: [Card; 2],
    pub ranges: Vec<Range>,
    search: Option<Search>,
}

/// Share of play we attribute to noise when reading an action, so ranges never collapse to nothing
/// when somebody does something the blueprint would not.
const DOUBT: f32 = 0.04;

impl<'a> Bot<'a> {
    pub fn new(brain: &'a Brain, set: Settings, seed: u64) -> Bot<'a> {
        Bot {
            brain,
            set,
            rng: Rng::new(seed),
            state: State::new(&[10000; 2]),
            board: vec![],
            hero: 0,
            cards: [0, 1],
            ranges: vec![],
            search: None,
        }
    }

    pub fn new_hand(&mut self, stacks: &[i32], hero: usize, cards: [Card; 2]) {
        self.state = State::new(stacks);
        self.board.clear();
        self.hero = hero;
        self.cards = cards;
        self.ranges = vec![vec![1.0; NC]; stacks.len()];
        self.search = None;
    }

    /// Record an action by the seat to act (including our own).
    pub fn on_action(&mut self, a: Action) {
        let s = self.state;
        let who = s.to_act as usize;
        self.start_search();
        let act = match a {
            Action::Fold => Act::Fold,
            Action::Call => Act::Call,
            Action::RaiseTo(x) => Act::To(x),
        };
        match &mut self.search {
            Some(se) => {
                if who == self.hero {
                    // Remember what we were doing with every hand, not just the one we hold.
                    if let (Some(sol), Some(path)) = (&se.sol, path_to(se)) {
                        let st = (0..NC).map(|c| sol.strategy(&path, c)).collect();
                        se.played.push((se.line.len(), sol.acts(&path).to_vec(), st));
                    }
                }
                se.line.push(act);
                se.before.push(s);
            }
            None => self.read_from_blueprint(&s, who, a),
        }
        self.state.apply(a);
        if self.state.street != s.street || self.state.done {
            self.close_search();
        }
    }

    /// Deal the next board cards (three on the flop, then one at a time).
    pub fn on_board(&mut self, cards: &[Card]) {
        self.board.extend_from_slice(cards);
        let dead = mask(cards);
        for r in &mut self.ranges {
            for (w, &(a, b)) in r.iter_mut().zip(COMBOS.iter()) {
                if dead & (bit(a) | bit(b)) != 0 {
                    *w = 0.0;
                }
            }
        }
    }

    /// Bayes update of a seat's range from the blueprint's frequencies for the action it took.
    fn read_from_blueprint(&mut self, s: &State, who: usize, a: Action) {
        let m = menu_for(s, a);
        if m.n < 2 {
            return;
        }
        let i = nearest(s, &m, a);
        let row = (s.street > 0).then(|| self.brain.bk.row(&self.board));
        let dead = mask(&self.board);
        let mut cache: Vec<Option<f32>> = vec![None; 256];
        for (c, w) in self.ranges[who].iter_mut().enumerate() {
            let (x, y) = COMBOS[c];
            if *w == 0.0 || dead & (bit(x) | bit(y)) != 0 {
                continue;
            }
            let b = row.as_ref().map_or(CLASS[c] as usize, |r| r.get(x, y));
            *w *= *cache[b].get_or_insert_with(|| {
                let p = self.brain.bp.strategy(s, &m, b).map_or(1.0 / m.n as f32, |p| p[i]);
                p * (1.0 - DOUBT) + DOUBT / m.n as f32
            });
        }
    }

    /// Enter solver mode when the pot is heads-up after the flop and we are in it.
    fn start_search(&mut self) {
        let s = &self.state;
        if self.search.is_some() || !self.set.search || s.street == 0 || s.live() != 2 || !s.is_live(self.hero) {
            return;
        }
        let v: Vec<usize> = (0..s.n as usize).filter(|&p| s.is_live(p)).collect();
        let seats = [v[0], v[1]];
        let bets = seats.map(|p| s.bet[p]);
        self.search = Some(Search {
            seats,
            spot: Spot {
                board: self.board.clone(),
                pot: s.pot() - bets[0] - bets[1],
                stacks: seats.map(|p| s.stack[p]),
                bets,
                to_act: (s.to_act as usize == seats[1]) as usize,
                raises: s.raises,
                ranges: seats.map(|p| trim(&self.ranges[p])),
                rake: self.set.rake,
            },
            line: vec![],
            before: vec![],
            sol: None,
            played: vec![],
        });
    }

    /// The street is over: carry the solved strategies forward into both ranges.
    fn close_search(&mut self) {
        let Some(se) = self.search.take() else { return };
        let Some(sol) = &se.sol else {
            // We never had to decide after the pot became heads-up, so nothing was solved.
            for (s, a) in se.before.iter().zip(&se.line) {
                let a = match *a {
                    Act::Fold => Action::Fold,
                    Act::Call => Action::Call,
                    Act::To(x) => Action::RaiseTo(x),
                };
                self.read_from_blueprint(s, s.to_act as usize, a);
            }
            return;
        };
        let mut path = vec![];
        let mut who = se.spot.to_act;
        for (k, a) in se.line.iter().enumerate() {
            let acts = sol.acts(&path);
            // Villain sizes were re-solved exactly; our own may differ a little from the tree's.
            let Some(i) = closest(acts, a, se.eff()) else { return };
            let r = &mut self.ranges[se.seats[who]];
            for (c, w) in r.iter_mut().enumerate() {
                if *w > 0.0 {
                    let p = sol.strategy(&path, c).map_or(0.0, |s| s[i]);
                    *w *= p * (1.0 - DOUBT) + DOUBT / acts.len() as f32;
                }
            }
            who = 1 - who;
            if k + 1 < se.line.len() {
                if !sol.has(&path, i) {
                    return;
                }
                path.push(i);
            }
        }
    }

    pub fn decide(&mut self) -> Decision {
        assert_eq!(self.state.to_act as usize, self.hero, "not our turn");
        assert!(!self.state.done);
        self.start_search();
        let (mix, source) = match self.solve().map(|m| (m, Source::Solver)).or_else(|| self.lookup()) {
            Some(x) => x,
            None => (self.by_equity(), Source::Equity),
        };
        // Play out the mix, minus slivers that are more likely noise than strategy.
        let top = mix.iter().map(|x| x.1).fold(0.0, f32::max);
        let p: Vec<f32> = mix.iter().map(|x| if x.1 < 0.04 && top > 0.5 { 0.0 } else { x.1 }).collect();
        let action = self.state.legalize(mix[self.rng.pick(&p)].0);
        Decision { action, mix, source }
    }

    fn lookup(&self) -> Option<(Vec<(Action, f32)>, Source)> {
        let s = &self.state;
        let m = menu(s);
        let b = self.brain.bk.get(&self.board, self.cards[0], self.cards[1]);
        // Facing a size far beyond anything trained, price it properly instead.
        if s.street == 0 && s.raises > 0 && s.to_call() > 0 {
            let odd = if s.raises == 1 { s.pf_open_to > 700 + 150 * s.pf_limpers as i32 } else { s.pf_ratio > 1300 };
            if odd {
                return None;
            }
        }
        let p = self.brain.bp.strategy(s, &m, b)?;
        Some(((0..m.n).map(|i| (m.act[i], p[i])).collect(), Source::Blueprint))
    }

    fn solve(&mut self) -> Option<Vec<(Action, f32)>> {
        let set = self.set.clone();
        let seed = self.rng.next_u64();
        let hero = combo(self.cards[0], self.cards[1]);
        let se = self.search.as_mut()?;
        // Our own cards are certain to us: make sure they are part of our range.
        let me = (se.seats[1] == self.hero) as usize;
        let top = se.spot.ranges[me].iter().copied().fold(0.0, f32::max);
        let w = &mut se.spot.ranges[me][hero];
        *w = w.max(top * 0.01);
        let known = se.sol.is_some() && path_to(se).is_some();
        if !known {
            let street = se.spot.board.len() - 2;
            let sol = if street == 1 {
                let sizes = Sizes {
                    bet: [vec![0.33, 0.75], vec![0.75], vec![0.75]],
                    raise: [vec![0.75], vec![0.75], vec![]],
                    allin_spr: 1.5,
                    max_raises: 3,
                };
                let mut f = FlopSolver::new(se.spot.clone(), &sizes, &se.line)?;
                for (path, get) in replay(&f.root, &se.line, se.eff(), &se.played) {
                    f.lock(&path, get);
                }
                f.solve(&self.brain.bk, 40_000, set.flop_time, seed);
                Sol::Flop(f)
            } else {
                let sizes = if street == 2 {
                    Sizes {
                        bet: [vec![], vec![0.5, 1.0], vec![0.75]],
                        raise: [vec![], vec![0.75], vec![0.75]],
                        allin_spr: 2.0,
                        max_raises: 2,
                    }
                } else {
                    Sizes::default()
                };
                let mut x = Solver::new(se.spot.clone(), &sizes, &se.line)?;
                let locks: Vec<_> = replay(&x.root, &se.line, se.eff(), &se.played);
                for (path, get) in locks {
                    x.lock(&path, get);
                }
                x.solve(1000, set.time, set.target);
                Sol::Exact(Box::new(x))
            };
            se.sol = Some(sol);
        }
        let sol = se.sol.as_ref()?;
        let path = path_to(se)?;
        let p = sol.strategy(&path, hero)?;
        let base = self.state;
        Some(
            sol.acts(&path)
                .iter()
                .zip(p)
                .map(|(a, p)| {
                    let a = match *a {
                        Act::Fold => Action::Fold,
                        Act::Call => Action::Call,
                        Act::To(x) => Action::RaiseTo(x),
                    };
                    (base.legalize(a), p)
                })
                .collect(),
        )
    }

    /// Equity of our hand against the estimated ranges of the opponents who have matched the bet.
    /// (With no bet to match, that is everyone still in.)
    pub fn equity(&mut self, samples: usize) -> f32 {
        let s = &self.state;
        let matched = |p: usize| s.bet[p] >= s.cur_bet || s.allin >> p & 1 == 1;
        let known = mask(&self.board) | bit(self.cards[0]) | bit(self.cards[1]);
        let opp: Vec<usize> = (0..s.n as usize).filter(|&p| p != self.hero && s.is_live(p) && matched(p)).collect();
        let cum: Vec<Vec<(f32, usize)>> = opp
            .iter()
            .map(|&p| {
                let mut t = 0.0;
                (0..NC)
                    .filter(|&c| known & (bit(COMBOS[c].0) | bit(COMBOS[c].1)) == 0 && self.ranges[p][c] > 0.0)
                    .map(|c| {
                        t += self.ranges[p][c];
                        (t, c)
                    })
                    .collect()
            })
            .collect();
        if cum.iter().any(|c| c.is_empty()) {
            return 0.5;
        }
        let (mut won, mut n) = (0.0, 0);
        let mut tries = 0;
        while n < samples && tries < samples * 20 {
            tries += 1;
            let mut used = known;
            let mut hands = [0u64; MAXP];
            let ok = cum.iter().enumerate().all(|(i, c)| {
                let x = self.rng.f32() * c.last().unwrap().0;
                let j = c.partition_point(|e| e.0 <= x).min(c.len() - 1);
                let (a, b) = COMBOS[c[j].1];
                hands[i] = bit(a) | bit(b);
                let free = used & hands[i] == 0;
                used |= hands[i];
                free
            });
            if !ok {
                continue;
            }
            let mut bd = mask(&self.board);
            while bd.count_ones() < 5 {
                let b = bit(self.rng.below(52) as u8);
                if used & b == 0 {
                    used |= b;
                    bd |= b;
                }
            }
            let me = eval(bd | bit(self.cards[0]) | bit(self.cards[1]));
            let v: Vec<u32> = hands[..opp.len()].iter().map(|h| eval(bd | h)).collect();
            let best = *v.iter().max().unwrap();
            if me > best {
                won += 1.0;
            } else if me == best {
                won += 1.0 / (1 + v.iter().filter(|&&x| x == me).count()) as f32;
            }
            n += 1;
        }
        if n == 0 { 0.5 } else { won / n as f32 }
    }

    fn by_equity(&mut self) -> Vec<(Action, f32)> {
        let eq = self.equity(4000);
        let s = &self.state;
        let call = s.to_call();
        if call == 0 {
            return vec![(Action::Call, 1.0)];
        }
        // Only chips we can match are at stake, so an oversized bet counts up to our stack.
        let most = s.total[self.hero] + s.stack[self.hero];
        let after = ((0..s.n as usize).map(|p| s.total[p].min(most)).sum::<i32>() + call) as f32;
        let price = call as f32 / (after - self.set.rake.of(after));
        // Players still to act sometimes wake up with a hand. Money behind means not all equity is
        // realised either; when it is all in, all of it is.
        let behind = (0..s.n as usize).filter(|&p| p != self.hero && s.can_act(p) && s.bet[p] < s.cur_bet).count();
        let eq = eq * (1.0 - 0.04 * behind as f32);
        let closes = s.stack[self.hero] == call || (0..s.n as usize).all(|p| p == self.hero || !s.can_act(p));
        let need = if closes { price } else { price * 1.15 + 0.03 };
        // Ahead of the hands we are facing: raise, and get it all in when that is close anyway.
        if !closes && eq > 0.6 && s.can_raise() {
            let to = s.cur_bet * 14 / 5;
            let to = if to as f32 > 0.4 * crate::abstraction::eff_behind(s) as f32 { s.max_to() } else { to };
            return vec![(Action::RaiseTo(to.clamp(s.min_to(), s.max_to())), 1.0)];
        }
        vec![(if eq >= need { Action::Call } else { Action::Fold }, 1.0)]
    }
}

/// Drop hands that are only in a range because of [`DOUBT`]. They slow a solve down several times
/// over and barely affect it.
fn trim(r: &Range) -> Range {
    let top = r.iter().copied().fold(0.0, f32::max);
    r.iter().map(|&w| if w < 0.025 * top { 0.0 } else { w }).collect()
}

/// Locate a real action among a node's actions. A shove for more than the shorter stack is the
/// same thing as the tree's all-in (`eff`); any other unknown size is a miss and needs a re-solve.
fn find(acts: &[Act], a: &Act, eff: i32) -> Option<usize> {
    acts.iter().position(|x| x == a).or_else(|| match a {
        Act::To(x) if *x > eff => acts.iter().position(|y| *y == Act::To(eff)),
        _ => None,
    })
}

/// Like [`find`], but settles for the nearest bet size.
fn closest(acts: &[Act], a: &Act, eff: i32) -> Option<usize> {
    find(acts, a, eff).or_else(|| {
        let Act::To(x) = *a else { return None };
        let d = |y: i32| (y as f32 / x as f32).ln().abs();
        (0..acts.len())
            .filter_map(|i| if let Act::To(y) = acts[i] { Some((i, d(y))) } else { None })
            .min_by(|p, q| p.1.total_cmp(&q.1))
            .map(|p| p.0)
    })
}

/// Child indices for everything that happened on this street, if the solved tree contains it.
fn path_to(se: &Search) -> Option<Vec<usize>> {
    let sol = se.sol.as_ref()?;
    let mut path = vec![];
    for a in &se.line {
        path.push(find(sol.acts(&path), a, se.eff())?);
    }
    Some(path)
}

type Lock<'a> = (Vec<usize>, Box<dyn Fn(usize, usize) -> f32 + 'a>);

/// Match the strategies we already played on this street to nodes of a freshly built tree.
fn replay<'a>(root: &crate::solver::Node, line: &[Act], eff: i32, played: &'a [(usize, Vec<Act>, Vec<Option<Vec<f32>>>)]) -> Vec<Lock<'a>> {
    use crate::solver::Kid;
    let mut out: Vec<Lock> = vec![];
    let (mut n, mut path) = (root, vec![]);
    for (k, a) in line.iter().enumerate() {
        if let Some((_, acts, st)) = played.iter().find(|x| x.0 == k) {
            // The bet we really made may not be one we had solved; it stands in for the nearest one.
            let map: Vec<Option<usize>> = n
                .acts
                .iter()
                .map(|x| if x == a { closest(acts, x, eff) } else { acts.iter().position(|b| x == b) })
                .collect();
            out.push((
                path.clone(),
                Box::new(move |c, a| match (&st[c], map[a]) {
                    (Some(v), Some(i)) => v[i],
                    _ => 0.0,
                }),
            ));
        }
        let Some(i) = find(&n.acts, a, eff) else { break };
        let Kid::Node(next) = &n.kids[i] else { break };
        n = next;
        path.push(i);
    }
    out
}
