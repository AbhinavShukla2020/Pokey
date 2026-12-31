//! Real-time solver for pots with three or more players (it also works with two).
//!
//! The street being played keeps every hand distinct and uses the real bet sizes. Later streets are
//! learned alongside it, with hands sharing strategies by bucket. Each iteration samples one hand
//! for every opponent and one runout, then updates the whole range of the player being trained.
//!
//! With more than two players no method guarantees an equilibrium, and an equilibrium does not
//! guarantee a profit. What this aims for, and what [`Multi::gain`] measures, is a set of
//! strategies that nobody can improve on much by changing their own play.

use crate::abstraction::{eff_behind, key, menu, Menu};
use crate::buckets::{Buckets, K};
use crate::cards::*;
use crate::eval::{bit, eval, mask};
use crate::flop::public_class;
use crate::game::*;
use crate::rng::Rng;
use rayon::prelude::*;
use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, AtomicU32, AtomicUsize, Ordering::Relaxed};
use std::sync::{Arc, RwLock};
use crate::clock::Instant;
use std::time::Duration;

struct Hand {
    combo: usize,
    cards: u64,
    w: f32,
}

enum Kid {
    Node(usize),
    /// The hand is over, or the next street begins.
    Leave(State),
}

pub struct Node {
    pub player: usize,
    pub acts: Vec<Action>,
    kids: Vec<Kid>,
    at: usize,
    lock: Option<Vec<f32>>,
    /// The action really taken here, on the path the hand has followed so far.
    real: Option<usize>,
}

/// A decision on a later street, shared by situations that are practically the same.
struct Later {
    who: usize,
    acts: usize,
    /// Rows: one for each hand of the player if `sharp`, otherwise one per bucket.
    width: usize,
    sharp: bool,
    /// Times its owner has learned something here.
    seen: AtomicU32,
    /// Regrets, then summed strategies, by action and row.
    v: Vec<AtomicU32>,
}
type Block = Arc<Later>;

pub struct Multi {
    base: State,
    board: Vec<Card>,
    rake: Rake,
    hands: Vec<Vec<Hand>>,
    /// Running weight totals, for drawing hands.
    cum: Vec<Vec<f32>>,
    pub nodes: Vec<Node>,
    regret: Vec<AtomicU32>,
    avg: Vec<AtomicU32>,
    later: Vec<RwLock<HashMap<u64, Block>>>,
    /// Numbers held in `later`.
    held: AtomicUsize,
    /// Whose play on the next street is told apart hand by hand and card by card from now on.
    sharpen: [AtomicBool; MAXP],
    iter: AtomicU32,
    /// Learn on the street being played only (for finding out where a gain comes from).
    hold: bool,
    /// Only the attacker of [`Multi::gain`] learns: no averages, and every iteration counts the same.
    plain: bool,
    /// Pricing only: a player's own later decisions take the best action by regret, which `still` has written
    /// where the averages were. The others go on as they do on average.
    follow: bool,
    /// Opponents' later decisions met while measuring, and how many of them nobody had trained.
    met: [std::sync::atomic::AtomicU64; 2],
}

/// What one player could win by changing only their own play, in chips.
#[derive(Clone, Copy, Debug, Default)]
pub struct Gain {
    /// Against the others' play as it is, seeing every card and hand for what it is on the street
    /// being played and the next.
    pub total: f64,
    /// The same for an attacker who groups cards and hands on later streets just as the solver does.
    /// Blind to whatever the grouping itself gives away, so never the whole story.
    pub shared: f64,
    /// With changes on the street being played only.
    pub street: f64,
    /// Share of the opponents' later decisions, met by the attacker, that were never trained.
    pub unknown: f64,
}

fn get(a: &AtomicU32) -> f32 {
    f32::from_bits(a.load(Relaxed))
}
fn add(a: &AtomicU32, x: f32) {
    a.store((get(a) + x).to_bits(), Relaxed);
}
fn zeros(n: usize) -> impl Iterator<Item = AtomicU32> {
    (0..n).map(|_| AtomicU32::new(0))
}

impl Later {
    fn new(who: usize, acts: usize, width: usize, sharp: bool) -> Later {
        Later { who, acts, width, sharp, seen: AtomicU32::new(0), v: zeros(2 * width * acts).collect() }
    }

    /// The average strategy, as regrets with next to no weight behind them: others play it as it is,
    /// and whoever trains on moves away quickly.
    fn settled(&self) -> Later {
        let (na, w) = (self.acts, self.width);
        let out = Later::new(self.who, na, w, self.sharp);
        let row = |i: usize| {
            [na * w, 0].into_iter().find_map(|from| {
                let x: Vec<f32> = (0..na).map(|a| get(&self.v[from + a * w + i]).max(0.0)).collect();
                let sum: f32 = x.iter().sum();
                (sum > 0.0).then(|| x.iter().map(|x| x / sum).collect::<Vec<f32>>())
            })
        };
        let rows: Vec<_> = (0..w).map(row).collect();
        for i in 0..w {
            // Buckets are ordered by strength, so one that nobody held plays like its nearest neighbour.
            let far = if self.sharp { 1 } else { w };
            let near = (0..far).find_map(|d| rows.get(i + d).and_then(|x| x.as_ref()).or_else(|| rows.get(i.wrapping_sub(d)).and_then(|x| x.as_ref())));
            if let Some(x) = near {
                (0..na).for_each(|a| out.v[a * w + i].store(x[a].to_bits(), Relaxed));
            }
        }
        out
    }

    /// [`Later::settled`], with the best action by regret of every row where the averages were: what its owner does when
    /// it goes on as well as it can. Rows never visited go on as `settled` has them.
    #[allow(dead_code)]
    fn both(&self) -> Later {
        let (out, n) = (self.settled(), self.acts * self.width);
        let best = top(&self.v, self.width, self.acts, self.width);
        for i in 0..self.width {
            let none = (0..self.acts).all(|a| get(&self.v[a * self.width + i]) == 0.0);
            for a in (0..self.acts).map(|a| a * self.width + i) {
                out.v[n + a].store(if none { out.v[a].load(Relaxed) } else { best[a].to_bits() }, Relaxed);
            }
        }
        out
    }

    /// The best action by regret in every row.
    fn best(&self) -> Later {
        let out = Later::new(self.who, self.acts, self.width, self.sharp);
        out.v.iter().zip(top(&self.v, self.width, self.acts, self.width)).for_each(|(o, x)| o.store(x.to_bits(), Relaxed));
        out
    }
}

/// The best action by regret in each row, as a strategy. Rows never visited stay even.
fn top(reg: &[AtomicU32], width: usize, na: usize, rows: usize) -> Vec<f32> {
    let mut v = vec![0.0; na * width];
    for i in 0..rows {
        let x: Vec<f32> = (0..na).map(|a| get(&reg[a * width + i])).collect();
        let best = (0..na).max_by(|&a, &b| x[a].total_cmp(&x[b])).unwrap();
        let none = x.iter().all(|&x| x == 0.0);
        (0..na).for_each(|a| v[a * width + i] = if none { 1.0 / na as f32 } else { (a == best) as u8 as f32 });
    }
    v
}

/// Deals per iteration. They share a runout; the opponents' hands are drawn afresh for each. Every
/// extra deal costs little, because the betting is walked once for all of them.
const DEALS: usize = 48;

/// How likely the opponents are to have come this far, deal by deal.
#[derive(Clone, Copy)]
struct Weights {
    deal: [f32; DEALS],
    /// Lines less likely than this are followed only now and then, with more weight when they are.
    /// That keeps the work bounded however many players there are.
    least: f32,
    /// Makes up for the lines that were not followed.
    odds: f32,
}

/// Sampled deals, seen by the player being trained.
struct Run<'a> {
    bk: &'a Buckets,
    board: Vec<Card>,
    p: usize,
    /// Weight of this iteration in regrets.
    t: f32,
    /// The same in averages. Growing slower than `t` steadies them, which matters while a decision has seen few hands.
    g: f32,
    learn: bool,
    /// Per hand that does not clash with the runout: its row on each street from the root, and its weight.
    rows: Vec<Vec<u32>>,
    w: Vec<f32>,
    /// Per deal and hand: how it ranks against the opponents at showdown, or `CLASH`.
    rank: Vec<f32>,
    /// Per deal and opponent: row on each street, and showdown rank.
    foe: [[[u32; 3]; MAXP]; DEALS],
    strength: [[u32; MAXP]; DEALS],
    /// Kind of card that opened each street after the root.
    class: [u64; 3],
}
/// The hand shares a card with an opponent's in this deal.
const CLASH: f32 = -1.0;

impl Run<'_> {
    /// Adds up, per hand, the weight of the deals it fits into, times `x`.
    fn flat(&self, wt: &Weights, x: f32) -> Vec<f32> {
        let mut out = vec![0.0; self.w.len()];
        for (rank, &w) in self.rank.chunks_exact(self.w.len()).zip(&wt.deal).filter(|x| *x.1 > 0.0) {
            out.iter_mut().zip(rank).for_each(|(o, &r)| *o += if r >= 0.0 { w * x } else { 0.0 });
        }
        out
    }
}

/// Bets considered on the street being solved, richest first; the first that fits is used.
struct Size {
    bet: &'static [f32],
    /// Bets and raises that are not all-in.
    raises: u8,
    spr: f32,
    /// A bet may be raised as long as fewer than this many players have called it. Decisions on the
    /// line really played always have a raise.
    callers: usize,
}
const SIZES: [Size; 5] = [
    Size { bet: &[0.33, 0.75], raises: 2, spr: 1.5, callers: 9 },
    Size { bet: &[0.5], raises: 2, spr: 1.5, callers: 9 },
    Size { bet: &[0.5], raises: 2, spr: 1.0, callers: 2 },
    Size { bet: &[0.33, 0.75], raises: 2, spr: 0.0, callers: 1 },
    Size { bet: &[0.6], raises: 2, spr: 0.0, callers: 1 },
];
/// Chance that any hand takes the action we saw, however wrong that is in equilibrium. Without it
/// nothing would be learned about replying to an unexpected bet.
const TREMBLE: f32 = 0.02;
/// Lines less likely than this are followed only now and then: on a flop, turn and river. With two more
/// streets to come it pays to see more boards instead.
const LEAST: [f32; 3] = [0.03, 0.005, 0.005];
/// Visits to a decision on the next street before its hands, cards and lines are told apart.
const WAIT: u32 = 1000;
/// What they then take over from their bucket, as a multiple of what is theirs by rights. More than one,
/// because the bucket is the best guess until they have been visited often themselves.
const HEAD_START: f32 = 4.0;
/// Iterations done however little time there is, up to about four times the limit: a busy
/// machine must not give a random answer. Clear decisions stop going wrong at about 300, with three players or eight.
const MIN_ITERS: u32 = 500;
const GRACE: Duration = Duration::from_secs(1);
/// Most numbers kept for later streets (four bytes each, so one gigabyte). Beyond it, hands go on sharing buckets.
const MAX_HELD: usize = 250_000_000;
const MAX_NODES: usize = 8000;

fn options(s: &State, z: &Size, played: bool) -> Vec<Action> {
    let call = s.to_call();
    let mut v = if call > 0 { vec![Action::Fold, Action::Call] } else { vec![Action::Call] };
    if !s.can_raise() {
        return v;
    }
    let callers = (0..s.n as usize).filter(|&q| q as u8 != s.agg && s.is_live(q) && s.bet[q] == s.cur_bet).count();
    if s.raises > 0 && callers >= z.callers && !played {
        return v;
    }
    let spr = if played { 1.5 } else { z.spr };
    let max = eff_behind(s).min(s.max_to());
    let after = (s.pot() + call) as f32;
    let left = (max - s.cur_bet) as f32;
    let mut to = vec![];
    if left > 0.0 && s.raises <= z.raises {
        if s.raises < z.raises {
            for &f in if s.raises == 0 { z.bet } else { &[0.75] } {
                let x = (s.cur_bet + (after * f) as i32).max(s.min_to());
                to.push(if (x - s.cur_bet) as f32 > 0.67 * left { max } else { x });
            }
        }
        if left <= spr * after {
            to.push(max);
        }
    }
    to.sort_unstable();
    to.dedup();
    v.extend(to.into_iter().map(|x| s.legalize(Action::RaiseTo(x))));
    v
}

impl Multi {
    /// `base` is the table at the start of a street and `line` what has really happened since.
    pub fn new(base: State, board: &[Card], ranges: &[Range], rake: Rake, line: &[Action]) -> Option<Multi> {
        let mut m = SIZES.iter().find_map(|z| {
            Multi::with_menu(base, board, ranges, rake, MAX_NODES, &|s, hist| {
                let mut v = options(s, z, line.starts_with(hist));
                if let Some(&Action::RaiseTo(x)) = line.get(hist.len()).filter(|_| hist == &line[..hist.len()]) {
                    // The real size replaces any menu size too close to matter.
                    v.retain(|a| !matches!(a, Action::RaiseTo(y) if (*y as f32 / x as f32 - 1.0).abs() < 0.2));
                    v.push(Action::RaiseTo(x));
                }
                v
            })
        })?;
        let mut id = 0;
        for a in line {
            let n = &mut m.nodes[id];
            n.real = n.acts.iter().position(|x| x == a);
            match n.real.map(|i| &n.kids[i]) {
                Some(Kid::Node(k)) => id = *k,
                _ => break,
            }
        }
        Some(m)
    }

    /// Build with a custom menu, given the state and the actions so far on this street.
    pub fn with_menu(
        base: State,
        board: &[Card],
        ranges: &[Range],
        rake: Rake,
        max_nodes: usize,
        menu: &dyn Fn(&State, &[Action]) -> Vec<Action>,
    ) -> Option<Multi> {
        let dead = mask(board);
        let hands: Vec<Vec<Hand>> = (0..base.n as usize)
            .map(|p| {
                if !base.is_live(p) {
                    return vec![];
                }
                let all = COMBOS.iter().enumerate().map(|(c, &(a, b))| Hand { combo: c, cards: bit(a) | bit(b), w: ranges[p][c] });
                all.filter(|h| h.w > 0.0 && h.cards & dead == 0).collect()
            })
            .collect();
        if (0..base.n as usize).any(|p| base.is_live(p) && hands[p].is_empty()) {
            return None;
        }
        let cum = hands.iter().map(|h| h.iter().scan(0.0, |t, h| { *t += h.w; Some(*t) }).collect()).collect();
        let mut nodes = vec![];
        let mut size = 0;
        let mut b = Build { base, hands: &hands, menu, max_nodes, nodes: &mut nodes, size: &mut size };
        b.node(&base, &mut vec![])?;
        Some(Multi {
            base,
            board: board.to_vec(),
            rake,
            cum,
            nodes,
            regret: zeros(size).collect(),
            avg: zeros(size).collect(),
            hands,
            later: (0..64).map(|_| Default::default()).collect(),
            held: AtomicUsize::new(0),
            sharpen: Default::default(),
            iter: AtomicU32::new(0),
            hold: false,
            plain: false,
            follow: false,
            met: Default::default(),
        })
    }

    fn even(&self) -> Weights {
        Weights { deal: [1.0 / DEALS as f32; DEALS], least: LEAST[self.board.len() - 3], odds: 1.0 }
    }

    pub fn blocks(&self) -> usize {
        self.later.iter().map(|m| m.read().unwrap().len()).sum()
    }

    pub fn iterations(&self) -> u32 {
        self.iter.load(Relaxed)
    }

    fn actors(&self) -> Vec<usize> {
        (0..self.base.n as usize).filter(|&p| self.base.can_act(p)).collect()
    }

    pub fn solve(&self, bk: &Buckets, max_iters: u32, limit: Duration, seed: u64) {
        self.actors().iter().for_each(|&p| self.sharpen[p].store(true, Relaxed));
        self.train(bk, &self.actors(), max_iters, limit, seed)
    }

    fn train(&self, bk: &Buckets, who: &[usize], max_iters: u32, limit: Duration, seed: u64) {
        // The clock starts with the work: with several solves at once this one may have to wait its turn.
        let start = std::sync::OnceLock::new();
        // Averaging visits the whole tree, so big trees do it less often.
        let every = (self.avg.len() / 100_000).max(8) as u32;
        (0..rayon::current_num_threads()).into_par_iter().for_each(|j| {
            let mut rng = Rng::new(seed ^ (j as u64 + 1) << 32);
            let t0 = *start.get_or_init(Instant::now);
            loop {
                let t = self.iter.fetch_add(1, Relaxed);
                if t >= max_iters || (t0.elapsed() >= limit && (t >= MIN_ITERS || t0.elapsed() >= limit * 4 + GRACE)) {
                    self.iter.fetch_sub(1, Relaxed);
                    break;
                }
                for &p in who {
                    if let Some(run) = self.sample(bk, p, t as f32 + 1.0, true, &mut rng) {
                        self.walk(0, &run, &self.even(), &vec![1.0; run.w.len()], &mut rng);
                    }
                    // Averages are taken over the whole street tree at once, so they carry no
                    // sampling noise. That is slow, hence only now and then.
                    if t % every == every - 1 {
                        let reach = vec![(t as f32 + 1.0).sqrt(); self.hands[p].len()];
                        self.average(0, p, &reach);
                    }
                }
            }
        });
    }

    /// Hands for every opponent of `p`, by weight and avoiding `dead` cards; any clash redraws them all,
    /// which keeps the odds right.
    fn draw(&self, p: usize, dead: u64, rng: &mut Rng) -> Option<([usize; MAXP], u64)> {
        let n = self.base.n as usize;
        let mut pick = [0usize; MAXP];
        for _ in 0..2000 {
            let mut used = dead;
            let ok = (0..n).filter(|&q| q != p && self.base.is_live(q)).all(|q| {
                let c = &self.cum[q];
                let x = rng.f32() * c[c.len() - 1];
                pick[q] = c.partition_point(|&y| y <= x).min(c.len() - 1);
                let h = self.hands[q][pick[q]].cards;
                let free = used & h == 0;
                used |= h;
                free
            });
            if ok {
                return Some((pick, used & !dead));
            }
        }
        None
    }

    fn sample<'a>(&self, bk: &'a Buckets, p: usize, t: f32, learn: bool, rng: &mut Rng) -> Option<Run<'a>> {
        let n = self.base.n as usize;
        // The first deal picks the runout, so runouts come up as often as they should; the other
        // deals are drawn given that runout.
        let mut deals = vec![self.draw(p, mask(&self.board), rng)?];
        let mut board = self.board.clone();
        let mut used = mask(&board) | deals[0].1;
        while board.len() < 5 {
            let c = rng.below(52) as u8;
            if used & bit(c) == 0 {
                used |= bit(c);
                board.push(c);
            }
        }
        let full = mask(&board);
        while deals.len() < DEALS {
            deals.push(self.draw(p, full, rng)?);
        }
        let root = self.board.len();
        let live: Vec<usize> = (0..n).filter(|&q| q != p && self.base.is_live(q)).collect();
        let mine: Vec<(u32, &Hand)> =
            self.hands[p].iter().enumerate().filter(|(_, h)| h.cards & full == 0).map(|(i, h)| (i as u32, h)).collect();
        if mine.is_empty() {
            return None;
        }
        let mut foe = [[[0u32; 3]; MAXP]; DEALS];
        for (f, d) in foe.iter_mut().zip(&deals) {
            live.iter().for_each(|&q| f[q][0] = d.0[q] as u32);
        }
        let mut rows = vec![mine.iter().map(|x| x.0).collect::<Vec<u32>>()];
        let mut class = [0; 3];
        for len in root + 1..=5 {
            let row = bk.row(&board[..len]);
            let s = len - root;
            class[s] = public_class(&board[..len - 1], board[len - 1]) as u64;
            let of = |h: &Hand| {
                let (a, b) = COMBOS[h.combo];
                row.get(a, b) as u32
            };
            rows.push(mine.iter().map(|x| of(x.1)).collect());
            for (f, d) in foe.iter_mut().zip(&deals) {
                live.iter().for_each(|&q| f[q][s] = of(&self.hands[q][d.0[q]]));
            }
        }
        // Showdown ranks: opponents get odd numbers, our hands fall between or on them.
        let mut strength = [[0u32; MAXP]; DEALS];
        let ours: Vec<u32> = mine.iter().map(|(_, h)| eval(full | h.cards)).collect();
        let mut rank = Vec::with_capacity(DEALS * mine.len());
        for (st, d) in strength.iter_mut().zip(&deals) {
            live.iter().for_each(|&q| st[q] = eval(full | self.hands[q][d.0[q]].cards));
            let mut lv: Vec<u32> = live.iter().map(|&q| st[q]).collect();
            lv.sort_unstable();
            lv.dedup();
            let rank_of = |x: u32| {
                let below = lv.iter().filter(|&&y| y < x).count();
                2 * below + (lv.get(below) == Some(&x)) as usize
            };
            rank.extend(mine.iter().zip(&ours).map(|((_, h), &x)| if h.cards & d.1 != 0 { CLASH } else { rank_of(x) as f32 }));
            live.iter().for_each(|&q| st[q] = rank_of(st[q]) as u32);
        }
        let w = mine.iter().map(|x| x.1.w).collect();
        Some(Run { bk, board, p, t: if self.plain { 1.0 } else { t }, g: t.sqrt(), learn, rows, w, rank, foe, strength, class })
    }

    /// Regret matching over `na` actions for one row.
    fn matched(reg: &[AtomicU32], width: usize, na: usize, row: usize, out: &mut [f32]) {
        let mut sum = 0.0;
        for a in 0..na {
            out[a] = get(&reg[a * width + row]).max(0.0);
            sum += out[a];
        }
        out[..na].iter_mut().for_each(|x| *x = if sum > 0.0 { *x / sum } else { 1.0 / na as f32 });
    }

    /// Strategy of one hand at a street node.
    fn play(&self, n: &Node, row: usize, learn: bool, out: &mut [f32]) {
        let (na, w) = (n.acts.len(), self.hands[n.player].len());
        if let Some(l) = &n.lock {
            (0..na).for_each(|a| out[a] = l[a * w + row]);
            return;
        }
        if !learn {
            let sum: f32 = (0..na).map(|a| get(&self.avg[n.at + a * w + row])).sum();
            if sum > 0.0 {
                (0..na).for_each(|a| out[a] = get(&self.avg[n.at + a * w + row]) / sum);
                return;
            }
        }
        Self::matched(&self.regret[n.at..], w, na, row, out);
    }

    /// Follows every action an opponent may take, or, once a line has become unlikely, some of them with
    /// their weight raised to match. Costs more than following a single one, and is far less noisy.
    fn each(
        sig: &[[f32; 16]; DEALS], na: usize, wt: &Weights, real: Option<usize>, m: usize, rng: &mut Rng,
        go: &mut dyn FnMut(usize, &Weights, &mut Rng) -> Vec<f32>,
    ) -> Vec<f32> {
        let total: f32 = wt.deal.iter().sum();
        let mut out = vec![0.0; m];
        for a in 0..na {
            let w: f32 = sig.iter().zip(&wt.deal).map(|(s, w)| s[a] * w).sum();
            if w <= 0.0 {
                continue;
            }
            // The line really played is always followed: its answers are what we are here for.
            let (keep, least) = if real == Some(a) { (1.0, wt.least * w / total) } else { ((w / wt.least).min(1.0), wt.least) };
            if keep >= 1.0 || rng.f32() < keep {
                let v = go(a, &Weights { deal: std::array::from_fn(|d| wt.deal[d] * sig[d][a] / keep), least, odds: wt.odds / keep }, rng);
                out.iter_mut().zip(&v).for_each(|(o, v)| *o += v);
            }
        }
        out
    }

    /// Values of all our hands at a street node, summed over the deals by weight.
    fn walk(&self, id: usize, r: &Run, wt: &Weights, reach: &[f32], rng: &mut Rng) -> Vec<f32> {
        let n = &self.nodes[id];
        let na = n.acts.len();
        let next = |a: usize, wt: &Weights, reach: &[f32], rng: &mut Rng| match &n.kids[a] {
            Kid::Node(k) => self.walk(*k, r, wt, reach, rng),
            Kid::Leave(s) => self.leave(s, r, wt, reach, rng),
        };
        if n.player != r.p {
            let mut sig = [[0.0; 16]; DEALS];
            let real = n.real.filter(|_| r.learn);
            for (d, sig) in sig.iter_mut().enumerate().filter(|x| wt.deal[x.0] > 0.0) {
                self.play(n, r.foe[d][n.player][0] as usize, r.learn, sig);
                // Our own past play is known, so nobody may count on it going wrong.
                if let Some(real) = real.filter(|_| n.lock.is_none()) {
                    sig[..na].iter_mut().for_each(|x| *x *= 1.0 - TREMBLE);
                    sig[real] += TREMBLE;
                }
            }
            return Self::each(&sig, na, wt, real, r.w.len(), rng, &mut |a, wt, rng| next(a, wt, reach, rng));
        }
        let w = self.hands[r.p].len();
        let mut sig = [0.0; 16];
        // Strategy by action, then hand.
        let m = r.w.len();
        let mut play = vec![0.0; na * m];
        for (j, &row) in r.rows[0].iter().enumerate() {
            self.play(n, row as usize, r.learn, &mut sig);
            (0..na).for_each(|a| play[a * m + j] = sig[a]);
        }
        let vals: Vec<Vec<f32>> = play.chunks_exact(m).enumerate().map(|(a, play)| next(a, wt, &self.down(r, reach, play), rng)).collect();
        let mut out = vec![0.0; m];
        for (play, v) in play.chunks_exact(m).zip(&vals) {
            out.iter_mut().zip(v).zip(play).for_each(|((o, v), p)| *o += v * p);
        }
        if r.learn && n.lock.is_none() {
            for (a, v) in vals.iter().enumerate() {
                let reg = &self.regret[n.at + a * w..][..w];
                r.rows[0].iter().zip(v).zip(&out).for_each(|((&row, v), o)| add(&reg[row as usize], r.t * (v - o)));
            }
        }
        out
    }

    /// Our hands' values at a showdown.
    fn showdown(&self, s: &State, r: &Run, wt: &Weights) -> Vec<f32> {
        let p = r.p;
        let m = r.w.len();
        let mut out = vec![0.0; m];
        let foes: Vec<usize> = (0..s.n as usize).filter(|&q| q != p && s.is_live(q)).collect();
        let level = foes.iter().all(|&q| s.total[q] == s.total[p]);
        let lose = -s.total[p] as f32;
        let pot = s.pot() as f32;
        let pot = pot - self.rake.of(pot);
        for (d, rank) in r.rank.chunks_exact(m).enumerate().filter(|x| wt.deal[x.0] > 0.0) {
            let st = &r.strength[d];
            let w = wt.deal[d];
            if level {
                let best = foes.iter().map(|&q| st[q]).max().unwrap();
                let tie = foes.iter().filter(|&&q| st[q] == best).count();
                let (win, tie, lose, best) = (w * (lose + pot), w * (lose + pot / (tie + 1) as f32), w * lose, best as f32);
                for (o, &x) in out.iter_mut().zip(rank) {
                    let v = if x > best { win } else if x == best { tie } else { lose };
                    *o += if x >= 0.0 { v } else { 0.0 };
                }
            } else {
                let mut st = *st;
                let mut pay = [0.0; 2 * MAXP + 1];
                let top = 2 * foes.len().max(self.base.live() as usize - 1) + 1;
                for (c, x) in pay[..top].iter_mut().enumerate() {
                    st[p] = c as u32;
                    *x = w * s.payoffs(&st, self.rake)[p];
                }
                out.iter_mut().zip(rank).filter(|x| *x.1 >= 0.0).for_each(|(o, &x)| *o += pay[x as usize]);
            }
        }
        out
    }

    /// Values once the betting on the street is over.
    fn leave(&self, s: &State, r: &Run, wt: &Weights, reach: &[f32], rng: &mut Rng) -> Vec<f32> {
        let p = r.p;
        if !s.is_live(p) {
            return r.flat(wt, -s.total[p] as f32);
        }
        if s.done {
            return if s.live() == 1 { r.flat(wt, s.payoffs(&[0; MAXP], self.rake)[p]) } else { self.showdown(s, r, wt) };
        }
        let menu = menu(s);
        let na = menu.n;
        let depth = (s.street - self.base.street) as usize;
        let after = |a: usize| {
            let mut t = *s;
            t.apply(menu.act[a]);
            t
        };
        if na == 1 {
            return self.leave(&after(0), r, wt, reach, rng);
        }
        let block = self.block(s, &menu, r, depth);
        let width = block.width;
        let who = s.to_act as usize;
        // On which street a hand's row was looked up: the first tells every hand apart.
        let by = if block.sharp { 0 } else { depth };
        if who != p {
            let mut sig = [[0.0; 16]; DEALS];
            for (d, sig) in sig.iter_mut().enumerate().filter(|x| wt.deal[x.0] > 0.0) {
                let row = r.foe[d][who][by] as usize;
                if !r.learn {
                    let none = (0..na).all(|a| get(&block.v[a * width + row]) == 0.0);
                    self.met[0].fetch_add((wt.deal[d] * 1e6) as u64, Relaxed);
                    self.met[1].fetch_add((wt.deal[d] * none as u8 as f32 * 1e6) as u64, Relaxed);
                }
                Self::matched(&block.v, width, na, row, sig);
            }
            return Self::each(&sig, na, wt, None, r.w.len(), rng, &mut |a, wt, rng| self.leave(&after(a), r, wt, reach, rng));
        }
        let rows = &r.rows[by][..r.w.len()];
        let m = rows.len();
        // Strategy by action, then row.
        let mut sig = vec![0.0f32; na * width];
        let mut sum = vec![0.0f32; width];
        let from = if self.follow { na * width } else { 0 };
        for (sig, reg) in sig.chunks_exact_mut(width).zip(block.v[from..].chunks_exact(width)) {
            for ((x, sum), reg) in sig.iter_mut().zip(&mut sum).zip(reg) {
                *x = get(reg).max(0.0);
                *sum += *x;
            }
        }
        for sig in sig.chunks_exact_mut(width) {
            sig.iter_mut().zip(&sum).for_each(|(x, &sum)| *x = if sum > 0.0 { *x / sum } else { 1.0 / na as f32 });
        }
        let mut out = vec![0.0; m];
        let mut vals = Vec::with_capacity(na);
        for (a, sig) in sig.chunks_exact(width).enumerate() {
            let play: Vec<f32> = rows.iter().map(|&b| sig[b as usize]).collect();
            let v = self.leave(&after(a), r, wt, &self.down(r, reach, &play), rng);
            out.iter_mut().zip(&v).zip(&play).for_each(|((o, v), p)| *o += v * p);
            vals.push(v);
        }
        if r.learn && !self.hold {
            block.seen.fetch_add(1, Relaxed);
            for (v, reg) in vals.iter().zip(block.v.chunks_exact(width)) {
                if block.sharp {
                    out.iter().zip(v).zip(rows).for_each(|((o, v), &b)| add(&reg[b as usize], r.t * (v - o)));
                    continue;
                }
                // Hands sharing a row count in proportion to how often they are held.
                let mut sum = [0.0f32; K];
                out.iter().zip(v).zip(rows).zip(&r.w).for_each(|(((o, v), &b), w)| sum[b as usize] += w * (v - o));
                reg.iter().zip(&sum).filter(|x| *x.1 != 0.0).for_each(|(x, d)| add(x, r.t * d));
            }
            if !self.plain {
                let mut held = vec![0.0f32; width];
                rows.iter().zip(reach).zip(&r.w).for_each(|((&b, x), w)| held[b as usize] += x * w);
                for (sig, avg) in sig.chunks_exact(width).zip(block.v[na * width..].chunks_exact(width)) {
                    avg.iter().zip(sig).zip(&held).filter(|x| *x.1 > 0.0).for_each(|((x, s), h)| add(x, r.g * wt.odds * h * s));
                }
            }
        }
        out
    }

    /// How likely our hands are to come here and then take an action. Only averages need it.
    fn down(&self, r: &Run, reach: &[f32], play: &[f32]) -> Vec<f32> {
        if !r.learn || self.plain {
            return vec![];
        }
        // Hands that never do still get an answer, in case one does.
        reach.iter().zip(play).map(|(r, p)| r * p.max(1e-3)).collect()
    }

    /// What identifies a later decision, short of the cards.
    fn spot(&self, s: &State, m: &Menu) -> u64 {
        let size = ((s.pot() as f32).log2() * 4.0).round() as u64;
        let mut h = key(s, m);
        for x in [s.folded as u64 | (s.allin as u64) << 16, s.to_act as u64 | size << 16 | (m.n as u64) << 32] {
            h = (h ^ x).wrapping_mul(0x9E37_79B9_7F4A_7C15);
            h ^= h >> 29;
        }
        h
    }

    /// The same for one river or turn card, with the whole betting line told apart: which bets were made, and
    /// by whom, says a lot about the hands they were made with.
    fn exact_spot(h: u64, s: &State, card: Card) -> u64 {
        let h = Self::with(h, 1 << 40 | (card as u64) << 16 | (s.prev_agg as u64) << 8 | s.agg as u64);
        s.total[..s.n as usize].iter().fold(h, |h, &x| Self::with(h, x as u64))
    }

    fn with(h: u64, x: u64) -> u64 {
        let h = (h ^ x).wrapping_mul(0x9E37_79B9_7F4A_7C15);
        h ^ h >> 29
    }

    fn find(&self, h: u64) -> Option<Block> {
        self.later[(h >> 58) as usize].read().unwrap().get(&h).cloned()
    }

    fn insert(&self, h: u64, b: Later) -> Block {
        self.held.fetch_add(b.v.len(), Relaxed);
        self.later[(h >> 58) as usize].write().unwrap().entry(h).or_insert_with(|| Arc::new(b)).clone()
    }

    /// Regrets and strategies of a later-street decision.
    fn block(&self, s: &State, m: &Menu, r: &Run, depth: usize) -> Block {
        let who = s.to_act as usize;
        let h = self.spot(s, m);
        let rough = Self::with(h, r.class[depth]);
        if depth == 1 {
            let fine = Self::exact_spot(h, s, r.board[self.board.len()]);
            if let Some(b) = self.find(fine) {
                return b;
            }
            if r.learn && self.sharpen[who].load(Relaxed) && self.held.load(Relaxed) < MAX_HELD {
                let from = self.find(rough);
                // Short solves and rare lines keep sharing: told apart too soon, every hand starts from next
                // to nothing. An attacker in `gain` learns for one player only and always looks closely.
                if self.plain || from.as_ref().is_some_and(|b| b.seen.load(Relaxed) >= WAIT) {
                    return self.insert(fine, self.split(from.as_deref(), who, m.n, r));
                }
            }
        }
        match self.find(rough) {
            Some(b) => b,
            None if r.learn => self.insert(rough, Later::new(who, m.n, K, false)),
            None => Arc::new(Later::new(who, m.n, K, false)),
        }
    }

    /// A decision told apart by hand and card, starting from what its bucket has learned so far.
    fn split(&self, from: Option<&Later>, who: usize, na: usize, r: &Run) -> Later {
        let hands = &self.hands[who];
        let w = hands.len();
        let out = Later::new(who, na, w, true);
        let Some(from) = from else { return out };
        let row = r.bk.row(&r.board[..self.board.len() + 1]);
        let bucket: Vec<usize> = hands.iter().map(|h| row.get(COMBOS[h.combo].0, COMBOS[h.combo].1)).collect();
        let mut held = [0.0f32; K];
        bucket.iter().zip(hands).filter(|x| *x.0 < K).for_each(|(&b, h)| held[b] += h.w);
        for (i, &b) in bucket.iter().enumerate().filter(|x| *x.1 < K) {
            // A bucket has added up all its hands over all cards of a kind, about a dozen.
            let share = HEAD_START / (12.0 * held[b]);
            for a in 0..na {
                out.v[a * w + i].store((get(&from.v[a * K + b]) * share).to_bits(), Relaxed);
                out.v[(na + a) * w + i].store((get(&from.v[(na + a) * K + b]) * share * hands[i].w).to_bits(), Relaxed);
            }
        }
        out
    }

    /// Average play at a decision on a later street after `cards`, by action and then by hand of the player to
    /// act, in order of combos: just as [`Multi::gain`] lets the others play it.
    pub fn later_play(&self, bk: &Buckets, s: &State, cards: &[Card]) -> Vec<f32> {
        let m = menu(s);
        let who = s.to_act as usize;
        let (na, w) = (m.n, self.hands[who].len());
        let mut board = self.board.clone();
        let mut class = [0; 3];
        for (k, &c) in cards.iter().enumerate() {
            class[k + 1] = public_class(&board, c) as u64;
            board.push(c);
        }
        let h = self.spot(s, &m);
        let fine = (cards.len() == 1).then(|| self.find(Self::exact_spot(h, s, cards[0]))).flatten();
        let Some(b) = fine.or_else(|| self.find(Self::with(h, class[cards.len()]))) else { return vec![1.0 / na as f32; na * w] };
        let b = b.settled();
        let row = bk.row(&board);
        let mut out = vec![0.0; na * w];
        let mut sig = [0.0; 16];
        for (i, h) in self.hands[who].iter().enumerate() {
            let at = if b.sharp { i } else { row.get(COMBOS[h.combo].0, COMBOS[h.combo].1) };
            Self::matched(&b.v, b.width, na, if at < b.width { at } else { 0 }, &mut sig);
            (0..na).for_each(|a| out[a * w + i] = sig[a]);
        }
        out
    }

    fn average(&self, id: usize, p: usize, reach: &[f32]) {
        let n = &self.nodes[id];
        let na = n.acts.len();
        let go = |a: usize, reach: &[f32]| {
            if let Kid::Node(k) = n.kids[a] {
                self.average(k, p, reach);
            }
        };
        if n.player != p {
            (0..na).for_each(|a| go(a, reach));
            return;
        }
        let w = reach.len();
        let mut sig = [0.0; 16];
        let mut down = vec![0.0; na * w];
        for i in 0..w {
            self.play(n, i, true, &mut sig);
            for a in 0..na {
                // Hands that never come this way still get an answer, in case one does.
                down[a * w + i] = reach[i] * sig[a].max(1e-3);
                add(&self.avg[n.at + a * w + i], reach[i] * sig[a]);
            }
        }
        (0..na).for_each(|a| go(a, &down[a * w..][..w]));
    }

    pub fn at(&self, path: &[usize]) -> &Node {
        &self.nodes[self.id(path)]
    }

    fn id(&self, path: &[usize]) -> usize {
        path.iter().fold(0, |n, &i| match self.nodes[n].kids[i] {
            Kid::Node(k) => k,
            _ => panic!("path leaves the street"),
        })
    }

    /// Path and table state of every decision on the street.
    pub fn states(&self) -> Vec<(Vec<usize>, State)> {
        let (mut out, mut todo) = (vec![], vec![(0, vec![], self.base)]);
        while let Some((id, path, s)) = todo.pop() {
            for (i, k) in self.nodes[id].kids.iter().enumerate() {
                if let Kid::Node(k) = k {
                    let (mut p, mut t) = (path.clone(), s);
                    p.push(i);
                    t.apply(self.nodes[id].acts[i]);
                    todo.push((*k, p, t));
                }
            }
            out.push((path, s));
        }
        out
    }

    /// Whether child `i` of a node is another decision on this street.
    pub fn has(&self, path: &[usize], i: usize) -> bool {
        matches!(self.at(path).kids[i], Kid::Node(_))
    }

    /// Average strategy of a combo at a street node.
    pub fn strategy(&self, path: &[usize], combo: usize) -> Option<Vec<f32>> {
        let n = self.at(path);
        let i = self.hands[n.player].binary_search_by_key(&combo, |h| h.combo).ok()?;
        let mut out = vec![0.0; n.acts.len()];
        self.play(n, i, false, &mut out);
        Some(out)
    }

    /// Fix the strategy at a street node: `strat(combo, action index)`, normalised here.
    pub fn lock(&mut self, path: &[usize], strat: impl Fn(usize, usize) -> f32) {
        let id = self.id(path);
        let n = &self.nodes[id];
        let (h, na) = (&self.hands[n.player], n.acts.len());
        let mut v = vec![0.0; na * h.len()];
        for (i, x) in h.iter().enumerate() {
            let row: Vec<f32> = (0..na).map(|a| strat(x.combo, a)).collect();
            let sum: f32 = row.iter().sum();
            (0..na).for_each(|a| v[a * h.len() + i] = if sum > 0.0 { row[a] / sum } else { 1.0 / na as f32 });
        }
        self.nodes[id].lock = Some(v);
    }

    /// Average chips won by a player from here on, relative to the start of the hand.
    fn value(&self, bk: &Buckets, p: usize, samples: usize, seed: u64) -> f64 {
        let (v, w) = (0..64u64)
            .into_par_iter()
            .map(|j| {
                let mut rng = Rng::new(seed ^ j << 40);
                let (mut v, mut w) = (0.0, 0.0);
                for _ in 0..samples / 64 {
                    let Some(r) = self.sample(bk, p, 1.0, false, &mut rng) else { continue };
                    let sum = |v: Vec<f32>| v.iter().zip(&r.w).map(|(v, w)| (v * w) as f64).sum::<f64>();
                    v += sum(self.walk(0, &r, &self.even(), &[], &mut rng));
                    w += sum(r.flat(&self.even(), 1.0));
                }
                (v, w)
            })
            .reduce(|| (0.0, 0.0), |a, b| (a.0 + b.0, a.1 + b.1));
        v / w
    }

    /// Chips a player could gain by changing only their own strategy, found by training them
    /// against the others' fixed play. The others keep their strategies on later streets too, where
    /// the attacker sees hands by bucket only, so before the river this is a lower bound. Lines the
    /// solve never reached are played at random by the others, which counts against them.
    pub fn gain(&self, bk: &Buckets, p: usize, iters: u32, seed: u64) -> Gain {
        let nodes = self.nodes.iter().map(|n| {
            let w = self.hands[n.player].len();
            let mut out = [0.0; 16];
            let mut v = vec![0.0; n.acts.len() * w];
            for i in 0..w {
                self.play(n, i, false, &mut out);
                (0..n.acts.len()).for_each(|a| v[a * w + i] = out[a]);
            }
            let kids = n.kids.iter().map(|k| match k { Kid::Node(i) => Kid::Node(*i), Kid::Leave(s) => Kid::Leave(*s) }).collect();
            Node { player: n.player, acts: n.acts.clone(), kids, at: n.at, lock: Some(v), real: None }
        });
        let mut best = Multi {
            base: self.base,
            board: self.board.clone(),
            rake: self.rake,
            hands: self.hands.iter().map(|h| h.iter().map(|h| Hand { ..*h }).collect()).collect(),
            cum: self.cum.clone(),
            nodes: nodes.collect(),
            regret: zeros(self.regret.len()).collect(),
            avg: zeros(self.avg.len()).collect(),
            later: self.later.iter().map(|m| RwLock::new(m.read().unwrap().iter().map(|(k, b)| (*k, Arc::new(b.settled()))).collect())).collect(),
            held: AtomicUsize::new(0),
            sharpen: Default::default(),
            iter: AtomicU32::new(0),
            hold: false,
            plain: true,
            follow: false,
            met: Default::default(),
        };
        let samples = 1 << 10;
        // Everyone's average play first, then the same deals after the attacker has trained.
        let before = best.value(bk, p, samples, seed ^ 5);
        let mine: Vec<usize> = (0..best.nodes.len()).filter(|&i| best.nodes[i].player == p).collect();
        let mut out = Gain::default();
        for (hold, sharp) in [(true, false), (false, false), (false, true)] {
            // The others stand still, so every deal says the same about each action: weigh them all
            // alike, and finish on whichever action did best.
            best.hold = hold;
            best.sharpen[p].store(sharp, Relaxed);
            for &i in &mine {
                let n = &mut best.nodes[i];
                n.lock = None;
                best.regret[n.at..][..n.acts.len() * best.hands[p].len()].iter().for_each(|x| x.store(0, Relaxed));
            }
            best.train(bk, &[p], best.iterations() + iters / if hold { 4 } else { 1 }, Duration::from_secs(3600), seed + hold as u64 + 2 * sharp as u64);
            for &i in &mine {
                let (at, na, w) = (best.nodes[i].at, best.nodes[i].acts.len(), best.hands[p].len());
                best.nodes[i].lock = Some(top(&best.regret[at..], w, na, w));
            }
            if !hold {
                for m in &mut best.later {
                    m.get_mut().unwrap().values_mut().filter(|b| b.who == p).for_each(|b| *b = Arc::new(b.best()));
                }
            }
            best.met = Default::default();
            let v = best.value(bk, p, samples, seed ^ 5) - before;
            *(if hold { &mut out.street } else if sharp { &mut out.total } else { &mut out.shared }) = v;
        }
        let met = best.met.each_ref().map(|x| x.load(Relaxed) as f64);
        out.unknown = met[1] / met[0].max(1.0);
        out
    }
}

struct Build<'a> {
    base: State,
    hands: &'a [Vec<Hand>],
    menu: &'a dyn Fn(&State, &[Action]) -> Vec<Action>,
    max_nodes: usize,
    nodes: &'a mut Vec<Node>,
    size: &'a mut usize,
}

impl Build<'_> {
    fn node(&mut self, s: &State, hist: &mut Vec<Action>) -> Option<usize> {
        if self.nodes.len() >= self.max_nodes {
            return None;
        }
        let id = self.nodes.len();
        let player = s.to_act as usize;
        let mut acts = (self.menu)(s, hist);
        acts.sort_by_key(|a| match a { Action::Fold => -2, Action::Call => -1, Action::RaiseTo(x) => *x });
        acts.dedup();
        debug_assert!(acts.len() <= 16);
        let at = *self.size;
        *self.size += acts.len() * self.hands[player].len();
        self.nodes.push(Node { player, acts: acts.clone(), kids: vec![], at, lock: None, real: None });
        let mut kids = vec![];
        for a in acts {
            let mut t = *s;
            t.apply(a);
            kids.push(if t.done || t.street != self.base.street {
                Kid::Leave(t)
            } else {
                hist.push(a);
                let k = self.node(&t, hist);
                hist.pop();
                Kid::Node(k?)
            });
        }
        self.nodes[id].kids = kids;
        Some(id)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Folded money, side pots and showdown ranks agree with a direct count.
    #[test]
    fn all_in_values_match_equity() {
        // Three players all-in for different amounts on the turn: only the last one decides.
        let mut s = State::new(&[4000, 2000, 6000]);
        for a in [Action::RaiseTo(300), Action::Call, Action::Call, Action::Call, Action::Call, Action::Call] {
            s.apply(a);
        }
        assert_eq!(s.street, 2);
        s.apply(Action::RaiseTo(3700));
        s.apply(Action::Call);
        let board = parse_cards("Ah8d5c2s").unwrap();
        let hole = ["AcKc", "8h8s", "7h6h"].map(|h| parse_cards(h).unwrap());
        let ranges: Vec<Range> = hole
            .iter()
            .map(|h| { let mut r = vec![0.0; NC]; r[combo(h[0], h[1])] = 1.0; r })
            .collect();
        let m = Multi::new(s, &board, &ranges, Rake::NONE, &[]).unwrap();
        // Count every river by hand.
        let used = mask(&board) | hole.iter().fold(0, |x, h| x | mask(h));
        let rivers: Vec<u8> = (0..52).filter(|&c| used & bit(c) == 0).collect();
        let mut t = s;
        t.apply(Action::Call);
        let ev = rivers.iter().map(|&c| {
            let bd = mask(&board) | bit(c);
            let st: Vec<u32> = hole.iter().map(|h| eval(bd | mask(h))).collect();
            t.payoffs(&st, Rake::NONE)[2] as f64
        }).sum::<f64>() / rivers.len() as f64;
        let mut rng = Rng::new(1);
        let call = m.nodes[0].acts.iter().position(|a| *a == Action::Call).unwrap();
        let bk = Buckets::load_or_build(&std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("data/cache"));
        let (mut sum, mut n) = (0.0, 0);
        for _ in 0..40_000 {
            // No sample when the river is one of our own cards.
            let Some(r) = m.sample(&bk, 2, 1.0, false, &mut rng) else { continue };
            n += 1;
            let Kid::Leave(k) = &m.nodes[0].kids[call] else { panic!() };
            sum += m.leave(k, &r, &m.even(), &[], &mut rng)[0] as f64;
        }
        assert!((sum / n as f64 - ev).abs() < 60.0, "{} vs {ev}", sum / n as f64);
    }

    /// Nobody can gain much against a solved three-way river pot.
    #[test]
    fn three_way_river_is_stable() {
        let bk = Buckets::load_or_build(&std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("data/cache"));
        let mut s = State::new(&[3000; 3]);
        s.apply(Action::RaiseTo(500));
        (0..8).for_each(|_| s.apply(Action::Call));
        assert_eq!((s.street, s.live()), (3, 3));
        let r = parse_range("22+,A2s+,KTs+,QTs+,JTs,T9s,ATo+,KQo").unwrap();
        let m = Multi::new(s, &parse_cards("Ks9h5d3cTs").unwrap(), &[r.clone(), r.clone(), r], Rake::MICRO, &[]).unwrap();
        m.solve(&bk, 25_000, Duration::from_secs(20), 1);
        for p in 0..3 {
            let g = m.gain(&bk, p, 40_000, 3).total / s.pot() as f64;
            assert!((-0.003..0.015).contains(&g), "player {p} could gain {g}");
        }
    }

    fn flop(n: usize, put: i32, stack: i32) -> State {
        let mut s = State::new(&vec![stack; n]);
        s.apply(Action::RaiseTo(put));
        while s.street < 1 {
            s.apply(Action::Call);
        }
        s
    }

    fn wide() -> Range {
        parse_range("22+,A2s+,K8s+,Q9s+,J8s+,T8s+,97s+,86s+,76s,65s,A9o+,KTo+,QTo+,JTo").unwrap()
    }

    /// Whatever the number of players, a bet can be raised, by the next player and by us on the real line.
    #[test]
    fn every_tree_can_raise() {
        let raise = |m: &Multi, path: &[usize]| m.at(path).acts.iter().any(|a| matches!(a, Action::RaiseTo(_)));
        for n in 3..=8 {
            for (put, stack) in [(300, 10000), (900, 10000), (300, 2500)] {
                let s = flop(n, put, stack);
                let board = parse_cards("Ks9h5d").unwrap();
                let bet = Action::RaiseTo(s.pot() / 2);
                let m = Multi::new(s, &board, &vec![wide(); n], Rake::MICRO, &[]).unwrap();
                let i = m.at(&[]).acts.iter().position(|a| matches!(a, Action::RaiseTo(_))).unwrap();
                assert!(raise(&m, &[i]), "{n} players, {stack} deep");
                // The last player, after a bet and calls from everyone else.
                let mut line = vec![bet];
                line.resize(n - 1, Action::Call);
                let m = Multi::new(s, &board, &vec![wide(); n], Rake::MICRO, &line).unwrap();
                println!("{n} players {stack} deep: {} nodes", m.nodes.len());
                let path: Vec<usize> = (0..line.len()).scan(vec![], |p, k| {
                    let i = m.at(p).acts.iter().position(|a| *a == line[k]).unwrap();
                    p.push(i);
                    Some(i)
                }).collect();
                assert!(raise(&m, &path), "{n} players, {stack} deep, facing calls");
            }
        }
    }

    /// Opponents know our past play on this street: no paying off a bet that was never a bluff.
    #[test]
    fn locked_play_has_no_accidents() {
        let bk = Buckets::load_or_build(&std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("data/cache"));
        let mut s = flop(3, 500, 4000);
        (0..6).for_each(|_| s.apply(Action::Call));
        let line = [Action::Call, Action::RaiseTo(1000)];
        let mut m = Multi::new(s, &parse_cards("Ks9h5d3cTs").unwrap(), &vec![wide(); 3], Rake::MICRO, &line).unwrap();
        let cb = |h: &str| { let c = parse_cards(h).unwrap(); combo(c[0], c[1]) };
        let sets = ["KhKd", "KdKc", "KhKc", "9s9d", "9s9c", "9d9c", "5s5h", "5s5c", "5h5c"].map(cb);
        let path: Vec<usize> = vec![m.at(&[]).acts.iter().position(|a| *a == Action::Call).unwrap()];
        let acts = m.at(&path).acts.clone();
        m.lock(&path, |c, a| (if sets.contains(&c) { acts[a] == line[1] } else { acts[a] == Action::Call }) as u8 as f32);
        m.solve(&bk, 20_000, Duration::from_secs(60), 1);
        let to = [path[0], acts.iter().position(|a| *a == line[1]).unwrap()];
        // A bluff raise may still work: the bettor has not been told what to do about one.
        let call = m.strategy(&to, cb("KhTh")).unwrap()[1];
        assert!(call < 0.02, "two pair calls {call} against a bet that is always a set");
    }

    /// A turn solve knows each river for what it is: the best hand never folds there, and hands that cannot
    /// beat anything do not call.
    #[test]
    fn rivers_are_told_apart() {
        let bk = Buckets::load_or_build(&std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("data/cache"));
        let mut s = flop(3, 500, 3000);
        (0..3).for_each(|_| s.apply(Action::Call));
        let m = Multi::new(s, &parse_cards("Ks9h5d3h").unwrap(), &vec![wide(); 3], Rake::MICRO, &[]).unwrap();
        m.solve(&bk, 30_000, Duration::from_secs(120), 1);
        assert!(m.later.iter().any(|l| l.read().unwrap().values().any(|b| b.sharp)));
        // Everyone checks the turn, a heart comes, and the first player bets.
        (0..3).for_each(|_| s.apply(Action::Call));
        let bet = menu(&s).act[1];
        s.apply(bet);
        let play = m.later_play(&bk, &s, &parse_cards("2h").unwrap());
        let w = m.hands[1].len();
        assert_eq!(play.len(), menu(&s).n * w);
        let fold = |h: &str| {
            let c = parse_cards(h).unwrap();
            play[m.hands[1].iter().position(|x| x.combo == combo(c[0], c[1])).unwrap()]
        };
        assert!(fold("AhJh") < 0.02, "the best flush folds {}", fold("AhJh"));
        assert!(fold("8s7s") > 0.8, "eight high calls or bluffs {}", 1.0 - fold("8s7s"));
        for i in 0..w {
            assert!(((0..menu(&s).n).map(|a| play[a * w + i]).sum::<f32>() - 1.0).abs() < 1e-3);
        }
    }
}
