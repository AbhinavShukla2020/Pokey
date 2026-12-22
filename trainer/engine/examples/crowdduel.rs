//! `crowdduel SECONDS,SECONDS.. [turns]`: the sampler that Play used for crowded pots (24 groups of hands) against the bot's multiway solver, at equal
//! time on one thread. Judged by the exact checker: the most one of three players could win by changing only their own play, in % of
//! the pot. On turns the river is then solved exactly after either one's turn play, since Play solves every river again.

use pokey_bot::{cards::*, game::*};
use pokey_engine::{multi::Multi, table::{in_time, Sampler}};
use pokey_exact::{later_menu, Exact, Play, Solved};
use std::time::Duration;

type Ask<'a> = &'a dyn Fn(&[usize], usize) -> Vec<f32>;
struct Told<'a>(Ask<'a>);
// Solvers keep tables behind the question; one thread asks at a time or reads only.
unsafe impl Sync for Told<'_> {}
impl Play for Told<'_> {
    fn play(&self, x: &Exact, id: usize, _: usize, out: &mut [f64]) {
        let n = &x.nodes[id];
        let h = &x.hands[n.state.to_act as usize].combo;
        for (i, &c) in h.iter().enumerate() {
            (self.0)(&n.path, c).iter().enumerate().for_each(|(a, &v)| out[a * h.len() + i] = v as f64);
        }
    }
}

const WIDE: [&str; 3] = [
    "22-JJ,A2s-AQs,K8s+,Q9s+,J8s+,T8s+,97s+,86s+,76s,65s,A9o-AQo,KTo+,QTo+,JTo",
    "22-JJ,ATs-AQs,A5s,KTs+,QTs+,JTs,T9s,98s,87s,76s,AJo-AQo,KQo",
    "55+,A2s+,K7s+,Q8s+,J8s+,T8s+,98s,87s,76s,A7o+,K9o+,QTo+,JTo",
];

fn main() {
    let secs: Vec<f64> = std::env::args().nth(1).unwrap().split(',').map(|x| x.parse().unwrap()).collect();
    let one = rayon::ThreadPoolBuilder::new().num_threads(1).build().unwrap();
    let spots: [(&str, i32, i32, [&str; 3]); 8] = [
        ("Ks8d4c2h7s", 500, 3000, WIDE), ("Jh9h4c3hQd", 800, 4000, WIDE), ("QsQd7c4h2s", 300, 10000, WIDE), ("Ts9s8d3c2h", 1000, 3000, WIDE),
        ("Kh7d2c4s", 600, 3000, ["77,44,KQs,KJs,KTs,A7s,87s,76s,A5s,JTs,QJs", "22,KQs,KJo,A7s,78s,65s,A3s,QTs,99", "KK,77,AKs,KQo,KJs,65s,A5s,QJs,JJ"]),
        ("Qh8h4c2s", 600, 4000, ["88,44,AQs,KQs,QJs,QTs,A8s,Ah5h,Th9h,JTs,J9s,65s,KdJd", "22,65s,KQs,QJs,Q9s,98s,Ah3h,AhJh,KhTh,7h6h,JhTh,JTs,J9s,T9s,99", "QQ,AQs,KQs,QTs,JJ,Ah7h,Kh9h,Jh9h,65s,JTs,T9s,A8s"]),
        ("9s9d5hKc", 1000, 4000, ["55,A9s,T9s,KQs,KJs,QJs,JTs,87s,77,A5s", "98s,KQs,KTs,AJs,QTs,66,88,76s", "KK,J9s,AKs,KJo,A5s,QJs,TT,87s"]),
        ("Ts8d7h3c", 1200, 3600, ["88,JTs,T9s,A8s,J9s,65s,QJs,97s,A9s,KQs", "77,KTs,T7s,96s,QJs,98s,AJs,J8s,66", "TT,ATs,KTo,J9s,A9s,QJs,JJ,54s"]),
    ];
    let turns = std::env::args().nth(2).is_some();
    for (b, put, stack, r) in spots.into_iter().filter(|x| !turns || x.0.len() == 8) {
        let board = parse_cards(b).unwrap();
        let mut s = State::new(&[stack; 3]);
        s.apply(Action::RaiseTo(put));
        while s.street < board.len() as u8 - 2 {
            s.apply(Action::Call);
        }
        let ranges: Vec<Range> = r.iter().map(|r| parse_range(r).unwrap()).collect();
        let pot = s.pot() as f64;
        let judge = |acts: &dyn Fn(&[usize]) -> Vec<Action>, ask: Ask| {
            let mut x = Exact::new(s, &board, &ranges, Rake::MICRO, &|_, p| acts(p), &later_menu);
            let told = Told(ask);
            let g = if board.len() == 5 { x.gains(&told, false) } else {
                for (id, n) in x.nodes.iter().enumerate().filter(|x| !x.1.later && !x.1.state.done && x.1.state.street == s.street) {
                    let w = x.hands[n.state.to_act as usize].combo.len();
                    let mut v = vec![0.0; w * acts(&n.path).len()];
                    told.play(&x, id, 0, &mut v);
                    x.fixed.insert(id, v);
                }
                x.solve(3000, Duration::from_secs(90), pot * 0.002);
                x.gains(&Solved, false)
            };
            g.iter().map(|g| g.total).fold(0.0, f64::max) / pot * 100.0
        };
        println!("{b}, pot {}", pot / 100.0);
        for &t in &secs {
            let (old, k) = Sampler::new(s, &board, &ranges, Rake::MICRO, Duration::from_secs_f64(t));
            let a = judge(&|p| old.acts(p), &|p, c| old.strategy(p, c).unwrap());
            let m = Multi::new(s, &board, &ranges, Rake::MICRO, &[]).unwrap();
            one.install(|| in_time(&m, &board, Duration::from_secs_f64(t), 0, 3));
            let b = judge(&|p| m.at(p).acts.clone(), &|p, c| m.strategy(p, c).unwrap());
            println!("  {t} s: sampler {a:5.2}% ({k} deals), solver {b:5.2}% ({} rounds)", m.iterations());
        }
    }
}
