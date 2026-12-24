//! What the play of a file is worth to every hand on the flops of `ownflops`, both sides playing it,
//! without any sampling: every turn, every river, every hand against every other.
//!
//!   gap BLUEPRINT FLOPS.txt > GAPS.txt
//!
//! Writes the same lines with that value behind the exact one.

use pokey_bot::{blueprint::Blueprint, buckets::*, cards::*, eval::{bit, eval, mask}, game::*};
use std::path::Path;

enum Node {
    /// Who decides, on which street, and by bucket how often each option is taken.
    Act { side: usize, street: u8, na: usize, p: Vec<f32>, next: Vec<Node> },
    /// What both sides get in big blinds whatever they hold, one of them having folded.
    Fold([f32; 2]),
    /// What each side gets when it wins, loses and ties.
    Show([[f32; 3]; 2]),
}

fn tree(bp: &Blueprint, s: &State, seats: [usize; 2], paid: f32) -> Node {
    let pay = |st: [u32; 2]| {
        let mut x = [0; MAXP];
        (0..2).for_each(|i| x[seats[i]] = st[i]);
        let v = s.payoffs(&x, Rake::MICRO);
        seats.map(|p| (v[p] + paid) / BB as f32)
    };
    if s.done && s.live() == 1 { return Node::Fold(pay([1, 1])); }
    if s.done {
        let (a, b, t) = (pay([2, 1]), pay([1, 2]), pay([1, 1]));
        return Node::Show([[a[0], b[0], t[0]], [b[1], a[1], t[1]]]);
    }
    let m = bp.menu(s);
    let on = |i: usize| { let mut c = *s; c.apply(m.act[i]); tree(bp, &c, seats, paid) };
    if m.n == 1 { return on(0); }
    let p = (0..K).flat_map(|b| {
        let q = bp.strategy(s, &m, b).unwrap_or_else(|| std::array::from_fn(|i| (i == 0) as u8 as f32));
        q[..m.n].to_vec()
    }).collect();
    Node::Act { side: (s.to_act as usize == seats[1]) as usize, street: s.street, na: m.n, p, next: (0..m.n).map(on).collect() }
}

/// Everything that depends on the cards of one flop.
struct Flop { hands: [Vec<usize>; 2], turn: Vec<u8>, bucket: Vec<[Vec<u16>; 2]>, order: Vec<[Vec<(u32, u16)>; 2]>, twin: [Vec<Option<u16>>; 2] }

const NONE: u16 = u16::MAX;

impl Flop {
    fn at(&self, cards: &[u8]) -> usize {
        // 0 for the flop, then the turns, then the rivers by both cards in either order.
        match cards { [] => 0, [t] => 1 + *t as usize, [t, r] => 53 + (*t.min(r) as usize) * 52 + *t.max(r) as usize, _ => unreachable!() }
    }

    fn new(bk: &Buckets, board: &[u8], hands: [Vec<usize>; 2]) -> Flop {
        let dead = mask(board);
        let turn: Vec<u8> = (0..52).filter(|&c| dead & bit(c) == 0).collect();
        let twin = [0, 1].map(|x: usize| hands[x].iter().map(|c| hands[1 - x].iter().position(|d| d == c).map(|i| i as u16)).collect());
        let mut f = Flop { twin, hands, turn, bucket: (0..53 + 52 * 52).map(|_| Default::default()).collect(), order: (0..53 + 52 * 52).map(|_| Default::default()).collect() };
        let t = f.turn.clone();
        let mut put = |more: &[u8]| {
            let b: Vec<u8> = board.iter().chain(more).copied().collect();
            let (row, m, at) = (bk.row(&b), mask(more), f.at(more));
            for x in 0..2 {
                f.bucket[at][x] = f.hands[x].iter().map(|&c| { let (a, b) = COMBOS[c]; if m & (bit(a) | bit(b)) != 0 { NONE } else { row.get(a, b) as u16 } }).collect();
                if more.len() == 2 {
                    let mut o: Vec<(u32, u16)> = f.hands[x].iter().enumerate().filter(|y| m & (bit(COMBOS[*y.1].0) | bit(COMBOS[*y.1].1)) == 0).map(|(i, &c)| (eval(dead | m | bit(COMBOS[c].0) | bit(COMBOS[c].1)), i as u16)).collect();
                    o.sort_unstable();
                    f.order[at][x] = o;
                }
            }
        };
        put(&[]);
        for (i, &a) in t.iter().enumerate() { put(&[a]); for &b in &t[i + 1..] { put(&[a, b]); } }
        f
    }

    /// For each hand of a side the other side's weight that it can meet.
    fn meet(&self, me: usize, w: &[f32]) -> Vec<f32> {
        let mut by = [0.0f32; 52];
        let mut all = 0.0;
        let mut same = vec![0.0f32; NC];
        for (&c, &x) in self.hands[1 - me].iter().zip(w) { let (a, b) = COMBOS[c]; by[a as usize] += x; by[b as usize] += x; all += x; same[c] = x; }
        self.hands[me].iter().map(|&c| { let (a, b) = COMBOS[c]; all - by[a as usize] - by[b as usize] + same[c] }).collect()
    }

    fn show(&self, at: usize, pay: &[[f32; 3]; 2], w: &[Vec<f32>; 2], k: f32, out: &mut [Vec<f32>; 2]) {
        for me in 0..2 {
            let (mine, foe) = (&self.order[at][me], &self.order[at][1 - me]);
            let (w, foes) = (&w[1 - me], &self.hands[1 - me]);
            let total = {
                let mut by = [0.0f32; 52]; let mut all = 0.0;
                for &(_, j) in foe { let x = w[j as usize]; let (a, b) = COMBOS[foes[j as usize]]; by[a as usize] += x; by[b as usize] += x; all += x; }
                (all, by)
            };
            let add = |s: &mut (f32, [f32; 52]), j: u16| { let x = w[j as usize]; let (a, b) = COMBOS[foes[j as usize]]; s.0 += x; s.1[a as usize] += x; s.1[b as usize] += x; };
            // Weaker, and weaker or equal.
            let (mut lo, mut hi) = ((0.0f32, [0.0f32; 52]), (0.0f32, [0.0f32; 52]));
            let (mut i, mut j) = (0, 0);
            for &(v, h) in mine {
                while i < foe.len() && foe[i].0 < v { add(&mut lo, foe[i].1); i += 1; }
                while j < foe.len() && foe[j].0 <= v { add(&mut hi, foe[j].1); j += 1; }
                let c = self.hands[me][h as usize];
                let (a, b) = (COMBOS[c].0 as usize, COMBOS[c].1 as usize);
                // The very same hand is equal in strength, so it is in `hi` but not in `lo`.
                let same = self.twin[me][h as usize].map_or(0.0, |t| w[t as usize]);
                let win = lo.0 - lo.1[a] - lo.1[b];
                let upto = hi.0 - hi.1[a] - hi.1[b] + same;
                let all = total.0 - total.1[a] - total.1[b] + same;
                out[me][h as usize] += k * (win * pay[me][0] + (upto - win) * pay[me][2] + (all - upto) * pay[me][1]);
            }
        }
    }

    fn walk(&self, n: &Node, street: u8, cards: &[u8], w: &[Vec<f32>; 2]) -> [Vec<f32>; 2] {
        let mut out = [0, 1].map(|x| vec![0.0f32; self.hands[x].len()]);
        let to = match n { Node::Act { street, .. } => *street, Node::Show(..) => 3, Node::Fold(_) => street };
        if to > street {
            // The next card: 45 turns and 44 rivers for any two hands.
            let odds = 1.0 / if street == 1 { 45.0 } else { 44.0 };
            for &c in self.turn.iter().filter(|c| !cards.contains(c)) {
                let more: Vec<u8> = cards.iter().copied().chain([c]).collect();
                let b = &self.bucket[self.at(&more)];
                let v = [0, 1].map(|x| w[x].iter().zip(&b[x]).map(|(&w, &b)| if b == NONE { 0.0 } else { w }).collect::<Vec<f32>>());
                if v.iter().any(|v| v.iter().all(|&x| x == 0.0)) { continue; }
                let r = self.walk(n, street + 1, &more, &v);
                for x in 0..2 { for (o, (r, &b)) in out[x].iter_mut().zip(r[x].iter().zip(&b[x])) { if b != NONE { *o += odds * r; } } }
            }
            return out;
        }
        match n {
            Node::Fold(pay) => for x in 0..2 { out[x] = self.meet(x, &w[1 - x]).into_iter().map(|v| v * pay[x]).collect(); },
            Node::Show(pay) => self.show(self.at(cards), pay, w, 1.0, &mut out),
            Node::Act { side, na, p, next, .. } => {
                let b = &self.bucket[self.at(cards)][*side];
                for (a, n) in next.iter().enumerate() {
                    let q: Vec<f32> = b.iter().map(|&b| if b == NONE { 0.0 } else { p[b as usize * na + a] }).collect();
                    if q.iter().all(|&x| x == 0.0) { continue; }
                    let mut v = w.clone();
                    v[*side].iter_mut().zip(&q).for_each(|(v, q)| *v *= q);
                    let r = self.walk(n, street, cards, &v);
                    for x in 0..2 { for (i, o) in out[x].iter_mut().enumerate() { *o += r[x][i] * if x == *side { q[i] } else { 1.0 }; } }
                }
            }
        }
        out
    }
}

fn main() {
    let a: Vec<String> = std::env::args().skip(1).collect();
    let bp = Blueprint::load(Path::new(&a[0])).expect("blueprint");
    let bk = Buckets::load_or_build(&Path::new(env!("CARGO_MANIFEST_DIR")).join("data/cache"));
    let text = std::fs::read_to_string(&a[1]).unwrap();
    for part in text.split("board ").skip(1) {
        let t = std::time::Instant::now();
        let mut l = part.lines();
        let head = l.next().unwrap();
        let h: Vec<&str> = head.split(' ').collect();
        let board = parse_cards(h[0]).unwrap();
        let seats = [h[3], h[4]].map(|x| x.parse::<usize>().unwrap());
        // Players and stack as in `ownflops` there: 6 and 100.
        let mut s = State::new(&[100 * BB; 6]);
        for t in &h[5..] {
            let x = s.legalize(match *t { "f" => Action::Fold, "c" => Action::Call, t => Action::RaiseTo((t[1..].parse::<f32>().unwrap() * BB as f32).round() as i32) });
            s.apply(x);
        }
        s.see(&board);
        let (mut hands, mut w, mut exact) = ([vec![], vec![]], [vec![], vec![]], [vec![], vec![]]);
        for x in l {
            let v: Vec<&str> = x.split(' ').collect();
            let i: usize = v[0].parse().unwrap();
            hands[i].push(v[1].parse().unwrap());
            w[i].push(v[2].parse::<f32>().unwrap());
            exact[i].push(v[3]);
        }
        let f = Flop::new(&bk, &board, hands);
        let n = tree(&bp, &s, seats, s.total[seats[0]] as f32);
        let v = f.walk(&n, 1, &[], &w);
        println!("board {head}");
        for x in 0..2 {
            let d = f.meet(x, &w[1 - x]);
            for i in 0..v[x].len() { println!("{x} {} {:.3} {} {:.4}", f.hands[x][i], w[x][i], exact[x][i], v[x][i] / d[i].max(1e-9)); }
        }
        eprintln!("{}: {:.0} s", h[0], t.elapsed().as_secs_f32());
    }
}
