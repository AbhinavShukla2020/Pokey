//! Exact heads-up postflop solver: range against range, every combo distinct, no card
//! abstraction. Vector-form Discounted CFR over a betting tree, with best-response exploitability
//! so the quality of any solution is measured rather than assumed.
//!
//! Player 0 is out of position. Amounts are chips; values are net chips from the subgame root,
//! where the pot already in the middle belongs to nobody.

use crate::cards::*;
use crate::eval::{bit, eval, mask};
use crate::game::Rake;
use rayon::prelude::*;
use std::sync::Mutex;
use crate::clock::Instant;
use std::time::Duration;

/// Bet sizes as fractions of the pot, per street (flop, turn, river).
#[derive(Clone, Debug)]
pub struct Sizes {
    pub bet: [Vec<f32>; 3],
    pub raise: [Vec<f32>; 3],
    /// Offer all-in when the stack left is at most this many pots.
    pub allin_spr: f32,
    pub max_raises: u8,
}

impl Default for Sizes {
    fn default() -> Self {
        Sizes {
            bet: [vec![0.33, 0.75], vec![0.5, 1.0], vec![0.4, 0.75, 1.3]],
            raise: [vec![0.75], vec![0.75], vec![0.75]],
            allin_spr: 2.5,
            max_raises: 3,
        }
    }
}

/// A heads-up spot on some street.
#[derive(Clone, Debug)]
pub struct Spot {
    pub board: Vec<Card>,
    /// Chips in the middle, not counting `bets`.
    pub pot: i32,
    /// Chips each player still has behind.
    pub stacks: [i32; 2],
    /// Bets already in on this street (for spots that start facing a bet).
    pub bets: [i32; 2],
    pub to_act: usize,
    pub raises: u8,
    pub ranges: [Range; 2],
    pub rake: Rake,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Act {
    Fold,
    Call,
    /// Bet or raise to this total on the street.
    To(i32),
}

pub struct Node {
    pub player: usize,
    pub acts: Vec<Act>,
    pub kids: Vec<Kid>,
    /// Offset of this node's regrets and averages in its street store.
    pub(crate) at: usize,
    pub put: [i32; 2],
}

pub enum Kid {
    Node(Box<Node>),
    /// Betting closed on this street; `put` is each player's total from the root, bets included.
    Deal(Box<Node>, [i32; 2]),
    /// All money in, or river showdown.
    Show([i32; 2]),
    /// Player who folded, and each player's total.
    Fold(usize, [i32; 2]),
}

/// One real action already taken on the root street, so off-size bets get a branch of their own.
pub type Line = Vec<Act>;

/// Chance, while training, that any hand takes an action we have really seen. Without it a bet the
/// solver considers a mistake gets no weight, and nothing is learned about replying to it.
pub(crate) const TREMBLE: f32 = 0.01;

/// The action really taken at each node along the line, keyed by the node's offset.
pub(crate) fn real_line(root: &Node, spot: &Spot, line: &[Act]) -> std::collections::HashMap<usize, usize> {
    let eff = (spot.stacks[0] + spot.bets[0]).min(spot.stacks[1] + spot.bets[1]);
    let mut out = std::collections::HashMap::new();
    let mut n = root;
    for a in line {
        let a = if let Act::To(x) = *a { Act::To(x.min(eff)) } else { *a };
        let Some(i) = n.acts.iter().position(|x| *x == a) else { break };
        out.insert(n.at, i);
        let Kid::Node(k) = &n.kids[i] else { break };
        n = k;
    }
    out
}

/// Reach of a player's hands after action `a`, trembling towards the real action if there is one.
#[inline]
pub(crate) fn onward(sig: &[f32], reach: &[f32], a: usize, real: Option<usize>) -> Vec<f32> {
    let (k, e) = real.map_or((1.0, 0.0), |r| (1.0 - TREMBLE, if r == a { TREMBLE } else { 0.0 }));
    sig.iter().zip(reach).map(|(s, o)| (s * k + e) * o).collect()
}

/// Builds the betting tree. Nodes reserve `width[street][player]` slots per action.
pub(crate) struct Builder<'a> {
    pub spot: &'a Spot,
    /// Bet sizes available to each player.
    pub sizes: [&'a Sizes; 2],
    pub line: &'a [Act],
    pub used: [usize; 3],
    pub width: [[usize; 2]; 3],
}

struct St {
    street: usize,
    /// Total contributed since the root / before this street.
    put: [i32; 2],
    base: [i32; 2],
    raises: u8,
    checked: bool,
    last: i32,
}

impl Builder<'_> {
    pub fn build(&mut self) -> Node {
        let sp = self.spot;
        // Nobody can put in more than the shorter stack covers.
        let eff = (sp.stacks[0] + sp.bets[0]).min(sp.stacks[1] + sp.bets[1]);
        let put = sp.bets.map(|b| b.min(eff));
        let s = St {
            street: sp.board.len() - 2,
            put,
            base: [0; 2],
            raises: sp.raises,
            checked: sp.to_act == 1 && sp.raises == 0,
            last: (put[0] - put[1]).abs(),
        };
        self.node(&s, sp.to_act, Some(0))
    }

    fn node(&mut self, s: &St, p: usize, depth: Option<usize>) -> Node {
        let o = 1 - p;
        let sizes = self.sizes[p];
        let bet = [s.put[0] - s.base[0], s.put[1] - s.base[1]];
        let cap = |q: usize| self.spot.stacks[q] + self.spot.bets[q];
        let eff = cap(0).min(cap(1)); // most that can go in per player
        let call = bet[o] - bet[p];
        let pot = self.spot.pot + s.put[0] + s.put[1];
        let mut acts = vec![];
        if call > 0 {
            acts.push(Act::Fold);
        }
        acts.push(Act::Call);
        let max = eff - s.base[p];
        let si = s.street - 1;
        if max > bet[o] {
            let after = (pot + call) as f32;
            let left = (max - bet[o]) as f32;
            let min_to = (bet[o] + s.last.max(100)).min(max);
            let mut to: Vec<i32> = vec![];
            if s.raises < sizes.max_raises {
                let f = if s.raises == 0 { &sizes.bet[si] } else { &sizes.raise[si] };
                for &x in f {
                    let t = (bet[o] + (after * x) as i32).max(min_to);
                    // Sizes that nearly commit the stack are merged into all-in.
                    to.push(if (t - bet[o]) as f32 > 0.67 * left { max } else { t });
                }
            }
            // Past the raise cap a shove ends the raising war, unless it would be absurdly big.
            let capped = s.raises >= sizes.max_raises;
            if left <= sizes.allin_spr * after * if capped { 2.0 } else { 1.0 } {
                to.push(max);
            }
            if let Some(&Act::To(x)) = depth.and_then(|d| self.line.get(d)) {
                // The real size replaces any menu size too close to matter.
                let x = x.min(max);
                to.retain(|&t| t == max || (t as f32 / x as f32 - 1.0).abs() > 0.2);
                to.push(x);
            }
            to.sort_unstable();
            to.dedup();
            acts.extend(to.into_iter().map(Act::To));
        }
        let at = self.used[si];
        self.used[si] += acts.len() * self.width[si][p];
        let mut kids = vec![];
        for &a in &acts {
            let d = depth.filter(|&d| self.matches(d, a, max)).map(|d| d + 1);
            kids.push(match a {
                Act::Fold => Kid::Fold(p, s.put),
                Act::Call => {
                    let mut put = s.put;
                    put[p] += call;
                    if call == 0 && !s.checked && s.raises == 0 && p == 0 {
                        let n = St { street: s.street, put, base: s.base, raises: 0, checked: true, last: 0 };
                        Kid::Node(Box::new(self.node(&n, o, d)))
                    } else if put[0] >= eff || put[1] >= eff || s.street == 3 {
                        Kid::Show(put)
                    } else {
                        let n = St { street: s.street + 1, put, base: put, raises: 0, checked: false, last: 0 };
                        Kid::Deal(Box::new(self.node(&n, 0, None)), put)
                    }
                }
                Act::To(t) => {
                    let mut put = s.put;
                    put[p] = s.base[p] + t;
                    let n = St {
                        street: s.street,
                        put,
                        base: s.base,
                        raises: s.raises + 1,
                        checked: false,
                        last: t - bet[o],
                    };
                    Kid::Node(Box::new(self.node(&n, o, d)))
                }
            });
        }
        Node { player: p, acts, kids, at, put: s.put }
    }

    fn matches(&self, d: usize, a: Act, max: i32) -> bool {
        match (self.line.get(d), a) {
            (Some(&Act::To(x)), Act::To(y)) => x.min(max) == y,
            (Some(&x), y) => x == y,
            _ => false,
        }
    }
}

pub(crate) struct Hand {
    pub combo: usize,
    pub a: u8,
    pub b: u8,
    pub w: f32,
}

/// Regrets and strategy sums for one public board on one street.
#[derive(Default)]
struct Store {
    regret: Vec<f32>,
    avg: Vec<f32>,
    /// Expected play of a modelled opponent; empty when there is none.
    model: Vec<f32>,
}

/// How a modelled opponent deviates from equilibrium. See the `exploit` module.
#[derive(Clone, Copy, Debug, Default)]
pub struct Lean {
    /// Log-odds shift for betting when checked to.
    pub bet: f32,
    /// Log-odds shifts for folding and raising when facing a bet.
    pub fold: f32,
    pub raise: f32,
    /// Share of the time the opponent is assumed to follow the model rather than play perfectly.
    pub trust: f32,
}

impl Lean {
    pub fn theta(&self, acts: &[Act], a: usize) -> f32 {
        match (acts[0] == Act::Fold, acts[a]) {
            (_, Act::Fold) => self.fold,
            (_, Act::Call) => 0.0,
            (true, Act::To(_)) => self.raise,
            (false, Act::To(_)) => self.bet,
        }
    }
}

/// Hands of each player in ascending strength on a complete board.
struct Showdown {
    ord: [Vec<(u32, u16)>; 2],
}

pub struct Solver {
    pub spot: Spot,
    pub root: Node,
    hands: [Vec<Hand>; 2],
    /// For each hand of a player, the index of the same combo in the other player's list.
    same: [Vec<u16>; 2],
    street: usize,
    /// Per street: board slot -> store. The root street has one slot, the next 52, then 52 * 52.
    stores: [Vec<Mutex<Store>>; 3],
    size: [usize; 3],
    shows: Vec<Option<Showdown>>,
    /// Suit pairs that can be swapped at the root without changing anything.
    sym: Vec<(u8, u8)>,
    /// swap[(player, suit pair)] -> hand permutation.
    perm: Vec<[Vec<u16>; 2]>,
    /// Chance that both ranges deal compatible hands; normalises values to chips per hand.
    norm: f32,
    pub iters: u32,
    /// The modelled opponent, if any.
    foe: Option<(usize, Lean)>,
    locked: std::collections::HashMap<usize, Vec<f32>>,
    real: std::collections::HashMap<usize, usize>,
}

const NOHAND: u16 = u16::MAX;
const PAIRS: [(u8, u8); 6] = [(0, 1), (0, 2), (0, 3), (1, 2), (1, 3), (2, 3)];

#[inline]
fn swap(c: u8, (x, y): (u8, u8)) -> u8 {
    match c & 3 {
        s if s == x => (c & !3) | y,
        s if s == y => (c & !3) | x,
        _ => c,
    }
}

#[derive(Clone, Copy, PartialEq)]
enum Mode {
    Cfr,
    /// Value of the average strategies / best response against the opponent's average.
    Avg,
    Best,
    /// Average strategies, recording the modelled opponent's expected play along the way.
    Model,
}

struct Ctx {
    mode: Mode,
    /// Regret weights for positive and negative regrets, and the averaging weight decay.
    pos: f32,
    neg: f32,
    gam: f32,
}

impl Ctx {
    /// Weights for iteration `i` of DCFR with alpha 1.5, beta 0.5 and gamma 3.
    fn cfr(i: u32) -> Ctx {
        let t = i as f32;
        Ctx {
            mode: Mode::Cfr,
            pos: t.powf(1.5) / (t.powf(1.5) + 1.0),
            neg: t.sqrt() / (t.sqrt() + 1.0),
            gam: (t / (t + 1.0)).powi(3),
        }
    }
}

impl Solver {
    /// Returns None if either range is empty on this board.
    pub fn new(spot: Spot, sizes: &Sizes, line: &[Act]) -> Option<Solver> {
        Solver::with_sizes(spot, [sizes; 2], line)
    }

    /// Like [`Solver::new`], with different bet sizes for each player.
    pub fn with_sizes(spot: Spot, sizes: [&Sizes; 2], line: &[Act]) -> Option<Solver> {
        let street = spot.board.len().checked_sub(2).filter(|s| (1..=3).contains(s))?;
        let dead = mask(&spot.board);
        let (hands, same, index) = deal_hands(&spot)?;
        let norm: f32 = {
            let w: Vec<f32> = hands[1].iter().map(|h| h.w).collect();
            let c = compat(&hands[0], &hands[1], &same[0], &w);
            hands[0].iter().zip(&c).map(|(h, c)| h.w * c).sum()
        };
        if norm <= 0.0 {
            return None;
        }

        // Suit symmetry of board and ranges.
        let mut sym = vec![];
        let mut perm = vec![];
        for &pr in &PAIRS {
            if mask(&spot.board.iter().map(|&c| swap(c, pr)).collect::<Vec<_>>()) != dead {
                continue;
            }
            let pm = [0, 1].map(|p| {
                hands[p]
                    .iter()
                    .map(|h| {
                        let j = index[p][combo(swap(h.a, pr), swap(h.b, pr))];
                        if j != NOHAND && (hands[p][j as usize].w - h.w).abs() <= 1e-4 * h.w { j } else { NOHAND }
                    })
                    .collect::<Vec<_>>()
            });
            if pm.iter().flatten().all(|&j| j != NOHAND) {
                sym.push(pr);
                perm.push(pm);
            }
        }

        let width = [[hands[0].len(), hands[1].len()]; 3];
        let mut b = Builder { spot: &spot, sizes, line, used: [0; 3], width };
        let root = b.build();
        let size = b.used;
        let real = real_line(&root, &spot, line);

        // Hand orderings for every river that can come.
        let shows: Vec<Option<Showdown>> = {
            let slots = [1usize, 52, 52 * 52][3 - street];
            (0..slots)
                .into_par_iter()
                .map(|i| {
                    let extra: Vec<u8> = match 3 - street {
                        0 => vec![],
                        1 => vec![i as u8],
                        _ if i / 52 < i % 52 => vec![(i / 52) as u8, (i % 52) as u8],
                        _ => return None,
                    };
                    if mask(&extra) & dead != 0 {
                        return None;
                    }
                    let bd = dead | mask(&extra);
                    Some(Showdown {
                        ord: [0, 1].map(|p| {
                            let mut v: Vec<(u32, u16)> = hands[p]
                                .iter()
                                .enumerate()
                                .filter(|(_, h)| bd & (bit(h.a) | bit(h.b)) == 0)
                                .map(|(i, h)| (eval(bd | bit(h.a) | bit(h.b)), i as u16))
                                .collect();
                            v.sort_unstable();
                            v
                        }),
                    })
                })
                .collect()
        };
        let mut stores: [Vec<Mutex<Store>>; 3] = Default::default();
        for s in street..=3 {
            stores[s - 1] = (0..[1, 52, 52 * 52][s - street]).map(|_| Mutex::default()).collect();
        }
        Some(Solver {
            spot,
            root,
            hands,
            same,
            street,
            stores,
            size,
            shows,
            sym,
            perm,
            norm,
            iters: 0,
            foe: None,
            locked: Default::default(),
            real,
        })
    }

    /// Rough memory needed, in bytes, before anything is allocated.
    pub fn memory(&self) -> usize {
        let boards = |s: usize| [1, 49, 49 * 48][s - self.street];
        (self.street..=3).map(|s| self.size[s - 1] * boards(s) * 8).sum()
    }

    /// Fix the strategy at the root-street node reached by child indices `path`.
    /// `p` is hand-major within action: `p[action * hands + hand]`.
    pub fn lock(&mut self, path: &[usize], strat: impl Fn(usize, usize) -> f32) {
        let n = self.at(path);
        let (at, pl, na) = (n.at, n.player, n.acts.len());
        let nh = self.hands[pl].len();
        let mut v = vec![0.0; na * nh];
        for i in 0..nh {
            let row: Vec<f32> = (0..na).map(|a| strat(self.hands[pl][i].combo, a)).collect();
            let sum: f32 = row.iter().sum();
            (0..na).for_each(|a| v[a * nh + i] = if sum > 0.0 { row[a] / sum } else { 1.0 / na as f32 });
        }
        self.locked.insert(at, v);
    }

    /// Drop all locks and start the averages again, keeping what the regrets have learned. Lets a
    /// solved spot be solved again with other locks in a fraction of the time.
    pub fn restart(&mut self) {
        self.locked.clear();
        for s in self.stores.iter_mut().flatten() {
            s.get_mut().unwrap().avg.fill(0.0);
        }
        self.iters = 5;
    }

    /// Node on the root street reached by child indices.
    pub fn at(&self, path: &[usize]) -> &Node {
        path.iter().fold(&self.root, |n, &i| match &n.kids[i] {
            Kid::Node(k) => k,
            _ => panic!("path leaves the street"),
        })
    }

    /// Solve until exploitability is below `target` (fraction of the pot), or limits are hit.
    /// Returns exploitability as a fraction of the pot.
    pub fn solve(&mut self, max_iters: u32, limit: Duration, target: f32) -> f32 {
        let t0 = Instant::now();
        let pot = (self.spot.pot + self.spot.bets[0] + self.spot.bets[1]) as f32;
        let mut ex = f32::MAX;
        let start = self.iters;
        while self.iters < start + max_iters {
            let ctx = Ctx::cfr(self.iters);
            for p in 0..2 {
                self.run(p, &ctx);
            }
            self.iters += 1;
            let k = self.iters - start;
            let out_of_time = t0.elapsed() >= limit;
            if out_of_time || (target > 0.0 && k % 25 == 0) {
                ex = self.exploitability() / pot;
                if out_of_time || ex <= target {
                    return ex;
                }
            }
        }
        if self.iters % 25 != 0 || target <= 0.0 {
            ex = self.exploitability() / pot;
        }
        ex
    }

    /// Turn a finished equilibrium into a best answer to an opponent who leans away from it.
    ///
    /// The opponent plays the modelled strategy with probability `lean.trust` and keeps adapting
    /// optimally otherwise (a restricted Nash response), so a wrong read costs little.
    pub fn exploit(&mut self, foe: usize, lean: Lean, max_iters: u32, limit: Duration) {
        let t0 = Instant::now();
        self.foe = Some((foe, lean));
        self.run(foe, &Ctx { mode: Mode::Model, pos: 1.0, neg: 1.0, gam: 1.0 });
        // The regrets are a good start; the averages belong to the old problem.
        for s in self.stores.iter_mut().flatten() {
            s.get_mut().unwrap().avg.fill(0.0);
        }
        self.iters = 5;
        while self.iters < max_iters && t0.elapsed() < limit {
            let ctx = Ctx::cfr(self.iters);
            (0..2).for_each(|p| drop(self.run(p, &ctx)));
            self.iters += 1;
        }
    }

    fn run(&self, p: usize, ctx: &Ctx) -> Vec<f32> {
        let reach: Vec<f32> = self.hands[1 - p].iter().map(|h| h.w).collect();
        let mut st = self.stores[self.street - 1][0].lock().unwrap();
        self.fit(&mut st, self.street);
        self.walk(&self.root, p, &reach, self.street, 0, ctx, &mut st)
    }

    fn fit(&self, st: &mut Store, street: usize) {
        if st.regret.is_empty() {
            st.regret = vec![0.0; self.size[street - 1]];
            st.avg = vec![0.0; self.size[street - 1]];
        }
    }

    /// Chips per hand each side could gain by playing perfectly, averaged over both.
    pub fn exploitability(&self) -> f32 {
        let c = |mode| Ctx { mode, pos: 1.0, neg: 1.0, gam: 1.0 };
        (0..2).map(|p| self.mean(p, &self.run(p, &c(Mode::Best))) - self.mean(p, &self.run(p, &c(Mode::Avg)))).sum::<f32>()
            / 2.0
    }

    /// Average value of the subgame for a player, in chips.
    pub fn ev(&self, p: usize) -> f32 {
        self.mean(p, &self.run(p, &Ctx { mode: Mode::Avg, pos: 1.0, neg: 1.0, gam: 1.0 }))
    }

    fn mean(&self, p: usize, v: &[f32]) -> f32 {
        self.hands[p].iter().zip(v).map(|(h, v)| h.w * v).sum::<f32>() / self.norm
    }

    #[allow(clippy::too_many_arguments)]
    fn walk(&self, n: &Node, p: usize, opp: &[f32], street: usize, slot: usize, c: &Ctx, st: &mut Store) -> Vec<f32> {
        let nh = self.hands[p].len();
        if opp.iter().all(|&x| x == 0.0) {
            return vec![0.0; nh]; // the opponent never gets here, so nothing can be won or learned
        }
        let na = n.acts.len();
        let me = n.player == p;
        let ns = self.hands[n.player].len();
        let lock = if street == self.street { self.locked.get(&n.at) } else { None };
        // Current (or average) strategy, stored action-major.
        let mut sig = vec![0.0f32; na * ns];
        match lock {
            Some(l) => sig.copy_from_slice(l),
            None if me && c.mode == Mode::Best => {}
            None => {
                let src = if c.mode == Mode::Cfr { &st.regret } else { &st.avg };
                normalize(&src[n.at..n.at + na * ns], ns, &mut sig);
            }
        }
        // A modelled opponent follows the model part of the time, whatever the regrets say.
        if let (Mode::Cfr, Some((f, l)), false) = (c.mode, self.foe, st.model.is_empty()) {
            if f == n.player && lock.is_none() {
                let m = &st.model[n.at..n.at + na * ns];
                sig.iter_mut().zip(m).for_each(|(s, m)| *s = *s * (1.0 - l.trust) + m * l.trust);
            }
        }
        let mut out = vec![0.0f32; nh];
        if me {
            let mut vals: Vec<Vec<f32>> = Vec::with_capacity(na);
            for k in &n.kids {
                vals.push(self.kid(k, p, opp, street, slot, c, st));
            }
            if c.mode == Mode::Best && lock.is_none() {
                out.copy_from_slice(&vals[0]);
                for v in &vals[1..] {
                    out.iter_mut().zip(v).for_each(|(o, &x)| *o = o.max(x));
                }
                return out;
            }
            for (a, v) in vals.iter().enumerate() {
                let s = &sig[a * nh..][..nh];
                for i in 0..nh {
                    out[i] += s[i] * v[i];
                }
            }
            if let (Mode::Model, Some((f, l))) = (c.mode, self.foe) {
                if f == p {
                    if st.model.is_empty() {
                        st.model = vec![0.0; st.regret.len()];
                    }
                    let den = compat(&self.hands[p], &self.hands[1 - p], &self.same[p], opp);
                    let pot = (self.spot.pot + n.put[0] + n.put[1]) as f32;
                    let (mut g, mut q, mut o) = (vec![0.0; na], vec![0.0; na], vec![0.0; na]);
                    for i in 0..nh {
                        for a in 0..na {
                            g[a] = sig[a * nh + i];
                            q[a] = if den[i] > 1e-6 { vals[a][i] / den[i] / pot } else { 0.0 };
                        }
                        crate::exploit::model(&g, &q, |a| l.theta(&n.acts, a), &mut o);
                        (0..na).for_each(|a| st.model[n.at + a * nh + i] = o[a]);
                    }
                }
            }
            if c.mode == Mode::Cfr && lock.is_none() {
                for (a, v) in vals.iter().enumerate() {
                    let r = &mut st.regret[n.at + a * nh..][..nh];
                    for i in 0..nh {
                        let x = r[i];
                        r[i] = x * if x > 0.0 { c.pos } else { c.neg } + v[i] - out[i];
                    }
                }
            }
        } else {
            if c.mode == Mode::Cfr && lock.is_none() {
                // Average the opponent's strategy, weighted by their reach.
                for a in 0..na {
                    let g = &mut st.avg[n.at + a * ns..][..ns];
                    let s = &sig[a * ns..][..ns];
                    for i in 0..ns {
                        g[i] = g[i] * c.gam + s[i] * opp[i];
                    }
                }
            }
            let train = c.mode == Mode::Cfr && street == self.street && lock.is_none();
            let real = if train { self.real.get(&n.at).copied() } else { None };
            for (a, k) in n.kids.iter().enumerate() {
                let r = onward(&sig[a * ns..][..ns], opp, a, real);
                let v = self.kid(k, p, &r, street, slot, c, st);
                out.iter_mut().zip(&v).for_each(|(o, x)| *o += x);
            }
        }
        out
    }

    #[allow(clippy::too_many_arguments)]
    fn kid(&self, k: &Kid, p: usize, opp: &[f32], street: usize, slot: usize, c: &Ctx, st: &mut Store) -> Vec<f32> {
        match k {
            Kid::Node(n) => self.walk(n, p, opp, street, slot, c, st),
            Kid::Fold(f, put) => {
                let mut v = compat(&self.hands[p], &self.hands[1 - p], &self.same[p], opp);
                // The folder's unmatched opponent bet comes straight back, so it is not raked.
                let m = put[0].min(put[1]);
                let pot = (self.spot.pot + 2 * m) as f32;
                let x = if *f == p { -put[p] as f32 } else { pot - self.spot.rake.of(pot) - m as f32 };
                v.iter_mut().for_each(|v| *v *= x);
                v
            }
            Kid::Show(put) => self.runout(p, opp, street, slot, *put),
            Kid::Deal(n, _) => self.chance(p, opp, street, slot, &|slot2, r| {
                let mut s2 = self.stores[street][slot2].lock().unwrap();
                self.fit(&mut s2, street + 1);
                self.walk(n, p, r, street + 1, slot2, c, &mut s2)
            }),
        }
    }

    fn slot_mask(&self, street: usize, slot: usize) -> u64 {
        match street - self.street {
            0 => 0,
            1 => bit(slot as u8),
            _ => bit((slot / 52) as u8) | bit((slot % 52) as u8),
        }
    }

    /// Average over the next card. Suits that are interchangeable are solved once and permuted.
    fn chance(&self, p: usize, opp: &[f32], street: usize, slot: usize, f: &(dyn Fn(usize, &[f32]) -> Vec<f32> + Sync)) -> Vec<f32> {
        let extra = self.slot_mask(street, slot);
        let dead = mask(&self.spot.board) | extra;
        // Symmetries that also fix the cards dealt since the root.
        let ok: Vec<usize> = (0..self.sym.len())
            .filter(|&i| street == self.street || {
                let c = slot as u8;
                swap(c, self.sym[i]) == c
            })
            .collect();
        let mut reps: Vec<(u8, Vec<usize>)> = vec![];
        for c in (0..52u8).filter(|&c| dead & bit(c) == 0) {
            match ok.iter().find(|&&i| swap(c, self.sym[i]) < c) {
                Some(&i) => {
                    // Chase to the smallest equivalent suit through one swap; reps are visited first.
                    let r = swap(c, self.sym[i]);
                    match reps.iter_mut().find(|x| x.0 == r) {
                        Some(x) => x.1.push(i),
                        None => reps.push((c, vec![])),
                    }
                }
                None => reps.push((c, vec![])),
            }
        }
        let left = 52 - dead.count_ones() as usize;
        // Each player holds two of the unseen cards.
        let w = 1.0 / (left - 4) as f32;
        let nh = self.hands[p].len();
        let one = |(c, eq): &(u8, Vec<usize>)| {
            let b = bit(*c);
            let r: Vec<f32> = opp
                .iter()
                .zip(&self.hands[1 - p])
                .map(|(&x, h)| if b & (bit(h.a) | bit(h.b)) != 0 { 0.0 } else { x })
                .collect();
            let s2 = if street == self.street { *c as usize } else { slot * 52 + *c as usize };
            let v = f(s2, &r);
            let mut out = vec![0.0f32; nh];
            for (i, h) in self.hands[p].iter().enumerate() {
                if b & (bit(h.a) | bit(h.b)) == 0 {
                    out[i] = v[i] * w;
                }
            }
            if !eq.is_empty() {
                let base = out.clone();
                for &e in eq {
                    let pm = &self.perm[e][p];
                    (0..nh).for_each(|i| out[i] += base[pm[i] as usize]);
                }
            }
            out
        };
        let sum = |mut a: Vec<f32>, b: Vec<f32>| {
            a.iter_mut().zip(&b).for_each(|(x, y)| *x += y);
            a
        };
        if street == self.street {
            reps.par_iter().map(one).reduce(|| vec![0.0; nh], sum)
        } else {
            reps.iter().map(one).fold(vec![0.0; nh], sum)
        }
    }

    fn runout(&self, p: usize, opp: &[f32], street: usize, slot: usize, put: [i32; 2]) -> Vec<f32> {
        if street < 3 {
            // Slots are keyed by deal order, which the recursion keeps consistent.
            return self.chance(p, opp, street, slot, &|s2, r| self.runout(p, r, street + 1, s2, put));
        }
        let i = match 3 - self.street {
            2 => {
                let (a, b) = (slot / 52, slot % 52);
                a.min(b) * 52 + a.max(b)
            }
            _ => slot,
        };
        let sd = self.shows[i].as_ref().unwrap();
        let m = put[0].min(put[1]);
        let pot = (self.spot.pot + 2 * m) as f32;
        let net = pot - self.spot.rake.of(pot);
        let (win, lose) = (net - m as f32, -m as f32);
        let tie = net * 0.5 - m as f32;
        showdown(&self.hands[p], &self.hands[1 - p], &sd.ord[p], &sd.ord[1 - p], &self.same[p], opp, win, tie, lose)
    }

    /// Average strategy for a combo at a root-street node: one frequency per action.
    pub fn strategy(&self, path: &[usize], combo: usize) -> Option<Vec<f32>> {
        let n = self.at(path);
        let nh = self.hands[n.player].len();
        let i = self.hands[n.player].iter().position(|h| h.combo == combo)?;
        if let Some(l) = self.locked.get(&n.at) {
            return Some((0..n.acts.len()).map(|a| l[a * nh + i]).collect());
        }
        let st = self.stores[self.street - 1][0].lock().unwrap();
        let v: Vec<f32> = (0..n.acts.len()).map(|a| st.avg.get(n.at + a * nh + i).copied().unwrap_or(0.0)).collect();
        let sum: f32 = v.iter().sum();
        Some(v.iter().map(|x| if sum > 0.0 { x / sum } else { 1.0 / v.len() as f32 }).collect())
    }

    /// Strategy of the whole range at a root-street node: (combo, weight, frequencies).
    pub fn range_strategy(&self, path: &[usize]) -> Vec<(usize, f32, Vec<f32>)> {
        let p = self.at(path).player;
        self.hands[p].iter().map(|h| (h.combo, h.w, self.strategy(path, h.combo).unwrap())).collect()
    }

    /// Value in chips of each root action for each hand of the player to act at the root.
    pub fn action_values(&self) -> Vec<(usize, Vec<f32>)> {
        let p = self.root.player;
        let c = Ctx { mode: Mode::Avg, pos: 1.0, neg: 1.0, gam: 1.0 };
        let opp: Vec<f32> = self.hands[1 - p].iter().map(|h| h.w).collect();
        let den = compat(&self.hands[p], &self.hands[1 - p], &self.same[p], &opp);
        let mut st = self.stores[self.street - 1][0].lock().unwrap();
        self.fit(&mut st, self.street);
        let v: Vec<Vec<f32>> =
            self.root.kids.iter().map(|k| self.kid(k, p, &opp, self.street, 0, &c, &mut st)).collect();
        self.hands[p]
            .iter()
            .enumerate()
            .map(|(i, h)| (h.combo, v.iter().map(|v| v[i] / den[i].max(1e-9)).collect()))
            .collect()
    }
}

/// Each player's possible hands, and for each the index of the same combo on the other side.
#[allow(clippy::type_complexity)]
pub(crate) fn deal_hands(spot: &Spot) -> Option<([Vec<Hand>; 2], [Vec<u16>; 2], [Vec<u16>; 2])> {
    let dead = mask(&spot.board);
    let hands = [0, 1].map(|p| {
        let r = &spot.ranges[p];
        let top = r.iter().copied().fold(0.0, f32::max);
        (0..NC)
            .filter(|&i| r[i] > top * 1e-3)
            .map(|i| Hand { combo: i, a: COMBOS[i].0, b: COMBOS[i].1, w: r[i] / top })
            .filter(|h| dead & (bit(h.a) | bit(h.b)) == 0)
            .collect::<Vec<_>>()
    });
    if hands.iter().any(|h| h.is_empty()) {
        return None;
    }
    let index = [0, 1].map(|p| {
        let mut t = vec![NOHAND; NC];
        hands[p].iter().enumerate().for_each(|(i, h)| t[h.combo] = i as u16);
        t
    });
    let same = [0, 1].map(|p: usize| hands[p].iter().map(|h| index[1 - p][h.combo]).collect::<Vec<_>>());
    Some((hands, same, index))
}

/// One step from the root towards a later decision.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Step {
    Act(usize),
    Card(Card),
}

/// A decision somewhere in a solved tree, with the exact value of every option.
pub struct Probe {
    pub player: usize,
    pub acts: Vec<Act>,
    /// Totals put in since the root by each player, and the part of it from earlier streets.
    pub put: [i32; 2],
    pub before: i32,
    pub hands: Vec<ProbeHand>,
}

pub struct ProbeHand {
    pub combo: usize,
    /// Weight of the hand in the player's range at this point.
    pub reach: f32,
    pub strategy: Vec<f32>,
    /// Net chips from the root for each action, both sides playing the solution afterwards.
    pub values: Vec<f32>,
}

impl Solver {
    /// Inspect any decision, on any street of the solved tree. None if the steps end the hand, or
    /// lead to a card that was solved only as the mirror image of another suit.
    pub fn probe(&self, steps: &[Step]) -> Option<Probe> {
        self.inspect(steps, true)
    }

    /// Like [`Solver::probe`]; without `values` it skips the costly part and leaves them empty.
    pub fn inspect(&self, steps: &[Step], values: bool) -> Option<Probe> {
        let c = Ctx { mode: Mode::Avg, pos: 1.0, neg: 1.0, gam: 1.0 };
        let mut reach = [0, 1].map(|p: usize| self.hands[p].iter().map(|h| h.w).collect::<Vec<f32>>());
        let (mut n, mut street, mut slot) = (&self.root, self.street, 0);
        let mut deal: Option<&Node> = None;
        let mut before = 0;
        let sigma = |n: &Node, street: usize, slot: usize| -> Option<Vec<f32>> {
            let nh = self.hands[n.player].len();
            if let Some(l) = self.locked.get(&n.at).filter(|_| street == self.street) {
                return Some(l.clone());
            }
            let st = self.stores[street - 1][slot].lock().unwrap();
            let mut out = vec![0.0; n.acts.len() * nh];
            normalize(st.avg.get(n.at..n.at + out.len())?, nh, &mut out);
            Some(out)
        };
        for step in steps {
            match (*step, deal) {
                (Step::Act(i), None) => {
                    if i >= n.acts.len() {
                        return None;
                    }
                    let s = sigma(n, street, slot)?;
                    let nh = self.hands[n.player].len();
                    reach[n.player].iter_mut().zip(&s[i * nh..]).for_each(|(r, s)| *r *= s);
                    match n.kids.get(i)? {
                        Kid::Node(k) => n = k,
                        Kid::Deal(k, put) => {
                            before = put[0];
                            deal = Some(k);
                        }
                        _ => return None,
                    }
                }
                (Step::Card(c), Some(k)) => {
                    if (mask(&self.spot.board) | self.slot_mask(street, slot)) & bit(c) != 0 {
                        return None;
                    }
                    slot = if street == self.street { c as usize } else { slot * 52 + c as usize };
                    street += 1;
                    (n, deal) = (k, None);
                    for p in 0..2 {
                        for (r, h) in reach[p].iter_mut().zip(&self.hands[p]) {
                            if h.a == c || h.b == c {
                                *r = 0.0;
                            }
                        }
                    }
                }
                _ => return None,
            }
        }
        if deal.is_some() {
            return None;
        }
        let s = sigma(n, street, slot)?;
        let p = n.player;
        let den = compat(&self.hands[p], &self.hands[1 - p], &self.same[p], &reach[1 - p]);
        let mut st = self.stores[street - 1][slot].lock().unwrap();
        let v: Vec<Vec<f32>> = n
            .kids
            .iter()
            .filter(|_| values)
            .map(|k| self.kid(k, p, &reach[1 - p], street, slot, &c, &mut st))
            .collect();
        let nh = self.hands[p].len();
        let hands = (0..nh)
            .filter(|&i| reach[p][i] > 0.0 && den[i] > 1e-6)
            .map(|i| ProbeHand {
                combo: self.hands[p][i].combo,
                reach: reach[p][i],
                strategy: (0..n.acts.len()).map(|a| s[a * nh + i]).collect(),
                values: v.iter().map(|v| v[i] / den[i]).collect(),
            })
            .collect();
        Some(Probe { player: p, acts: n.acts.clone(), put: n.put, before, hands })
    }
}

/// Turn non-negative parts into per-hand distributions (uniform where all are zero).
fn normalize(src: &[f32], nh: usize, out: &mut [f32]) {
    let na = src.len() / nh;
    let mut sum = vec![0.0f32; nh];
    for a in 0..na {
        let (s, o) = (&src[a * nh..][..nh], &mut out[a * nh..][..nh]);
        for i in 0..nh {
            o[i] = s[i].max(0.0);
            sum[i] += o[i];
        }
    }
    let u = 1.0 / na as f32;
    for a in 0..na {
        let o = &mut out[a * nh..][..nh];
        for i in 0..nh {
            o[i] = if sum[i] > 0.0 { o[i] / sum[i] } else { u };
        }
    }
}

/// Total opponent reach compatible with each of our hands.
pub(crate) fn compat(me: &[Hand], other: &[Hand], same: &[u16], opp: &[f32]) -> Vec<f32> {
    let mut tot = 0.0f64;
    let mut by = [0.0f64; 52];
    for (h, &x) in other.iter().zip(opp) {
        let x = x as f64;
        tot += x;
        by[h.a as usize] += x;
        by[h.b as usize] += x;
    }
    me.iter()
        .zip(same)
        .map(|(h, &s)| {
            let own = if s == NOHAND { 0.0 } else { opp[s as usize] as f64 };
            (tot - by[h.a as usize] - by[h.b as usize] + own) as f32
        })
        .collect()
}

#[allow(clippy::too_many_arguments)]
pub(crate) fn showdown(
    me: &[Hand],
    other: &[Hand],
    mo: &[(u32, u16)],
    oo: &[(u32, u16)],
    same: &[u16],
    opp: &[f32],
    win: f32,
    tie: f32,
    lose: f32,
) -> Vec<f32> {
    let mut out = vec![0.0f32; me.len()];
    let mut all = 0.0f64;
    let mut all_by = [0.0f64; 52];
    for &(_, j) in oo {
        let (h, x) = (&other[j as usize], opp[j as usize] as f64);
        all += x;
        all_by[h.a as usize] += x;
        all_by[h.b as usize] += x;
    }
    // Reach strictly weaker than us, and weaker or equal.
    let (mut lt, mut le) = (0.0f64, 0.0f64);
    let (mut lt_by, mut le_by) = ([0.0f64; 52], [0.0f64; 52]);
    let (mut i, mut j, mut k) = (0, 0, 0);
    while i < mo.len() {
        let s = mo[i].0;
        while j < oo.len() && oo[j].0 < s {
            let (h, x) = (&other[oo[j].1 as usize], opp[oo[j].1 as usize] as f64);
            lt += x;
            lt_by[h.a as usize] += x;
            lt_by[h.b as usize] += x;
            j += 1;
        }
        while k < oo.len() && oo[k].0 <= s {
            let (h, x) = (&other[oo[k].1 as usize], opp[oo[k].1 as usize] as f64);
            le += x;
            le_by[h.a as usize] += x;
            le_by[h.b as usize] += x;
            k += 1;
        }
        while i < mo.len() && mo[i].0 == s {
            let m = mo[i].1 as usize;
            let (a, b) = (me[m].a as usize, me[m].b as usize);
            // The identical combo ties with us and was subtracted twice via its two cards.
            let own = if same[m] == NOHAND { 0.0 } else { opp[same[m] as usize] as f64 };
            let w = lt - lt_by[a] - lt_by[b];
            let e = le - le_by[a] - le_by[b] + own;
            let t = all - all_by[a] - all_by[b] + own;
            out[m] = (w * win as f64 + (e - w) * tie as f64 + (t - e) * lose as f64) as f32;
            i += 1;
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn spot(board: &str, r0: &str, r1: &str, pot: i32, stack: i32) -> Spot {
        Spot {
            board: parse_cards(board).unwrap(),
            pot,
            stacks: [stack; 2],
            bets: [0; 2],
            to_act: 0,
            raises: 0,
            ranges: [parse_range(r0).unwrap(), parse_range(r1).unwrap()],
            rake: Rake::NONE,
        }
    }
    const LONG: Duration = Duration::from_secs(60);

    /// The textbook half-street game: a polar range bets pot against a bluff-catcher.
    /// Nuts always bet, one bluff for every two value bets, and the catcher calls half the time.
    #[test]
    fn polar_vs_bluffcatcher() {
        // Equal combos of nuts (AA, 3 left on this board) and air (three 4-3 combos).
        let sp = spot("Ah9c8d2s2h", "KK", "AA,4c3c,4d3d,4s3s", 1000, 1000);
        let mut sz = Sizes { allin_spr: 0.0, ..Default::default() };
        sz.bet[2] = vec![1.0];
        let mut s = Solver::new(sp, &sz, &[]).unwrap();
        let ex = s.solve(3000, LONG, 0.0005);
        assert!(ex < 0.002, "exploitability {ex}");
        // KK checks, then the polar player acts at child 0.
        let f = |c: &str| {
            let h = parse_cards(c).unwrap();
            combo(h[0], h[1])
        };
        let bet = |h: &str| s.strategy(&[0], f(h)).unwrap()[1];
        assert!(bet("AcAd") > 0.98);
        let bluff = (bet("4c3c") + bet("4d3d") + bet("4s3s")) / 3.0;
        assert!((bluff - 0.5).abs() < 0.04, "bluff {bluff}");
        let r = s.range_strategy(&[0, 1]);
        let call: f32 = r.iter().map(|x| x.2[1]).sum::<f32>() / r.len() as f32;
        assert!((call - 0.5).abs() < 0.04, "call {call}");
    }

    /// Without rake the two players' values must add up to the pot.
    #[test]
    fn values_sum_to_pot_and_solve_converges() {
        let sp = spot("Th9h4c2d", "22+,A2s+,KTo+,QTs+,87s,76s", "55+,A8s+,AJo+,KQs,JTs,T9s", 600, 1500);
        let mut s = Solver::new(sp, &Sizes::default(), &[]).unwrap();
        let ex = s.solve(300, LONG, 0.004);
        assert!(ex < 0.005, "exploitability {ex}");
        assert!((s.ev(0) + s.ev(1) - 600.0).abs() < 1.0, "{} {}", s.ev(0), s.ev(1));
    }

    /// Suit isomorphism is an optimisation only: switching it off gives the same answer.
    #[test]
    fn isomorphism_is_exact() {
        let run = |off: bool| {
            let sp = spot("Th9h4h2h", "22+,A8s+,KQo", "55+,ATs+,AQo", 600, 900);
            let mut s = Solver::new(sp, &Sizes::default(), &[]).unwrap();
            assert!(!s.sym.is_empty());
            if off {
                s.sym.clear();
            }
            s.solve(40, LONG, 0.0);
            (s.ev(0), s.exploitability())
        };
        let (a, b) = (run(false), run(true));
        assert!((a.0 - b.0).abs() < 0.05 && (a.1 - b.1).abs() < 0.05, "{a:?} {b:?}");
    }

    /// All-in equity on the turn agrees with direct enumeration.
    #[test]
    fn runout_equity() {
        let mut sp = spot("Th9h4c2d", "AhKh", "TcTd", 1000, 500);
        sp.bets = [500, 0];
        sp.stacks = [0, 500];
        sp.to_act = 1;
        sp.raises = 1;
        let s = Solver::new(sp, &Sizes::default(), &[]).unwrap();
        let v = s.action_values();
        // Hero (villain here) calls 500 to win a 2000 pot; count rivers directly.
        let bd = mask(&parse_cards("Th9h4c2d").unwrap());
        let (x, y) = (mask(&parse_cards("AhKh").unwrap()), mask(&parse_cards("TcTd").unwrap()));
        let r: Vec<f32> = (0..52)
            .filter(|&c| (bd | x | y) & bit(c) == 0)
            .map(|c| (eval(bd | y | bit(c)) > eval(bd | x | bit(c))) as u32 as f32)
            .collect();
        let eq = r.iter().sum::<f32>() / r.len() as f32;
        assert_eq!(s.root.acts, vec![Act::Fold, Act::Call]);
        assert!((v[0].1[1] - (2000.0 * eq - 500.0)).abs() < 0.5, "{} {}", v[0].1[1], eq);
        assert_eq!(v[0].1[0], 0.0);
    }

    /// Against a player who will not fold we stop bluffing; against one who folds too much we
    /// always bluff. Either way we must earn more from that player than the GTO strategy does.
    #[test]
    fn exploits_overcallers_and_overfolders() {
        let f = |c: &str| {
            let h = parse_cards(c).unwrap();
            combo(h[0], h[1])
        };
        for (fold, bluffs) in [(-2.5, false), (2.5, true)] {
            let sp = || spot("Ah9c8d2s2h", "KK", "AA,4c3c,4d3d,4s3s", 1000, 1000);
            let mut sz = Sizes { allin_spr: 0.0, ..Default::default() };
            sz.bet[2] = vec![1.0];
            let lean = Lean { fold, trust: 0.9, ..Default::default() };
            let mut s = Solver::new(sp(), &sz, &[]).unwrap();
            s.solve(1000, LONG, 0.0005);
            // What GTO earns when the opponent really does play the model.
            let mut base = Solver::new(sp(), &sz, &[]).unwrap();
            base.solve(1000, LONG, 0.0005);
            s.exploit(0, lean, 1500, LONG);
            let b = s.strategy(&[0], f("4c3c")).unwrap()[1];
            assert_eq!(b > 0.5, bluffs, "fold lean {fold}: bluffs {b}");
            assert!((b - bluffs as u32 as f32).abs() < 0.1, "{b}");
            assert!(s.strategy(&[0], f("AcAd")).unwrap()[1] > 0.95);
            assert!(s.ev(1) > base.ev(1) + 5.0, "{} {}", s.ev(1), base.ev(1));
        }
    }

    /// Values read off deep in the tree are consistent with the solution that produced them.
    #[test]
    fn probe_is_consistent() {
        let sp = spot("Th9h4c2d", "22+,A8s+,KQo,87s", "55+,ATs+,AQo,JTs", 600, 900);
        let mut s = Solver::new(sp, &Sizes::default(), &[]).unwrap();
        s.solve(400, LONG, 0.001);
        let root = s.probe(&[]).unwrap();
        let (mut ev, mut w) = (0.0, 0.0);
        for (h, (c, v)) in root.hands.iter().zip(s.action_values()) {
            assert_eq!(h.combo, c);
            assert!(h.values.iter().zip(&v).all(|(a, b)| (a - b).abs() < 0.01));
            ev += h.reach * h.values.iter().zip(&h.strategy).map(|(a, b)| a * b).sum::<f32>();
            w += h.reach;
        }
        assert!((ev / w - s.ev(0)).abs() < 25.0);
        // Check, check, river card: frequent actions must be close to the best one.
        let river = s.probe(&[Step::Act(0), Step::Act(0), Step::Card(parse_cards("Ks").unwrap()[0])]).unwrap();
        let loss: f32 = river
            .hands
            .iter()
            .map(|h| {
                let best = h.values.iter().copied().fold(f32::MIN, f32::max);
                h.reach * h.values.iter().zip(&h.strategy).map(|(v, p)| p * (best - v)).sum::<f32>()
            })
            .sum::<f32>()
            / river.hands.iter().map(|h| h.reach).sum::<f32>();
        assert!(loss < 12.0, "average loss {loss} chips in a 600 pot");
    }

    #[test]
    fn real_bet_sizes_get_their_own_branch() {
        let sp = spot("Th9h4c2d7s", "random", "random", 600, 5000);
        let s = Solver::new(sp, &Sizes::default(), &[Act::To(777), Act::To(2345)]).unwrap();
        let i = s.root.acts.iter().position(|&a| a == Act::To(777)).unwrap();
        assert!(s.at(&[i]).acts.contains(&Act::To(2345)));
    }
}
