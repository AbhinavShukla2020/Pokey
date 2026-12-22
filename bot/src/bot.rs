//! The player. Follows a hand action by action, keeps a range for every seat, and decides:
//! preflop from the blueprint, after the flop by solving the actual spot, heads-up or multiway.

use crate::abstraction::{nearest, phantom, Abs, Menu};
use crate::blueprint::Blueprint;
use crate::buckets::{limper, Buckets, K, PERCENTILE};
use crate::cards::*;
use crate::eval::{bit, eval, mask};
use crate::exploit::{self, Ctx, Sight, Tendency};
use crate::flop::FlopSolver;
use crate::game::*;
use crate::multi::Multi;
use crate::rng::Rng;
use crate::solver::{Act, Lean, Line, Sizes, Solver, Spot};
use std::time::Duration;

#[derive(Clone, Debug)]
pub struct Settings {
    pub rake: Rake,
    /// Solve postflop spots live. Off = blueprint only (fast).
    pub search: bool,
    /// Thinking time on a flop with three or more players in. A turn gets half, a river a fifth.
    pub multi_time: Duration,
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
            multi_time: Duration::from_secs(30),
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
    /// How much of `line` had happened when `sol` was made.
    seen: usize,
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

/// The same for a street with three or more players in.
struct Crowd {
    /// Table and ranges when the street began.
    base: State,
    ranges: Vec<Range>,
    line: Vec<Action>,
    before: Vec<State>,
    sol: Option<Multi>,
    /// How much of `line` had happened when `sol` was made.
    seen: usize,
    /// Strategies we already acted on: position in `line`, actions, frequencies per combo.
    played: Vec<(usize, Vec<Action>, Vec<Option<Vec<f32>>>)>,
}

impl Crowd {
    /// Child indices for everything that happened on this street, if the solved tree contains it.
    fn path(&self) -> Option<Vec<usize>> {
        let sol = self.sol.as_ref()?;
        let mut path = vec![];
        for (k, a) in self.line.iter().enumerate() {
            let i = sol.at(&path).acts.iter().position(|x| x == a)?;
            if !sol.has(&path, i) {
                return None;
            }
            path.push(i);
            debug_assert!(path.len() == k + 1);
        }
        Some(path)
    }
}

/// A solution says little about what follows an action it hardly ever takes: nobody trained there.
const SURPRISE: f32 = 0.03;

/// Whether the solution expected everything that has happened since it was made. `ranges` are those
/// at the start of the street, by seat; `strategy` gives a combo's play at step `k` of `path`.
fn expected<'a>(
    path: &[usize],
    seen: usize,
    before: &[State],
    ranges: impl Fn(usize) -> &'a Range,
    strategy: impl Fn(usize, usize) -> Option<Vec<f32>>,
) -> bool {
    (seen..path.len()).all(|k| {
        let who = before[k].to_act;
        let own: Vec<usize> = (0..k).filter(|&j| before[j].to_act == who).collect();
        let (mut all, mut did) = (0.0, 0.0);
        for (c, &w) in ranges(who as usize).iter().enumerate().filter(|x| *x.1 > 0.0) {
            let w = own.iter().fold(w, |w, &j| if w > 0.0 { w * strategy(j, c).map_or(0.0, |p| p[path[j]]) } else { 0.0 });
            if w > 0.0 {
                let Some(p) = strategy(k, c) else { continue };
                all += w;
                did += w * p[path[k]];
            }
        }
        did > SURPRISE * all
    })
}

/// The listed action closest to a real one, by bet size on a log scale.
fn near(acts: &[Action], a: &Action) -> Option<usize> {
    acts.iter().position(|x| x == a).or_else(|| {
        let Action::RaiseTo(x) = *a else { return None };
        let d = |y: i32| (y as f32 / x as f32).ln().abs();
        (0..acts.len())
            .filter_map(|i| if let Action::RaiseTo(y) = acts[i] { Some((i, d(y))) } else { None })
            .min_by(|p, q| p.1.total_cmp(&q.1))
            .map(|p| p.0)
    })
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Source {
    Blueprint,
    Solver,
    /// Live solve with three or more players.
    Multiway,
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
    crowd: Option<Crowd>,
    /// What we know about each seat. None means play GTO against them.
    pub foes: Vec<Option<Tendency>>,
    /// Opponent actions seen this hand, with what GTO would have done, for updating their file.
    pub sights: Vec<(usize, Sight)>,
}

/// Which kind of decision the player to act is facing.
pub fn context(s: &State) -> Ctx {
    match (s.street, s.raises, s.to_call()) {
        (0, 0, _) => Ctx::Unraised,
        (0, _, _) => Ctx::Raised,
        (_, _, 0) => Ctx::Free,
        _ => Ctx::Facing,
    }
}

fn kind(a: Abs) -> usize {
    match a {
        Abs::Fold => exploit::FOLD,
        Abs::Call => exploit::CALL,
        _ => exploit::RAISE,
    }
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
            crowd: None,
            foes: vec![],
            sights: vec![],
        }
    }

    pub fn new_hand(&mut self, stacks: &[i32], hero: usize, cards: [Card; 2]) {
        self.state = State::new(stacks);
        self.board.clear();
        self.hero = hero;
        self.cards = cards;
        self.ranges = vec![vec![1.0; NC]; stacks.len()];
        self.search = None;
        self.crowd = None;
        self.foes = vec![None; stacks.len()];
        self.sights.clear();
    }

    /// Record an action by the seat to act (including our own).
    pub fn on_action(&mut self, a: Action) {
        let s = self.state;
        let who = s.to_act as usize;
        if who != self.hero {
            self.note(&s, who, a);
        }
        self.start_search();
        let act = match a {
            Action::Fold => Act::Fold,
            Action::Call => Act::Call,
            Action::RaiseTo(x) => Act::To(x),
        };
        match (&mut self.search, &mut self.crowd) {
            (_, Some(cr)) => {
                if who == self.hero {
                    if let (Some(sol), Some(path)) = (&cr.sol, cr.path()) {
                        let st = (0..NC).map(|c| sol.strategy(&path, c)).collect();
                        cr.played.push((cr.line.len(), sol.at(&path).acts.clone(), st));
                    }
                }
                cr.line.push(a);
                cr.before.push(s);
            }
            (Some(se), _) => {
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
            _ => self.read_from_blueprint(&s, who, a),
        }
        self.state.apply(a);
        let over = self.state.street != s.street || self.state.done;
        if over {
            self.close_search();
        }
        // Once only two are left the exact solver takes over, even in the middle of a street.
        if over || self.state.live() == 2 {
            self.close_crowd();
        }
    }

    /// Deal the next board cards (three on the flop, then one at a time).
    pub fn on_board(&mut self, cards: &[Card]) {
        self.board.extend_from_slice(cards);
        self.state.see(&self.board);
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
        let m = self.brain.bp.menu_for(s, a);
        if m.n < 2 {
            return;
        }
        let i = nearest(s, &m, a);
        if phantom(s, &m) == Some(i) {
            self.ranges[who].iter_mut().enumerate().for_each(|(c, w)| *w *= limper(CLASS[c] as usize).max(DOUBT));
            return;
        }
        let row = (s.street > 0).then(|| self.brain.bk.row(&self.board));
        let dead = mask(&self.board);
        let foe = self.foe(who, context(s));
        let mut cache: Vec<Option<f32>> = vec![None; 256];
        for (c, w) in self.ranges[who].iter_mut().enumerate() {
            let (x, y) = COMBOS[c];
            if *w == 0.0 || dead & (bit(x) | bit(y)) != 0 {
                continue;
            }
            let b = row.as_ref().map_or(CLASS[c] as usize, |r| r.get(x, y));
            *w *= *cache[b].get_or_insert_with(|| {
                let p = self.brain.bp.strategy(s, &m, b).map_or(1.0 / m.n as f32, |p| p[i]);
                let p = match &foe {
                    Some((t, trust)) => p * (1.0 - trust) + trust * leaning(self.brain, s, &m, b, *t)[i],
                    None => p,
                };
                p * (1.0 - DOUBT) + DOUBT / m.n as f32
            });
        }
    }

    /// Log an opponent's action next to what GTO does with their range in the same spot.
    fn note(&mut self, s: &State, who: usize, a: Action) {
        let m = self.brain.bp.menu_for(s, a);
        if m.n < 2 {
            return;
        }
        let row = (s.street > 0).then(|| self.brain.bk.row(&self.board));
        let mut by = [0.0f32; 256];
        for (c, &w) in self.ranges[who].iter().enumerate() {
            if w > 0.0 {
                let (x, y) = COMBOS[c];
                by[row.as_ref().map_or(CLASS[c] as usize, |r| r.get(x, y))] += w;
            }
        }
        let mut gto = [0.0f32; 3];
        for (b, &w) in by.iter().enumerate().filter(|x| *x.1 > 0.0) {
            let Some(p) = self.brain.bp.strategy(s, &m, b) else { continue };
            (0..m.n).for_each(|i| gto[kind(m.abs[i])] += w * p[i]);
        }
        let sum: f32 = gto.iter().sum();
        if sum <= 0.0 {
            return; // untrained spot: nothing to compare with
        }
        gto.iter_mut().for_each(|g| *g /= sum);
        // Legal but never-used options stay possible.
        (0..m.n).for_each(|i| gto[kind(m.abs[i])] = gto[kind(m.abs[i])].max(1e-3));
        let did = match a {
            Action::Fold => exploit::FOLD,
            Action::Call => exploit::CALL,
            Action::RaiseTo(_) => exploit::RAISE,
        };
        self.sights.push((who, Sight { ctx: context(s), gto, did }));
    }

    fn foe(&self, who: usize, c: Ctx) -> Option<([f32; 2], f32)> {
        let t = self.foes.get(who)?.as_ref()?;
        Some((t.theta(c), t.trust(c))).filter(|x| x.1 > 0.1)
    }

    /// Bend a blueprint strategy towards the known leaks of the players it is up against.
    /// Used where the solver does not model opponents itself: preflop and in multiway pots.
    fn adjust(&mut self, mix: &mut [(Action, f32)]) {
        let s = self.state;
        let others: Vec<usize> = (0..s.n as usize).filter(|&p| p != self.hero && s.is_live(p)).collect();
        let mean = |v: Vec<f32>| if v.is_empty() { 0.0 } else { v.iter().sum::<f32>() / v.len() as f32 };
        let (mut fold, mut raise) = (0.0, 0.0);
        if s.street == 0 {
            if s.raises == 0 {
                // Steal more from players who give up too easily against raises.
                let behind = others.iter().filter(|&&p| s.acted >> p & 1 == 0);
                raise = 0.7 * mean(behind.map(|&p| self.foe(p, Ctx::Raised).map_or(0.0, |(t, w)| t[0] * w)).collect());
            } else {
                // Respect raises from the tight, fight back against the wild.
                let c = if s.raises == 1 { Ctx::Unraised } else { Ctx::Raised };
                let r = self.foe(s.pf_agg as usize, c).map_or(0.0, |(t, w)| t[1] * w);
                fold = -0.7 * r;
                raise = 0.3 * r;
            }
        } else {
            let f = mean(others.iter().map(|&p| self.foe(p, Ctx::Facing).map_or(0.0, |(t, w)| t[0] * w)).collect());
            if f != 0.0 {
                let value = self.equity(800) > 1.2 / s.live() as f32;
                if value && f < -0.4 {
                    // They pay off too much: make sure betting for value is on the table.
                    let bets = mix.iter().filter(|x| matches!(x.0, Action::RaiseTo(_))).count();
                    mix.iter_mut().filter(|x| matches!(x.0, Action::RaiseTo(_))).for_each(|x| x.1 += 0.15 / bets as f32);
                }
                raise = if value { -f } else { 1.5 * f };
            }
            if s.to_call() > 0 {
                let r = self.foe(s.agg as usize, Ctx::Free).map_or(0.0, |(t, w)| t[1] * w);
                fold = -0.5 * r;
            }
        }
        for (a, p) in mix.iter_mut() {
            *p *= match a {
                Action::Fold => fold.exp(),
                Action::Call => 1.0,
                Action::RaiseTo(_) => raise.exp(),
            };
        }
        let sum: f32 = mix.iter().map(|x| x.1).sum();
        mix.iter_mut().for_each(|x| x.1 /= sum);
    }

    /// Enter solver mode when the pot is heads-up after the flop and we are in it.
    fn start_search(&mut self) {
        let s = &self.state;
        if self.search.is_some() || self.crowd.is_some() || !self.set.search || s.street == 0 || !s.is_live(self.hero) {
            return;
        }
        if s.live() > 2 {
            let ranges = self.ranges.iter().map(trim).collect();
            self.crowd = Some(Crowd { base: *s, ranges, line: vec![], before: vec![], sol: None, seen: 0, played: vec![] });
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
            seen: 0,
            played: vec![],
        });
    }

    /// Carry what a multiway street showed into every range.
    fn close_crowd(&mut self) {
        let Some(cr) = self.crowd.take() else { return };
        let mut path = Some(vec![]);
        for (s, a) in cr.before.iter().zip(&cr.line) {
            let who = s.to_act as usize;
            let (Some(sol), Some(at)) = (&cr.sol, &mut path) else {
                // Nothing solved, or the line has left the solved tree.
                self.read_from_blueprint(s, who, *a);
                continue;
            };
            let acts = &sol.at(at).acts;
            let Some(i) = near(acts, a) else {
                // A raise the tree has no room for still says something about the raiser.
                self.read_from_blueprint(s, who, *a);
                path = None;
                continue;
            };
            for (c, w) in self.ranges[who].iter_mut().enumerate().filter(|x| *x.1 > 0.0) {
                let p = sol.strategy(at, c).map_or(0.0, |s| s[i]);
                *w *= p * (1.0 - DOUBT) + DOUBT / acts.len() as f32;
            }
            if sol.has(at, i) {
                at.push(i);
            } else {
                path = None;
            }
        }
    }

    /// Solve a street with three or more players in.
    fn solve_crowd(&mut self) -> Option<Vec<(Action, f32)>> {
        let seed = self.rng.next_u64();
        let hero = combo(self.cards[0], self.cards[1]);
        let cr = self.crowd.as_mut()?;
        let known = cr.path().is_some_and(|path| {
            let sol = cr.sol.as_ref().unwrap();
            expected(&path, cr.seen, &cr.before, |p| &cr.ranges[p], |k, c| sol.strategy(&path[..k], c))
        });
        if !known {
            // Our own cards are certain to us: make sure they are part of our range.
            let r = &mut cr.ranges[self.hero];
            r[hero] = r[hero].max(r.iter().copied().fold(0.0, f32::max) * 0.01);
            let mut m = Multi::new(cr.base, &self.board, &cr.ranges, self.set.rake, &cr.line)?;
            // What we already did on this street is settled; only the rest is still open.
            for (k, acts, st) in &cr.played {
                let mut path = vec![];
                for a in &cr.line[..*k] {
                    path.push(m.at(&path).acts.iter().position(|x| x == a)?);
                }
                // The bet we really made stands in for the nearest one we had solved. Sizes this tree
                // does not have count towards its nearest.
                let new = &m.at(&path).acts;
                let to: Vec<Option<usize>> = acts.iter().map(|x| near(new, x)).collect();
                let map: Vec<Vec<usize>> = (0..new.len())
                    .map(|a| {
                        if new[a] == cr.line[*k] {
                            near(acts, &new[a]).into_iter().collect()
                        } else {
                            (0..acts.len()).filter(|&i| to[i] == Some(a)).collect()
                        }
                    })
                    .collect();
                m.lock(&path, |c, a| st[c].as_ref().map_or(0.0, |v| map[a].iter().map(|&i| v[i]).sum()));
            }
            // With no cards to come a street is solved in far less time.
            let share = [1.0, 0.5, 0.2][self.board.len() - 3];
            m.solve(&self.brain.bk, 1_000_000, self.set.multi_time.mul_f32(share), seed);
            cr.sol = Some(m);
            cr.seen = cr.line.len();
        }
        let path = cr.path()?;
        let sol = cr.sol.as_ref()?;
        let p = sol.strategy(&path, hero)?;
        Some(sol.at(&path).acts.iter().zip(p).map(|(a, p)| (self.state.legalize(*a), p)).collect())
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
        let solved = match self.crowd {
            Some(_) => self.solve_crowd().map(|m| (m, Source::Multiway)),
            None => self.solve().map(|m| (m, Source::Solver)),
        };
        let (mut mix, source) = match solved.or_else(|| self.lookup()) {
            Some(x) => x,
            None => (self.by_equity(), Source::Equity),
        };
        if matches!(source, Source::Blueprint | Source::Multiway) && self.foes.iter().any(Option::is_some) {
            self.adjust(&mut mix);
        }
        // A rushed solve can be badly wrong about rare hands. One mistake is certain without solving.
        if self.unbeaten() {
            if let Some(f) = mix.iter().position(|x| x.0 == Action::Fold) {
                let kept = 1.0 - mix.remove(f).1;
                if kept > 0.05 {
                    mix.iter_mut().for_each(|x| x.1 /= kept);
                } else {
                    mix.iter_mut().for_each(|x| x.1 = (x.0 == Action::Call) as u8 as f32);
                }
            }
        }
        // Play out the mix, minus slivers that are more likely noise than strategy.
        let top = mix.iter().map(|x| x.1).fold(0.0, f32::max);
        let p: Vec<f32> = mix.iter().map(|x| if x.1 < 0.04 && top > 0.5 { 0.0 } else { x.1 }).collect();
        let action = self.state.legalize(mix[self.rng.pick(&p)].0);
        Decision { action, mix, source }
    }

    /// After the flop, whether no two cards beat ours on the board as it stands.
    fn unbeaten(&self) -> bool {
        if self.board.len() < 3 {
            return false;
        }
        let board = self.board.iter().fold(0, |m, &c| m | bit(c));
        let used = board | bit(self.cards[0]) | bit(self.cards[1]);
        let ours = eval(used);
        let free: Vec<u8> = (0..52).filter(|&c| used & bit(c) == 0).collect();
        free.iter().enumerate().all(|(i, &a)| free[..i].iter().all(|&b| eval(board | bit(a) | bit(b)) <= ours))
    }

    fn lookup(&self) -> Option<(Vec<(Action, f32)>, Source)> {
        let s = &self.state;
        let m = self.brain.bp.menu(s);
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
        let rival = self.search.as_ref()?.seats.into_iter().find(|&p| p != self.hero)?;
        let lean = match (self.foe(rival, Ctx::Free), self.foe(rival, Ctx::Facing)) {
            (None, None) => None,
            (a, b) => {
                let ((a, u), (b, v)) = (a.unwrap_or_default(), b.unwrap_or_default());
                Some(Lean { bet: a[1], fold: b[0], raise: b[1], trust: (u + v) / 2.0 })
            }
        };
        let se = self.search.as_mut()?;
        // Our own cards are certain to us: make sure they are part of our range.
        let me = (se.seats[1] == self.hero) as usize;
        let top = se.spot.ranges[me].iter().copied().fold(0.0, f32::max);
        let w = &mut se.spot.ranges[me][hero];
        *w = w.max(top * 0.01);
        let known = path_to(se).is_some_and(|path| {
            let sol = se.sol.as_ref().unwrap();
            let range = |p: usize| &se.spot.ranges[(p == se.seats[1]) as usize];
            expected(&path, se.seen, &se.before, range, |k, c| sol.strategy(&path[..k], c))
        });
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
                if let Some(l) = lean {
                    f.expect(1 - me, l);
                    f.solve(&self.brain.bk, 40_000, set.flop_time / 2, seed);
                    f.exploit();
                    f.solve(&self.brain.bk, 40_000, set.flop_time / 2, seed ^ 1);
                } else {
                    f.solve(&self.brain.bk, 40_000, set.flop_time, seed);
                }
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
                if let Some(l) = lean {
                    x.solve(1000, set.time / 2, set.target * 2.0);
                    x.exploit(1 - me, l, 200, set.time / 2);
                } else {
                    x.solve(1000, set.time, set.target);
                    // A busy machine must not give a random answer: some rounds are done regardless.
                    if x.iters < 12 {
                        x.solve(12 - x.iters, Duration::from_secs(60), 0.0);
                    }
                }
                Sol::Exact(Box::new(x))
            };
            se.sol = Some(sol);
            se.seen = se.line.len();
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

    /// The most profitable action against a blueprint opponent whose strategy we know, assuming the
    /// hand is checked and called down afterwards. For measuring the blueprint, not for real play.
    pub fn local_best_response(&mut self) -> Action {
        let s = self.state;
        assert_eq!(s.n, 2, "local best response is heads-up only");
        let foe = 1 - self.hero;
        let dead = mask(&self.board) | bit(self.cards[0]) | bit(self.cards[1]);
        let range = self.ranges[foe].clone();
        let row = (s.street > 0).then(|| self.brain.bk.row(&self.board));
        let bucket = |c: usize| row.as_ref().map_or(CLASS[c] as usize, |r| r.get(COMBOS[c].0, COMBOS[c].1));
        let live: Vec<usize> =
            (0..NC).filter(|&c| range[c] > 0.0 && dead & (bit(COMBOS[c].0) | bit(COMBOS[c].1)) == 0).collect();
        let total: f32 = live.iter().map(|&c| range[c]).sum();
        let pot = s.pot() as f32;
        let call = s.to_call() as f32;
        let rake = self.set.rake;
        let eq = self.equity_of(foe, 1500);
        let after = pot + call;
        let passive = eq * (after - rake.of(after)) - call;
        let mut best = if call > 0.0 && passive < 0.0 { (0.0, Action::Fold) } else { (passive, Action::Call) };
        if s.can_raise() && total > 0.0 {
            let size = |f: f32| s.cur_bet + ((pot + call) * f) as i32;
            for to in [size(0.5), size(1.0), size(2.0), s.max_to()] {
                let to = to.clamp(s.min_to(), s.max_to());
                let mut t = s;
                t.apply(Action::RaiseTo(to));
                let m = self.brain.bp.menu(&t);
                let mut cache = [f32::NAN; 256];
                let mut keep = vec![0.0; NC];
                let mut folds = 0.0;
                for &c in &live {
                    let b = bucket(c);
                    if cache[b].is_nan() {
                        let p = self.brain.bp.strategy(&t, &m, b);
                        cache[b] = if m.abs[0] == Abs::Fold { p.map_or(0.5, |p| p[0]) } else { 0.0 };
                    }
                    folds += range[c] * cache[b];
                    keep[c] = range[c] * (1.0 - cache[b]);
                }
                folds /= total;
                self.ranges[foe] = keep;
                let eq = self.equity_of(foe, 700);
                self.ranges[foe] = range.clone();
                let put = (to - s.bet[self.hero]) as f32;
                let owed = ((to - s.bet[foe]) as f32).min(s.stack[foe] as f32);
                let matched = put.min(owed + (s.bet[foe] - s.bet[self.hero]) as f32);
                let big = pot + matched + owed;
                let taken = pot - if s.street == 0 { 0.0 } else { rake.of(pot) };
                let ev = folds * taken + (1.0 - folds) * (eq * (big - rake.of(big)) - matched);
                if ev > best.0 {
                    best = (ev, Action::RaiseTo(to));
                }
            }
        }
        s.legalize(best.1)
    }

    /// Equity against one seat's estimated range, whatever they have put in.
    fn equity_of(&mut self, foe: usize, samples: usize) -> f32 {
        let keep = self.state;
        self.state.bet[foe] = self.state.bet[foe].max(self.state.cur_bet);
        let e = self.equity(samples);
        self.state = keep;
        e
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

/// Expected play of a leaning opponent holding one bucket, where only blueprint frequencies are
/// known. Hand strength stands in for the value of continuing.
fn leaning(brain: &Brain, s: &State, m: &Menu, b: usize, t: [f32; 2]) -> Vec<f32> {
    let g = brain.bp.strategy(s, m, b).map_or(vec![1.0 / m.n as f32; m.n], |p| p[..m.n].to_vec());
    let x = if s.street == 0 { PERCENTILE[b] } else { b as f32 / (K - 1) as f32 };
    let facing = m.abs[0] == Abs::Fold;
    let q: Vec<f32> = (0..m.n)
        .map(|i| match kind(m.abs[i]) {
            exploit::FOLD => 0.0,
            exploit::CALL => if facing { (x - 0.5) * 0.4 } else { 0.0 },
            _ => (x - 0.8) * 0.6,
        })
        .collect();
    let mut out = vec![0.0; m.n];
    let theta = |i: usize| match kind(m.abs[i]) {
        exploit::FOLD => t[0],
        exploit::CALL => 0.0,
        _ => t[1],
    };
    exploit::model(&g, &q, theta, &mut out);
    out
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
