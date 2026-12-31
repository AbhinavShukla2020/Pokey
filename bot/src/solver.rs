//! Exact heads-up postflop solver: range against range, every combo distinct, no card
//! abstraction. Vector-form Discounted CFR over a betting tree, with best-response exploitability
//! so the quality of any solution is measured rather than assumed.
//!
//! Player 0 is out of position. Amounts are chips; values are net chips from the subgame root,
//! where the pot already in the middle belongs to nobody.

use crate::cards::*;
use crate::eval::{bit, mask};
use crate::game::Rake;
use crate::kernel::*;
use crate::pack;
use rayon::prelude::*;
use std::sync::{Mutex, OnceLock};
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

/// Regrets and strategy sums for one public board on one street. On the river only the hands that the
/// board leaves possible are kept, weakest first.
#[derive(Default)]
struct Store {
    regret: Vec<f32>,
    avg: Vec<f32>,
    /// Used instead of the two above unless the solver has [`Width::Full`] numbers. See [`pack`].
    regret16: Vec<i16>,
    avg16: Vec<u16>,
    /// Per row of regrets.
    scale: Vec<pack::Scale>,
    /// Expected play of a modelled opponent; empty when there is none.
    model: Vec<f32>,
}

impl Store {
    fn is_empty(&self) -> bool {
        self.avg.is_empty() && self.avg16.is_empty()
    }

    /// Give twins the same regrets, or averages, at one decision. Packed rows have one scale for all hands, so their numbers can be
    /// copied as they are.
    fn mirror_regrets(&mut self, at: usize, na: usize, n: usize, twins: &[[u16; 2]]) {
        mirror(&mut self.regret, at, na, n, twins);
        mirror(&mut self.regret16, at, na, n, twins);
    }
    fn mirror_averages(&mut self, at: usize, na: usize, n: usize, twins: &[[u16; 2]]) {
        mirror(&mut self.avg, at, na, n, twins);
        mirror(&mut self.avg16, at, na, n, twins);
    }

    fn reserve(&mut self, width: Width, rows: usize, len: usize) {
        match width {
            Width::Full => (self.regret, self.avg) = (vec![0.0; len], vec![0.0; len]),
            Width::Half => (self.regret16, self.avg16, self.scale) = (vec![0; len], vec![0; len], vec![[0.0; 2]; rows]),
        }
    }

    /// A decision's numbers, `len` from `at` on, and the scales of its rows.
    fn packed(&self, at: usize, len: usize, row: usize, rows: usize) -> pack::Packed<'_> {
        pack::Packed { reg: &self.regret16[at..][..len], avg: &self.avg16[at..][..len], k: &self.scale[row..][..rows] }
    }

    fn bytes(&self) -> usize {
        4 * (self.regret.len() + self.avg.len() + self.model.len()) + 2 * (self.regret16.len() + self.avg16.len()) + 8 * self.scale.len()
    }

    /// Everything learned as one list of numbers, for another solver of the same spot and width.
    fn unload(self) -> Vec<f32> {
        if self.is_empty() {
            return vec![];
        }
        let scale = self.scale.iter().flatten().copied();
        let (regret, avg) = (self.regret16.iter().map(|&x| x as f32), self.avg16.iter().map(|&x| x as f32));
        // Only one width is in use.
        self.regret.iter().copied().chain(self.avg.iter().copied()).chain(scale).chain(regret).chain(avg).collect()
    }

    fn reload(width: Width, rows: usize, from: &[f32]) -> Store {
        let mut s = Store::default();
        if from.is_empty() {
            return s;
        }
        let (scale, rest) = from.split_at(if width == Width::Half { 2 * rows } else { 0 });
        let (regret, avg) = rest.split_at(rest.len() / 2);
        match width {
            Width::Full => (s.regret, s.avg) = (regret.to_vec(), avg.to_vec()),
            Width::Half => {
                s.scale = scale.chunks_exact(2).map(|k| [k[0], k[1]]).collect();
                s.regret16 = regret.iter().map(|&x| x as i16).collect();
                s.avg16 = avg.iter().map(|&x| x as u16).collect();
            }
        }
        s
    }

    fn forget_averages(&mut self) {
        self.avg.fill(0.0);
        self.avg16.fill(0);
        self.scale.iter_mut().for_each(|k| k[1] = 0.0);
    }
}

/// Size of the numbers in the solver's tables.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Width {
    /// 32 bits; used unless something else is asked for.
    Full,
    /// 16 bits, for half the memory; some spots need more rounds with it (bot/eval/DEVICE-SPEED.md).
    Half,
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

mod against;
mod share;
pub use against::{Against, Play, Reply};

/// One decision, with its rows in the tables of its street. Rows of reach are numbered separately for
/// each player being updated: that player's own choices do not change the other's reach, so all
/// of them share a row.
struct Dec {
    player: usize,
    /// Same as [`Node::at`].
    key: usize,
    /// Rows of regrets before this decision, by whose they are.
    before: [usize; 2],
    acts: Vec<Act>,
    /// Pot including all bets.
    pot: f32,
    reach: [usize; 2],
    val: usize,
    /// First rows of the actions; the others follow. For our own decision all share `reach`.
    kid_reach: [usize; 2],
    kid_val: usize,
}

/// Endings that see the same reach of the opponent, each worth `a * won + b * all`. See [`Board::price`].
struct Term {
    reach: usize,
    show: bool,
    uses: Vec<(usize, f32, f32)>,
}

/// What one card brought: which roots of its street were reached, their values, and those of the best answer if asked for.
struct Dealt {
    live: Vec<bool>,
    val: Vec<f32>,
    top: Vec<f32>,
}

/// Betting is over for the street but not the hand.
struct Next {
    reach: [usize; 2],
    val: usize,
}

/// Trees worked through together, sharing rows of the tables with other groups.
struct Group {
    decs: std::ops::Range<usize>,
    /// Endings per player updated, those with a showdown first.
    terms: [Vec<Term>; 2],
}

/// Everything that can happen on one street, whatever the cards: one root for each way in.
/// Row `i` of every table belongs to root `i`.
#[derive(Default)]
struct Plan {
    roots: usize,
    decs: Vec<Dec>,
    groups: Vec<Group>,
    /// The `i`-th leads to root `i` of the next street.
    nexts: Vec<Next>,
    rows: [usize; 2],
    reach: usize,
    val: usize,
}

/// River trees are taken in groups of about this many rows, to stay within fast memory.
const GROUP: usize = 48;

#[derive(Clone, Copy)]
enum Root<'a> {
    Tree(&'a Node),
    /// All the money is in; only cards are to come.
    Show([i32; 2]),
}

struct Planner<'a> {
    spot: &'a Spot,
    river: bool,
    out: Plan,
    terms: [Vec<Term>; 2],
    /// Rows used by the current group.
    reach: [usize; 2],
    val: usize,
    next: Vec<Root<'a>>,
}

impl<'a> Planner<'a> {
    fn street(spot: &'a Spot, river: bool, roots: &[Root<'a>]) -> (Plan, Vec<Root<'a>>) {
        let r = roots.len();
        let mut s = Planner { spot, river, out: Plan { roots: r, ..Default::default() }, terms: Default::default(), reach: [r; 2], val: r, next: vec![] };
        let mut first = 0;
        for (i, x) in roots.iter().enumerate() {
            match x {
                Root::Tree(n) => s.grow(n, [i; 2], i),
                Root::Show(put) => s.leaf(Root::Show(*put), [i; 2], i),
            }
            if i + 1 == r || river && s.reach[0].max(s.reach[1]) > r + GROUP {
                let mut terms = std::mem::take(&mut s.terms);
                terms.iter_mut().for_each(|t| t.sort_by_key(|t| !t.show));
                s.out.groups.push(Group { decs: first..s.out.decs.len(), terms });
                first = s.out.decs.len();
                (s.reach, s.val) = ([r; 2], r);
            }
        }
        (s.out, s.next)
    }

    fn term(&mut self, p: usize, reach: usize, show: bool, u: (usize, f32, f32)) {
        match self.terms[p].iter_mut().rev().find(|t| t.reach == reach) {
            Some(t) => {
                t.show |= show;
                t.uses.push(u);
            }
            None => self.terms[p].push(Term { reach, show, uses: vec![u] }),
        }
    }

    fn leaf(&mut self, x: Root<'a>, reach: [usize; 2], val: usize) {
        match x {
            Root::Show(put) if self.river => {
                let m = put[0].min(put[1]);
                let pot = (self.spot.pot + 2 * m) as f32;
                let half = (pot - self.spot.rake.of(pot)) * 0.5;
                (0..2).for_each(|p| self.term(p, reach[p], true, (val, half, -m as f32)));
            }
            x => {
                self.next.push(x);
                self.out.nexts.push(Next { reach, val });
            }
        }
    }

    fn grow(&mut self, n: &'a Node, reach: [usize; 2], val: usize) {
        let na = n.kids.len();
        let kid_reach = [0, 1].map(|p| if n.player == p { reach[p] } else { self.reach[p] });
        self.reach[1 - n.player] += na;
        let kid_val = self.val;
        self.val += na;
        for p in 0..2 {
            self.out.reach = self.out.reach.max(self.reach[p]);
        }
        self.out.val = self.out.val.max(self.val);
        self.out.decs.push(Dec {
            player: n.player,
            key: n.at,
            before: self.out.rows,
            acts: n.acts.clone(),
            pot: (self.spot.pot + n.put[0] + n.put[1]) as f32,
            reach,
            val,
            kid_reach,
            kid_val,
        });
        self.out.rows[n.player] += na;
        for (a, k) in n.kids.iter().enumerate() {
            let r = [0, 1].map(|p| if n.player == p { reach[p] } else { kid_reach[p] + a });
            let v = kid_val + a;
            match k {
                Kid::Node(k) => self.grow(k, r, v),
                Kid::Deal(k, _) => self.leaf(Root::Tree(k), r, v),
                Kid::Show(put) => self.leaf(Root::Show(*put), r, v),
                Kid::Fold(f, put) => {
                    // The folder's unmatched opponent bet comes straight back, so it is not raked.
                    let m = put[0].min(put[1]);
                    let pot = (self.spot.pot + 2 * m) as f32;
                    for p in 0..2 {
                        let x = if *f == p { -put[p] as f32 } else { pot - self.spot.rake.of(pot) - m as f32 };
                        self.term(p, r[p], false, (v, 0.0, x));
                    }
                }
            }
        }
    }
}

/// Working tables of one street.
#[derive(Default)]
struct Tab {
    reach: Vec<f32>,
    /// Rows of reach that are not all zero.
    live: Vec<bool>,
    val: Vec<f32>,
    /// Values of the best answer, once asked for.
    top: Vec<f32>,
    x: Vec<F>,
    won: Vec<F>,
    all: Vec<F>,
    /// Regrets of one decision before they are packed.
    tmp: Vec<f32>,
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
    /// From the root street on: what can happen, and working tables to be used again.
    plans: Vec<Plan>,
    tabs: [Mutex<Vec<Tab>>; 3],
    /// Hands per row of the working tables.
    wide: usize,
    boards: Vec<Option<Board>>,
    /// Suit pairs that can be swapped at the root without changing anything.
    sym: Vec<(u8, u8)>,
    /// swap[(player, suit pair)] -> hand permutation.
    perm: Vec<[Vec<u16>; 2]>,
    /// For the root and each turn card, where suits are alike: every hand's first look-alike, by player.
    /// See [`Solver::alike`].
    twins: Vec<Option<Twins>>,
    /// The same for the rivers, in the order of their rows, each worked out when it is first dealt.
    river_twins: Vec<OnceLock<Option<Twins>>>,
    /// Work out the solution's values and those of the best answer one after the other, not in one go: more work each time the
    /// distance is measured, and one table less. In a browser, for phones.
    apart: bool,
    /// Chance that both ranges deal compatible hands; normalises values to chips per hand.
    norm: f32,
    pub iters: u32,
    width: Width,
    /// Value for each player if worked out since the averages last changed.
    worth: Mutex<[Option<f32>; 2]>,
    /// The same for [`Solver::exploitability`].
    gain: Mutex<Option<f32>>,
    part: share::Part,
    /// The modelled opponent, if any.
    foe: Option<(usize, Lean)>,
    locked: std::collections::HashMap<usize, Vec<f32>>,
    real: std::collections::HashMap<usize, usize>,
}

/// For each hand the most of any action.
fn highest(vals: &[f32], w: usize, out: &mut [f32]) {
    out.copy_from_slice(&vals[..out.len()]);
    for v in vals.chunks_exact(w).skip(1) {
        out.iter_mut().zip(v).for_each(|(o, &x)| *o = if x > *o { x } else { *o });
    }
}

/// By player: hands with an earlier look-alike, and that hand.
type Twins = [Box<[[u16; 2]]>; 2];

/// From every hand's first look-alike, which may be the hand itself.
fn pairs(first: &[u16]) -> Box<[[u16; 2]]> {
    first.iter().enumerate().filter(|x| x.0 != *x.1 as usize).map(|(i, &j)| [i as u16, j]).collect()
}

/// Copy each first look-alike's numbers to the others, in `na` rows of `n` that start `at`. A table that is not used is empty.
fn mirror<T: Copy>(x: &mut [T], at: usize, na: usize, n: usize, twins: &[[u16; 2]]) {
    if !x.is_empty() {
        for row in x[at..][..na * n].chunks_exact_mut(n) {
            for &[i, j] in twins {
                row[i as usize] = row[j as usize];
            }
        }
    }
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
    /// Value of the average strategies.
    Avg,
    /// The same, and beside it that of the best answer to the opponent's average.
    Best,
    /// Only that of the best answer: `Best` without its second table of values. See [`Solver::apart`].
    Top,
    /// Average strategies, recording the modelled opponent's expected play along the way.
    Model,
}

/// How much of a street to work through: all of it, or only the way down to the next card or back up from it.
#[derive(Clone, Copy, PartialEq)]
enum Stage {
    Whole,
    Down,
    Up,
}

struct Ctx {
    mode: Mode,
    /// Regret weights for positive and negative regrets, and the averaging weight decay.
    pos: f32,
    neg: f32,
    gam: f32,
    /// Changes from round to round, for the rounding of packed tables.
    seed: u32,
}

impl Ctx {
    fn check() -> Ctx {
        Ctx { mode: Mode::Best, pos: 1.0, neg: 1.0, gam: 1.0, seed: 0 }
    }
    /// Weights for iteration `i` of DCFR with alpha 1.5, beta 0 and gamma 5. Against the usual beta of
    /// 0.5 and gamma of 3 this saves 10 to 25% of the iterations, whatever the accuracy asked for.
    fn cfr(i: u32) -> Ctx {
        let t = i as f32;
        Ctx {
            mode: Mode::Cfr,
            pos: t.powf(1.5) / (t.powf(1.5) + 1.0),
            neg: 0.5,
            gam: (t / (t + 1.0)).powi(5),
            seed: i,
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

        let twins = (0..[53, 1, 0][street - 1])
            .map(|i: usize| {
                // The root comes first, then the cards that can follow it.
                let ok = |pr: &(u8, u8)| i == 0 || swap(i as u8 - 1, *pr) == i as u8 - 1;
                let ps: Vec<&[Vec<u16>; 2]> = sym.iter().zip(&perm).filter(|x| ok(x.0)).map(|x| x.1).collect();
                (!ps.is_empty()).then(|| {
                    [0, 1].map(|p| {
                        let mut first: Vec<u16> = (0..hands[p].len() as u16).collect();
                        // Three or four suits alike take more than one swap to bring together.
                        for _ in 0..3 {
                            for pm in &ps {
                                for i in 0..first.len() {
                                    first[i] = first[i].min(first[pm[p][i] as usize]);
                                }
                            }
                        }
                        pairs(&first)
                    })
                })
            })
            .collect();
        let width = [[pad(hands[0].len()), pad(hands[1].len())]; 3];
        let wide = width[0][0].max(width[0][1]);
        let mut b = Builder { spot: &spot, sizes, line, used: [0; 3], width };
        let root = b.build();
        let mut plans = vec![];
        let mut ways = vec![Root::Tree(&root)];
        for s in street..=3 {
            let (plan, next) = Planner::street(&spot, s == 3, &ways);
            plans.push(plan);
            ways = next;
        }
        let real = real_line(&root, &spot, line);

        // Hand orderings for every river that can come.
        let boards: Vec<Option<Board>> = {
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
                    Some(Board::new(&hands, &same, bd))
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
            plans,
            tabs: Default::default(),
            wide,
            boards,
            sym,
            perm,
            twins,
            apart: cfg!(target_arch = "wasm32"),
            river_twins: (0..[1, 52, 52 * 52][3 - street]).map(|_| OnceLock::new()).collect(),
            norm,
            iters: 0,
            // A river takes well under a megabyte either way, and full numbers are a little quicker.
            width: Width::Full,
            worth: Default::default(),
            gain: Default::default(),
            part: Default::default(),
            foe: None,
            locked: Default::default(),
            real,
        })
    }

    /// Choose the size of the numbers in the tables. Drops whatever has been solved.
    pub fn with_width(mut self, width: Width) -> Solver {
        self.width = width;
        for s in self.stores.iter_mut().flatten() {
            *s = Mutex::default();
        }
        self.iters = 0;
        self.changed();
        self
    }

    /// Bytes the tables take up now.
    pub fn stored(&self) -> usize {
        self.stores.iter().flatten().map(|s| s.lock().unwrap().bytes()).sum()
    }

    /// Rough memory needed, in bytes, before anything is allocated.
    pub fn memory(&self) -> usize {
        let boards = |s: usize| [1, 49, 49 * 48][s - self.street];
        let hands = |s: usize, p: usize| self.hands[p].len() as f32 * if s == 3 { self.fits(p) } else { 1.0 };
        (self.street..=3).map(|s| {
            let rows = self.plans[s - self.street].rows;
            let numbers = (0..2).map(|p| rows[p] as f32 * hands(s, p)).sum::<f32>() as usize;
            boards(s) * match self.width {
                Width::Full => numbers * 8,
                Width::Half => numbers * 4 + (rows[0] + rows[1]) * 8,
            }
        }).sum()
    }

    /// Share of a player's hands that an average river leaves possible.
    fn fits(&self, p: usize) -> f32 {
        let n = self.boards.iter().flatten().count() as f32;
        self.boards.iter().flatten().map(|b| b.n()[p] as f32).sum::<f32>() / n / self.hands[p].len() as f32
    }

    /// Fix the strategy at the root-street node reached by child indices `path`.
    /// `p` is hand-major within action: `p[action * hands + hand]`.
    pub fn lock(&mut self, path: &[usize], strat: impl Fn(usize, usize) -> f32) {
        let n = self.at(path);
        let (at, pl, na) = (n.at, n.player, n.acts.len());
        // Rows are padded, and on the river sorted.
        let w = self.count(self.board(0, 0))[pl];
        let mut v = vec![1.0 / na as f32; na * w];
        let order: Vec<usize> = self.board(0, 0).map_or((0..self.hands[pl].len()).collect(), |b| b.ord[pl].iter().map(|&i| i as usize).collect());
        for (j, &i) in order.iter().enumerate() {
            let row: Vec<f32> = (0..na).map(|a| strat(self.hands[pl][i].combo, a)).collect();
            let sum: f32 = row.iter().sum();
            (0..na).for_each(|a| v[a * w + j] = if sum > 0.0 { row[a] / sum } else { 1.0 / na as f32 });
        }
        self.locked.insert(at, v);
        self.changed();
    }

    /// Drop all locks and start the averages again, keeping what the regrets have learned. Lets a
    /// solved spot be solved again with other locks in a fraction of the time.
    pub fn restart(&mut self) {
        self.locked.clear();
        self.changed();
        for s in self.stores.iter_mut().flatten() {
            s.get_mut().unwrap().forget_averages();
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

    /// Go on for some rounds without working out how far the result is from the end, which costs as much as two rounds or more.
    pub fn rounds(&mut self, n: u32) {
        for _ in 0..n {
            let ctx = Ctx::cfr(self.iters);
            (0..2).for_each(|p| drop(self.run(p, &ctx)));
            self.iters += 1;
        }
    }

    /// Turn a finished equilibrium into a best answer to an opponent who leans away from it.
    ///
    /// The opponent plays the modelled strategy with probability `lean.trust` and keeps adapting
    /// optimally otherwise (a restricted Nash response), so a wrong read costs little.
    pub fn exploit(&mut self, foe: usize, lean: Lean, max_iters: u32, limit: Duration) {
        let t0 = Instant::now();
        self.foe = Some((foe, lean));
        self.run(foe, &Ctx { mode: Mode::Model, pos: 1.0, neg: 1.0, gam: 1.0, seed: 0 });
        // The regrets are a good start; the averages belong to the old problem.
        for s in self.stores.iter_mut().flatten() {
            s.get_mut().unwrap().forget_averages();
        }
        self.iters = 5;
        while self.iters < max_iters && t0.elapsed() < limit {
            let ctx = Ctx::cfr(self.iters);
            (0..2).for_each(|p| drop(self.run(p, &ctx)));
            self.iters += 1;
        }
    }

    /// Values of the whole spot for each of `p`'s hands, updating the strategies if asked.
    fn run(&self, p: usize, ctx: &Ctx) -> Vec<f32> {
        self.both(p, ctx).0
    }

    /// The same, and the values of the best answer if that is the mode.
    fn both(&self, p: usize, ctx: &Ctx) -> (Vec<f32>, Vec<f32>) {
        if matches!(ctx.mode, Mode::Cfr | Mode::Model) {
            self.changed();
        }
        let mut t = self.start(p);
        self.pass(0, 0, p, ctx, &mut t, true, None, Stage::Whole);
        self.finish(p, ctx, t)
    }

    /// The averages are about to change.
    fn changed(&self) {
        *self.worth.lock().unwrap() = [None; 2];
        *self.gain.lock().unwrap() = None;
    }

    /// Working tables of the root street, with the reach of `p`'s opponent filled in.
    fn start(&self, p: usize) -> Tab {
        let mut t = self.table(0);
        let w = self.wide;
        let ones: Vec<f32> = self.hands[1 - p].iter().map(|h| h.w).collect();
        t.live.fill(false);
        t.live[0] = true;
        self.fill(0, 0, 1 - p, &ones, &mut t.reach[..w]);
        t
    }

    /// The values at the root, by hand.
    fn finish(&self, p: usize, ctx: &Ctx, t: Tab) -> (Vec<f32>, Vec<f32>) {
        let w = self.wide;
        let mut out = vec![0.0; self.hands[p].len()];
        let mut top = vec![];
        self.spill(0, 0, p, &t.val[..w], &mut out);
        if ctx.mode == Mode::Best {
            top = out.clone();
            self.spill(0, 0, p, &t.top[..w], &mut top);
        }
        self.tabs[0].lock().unwrap().push(t);
        (out, top)
    }

    fn table(&self, s: usize) -> Tab {
        self.tabs[s].lock().unwrap().pop().unwrap_or_else(|| {
            let (pl, w) = (&self.plans[s], self.wide);
            Tab {
                reach: vec![0.0; pl.reach.max(pl.roots) * w],
                live: vec![false; pl.reach.max(pl.roots)],
                // Lanes without an ending write to the spare rows.
                val: vec![0.0; (pl.val.max(pl.roots) + L) * w],
                top: vec![],
                x: vec![Z; w + 1],
                won: vec![Z; w],
                all: vec![Z; w],
                tmp: if self.width == Width::Half { vec![0.0; MOST * w] } else { vec![] },
            }
        })
    }

    /// The complete board of a river slot; None on earlier streets.
    fn board(&self, s: usize, slot: usize) -> Option<&Board> {
        (s + self.street == 3).then(|| {
            let i = if s == 2 { (slot / 52).min(slot % 52) * 52 + (slot / 52).max(slot % 52) } else { slot };
            self.boards[i].as_ref().unwrap()
        })
    }

    /// Hands per row of regrets, by player.
    fn count(&self, b: Option<&Board>) -> [usize; 2] {
        b.map_or([self.hands[0].len(), self.hands[1].len()], |b| b.n()).map(pad)
    }

    /// Copy a row by hand into the order used on a street, and back.
    fn fill(&self, s: usize, slot: usize, p: usize, from: &[f32], to: &mut [f32]) {
        let n = match self.board(s, slot) {
            Some(b) => {
                to.iter_mut().zip(&b.ord[p]).for_each(|(t, &i)| *t = from[i as usize]);
                b.ord[p].len()
            }
            None => {
                to[..from.len()].copy_from_slice(from);
                from.len()
            }
        };
        to[n..].fill(0.0);
    }
    fn spill(&self, s: usize, slot: usize, p: usize, from: &[f32], to: &mut [f32]) {
        match self.board(s, slot) {
            Some(b) => from.iter().zip(&b.ord[p]).for_each(|(&v, &i)| to[i as usize] = v),
            None => to.copy_from_slice(&from[..to.len()]),
        }
    }

    /// Opponent's reach compatible with each hand of `p`, both in the order of the street.
    fn meet(&self, b: Option<&Board>, p: usize, opp: &[f32]) -> Vec<f32> {
        let Some(b) = b else { return compat(&self.hands[p], &self.hands[1 - p], &self.same[p], opp) };
        let mut x: Vec<F> = opp[..b.n()[1 - p]].iter().map(|&x| [x; L]).collect();
        x.push(Z);
        let mut all = vec![Z; b.n()[p]];
        b.price(p, &x, false, &mut [], &mut all);
        all.iter().map(|x| x[0]).collect()
    }

    /// Strategy at a decision for the current mode, `n` hands to a row. Its numbers start `at` in the
    /// tables, its scales at `row`.
    fn sigma(&self, d: &Dec, at: usize, row: usize, n: usize, s: usize, c: &Ctx, st: &Store) -> Vec<f32> {
        if let Some(l) = self.locked.get(&d.key).filter(|_| s == 0) {
            return l.clone();
        }
        let len = d.acts.len() * n;
        let mut sig = vec![0.0; len];
        let unpacked;
        let src = match (self.width, c.mode) {
            (Width::Full, Mode::Cfr) => &st.regret[at..][..len],
            (Width::Full, _) => &st.avg[at..][..len],
            (Width::Half, Mode::Cfr) => {
                unpacked = pack::regrets(&st.regret16[at..][..len], &st.scale[row..], n);
                &unpacked[..]
            }
            (Width::Half, _) => {
                unpacked = st.packed(at, len, row, d.acts.len()).averages(n);
                &unpacked[..]
            }
        };
        normalize(src, n, &mut sig);
        // A modelled opponent follows the model part of the time, whatever the regrets say.
        if let (Mode::Cfr, Some((f, l)), false) = (c.mode, self.foe, st.model.is_empty()) {
            if f == d.player {
                let m = &st.model[at..at + len];
                sig.iter_mut().zip(m).for_each(|(s, m)| *s = *s * (1.0 - l.trust) + m * l.trust);
            }
        }
        sig
    }

    /// Work through one street on one board for player `p`. The caller fills the reach of the roots
    /// and finds their values in the same rows; values of rows that are not `live` mean nothing.
    /// With `from`, only that group is visited, and the opponent's reach is set there instead.
    #[allow(clippy::too_many_arguments)]
    fn pass(&self, s: usize, slot: usize, p: usize, c: &Ctx, t: &mut Tab, wide: bool, from: Option<(usize, usize, &[f32])>, stage: Stage) {
        let (pl, w, o) = (&self.plans[s], self.wide, 1 - p);
        let mut st = self.stores[s + self.street - 1][slot].lock().unwrap();
        let st = &mut *st;
        let b = self.board(s, slot);
        let n = self.count(b);
        if st.is_empty() {
            st.reserve(self.width, pl.rows[0] + pl.rows[1], pl.rows[0] * n[0] + pl.rows[1] * n[1]);
        }
        let twins = if c.mode == Mode::Cfr && from.is_none() { self.alike(s, slot) } else { None };
        let best = c.mode == Mode::Best;
        if best && t.top.is_empty() {
            t.top = vec![0.0; t.val.len()];
        }
        let half = self.width == Width::Half;
        let spot = |d: &Dec| d.before[0] * n[0] + d.before[1] * n[1];
        // Rounding differs by round, board and decision, and not with the order of the work.
        let seed = |at: usize| c.seed.wrapping_mul(0x2545_F491) ^ (slot as u32).wrapping_mul(0x9E37_79B1) ^ at as u32;
        for (gi, g) in pl.groups.iter().enumerate() {
            if stage != Stage::Up {
                t.live[pl.roots..].fill(false);
            }
            if let Some((group, row, reach)) = from {
                if group != gi {
                    continue;
                }
                self.fill(s, slot, o, reach, &mut t.reach[row * w..][..w]);
                t.live[row] = reach.iter().any(|&x| x != 0.0);
            }
            let decs = &pl.decs[g.decs.clone()];
            for d in decs.iter().filter(|d| d.player != p && stage != Stage::Up) {
                if !t.live[d.reach[p]] {
                    continue; // the opponent never gets here, so nothing can be won or learned
                }
                let (na, at, row, no) = (d.acts.len(), spot(d), d.before[0] + d.before[1], n[o]);
                let (lo, hi) = t.reach.split_at_mut(d.kid_reach[p] * w);
                let (from, to) = (&lo[d.reach[p] * w..][..w], &mut hi[..na * w]);
                let live = &mut t.live[d.kid_reach[p]..][..na];
                let lock = s == 0 && self.locked.contains_key(&d.key);
                let real = if s == 0 { self.real.get(&d.key).copied() } else { None };
                if c.mode == Mode::Cfr && !lock && real.is_none() && self.foe.is_none() && na <= MOST {
                    if half {
                        let (reg, avg) = (&st.regret16[at..][..na * no], &mut st.avg16[at..][..na * no]);
                        pack::spread(reg, avg, &mut st.scale[row..][..na], no, from, to, w, c.gam, live, seed(at));
                    } else {
                        spread(&st.regret[at..][..na * no], Some(&mut st.avg[at..][..na * no]), no, from, to, w, c.gam, live);
                    }
                    if let Some(x) = twins {
                        st.mirror_averages(at, na, no, &x[o]);
                    }
                    continue;
                }
                // Outside training the real action gets no push, so the plain average is what is played.
                if matches!(c.mode, Mode::Avg | Mode::Best | Mode::Top) && !lock && na <= MOST {
                    match self.width {
                        Width::Full => spread(&st.avg[at..][..na * no], None, no, from, to, w, 1.0, live),
                        Width::Half => pack::follow(&st.packed(at, na * no, row, na), no, from, to, w, live),
                    }
                    continue;
                }
                let sig = self.sigma(d, at, row, no, s, c, st);
                let train = c.mode == Mode::Cfr && !lock;
                // Average the opponent's strategy, weighted by their reach.
                if train && half {
                    pack::add_averages(&sig, &from[..no], &mut st.avg16[at..][..na * no], &mut st.scale[row..][..na], c.gam, seed(at));
                } else if train {
                    for (g, s) in st.avg[at..][..na * no].chunks_exact_mut(no).zip(sig.chunks_exact(no)) {
                        for i in 0..no {
                            g[i] = g[i] * c.gam + s[i] * from[i];
                        }
                    }
                }
                if let Some(x) = twins.filter(|_| train) {
                    st.mirror_averages(at, na, no, &x[o]);
                }
                for (a, to) in to.chunks_exact_mut(w).enumerate() {
                    let r = onward(&sig[a * no..][..no], &from[..no], a, real.filter(|_| train));
                    live[a] = r.iter().any(|&x| x != 0.0);
                    to[..no].copy_from_slice(&r);
                }
            }
            if stage == Stage::Down {
                continue;
            }
            if let Some(b) = b {
                self.price(b, p, &g.terms[p], t);
            } else {
                for e in &g.terms[p] {
                    if t.live[e.reach] {
                        let all = self.meet(None, p, &t.reach[e.reach * w..][..self.hands[o].len()]);
                        for &(v, _, x) in &e.uses {
                            let row = &mut t.val[v * w..][..w];
                            row.iter_mut().zip(&all).for_each(|(v, y)| *v = x * y);
                            // What an earlier pass left past the last hand would count towards the scale of packed regrets.
                            row[all.len()..].fill(0.0);
                        }
                    }
                }
                if stage == Stage::Whole {
                    self.deal(s, slot, p, c, t, wide);
                }
            }
            if best {
                // Where the betting is over, both are the same; `deal` has seen to the rest.
                for &(v, ..) in g.terms[p].iter().filter(|e| t.live[e.reach]).flat_map(|e| &e.uses) {
                    t.top[v * w..][..w].copy_from_slice(&t.val[v * w..][..w]);
                }
            }
            for d in decs.iter().rev() {
                if !t.live[d.reach[p]] {
                    continue;
                }
                let (na, at, row, nh) = (d.acts.len(), spot(d), d.before[0] + d.before[1], n[p]);
                let (lo, hi) = t.val.split_at_mut(d.kid_val * w);
                let (out, vals) = (&mut lo[d.val * w..][..w], &hi[..na * w]);
                let lock = s == 0 && self.locked.contains_key(&d.key);
                if best {
                    let (lo, hi) = t.top.split_at_mut(d.kid_val * w);
                    let (top, tops) = (&mut lo[d.val * w..][..w], &hi[..na * w]);
                    if d.player != p {
                        gather_up(&t.live[d.kid_reach[p]..][..na], tops, w, &mut top[..nh]);
                    } else if lock {
                        blend(&self.sigma(d, at, row, nh, s, c, st), tops, nh, w, top);
                    } else {
                        highest(tops, w, &mut top[..nh]);
                    }
                }
                if d.player != p {
                    gather_up(&t.live[d.kid_reach[p]..][..na], vals, w, &mut out[..nh]);
                    continue;
                }
                if c.mode == Mode::Top && !lock {
                    highest(vals, w, &mut out[..nh]);
                    continue;
                }
                if matches!(c.mode, Mode::Avg | Mode::Best) && !lock && na <= MOST {
                    match self.width {
                        Width::Full => weigh(na, &st.avg[at..][..na * nh], nh, vals, w, &mut out[..nh]),
                        Width::Half => pack::weigh(na, &st.packed(at, na * nh, row, na), nh, vals, w, &mut out[..nh]),
                    }
                    continue;
                }
                if c.mode == Mode::Cfr && !lock && self.foe.is_none() && na <= MOST {
                    if half {
                        let (reg, k) = (&mut st.regret16[at..][..na * nh], &mut st.scale[row..][..na]);
                        pack::settle(na, reg, k, nh, vals, w, &mut out[..nh], c.pos, c.neg, &mut t.tmp, seed(at));
                    } else {
                        settle(na, &mut st.regret[at..][..na * nh], nh, vals, w, &mut out[..nh], c.pos, c.neg);
                    }
                    if let Some(x) = twins {
                        st.mirror_regrets(at, na, nh, &x[p]);
                    }
                    continue;
                }
                let sig = self.sigma(d, at, row, nh, s, c, st);
                blend(&sig, vals, nh, w, out);
                if let (Mode::Model, Some((f, l))) = (c.mode, self.foe) {
                    if f == p {
                        if st.model.is_empty() {
                            st.model = vec![0.0; st.regret.len().max(st.regret16.len())];
                        }
                        let real = b.map_or(self.hands[o].len(), |b| b.n()[o]);
                        let den = self.meet(b, p, &t.reach[d.reach[p] * w..][..real]);
                        let (mut g, mut q, mut o) = (vec![0.0; na], vec![0.0; na], vec![0.0; na]);
                        for (i, &den) in den.iter().enumerate() {
                            for a in 0..na {
                                g[a] = sig[a * nh + i];
                                q[a] = if den > 1e-6 { vals[a * w + i] / den / d.pot } else { 0.0 };
                            }
                            crate::exploit::model(&g, &q, |a| l.theta(&d.acts, a), &mut o);
                            (0..na).for_each(|a| st.model[at + a * nh + i] = o[a]);
                        }
                    }
                }
                if c.mode == Mode::Cfr && !lock {
                    let mut unpacked = vec![];
                    let reg = if half {
                        unpacked = pack::regrets(&st.regret16[at..][..na * nh], &st.scale[row..], nh);
                        &mut unpacked[..]
                    } else {
                        &mut st.regret[at..][..na * nh]
                    };
                    for (r, v) in reg.chunks_exact_mut(nh).zip(vals.chunks_exact(w)) {
                        for i in 0..nh {
                            let x = r[i];
                            r[i] = x * if x > 0.0 { c.pos } else { c.neg } + v[i] - out[i];
                        }
                    }
                    if half {
                        pack::set_regrets(&unpacked, &mut st.regret16[at..][..na * nh], &mut st.scale[row..][..na], nh, seed(at));
                    }
                    if let Some(x) = twins {
                        st.mirror_regrets(at, na, nh, &x[p]);
                    }
                }
            }
        }
    }

    /// Hands that differ only by suits that are alike, on one board of a street.
    ///
    /// They are given the very same numbers whenever a decision is written ([`mirror`]): their play is the same but for rounding.
    /// Cards that are mirror images are solved once, which counts on this. Left alone, the last digit decides between
    /// actions worth the same, and one hand of a pair drifts to one and the other to the other.
    fn alike(&self, s: usize, slot: usize) -> Option<&Twins> {
        if self.sym.is_empty() {
            None
        } else if s + self.street == 3 {
            self.river_twins[slot].get_or_init(|| self.find_river_twins(s, slot)).as_ref()
        } else {
            self.twins.get(if s == 0 { 0 } else { slot + 1 }).and_then(|x| x.as_ref())
        }
    }

    /// For a river, in the order of its rows. Only suits that no card dealt since the root tells apart.
    fn find_river_twins(&self, s: usize, slot: usize) -> Option<Twins> {
        let dealt = self.slot_mask(s, slot);
        let ok: Vec<usize> = (0..self.sym.len()).filter(|&i| (0..52u8).all(|c| dealt & bit(c) == 0 || swap(c, self.sym[i]) == c)).collect();
        if ok.is_empty() {
            return None;
        }
        let b = self.board(s, slot)?;
        Some([0, 1].map(|p: usize| {
            let mut place = vec![0u16; self.hands[p].len()];
            b.ord[p].iter().enumerate().for_each(|(i, &h)| place[h as usize] = i as u16);
            let mut first: Vec<u16> = (0..b.ord[p].len() as u16).collect();
            // Three or four suits alike take more than one swap to bring together.
            for _ in 0..3 {
                for &e in &ok {
                    for i in 0..first.len() {
                        first[i] = first[i].min(first[place[self.perm[e][p][b.ord[p][i] as usize] as usize] as usize]);
                    }
                }
            }
            pairs(&first)
        }))
    }

    /// Price the endings of a river, several at once.
    fn price(&self, b: &Board, p: usize, terms: &[Term], t: &mut Tab) {
        let (w, n) = (self.wide, b.n());
        let mut todo = terms.iter().filter(|e| t.live[e.reach]);
        let spare = self.plans[3 - self.street].val.max(self.plans[3 - self.street].roots);
        loop {
            let set: [Option<&Term>; L] = std::array::from_fn(|_| todo.next());
            let Some(first) = set[0] else { break };
            let at: [usize; L] = std::array::from_fn(|l| set[l].unwrap_or(first).reach * w);
            gather(&t.reach, &at, pad(n[1 - p]), &mut t.x);
            t.x[n[1 - p]] = Z;
            // Endings with a showdown come first.
            b.price(p, &t.x, first.show, &mut t.won, &mut t.all);
            for i in n[p]..pad(n[p]) {
                (t.won[i], t.all[i]) = (Z, Z);
            }
            for k in 0..set.iter().flatten().map(|e| e.uses.len()).max().unwrap() {
                let (mut to, mut x, mut y) = ([0; L], Z, Z);
                for l in 0..L {
                    (to[l], x[l], y[l]) = set[l].and_then(|e| e.uses.get(k)).copied().unwrap_or((spare + l, 0.0, 0.0));
                }
                scatter(&mut t.val, &to.map(|i| i * w), pad(n[p]), first.show, &t.won, &t.all, &x, &y);
            }
        }
    }

    /// The next cards that need work of their own, and the suit swaps that turn each into others.
    fn reps(&self, s: usize, slot: usize) -> Vec<(u8, Vec<usize>)> {
        let dead = mask(&self.spot.board) | self.slot_mask(s, slot);
        // Symmetries that also fix the cards dealt since the root.
        let ok: Vec<usize> = (0..self.sym.len()).filter(|&i| s == 0 || swap(slot as u8, self.sym[i]) == slot as u8).collect();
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
        reps
    }

    /// Average over the next card for every line that sees one. Suits that are interchangeable are
    /// solved once and permuted.
    fn deal(&self, s: usize, slot: usize, p: usize, c: &Ctx, t: &mut Tab, wide: bool) {
        self.clear_nexts(s, p, c, t);
        if !self.plans[s].nexts.iter().any(|x| t.live[x.reach[p]]) {
            return;
        }
        let reps = self.reps(s, slot);
        if wide && !cfg!(target_arch = "wasm32") && rayon::current_num_threads() > 1 {
            let all: Vec<Dealt> = reps.par_iter().map(|(card, _)| self.deal_one(s, slot, p, c, t, *card)).collect();
            // Added up in a fixed order, so that the answer does not depend on timing.
            for ((card, eq), x) in reps.iter().zip(&all) {
                self.add_card(s, slot, p, *card, eq, &x.live, &x.val, &mut t.val);
                if !x.top.is_empty() {
                    self.add_card(s, slot, p, *card, eq, &x.live, &x.top, &mut t.top);
                }
            }
        } else {
            let mut u = self.table(s + 1);
            for (card, eq) in &reps {
                self.play_card(s, slot, p, c, t, *card, &mut u);
                self.add_card(s, slot, p, *card, eq, &u.live, &u.val, &mut t.val);
                if c.mode == Mode::Best && u.live[..self.plans[s + 1].roots].contains(&true) {
                    self.add_card(s, slot, p, *card, eq, &u.live, &u.top, &mut t.top);
                }
            }
            self.tabs[s + 1].lock().unwrap().push(u);
        }
    }

    /// Nothing has been added up yet for the lines that see another card.
    fn clear_nexts(&self, s: usize, p: usize, c: &Ctx, t: &mut Tab) {
        let w = self.wide;
        for x in self.plans[s].nexts.iter().filter(|x| t.live[x.reach[p]]) {
            t.val[x.val * w..][..w].fill(0.0);
            if c.mode == Mode::Best {
                t.top[x.val * w..][..w].fill(0.0);
            }
        }
    }

    /// Play one card out in `u`; its first rows then hold the values.
    #[allow(clippy::too_many_arguments)]
    fn play_card(&self, s: usize, slot: usize, p: usize, c: &Ctx, t: &Tab, card: u8, u: &mut Tab) {
        let (pl, w) = (&self.plans[s], self.wide);
        let next = if s == 0 { card as usize } else { slot * 52 + card as usize };
        let b = self.board(s + 1, next);
        u.live.fill(false);
        for (i, x) in pl.nexts.iter().enumerate().filter(|(_, x)| t.live[x.reach[p]]) {
            let from = &t.reach[x.reach[p] * w..][..self.hands[1 - p].len()];
            let to = &mut u.reach[i * w..][..w];
            self.fill(s + 1, next, 1 - p, from, to);
            if b.is_none() {
                for (r, h) in to.iter_mut().zip(&self.hands[1 - p]) {
                    if h.a == card || h.b == card {
                        *r = 0.0;
                    }
                }
            }
            u.live[i] = to.iter().any(|&x| x != 0.0);
        }
        if u.live[..self.plans[s + 1].roots].contains(&true) {
            self.pass(s + 1, next, p, c, u, false, None, Stage::Whole);
        }
    }

    /// [`Solver::play_card`] with the values to take away.
    fn deal_one(&self, s: usize, slot: usize, p: usize, c: &Ctx, t: &Tab, card: u8) -> Dealt {
        let (roots, w) = (self.plans[s + 1].roots, self.wide);
        let mut u = self.table(s + 1);
        self.play_card(s, slot, p, c, t, card, &mut u);
        let live = u.live[..roots].to_vec();
        let top = if c.mode == Mode::Best && live.contains(&true) { u.top[..roots * w].to_vec() } else { vec![] };
        let out = Dealt { val: u.val[..roots * w].to_vec(), live, top };
        self.tabs[s + 1].lock().unwrap().push(u);
        out
    }

    /// Add a card's values, and those of its mirror images, to the lines that lead to it.
    #[allow(clippy::too_many_arguments)]
    fn add_card(&self, s: usize, slot: usize, p: usize, card: u8, eq: &[usize], live: &[bool], val: &[f32], to: &mut [f32]) {
        let (pl, w, nh) = (&self.plans[s], self.wide, self.hands[p].len());
        let dead = mask(&self.spot.board) | self.slot_mask(s, slot);
        // Each player holds two of the unseen cards.
        let odds = 1.0 / (52 - dead.count_ones() - 4) as f32;
        let next = if s == 0 { card as usize } else { slot * 52 + card as usize };
        let b = self.board(s + 1, next);
        let mut base = vec![0.0f32; nh];
        for (i, x) in pl.nexts.iter().enumerate().filter(|x| live[x.0]) {
            let (v, to) = (&val[i * w..][..w], &mut to[x.val * w..][..nh]);
            if let (Some(b), true) = (b, eq.is_empty()) {
                v.iter().zip(&b.ord[p]).for_each(|(&v, &i)| to[i as usize] += v * odds);
                continue;
            }
            base.fill(0.0);
            match b {
                Some(b) => v.iter().zip(&b.ord[p]).for_each(|(&v, &i)| base[i as usize] = v * odds),
                None => {
                    for ((b, h), v) in base.iter_mut().zip(&self.hands[p]).zip(v) {
                        *b = if h.a == card || h.b == card { 0.0 } else { v * odds };
                    }
                }
            }
            (0..nh).for_each(|i| to[i] += base[i]);
            for &e in eq {
                let pm = &self.perm[e][p];
                (0..nh).for_each(|i| to[i] += base[pm[i] as usize]);
            }
        }
    }

    fn slot_mask(&self, s: usize, slot: usize) -> u64 {
        match s {
            0 => 0,
            1 => bit(slot as u8),
            _ => bit((slot / 52) as u8) | bit((slot % 52) as u8),
        }
    }

    /// Values for `p` of every action at the `i`-th decision of a street, which is theirs, both sides
    /// playing their averages from there on, or `p` the best answer to them with [`Mode::Best`].
    fn options(&self, s: usize, slot: usize, i: usize, p: usize, opp: &[f32], mode: Mode) -> Vec<Vec<f32>> {
        let c = Ctx { mode, pos: 1.0, neg: 1.0, gam: 1.0, seed: 0 };
        let (pl, w) = (&self.plans[s], self.wide);
        let d = &pl.decs[i];
        let g = pl.groups.iter().position(|g| g.decs.contains(&i)).unwrap();
        let mut t = self.table(s);
        t.live.fill(false);
        self.pass(s, slot, p, &c, &mut t, true, Some((g, d.reach[p], opp)), Stage::Whole);
        let live = t.live[d.reach[p]];
        let from = if mode == Mode::Best { &t.top } else { &t.val };
        let out = (0..d.acts.len())
            .map(|a| {
                let mut v = vec![0.0; self.hands[p].len()];
                if live {
                    self.spill(s, slot, p, &from[(d.kid_val + a) * w..][..w], &mut v);
                }
                v
            })
            .collect();
        self.tabs[s].lock().unwrap().push(t);
        out
    }

    /// The decision of a street that belongs to a node.
    fn dec(&self, s: usize, n: &Node) -> usize {
        self.plans[s].decs.binary_search_by_key(&n.at, |d| d.key).unwrap()
    }

    /// Average strategy at a decision, by action and then hand; None if it was never solved.
    /// Hands the board rules out get nothing.
    fn average(&self, s: usize, slot: usize, n: &Node) -> Option<Vec<f32>> {
        let d = &self.plans[s].decs[self.dec(s, n)];
        let b = self.board(s, slot);
        let c = self.count(b);
        let (at, w, nh) = (d.before[0] * c[0] + d.before[1] * c[1], c[d.player], self.hands[d.player].len());
        let st = self.stores[s + self.street - 1][slot].lock().unwrap();
        let lock = s == 0 && self.locked.contains_key(&d.key);
        if st.is_empty() && !lock {
            return None;
        }
        let sig = self.sigma(d, at, d.before[0] + d.before[1], w, s, &Ctx { mode: Mode::Avg, pos: 1.0, neg: 1.0, gam: 1.0, seed: 0 }, &st);
        let mut out = vec![0.0; d.acts.len() * nh];
        for (o, s1) in out.chunks_exact_mut(nh).zip(sig.chunks_exact(w)) {
            self.spill(s, slot, d.player, s1, o);
        }
        Some(out)
    }

    /// Chips per hand each side could gain by playing perfectly, averaged over both.
    pub fn exploitability(&self) -> f32 {
        if let Some(x) = *self.gain.lock().unwrap() {
            return x;
        }
        let values = |p| {
            if self.apart {
                let plain = |mode| self.run(p, &Ctx { mode, ..Ctx::check() });
                (plain(Mode::Avg), plain(Mode::Top))
            } else {
                self.both(p, &Ctx::check())
            }
        };
        let gain = (0..2).map(|p| self.gained(p, &values(p))).sum::<f32>() / 2.0;
        *self.gain.lock().unwrap() = Some(gain);
        gain
    }

    /// What `p` could gain, from the values that [`Mode::Best`] finds.
    fn gained(&self, p: usize, (now, best): &(Vec<f32>, Vec<f32>)) -> f32 {
        let v = self.mean(p, now);
        self.worth.lock().unwrap()[p] = Some(v);
        self.mean(p, best) - v
    }

    /// Average value of the subgame for a player, in chips.
    pub fn ev(&self, p: usize) -> f32 {
        let known = self.worth.lock().unwrap()[p];
        known.unwrap_or_else(|| {
            let v = self.mean(p, &self.run(p, &Ctx { mode: Mode::Avg, pos: 1.0, neg: 1.0, gam: 1.0, seed: 0 }));
            self.worth.lock().unwrap()[p] = Some(v);
            v
        })
    }

    fn mean(&self, p: usize, v: &[f32]) -> f32 {
        self.hands[p].iter().zip(v).map(|(h, v)| h.w * v).sum::<f32>() / self.norm
    }

    /// Average strategy for a combo at a root-street node: one frequency per action.
    pub fn strategy(&self, path: &[usize], combo: usize) -> Option<Vec<f32>> {
        self.range_strategy(path).into_iter().find(|x| x.0 == combo).map(|x| x.2)
    }

    /// Strategy of the whole range at a root-street node: (combo, weight, frequencies).
    pub fn range_strategy(&self, path: &[usize]) -> Vec<(usize, f32, Vec<f32>)> {
        let n = self.at(path);
        let (h, na) = (&self.hands[n.player], n.acts.len());
        let s = self.average(0, 0, n).unwrap_or_else(|| vec![1.0 / na as f32; na * h.len()]);
        h.iter().enumerate().map(|(i, x)| (x.combo, x.w, (0..na).map(|a| s[a * h.len() + i]).collect())).collect()
    }

    /// Value in chips of every hand of a player at the root, both sides playing the solution:
    /// (combo, weight, value). Unlike [`Solver::action_values`] also for the player not to act.
    pub fn hand_values(&self, p: usize) -> Vec<(usize, f32, f32)> {
        let opp: Vec<f32> = self.hands[1 - p].iter().map(|h| h.w).collect();
        let den = compat(&self.hands[p], &self.hands[1 - p], &self.same[p], &opp);
        let v = self.run(p, &Ctx { mode: Mode::Avg, pos: 1.0, neg: 1.0, gam: 1.0, seed: 0 });
        self.hands[p].iter().enumerate().map(|(i, h)| (h.combo, h.w, v[i] / den[i].max(1e-9))).collect()
    }

    /// Value in chips of each root action for each hand of the player to act at the root.
    pub fn action_values(&self) -> Vec<(usize, Vec<f32>)> {
        let p = self.root.player;
        let opp: Vec<f32> = self.hands[1 - p].iter().map(|h| h.w).collect();
        let den = compat(&self.hands[p], &self.hands[1 - p], &self.same[p], &opp);
        let v = self.options(0, 0, 0, p, &opp, Mode::Avg);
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
        self.look(steps, values.then_some(Mode::Avg))
    }

    /// Like [`Solver::probe`], but a hand plays its best after the action, against the solution. That is what an
    /// action is worth to a hand that never takes it: the solution's own play from there was hardly ever trained,
    /// so [`Solver::probe`] can put such an action well below its worth.
    pub fn prospects(&self, steps: &[Step]) -> Option<Probe> {
        self.look(steps, Some(if self.apart { Mode::Top } else { Mode::Best }))
    }

    /// The average play of every hand at a decision, also of hands that never get there: (combo, one frequency per action).
    /// For programs that check a solution; None as with [`Solver::probe`].
    pub fn policy(&self, steps: &[Step]) -> Option<Vec<(usize, Vec<f32>)>> {
        let (mut n, mut s, mut slot) = (&self.root, 0, 0);
        let mut deal: Option<&Node> = None;
        for step in steps {
            match (*step, deal) {
                (Step::Act(i), None) => match n.kids.get(i)? {
                    Kid::Node(k) => n = k,
                    Kid::Deal(k, _) => deal = Some(k),
                    _ => return None,
                },
                (Step::Card(c), Some(k)) => {
                    slot = slot * 52 + c as usize;
                    (n, s, deal) = (k, s + 1, None);
                }
                _ => return None,
            }
        }
        if deal.is_some() {
            return None;
        }
        let (h, na) = (&self.hands[n.player], n.acts.len());
        let v = self.average(s, slot, n)?;
        Some(h.iter().enumerate().map(|(i, x)| (x.combo, (0..na).map(|a| v[a * h.len() + i]).collect())).collect())
    }

    fn look(&self, steps: &[Step], values: Option<Mode>) -> Option<Probe> {
        let mut reach = [0, 1].map(|p: usize| self.hands[p].iter().map(|h| h.w).collect::<Vec<f32>>());
        let (mut n, mut street, mut slot) = (&self.root, self.street, 0);
        let mut deal: Option<&Node> = None;
        let mut before = 0;
        let sigma = |n: &Node, street: usize, slot: usize| self.average(street - self.street, slot, n);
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
                    if (mask(&self.spot.board) | self.slot_mask(street - self.street, slot)) & bit(c) != 0 {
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
        let from = street - self.street;
        let v = values.map_or(vec![], |m| self.options(from, slot, self.dec(from, n), p, &reach[1 - p], m));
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

/// Values of the other player's decision: the sum over the actions they take.
fn gather_up(live: &[bool], vals: &[f32], w: usize, out: &mut [f32]) {
    out.fill(0.0);
    for (_, v) in live.iter().zip(vals.chunks_exact(w)).filter(|x| *x.0) {
        out.iter_mut().zip(v).for_each(|(o, x)| *o += x);
    }
}

/// Values of our own decision with the strategy `sig`.
fn blend(sig: &[f32], vals: &[f32], nh: usize, w: usize, out: &mut [f32]) {
    out.fill(0.0);
    for (s, v) in sig.chunks_exact(nh).zip(vals.chunks_exact(w)) {
        for i in 0..nh {
            out[i] += s[i] * v[i];
        }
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
    use crate::eval::eval;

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

    /// Hands that differ only by suits that are alike play the same, to the last digit, and what an
    /// action is worth stays between losing the stack and winning everything, also where the other side hardly ever goes.
    #[test]
    fn hands_alike_play_alike() {
            for board in ["AcJsTs", "Jh7s4s", "9d8h6h2h", "Qc8c5c"] {
                let sp = spot(board, "TT+,AQs,KQs,54s,65s", "77+,A8s+,KQo,AQo", 5550, 7250);
                let sizes = Sizes { bet: [vec![0.25, 0.5], vec![0.5], vec![0.5]], raise: [vec![], vec![], vec![]], allin_spr: 3.0, max_raises: 2 };
                let mut s = Solver::new(sp, &sizes, &[]).unwrap();
                assert!(!s.sym.is_empty());
                s.solve(if board.len() == 6 { 60 } else { 200 }, LONG, 0.0);
                let root = s.root.acts.len();
                for steps in std::iter::once(vec![]).chain((0..root).map(|a| vec![Step::Act(a)])) {
                    let Some(pr) = s.prospects(&steps) else { continue };
                    for &sw in &s.sym {
                        let at: std::collections::HashMap<usize, &ProbeHand> = pr.hands.iter().map(|h| (h.combo, h)).collect();
                        for h in &pr.hands {
                            let (a, b) = COMBOS[h.combo];
                            let cards = |x: &[Card]| x.iter().map(|&c| card_name(c)).collect::<String>();
                            let twin = at[&combo(swap(a, sw), swap(b, sw))];
                            let near = |x: &[f32], y: &[f32], by: f32| x.iter().zip(y).all(|(x, y)| (x - y).abs() <= by);
                            assert!(near(&h.strategy, &twin.strategy, 1e-6), "{board} {steps:?} {} {:?} {:?}", cards(&[a, b]), h.strategy, twin.strategy);
                            assert!(near(&h.values, &twin.values, 20.0), "{board} {steps:?} {} {:?} {:?}", cards(&[a, b]), h.values, twin.values);
                            assert!(h.values.iter().all(|&v| (-7260.0..=12810.0).contains(&v)), "{board} {steps:?} {} {:?}", cards(&[a, b]), h.values);
                        }
                    }
                }
            }
    }

    /// Twins stay equal on rivers too when a turn is solved. Suits that the river card tells apart are left alone.
    #[test]
    fn twins_stay_equal_on_rivers() {
        let sizes = Sizes { bet: [vec![], vec![0.5, 1.0], vec![0.75]], raise: [vec![], vec![0.75], vec![0.75]], allin_spr: 1.5, max_raises: 2 };
        let mut s = Solver::new(spot("AcJsTs8s", "22+,A2s+,KTs+,QTs+,J9s+,T8s+,97s+,ATo+,KJo+", "22+,A2s+,K9s+,Q9s+,J8s+,T8s+,97s+,A9o+,KTo+,QJo", 550, 9750), &sizes, &[]).unwrap();
        assert_eq!(s.sym.len(), 1);
        s.solve(60, LONG, 0.0);
        let sw = s.sym[0];
        let (mut same, mut apart) = (0.0f32, 0.0f32);
        for card in ["2c", "7s", "Kc", "4d"] {
            for first in [0, 1] {
                let steps = [vec![Step::Act(0), Step::Act(0), Step::Card(parse_cards(card).unwrap()[0])], vec![Step::Act(first)]].concat();
                let Some(pr) = s.prospects(&steps) else { continue };
                let at: std::collections::HashMap<usize, &ProbeHand> = pr.hands.iter().map(|h| (h.combo, h)).collect();
                for h in &pr.hands {
                    let (a, b) = COMBOS[h.combo];
                    let Some(o) = at.get(&combo(swap(a, sw), swap(b, sw))) else { continue };
                    let gap = h.strategy.iter().zip(&o.strategy).map(|(x, y)| (x - y).abs()).fold(0.0, f32::max);
                    if card == "4d" { apart = apart.max(gap) } else { same = same.max(gap) }
                }
            }
        }
        assert!(same < 1e-5, "{same}");
        // On the 4d diamonds and hearts are not alike any more: tying those hands would be wrong.
        assert!(apart > 0.01, "{apart}");
    }

    /// Two solvers that each do some of the rivers find what one finds, to the last digit, also when cards change hands on the way.
    #[test]
    fn a_shared_turn_is_the_same_turn() {
        for (board, width) in [("Th9h4c2d", Width::Full), ("Th9h4h2h", Width::Full), ("Th9h4h2h", Width::Half)] {
            let sp = spot(board, "22+,A8s+,KQo,87s", "55+,ATs+,AQo,JTs", 600, 900);
            let make = || Solver::new(sp.clone(), &Sizes::default(), &[]).unwrap().with_width(width);
            let (mut one, mut a, mut b) = (make(), make(), make());
            let n = a.rivers();
            let mut with_b: Vec<bool> = (0..n).map(|c| c % 3 != 0).collect();
            for c in 0..n {
                a.own(c, !with_b[c]);
                b.own(c, with_b[c]);
            }
            let round = |a: &mut Solver, b: &mut Solver, check: bool| {
                for p in 0..2 {
                    a.begin(p, check);
                    b.follow(p, &a.reach(p), check);
                    a.work(p, check);
                    b.work(p, check);
                    a.add(&b.values());
                    a.end(p, check);
                }
            };
            for i in 0..60 {
                if i == 2 {
                    a.give(1, &b.take(1));
                    b.give(0, &a.take(0));
                    with_b[1] = false;
                    with_b[0] = true;
                }
                round(&mut a, &mut b, false);
                a.advance();
                b.advance();
                if i % 10 == 3 {
                    round(&mut a, &mut b, true);
                    let far = one.solve(a.iters - one.iters, LONG, 0.0);
                    assert_eq!(a.exploitability() / 600.0, far, "{board} {i}");
                    assert_eq!((a.ev(0), a.ev(1)), (one.ev(0), one.ev(1)), "{board} {i}");
                }
            }
            one.rounds(a.iters - one.iters);
            for c in (0..n).filter(|&c| with_b[c]) {
                a.give(c, &b.take(c));
            }
            for steps in [vec![], vec![Step::Act(0)], vec![Step::Act(0), Step::Act(0), Step::Card(parse_cards("Kh").unwrap()[0])]] {
                let (x, y) = (a.prospects(&steps).unwrap(), one.prospects(&steps).unwrap());
                assert!(x.hands.iter().zip(&y.hands).all(|(x, y)| x.combo == y.combo && x.strategy == y.strategy && x.values == y.values), "{board} {steps:?}");
            }
            // It can go on alone.
            assert_eq!(a.solve(10, LONG, 0.0), one.solve(10, LONG, 0.0));
        }
    }

    /// Measuring in two goes, as in a browser, gives the numbers of measuring in one.
    #[test]
    fn measured_apart_or_in_one() {
        for (board, width) in [("Th9h4h2h", Width::Full), ("Th9h4c2d", Width::Half), ("Th9h4c2d7s", Width::Full)] {
            let mut s = Solver::new(spot(board, "22+,A8s+,KQo", "55+,ATs+,AQo", 600, 900), &Sizes::default(), &[]).unwrap().with_width(width);
            s.rounds(40);
            let mut all = [false, true].map(|apart| {
                s.apart = apart;
                s.changed();
                let v = |x: Probe| x.hands.iter().flat_map(|h| h.values.clone()).collect::<Vec<_>>();
                (s.exploitability(), s.ev(0), s.ev(1), v(s.prospects(&[]).unwrap()), v(s.prospects(&[Step::Act(0)]).unwrap()))
            }).into_iter();
            assert!(all.next() == all.next(), "{board}");
        }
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
