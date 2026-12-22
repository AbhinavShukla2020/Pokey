//! Values at the end of a hand for a whole range at once, with exact card removal.
//!
//! For one of our hands h, let X and Y be sets of hands of the two opponents that do not clash with
//! h. The weight of the pairs that do not clash with each other either is
//!     X*Y - sum over cards c of X[c]*Y[c] + sum over combos in both of x*y
//! where X is the total weight and X[c] the weight of the hands that hold c: a pair sharing one
//! card is taken out once, a pair of identical hands twice, hence the last term. X and Y are taken as
//! "all", "weaker than h" and "level with h"; the payoff only depends on those three.

use pokey_bot::cards::*;

const W: usize = 52;

/// The hands of one player, in the order everything else uses.
pub struct Hands {
    pub combo: Vec<usize>,
    pub cards: Vec<(u8, u8)>,
    pub bits: Vec<u64>,
    pub w: Vec<f64>,
}

/// Hand ranks on one full board.
pub struct Ranks {
    /// By player: hands that fit the board, weakest first, with their rank.
    pub order: Vec<Vec<(u32, u32)>>,
    /// By player and hand; 0 when the hand clashes with the board.
    pub of: Vec<Vec<u32>>,
}

/// What a player gets at the end of a hand.
pub enum Pay {
    /// The same whatever the cards.
    Flat(f64),
    /// By comparison with each opponent in seat order, base 3: 0 = opponent weaker, 1 level, 2 stronger.
    Table(Vec<f64>),
}

/// Weights of one set of an opponent's hands: total, by card, and by pair of cards.
struct Set {
    n: f64,
    s: [f64; W],
    m: Vec<[f64; W]>,
}
impl Set {
    fn new() -> Set {
        Set { n: 0.0, s: [0.0; W], m: vec![[0.0; W]; W] }
    }
    #[inline]
    fn add(&mut self, (a, b): (u8, u8), x: f64) {
        let (a, b) = (a as usize, b as usize);
        self.n += x;
        self.s[a] += x;
        self.s[b] += x;
        self.m[a][b] += x;
        self.m[b][a] += x;
    }
    /// Weight that does not clash with a hand.
    #[inline]
    fn free(&self, a: usize, b: usize) -> f64 {
        self.n - self.s[a] - self.s[b] + self.m[a][b]
    }
    /// The same by card, for cards other than a and b.
    #[inline]
    fn by_card(&self, a: usize, b: usize) -> [f64; W] {
        let (x, y) = (&self.m[a], &self.m[b]);
        let mut out: [f64; W] = std::array::from_fn(|c| self.s[c] - x[c] - y[c]);
        out[a] = 0.0;
        out[b] = 0.0;
        out
    }
}

fn dot(x: &[f64; W], y: &[f64; W]) -> f64 {
    let mut lanes = [0.0; 4];
    for (x, y) in x.chunks_exact(4).zip(y.chunks_exact(4)) {
        (0..4).for_each(|i| lanes[i] += x[i] * y[i]);
    }
    lanes.iter().sum()
}

/// For every hand of `me`: the payoff summed over all deals of the others' hands, by weight.
/// `foes` are the opponents' hands and current weights, folded ones included, since the cards they
/// threw away are still gone. Without `ranks` (before the river) only flat payoffs make sense.
pub fn values(me: &Hands, my: usize, foes: &[(usize, &Hands, &[f64])], pay: &Pay, ranks: Option<&Ranks>) -> Vec<f64> {
    if foes.len() > 2 {
        return enumerate(me, my, foes, pay, ranks);
    }
    let mut out = vec![0.0; me.w.len()];
    if foes.iter().any(|f| f.2.iter().all(|&x| x == 0.0)) {
        return out;
    }
    SCRATCH.with_borrow_mut(|s| {
        fill(me, my, foes, pay, ranks, s, &mut out);
        // Leave the tables empty for the next call.
        for (k, f) in foes.iter().enumerate() {
            for (&(a, b), &c) in f.1.cards.iter().zip(&f.1.combo) {
                let (a, b) = (a as usize, b as usize);
                s.twin[c] = 0.0;
                for t in s.set[k].iter_mut().chain(&mut s.same) {
                    t.m[a][b] = 0.0;
                    t.m[b][a] = 0.0;
                }
            }
        }
        s.set.iter_mut().flatten().chain(&mut s.same).for_each(|t| {
            t.n = 0.0;
            t.s = [0.0; W];
        });
    });
    out
}

/// Working tables, kept between calls because clearing them costs more than a small showdown.
struct Scratch {
    /// By opponent: all, weaker and level hands.
    set: [[Set; 3]; 2],
    /// Hands both opponents could hold, with the product of the two weights.
    same: [Set; 3],
    /// That product by combo.
    twin: Vec<f64>,
}
thread_local!(static SCRATCH: std::cell::RefCell<Scratch> = std::cell::RefCell::new(Scratch {
    set: std::array::from_fn(|_| std::array::from_fn(|_| Set::new())),
    same: std::array::from_fn(|_| Set::new()),
    twin: vec![0.0; NC],
}));

fn fill(me: &Hands, my: usize, foes: &[(usize, &Hands, &[f64])], pay: &Pay, ranks: Option<&Ranks>, scratch: &mut Scratch, out: &mut [f64]) {
    let fits = |q: usize, i: usize| ranks.is_none_or(|r| r.of[q][i] > 0);
    let Scratch { set, same, twin } = scratch;
    if let [f, g] = foes {
        f.1.combo.iter().zip(f.2).for_each(|(&c, &x)| twin[c] = x);
        // Combos only the first player holds must end up at zero, so mark the shared ones apart.
        let shared: Vec<(usize, f64)> = g.1.combo.iter().zip(g.2).map(|(&c, &y)| (c, twin[c] * y)).collect();
        f.1.combo.iter().for_each(|&c| twin[c] = 0.0);
        shared.into_iter().for_each(|(c, x)| twin[c] = x);
    }
    for (k, f) in foes.iter().enumerate() {
        for i in (0..f.2.len()).filter(|&i| f.2[i] > 0.0 && fits(f.0, i)) {
            set[k][0].add(f.1.cards[i], f.2[i]);
            if k == 0 && foes.len() == 2 {
                same[0].add(f.1.cards[i], twin[f.1.combo[i]]);
            }
        }
    }
    let q = match pay {
        Pay::Flat(x) => {
            for (i, o) in out.iter_mut().enumerate().filter(|x| fits(my, x.0)) {
                let (a, b) = (me.cards[i].0 as usize, me.cards[i].1 as usize);
                let (s, t) = (&set[0][0], &set[1][0]);
                let n = if foes.len() == 1 {
                    s.free(a, b)
                } else {
                    s.free(a, b) * t.free(a, b) - dot(&s.by_card(a, b), &t.by_card(a, b)) + same[0].free(a, b)
                };
                *o = x * n;
            }
            return;
        }
        Pay::Table(t) => {
            // Rewrite the table as: everybody, plus what changes for weaker and for level opponents.
            let at = |i: usize, j: usize| if foes.len() == 1 { t[i] } else { t[i * 3 + j] };
            let turn = |f: &dyn Fn(usize) -> f64| [f(2), f(0) - f(2), f(1) - f(2)];
            let rows: Vec<[f64; 3]> = (0..3).map(|i| turn(&|j| at(i, j))).collect();
            let cols: Vec<[f64; 3]> = (0..3).map(|j| turn(&|i| rows[i][j])).collect();
            let q: [[f64; 3]; 3] = std::array::from_fn(|i| std::array::from_fn(|j| cols[j][i]));
            q
        }
    };
    let ranks = ranks.expect("a showdown needs a full board");
    let uses = |k: usize, c: usize| (0..3).any(|d| (if k == 0 { q[c][d] } else { q[d][c] }) != 0.0);
    // Opponents whose hand makes no difference (folded) need no sorting.
    let sorted: Vec<bool> = (0..foes.len()).map(|k| uses(k, 1) || uses(k, 2)).collect();
    // Identical hands rank the same, so whichever opponent is sorted can sort them too.
    let keeper = sorted.iter().position(|&x| x);
    let mut pos = [[0usize; 2]; 2]; // [first not weaker, first stronger] per opponent
    let mine = &ranks.order[my];
    let mut last = 0;
    for &(x, i) in mine {
        if x != last {
            last = x;
            for (k, f) in foes.iter().enumerate().filter(|f| sorted[f.0]) {
                let ord = &ranks.order[f.0];
                let [from, to] = pos[k];
                let mut add = |set: &mut [Set; 3], c: usize, j: usize, sign: f64| {
                    let w = f.2[j];
                    if w > 0.0 {
                        set[c].add(f.1.cards[j], sign * w);
                        let t = twin[f.1.combo[j]];
                        if Some(k) == keeper && t > 0.0 {
                            same[c].add(f.1.cards[j], sign * t);
                        }
                    }
                };
                for &(_, j) in &ord[from..to] {
                    add(&mut set[k], 2, j as usize, -1.0);
                    add(&mut set[k], 1, j as usize, 1.0);
                }
                let mut a = to;
                while a < ord.len() && ord[a].0 < x {
                    add(&mut set[k], 1, ord[a].1 as usize, 1.0);
                    a += 1;
                }
                let mut b = a;
                while b < ord.len() && ord[b].0 == x {
                    add(&mut set[k], 2, ord[b].1 as usize, 1.0);
                    b += 1;
                }
                pos[k] = [a, b];
            }
        }
        let i = i as usize;
        let (a, b) = (me.cards[i].0 as usize, me.cards[i].1 as usize);
        let n1: [f64; 3] = std::array::from_fn(|c| set[0][c].free(a, b));
        if foes.len() == 1 {
            out[i] = (0..3).map(|c| q[c][0] * n1[c]).sum();
            continue;
        }
        let n2: [f64; 3] = std::array::from_fn(|c| set[1][c].free(a, b));
        let mut v = 0.0;
        // Second opponent's sets by card, computed only when used.
        let y: [Option<[f64; W]>; 3] = std::array::from_fn(|c| uses(1, c).then(|| set[1][c].by_card(a, b)));
        for c in 0..3 {
            if q[c].iter().all(|&x| x == 0.0) {
                continue;
            }
            let mut mix = [0.0; W];
            for d in 0..3 {
                if let (Some(y), true) = (&y[d], q[c][d] != 0.0) {
                    v += q[c][d] * n1[c] * n2[d];
                    mix.iter_mut().zip(y).for_each(|(m, y)| *m += q[c][d] * y);
                }
            }
            v -= dot(&set[0][c].by_card(a, b), &mix);
        }
        // Identical hands are both weaker or both level.
        out[i] = v
            + q[0][0] * same[0].free(a, b)
            + (q[0][1] + q[1][0] + q[1][1]) * same[1].free(a, b)
            + (q[0][2] + q[2][0] + q[2][2]) * same[2].free(a, b);
    }
}

/// The same by going through every deal; any number of opponents, small ranges only.
pub fn enumerate(me: &Hands, my: usize, foes: &[(usize, &Hands, &[f64])], pay: &Pay, ranks: Option<&Ranks>) -> Vec<f64> {
    let held: Vec<Vec<(u64, f64, u32)>> = foes
        .iter()
        .map(|f| {
            let rank = |i: usize| ranks.map_or(1, |r| r.of[f.0][i]);
            (0..f.2.len()).filter(|&i| f.2[i] > 0.0 && rank(i) > 0).map(|i| (f.1.bits[i], f.2[i], rank(i))).collect()
        })
        .collect();
    fn go(held: &[Vec<(u64, f64, u32)>], used: u64, w: f64, code: usize, x: u32, pay: &Pay) -> f64 {
        let Some((first, rest)) = held.split_first() else {
            return w * match pay { Pay::Flat(v) => *v, Pay::Table(t) => t[code] };
        };
        let mut v = 0.0;
        for &(b, y, r) in first.iter().filter(|h| h.0 & used == 0) {
            v += go(rest, used | b, w * y, code * 3 + (r >= x) as usize + (r > x) as usize, x, pay);
        }
        v
    }
    (0..me.w.len())
        .map(|i| match ranks.map_or(1, |r| r.of[my][i]) {
            0 => 0.0,
            x => go(&held, me.bits[i], 1.0, 0, x, pay),
        })
        .collect()
}
