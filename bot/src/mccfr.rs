//! Blueprint training: external-sampling Monte Carlo CFR with discounting, over the full
//! game from the blinds to the river, for tables of two to eight at several stack depths, with rake.

use crate::abstraction::*;
use crate::blueprint::{Apart, Block, Blueprint};
use crate::buckets::{limper, Buckets, K, K_PRE, LIMPS_BELOW, LIMP_FOLDS, NO_PAIR};
use crate::cards::*;
use crate::eval::{bit, eval};
use crate::game::*;
use crate::rng::Rng;
use rayon::prelude::*;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU32, AtomicU64, AtomicUsize, Ordering::*};
use crate::clock::Instant;

/// Hands that the learning player holds at once. Which way a walk goes depends on the others' cards
/// only, so one walk can teach many hands. They meet the same opponents, board and replies, which
/// also makes hands that play alike share their luck instead of drifting apart.
const HANDS: usize = 8;
type Vals = [f32; HANDS];

const SLOTS: usize = 1 << 20;

/// What can be trained on its own: see [`Config::part`].
#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Part {
    /// Pots that somebody other than the small blind limped into, at tables of three or more.
    Limped,
    /// Pots first raised from UTG, UTG1 or LJ, which is UTG with six players, and those raises.
    Early,
    /// Pots without limpers opened to more than 3.3 big blinds, the usual size at live tables, and
    /// those opens except the small blind's.
    Big,
    /// Every pot that nobody but the small blind limped into, at tables of three or more, as long as
    /// at most two others are in or may still come in behind a 3-bet: crowds hardly ever come up
    /// here and would only gather noise.
    Raised,
    /// Play after the flop between two players in 3-bet pots and bigger.
    Reraised,
    /// The same for every pot with a raise before the flop.
    Flops,
    /// The same as [`Part::Reraised`], but every deal gets there: one seat opens, another raises
    /// again and the others fold, by the ranges of the file. See [`ways`].
    Pots,
    /// [`Part::Raised`] and [`Part::Reraised`] together: 3-bet ranges and how they are played on
    /// depend on each other.
    Whole,
}

pub struct Config {
    pub minutes: f32,
    /// Stop after this many deals instead, however long they take on a busy machine.
    pub deals: Option<usize>,
    pub rake: Rake,
    pub threads: usize,
    pub seed: u64,
    /// Start from a finished strategy and train only one part of it, before the flop. Everything else
    /// stays as it is.
    pub part: Option<(Part, Blueprint)>,
    /// Go on from the state that an earlier run with the same settings left here, if there is one.
    /// The run writes its state there now and then, and once more when a file of the same name
    /// ending in `.stop` appears: then it ends.
    pub state: Option<PathBuf>,
    /// On the flop of [`Part::Reraised`] keep every hand before the flop apart beside its bucket, which
    /// takes about 1.4 GB more. A file to start from that lacks this gives every hand what its
    /// bucket does; one that has it is always gone on with like that.
    pub apart: bool,
    /// Hands of [`Part::Pots`] come from the ranges of the file instead of the whole deck.
    pub draw: bool,
}

/// The entries with a row for every hand and bucket: see [`Config::apart`].
fn by_hand(k: u64) -> bool {
    let top = 63 - k.leading_zeros();
    k >> (top - 2) & 3 == 1 && Part::Reraised.has(k)
}

/// Marks a saved state with such entries.
const BY_HAND: &[u8] = b"BYHAND01";

pub(crate) struct Store {
    keys: Vec<AtomicU64>,
    /// Offset + 1 of the block; 0 while it is being allocated.
    off: Vec<AtomicU32>,
    next: AtomicUsize,
    pub regret: Vec<AtomicU32>,
    pub avg: Vec<AtomicU32>,
}

fn zeroed(n: usize) -> Vec<AtomicU32> {
    // Zero pages come lazily from the OS, so unused capacity costs nothing.
    let mut v = std::mem::ManuallyDrop::new(vec![0u32; n]);
    // SAFETY: AtomicU32 has the same size, alignment and valid bit patterns as u32.
    unsafe { Vec::from_raw_parts(v.as_mut_ptr() as *mut AtomicU32, n, v.capacity()) }
}

#[inline]
pub(crate) fn get(a: &AtomicU32) -> f32 {
    f32::from_bits(a.load(Relaxed))
}
/// Lossy concurrent add. A rare lost update is just sampling noise here.
#[inline]
pub(crate) fn add(a: &AtomicU32, x: f32) {
    a.store((get(a) + x).to_bits(), Relaxed);
}

impl Store {
    pub fn new(cap: usize) -> Store {
        Store {
            keys: (0..SLOTS).map(|_| AtomicU64::new(0)).collect(),
            off: (0..SLOTS).map(|_| AtomicU32::new(0)).collect(),
            next: AtomicUsize::new(0),
            regret: zeroed(cap),
            avg: zeroed(cap),
        }
    }

    #[inline]
    pub fn block(&self, key: u64, size: usize) -> usize {
        let mut i = (key.wrapping_mul(0x9E3779B97F4A7C15) >> 44) as usize;
        loop {
            let k = self.keys[i].load(Acquire);
            if k == 0 && self.keys[i].compare_exchange(0, key, AcqRel, Acquire).is_ok() {
                let o = self.next.fetch_add(size, Relaxed);
                assert!(o + size <= self.regret.len(), "strategy store is full");
                self.off[i].store(o as u32 + 1, Release);
                return o;
            }
            if self.keys[i].load(Acquire) == key {
                loop {
                    let o = self.off[i].load(Acquire);
                    if o != 0 {
                        return o as usize - 1;
                    }
                    std::hint::spin_loop();
                }
            }
            i = (i + 1) % SLOTS;
        }
    }

    /// Everything learned so far, to go on from later: see [`Config::resume`].
    fn dump(&self, path: &Path, head: [f64; 4], apart: bool) -> std::io::Result<()> {
        use std::io::Write;
        let n = self.next.load(Relaxed);
        let tmp = path.with_extension("state.part");
        let mut f = std::io::BufWriter::with_capacity(1 << 20, std::fs::File::create(&tmp)?);
        head.iter().chain(&[n as f64]).try_for_each(|x| f.write_all(&x.to_le_bytes()))?;
        self.keys.iter().try_for_each(|x| f.write_all(&x.load(Relaxed).to_le_bytes()))?;
        for v in [&self.off[..], &self.regret[..n], &self.avg[..n]] {
            v.iter().try_for_each(|x| f.write_all(&x.load(Relaxed).to_le_bytes()))?;
        }
        if apart {
            f.write_all(BY_HAND)?;
        }
        f.into_inner()?.sync_all()?;
        std::fs::rename(tmp, path)
    }

    fn restore(&self, path: &Path, apart: bool) -> std::io::Result<[f64; 4]> {
        use std::io::Read;
        let mut f = std::io::BufReader::with_capacity(1 << 20, std::fs::File::open(path)?);
        let mut b = [0; 8];
        let mut head = [0.0; 5];
        for x in &mut head {
            f.read_exact(&mut b)?;
            *x = f64::from_le_bytes(b);
        }
        let n = head[4] as usize;
        assert!(n <= self.regret.len(), "strategy store is too small");
        for k in &self.keys {
            f.read_exact(&mut b)?;
            k.store(u64::from_le_bytes(b), Relaxed);
        }
        let mut b = [0; 4];
        for v in [&self.off[..], &self.regret[..n], &self.avg[..n]] {
            for x in v {
                f.read_exact(&mut b)?;
                x.store(u32::from_le_bytes(b), Relaxed);
            }
        }
        let mut end = vec![];
        f.read_to_end(&mut end)?;
        if (end == BY_HAND) != apart {
            return Err(std::io::Error::new(std::io::ErrorKind::InvalidInput, "the saved state and this run differ in whether hands are kept apart on the flop: start from its strategy file instead"));
        }
        self.next.store(n, Relaxed);
        Ok([head[0], head[1], head[2], head[3]])
    }

    pub fn scale(&self, regret: f32, avg: f32) {
        let n = self.next.load(Relaxed);
        for (t, f) in [(&self.regret, regret), (&self.avg, avg)] {
            t[..n].par_chunks(1 << 16).for_each(|c| c.iter().for_each(|a| a.store((get(a) * f).to_bits(), Relaxed)));
        }
    }
}

#[derive(Default)]
struct Deal {
    bucket: [[u8; 4]; MAXP],
    strength: [u32; MAXP],
    /// The hands of the player who learns.
    mine: [([u8; 4], u32); HANDS],
}

struct Walker<'a> {
    /// Rows of the entries that keep hands apart on the flop, and how many there are.
    apart: Option<&'a (Vec<u16>, usize)>,
    st: &'a Store,
    rake: Rake,
    rng: Rng,
    deal: Deal,
    prune: bool,
    /// Seats that use the second size this hand: see [`second_size`].
    big: u16,
    limps: &'a [f32; 169],
    /// Seats that may limp in this hand if they find it pays. Our own strategy never does, but it
    /// must have an answer to a player who limps aces to trap. Forced limps alone do not teach that:
    /// against a fixed mix of hands it pays to raise too freely. These seats learn for themselves
    /// which hands to limp, so any such habit gets punished until it is gone.
    trap: u16,
    /// A table where players limp and call far too often. See [`Walker::crowded`].
    loose: bool,
    part: Option<Part>,
    /// Whether this deal is steered into a 3-bet pot. See [`Part::Reraised`].
    steer: bool,
    /// How much this walk teaches: 1, or less behind an odd action. See [`ODD`].
    weight: f32,
    /// Chance that the learner gets here with each of its hands, by its own choices. Entries after
    /// the flop hold many hands at once and forget how each played before. The learner's hands are
    /// random cards, so without this an entry learns to play hands that never get there.
    own: [f32; HANDS],
    /// Opener and 3-bettor of this deal in [`Part::Pots`].
    pair: (u8, u8),
    ways: &'a [Way],
    /// Hands come from the ranges of the file, not from the whole deck; empty for the latter.
    draws: &'a [Paths],
    /// What each of the learner's hands counts, to make up for how it was drawn.
    count: [f32; HANDS],
    /// Where to note what is learned, if not where it is read: for tests.
    note: Option<&'a Store>,
}

/// One way into a 3-bet pot at a table of eight: opener, 3-bettor, how often such a deal is dealt,
/// and what it then teaches for the pots to count as often as they really come.
#[derive(Clone, Copy, Debug)]
struct Way {
    pair: (u8, u8),
    dealt: f32,
    weight: f32,
}

/// All ways into a 3-bet pot between two players, by a finished strategy. Dealt by how often they
/// come, the rare ones would hardly learn anything, so they are dealt by the root of it.
fn ways(bp: &Blueprint) -> Vec<Way> {
    const N: usize = 8;
    // How often a seat folds here, and how often it raises, over all its hands.
    let shares = |s: &State| {
        let m = bp.menu(s);
        let mut x = [0.0f32; 2];
        for c in 0..K_PRE {
            let w = class_combos(c) as f32 / NC as f32;
            match bp.strategy(s, &m, c) {
                Some(q) => (0..m.n).for_each(|a| match m.abs[a] {
                    Abs::Fold => x[0] += w * q[a],
                    Abs::Call => {}
                    _ => x[1] += w * q[a],
                }),
                None => x[0] += w,
            }
        }
        x
    };
    let mut v: Vec<(Way, f32)> = vec![];
    let mut s = State::new(&[100 * BB; N]);
    let mut folded = 1.0;
    while !s.done && s.to_act != 1 {
        let [fold, open] = shares(&s);
        let o = s.to_act;
        let mut c = s;
        c.apply(Action::RaiseTo(if o == 0 { 300 } else { 250 }));
        let mut before = folded;
        while !c.done && c.to_act != o {
            let [f, up] = shares(&c);
            let t = c.to_act;
            // The seats behind the 3-bettor fold nearly always, so they are left out.
            v.push((Way { pair: (o, t), dealt: 0.0, weight: before }, before * open * up));
            before *= f;
            c.apply(Action::Fold);
        }
        folded *= fold;
        s.apply(Action::Fold);
    }
    let all: f32 = v.iter().map(|x| x.1.sqrt()).sum();
    v.iter_mut().for_each(|(w, often)| w.dealt = often.sqrt() / all);
    // On average over the deals a way teaches what a deal does elsewhere.
    let mean: f32 = v.iter().map(|x| x.0.weight).sum();
    v.into_iter().map(|(w, _)| Way { weight: if w.dealt > 0.0 { w.weight / mean / w.dealt } else { 0.0 }, ..w }).collect()
}

/// One size of open and 3-bet on a way into the pot, up to where the opener has to answer.
struct Road {
    root: State,
    /// Chance of this path among those of its deal, summed up.
    until: f32,
    /// For opener and 3-bettor: hands as they come here (the opener's only as far as it plays on),
    /// summed up; the share of all hands that this is; what a learner draws from, summed up; by class,
    /// how often the hand comes here before the answer, and what it counts for its draw.
    come: [Vec<f32>; 2],
    share: [f32; 2],
    draw: [Vec<f32>; 2],
    own: [[f32; K_PRE]; 2],
    count: [[f32; K_PRE]; 2],
    usual: bool,
}

/// The paths of a deal: by way, depth and who uses the second sizes. `all` is how often a deal gets to
/// one of them.
#[derive(Default)]
struct Paths {
    all: f32,
    paths: Vec<Road>,
}

const DEPTHS: [i32; 4] = [100, 40, 20, 200];

/// Tables to draw the hands of [`Part::Pots`] from, with the weights that make it teach on average
/// what random cards teach: a pot counts for how often random cards make it.
fn draws(bp: &Blueprint, ways: &mut [Way]) -> Vec<Paths> {
    let sums = |f: &dyn Fn(usize) -> f32| (0..NC).scan(0.0f32, |t, c| { *t += f(CLASS[c] as usize); Some(*t) }).collect::<Vec<f32>>();
    let mut all: Vec<Paths> = vec![];
    for w in ways.iter() {
        for depth in DEPTHS { for big in 0..4 {
            let mut x = Paths::default();
            let play = |s: &State, second: bool| {
                let m = menu_sized(s, second);
                let q: Vec<[f32; MAX_ACTS]> = (0..K_PRE).map(|c| bp.strategy(s, &m, c).unwrap_or_else(|| { let mut q = [0.0; MAX_ACTS]; (0..m.n).for_each(|a| q[a] = 1.0 / m.n as f32); q })).collect();
                (m, q)
            };
            let mut s = State::new(&[depth * BB; 8]);
            while s.to_act != w.pair.0 { s.apply(Action::Fold); }
            let (m, q) = play(&s, big & 1 > 0);
            for a in (0..m.n).filter(|&a| !matches!(m.abs[a], Abs::Fold | Abs::Call)) {
                let mut t = s;
                t.apply(m.act[a]);
                while !t.done && t.to_act != w.pair.1 { t.apply(Action::Fold); }
                if t.done { continue; }
                let (m2, q2) = play(&t, big & 2 > 0);
                for b in (0..m2.n).filter(|&b| !matches!(m2.abs[b], Abs::Fold | Abs::Call)) {
                    let mut u = t;
                    u.apply(m2.act[b]);
                    while !u.done && u.to_act != w.pair.0 { u.apply(Action::Fold); }
                    if u.done { continue; }
                    let (m3, q3) = play(&u, big & 1 > 0);
                    let fold = (0..m3.n).find(|&i| m3.abs[i] == Abs::Fold);
                    let own: [[f32; K_PRE]; 2] = [std::array::from_fn(|c| q[c][a]), std::array::from_fn(|c| q2[c][b])];
                    let come: [[f32; K_PRE]; 2] = [std::array::from_fn(|c| own[0][c] * (1.0 - fold.map_or(0.0, |f| q3[c][f])).max(0.0)), own[1]];
                    let sum = [0, 1].map(|i| sums(&|c| come[i][c]));
                    let share = [0, 1].map(|i| sum[i][NC - 1] / NC as f32);
                    if share[0] <= 0.0 || share[1] <= 0.0 { continue; }
                    let draw = [0, 1].map(|i| sums(&|c| come[i][c].max(RARE)));
                    let count = [0, 1].map(|i| std::array::from_fn(|c| draw[i][NC - 1] / NC as f32 / come[i][c].max(RARE)));
                    x.all += share[0] * share[1];
                    x.paths.push(Road { root: u, until: x.all, come: sum, share, draw, own, count, usual: depth == 100 && big == 0 });
                }
            }
            all.push(x);
        } }
    }
    // On average a deal counts for one.
    let odds = |d: usize, big: usize| [0.65, 0.15, 0.1, 0.1][d] * [0.5625, 0.1875, 0.1875, 0.0625][big];
    let mean: f32 = ways.iter().enumerate().map(|(i, w)| w.dealt * w.weight * (0..16).map(|j| odds(j / 4, j % 4) * all[16 * i + j].all).sum::<f32>()).sum();
    ways.iter_mut().for_each(|w| w.weight /= mean);
    all
}

/// Pots at the usual sizes and 100 big blinds, by way and who learns: for the record.
static POTS: [[AtomicU64; 2]; 28] = [const { [const { AtomicU64::new(0) }; 2] }; 28];

/// Below this regret an action is hardly tried any more, before and after the flop. Deep pots swing by
/// a hundred big blinds, so in rare lines luck alone goes past -2000: kings that folded to a 3-bet had
/// no way back, as only one walk in twenty still looked at a call.
const GIVEN_UP: [f32; 2] = [-50_000.0, -2_000.0];
/// The least of [`Walker::own`] that counts, so that rare hands still learn.
const RARE: f32 = 0.02;
/// How much a hand that gets here this often teaches. Before the flop every hand has a row of its own.
fn teaches(own: f32, street: usize) -> f32 {
    if street > 0 { own.max(RARE) } else { 1.0 }
}

/// Share of deals at tables of 2, 3, .. 8 players. Every seat of a smaller table is also a seat of
/// the full one after some folds, so the full table alone would teach nearly all of it. But there
/// most deals end before the late seats and blinds, where the hard decisions are, have much to
/// do; shorter tables start right there and cost less per deal. Heads-up shares nothing.
const TABLES: [f32; 7] = [0.10, 0.06, 0.08, 0.10, 0.20, 0.10, 0.36];

/// Opponents play a uniformly random action this often. Rare lines (limps, odd sizes) therefore
/// still get trained.
const TREMBLE: [f32; 4] = [0.02, 0.02, 0.02, 0.02];
/// What follows a random action teaches this much. In full, it would drown the real thing: the big
/// blind 3-bets an early raise with 3% of hands, so 1% of random 3-bets on top made the raiser
/// call and 4-bet far too much. Lines that nobody takes otherwise are still learned, as only the
/// proportions within one decision matter.
const ODD: f32 = 0.05;
/// Set in the key where a seat that may limp in decides. See [`Walker::trap`].
const TRAP: u64 = 1 << 62;
/// How often an opponent limps by hand, with three or more players: the better two thirds by raw
/// equity, strong hands as often as middling ones. Real limpers hold fewer strong hands, but a strategy
/// trained on that raises limpers too freely and loses to anyone who limps aces to trap.
fn limping() -> [f32; 169] {
    let pct = crate::buckets::preflop_percentiles();
    std::array::from_fn(|c| match pct[c] {
        x if x <= 0.35 => 0.0,
        _ => 0.06,
    })
}

#[inline]
fn matching(r: &[AtomicU32], out: &mut [f32; MAX_ACTS]) {
    let mut sum = 0.0;
    for (o, x) in out.iter_mut().zip(r) {
        *o = get(x).max(0.0);
        sum += *o;
    }
    let n = r.len();
    for o in &mut out[..n] {
        *o = if sum > 0.0 { *o / sum } else { 1.0 / n as f32 };
    }
}

/// Limpers in [`Part::Limped`] are mostly ordinary players: each seat limps a hand this often
/// times [`limper`], and the rest are the seats that learn to trap.
const ORDINARY: f32 = 0.5;
/// Share of seats that may trap there.
const TRAPPERS: f32 = 0.5;

impl Walker<'_> {
    /// Somebody other than the small blind came in by limping, at a table of three or more.
    fn limped(s: &State) -> bool {
        s.n > 2 && s.street == 0 && s.pf_limpers > 0 && !(s.pf_limpers == 1 && s.pf_last_limper == 0)
    }

    /// Pots with many players hardly ever come up when everyone plays well, yet the strategy must
    /// know them. Loose deals make them common. They teach only these spots, so the habits of a
    /// loose table do not leak into normal ones.
    fn crowded(s: &State) -> bool {
        if s.street > 0 {
            return s.live() >= 4;
        }
        s.pf_limpers + s.pf_callers >= 2 || s.raises >= 2 && {
            // A raise clears the count of callers. That several players came in before it shows in
            // how many still have to answer: behind one of them only others who are in, behind a
            // blind also the other blind, the opener, or both.
            let p = s.to_act as usize;
            answers(s) >= if s.pf_role[p] > 0 { 2 } else if s.n > 2 && p == 1 { 3 } else { 4 }
        }
    }

    /// Chance that an opponent limps, or calls a single raise, whatever the strategy says.
    fn habit(&self, s: &State, class: usize) -> f32 {
        let l = self.limps[class];
        match (s.n > 2 && s.street == 0 && s.to_call() > 0, s.raises, self.loose) {
            (true, 0, false) => l,
            (true, 0, true) => 8.0 * l,
            (true, 1, true) => 5.0 * l,
            _ => 0.0,
        }
    }

    fn end(&mut self, s: &State, p: usize) -> Vals {
        let bb = BB as f32;
        if !s.is_live(p) {
            return [-s.total[p] as f32 / bb; HANDS];
        }
        if s.live() == 1 {
            return [s.payoffs(&self.deal.strength, self.rake)[p] / bb; HANDS];
        }
        std::array::from_fn(|h| {
            self.deal.strength[p] = self.deal.mine[h].1;
            s.payoffs(&self.deal.strength, self.rake)[p] / bb
        })
    }

    /// Expected net result for `p` with each of its hands, in big blinds.
    fn walk(&mut self, s: &State, p: usize) -> Vals {
        if s.done || !s.is_live(p) {
            return self.end(s, p);
        }
        let m = menu_sized(s, self.big >> s.to_act & 1 == 1);
        let who = s.to_act as usize;
        let next = |a: usize| {
            let mut c = *s;
            c.apply(m.act[a]);
            c
        };
        if m.n == 1 {
            return self.walk(&next(0), p);
        }
        if self.part == Some(Part::Pots) && s.street == 0 {
            if who as u8 != self.pair.0 && who as u8 != self.pair.1 {
                return self.walk(&next(0), p); // these fold
            }
            if s.raises == 0 || s.raises == 1 && who as u8 == self.pair.1 {
                return self.come_in(s, &m, p);
            }
        }
        let street = s.street as usize;
        let nb = if street == 0 { K_PRE } else { K };
        let st = self.st;
        let ghost = phantom(s, &m);
        let trap = ghost.is_some() && self.trap >> who & 1 == 1;
        // Parts about pots that open with a raise.
        let raised = self.part.filter(|&x| x != Part::Limped);
        if raised.is_some_and(|x| s.street == 0 && s.raises == 0 && !x.has(key(s, &m)) && (x == Part::Early || s.pf_limpers > 0 && (!matches!(x, Part::Reraised | Part::Flops) || Self::limped(s)))) {
            return [0.0; HANDS]; // no such raise in this pot
        }
        if self.part == Some(Part::Limped) && s.street == 0 && s.raises == 0 && s.pf_limpers == 0 && !trap {
            // Nobody is in yet, and all that counts is what happens after a limp.
            if who == 0 {
                return [0.0; HANDS];
            }
            if who == p || self.rng.f32() < ORDINARY * limper(self.deal.bucket[who][0] as usize) {
                self.walk(&next(1), p);
                return [0.0; HANDS];
            }
        }
        let ghost = ghost.filter(|_| !trap);
        let k = key(s, &m);
        let apart = self.apart.filter(|_| street == 1 && by_hand(k));
        let nb = apart.map_or(nb, |x| x.1);
        let at = st.block(k | if trap { TRAP } else { 0 }, nb * m.n);
        let row = |b: &[u8; 4]| apart.map_or(b[street] as usize, |x| x.0[b[0] as usize * K + b[1] as usize] as usize);
        let learn = if let Some(x) = raised { x.has(key(s, &m)) } else if self.part == Some(Part::Limped) { trap || Self::limped(s) } else { !self.loose || Self::crowded(s) };
        let play = |row: usize| {
            let at = at + row * m.n;
            let mut sigma = [0.0; MAX_ACTS];
            matching(&st.regret[at..at + m.n], &mut sigma);
            if let Some(g) = ghost {
                sigma[g] = 0.0;
                let sum: f32 = sigma.iter().sum();
                if sum > 0.0 {
                    sigma.iter_mut().for_each(|x| *x /= sum);
                } else {
                    sigma[0] = 1.0;
                }
            }
            (at, sigma)
        };
        if who == p {
            let mine: [(usize, [f32; MAX_ACTS]); HANDS] = std::array::from_fn(|h| play(row(&self.deal.mine[h].0)));
            let mut ev = [0.0; HANDS];
            let mut v = [[0.0; HANDS]; MAX_ACTS];
            let mut skip = [[false; HANDS]; MAX_ACTS];
            for a in 0..m.n {
                if Some(a) == ghost {
                    // Not an option for us, but whoever does limp needs to know how to go on, and
                    // so do the players who face them. Learn the branch without counting it.
                    skip[a] = [true; HANDS];
                    if raised.is_none() && self.rng.f32() < 0.25 {
                        self.walk(&next(a), p);
                    }
                    continue;
                }
                if !learn && s.street > 0 && mine.iter().all(|x| x.1[a] == 0.0) {
                    skip[a] = [true; HANDS]; // a finished strategy that never does this, and nothing to learn behind it
                    continue;
                }
                if self.prune && m.abs[a] != Abs::Fold {
                    skip[a] = std::array::from_fn(|h| get(&st.regret[mine[h].0 + a]) < GIVEN_UP[(street > 0) as usize]);
                    if skip[a] == [true; HANDS] {
                        continue;
                    }
                }
                let own = self.own;
                (0..HANDS).for_each(|h| self.own[h] *= mine[h].1[a]);
                v[a] = self.walk(&next(a), p);
                self.own = own;
                (0..HANDS).for_each(|h| ev[h] += if skip[a][h] { 0.0 } else { mine[h].1[a] * v[a][h] });
            }
            if learn {
                for a in 0..m.n {
                    for h in 0..HANDS {
                        if !skip[a][h] {
                            add(&self.note.unwrap_or(st).regret[mine[h].0 + a], self.weight * self.count[h] * teaches(self.own[h], street) * (v[a][h] - ev[h]));
                        }
                    }
                }
            }
            ev
        } else {
            let (at, mut sigma) = play(row(&self.deal.bucket[who]));
            // Our strategy never limps in, so its limpers are there to stand for other people. Those
            // call raises far more often than is good for them. Only the trappers play well.
            if self.part == Some(Part::Limped) && self.trap >> who & 1 == 0 && s.street == 0 && s.raises == 1 && s.pf_role[who] == PF_LIMP {
                let class = self.deal.bucket[who][0] as usize;
                let [fold, call] = [Abs::Fold, Abs::Call].map(|x| m.abs[..m.n].iter().position(|&a| a == x).unwrap());
                let passive = sigma[fold] + sigma[call];
                (sigma[fold], sigma[call]) = if LIMPS_BELOW[class] < LIMP_FOLDS { (passive, 0.0) } else { (0.0, passive) };
            }
            // Hands that fold here were not drawn.
            if s.street == 0 && s.raises == 2 && !self.draws.is_empty() && who as u8 == self.pair.0 {
                (0..m.n).filter(|&a| m.abs[a] == Abs::Fold).for_each(|a| sigma[a] = 0.0);
                let sum: f32 = sigma[..m.n].iter().sum();
                if sum <= 0.0 { return [0.0; HANDS]; }
                sigma.iter_mut().for_each(|x| *x /= sum);
            }
            for (a, x) in self.note.unwrap_or(st).avg[at..at + m.n].iter().enumerate() {
                if sigma[a] > 0.0 && learn {
                    add(x, self.weight * sigma[a]);
                }
            }
            let class = self.deal.bucket[who][0] as usize;
            if self.part == Some(Part::Limped) {
                // Ordinary players limp behind as well, and that is worth counting on.
                if self.loose && s.street == 0 && s.raises == 0 && s.pf_limpers > 0 && who > 1 && self.rng.f32() < ORDINARY * limper(class) {
                    return self.walk(&next(1), p);
                }
                let a = self.rng.pick(&sigma[..m.n]);
                if s.street == 0 && s.raises == 0 && s.pf_limpers == 0 && m.abs[a] != Abs::Fold && m.abs[a] != Abs::Call {
                    return [0.0; HANDS]; // no limper in this pot
                }
                if s.street == 0 && Self::limped(s) && self.rng.f32() < TREMBLE[0] {
                    let a = self.rng.below(m.n);
                    self.odd(&next(a), p);
                }
                return self.walk(&next(a), p);
            }
            let limp = if trap || raised.is_some() { 0.0 } else { self.habit(s, class) };
            let habit = limp > 0.0 && self.rng.f32() < limp;
            let forced = if habit {
                Some(1) // call
            } else if self.rng.f32() < TREMBLE[street] {
                Some(self.rng.below(m.n))
            } else {
                None
            };
            // Learn from the odd action what to do after it, but let earlier decisions count on what
            // the opponent really plays. Otherwise waiting for their mistakes looks worth something.
            // At a loose table the odd action is the point, and two walks each time would multiply.
            if let Some(a) = forced {
                let v = if habit { self.walk(&next(a), p) } else { self.odd(&next(a), p) };
                if self.loose {
                    return v;
                }
            }
            // Steer most deals into 3-bet pots, where each then counts for less by as much as it
            // comes up more often. Nothing leans either way, but these pots get several times the deals.
            let up: f32 = (0..m.n).filter(|&a| !matches!(m.abs[a], Abs::Fold | Abs::Call)).map(|a| sigma[a]).sum();
            if self.steer && s.street == 0 && s.raises == 1 && up > 0.0 && up < 1.0 {
                let mut q = sigma;
                (0..m.n).for_each(|a| q[a] = 0.5 * sigma[a] + if !matches!(m.abs[a], Abs::Fold | Abs::Call) { 0.5 * sigma[a] / up } else { 0.0 });
                let a = self.rng.pick(&q[..m.n]);
                let k = sigma[a] / q[a].max(1e-9);
                let weight = self.weight;
                self.weight *= k;
                let v = self.walk(&next(a), p);
                self.weight = weight;
                return v.map(|x| x * k);
            }
            let a = self.rng.pick(&sigma[..m.n]);
            self.walk(&next(a), p)
        }
    }

    /// The next raise that makes a 3-bet pot. Whoever makes it does so as often as the file has it
    /// with that hand: that is how much what follows counts, and nothing is learned here.
    fn come_in(&mut self, s: &State, m: &Menu, p: usize) -> Vals {
        let who = s.to_act as usize;
        let at = self.st.block(key(s, m), K_PRE * m.n);
        let st = self.st;
        let play = |hand: u8| {
            let at = at + hand as usize * m.n;
            let mut sigma = [0.0; MAX_ACTS];
            matching(&st.regret[at..at + m.n], &mut sigma);
            sigma
        };
        let raise = |a: usize| !matches!(m.abs[a], Abs::Fold | Abs::Call);
        let on = |a: usize| {
            let mut c = *s;
            c.apply(m.act[a]);
            c
        };
        if who == p {
            let mine: [[f32; MAX_ACTS]; HANDS] = std::array::from_fn(|h| play(self.deal.mine[h].0[0]));
            for a in (0..m.n).filter(|&a| raise(a)) {
                if mine.iter().all(|x| x[a] == 0.0) {
                    continue;
                }
                let own = self.own;
                (0..HANDS).for_each(|h| self.own[h] *= mine[h][a]);
                self.walk(&on(a), p);
                self.own = own;
            }
        } else {
            let mut q = play(self.deal.bucket[who][0]);
            (0..m.n).filter(|&a| !raise(a)).for_each(|a| q[a] = 0.0);
            let up: f32 = q[..m.n].iter().sum();
            if up > 0.0 {
                q.iter_mut().for_each(|x| *x /= up);
                let a = self.rng.pick(&q[..m.n]);
                let weight = self.weight;
                self.weight *= up;
                self.walk(&on(a), p);
                self.weight = weight;
            }
        }
        [0.0; HANDS]
    }

    /// Walk on behind an action that the opponent would hardly take.
    fn odd(&mut self, s: &State, p: usize) -> Vals {
        let weight = self.weight;
        self.weight *= ODD;
        let v = self.walk(s, p);
        self.weight = weight;
        v
    }

    /// A deal of [`Part::Pots`] with hands from the ranges. A hand that shares a card with the board or
    /// the other hand is left out, not drawn again, so that every pair of hands comes up as often as it
    /// should.
    fn drawn(&mut self, bk: &Buckets, depth: i32, deck: &[u8]) {
        let bd = &deck[..5];
        let mask = bd.iter().fold(0, |m, &c| m | bit(c));
        let way = self.ways.iter().position(|w| w.pair == self.pair).unwrap();
        let (o, t) = self.pair;
        let draws = self.draws;
        let x = &draws[16 * way + 4 * DEPTHS.iter().position(|&d| d == depth).unwrap() + (self.big >> o & 1 | (self.big >> t & 1) << 1) as usize];
        if x.paths.is_empty() { return; }
        let rows = [bk.row(&bd[..3]), bk.row(&bd[..4]), bk.row(bd)];
        let hand = |c: usize| {
            let (a, b) = COMBOS[c];
            let r = |s: usize| rows[s].get(a, b) as u8;
            ([CLASS[c], r(0), r(1), r(2)], eval(mask | bit(a) | bit(b)))
        };
        let cards = |c: usize| bit(COMBOS[c].0) | bit(COMBOS[c].1);
        let from = |r: &mut Rng, v: &[f32]| { let y = r.f32() * v[NC - 1]; v.partition_point(|&z| z <= y).min(NC - 1) };
        let whole = self.weight;
        for me in 0..2 {
            let y = self.rng.f32() * x.all;
            let g = &x.paths[x.paths.partition_point(|g| g.until <= y).min(x.paths.len() - 1)];
            let foe = from(&mut self.rng, &g.come[1 - me]);
            if cards(foe) & mask != 0 { continue; }
            let used = mask | cards(foe);
            let c: [Option<usize>; HANDS] = std::array::from_fn(|_| Some(from(&mut self.rng, &g.draw[me])).filter(|&c| cards(c) & used == 0));
            let Some(any) = c.iter().flatten().next().copied() else { continue };
            let seat = [o, t].map(|x| x as usize);
            (self.deal.bucket[seat[1 - me]], self.deal.strength[seat[1 - me]]) = hand(foe);
            for h in 0..HANDS {
                let k = c[h].unwrap_or(any);
                self.deal.mine[h] = hand(k);
                self.own[h] = g.own[me][CLASS[k] as usize];
                self.count[h] = if c[h].is_some() { g.count[me][CLASS[k] as usize] * NC as f32 / 990.0 } else { 0.0 };
            }
            self.prune = self.rng.below(20) != 0;
            // Of all hands, 1081 miss the board, and 990 of them the other hand as well.
            self.weight = whole * x.all / g.share[me] * NC as f32 / 1081.0;
            let mut s = g.root;
            s.see(bd);
            if g.usual { POTS[way][me].fetch_add(1, Relaxed); }
            self.walk(&s, seat[me]);
        }
        self.weight = whole;
        self.count = [1.0; HANDS];
    }

    fn run(&mut self, bk: &Buckets, deals: usize) {
        let mut deck: Vec<u8> = (0..52).collect();
        for _ in 0..deals {
            let n = if self.part == Some(Part::Pots) { 8 } else if matches!(self.part, Some(Part::Limped | Part::Raised | Part::Reraised | Part::Flops | Part::Whole)) { self.rng.pick(&TABLES[1..]) + 3 } else if self.part.is_some() { self.rng.pick(&TABLES[4..]) + 6 } else { self.rng.pick(&TABLES) + 2 };
            self.loose = matches!(self.part, None | Some(Part::Limped)) && n > 3 && self.rng.below(if self.part == Some(Part::Limped) { 2 } else { 8 }) == 0;
            self.steer = match self.part {
                Some(Part::Reraised) => self.rng.below(4) > 0,
                Some(Part::Whole | Part::Flops) => self.rng.below(2) == 0,
                _ => false,
            };
            let depth = match self.rng.below(20) {
                0..=12 => 100,
                13..=15 => 40,
                16 | 17 => 20,
                _ => 200,
            };
            // The board, everyone's hand, then more hands for whoever learns.
            self.rng.partial_shuffle(&mut deck, 5 + 2 * n + 2 * (HANDS - 1));
            let bd = &deck[..5];
            let mask = bd.iter().fold(0, |m, &c| m | bit(c));
            let rows = [bk.row(&bd[..3]), bk.row(&bd[..4]), bk.row(bd)];
            let hand = |i: usize| {
                let (a, b) = (deck[5 + 2 * i], deck[6 + 2 * i]);
                let r = |s: usize| rows[s].get(a, b) as u8;
                ([CLASS[combo(a, b)], r(0), r(1), r(2)], eval(mask | bit(a) | bit(b)))
            };
            for p in 0..n {
                (self.deal.bucket[p], self.deal.strength[p]) = hand(p);
            }
            (1..HANDS).for_each(|h| self.deal.mine[h] = hand(n + h - 1));
            let mut root = State::new(&[depth * BB; MAXP][..n]);
            root.see(bd);
            let all = self.part == Some(Part::Big);
            // At live tables the big open is the usual one, so there both sizes get equally many deals.
            let often = if matches!(self.part, Some(Part::Raised | Part::Whole)) { 0.5 } else { 0.25 };
            self.big = (0..n).filter(|&p| all && p > 1 || self.rng.f32() < often).fold(0, |m, p| m | 1 << p);
            self.trap = (0..n)
                .filter(|_| if self.part == Some(Part::Limped) { self.rng.f32() < TRAPPERS } else { self.part.is_none() && !self.loose && self.rng.below(2) == 0 })
                .fold(0, |m, p| m | 1 << p);
            self.weight = 1.0;
            if self.part == Some(Part::Pots) {
                let odds: Vec<f32> = self.ways.iter().map(|x| x.dealt).collect();
                let way = self.ways[self.rng.pick(&odds)];
                (self.pair, self.weight) = (way.pair, way.weight);
            }
            if self.part == Some(Part::Pots) && !self.draws.is_empty() {
                self.drawn(bk, depth, &deck);
                continue;
            }
            for p in 0..n {
                if self.part == Some(Part::Pots) && p as u8 != self.pair.0 && p as u8 != self.pair.1 {
                    continue;
                }
                self.prune = self.rng.below(20) != 0;
                let own = (self.deal.bucket[p], self.deal.strength[p]);
                self.deal.mine[0] = own;
                self.own = [1.0; HANDS];
                self.walk(&root, p);
                self.deal.strength[p] = own.1;
            }
        }
    }
}

/// [`Walker::limped`], read from a key. Where the big blind raised a limp and the small blind raised
/// again, the key does not say who limped: that counts as a limp of the small blind.
fn limped_key(k: u64) -> bool {
    let top = 63 - k.leading_zeros();
    let at = |low: u32, bits: u32| k >> low & ((1 << bits) - 1);
    if at(top - 2, 2) > 0 || at(11, 3) == 0 || at(31, 4) >= 8 {
        return false; // after the flop, nobody limped, or heads-up
    }
    let small_blind = at(11, 3) == 1
        && match (at(31, 4), at(28, 3)) {
            (1, 0) => at(7, 1) == 1,
            (1, _) => at(24, 4) == 1 && at(20, 4) == 0,
            (0, 1..) => at(24, 4) == 1 && at(14, 2) > 0,
            _ => false,
        };
    !small_blind
}

impl Part {
    /// Whether the entry with this key belongs to it.
    fn has(self, k: u64) -> bool {
        if self == Part::Limped {
            return limped_key(k);
        }
        let top = 63 - k.leading_zeros();
        let at = |low: u32, bits: u32| k >> low & ((1 << bits) - 1);
        if self == Part::Whole {
            return Part::Raised.has(k) || Part::Reraised.has(k);
        }
        if matches!(self, Part::Reraised | Part::Pots | Part::Flops) {
            // Opener's range 5 and up: tables of two, which share nothing with the others.
            return at(top - 2, 2) > 0 && at(22, 3) == 0 && at(10, 2) >= if self == Part::Flops { 1 } else { 2 } && at(0, 3) < 5;
        }
        if self == Part::Raised {
            return at(top - 2, 2) == 0 && at(31, 4) < 8 && !limped_key(k) && at(8, 3) < 2 && !(at(28, 3) > 1 && at(4, 3) > 2);
        }
        if at(top - 2, 2) > 0 || at(11, 3) > 0 {
            return false; // after the flop, or somebody limped
        }
        if self == Part::Big {
            let large = at(top - 7, 5) >> Abs::Large as u32 & 1 == 1;
            return at(31, 4) < 8 && if at(28, 3) == 0 { large && at(31, 4) > 1 } else { at(3, 1) == 1 };
        }
        (2..=4).contains(&if at(28, 3) == 0 { at(31, 4) } else { at(24, 4) })
    }
}

/// Training from a finished strategy leaves all but the part trained exactly as it was, without
/// even another rounding.
fn keep(mut new: Blueprint, old: Option<&(Part, Blueprint)>) -> Blueprint {
    if let Some((part, old)) = old {
        if let Some(x) = &mut new.apart {
            x.blocks.retain(|&k, _| part.has(k));
            let old = old.apart.iter().flat_map(|x| &x.blocks);
            x.blocks.extend(old.filter(|(&k, _)| !part.has(k)).map(|(&k, b)| (k, Block { na: b.na, p: b.p.clone() })));
        }
        new.blocks.retain(|&k, _| part.has(k));
        new.blocks.extend(old.blocks.iter().filter(|(&k, _)| !part.has(k)).map(|(&k, b)| (k, Block { na: b.na, p: b.p.clone() })));
    }
    new
}

/// What one step (of 255) of a finished frequency counts for, as (regret, average) where
/// training goes on. What it does in 3-bet pots after the flop is what has to be unlearned: with an
/// average of 10 the 3-bettor still got too little. A tenth is enough to fill rare rows.
const CARRIED: (f32, f32) = (0.1, 0.4);
const CARRIED_LATER: (f32, f32) = (1.0, 0.1);

/// Put a finished strategy into an empty store. Entries of the part to train count like a hundred visits to
/// each hand and are soon outweighed. The others are not trained and come out as they went in.
///
/// With hands kept apart on the flop, each starts from its own row there if the file has one, or from
/// that of its bucket.
fn load(st: &Store, bp: &Blueprint, part: Part, apart: Option<&(Vec<u16>, usize)>) {
    for (&k, b) in &bp.blocks {
        let na = b.na as usize;
        let split = apart.filter(|_| by_hand(k)).map(|(at, n)| {
            let own = bp.apart.as_ref().and_then(|x| x.blocks.get(&k));
            let mut p = vec![0; n * na];
            for (i, &r) in at.iter().enumerate().filter(|x| *x.1 != NO_PAIR) {
                let r = r as usize * na;
                let mine = own.map(|x| &x.p[r..][..na]).filter(|x| x.iter().any(|&x| x > 0));
                p[r..][..na].copy_from_slice(mine.unwrap_or(&b.p[i % K * na..][..na]));
            }
            p
        });
        let p = split.as_ref().unwrap_or(&b.p);
        let at = st.block(k, p.len());
        let (regret, avg) = match part {
            _ if !part.has(k) => (1e6, 1e8),
            _ if Part::Flops.has(k) => CARRIED_LATER,
            _ => CARRIED,
        };
        for (i, &x) in p.iter().enumerate() {
            st.regret[at + i].store((x as f32 * regret).to_bits(), Relaxed);
            st.avg[at + i].store((x as f32 * avg).to_bits(), Relaxed);
        }
    }
}

/// Make what was learned up to epoch `e` count less. A finished strategy to start from counts as
/// `BEFORE` epochs, or it would be gone after a few.
fn fade(st: &Store, e: usize, finished: bool) {
    const BEFORE: usize = 100;
    let e = (e + if finished { BEFORE } else { 0 }) as f32;
    let d = e / (e + 1.0);
    st.scale(d.powf(1.5), d * d);
}

fn export(st: &Store, apart: Option<&(Vec<u16>, usize)>) -> Blueprint {
    // The bucket of every row where hands are kept apart.
    let bucket: Vec<usize> = apart.map_or(vec![], |(at, n)| {
        let mut o = vec![0; *n];
        at.iter().enumerate().filter(|x| *x.1 != NO_PAIR).for_each(|(i, &r)| o[r as usize] = i % K);
        o
    });
    let mut used: Vec<(usize, u64)> = (0..SLOTS)
        .filter(|&i| st.keys[i].load(Relaxed) != 0)
        .map(|i| (st.off[i].load(Relaxed) as usize - 1, st.keys[i].load(Relaxed)))
        .collect();
    used.sort_unstable();
    let end = st.next.load(Relaxed);
    let done: Vec<(u64, Block, Option<Block>)> = (0..used.len())
        .into_par_iter()
        .filter_map(|i| {
            let (o, k) = used[i];
            if k & TRAP != 0 {
                return None; // when to limp in: not part of our strategy
            }
            let size = used.get(i + 1).map_or(end, |x| x.0) - o;
            // The menu bits sit in the key, right below the two street bits.
            let top = 63 - k.leading_zeros();
            let nb = if (k >> (top - 2)) & 3 == 0 { K_PRE } else { K };
            let rows = |avg: Vec<f32>, na: usize| {
                let mut p = vec![0u8; avg.len()];
                let mut any = false;
                for (w, p) in avg.chunks(na).zip(p.chunks_mut(na)) {
                    let sum: f32 = w.iter().sum();
                    if sum < 1.0 {
                        continue; // too few visits to mean anything
                    }
                    any = true;
                    // Drop sub-1.5% noise left over from early iterations.
                    for (p, w) in p.iter_mut().zip(w) {
                        let f = w / sum;
                        *p = if f < 0.015 { 0 } else { (f * 255.0).round() as u8 };
                    }
                }
                any.then_some(Block { na: na as u8, p })
            };
            let avg: Vec<f32> = st.avg[o..o + size].iter().map(get).collect();
            if apart.is_none() || !by_hand(k) {
                return Some((k, rows(avg, size / nb)?, None));
            }
            let na = size / bucket.len();
            let mut sum = vec![0.0; K * na];
            for (w, &b) in avg.chunks(na).zip(&bucket) {
                (0..na).for_each(|a| sum[b * na + a] += w[a]);
            }
            Some((k, rows(sum, na)?, rows(avg, na)))
        })
        .collect();
    let mut bp = Blueprint { apart: apart.map(|x| Apart { at: x.0.clone(), ..Default::default() }), ..Default::default() };
    for (k, b, own) in done {
        bp.blocks.insert(k, b);
        if let (Some(x), Some(b)) = (&mut bp.apart, own) {
            x.blocks.insert(k, b);
        }
    }
    bp
}

/// Raise-first-in frequency by seat, first to act up to the small blind, at 100bb: a quick sanity
/// check on training.
pub fn rfi(bp: &Blueprint, players: usize) -> Vec<f32> {
    (0..players - 1)
        .map(|folds| {
            let mut s = State::new(&vec![100 * BB; players]);
            (0..folds).for_each(|_| s.apply(Action::Fold));
            bp.chart(&s, |a| !matches!(a, Abs::Fold | Abs::Call)).1
        })
        .collect()
}

pub fn train(bk: &Buckets, cfg: &Config, out: &Path) -> std::io::Result<()> {
    let st = Store::new(400_000_000);
    let limps = limping();
    let old = cfg.part.as_ref().and_then(|x| x.1.apart.as_ref());
    let apart = (cfg.apart || old.is_some()).then(|| bk.flop_pairs());
    if old.is_some_and(|x| Some(&x.at) != apart.as_ref().map(|x| &x.0)) {
        return Err(std::io::Error::new(std::io::ErrorKind::InvalidInput, "the strategy to start from was made with other card buckets"));
    }
    let apart = apart.as_ref();
    if let Some(x) = apart {
        println!("in 3-bet pots between two every hand is kept apart on the flop: {} rows an entry", x.1);
    }
    let resumed = cfg.state.as_ref().is_some_and(|f| f.exists());
    if let Some((part, bp)) = &cfg.part {
        if bp.rules != RULES {
            return Err(std::io::Error::new(std::io::ErrorKind::InvalidInput, "the strategy to start from follows older rules"));
        }
        if !resumed {
            load(&st, bp, *part, apart);
        }
        println!("training {part:?}; carried over (regret, average) {CARRIED:?}, after the flop {CARRIED_LATER:?}; random actions count {}; a hand teaches as much as it is likely to get there, at least {RARE}", ODD);
    }
    let total = cfg.minutes * 60.0;
    // Discounted CFR in epochs: epoch e counts e^1.5 towards regrets and e^2 towards the average.
    // Good early-position ranges only emerge once the seats behind play well, so the random early
    // phase has to be forgotten quickly.
    let epochs = 200;
    let mut ways = cfg.part.as_ref().filter(|x| x.0 == Part::Pots).map_or(vec![], |x| ways(&x.1));
    let draws = if !ways.is_empty() && cfg.draw { draws(&cfg.part.as_ref().unwrap().1, &mut ways) } else { vec![] };
    let ways = ways;
    for w in &ways { println!("{w:?} teaches {:.4}", w.dealt * w.weight); }
    let mut per = 20_000usize;
    let mut deals = 0usize;
    let mut e = 0;
    let mut spent = 0.0;
    if let Some(f) = cfg.state.as_ref().filter(|_| resumed) {
        let head = st.restore(f, apart.is_some())?;
        (e, deals, per, spent) = (head[0] as usize, head[1] as usize, head[2] as usize, head[3] as f32);
        println!("going on after epoch {e}, {:.1}M deals", deals as f32 / 1e6);
    }
    while cfg.deals.map_or(spent < total, |n| deals < n) {
        e += 1;
        let te = Instant::now();
        (0..cfg.threads * 8).into_par_iter().for_each(|j| {
            let mut w = Walker {
                apart,
                st: &st,
                rake: cfg.rake,
                rng: Rng::new(cfg.seed ^ ((e as u64) << 20) ^ j as u64),
                deal: Deal::default(),
                prune: false,
                big: 0,
                trap: 0,
                limps: &limps,
                loose: false,
                steer: false,
                part: cfg.part.as_ref().map(|x| x.0),
                weight: 1.0,
                own: [1.0; HANDS],
                pair: (0, 0),
                ways: &ways,
                draws: &draws,
                count: [1.0; HANDS],
                note: None,
            };
            w.run(bk, per / (cfg.threads * 8));
        });
        deals += per;
        let dt = te.elapsed().as_secs_f32();
        // Later epochs are all alike, so one that took far longer was paused (kill -STOP) in between,
        // which does not count: the run goes on for as long as it was meant to.
        spent += if e > 10 { dt.min(3.0 * spent / (e - 1) as f32) } else { dt };
        if e % 10 == 0 || e == 1 {
            let bp = keep(export(&st, apart), cfg.part.as_ref());
            let r: Vec<String> = rfi(&bp, 8).iter().map(|x| format!("{:.1}", x * 100.0)).collect();
            println!(
                "{:>5.1}m epoch {e} deals {:.1}M ({:.0}k/s) blocks {} floats {}M  RFI% UTG/UTG1/LJ/HJ/CO/BTN/SB {}",
                spent / 60.0,
                deals as f32 / 1e6,
                per as f32 / dt / 1e3,
                bp.blocks.len(),
                st.next.load(Relaxed) / 1_000_000,
                r.join(" ")
            );
            if e > 1 {
                bp.save(out)?; // a long run that is cut short still leaves something
                if !draws.is_empty() { println!("usual pots by way: {}", ways.iter().zip(&POTS).map(|(w, x)| format!("{:?} {:.2}M/{:.2}M", w.pair, x[0].load(Relaxed) as f32 / 1e6, x[1].load(Relaxed) as f32 / 1e6)).collect::<Vec<_>>().join(", ")); }
            }
        }
        fade(&st, e, cfg.part.is_some());
        if e <= 6 {
            let want = cfg.deals.map_or(per as f32 / dt * total / epochs as f32, |n| (n / epochs) as f32);
            per = (per * 4).min(want as usize).max(5_000);
        }
        if let Some(f) = &cfg.state {
            let stop = f.with_extension("stop").exists();
            if stop || e % 10 == 0 {
                st.dump(f, [e as f64, deals as f64, per as f64, spent as f64], apart.is_some())?;
            }
            if stop {
                println!("stopped after epoch {e}, to go on later");
                return Ok(());
            }
        }
    }
    keep(export(&st, apart), cfg.part.as_ref()).save(out)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::HashMap;

    /// Whatever the key calls a limped pot is one: nothing else may change in [`Part::Limped`].
    #[test]
    fn limped_pots_by_key() {
        let mut r = Rng::new(4);
        let (mut both, mut missed) = (0, 0);
        for _ in 0..200_000 {
            let mut s = State::new(&vec![10000; 2 + r.below(7)]);
            while !s.done && s.street == 0 {
                let m = menu_sized(&s, r.below(4) == 0);
                let opener = if s.raises == 0 { s.to_act } else { s.pf_opener } as usize;
                let early = s.n > 5 && s.pf_limpers == 0 && (2..s.n as usize - 3).contains(&opener);
                assert_eq!(Part::Early.has(key(&s, &m)), early, "{s:?}");
                if Part::Raised.has(key(&s, &m)) {
                    assert!(s.n > 2 && !Walker::limped(&s) || s.raises > 2, "{s:?}");
                }
                let large = if s.raises > 0 { s.pf_open_to > 330 } else { s.to_act > 1 && m.abs[..m.n].contains(&Abs::Large) };
                assert_eq!(Part::Big.has(key(&s, &m)), s.n > 2 && s.pf_limpers == 0 && large, "{s:?}");
                match (Walker::limped(&s), limped_key(key(&s, &m))) {
                    (false, true) => panic!("{s:?}"),
                    (true, true) => both += 1,
                    (true, false) => missed += 1,
                    _ => {}
                }
                s.apply(m.act[r.below(m.n)]);
            }
        }
        assert!(both > 100_000 && missed * 100 < both, "{both} {missed}");
    }

    /// Play after the flop between two in a 3-bet pot is read from the key without a mistake.
    #[test]
    fn reraised_pots_by_key() {
        let mut r = Rng::new(5);
        let mut found = 0;
        for _ in 0..200_000 {
            let mut s = State::new(&vec![10000; 2 + r.below(5)]);
            while !s.done {
                let m = menu_sized(&s, r.below(4) == 0);
                let two = s.street > 0 && s.live() == 2 && s.n > 2;
                let yes = two && s.pf_raises >= 2;
                assert_eq!(Part::Reraised.has(key(&s, &m)), yes, "{s:?}");
                assert_eq!(Part::Flops.has(key(&s, &m)), two && s.pf_raises >= 1, "{s:?}");
                assert_eq!(by_hand(key(&s, &m)), yes && s.street == 1, "{s:?}");
                found += yes as usize;
                s.apply(m.act[r.below(m.n)]);
            }
        }
        assert!(found > 10_000, "{found}");
    }

    /// Hands kept apart on the flop start as their bucket plays in a file without them, keep what they
    /// have in one with them, and a saved state knows which kind it is.
    #[test]
    fn hands_apart() {
        let mut s = State::new(&[10000; 3]);
        [Action::RaiseTo(250), Action::RaiseTo(1000), Action::Fold, Action::Call].into_iter().for_each(|a| s.apply(a));
        let m = menu(&s);
        let k = key(&s, &m);
        let row = |a: usize| (0..m.n).map(|i| if i == a { 255 } else { 0 }).collect::<Vec<u8>>();
        let mut bp = Blueprint::default();
        bp.blocks.insert(k, Block { na: m.n as u8, p: (0..K).flat_map(|b| row(b % 2)).collect() });
        let mut pairs = (vec![NO_PAIR; K_PRE * K], 3);
        for (r, (class, bucket)) in [(4, 10), (5, 10), (5, 11)].into_iter().enumerate() {
            pairs.0[class * K + bucket] = r as u16;
        }
        let st = Store::new(1 << 16);
        load(&st, &bp, Part::Reraised, Some(&pairs));
        let play = |bp: &Blueprint, class, bucket| bp.strategy_of(&s, &m, class, bucket).unwrap();
        let bp = export(&st, Some(&pairs));
        assert_eq!((play(&bp, 4, 10)[0], play(&bp, 5, 10)[0], play(&bp, 5, 11)[1]), (1.0, 1.0, 1.0));
        // One hand learns to do the other thing: only that hand, and the bucket halfway.
        let at = st.block(k, 3 * m.n);
        st.avg[at].store(0f32.to_bits(), Relaxed);
        st.avg[at + 1].store(25.5f32.to_bits(), Relaxed);
        let bp = keep(export(&st, Some(&pairs)), Some(&(Part::Reraised, bp)));
        let check = |bp: &Blueprint| {
            assert_eq!((play(bp, 4, 10)[1], play(bp, 5, 10)[0], play(bp, 5, 11)[1]), (1.0, 1.0, 1.0));
            assert!((bp.strategy(&s, &m, 10).unwrap()[0] - 0.5).abs() < 0.01);
        };
        check(&bp);
        let st = Store::new(1 << 16);
        load(&st, &bp, Part::Reraised, Some(&pairs));
        let at = st.block(k, 3 * m.n);
        assert_eq!((get(&st.avg[at + 1]), get(&st.avg[at + m.n])), (25.5, 25.5));
        let f = std::env::temp_dir().join(format!("pokey-apart-{}.state", std::process::id()));
        st.dump(&f, [1.0, 2.0, 3.0, 4.0], true).unwrap();
        let other = Store::new(1 << 16);
        assert!(other.restore(&f, false).is_err());
        assert_eq!(Store::new(1 << 16).restore(&f, true).unwrap(), [1.0, 2.0, 3.0, 4.0]);
        st.dump(&f, [1.0, 2.0, 3.0, 4.0], false).unwrap();
        assert!(Store::new(1 << 16).restore(&f, false).is_ok() && Store::new(1 << 16).restore(&f, true).is_err());
        std::fs::remove_file(f).unwrap();
    }

    /// On the river, against one opponent: what the first decision learns.
    fn lesson(own: f32) -> Vec<f32> {
        let mut s = State::new(&[10000; 3]);
        [Action::RaiseTo(250), Action::RaiseTo(1000), Action::Fold, Action::Call].into_iter().for_each(|a| s.apply(a));
        while s.street < 3 {
            s.apply(Action::Call);
        }
        let st = Store::new(1 << 20);
        let mut w = Walker {
            st: &st, rake: Rake::NONE, rng: Rng::new(3), deal: Deal::default(), prune: false, big: 0, trap: 0,
            limps: &[0.0; 169], loose: false, steer: false, part: None, weight: 1.0, own: [own; HANDS], pair: (0, 0), ways: &[], draws: &[], count: [1.0; HANDS], note: None, apart: None,
        };
        (0..HANDS).for_each(|h| w.deal.mine[h] = ([h as u8; 4], 10 * h as u32));
        w.deal.strength = [35; MAXP];
        let (me, m) = (s.to_act as usize, menu_sized(&s, false));
        w.walk(&s, me);
        let at = st.block(key(&s, &m), K * m.n);
        st.regret[at..at + HANDS * m.n].iter().map(get).collect()
    }

    /// A hand that surely gets here teaches in full, and one that never does next to nothing.
    #[test]
    fn hands_teach_as_often_as_they_get_there() {
        let (full, half, never) = (lesson(1.0), lesson(0.5), lesson(0.0));
        assert!(full.iter().filter(|x| x.abs() > 0.1).count() > HANDS, "{full:?}");
        for ((a, b), c) in full.iter().zip(&half).zip(&never) {
            assert!((a * 0.5 - b).abs() < 1e-3 && (a * RARE - c).abs() < 1e-3, "{a} {b} {c}");
        }
        assert_eq!([teaches(1.0, 3), teaches(0.0, 0), teaches(0.3, 0)], [1.0; 3]);
    }

    /// A run that goes on from its state has all that it had.
    #[test]
    fn state_comes_back() {
        let f = std::env::temp_dir().join(format!("pokey-{}.state", std::process::id()));
        let (a, b) = (Store::new(1000), Store::new(1000));
        let at = a.block(77, 6);
        a.regret[at + 2].store(1.5f32.to_bits(), Relaxed);
        a.avg[at + 5].store(2.5f32.to_bits(), Relaxed);
        a.dump(&f, [3.0, 4.0, 5.0, 6.0], false).unwrap();
        assert_eq!(b.restore(&f, false).unwrap(), [3.0, 4.0, 5.0, 6.0]);
        std::fs::remove_file(&f).unwrap();
        assert_eq!(b.block(77, 6), at);
        assert_eq!((get(&b.regret[at + 2]), get(&b.avg[at + 5])), (1.5, 2.5));
        assert_eq!(b.block(78, 6), a.block(78, 6));
    }

    /// Every deal of [`Part::Pots`] ends in a 3-bet pot between two, and a way that comes four times as
    /// often is dealt twice as often, while each of its deals counts for half.
    #[test]
    fn all_ways_into_a_3bet_pot() {
        // Every seat raises half its hands and folds the rest; nobody calls.
        let mut blocks = std::collections::HashMap::default();
        let mut r = Rng::new(6);
        for _ in 0..20_000 {
            let mut s = State::new(&[10000; 8]);
            while !s.done && s.street == 0 && s.raises < 2 {
                let m = menu_sized(&s, false);
                if let Some(up) = (0..m.n).find(|&a| !matches!(m.abs[a], Abs::Fold | Abs::Call)) {
                    let row = (0..m.n).map(|a| if a == up { 128 } else if m.abs[a] == Abs::Fold { 127 } else { 0 });
                    blocks.insert(key(&s, &m), Block { na: m.n as u8, p: row.collect::<Vec<u8>>().repeat(K_PRE) });
                }
                s.apply(m.act[r.below(m.n)]);
            }
        }
        let v = ways(&Blueprint { blocks, ..Default::default() });
        assert_eq!(v.len(), 28);
        assert!((v.iter().map(|x| x.dealt).sum::<f32>() - 1.0).abs() < 1e-4);
        let of = |o, t| v.iter().find(|x| x.pair == (o, t)).unwrap();
        // UTG and UTG1; LJ behind them comes after one more fold, with half the chance.
        let (a, b) = (of(2, 3), of(2, 5));
        assert!((a.dealt / b.dealt - 2.0).abs() < 0.1, "{a:?} {b:?}");
        assert!((a.dealt * a.weight / (b.dealt * b.weight) - 4.0).abs() < 0.2, "{a:?} {b:?}");
    }

    /// Hands drawn from the ranges teach the same as random cards: what a fixed strategy would learn
    /// after the flop, by entry and action, agrees within the noise, and so does what counts towards averages.
    #[test]
    fn drawn_hands_teach_the_same() {
        let bk = Buckets::load_or_build(&std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("data/cache"));
        // Hands differ in how often they open, raise again, and fold to that.
        let mut blocks = std::collections::HashMap::default();
        let mut r = Rng::new(6);
        for _ in 0..200_000 {
            let mut s = State::new(&[DEPTHS[r.below(4)] * BB; 8]);
            while !s.done && s.street == 0 && s.raises < 4 && s.pf_callers + s.pf_limpers == 0 {
                let m = menu_sized(&s, r.below(2) == 0);
                blocks.entry(key(&s, &m)).or_insert_with(|| {
                    let p = (0..K_PRE).flat_map(|c| {
                        let w: Vec<u32> = (0..m.n).map(|a| (c as u32 * 7 + a as u32 * 31 + s.raises as u32 * 13) % 11).collect();
                        let z: u32 = w.iter().sum::<u32>().max(1);
                        w.into_iter().map(move |x| (x * 255 / z) as u8)
                    });
                    Block { na: m.n as u8, p: p.collect() }
                });
                s.apply(m.act[r.below(m.n)]);
            }
        }
        let bp = Blueprint { blocks, ..Default::default() };
        let old = ways(&bp);
        let mut new = old.clone();
        let tables = draws(&bp, &mut new);
        let scale = new[0].weight as f64 / old[0].weight as f64;
        let st = Store::new(1 << 25);
        load(&st, &bp, Part::Pots, None);
        let limps = limping();
        const TIMES: usize = 24;
        // By way of drawing and repeat: sums by entry and action, plain and with a sign by row.
        let mut seen: Vec<HashMap<(u64, usize, usize), f64>> = vec![];
        for j in 0..2 * TIMES {
            let note = Store::new(1 << 25);
            let drawn = j % 2 == 1;
            (0..8u64).into_par_iter().for_each(|i| {
                let mut w = Walker {
                    st: &st, rake: Rake::MICRO, rng: Rng::new(100 * j as u64 + i), deal: Deal::default(), prune: false, big: 0, trap: 0, limps: &limps,
                    loose: false, steer: false, part: Some(Part::Pots), weight: 1.0, own: [1.0; HANDS], pair: (0, 0), apart: None,
                    ways: if drawn { &new } else { &old }, draws: if drawn { &tables } else { &[] }, count: [1.0; HANDS], note: Some(&note),
                };
                w.run(&bk, if drawn { 400 } else { 4000 });
            });
            let mut o = HashMap::new();
            for i in 0..SLOTS {
                let k = st.keys[i].load(Relaxed);
                if k == 0 || !Part::Pots.has(k) { continue; }
                let at = st.off[i].load(Relaxed) as usize - 1;
                let na = (((k >> (63 - k.leading_zeros() - 7)) & 31) as u32).count_ones() as usize;
                let per = if drawn { 3200.0 * scale } else { 32000.0 };
                for x in 0..K * na {
                    let (row, a) = (x / na, x % na);
                    let sign = if row * 37 % 64 < 32 { 1.0 } else { -1.0 };
                    for (kind, v) in [(0, &note.regret), (2, &note.avg)] {
                        let v = get(&v[at + x]) as f64 / per;
                        *o.entry((k, a, kind)).or_default() += v;
                        *o.entry((k, a, kind + 1)).or_default() += v * sign;
                    }
                }
            }
            seen.push(o);
        }
        let mut z = vec![];
        for k in seen[0].keys() {
            let v = [0, 1].map(|d| {
                let v: Vec<f64> = seen.iter().skip(d).step_by(2).map(|o| o.get(k).copied().unwrap_or(0.0)).collect();
                let mean = v.iter().sum::<f64>() / v.len() as f64;
                (mean, v.iter().map(|x| (x - mean).powi(2)).sum::<f64>() / (v.len() * (v.len() - 1)) as f64)
            });
            let often = seen.iter().skip(1).step_by(2).filter(|o| o.get(k).is_some_and(|x| *x != 0.0)).count() == TIMES && seen.iter().step_by(2).filter(|o| o[k] != 0.0).count() == TIMES;
            if often { z.push((v[0].0, v[1].0, (v[0].0 - v[1].0) / (v[0].1 + v[1].1).sqrt(), k.2)); }
        }
        for kind in 0..4 {
            let x: Vec<_> = z.iter().filter(|x| x.3 == kind).collect();
            let far = x.iter().filter(|x| x.2.abs() > 3.0).count();
            let (a, b, c) = x.iter().fold((0.0, 0.0, 0.0), |t, x| (t.0 + x.0 * x.1, t.1 + x.0 * x.0, t.2 + x.1 * x.1));
            println!("kind {kind}: {} sums, {far} further apart than 3 errors, mean square {:.2}, mean diff {:+.2}, slope {:.3} {:.3}", x.len(), x.iter().map(|x| x.2 * x.2).sum::<f64>() / x.len() as f64, x.iter().map(|x| x.2).sum::<f64>() / x.len() as f64, a / b, a / c);
            assert!(x.len() > 100 && far * 50 < x.len(), "{far} of {}", x.len());
        }
    }

    /// The answers to a raise over several callers belong to a crowded pot, though the raise clears
    /// the count of callers. Those to a plain 3-bet do not.
    #[test]
    fn squeezed_pots_are_crowded() {
        use Action::{Call, Fold, RaiseTo};
        let at = |line: &[Action]| {
            let mut s = State::new(&[10000; 6]);
            line.iter().for_each(|&a| s.apply(a));
            Walker::crowded(&s)
        };
        assert!(at(&[RaiseTo(250), Call, Call, Call, RaiseTo(1600)]));
        assert!(at(&[RaiseTo(250), Call, Call, Call, RaiseTo(1600), Fold]));
        assert!(!at(&[RaiseTo(250), Fold, Fold, Fold, Fold, RaiseTo(1250)]));
        assert!(!at(&[Fold, Fold, RaiseTo(250), RaiseTo(800)]));
        assert!(!at(&[Fold, Fold, RaiseTo(250), RaiseTo(800), Fold]));
    }
}
