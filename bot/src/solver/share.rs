//! One turn solved by several solvers that share no memory, each doing some of the river cards.
//!
//! All of them hold the same spot. For both players in turn, one calls `begin`, sends its `reach` to the others, does
//! its own `work`, takes in the `values` of the others with `add` and closes with `end`; the others call `follow`, `work` and
//! `values`. Then all of them `advance`. With `check` nothing is learned: after both players the one in charge knows how far
//! from perfect play they are. Every card's values come back by themselves and are added up in the order one solver adds them, so
//! the answer is that of one solver to the last digit, however many there are and whoever does which card.

use super::*;

#[derive(Default)]
pub(super) struct Part {
    tab: Option<Tab>,
    /// River cards left to others, in the order of [`Solver::reps`].
    away: Vec<bool>,
    /// What each card brought this time.
    done: Vec<Option<Dealt>>,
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
        let t = self.part.tab.take().unwrap();
        let c = self.ctx(check);
        let any = self.plans[0].nexts.iter().any(|x| t.live[x.reach[p]]);
        let mine = |k: usize| any && !self.part.away.get(k).is_some_and(|&x| x);
        self.part.done = self.reps(0, 0).iter().enumerate().map(|(k, x)| mine(k).then(|| self.deal_one(0, 0, p, &c, &t, x.0))).collect();
        self.part.tab = Some(t);
    }

    /// What the cards worked on brought: for each its number, whether the best answer comes along, which lines are alive, and their rows.
    pub fn values(&mut self) -> Vec<f32> {
        let w = self.wide;
        let mut out = vec![];
        for (k, x) in std::mem::take(&mut self.part.done).into_iter().enumerate() {
            let Some(x) = x else { continue };
            out.extend([k as f32, !x.top.is_empty() as u8 as f32]);
            out.extend(x.live.iter().map(|&l| l as u8 as f32));
            for v in [&x.val, &x.top].into_iter().filter(|v| !v.is_empty()) {
                (0..x.live.len()).filter(|&i| x.live[i]).for_each(|i| out.extend(&v[i * w..][..w]));
            }
        }
        out
    }
    pub fn add(&mut self, mut from: &[f32]) {
        let (w, roots) = (self.wide, self.plans[1].roots);
        while !from.is_empty() {
            let (head, rest) = from.split_at(2 + roots);
            from = rest;
            let live: Vec<bool> = head[2..].iter().map(|&x| x > 0.0).collect();
            let mut table = |there: bool| {
                let mut v = vec![0.0; if there { roots * w } else { 0 }];
                for i in (0..roots).filter(|&i| there && live[i]) {
                    let (row, rest) = from.split_at(w);
                    v[i * w..][..w].copy_from_slice(row);
                    from = rest;
                }
                v
            };
            let (val, top) = (table(true), table(head[1] > 0.0));
            self.part.done[head[0] as usize] = Some(Dealt { live, val, top });
        }
    }

    /// Bring the values back to the root and learn from them, or measure.
    pub fn end(&mut self, p: usize, check: bool) {
        let mut t = self.part.tab.take().unwrap();
        let c = self.ctx(check);
        if check && t.top.is_empty() {
            t.top = vec![0.0; t.val.len()];
        }
        self.clear_nexts(0, p, &c, &mut t);
        for ((card, eq), x) in self.reps(0, 0).iter().zip(std::mem::take(&mut self.part.done)) {
            let Some(x) = x else { continue };
            self.add_card(0, 0, p, *card, eq, &x.live, &x.val, &mut t.val);
            if !x.top.is_empty() {
                self.add_card(0, 0, p, *card, eq, &x.live, &x.top, &mut t.top);
            }
        }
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
