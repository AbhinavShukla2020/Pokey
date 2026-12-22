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
            deals: 16,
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
                let (na, w) = (n.acts.len(), m.hands[n.player].len());
                let mut out = Worth { ev: vec![f32::NAN; na * w], noise: vec![f32::INFINITY; na * w] };
                for i in 0..w {
                    let wt: Vec<f64> = all.iter().map(|t| t.w[at[id] + i]).collect();
                    let tot: f64 = wt.iter().sum();
                    if tot <= 0.0 {
                        continue;
                    }
                    let sum = |a: usize| all.iter().map(|t| t.v[n.at + a * w + i]).sum::<f64>();
                    let ev: Vec<f64> = (0..na).map(|a| sum(a) / tot).collect();
                    let best = (0..na).max_by(|&a, &b| ev[a].total_cmp(&ev[b])).unwrap();
                    for a in 0..na {
                        out.ev[a * w + i] = (ev[a] + put[id] as f64) as f32;
                        // Error of a ratio of sums, from how the batches scatter about it. It takes a few to say anything.
                        if wt.iter().filter(|&&x| x > 0.0).count() > BATCHES / 2 {
                            let gap = ev[a] - ev[best];
                            let var: f64 = all.iter().zip(&wt).map(|(t, wt)| (t.v[n.at + a * w + i] - t.v[n.at + best * w + i] - gap * wt).powi(2)).sum();
                            out.noise[a * w + i] = ((var * BATCHES as f64 / (BATCHES - 1) as f64).sqrt() / tot) as f32;
                        }
                    }
                }
                out
            })
            .collect()
    }
}

impl Multi {
    /// Where every decision sits in `nodes`, by the way to it.
    pub fn ids(&self) -> HashMap<Vec<usize>, usize> {
        self.states().into_iter().map(|(path, _)| (path.clone(), self.id(&path))).collect()
    }
}
