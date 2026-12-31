// Added to a copy of bot/src/multi.rs by build.rs: what every action is worth to every hand.

/// Per action, then hand: chips won from this decision on (money already in is gone), and how far the
/// figure may be off by chance, as one standard error of its distance to the hand's best action.
pub struct Worth {
    pub ev: Vec<f32>,
    pub noise: Vec<f32>,
}

/// How a hand goes on after the action that is priced. The others always keep to their average play.
#[derive(Clone, Copy, PartialEq)]
pub enum Then {
    /// By its own average play. A hand that never takes an action hardly learns what to do after it, so this
    /// makes such an action look too dear.
    Average,
    /// As well as it can: on this street by the best of the prices themselves, later by what did best in the solve.
    Best,
}

/// Sums from one batch of deals.
struct Tally {
    v: Vec<f64>,
    w: Vec<f64>,
}

impl Multi {
    /// Memory in use, in bytes, not counting the copy that pricing makes.
    pub fn memory(&self) -> usize {
        4 * (self.regret.len() + self.avg.len() + self.held.load(Relaxed))
    }

    pub fn combos(&self, p: usize) -> Vec<usize> {
        self.hands[p].iter().map(|h| h.combo).collect()
    }

    /// Everybody's average play, held still: what `gain` measures against.
    fn still(&self, then: Then) -> Multi {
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
        Multi {
            base: self.base,
            board: self.board.clone(),
            rake: self.rake,
            hands: self.hands.iter().map(|h| h.iter().map(|h| Hand { ..*h }).collect()).collect(),
            cum: self.cum.clone(),
            nodes: nodes.collect(),
            regret: vec![],
            avg: vec![],
            later: self.later.iter().map(|m| RwLock::new(m.read().unwrap().iter().map(|(k, b)| (*k, Arc::new(if then == Then::Best { b.both() } else { b.settled() }))).collect())).collect(),
            held: AtomicUsize::new(0),
            sharpen: Default::default(),
            iter: AtomicU32::new(0),
            hold: false,
            plain: true,
            follow: then == Then::Best,
            met: Default::default(),
        }
    }

    /// Like `walk`, but writes down what each action earns, at `at[decision]`: where its values and its weights begin.
    /// With [`Then::Best`] a decision passes nothing up: what its best action is worth is only known at the end (`carry`).
    fn tally(&self, id: usize, r: &Run, wt: &Weights, rng: &mut Rng, t: &mut Tally, at: &[(usize, usize)]) -> Vec<f32> {
        let n = &self.nodes[id];
        let na = n.acts.len();
        let mut next = |a: usize, wt: &Weights, rng: &mut Rng| match &n.kids[a] {
            Kid::Node(k) => self.tally(*k, r, wt, rng, t, at),
            Kid::Leave(s) => self.leave(s, r, wt, &[], rng),
        };
        if n.player != r.p {
            let mut sig = [[0.0; 16]; DEALS];
            for (d, sig) in sig.iter_mut().enumerate().filter(|x| wt.deal[x.0] > 0.0) {
                self.play(n, r.foe[d][n.player][0] as usize, false, sig);
            }
            return Self::each(&sig, na, wt, None, r.w.len(), rng, &mut |a, wt, rng| next(a, wt, rng));
        }
        let vals: Vec<Vec<f32>> = (0..na).map(|a| next(a, wt, rng)).collect();
        let w = self.hands[r.p].len();
        let seen = r.flat(wt, 1.0);
        let mut sig = [0.0; 16];
        let mut out = vec![0.0; r.w.len()];
        for (j, &row) in r.rows[0].iter().enumerate() {
            let row = row as usize;
            self.play(n, row, false, &mut sig);
            if !self.follow {
                out[j] = (0..na).map(|a| sig[a] * vals[a][j]).sum();
            }
            t.w[at[id].1 + row] += seen[j] as f64;
            (0..na).for_each(|a| t.v[at[id].0 + a * w + row] += vals[a][j] as f64);
        }
        out
    }

    /// The next decisions of player `p` after an action, whatever the others do in between.
    fn own_next(&self, kid: &Kid, p: usize, out: &mut Vec<usize>) {
        if let Kid::Node(k) = kid {
            if self.nodes[*k].player == p {
                out.push(*k);
            } else {
                self.nodes[*k].kids.iter().for_each(|x| self.own_next(x, p, out));
            }
        }
    }

    /// Adds to every action what the best action at each later decision of the same player is worth, last decisions first.
    /// `ids`: the decisions that were written down.
    fn carry(&self, all: &mut [Tally], at: &[(usize, usize)], mut ids: Vec<usize>) {
        ids.sort_unstable_by(|a, b| b.cmp(a)); // a decision always comes before what follows it
        for id in ids {
            let n = &self.nodes[id];
            let w = self.hands[n.player].len();
            for (a, kid) in n.kids.iter().enumerate() {
                let mut next = vec![];
                self.own_next(kid, n.player, &mut next);
                for d in next {
                    debug_assert!(d > id);
                    for i in 0..w {
                        let sum = |b: usize| all.iter().map(|t| t.v[at[d].0 + b * w + i]).sum::<f64>();
                        let best = (0..self.nodes[d].acts.len()).map(|b| (b, sum(b))).max_by(|x, y| x.1.total_cmp(&y.1)).unwrap().0;
                        all.iter_mut().for_each(|t| t.v[at[id].0 + a * w + i] += t.v[at[d].0 + best * w + i]);
                    }
                }
            }
        }
    }

    /// The worth of every action at every decision of the street, when the others keep to their average play and the
    /// hand goes on as well as it can.
    pub fn worth(&self, bk: &Buckets, samples: usize, seed: u64) -> Vec<Worth> {
        self.worth_then(bk, samples, seed, Then::Best)
    }

    pub fn worth_then(&self, bk: &Buckets, samples: usize, seed: u64, then: Then) -> Vec<Worth> {
        const BATCHES: usize = 12;
        let m = self.still(then);
        // Every node has its own block of weights, as wide as its player's range.
        let mut at = vec![];
        let mut wide = 0;
        for n in &m.nodes {
            at.push((n.at, wide));
            wide += m.hands[n.player].len();
        }
        let size = m.nodes.iter().map(|n| n.at + n.acts.len() * m.hands[n.player].len()).max().unwrap_or(0);
        let mut all: Vec<Tally> = (0..BATCHES as u64)
            .into_par_iter()
            .map(|j| {
                let mut t = Tally { v: vec![0.0; size], w: vec![0.0; wide] };
                let mut rng = Rng::new(seed ^ (j + 1) << 40);
                for _ in 0..samples / BATCHES {
                    for p in m.actors() {
                        if let Some(r) = m.sample(bk, p, 1.0, false, &mut rng) {
                            m.tally(0, &r, &m.even(), &mut rng, &mut t, &at);
                        }
                    }
                }
                t
            })
            .collect();
        if then == Then::Best {
            m.carry(&mut all, &at, (0..m.nodes.len()).collect());
        }
        let states: HashMap<Vec<usize>, State> = m.states().into_iter().collect();
        let mut put = vec![0i32; m.nodes.len()];
        for (path, s) in &states {
            put[m.id(path)] = s.total[s.to_act as usize];
        }
        m.nodes
            .iter()
            .enumerate()
            .map(|(id, n)| {
                price(&all, at[id].0, at[id].1, n.acts.len(), m.hands[n.player].len(), put[id] as f64)
            })
            .collect()
    }
}

impl Multi {
    /// Where every decision sits in `nodes`, by the way to it.
    pub fn ids(&self) -> HashMap<Vec<usize>, usize> {
        self.states().into_iter().map(|(path, _)| (path.clone(), self.id(&path))).collect()
    }

    /// [`Multi::worth`] for a single decision: deals are followed along `path` only, so it costs far less.
    /// Stops early once `limit` is up, but never before every batch has a few deals.
    pub fn worth_at(&self, bk: &Buckets, path: &[usize], samples: usize, limit: Duration, seed: u64) -> Worth {
        const BATCHES: usize = 12;
        let t0 = Instant::now();
        let m = self.still(Then::Best);
        let id = m.id(path);
        let n = &m.nodes[id];
        let (p, na, w) = (n.player, n.acts.len(), m.hands[n.player].len());
        let put = m.states().into_iter().find(|x| x.0 == path).unwrap().1.total[p];
        // This decision, and those of the same player after it.
        let (mut ids, mut k) = (vec![id], 0);
        while k < ids.len() {
            m.nodes[ids[k]].kids.iter().for_each(|x| m.own_next(x, p, &mut ids));
            k += 1;
        }
        let mut at = vec![(0, 0); m.nodes.len()];
        let mut size = (0, 0);
        for &d in &ids {
            at[d] = size;
            size = (size.0 + m.nodes[d].acts.len() * w, size.1 + w);
        }
        let mut all: Vec<Tally> = (0..BATCHES).map(|_| Tally { v: vec![0.0; size.0], w: vec![0.0; size.1] }).collect();
        let mut rng = Rng::new(seed);
        for k in 0..samples.max(4 * BATCHES) {
            if k >= 4 * BATCHES && t0.elapsed() >= limit {
                break;
            }
            let Some(r) = m.sample(bk, p, 1.0, false, &mut rng) else { continue };
            let mut wt = m.even();
            let mut to = 0;
            for &i in path {
                let n = &m.nodes[to];
                if n.player != p {
                    let mut sig = [0.0; 16];
                    for d in 0..DEALS {
                        m.play(n, r.foe[d][n.player][0] as usize, false, &mut sig);
                        wt.deal[d] *= sig[i];
                    }
                }
                let Kid::Node(k) = n.kids[i] else { unreachable!() };
                to = k;
            }
            let total: f32 = wt.deal.iter().sum();
            if total <= 0.0 {
                continue;
            }
            // How rare the way here was must not decide how closely what follows is looked at.
            wt.least *= total;
            m.tally(id, &r, &wt, &mut rng, &mut all[k % BATCHES], &at);
        }
        m.carry(&mut all, &at, ids);
        price(&all, 0, 0, na, w, put as f64)
    }
}

/// Averages over all batches, and how far they scatter.
fn price(all: &[Tally], at: usize, wide: usize, na: usize, w: usize, put: f64) -> Worth {
    let batches = all.len();
    let mut out = Worth { ev: vec![f32::NAN; na * w], noise: vec![f32::INFINITY; na * w] };
    for i in 0..w {
        let wt: Vec<f64> = all.iter().map(|t| t.w[wide + i]).collect();
        let tot: f64 = wt.iter().sum();
        if tot <= 0.0 {
            continue;
        }
        let sum = |a: usize| all.iter().map(|t| t.v[at + a * w + i]).sum::<f64>();
        let ev: Vec<f64> = (0..na).map(|a| sum(a) / tot).collect();
        let best = (0..na).max_by(|&a, &b| ev[a].total_cmp(&ev[b])).unwrap();
        for a in 0..na {
            out.ev[a * w + i] = (ev[a] + put) as f32;
            // Error of a ratio of sums, from how the batches scatter about it. It takes a few to say anything.
            if wt.iter().filter(|&&x| x > 0.0).count() > batches / 2 {
                let gap = ev[a] - ev[best];
                let var: f64 = all.iter().zip(&wt).map(|(t, wt)| (t.v[at + a * w + i] - t.v[at + best * w + i] - gap * wt).powi(2)).sum();
                out.noise[a * w + i] = ((var * batches as f64 / (batches - 1) as f64).sqrt() / tot) as f32;
            }
        }
    }
    out
}
