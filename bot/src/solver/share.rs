//! One turn solved by several solvers that share no memory, each doing some of the river cards.
//!
//! All of them hold the same spot. For both players in turn, one calls `begin`, sends its `reach` to the others, does
//! its own `work`, takes in the `values` of the others with `add` and closes with `end`; the others call `follow`, `work` and
//! `values`. Then all of them `advance`. With `check` nothing is learned: after both players the one in charge knows how far
//! from perfect play they are. The answer is that of one solver but for the order of additions.

use super::*;

#[derive(Default)]
pub(super) struct Part {
    tab: Option<Tab>,
    /// River cards left to others, in the order of [`Solver::reps`].
    away: Vec<bool>,
    gain: f32,
}

impl Solver {
    fn ctx(&self, check: bool) -> Ctx {
        if check { Ctx::check() } else { Ctx::cfr(self.iters) }
    }

    /// Whether the work can be shared: turns only.
    pub fn shares(&self) -> bool {
        self.street == 2
    }

    /// How many river cards there are, and which of them this solver works on (all at first).
    pub fn rivers(&self) -> usize {
        self.reps(0, 0).len()
    }
    pub fn own(&mut self, card: usize, mine: bool) {
        let n = self.rivers();
        self.part.away.resize(n, false);
        self.part.away[card] = !mine;
    }

    pub fn begin(&mut self, p: usize, check: bool) {
        if !check {
            self.changed();
        }
        let mut t = self.start(p);
        self.pass(0, 0, p, &self.ctx(check), &mut t, false, None, Stage::Down);
        self.part.tab = Some(t);
    }

    /// Reach of `p`'s opponent in every line that sees a river.
    pub fn reach(&self, p: usize) -> Vec<f32> {
        let (t, n, w) = (self.part.tab.as_ref().unwrap(), self.hands[1 - p].len(), self.wide);
        let row = |x: &Next| if t.live[x.reach[p]] { t.reach[x.reach[p] * w..][..n].to_vec() } else { vec![0.0; n] };
        self.plans[0].nexts.iter().flat_map(row).collect()
    }
    pub fn follow(&mut self, p: usize, reach: &[f32], check: bool) {
        if !check {
            self.changed();
        }
        let mut t = self.table(0);
        let (n, w) = (self.hands[1 - p].len(), self.wide);
        for (x, r) in self.plans[0].nexts.iter().zip(reach.chunks_exact(n)) {
            t.reach[x.reach[p] * w..][..n].copy_from_slice(r);
            t.reach[x.reach[p] * w..][n..w].fill(0.0);
            t.live[x.reach[p]] = r.iter().any(|&x| x != 0.0);
        }
        self.part.tab = Some(t);
    }

    /// Play out our river cards.
    pub fn work(&mut self, p: usize, check: bool) {
        let mut t = self.part.tab.take().unwrap();
        let mut only: Vec<bool> = self.part.away.iter().map(|x| !x).collect();
        only.resize(self.rivers(), true);
        if check && t.top.is_empty() {
            t.top = vec![0.0; t.val.len()];
        }
        self.deal(0, 0, p, &self.ctx(check), &mut t, false, Some(&only));
        self.part.tab = Some(t);
    }

    /// Values for `p` in every line that sees a river, from the cards worked on; with `check`, then those of the best answer.
    pub fn values(&self, p: usize, check: bool) -> Vec<f32> {
        let (t, n, w) = (self.part.tab.as_ref().unwrap(), self.hands[p].len(), self.wide);
        let tables = [Some(&t.val), check.then_some(&t.top)];
        let row = |v: &Vec<f32>, x: &Next| if t.live[x.reach[p]] { v[x.val * w..][..n].to_vec() } else { vec![0.0; n] };
        tables.into_iter().flatten().flat_map(|v| self.plans[0].nexts.iter().flat_map(move |x| row(v, x))).collect()
    }
    pub fn add(&mut self, p: usize, values: &[f32], check: bool) {
        let (n, w) = (self.hands[p].len(), self.wide);
        let t = self.part.tab.as_mut().unwrap();
        let mut rows = values.chunks_exact(n);
        for v in [Some(&mut t.val), check.then_some(&mut t.top)].into_iter().flatten() {
            for (x, r) in self.plans[0].nexts.iter().zip(&mut rows) {
                if t.live[x.reach[p]] {
                    v[x.val * w..][..n].iter_mut().zip(r).for_each(|(v, x)| *v += x);
                }
            }
        }
    }

    /// Bring the values back to the root and learn from them, or measure.
    pub fn end(&mut self, p: usize, check: bool) {
        let mut t = self.part.tab.take().unwrap();
        let c = self.ctx(check);
        self.pass(0, 0, p, &c, &mut t, false, None, Stage::Up);
        let v = self.finish(p, &c, t);
        if check {
            let gain = self.gained(p, &v);
            self.part.gain = if p == 0 { gain } else { self.part.gain + gain };
            if p == 1 {
                *self.gain.lock().unwrap() = Some(self.part.gain / 2.0);
            }
        }
    }

    /// Close an iteration.
    pub fn advance(&mut self) {
        // A follower's tables are free again.
        if let Some(t) = self.part.tab.take() {
            self.tabs[0].lock().unwrap().push(t);
        }
        self.iters += 1;
    }

    /// Hand a river card over to another solver: everything learned about it.
    pub fn take(&mut self, card: usize) -> Vec<f32> {
        self.own(card, false);
        let slot = self.reps(0, 0)[card].0 as usize;
        std::mem::take(self.stores[2][slot].get_mut().unwrap()).unload()
    }
    pub fn give(&mut self, card: usize, from: &[f32]) {
        self.own(card, true);
        let slot = self.reps(0, 0)[card].0 as usize;
        let rows = self.plans[1].rows;
        *self.stores[2][slot].get_mut().unwrap() = Store::reload(self.width, rows[0] + rows[1], from);
    }
}
