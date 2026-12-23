// Added to a copy of bot/src/multi.rs by build.rs: what every action is worth to every hand.

/// Per action, then hand: chips won from this decision on (money already in is gone), and how far the
/// figure may be off by chance, as one standard error of its distance to the hand's best action.
pub struct Worth {
    pub ev: Vec<f32>,
    pub noise: Vec<f32>,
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
    fn still(&self) -> Multi {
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
            later: self.later.iter().map(|m| RwLock::new(m.read().unwrap().iter().map(|(k, b)| (*k, Arc::new(b.settled()))).collect())).collect(),
            held: AtomicUsize::new(0),
            sharpen: Default::default(),
            iter: AtomicU32::new(0),
            hold: false,
            plain: true,
            met: Default::default(),
        }
    }

    /// Like `walk`, but writes down what each action earns.
    fn tally(&self, id: usize, r: &Run, wt: &Weights, rng: &mut Rng, t: &mut Tally, at: &[usize]) -> Vec<f32> {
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
            out[j] = (0..na).map(|a| sig[a] * vals[a][j]).sum();
            t.w[at[id] + row] += seen[j] as f64;
            (0..na).for_each(|a| t.v[n.at + a * w + row] += vals[a][j] as f64);
        }
        out
    }

    /// The worth of every action at every decision of the street, when everybody keeps to their average play.
    pub fn worth(&self, bk: &Buckets, samples: usize, seed: u64) -> Vec<Worth> {
        const BATCHES: usize = 12;
        let m = self.still();
        // Every node has its own block of weights, as wide as its player's range.
        let mut at = vec![];
        let mut wide = 0;
        for n in &m.nodes {
            at.push(wide);
            wide += m.hands[n.player].len();
        }
        let size = m.nodes.iter().map(|n| n.at + n.acts.len() * m.hands[n.player].len()).max().unwrap_or(0);
        let all: Vec<Tally> = (0..BATCHES as u64)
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
        let states: HashMap<Vec<usize>, State> = m.states().into_iter().collect();
        let mut put = vec![0i32; m.nodes.len()];
        for (path, s) in &states {
            put[m.id(path)] = s.total[s.to_act as usize];
        }
        m.nodes
            .iter()
            .enumerate()
            .map(|(id, n)| {
                price(&all, n.at, at[id], n.acts.len(), m.hands[n.player].len(), put[id] as f64)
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
        let m = self.still();
        let id = m.id(path);
        let n = &m.nodes[id];
        let (p, na, w) = (n.player, n.acts.len(), m.hands[n.player].len());
        let put = m.states().into_iter().find(|x| x.0 == path).unwrap().1.total[p];
        let mut all: Vec<Tally> = (0..BATCHES).map(|_| Tally { v: vec![0.0; na * w], w: vec![0.0; w] }).collect();
        let mut rng = Rng::new(seed);
        for k in 0..samples.max(4 * BATCHES) {
            if k >= 4 * BATCHES && t0.elapsed() >= limit {
                break;
            }
            let Some(r) = m.sample(bk, p, 1.0, false, &mut rng) else { continue };
            let mut wt = m.even();
            let mut at = 0;
            for &i in path {
                let n = &m.nodes[at];
                if n.player != p {
                    let mut sig = [0.0; 16];
                    for d in 0..DEALS {
                        m.play(n, r.foe[d][n.player][0] as usize, false, &mut sig);
                        wt.deal[d] *= sig[i];
                    }
                }
                let Kid::Node(k) = n.kids[i] else { unreachable!() };
                at = k;
            }
            let total: f32 = wt.deal.iter().sum();
            if total <= 0.0 {
                continue;
            }
            // How rare the way here was must not decide how closely what follows is looked at.
            wt.least *= total;
            let t = &mut all[k % BATCHES];
            for (j, x) in r.flat(&wt, 1.0).iter().enumerate() {
                t.w[r.rows[0][j] as usize] += *x as f64;
            }
            for (a, kid) in n.kids.iter().enumerate() {
                let v = match kid {
                    Kid::Node(k) => m.walk(*k, &r, &wt, &[], &mut rng),
                    Kid::Leave(s) => m.leave(s, &r, &wt, &[], &mut rng),
                };
                v.iter().enumerate().for_each(|(j, x)| t.v[a * w + r.rows[0][j] as usize] += *x as f64);
            }
        }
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
