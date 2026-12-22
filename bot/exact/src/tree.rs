//! The betting tree, exact values and best responses in it, and a plain full-width solver.

use crate::fast::Multi;
use crate::showdown::*;
use pokey_bot::{abstraction, buckets::*, cards::*, eval::*, game::*};
use rayon::prelude::*;
use std::collections::HashMap;
use std::sync::Mutex;
use std::time::{Duration, Instant};

/// No river card yet.
pub const OPEN: usize = usize::MAX;

pub enum Kind {
    Act { player: usize, acts: Vec<Action>, kids: Vec<usize>, slot: usize },
    End(Vec<Pay>),
    /// Every possible river is dealt, then `next` is played with a strategy for each.
    Deal { next: usize },
}
pub struct Node {
    pub kind: Kind,
    pub state: State,
    /// Actions by index from the root of the street; empty for nodes on the river after a turn.
    pub path: Vec<usize>,
    /// On a later street than the root.
    pub later: bool,
}

/// A river: the card (none if the spot starts there) and the hand ranks on the full board.
pub struct Run {
    pub card: Option<Card>,
    pub ranks: Ranks,
}

#[derive(Default)]
struct Cell {
    regret: Vec<f32>,
    avg: Vec<f32>,
}

pub struct Exact {
    pub base: State,
    pub board: Vec<Card>,
    /// Players dealt in at the root.
    pub seats: Vec<usize>,
    pub hands: Vec<Hands>,
    pub nodes: Vec<Node>,
    pub runs: Vec<Run>,
    cells: Vec<Mutex<Cell>>,
    /// Play held fixed while solving, by node on the first street: action * hands + hand.
    pub fixed: HashMap<usize, Vec<f64>>,
    pub iter: usize,
}

/// A strategy for every decision: fills `out` with action * hands + hand.
pub trait Play: Sync {
    fn play(&self, x: &Exact, id: usize, run: usize, out: &mut [f64]);
}

pub type Menu<'a> = &'a dyn Fn(&State, &[usize]) -> Vec<Action>;

#[derive(Clone, Copy)]
enum How<'a> {
    Train(f64),
    /// Everyone plays the given strategies, except that the player looked at picks the best action
    /// with each hand on the first street and/or later.
    Fixed(&'a dyn Play, [bool; 2]),
}

/// Most a player can win by changing only their own play, in chips.
#[derive(Clone, Copy, Debug, Default)]
pub struct Gain {
    pub ev: f64,
    pub total: f64,
    /// Changing only the street at the root, or only what comes after.
    pub street: f64,
    pub later: f64,
}

pub fn later_menu(s: &State) -> Vec<Action> {
    let m = abstraction::menu(s);
    m.act[..m.n].to_vec()
}

impl Exact {
    /// `menu` gives the actions on the street of the root, by state and path; `later` those on the river after a turn.
    pub fn new(base: State, board: &[Card], ranges: &[Range], rake: Rake, menu: Menu, later: &dyn Fn(&State) -> Vec<Action>) -> Exact {
        assert!(board.len() == base.street as usize + 2 && board.len() >= 4, "turn or river only");
        let dead = mask(board);
        let n = base.n as usize;
        let seats: Vec<usize> = (0..n).filter(|&p| base.is_live(p)).collect();
        let hands: Vec<Hands> = (0..n)
            .map(|p| {
                let mut h = Hands { combo: vec![], cards: vec![], bits: vec![], w: vec![] };
                for (c, &(a, b)) in COMBOS.iter().enumerate() {
                    let m = bit(a) | bit(b);
                    if base.is_live(p) && ranges[p][c] > 0.0 && m & dead == 0 {
                        h.combo.push(c);
                        h.cards.push((a, b));
                        h.bits.push(m);
                        h.w.push(ranges[p][c] as f64);
                    }
                }
                h
            })
            .collect();
        let ranks = |full: u64| {
            let of: Vec<Vec<u32>> =
                hands.iter().map(|h| h.bits.iter().map(|&b| if b & full == 0 { eval(full | b) } else { 0 }).collect()).collect();
            let order = of
                .iter()
                .map(|v| {
                    let mut o: Vec<(u32, u32)> = v.iter().enumerate().filter(|x| *x.1 > 0).map(|(i, &r)| (r, i as u32)).collect();
                    o.sort_unstable();
                    o
                })
                .collect();
            Ranks { order, of }
        };
        let runs = if board.len() == 5 {
            vec![Run { card: None, ranks: ranks(dead) }]
        } else {
            (0..52u8).filter(|&c| bit(c) & dead == 0).map(|c| Run { card: Some(c), ranks: ranks(dead | bit(c)) }).collect()
        };
        let mut x = Exact { base, board: board.to_vec(), seats, hands, nodes: vec![], runs, cells: vec![], fixed: HashMap::new(), iter: 0 };
        let mut slots = 0;
        x.build(base, &mut vec![], false, rake, menu, later, &mut slots);
        x.cells = (0..slots).map(|_| Default::default()).collect();
        x
    }

    fn build(&mut self, s: State, path: &mut Vec<usize>, dealt: bool, rake: Rake, menu: Menu, later: &dyn Fn(&State) -> Vec<Action>, slots: &mut usize) -> usize {
        let id = self.nodes.len();
        let on_turn = self.board.len() == 4;
        self.nodes.push(Node { kind: Kind::Deal { next: 0 }, state: s, path: if dealt { vec![] } else { path.clone() }, later: dealt });
        if on_turn && !dealt && (if s.done { s.live() > 1 } else { s.street > self.base.street }) {
            let next = self.build(s, path, true, rake, menu, later, slots);
            self.nodes[id].kind = Kind::Deal { next };
            return id;
        }
        if s.done {
            self.nodes[id].kind = Kind::End((0..s.n as usize).map(|p| self.pay(&s, p, rake)).collect());
            return id;
        }
        let acts = if dealt { later(&s) } else { menu(&s, path) };
        if dealt && acts.len() == 1 {
            // Nothing to decide.
            self.nodes.pop();
            let mut t = s;
            t.apply(acts[0]);
            return self.build(t, path, true, rake, menu, later, slots);
        }
        let slot = *slots;
        *slots += if dealt { self.runs.len() } else { 1 };
        let mut kids = vec![];
        for (i, &a) in acts.iter().enumerate() {
            let mut t = s;
            t.apply(a);
            path.push(i);
            kids.push(self.build(t, path, dealt, rake, menu, later, slots));
            path.pop();
        }
        self.nodes[id].kind = Kind::Act { player: s.to_act as usize, acts, kids, slot };
        id
    }

    /// Payoff of `p` for each way of comparing with the opponents, straight from the game rules.
    fn pay(&self, s: &State, p: usize, rake: Rake) -> Pay {
        if !self.seats.contains(&p) || !s.is_live(p) {
            return Pay::Flat(-s.total[p] as f64);
        }
        if s.live() == 1 {
            return Pay::Flat(s.payoffs(&[0; MAXP], rake)[p] as f64);
        }
        let foes: Vec<usize> = self.seats.iter().copied().filter(|&q| q != p).collect();
        let table = (0..3usize.pow(foes.len() as u32)).map(|code| {
            let mut st = [0u32; MAXP];
            st[p] = 1;
            let mut c = code;
            for &q in foes.iter().rev() {
                st[q] = (c % 3) as u32;
                c /= 3;
            }
            s.payoffs(&st, rake)[p] as f64
        });
        Pay::Table(table.collect())
    }

    fn walk(&self, id: usize, run: usize, p: usize, reach: &[Vec<f64>], how: How) -> Vec<f64> {
        let node = &self.nodes[id];
        match &node.kind {
            Kind::End(pay) => {
                let foes: Vec<_> = self.seats.iter().filter(|&&q| q != p).map(|&q| (q, &self.hands[q], &reach[q][..])).collect();
                values(&self.hands[p], p, &foes, &pay[p], self.runs.get(run).map(|r| &r.ranks))
            }
            Kind::Deal { next } => {
                let share = 1.0 / (52 - 4 - 2 * self.seats.len()) as f64;
                let all: Vec<Vec<f64>> = (0..self.runs.len()).into_par_iter().map(|r| self.walk(*next, r, p, reach, how)).collect();
                let mut out = vec![0.0; self.hands[p].w.len()];
                all.iter().for_each(|v| out.iter_mut().zip(v).for_each(|(o, x)| *o += x * share));
                out
            }
            Kind::Act { player, acts, kids, .. } => {
                let (na, w, q) = (acts.len(), self.hands[*player].w.len(), *player);
                let n = self.hands[p].w.len();
                let mut sig = vec![0.0; na * w];
                self.strategy(id, run, how, &mut sig);
                let picks = q == p && matches!(how, How::Fixed(_, best) if best[node.later as usize]);
                let go = |a: usize| {
                    let mut down = reach.to_vec();
                    if !picks {
                        down[q].iter_mut().zip(&sig[a * w..]).for_each(|(x, s)| *x *= s);
                    }
                    if q != p && down[q].iter().all(|&x| x == 0.0) {
                        return vec![0.0; n];
                    }
                    self.walk(kids[a], run, p, &down, how)
                };
                let vals: Vec<Vec<f64>> = if node.later { (0..na).map(go).collect() } else { (0..na).into_par_iter().map(go).collect() };
                let mut out = vec![0.0; n];
                if q != p {
                    vals.iter().for_each(|v| out.iter_mut().zip(v).for_each(|(o, x)| *o += x));
                    return out;
                }
                for i in 0..n {
                    out[i] = if picks {
                        vals.iter().map(|v| v[i]).fold(f64::MIN, f64::max)
                    } else {
                        (0..na).map(|a| sig[a * w + i] * vals[a][i]).sum()
                    };
                }
                if let (How::Train(t), false) = (how, self.fixed.contains_key(&id)) {
                    let mut c = self.cells[self.slot(id, run)].lock().unwrap();
                    if c.regret.is_empty() {
                        c.regret = vec![0.0; na * w];
                        c.avg = vec![0.0; na * w];
                    }
                    for a in 0..na {
                        for i in 0..w {
                            let k = a * w + i;
                            c.regret[k] = (c.regret[k] as f64 + vals[a][i] - out[i]).max(0.0) as f32;
                            c.avg[k] += (t * t * reach[p][i] * sig[k]) as f32;
                        }
                    }
                }
                out
            }
        }
    }

    fn slot(&self, id: usize, run: usize) -> usize {
        let Kind::Act { slot, .. } = &self.nodes[id].kind else { panic!("not a decision") };
        slot + if self.nodes[id].later { run } else { 0 }
    }

    fn strategy(&self, id: usize, run: usize, how: How, out: &mut [f64]) {
        match how {
            How::Fixed(play, _) => play.play(self, id, run, out),
            How::Train(_) => match self.fixed.get(&id) {
                Some(f) => out.copy_from_slice(f),
                None => self.normal(&self.cells[self.slot(id, run)].lock().unwrap().regret, id, out),
            },
        }
    }

    fn normal(&self, from: &[f32], id: usize, out: &mut [f64]) {
        let Kind::Act { player, acts, .. } = &self.nodes[id].kind else { panic!() };
        let (na, w) = (acts.len(), self.hands[*player].w.len());
        for i in 0..w {
            let sum: f64 = if from.is_empty() { 0.0 } else { (0..na).map(|a| from[a * w + i] as f64).sum() };
            (0..na).for_each(|a| out[a * w + i] = if sum > 0.0 { from[a * w + i] as f64 / sum } else { 1.0 / na as f64 });
        }
    }

    fn start(&self) -> Vec<Vec<f64>> {
        self.hands.iter().map(|h| h.w.clone()).collect()
    }

    /// Weight of the opponents' hands that go with each hand of `p`.
    pub fn mass(&self, p: usize, reach: &[Vec<f64>]) -> Vec<f64> {
        let foes: Vec<_> = self.seats.iter().filter(|&&q| q != p).map(|&q| (q, &self.hands[q], &reach[q][..])).collect();
        values(&self.hands[p], p, &foes, &Pay::Flat(1.0), None)
    }

    fn first(&self) -> usize {
        if self.board.len() == 5 { 0 } else { OPEN }
    }

    fn mean(&self, p: usize, v: &[f64]) -> f64 {
        let m = self.mass(p, &self.start());
        let (mut a, mut b) = (0.0, 0.0);
        for (i, w) in self.hands[p].w.iter().enumerate() {
            a += w * v[i];
            b += w * m[i];
        }
        a / b
    }

    /// Average result of `p`, in chips from the start of the hand. `best` lets them play perfectly
    /// against the others' strategies on the first street and/or later.
    pub fn ev(&self, p: usize, play: &dyn Play, best: [bool; 2]) -> f64 {
        self.mean(p, &self.walk(0, self.first(), p, &self.start(), How::Fixed(play, best)))
    }

    pub fn gains(&self, play: &dyn Play, split: bool) -> Vec<Gain> {
        let one = |&p: &usize| {
            let v = |a, b| self.ev(p, play, [a, b]);
            let ev = v(false, false);
            let total = v(true, true) - ev;
            let split = split && self.board.len() == 4;
            Gain { ev, total, street: if split { v(true, false) - ev } else { total }, later: if split { v(false, true) - ev } else { 0.0 } }
        };
        self.seats.iter().map(one).collect()
    }

    /// Regret matching over everything at once, until nobody can gain more than `target` chips.
    /// Returns the largest gain left.
    pub fn solve(&mut self, max_iters: usize, limit: Duration, target: f64) -> f64 {
        let t0 = Instant::now();
        let mut check = 32;
        loop {
            self.iter += 1;
            for &p in &self.seats {
                self.walk(0, self.first(), p, &self.start(), How::Train(self.iter as f64));
            }
            let stop = self.iter >= max_iters || t0.elapsed() > limit;
            if self.iter >= check || stop {
                check = check * 3 / 2;
                let worst = self.gains(&Solved, false).iter().map(|g| g.total).fold(0.0, f64::max);
                if stop || worst <= target {
                    return worst;
                }
            }
        }
    }

    pub fn find(&self, path: &[usize]) -> usize {
        path.iter().fold(0, |id, &i| match &self.nodes[id].kind {
            Kind::Act { kids, .. } => kids[i],
            _ => panic!("path leaves the street"),
        })
    }

    /// At a decision on the first street: value of each action for each hand of the player to act,
    /// in chips from the start of the hand, given how the others play to get here.
    pub fn actions(&self, path: &[usize], play: &dyn Play, best: bool) -> Vec<Vec<f64>> {
        let mut reach = self.start();
        let mut id = 0;
        for &i in path {
            let Kind::Act { player, kids, .. } = &self.nodes[id].kind else { panic!() };
            let w = self.hands[*player].w.len();
            let mut sig = vec![0.0; w * kids.len()];
            play.play(self, id, self.first(), &mut sig);
            reach[*player].iter_mut().zip(&sig[i * w..]).for_each(|(x, s)| *x *= s);
            id = kids[i];
        }
        let Kind::Act { player, kids, .. } = &self.nodes[id].kind else { panic!() };
        let m = self.mass(*player, &reach);
        kids.iter()
            .map(|&k| self.walk(k, self.first(), *player, &reach, How::Fixed(play, [best; 2])).iter().zip(&m).map(|(v, m)| v / m).collect())
            .collect()
    }

    /// Strategy at a decision on the first street, by action and then hand.
    pub fn table(&self, path: &[usize], play: &dyn Play) -> Vec<Vec<f64>> {
        let id = self.find(path);
        let Kind::Act { player, acts, .. } = &self.nodes[id].kind else { panic!() };
        let w = self.hands[*player].w.len();
        let mut out = vec![0.0; w * acts.len()];
        play.play(self, id, self.first(), &mut out);
        out.chunks(w).map(|x| x.to_vec()).collect()
    }
}

/// The average strategy of [`Exact::solve`].
pub struct Solved;
impl Play for Solved {
    fn play(&self, x: &Exact, id: usize, run: usize, out: &mut [f64]) {
        match x.fixed.get(&id) {
            Some(f) => out.copy_from_slice(f),
            None => x.normal(&x.cells[x.slot(id, run)].lock().unwrap().avg, id, out),
        }
    }
}

/// The fast solver's play: average strategy on its first street, learned buckets after that.
pub struct Fast {
    first: HashMap<usize, Vec<f64>>,
    /// By node and kind of river card.
    later: HashMap<(usize, usize), Option<Vec<f32>>>,
    /// By river: kind of card, and the row of each hand by player.
    rows: Vec<(usize, Vec<Vec<usize>>)>,
}

impl Fast {
    pub fn new(x: &Exact, m: &Multi, bk: &Buckets) -> Fast {
        let mut f = Fast { first: HashMap::new(), later: HashMap::new(), rows: vec![] };
        // One river card of each kind, to look the strategies up with.
        let mut kind = [None; 52];
        if x.board.len() == 4 {
            for r in &x.runs {
                let c = r.card.unwrap();
                let class = crate::fast::public_class(&x.board, c);
                kind[class] = Some(c);
                let mut b = x.board.clone();
                b.push(c);
                let row = bk.row(&b);
                let of = |h: &Hands| h.cards.iter().map(|&(a, b)| if a == c || b == c { 0 } else { row.get(a, b) }).collect();
                f.rows.push((class, x.hands.iter().map(of).collect()));
            }
        }
        for (id, n) in x.nodes.iter().enumerate() {
            let Kind::Act { player, acts, .. } = &n.kind else { continue };
            if n.later {
                for (k, c) in kind.iter().enumerate().filter_map(|(k, c)| c.map(|c| (k, c))) {
                    f.later.insert((id, k), m.later_play(&n.state, &x.board, c));
                }
                continue;
            }
            assert_eq!(&m.at(&n.path).acts, acts, "trees differ");
            let h = &x.hands[*player];
            let mut v = vec![0.0; acts.len() * h.w.len()];
            for (i, &c) in h.combo.iter().enumerate() {
                let s = m.strategy(&n.path, c).unwrap();
                let sum: f64 = s.iter().map(|&x| x as f64).sum();
                s.iter().enumerate().for_each(|(a, &y)| v[a * h.w.len() + i] = y as f64 / sum);
            }
            f.first.insert(id, v);
        }
        f
    }

    /// Strategies on the first street, to hold them fixed in [`Exact::solve`].
    pub fn first(&self) -> HashMap<usize, Vec<f64>> {
        self.first.clone()
    }
}

impl Play for Fast {
    fn play(&self, x: &Exact, id: usize, run: usize, out: &mut [f64]) {
        if let Some(f) = self.first.get(&id) {
            out.copy_from_slice(f);
            return;
        }
        let Kind::Act { player, acts, .. } = &x.nodes[id].kind else { panic!() };
        let (class, rows) = &self.rows[run];
        let (na, w) = (acts.len(), x.hands[*player].w.len());
        let Some(t) = &self.later[&(id, *class)] else { return out.fill(1.0 / na as f64) };
        for (i, &row) in rows[*player].iter().enumerate() {
            let sum: f64 = (0..na).map(|a| t[a * K + row] as f64).sum();
            (0..na).for_each(|a| out[a * w + i] = if sum > 0.0 { t[a * K + row] as f64 / sum } else { 1.0 / na as f64 });
        }
    }
}
