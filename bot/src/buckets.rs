//! Card abstraction. Every (board, hole cards) pair is mapped to one of 200 buckets per street.
//!
//! * River: k-means on equity against 8 clusters of opponent hands (OCHS).
//! * Flop and turn: k-means on the distribution of final river hand strength, compared as CDFs
//!   (1-D earth mover's distance), so a flush draw and a medium pair with the same average equity
//!   land in different buckets.
//!
//! Boards are stored up to suit isomorphism. Tables take a few minutes to build once and are cached.

use crate::cards::*;
use crate::eval::{bit, eval};
use crate::rng::Rng;
use rayon::prelude::*;
use std::collections::HashMap;
use std::hash::{BuildHasherDefault, Hasher};
use std::io::{Read, Write};
use std::path::Path;

pub const K: usize = 200;
/// Preflop buckets are the 169 lossless classes.
pub const K_PRE: usize = 169;
const DEAD: u8 = 255;
/// A hand and a flop bucket that never meet: see [`Buckets::flop_pairs`].
pub const NO_PAIR: u16 = u16::MAX;

#[derive(Default)]
pub struct MulHash(u64);
impl Hasher for MulHash {
    fn finish(&self) -> u64 {
        self.0
    }
    fn write(&mut self, _: &[u8]) {
        unreachable!()
    }
    fn write_u64(&mut self, x: u64) {
        let h = x.wrapping_mul(0x9E3779B97F4A7C15);
        self.0 = h ^ (h >> 32);
    }
}
type BoardIds = HashMap<u64, u32, BuildHasherDefault<MulHash>>;

/// Canonical form of a board: suits relabelled so their rank masks are in descending order.
/// Returns the canonical key and the suit map (actual suit -> canonical suit).
#[inline]
pub fn canon(board: &[Card]) -> (u64, [u8; 4]) {
    let mut m = [0u16; 4];
    for &c in board {
        m[(c & 3) as usize] |= 1 << (c >> 2);
    }
    let mut ord = [0u8, 1, 2, 3];
    // Insertion sort; ties keep suit order, which is fine because tied suits are interchangeable.
    for i in 1..4 {
        let mut j = i;
        while j > 0 && m[ord[j] as usize] > m[ord[j - 1] as usize] {
            ord.swap(j, j - 1);
            j -= 1;
        }
    }
    let mut key = 0u64;
    let mut map = [0u8; 4];
    for (new, &old) in ord.iter().enumerate() {
        key |= (m[old as usize] as u64) << (16 * new);
        map[old as usize] = new as u8;
    }
    (key, map)
}

#[inline]
fn remap(c: Card, map: &[u8; 4]) -> Card {
    (c & !3) | map[(c & 3) as usize]
}

fn key_cards(key: u64) -> Vec<Card> {
    (0..52u8).filter(|&c| key & bit(c) != 0).collect()
}

/// All canonical boards of `k` cards.
fn boards(k: usize) -> Vec<u64> {
    fn rec(k: usize, lo: u8, cur: &mut Vec<Card>, out: &mut Vec<u64>) {
        if cur.len() == k {
            let (key, _) = canon(cur);
            if key == cur.iter().fold(0, |m, &c| m | bit(c)) {
                out.push(key);
            }
            return;
        }
        for c in lo..52 {
            cur.push(c);
            rec(k, c + 1, cur, out);
            cur.pop();
        }
    }
    let mut out = vec![];
    rec(k, 0, &mut vec![], &mut out);
    out
}

pub struct Buckets {
    ids: [BoardIds; 3],
    /// Per street: board id * 1326 + combo -> bucket.
    tab: [Vec<u8>; 3],
}

const CL: usize = 8;

/// [`preflop_percentiles`], computed once.
pub static PERCENTILE: std::sync::LazyLock<[f32; 169]> = std::sync::LazyLock::new(preflop_percentiles);

/// How often a loose player open-limps a hand, relative to a typical limp. Used to read limpers;
/// our own strategy never limps in, so it says nothing about them.
pub fn limper(class: usize) -> f32 {
    let p = PERCENTILE[class];
    if p < 0.35 { 0.0 } else if p < 0.94 { 1.0 } else { 0.33 }
}

/// Of the hands that such a player limps, the share ranked below this one.
pub static LIMPS_BELOW: std::sync::LazyLock<[f32; 169]> = std::sync::LazyLock::new(|| {
    let w = |c: usize| class_combos(c) as f32 * limper(c);
    let all: f32 = (0..169).map(w).sum();
    std::array::from_fn(|c| (0..169).filter(|&x| PERCENTILE[x] < PERCENTILE[c]).map(w).sum::<f32>() / all)
});
/// Most people who limp let go of only about this share, the weakest, when somebody raises.
pub const LIMP_FOLDS: f32 = 0.3;

/// Share of all hands ranked below each of the 169 classes, by equity against a random hand.
pub fn preflop_percentiles() -> [f32; 169] {
    let eq: Vec<f32> = (0..169usize)
        .into_par_iter()
        .map(|cl| {
            let i = (0..NC).find(|&i| CLASS[i] as usize == cl).unwrap();
            let (a, b) = COMBOS[i];
            let mut deck: Vec<u8> = (0..52).filter(|&c| c != a && c != b).collect();
            let mut r = Rng::new(cl as u64 + 99);
            let mut w = 0u32;
            for _ in 0..20_000 {
                r.partial_shuffle(&mut deck, 7);
                let bd = deck[..5].iter().fold(0, |m, &c| m | bit(c));
                let x = eval(bd | bit(a) | bit(b));
                let y = eval(bd | bit(deck[5]) | bit(deck[6]));
                w += if x > y { 2 } else { (x == y) as u32 };
            }
            w as f32
        })
        .collect();
    let mut order: Vec<usize> = (0..169).collect();
    order.sort_by(|&a, &b| eq[a].total_cmp(&eq[b]));
    let mut out = [0.0; 169];
    let mut n = 0;
    for c in order {
        out[c] = n as f32 / NC as f32;
        n += class_combos(c);
    }
    out
}

/// Equity-ordered split of the 169 classes into 8 opponent clusters of similar size.
fn opponent_clusters() -> [u8; NC] {
    let cl = preflop_percentiles().map(|p| (p * CL as f32) as u8);
    let mut out = [0; NC];
    (0..NC).for_each(|i| out[i] = cl[CLASS[i] as usize]);
    out
}

/// For every hand on a river board: equity against each cluster, plus overall equity last.
fn river_features(board: u64, cluster: &[u8; NC], out: &mut [[f32; CL + 1]]) {
    let mut h: Vec<(u32, u16)> = Vec::with_capacity(1081);
    for (i, &(a, b)) in COMBOS.iter().enumerate() {
        let m = bit(a) | bit(b);
        if board & m == 0 {
            h.push((eval(board | m), i as u16));
        } else {
            out[i][CL] = -1.0;
        }
    }
    h.sort_unstable();
    // Counts of hands seen so far, by cluster, in total and by card.
    let mut tot = [0f32; CL];
    let mut by = [[0f32; CL]; 52];
    for x in &h {
        let k = cluster[x.1 as usize] as usize;
        let (a, b) = COMBOS[x.1 as usize];
        tot[k] += 1.0;
        by[a as usize][k] += 1.0;
        by[b as usize][k] += 1.0;
    }
    let mut lt = [0f32; CL];
    let mut lby = [[0f32; CL]; 52];
    let mut i = 0;
    while i < h.len() {
        let mut j = i;
        let (lt0, first) = (lt, i);
        while j < h.len() && h[j].0 == h[i].0 {
            let (a, b) = COMBOS[h[j].1 as usize];
            // Wins: strictly weaker hands that share no card with us.
            for k in 0..CL {
                out[h[j].1 as usize][k] = lt0[k] - lby[a as usize][k] - lby[b as usize][k];
            }
            j += 1;
        }
        for x in &h[first..j] {
            let k = cluster[x.1 as usize] as usize;
            let (a, b) = COMBOS[x.1 as usize];
            lt[k] += 1.0;
            lby[a as usize][k] += 1.0;
            lby[b as usize][k] += 1.0;
        }
        for x in &h[first..j] {
            let ci = x.1 as usize;
            let own = cluster[ci] as usize;
            let (a, b) = COMBOS[ci];
            let (mut w, mut t) = (0.0, 0.0);
            for k in 0..CL {
                // Our own combo is in both card tallies, so add it back once.
                let me = (k == own) as u32 as f32;
                let win = out[ci][k];
                let le = lt[k] - lby[a as usize][k] - lby[b as usize][k] + me;
                let all = tot[k] - by[a as usize][k] - by[b as usize][k] + me;
                let v = 0.5 * (win + le);
                w += v;
                t += all;
                out[ci][k] = if all > 0.0 { v / all } else { 0.5 };
            }
            out[ci][CL] = w / t;
        }
        i = j;
    }
}

/// Lloyd's k-means with k-means++ seeding. Centres come back ordered by `rank_of`.
fn kmeans<const D: usize>(pts: &[[f32; D]], rank_of: impl Fn(&[f32; D]) -> f32, seed: u64) -> Vec<[f32; D]> {
    let mut r = Rng::new(seed);
    let mut cen = vec![pts[r.below(pts.len())]];
    let mut d2 = vec![f32::MAX; pts.len()];
    while cen.len() < K {
        let c = *cen.last().unwrap();
        d2.par_iter_mut().zip(pts).for_each(|(d, p)| *d = d.min(dist(p, &c)));
        let sum: f64 = d2.iter().map(|&x| x as f64).sum();
        let mut x = r.f32() as f64 * sum;
        let i = d2.iter().position(|&d| {
            x -= d as f64;
            x <= 0.0
        });
        cen.push(pts[i.unwrap_or(0)]);
    }
    for _ in 0..25 {
        let (sum, cnt) = pts
            .par_chunks(4096)
            .map(|ch| {
                let mut s = vec![[0f64; D]; K];
                let mut n = vec![0u32; K];
                for p in ch {
                    let k = nearest(p, &cen);
                    n[k] += 1;
                    (0..D).for_each(|d| s[k][d] += p[d] as f64);
                }
                (s, n)
            })
            .reduce(
                || (vec![[0f64; D]; K], vec![0; K]),
                |mut a, b| {
                    for k in 0..K {
                        a.1[k] += b.1[k];
                        (0..D).for_each(|d| a.0[k][d] += b.0[k][d]);
                    }
                    a
                },
            );
        for k in 0..K {
            if cnt[k] > 0 {
                (0..D).for_each(|d| cen[k][d] = (sum[k][d] / cnt[k] as f64) as f32);
            } else {
                cen[k] = pts[r.below(pts.len())];
            }
        }
    }
    cen.sort_by(|a, b| rank_of(a).total_cmp(&rank_of(b)));
    cen
}

#[inline]
fn dist<const D: usize>(a: &[f32; D], b: &[f32; D]) -> f32 {
    let mut s = 0.0;
    for i in 0..D {
        s += (a[i] - b[i]) * (a[i] - b[i]);
    }
    s
}

#[inline]
fn nearest<const D: usize>(p: &[f32; D], cen: &[[f32; D]]) -> usize {
    let mut best = (f32::MAX, 0);
    for (k, c) in cen.iter().enumerate() {
        let d = dist(p, c);
        if d < best.0 {
            best = (d, k);
        }
    }
    best.1
}

const BINS: usize = 16;

/// CDF of final hand strength over all runouts, for every hand on a flop or turn board.
fn runout_cdf(board: u64, ids: &BoardIds, hs: &[u8]) -> Vec<Option<[f32; BINS]>> {
    let bc = key_cards(board);
    let mut hist = vec![[0u16; BINS]; NC];
    let mut one = |extra: &[Card]| {
        let mut b = bc.clone();
        b.extend_from_slice(extra);
        let (key, map) = canon(&b);
        let row = &hs[ids[&key] as usize * NC..][..NC];
        for (i, &(x, y)) in COMBOS.iter().enumerate() {
            let v = row[combo(remap(x, &map), remap(y, &map))];
            if v != DEAD {
                hist[i][v as usize * BINS / 201] += 1;
            }
        }
    };
    let deck: Vec<Card> = (0..52).filter(|&c| board & bit(c) == 0).collect();
    for (i, &t) in deck.iter().enumerate() {
        if bc.len() == 4 {
            one(&[t]);
        } else {
            deck[..i].iter().for_each(|&r| one(&[t, r]));
        }
    }
    (0..NC)
        .map(|i| {
            let (a, b) = COMBOS[i];
            if board & (bit(a) | bit(b)) != 0 {
                return None;
            }
            let n: u32 = hist[i].iter().map(|&x| x as u32).sum();
            let mut acc = 0;
            Some(std::array::from_fn(|k| {
                acc += hist[i][k] as u32;
                acc as f32 / n as f32
            }))
        })
        .collect()
}

fn head(f: &[f32; CL + 1]) -> [f32; CL] {
    std::array::from_fn(|k| f[k])
}

/// Middles of the river buckets, from the hands of a sample of boards.
fn river_centres(b5: &[u64], cluster: &[u8; NC]) -> Vec<[f32; CL]> {
    let sample: Vec<[f32; CL]> = (0..1500usize)
        .into_par_iter()
        .flat_map_iter(|i| {
            let mut r = Rng::new(i as u64);
            let mut f = vec![[0.0; CL + 1]; NC];
            river_features(b5[r.below(b5.len())], cluster, &mut f);
            let ok: Vec<_> = f.iter().filter(|x| x[CL] >= 0.0).map(head).collect();
            (0..100).map(|_| ok[r.below(ok.len())]).collect::<Vec<_>>()
        })
        .collect();
    kmeans(&sample, |c| c.iter().sum(), 1)
}
/// The same, worked out beforehand (f32, little-endian), for devices that cannot hold the whole tables.
const CENTRES: &[u8] = include_bytes!("river-centres.bin");

impl Buckets {
    /// The rows needed to solve one turn or river, worked out on the spot: about 60 kB instead of 200 MB.
    pub fn near(board: &[Card]) -> Buckets {
        assert!((4..=5).contains(&board.len()), "turn or river only");
        let mut out = Buckets { ids: Default::default(), tab: Default::default() };
        if board.len() == 5 {
            return out;
        }
        let x: Vec<f32> = CENTRES.chunks_exact(4).map(|b| f32::from_le_bytes([b[0], b[1], b[2], b[3]])).collect();
        let cen: Vec<[f32; CL]> = x.chunks_exact(CL).map(|c| std::array::from_fn(|k| c[k])).collect();
        let cl = PERCENTILE.map(|p| (p * CL as f32) as u8);
        let cluster: [u8; NC] = std::array::from_fn(|i| cl[CLASS[i] as usize]);
        let mut f = vec![[0.0; CL + 1]; NC];
        for c in (0..52u8).filter(|c| !board.contains(c)) {
            let (key, _) = canon(&[board, &[c]].concat());
            let id = out.ids[2].len() as u32;
            if out.ids[2].contains_key(&key) {
                continue;
            }
            out.ids[2].insert(key, id);
            river_features(key, &cluster, &mut f);
            out.tab[2].extend(f.iter().map(|f| if f[CL] >= 0.0 { nearest(&head(f), &cen) as u8 } else { DEAD }));
        }
        out
    }

    pub fn load_or_build(dir: &Path) -> Buckets {
        let f = dir.join("buckets-v1.bin");
        if let Some(b) = Self::load(&f) {
            return b;
        }
        eprintln!("building card buckets (once, takes a few minutes)...");
        let b = Self::build();
        // Write then rename, so an interrupted run never leaves a truncated cache.
        let tmp = dir.join(format!("buckets.{}.tmp", std::process::id()));
        let save = || -> std::io::Result<()> {
            std::fs::create_dir_all(dir)?;
            let mut w = std::fs::File::create(&tmp)?;
            for t in &b.tab {
                w.write_all(t)?;
            }
            std::fs::rename(&tmp, &f)
        };
        if let Err(e) = save() {
            eprintln!("warning: could not cache buckets: {e}");
        }
        b
    }

    fn board_ids() -> [(Vec<u64>, BoardIds); 3] {
        [3, 4, 5].map(|k| {
            let b = boards(k);
            let ids = b.iter().enumerate().map(|(i, &k)| (k, i as u32)).collect();
            (b, ids)
        })
    }

    fn load(f: &Path) -> Option<Buckets> {
        let mut file = std::fs::File::open(f).ok()?;
        let b = Self::board_ids();
        let want: usize = b.iter().map(|x| x.0.len() * NC).sum();
        if file.metadata().ok()?.len() != want as u64 {
            return None;
        }
        let mut tab = [vec![], vec![], vec![]];
        for s in 0..3 {
            tab[s] = vec![0; b[s].0.len() * NC];
            file.read_exact(&mut tab[s]).ok()?;
        }
        Some(Buckets { ids: b.map(|x| x.1), tab })
    }

    fn build() -> Buckets {
        let t0 = std::time::Instant::now();
        let [(b3, i3), (b4, i4), (b5, i5)] = Self::board_ids();
        eprintln!("  boards: {} flops, {} turns, {} rivers", b3.len(), b4.len(), b5.len());
        let cluster = opponent_clusters();

        // River: cluster a sample, then assign everything. Overall strength is kept for the turn/flop.
        let cen = river_centres(&b5, &cluster);
        let mut river = vec![DEAD; b5.len() * NC];
        let mut hs = vec![DEAD; b5.len() * NC];
        river.par_chunks_mut(NC).zip(hs.par_chunks_mut(NC)).zip(&b5).for_each_init(
            || vec![[0.0; CL + 1]; NC],
            |f, ((rv, h), &b)| {
                river_features(b, &cluster, f);
                for i in 0..NC {
                    if f[i][CL] >= 0.0 {
                        rv[i] = nearest(&head(&f[i]), &cen) as u8;
                        h[i] = (f[i][CL] * 200.0).round() as u8;
                    }
                }
            },
        );
        eprintln!("  river done {:.0?}", t0.elapsed());

        let street = |bs: &[u64], every: usize, seed: u64| {
            let mean = |c: &[f32; BINS]| -c.iter().sum::<f32>();
            let sample: Vec<[f32; BINS]> = (0..bs.len() / every)
                .into_par_iter()
                .flat_map_iter(|i| {
                    let mut r = Rng::new(i as u64 + 7);
                    let ok: Vec<_> = runout_cdf(bs[i * every], &i5, &hs).into_iter().flatten().collect();
                    (0..200).map(|_| ok[r.below(ok.len())]).collect::<Vec<_>>()
                })
                .collect();
            let cen = kmeans(&sample, mean, seed);
            let mut out = vec![DEAD; bs.len() * NC];
            out.par_chunks_mut(NC).zip(bs).for_each(|(o, &b)| {
                for (i, c) in runout_cdf(b, &i5, &hs).iter().enumerate() {
                    if let Some(c) = c {
                        o[i] = nearest(c, &cen) as u8;
                    }
                }
            });
            out
        };
        let turn = street(&b4, 16, 2);
        eprintln!("  turn done {:.0?}", t0.elapsed());
        let flop = street(&b3, 3, 3);
        eprintln!("  flop done {:.0?}", t0.elapsed());
        Buckets { ids: [i3, i4, i5], tab: [flop, turn, river] }
    }

    /// Canonical table row for a board of 3, 4 or 5 cards; feed it to [`Row::get`].
    #[inline]
    pub fn row(&self, board: &[Card]) -> Row<'_> {
        let s = board.len() - 3;
        let (key, map) = canon(board);
        Row { tab: &self.tab[s][self.ids[s][&key] as usize * NC..][..NC], map }
    }

    /// Every hand before the flop beside every flop bucket it can come to lie in: a number for each such
    /// pair, by `class * K + bucket`, or [`NO_PAIR`], and how many there are.
    pub fn flop_pairs(&self) -> (Vec<u16>, usize) {
        let mut at = vec![NO_PAIR; K_PRE * K];
        for row in self.tab[0].chunks(NC) {
            for (c, &b) in row.iter().enumerate().filter(|x| *x.1 != DEAD) {
                at[CLASS[c] as usize * K + b as usize] = 0;
            }
        }
        let mut n = 0;
        for x in at.iter_mut().filter(|x| **x == 0) {
            *x = n;
            n += 1;
        }
        (at, n as usize)
    }

    /// Bucket on the street implied by the board length (0 cards = preflop class).
    pub fn get(&self, board: &[Card], a: Card, b: Card) -> usize {
        if board.is_empty() { CLASS[combo(a, b)] as usize } else { self.row(board).get(a, b) }
    }
}

pub struct Row<'a> {
    tab: &'a [u8],
    map: [u8; 4],
}

impl Row<'_> {
    #[inline]
    pub fn get(&self, a: Card, b: Card) -> usize {
        self.tab[combo(remap(a, &self.map), remap(b, &self.map))] as usize
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn board_counts() {
        assert_eq!(boards(3).len(), 1755);
        assert_eq!(boards(4).len(), 16432);
    }
    /// Run with WRITE=1 after changing how rivers are grouped.
    #[test]
    fn river_centres_are_the_stored_ones() {
        let c: Vec<u8> = river_centres(&boards(5), &opponent_clusters()).iter().flatten().flat_map(|x| x.to_le_bytes()).collect();
        if std::env::var("WRITE").is_ok() {
            std::fs::write(concat!(env!("CARGO_MANIFEST_DIR"), "/src/river-centres.bin"), &c).unwrap();
        }
        assert!(c == CENTRES);
    }
    #[test]
    fn rows_worked_out_on_the_spot_are_those_of_the_tables() {
        let Some(all) = Buckets::load(&Path::new(env!("CARGO_MANIFEST_DIR")).join("data/cache/buckets-v1.bin")) else { return };
        for t in ["Qh8h4c2s", "9s9d5hKc", "AcKcQcJc", "7d7h2d2h"] {
            let t = parse_cards(t).unwrap();
            let few = Buckets::near(&t);
            for c in (0..52u8).filter(|c| !t.contains(c)) {
                let b = [&t[..], &[c]].concat();
                let (x, y) = (all.row(&b), few.row(&b));
                assert!(COMBOS.iter().all(|&(a, d)| x.get(a, d) == y.get(a, d)));
            }
        }
    }
    #[test]
    fn river_equity_matches_brute_force() {
        let bd = parse_cards("AhKd7c7s2h").unwrap();
        let (key, _) = canon(&bd);
        let mut cl = [0u8; NC];
        (0..NC).for_each(|i| cl[i] = (i % CL) as u8);
        let mut f = vec![[0.0; CL + 1]; NC];
        river_features(key, &cl, &mut f);
        for i in (0..NC).step_by(37).filter(|&i| f[i][CL] >= 0.0) {
            let (a, b) = COMBOS[i];
            let me = bit(a) | bit(b);
            let x = eval(key | me);
            let mut wt = [[0.0f32; 2]; CL + 1];
            for j in 0..NC {
                let m = bit(COMBOS[j].0) | bit(COMBOS[j].1);
                if m & (key | me) == 0 {
                    let y = eval(key | m);
                    let v = if x > y { 1.0 } else if x == y { 0.5 } else { 0.0 };
                    for k in [cl[j] as usize, CL] {
                        wt[k][0] += v;
                        wt[k][1] += 1.0;
                    }
                }
            }
            for k in 0..=CL {
                assert!((wt[k][0] / wt[k][1] - f[i][k]).abs() < 1e-4);
            }
        }
    }
}
