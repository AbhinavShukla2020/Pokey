use crate::{showdown::*, *};
use pokey_bot::{cards::*, eval::*, game::*, rng::Rng, solver};
use std::time::Duration;

fn random_range(r: &mut Rng, pool: &[Card], k: usize) -> Range {
    let mut v = vec![0.0; NC];
    for _ in 0..k {
        let a = pool[r.below(pool.len())];
        let b = pool[r.below(pool.len())];
        if a != b {
            v[combo(a, b)] = 0.05 + r.f32();
        }
    }
    v
}

fn legal(s: &State, r: &mut Rng) -> Vec<Action> {
    let mut v = if s.to_call() > 0 { vec![Action::Fold, Action::Call] } else { vec![Action::Call] };
    if s.can_raise() && s.raises < 2 {
        let x = s.min_to() + r.below(1 + (s.max_to() - s.min_to()) as usize) as i32;
        v.push(Action::RaiseTo(x));
    }
    v
}

/// A pot at the start of `street` with random stacks, rake and folds.
fn random_pot(r: &mut Rng, n: usize, street: u8) -> State {
    loop {
        let stacks: Vec<i32> = (0..n).map(|_| 300 + r.below(3000) as i32).collect();
        let mut s = State::new(&stacks);
        while !s.done && s.street < street {
            s.apply(if s.street == 0 && s.raises == 0 { s.legalize(Action::RaiseTo(250)) } else if r.below(12) == 0 { s.legalize(Action::Fold) } else { Action::Call });
        }
        if !s.done && s.live() >= 3 {
            return s;
        }
    }
}

/// Everything below goes through single deals and the game rules only.
struct Brute<'a> {
    x: &'a Exact,
    play: &'a dyn Play,
    p: usize,
    rake: Rake,
}
/// Hand index by seat, river (index into `runs`), weight.
type Deal = ([usize; MAXP], usize, f64);

impl Brute<'_> {
    fn deals(&self, i: usize) -> Vec<Deal> {
        let x = self.x;
        let mut v: Vec<(Deal, u64)> = vec![(([0; MAXP], 0, 1.0), x.hands[self.p].bits[i] | mask(&x.board))];
        v[0].0 .0[self.p] = i;
        for &q in x.seats.iter().filter(|&&q| q != self.p) {
            let h = &x.hands[q];
            v = v
                .iter()
                .flat_map(|(d, used)| {
                    (0..h.w.len()).filter(|&j| h.bits[j] & used == 0).map(|j| {
                        let mut e = *d;
                        e.0[q] = j;
                        e.2 *= h.w[j];
                        (e, used | h.bits[j])
                    }).collect::<Vec<_>>()
                })
                .collect();
        }
        if x.board.len() == 5 {
            return v.into_iter().map(|d| d.0).collect();
        }
        v.iter()
            .flat_map(|(d, used)| {
                let free: Vec<usize> = (0..x.runs.len()).filter(|&r| used & bit(x.runs[r].card.unwrap()) == 0).collect();
                free.iter().map(|&r| (d.0, r, d.2 / free.len() as f64)).collect::<Vec<_>>()
            })
            .collect()
    }

    /// Value of our hand `i` summed over the deals; the best action is chosen knowing only our hand and the board.
    fn value(&self, id: usize, run: usize, i: usize, deals: &[Deal], best: bool) -> f64 {
        let x = self.x;
        match &x.nodes[id].kind {
            Kind::Deal { next } => (0..x.runs.len())
                .map(|r| self.value(*next, r, i, &deals.iter().filter(|d| d.1 == r).copied().collect::<Vec<_>>(), best))
                .sum(),
            Kind::End(_) => deals
                .iter()
                .map(|d| {
                    let s = &x.nodes[id].state;
                    let mut full = mask(&x.board);
                    if let Some(c) = x.runs[d.1].card {
                        full |= bit(c);
                    }
                    let st: [u32; MAXP] = std::array::from_fn(|q| if x.seats.contains(&q) { eval(full | x.hands[q].bits[d.0[q]]) } else { 0 });
                    d.2 * s.payoffs(&st, self.rake)[self.p] as f64
                })
                .sum(),
            Kind::Act { player, kids, .. } => {
                let w = x.hands[*player].w.len();
                let mut sig = vec![0.0; w * kids.len()];
                self.play.play(x, id, run, &mut sig);
                let v = kids.iter().enumerate().map(|(a, &k)| {
                    if *player == self.p {
                        let v = self.value(k, run, i, deals, best);
                        return if best { v } else { v * sig[a * w + i] };
                    }
                    let d: Vec<Deal> = deals.iter().map(|d| (d.0, d.1, d.2 * sig[a * w + d.0[*player]])).collect();
                    self.value(k, run, i, &d, best)
                });
                if best && *player == self.p { v.fold(f64::MIN, f64::max) } else { v.sum() }
            }
        }
    }

    fn ev(&self, best: bool) -> f64 {
        let (mut v, mut m) = (0.0, 0.0);
        for (i, w) in self.x.hands[self.p].w.iter().enumerate() {
            let d = self.deals(i);
            m += w * d.iter().map(|d| d.2).sum::<f64>();
            v += w * self.value(0, if self.x.board.len() == 5 { 0 } else { OPEN }, i, &d, best);
        }
        v / m
    }
}

/// Any fixed strategy, made up from the position in the tree.
struct Noise;
impl Play for Noise {
    fn play(&self, x: &Exact, id: usize, run: usize, out: &mut [f64]) {
        let Kind::Act { player, acts, .. } = &x.nodes[id].kind else { panic!() };
        let w = x.hands[*player].w.len();
        for i in 0..w {
            let mut r = Rng::new((id * 7919 + run.wrapping_add(1) * 104729 + i * 31 + 1) as u64);
            let mut v: Vec<f64> = acts.iter().map(|_| r.f32() as f64).collect();
            // Some hands never take some actions.
            v[0] *= (r.below(4) > 0) as u8 as f64;
            let sum: f64 = v.iter().sum();
            v.iter().enumerate().for_each(|(a, y)| out[a * w + i] = y / sum);
        }
    }
}

fn against_brute(n: usize, street: u8, spots: usize, hands: usize, seed: u64) {
    let mut r = Rng::new(seed);
    let (mut side, mut folded) = (0, 0);
    for k in 0..spots {
        let s = random_pot(&mut r, n, street);
        let mut deck: Vec<u8> = (0..52).collect();
        r.partial_shuffle(&mut deck, 30);
        let board = deck[..street as usize + 2].to_vec();
        // Hands from few cards, so that clashes, ties and identical hands are common.
        let pool = &deck[5..5 + 9 + k % 8];
        let ranges: Vec<Range> = (0..n).map(|_| random_range(&mut r, pool, hands)).collect();
        let rake = if k % 2 == 0 { Rake::MICRO } else { Rake::NONE };
        let mr = std::cell::RefCell::new(Rng::new(k as u64 + 1));
        let menu = |s: &State| legal(s, &mut mr.borrow_mut());
        let x = Exact::new(s, &board, &ranges, rake, &|s, _| menu(s), &menu);
        if x.seats.iter().any(|&p| Brute { x: &x, play: &Noise, p, rake }.deals(0).is_empty()) {
            continue;
        }
        side += x.nodes.iter().any(|n| matches!(n.kind, Kind::End(_)) && x.seats.iter().filter(|&&q| n.state.is_live(q)).map(|&q| n.state.total[q]).collect::<std::collections::HashSet<_>>().len() > 1) as usize;
        folded += (s.live() < n as u32) as usize;
        for &p in &x.seats {
            let b = Brute { x: &x, play: &Noise, p, rake };
            for best in [false, true] {
                let (a, b) = (x.ev(p, &Noise, [best; 2]), b.ev(best));
                assert!((a - b).abs() < 1e-3 * (1.0 + b.abs()).min(10.0), "spot {k} player {p} best {best}: {a} against {b}");
            }
        }
    }
    println!("{spots} spots, {side} with side pots, {folded} with players folded before");
    assert!(side > spots / 4);
}

#[test]
fn river_values_and_best_responses_match_every_deal() {
    against_brute(3, 3, 60, 14, 1);
}
#[test]
fn turn_values_and_best_responses_match_every_deal() {
    against_brute(3, 2, 10, 6, 2);
}
#[test]
fn four_players_match_every_deal() {
    against_brute(4, 3, 15, 6, 3);
}

/// The card removal formula against going through all pairs, for full ranges.
#[test]
fn full_range_showdown() {
    let mut r = Rng::new(9);
    let mut s = State::new(&[4000, 1500, 3000]);
    s.apply(Action::RaiseTo(500));
    (0..8).for_each(|_| s.apply(Action::Call));
    let board = parse_cards("Ks9h9d3cTs").unwrap();
    let ranges: Vec<Range> = (0..3).map(|_| (0..NC).map(|_| r.f32()).collect()).collect();
    let menu = |s: &State| if s.to_call() > 0 { vec![Action::Fold, Action::Call] } else { vec![Action::RaiseTo(s.max_to())] };
    let x = Exact::new(s, &board, &ranges, Rake::MICRO, &|s, _| menu(s), &menu);
    for n in &x.nodes {
        let Kind::End(pay) = &n.kind else { continue };
        for p in 0..3 {
            let foes: Vec<_> = (0..3).filter(|&q| q != p).map(|q| (q, &x.hands[q], &x.hands[q].w[..])).collect();
            let fast = values(&x.hands[p], p, &foes, &pay[p], Some(&x.runs[0].ranks));
            for i in (0..x.hands[p].w.len()).step_by(271) {
                let one = Hands { combo: vec![0], cards: vec![x.hands[p].cards[i]], bits: vec![x.hands[p].bits[i]], w: vec![1.0] };
                let mut of = x.runs[0].ranks.of.clone();
                of[p] = vec![of[p][i]];
                let slow = enumerate(&one, p, &foes, &pay[p], Some(&Ranks { order: vec![], of }))[0];
                assert!((fast[i] - slow).abs() < 1e-7 * slow.abs().max(1e6), "{} against {slow}", fast[i]);
            }
        }
    }
}

/// With two players the answer is known: the exact two-player solver must agree.
#[test]
fn two_players_match_the_heads_up_solver() {
    let mut s = State::new(&[3000; 2]);
    s.apply(Action::RaiseTo(600));
    (0..5).for_each(|_| s.apply(Action::Call));
    assert_eq!(s.street, 3);
    let board = parse_cards("Ks9h5d3cTs").unwrap();
    let ranges = ["22-JJ,A2s-AQs,K8s+,Q9s+,J8s+,T8s+,97s+,86s+,A9o-AQo,KTo+", "55+,A2s+,K7s+,Q8s+,J8s+,98s,A7o+,K9o+,QTo+"].map(|r| parse_range(r).unwrap());
    let spot = solver::Spot { board: board.clone(), pot: 1200, stacks: [2400; 2], bets: [0; 2], to_act: 0, raises: 0, ranges: ranges.clone(), rake: Rake::MICRO };
    let sz = solver::Sizes { bet: [vec![0.33, 0.75], vec![0.5], vec![0.75]], raise: [vec![0.75], vec![0.75], vec![0.75]], allin_spr: 1.5, max_raises: 2 };
    let mut y = solver::Solver::new(spot, &sz, &[]).unwrap();
    y.solve(3000, Duration::from_secs(60), 0.0003);
    let menu = |path: &[usize]| {
        let mut n = &y.root;
        for &i in path {
            let solver::Kid::Node(k) = &n.kids[i] else { panic!() };
            n = k;
        }
        n.acts.iter().map(|a| match *a { solver::Act::Fold => Action::Fold, solver::Act::Call => Action::Call, solver::Act::To(x) => Action::RaiseTo(x) }).collect()
    };
    let mut x = Exact::new(s, &board, &ranges, Rake::MICRO, &|_, p| menu(p), &later_menu);
    let left = x.solve(2000, Duration::from_secs(60), 0.6);
    for p in 0..2 {
        let (a, b) = (x.ev(p, &Solved, [false; 2]), y.ev(p) as f64);
        println!("player {p}: {a:.2} here, {b:.2} there, {left:.2} left");
        // One counts from the start of the hand, the other from the pot on the table.
        assert!((a - b).abs() < 2.5 || (a + 600.0 - b).abs() < 2.5, "player {p}: {a} against {b}");
    }
}

/// Three-way play settles down, and nobody can gain from there.
#[test]
fn three_way_river_settles() {
    let mut s = State::new(&[3000, 1200, 3000]);
    s.apply(Action::RaiseTo(500));
    (0..8).for_each(|_| s.apply(Action::Call));
    let r = parse_range("22+,A2s+,KTs+,QTs+,JTs,T9s,ATo+,KQo").unwrap();
    let menu = |s: &State| {
        let m = pokey_bot::abstraction::menu(s);
        m.act[..m.n].to_vec()
    };
    let mut x = Exact::new(s, &parse_cards("Ks9h5d3cTs").unwrap(), &[r.clone(), r.clone(), r], Rake::MICRO, &|s, _| menu(s), &menu);
    let left = x.solve(1500, Duration::from_secs(60), 1.5);
    println!("{} iterations, {left:.2} chips of 1500 left", x.iter);
    assert!(left < 4.0);
}

fn buckets() -> pokey_bot::buckets::Buckets {
    pokey_bot::buckets::Buckets::load_or_build(&std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../data/cache"))
}

/// The one-pass judge against the slower code above, on turns with uneven stacks.
#[test]
fn judge_matches_exact_on_turns() {
    let bk = buckets();
    let mut r = Rng::new(4);
    for (k, stacks) in [[3000, 3000, 3000], [4000, 1300, 2500], [900, 4000, 2000]].iter().enumerate() {
        let mut s = State::new(stacks);
        s.apply(Action::RaiseTo(500));
        (0..5).for_each(|_| s.apply(Action::Call));
        assert_eq!(s.street, 2);
        let mut deck: Vec<u8> = (0..52).collect();
        r.partial_shuffle(&mut deck, 30);
        let board = deck[..4].to_vec();
        let ranges: Vec<Range> = (0..3).map(|_| random_range(&mut r, &deck[4..22], 60)).collect();
        let m = fast::Multi::new(s, &board, &ranges, Rake::MICRO, &[]).unwrap();
        m.solve(&bk, 3000, Duration::from_secs(60), 1);
        let x = Exact::new(s, &board, &ranges, Rake::MICRO, &|_, p| m.at(p).acts.clone(), &later_menu);
        let slow = x.gains(&Fast::new(&x, &m, &bk), true);
        let mut j = judge::Judge::new(s, &board, &ranges, Rake::MICRO, &bk);
        j.least = 0.0;
        let c = j.case(&m);
        let d: Vec<_> = (0..52).filter(|c| !board.contains(c)).map(|card| c.deal(card)).collect();
        for (p, (a, b)) in c.verdict(&d.iter().collect::<Vec<_>>()).iter().zip(&slow).enumerate() {
            println!("spot {k} player {p}: {a:.3?} against {b:.3?}");
            for (a, b) in [(a.ev, b.ev), (a.total, b.total), (a.street, b.street), (a.later, b.later)] {
                assert!((a - b).abs() < 0.05, "spot {k} player {p}: {a} against {b}");
            }
        }
    }
}

/// Every deal and runout from the flop, for a few hands each: own play and best reply.
#[test]
fn judge_matches_every_deal_on_a_flop() {
    let bk = buckets();
    let mut s = State::new(&[1500, 900, 1500]);
    s.apply(Action::RaiseTo(400));
    (0..2).for_each(|_| s.apply(Action::Call));
    assert_eq!(s.street, 1);
    let board = parse_cards("Kh8h4c").unwrap();
    let ranges: Vec<Range> = ["KsQs,7h6h,5c5d", "KsQs,AhTh,8c8d", "AsKd,7h6h,JdTd"].iter().map(|x| {
        let mut r = vec![0.0; NC];
        x.split(',').enumerate().for_each(|(i, h)| { let c = parse_cards(h).unwrap(); r[combo(c[0], c[1])] = 1.0 - 0.2 * i as f32; });
        r
    }).collect();
    let menu = |s: &State, _: &[Action]| later_menu(s);
    let m = fast::Multi::with_menu(s, &board, &ranges, Rake::MICRO, 999, &menu).unwrap();
    m.solve(&bk, 4000, Duration::from_secs(60), 1);
    let mut j = judge::Judge::new(s, &board, &ranges, Rake::MICRO, &bk);
    j.least = 0.0;
    let c = j.case(&m);
    let d: Vec<_> = (0..52).filter(|c| !board.contains(c)).map(|card| c.deal(card)).collect();
    let fast = c.verdict(&d.iter().collect::<Vec<_>>());

    struct Slow<'a> { m: &'a fast::Multi, bk: &'a pokey_bot::buckets::Buckets, board: Vec<Card>, hands: Vec<Vec<(usize, f64)>>, p: usize }
    /// Hand index by player, turn and river, weight.
    type D = ([usize; 3], [Card; 2], f64);
    impl Slow<'_> {
        fn value(&self, s: &State, path: &mut Vec<usize>, new: &[Card], d: &[D], best: bool) -> f64 {
            if d.is_empty() { return 0.0; }
            if s.done && (s.live() == 1 || new.len() == 2) {
                return d.iter().map(|d| {
                    let full = mask(&self.board) | new.iter().fold(0, |m, &c| m | bit(c));
                    let st: [u32; MAXP] = std::array::from_fn(|q| if q < 3 && new.len() == 2 { let (a, b) = COMBOS[self.hands[q][d.0[q]].0]; eval(full | bit(a) | bit(b)) } else { 0 });
                    d.2 * s.payoffs(&st, Rake::MICRO)[self.p] as f64
                }).sum();
            }
            if s.done || new.len() + 3 < s.street as usize + 2 {
                return (0..52u8).map(|c| {
                    let k = new.len();
                    let sub: Vec<D> = d.iter().filter(|d| d.1[k] == c).copied().collect();
                    let mut n = new.to_vec();
                    n.push(c);
                    self.value(s, &mut vec![], &n, &sub, best)
                }).sum();
            }
            let q = s.to_act as usize;
            let acts = if s.street == 1 { self.m.at(path).acts.clone() } else { later_menu(s) };
            let w = self.hands[q].len();
            let sig: Vec<f32> = if s.street == 1 {
                let v: Vec<Vec<f32>> = self.hands[q].iter().map(|h| self.m.strategy(path, h.0).unwrap()).collect();
                (0..acts.len() * w).map(|i| v[i % w][i / w]).collect()
            } else if acts.len() == 1 { vec![1.0; w] } else { self.m.later_play(self.bk, s, new) };
            let v = (0..acts.len()).map(|a| {
                let mut t = *s;
                t.apply(acts[a]);
                let sub: Vec<D> = d.iter().map(|d| (d.0, d.1, if best && q == self.p { d.2 } else { d.2 * sig[a * w + d.0[q]] as f64 })).collect();
                path.push(a);
                let v = self.value(&t, path, new, &sub, best);
                path.pop();
                v
            }).collect::<Vec<_>>();
            if best && q == self.p { v.into_iter().fold(f64::MIN, f64::max) } else { v.into_iter().sum() }
        }
    }
    for p in 0..3 {
        // The solver keeps hands in combo order.
        let hands: Vec<Vec<(usize, f64)>> = ranges.iter().map(|r| r.iter().enumerate().filter(|x| *x.1 > 0.0).map(|(c, &w)| (c, w as f64)).collect()).collect();
        let slow = Slow { m: &m, bk: &bk, board: board.clone(), hands, p };
        let mut v = [0.0; 2];
        let mut n = 0.0;
        for i in 0..3 {
            let mut d: Vec<D> = vec![];
            for a in 0..3 {
                for b in 0..3 {
                    let mut id = [0; 3];
                    (id[p], id[(p + 1) % 3], id[(p + 2) % 3]) = (i, a, b);
                    let cards: Vec<Card> = (0..3).flat_map(|q| { let c = COMBOS[slow.hands[q][id[q]].0]; [c.0, c.1] }).chain(board.iter().copied()).collect();
                    if mask(&cards).count_ones() < 9 { continue; }
                    let w: f64 = (0..3).map(|q| slow.hands[q][id[q]].1).product();
                    for t in (0..52).filter(|c| !cards.contains(c)) {
                        for r in (0..52).filter(|c| !cards.contains(c) && *c != t) {
                            d.push((id, [t, r], w / 43.0 / 42.0));
                        }
                    }
                }
            }
            n += d.iter().map(|d| d.2).sum::<f64>();
            [false, true].iter().zip(&mut v).for_each(|(&best, v)| *v += slow.value(&s, &mut vec![], &[], &d, best));
        }
        let (ev, total) = (v[0] / n, (v[1] - v[0]) / n);
        println!("player {p}: {:.3} {:.3} against {ev:.3} {total:.3}", fast[p].ev, fast[p].total);
        assert!((fast[p].ev - ev).abs() < 0.05 && (fast[p].total - total).abs() < 0.05);
    }
}
