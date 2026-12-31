//! Turns and rivers with three to eight players, solved on the spot. Requests, all in bb:
//!
//! * `multi` sets a spot up: `{board, pot, seats: [{stack, in, range}], agg, line}`. The seats still in the hand, in the
//!   order they act; `stack` is what is behind when the street starts, `in` what a seat has put in so far (an equal
//!   share of the pot if left out; the rest of the pot is dead money). `agg` is the seat that bet last on the street before,
//!   `line` what has happened on this street: `[{t: "x"}, {t: "b", to: 5}]`. Its real sizes go into the tree.
//!   With `over` the line may end the street: then the place it has come to is the last decision.
//! * `multiMore` `{ms, iters}` solves on, up to `iters` rounds in all, and says how far it is: `{iters, gain, settled, ready, mb}`.
//! * `multiNode` `{path, ms}` gives one decision (by default the one the line has come to): the strategy, and what every
//!   action is worth to every hand of the player to act, with its standard error.
//! * `multiStreet` `{ms}` gives the whole street in the form of a stored pot (`street.rs`), its numbers in base64. Rare lines are left out, the
//!   hand's own `line` never.
//!
//! Flops are refused: a phone would need hours for a flop worth looking at.

use crate::multi::Multi;
use crate::street::{act, keep};
use crate::{bb, cards, chips, num, range, time, Res};
use pokey_bot::buckets::Buckets;
use pokey_bot::cards::*;
use pokey_bot::game::{Action, State, MAXP, NONE, PF_NONE};
use serde_json::{json, Value};

/// How exact a solution must be before an action may be called a mistake: the most that one player could still win by changing
/// only their own play, as a share of the pot, on a turn and on a river. THE place for this number: Study, Practice and Play all go by
/// `settled`.
///
/// Measured with `examples/crowdgrade`, which grades every answer to 15 to 52 decisions a spot as the app does and compares with a solve of
/// 12,000 to 40,000 rounds. "Wrongly" are answers marked although the long solve gives them a tenth of the time or finds them
/// within 1% of the pot of the best, as a share of all answers. "Found" are answers that cost over a tenth / a quarter of the pot.
///
/// | spot                       | rounds | wrongly | found     |
/// |----------------------------|--------|---------|-----------|
/// | turn, 3 players, limped    |   4000 |  0.002% | 61% / 96% |
/// | turn, 3 players, raised    |   4000 |  0.004% | 51% / 84% |
/// | turn, 4 players, raised    |   4000 |  0.004% | 42% / 82% |
/// | turn, 6 players, limped    |   4000 |  0.019% | 60% / 94% |
/// | river, 3 players, raised   |   1000 |  0.10%  | 96% / 99% |
/// | river, 5 players, limped   |   2000 |  0.17%  | 88% / 94% |
///
/// So a mark can be believed, and what is missed is mostly small: less work would miss more (2000 rounds on a turn find 57 to 84% of
/// the losses over a quarter of the pot, 500 find 23 to 30%), more would keep people waiting.
pub const SETTLED: [f64; 2] = [0.10, 0.01];

pub fn enough(street: u8) -> f64 {
    SETTLED[(street == 3) as usize]
}

/// What the worst-off player could still win after so many rounds: the worst of all test spots, as (rounds, share of the pot).
/// A device cannot check itself, since the check takes longer than the solve.
///
/// Turns: the exact checker (`bot/exact`), three players, the worst of three pots.
const TURN: &[(f64, f64)] = &[(500.0, 0.179), (1000.0, 0.132), (2000.0, 0.104), (4000.0, 0.086), (8000.0, 0.069), (16000.0, 0.052), (40000.0, 0.036)];
/// Rivers: `Multi::gain`, which trains one player against the fixed play of the others; three to eight players (`examples/crowdgain`).
const RIVER: &[(f64, f64)] = &[(100.0, 0.127), (300.0, 0.034), (1000.0, 0.0086), (3000.0, 0.0021)];
/// Flops: the exact checker, three players, changing only the play on the flop. Changing the turn and river as well
/// won up to 30% after 40,000 rounds (four turn cards looked at), which no amount of time here repairs.
const FLOP: &[(f64, f64)] = &[(40000.0, 0.054)];

fn measured(street: u8) -> &'static [(f64, f64)] {
    match street {
        1 => FLOP,
        2 => TURN,
        _ => RIVER,
    }
}
/// What the worst-off player could still win after so many rounds, as a share of the pot. Between the measured points the
/// logarithms lie on a line; beyond them the usual one over the root.
pub fn left(street: u8, live: usize, iters: u32) -> f64 {
    let t = measured(street);
    let x = iters.max(1) as f64;
    let ((x0, y0), (x1, y1)) = (t[0], t[t.len() - 1]);
    let y = if x <= x0 {
        y0 * (x0 / x).sqrt()
    } else if x >= x1 {
        y1 * (x1 / x).sqrt()
    } else {
        let i = t.partition_point(|p| p.0 <= x) - 1;
        let ((a, ya), (b, yb)) = (t[i], t[i + 1]);
        ya * (yb / ya).powf((x / a).ln() / (b / a).ln())
    };
    (y * crowded(street, live)).min(1.0)
}
/// Rounds until [`left`] is at most `share`.
pub fn rounds(street: u8, live: usize, share: f64) -> u32 {
    let (mut lo, mut hi) = (1u32, 1 << 30);
    while lo < hi {
        let mid = lo + (hi - lo) / 2;
        if left(street, live, mid) <= share { hi = mid } else { lo = mid + 1 }
    }
    lo
}
/// Other turns than those above, measured with `Multi::gain`: up to 1.16 times as much for three players, no more than that for
/// four. For five to eight what is left on a turn has not been measured, so they are asked for clearly more work.
fn crowded(street: u8, live: usize) -> f64 {
    match (street, live) {
        (2, 5..) => 1.5,
        (2, _) => 1.16,
        // The same share left, but with five players 1000 rounds still marked 0.4% of answers wrongly, 2000 under half of that.
        (3, 5..) => 2.4,
        _ => 1.0,
    }
}

pub struct Crowd {
    m: Multi,
    bk: Buckets,
    base: State,
    board: Vec<Card>,
    ranges: Vec<Range>,
    rake: pokey_bot::game::Rake,
    /// The way to the decision the hand has come to.
    path: Vec<usize>,
    live: usize,
}

fn table(v: &Value, street: u8) -> Res<(State, Vec<Range>)> {
    let seats = v["seats"].as_array().ok_or("missing seats")?;
    let k = seats.len();
    if !(2..=8).contains(&k) {
        return Err("need 2 to 8 players still in the hand".into());
    }
    let pot = chips(num(v, "pot", 0.0));
    if pot <= 0 {
        return Err("the pot must be positive".into());
    }
    let equal = pot / k as i32;
    let put: Vec<i32> = seats.iter().map(|s| s["in"].as_f64().map_or(equal, chips)).collect();
    let dead = pot - put.iter().sum::<i32>();
    if put.iter().any(|&x| x < 0) || dead < 0 {
        return Err("the seats have put in more than the pot holds".into());
    }
    let n = k + (dead > 0) as usize;
    let mut s = State {
        n: n as u8, street, to_act: 0, done: false, raises: 0, folded: 0, allin: 0, acted: 0, stack: [0; MAXP], bet: [0; MAXP], total: [0; MAXP],
        cur_bet: 0, min_raise: pokey_bot::game::BB, agg: NONE, prev_agg: v["agg"].as_u64().filter(|&x| x < k as u64).map_or(NONE, |x| x as u8),
        pf_agg: NONE, pf_prev_agg: NONE, pf_opener: NONE, pf_role: [PF_NONE; MAXP], pf_last_limper: NONE, ..State::new(&[100, 100])
    };
    let mut ranges = vec![vec![0.0; NC]; n];
    for (p, seat) in seats.iter().enumerate() {
        s.stack[p] = chips(num(seat, "stack", 0.0)).max(0);
        s.total[p] = put[p];
        if s.stack[p] == 0 {
            s.allin |= 1 << p;
        }
        ranges[p] = trim(range(&seat["range"])?);
    }
    if dead > 0 {
        s.total[k] = dead;
        s.folded |= 1 << k;
    }
    if (0..k).filter(|&p| s.can_act(p)).count() < 2 {
        return Err("nobody is left to bet against".into());
    }
    s.to_act = (0..k).find(|&p| s.can_act(p)).unwrap() as u8;
    Ok((s, ranges))
}
/// Scale to a most common hand of one, and leave out hands too rare to matter: they cost as much as real ones.
fn trim(mut r: Range) -> Range {
    let top = r.iter().copied().fold(0.0, f32::max);
    r.iter_mut().for_each(|x| *x = if *x < 0.02 * top { 0.0 } else { *x / top });
    r
}

fn r3(x: f32) -> f64 {
    (x as f64 * 1e3).round() / 1e3
}

impl Crowd {
    pub fn new(v: &Value) -> Res<Crowd> {
        let board = cards(&v["board"])?;
        if board.len() == 3 {
            return Err("flops with three or more players are not solved here".into());
        }
        if !(4..=5).contains(&board.len()) {
            return Err("solving needs a turn or river board".into());
        }
        let (base, ranges) = table(v, board.len() as u8 - 2)?;
        let mut line = vec![];
        let mut s = base;
        for x in v["line"].as_array().into_iter().flatten() {
            if s.done || s.street != base.street {
                return Err("the line goes on after the street is over".into());
            }
            let a = s.legalize(match x["t"].as_str() {
                Some("f") => Action::Fold,
                Some("c") | Some("x") => Action::Call,
                _ => Action::RaiseTo(chips(num(x, "to", 0.0))),
            });
            line.push(a);
            s.apply(a);
        }
        let ended = s.done || s.street != base.street;
        if ended && v["over"] != true {
            return Err("the line ends the street".into());
        }
        let rake = crate::rake(v);
        let m = Multi::new(base, &board, &ranges, rake, &line).ok_or("one of the ranges is empty on this board")?;
        let mut path = vec![];
        for a in &line {
            let i = m.at(&path).acts.iter().position(|x| x == a).ok_or("the line left the tree")?;
            path.push(i);
        }
        if ended {
            path.pop();
        }
        let live = base.live() as usize;
        Ok(Crowd { bk: Buckets::near(&board), m, base, board, ranges, rake, path, live })
    }

    fn progress(&self) -> Value {
        let iters = self.m.iterations();
        let gain = left(self.base.street, self.live, iters);
        let need = rounds(self.base.street, self.live, enough(self.base.street));
        json!({
            "iters": iters, "gain": gain, "settled": iters >= need, "ready": (iters as f64 / need as f64).min(1.0), "need": need,
            "limit": enough(self.base.street), "mb": (self.m.memory() as f64 / 1e6).round(),
        })
    }

    pub fn more(&self, v: &Value) -> Value {
        // Every call draws other deals.
        self.m.solve(&self.bk, num(v, "iters", 200_000.0) as u32, time(v, 2000.0), num(v, "seed", 1.0) as u64 ^ (self.m.iterations() as u64) << 20);
        self.progress()
    }

    pub fn node(&self, v: &Value) -> Res<Value> {
        let path: Vec<usize> = match v["path"].as_array() {
            Some(a) => a.iter().map(|x| x.as_u64().map(|x| x as usize).ok_or("a path is a list of action numbers")).collect::<Result<_, _>>()?,
            None => self.path.clone(),
        };
        let mut reach = self.ranges.clone();
        let mut s = self.base;
        for k in 0..path.len() {
            let at = &path[..k];
            let n = self.m.at(at);
            if path[k] >= n.acts.len() || !self.m.has(at, path[k]) {
                return Err("that line ends the street".into());
            }
            for c in self.m.combos(n.player) {
                reach[n.player][c] *= self.m.strategy(at, c).unwrap()[path[k]];
            }
            s.apply(n.acts[path[k]]);
        }
        let n = self.m.at(&path);
        let (p, na) = (n.player, n.acts.len());
        let hands = self.m.combos(p);
        let w = self.m.worth_at(&self.bk, &path, num(v, "samples", 4000.0) as usize, time(v, 1500.0), 5);
        let list: Vec<Value> = hands.iter().enumerate().map(|(i, &c)| {
            let of = |x: &[f32]| (0..na).map(|a| x[a * hands.len() + i]).map(|x| if x.is_finite() { json!(r3(x / 100.0)) } else { Value::Null }).collect::<Vec<_>>();
            json!([c, r3(reach[p][c]), self.m.strategy(&path, c).unwrap().iter().map(|&x| r3(x)).collect::<Vec<_>>(), of(&w.ev), of(&w.noise)])
        }).collect();
        let mut out = self.progress();
        out["player"] = json!(p);
        out["path"] = json!(path);
        out["acts"] = n.acts.iter().map(|a| act(a, &s)).collect();
        out["pot"] = json!(bb(s.pot()));
        out["toCall"] = json!(bb(s.to_call()));
        out["hands"] = json!(list);
        Ok(out)
    }

    pub fn street(&self, v: &Value) -> Value {
        let unit = 0.01;
        // Pricing a deal costs about as much as learning from one.
        let samples = num(v, "samples", (self.m.iterations() / 8) as f64).clamp(120.0, 20_000.0) as usize;
        let worth = self.m.worth(&self.bk, samples, 5);
        let mut data = vec![];
        let (lists, nodes, _) = keep(&self.m, &worth, self.base, &self.board, &self.ranges, unit, num(v, "runs", 800.0) as usize, &self.path, &mut data);
        let mut out = self.progress();
        let r = 1e5;
        out["unit"] = json!(unit);
        out["rake"] = json!([self.rake.pct, self.rake.cap / 100.0]);
        out["street"] = json!({
            "board": cards_name(&self.board), "from": null, "chance": 1, "gain": [(out["gain"].as_f64().unwrap() * r).round() / r], "iters": self.m.iterations(),
            "ranges": lists, "nodes": nodes,
        });
        out["data"] = json!(base64(&data));
        out
    }

}

fn base64(b: &[u8]) -> String {
    const ABC: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity(b.len() * 4 / 3 + 4);
    for c in b.chunks(3) {
        let x = (c[0] as u32) << 16 | (*c.get(1).unwrap_or(&0) as u32) << 8 | *c.get(2).unwrap_or(&0) as u32;
        for k in 0..4 {
            out.push(if k <= c.len() { ABC[(x >> (18 - 6 * k) & 63) as usize] as char } else { '=' });
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use crate::Engine;
    use serde_json::{json, Value};

    fn ask(e: &mut Engine, v: Value) -> Value {
        serde_json::from_str(&e.call(&v.to_string())).unwrap()
    }
    fn spot(board: &str) -> Value {
        let seat = |r: &str| json!({"stack": 40, "in": 6, "range": r});
        json!({"op": "multi", "board": board, "pot": 20, "seats": [seat("99,55,KQs,QJs,JTs,A5s"), seat("KQs,KJs,ATs,QTs,88"), seat("KK,AKs,KQo,JJ,T9s")]})
    }

    #[test]
    fn solves_a_turn_in_pieces_and_answers_along_the_line() {
        let mut e = Engine::default();
        let mut q = spot("Kd9s5h2c");
        q["line"] = json!([{"t": "x"}, {"t": "b", "to": 7}]);
        let v = ask(&mut e, q);
        assert_eq!(v["iters"], 0, "{v}");
        let a = ask(&mut e, json!({"op": "multiMore", "iters": 600, "ms": 60000}));
        assert_eq!(a["iters"], 600);
        assert_eq!(a["settled"], false);
        let b = ask(&mut e, json!({"op": "multiMore", "iters": 900, "ms": 60000}));
        assert_eq!(b["iters"], 900);
        assert!(b["gain"].as_f64() < a["gain"].as_f64());
        let n = ask(&mut e, json!({"op": "multiNode", "samples": 600, "ms": 60000}));
        // The third seat faces the bet that was really made.
        assert_eq!((&n["player"], &n["toCall"], &n["pot"]), (&json!(2), &json!(7.0), &json!(27.0)));
        assert_eq!(n["acts"][0]["t"], "f");
        for h in n["hands"].as_array().unwrap() {
            let sum: f64 = h[2].as_array().unwrap().iter().map(|x| x.as_f64().unwrap()).sum();
            assert!((sum - 1.0).abs() < 0.01);
            assert!(h[3][0].as_f64().unwrap().abs() < 0.02, "folding is worth nothing: {h}");
        }
        // A set never folds, and calling with it is worth more than nothing.
        let set = n["hands"].as_array().unwrap().iter().find(|h| pokey_bot::cards::COMBOS[h[0].as_u64().unwrap() as usize] == pokey_bot::cards::COMBOS[pokey_bot::cards::combo(44, 47)]).unwrap();
        assert!(set[2][0].as_f64().unwrap() < 0.02 && set[3][1].as_f64().unwrap() > 7.0, "{set}");
    }

    /// Prices for one decision and for the whole street come from different walks and must agree.
    #[test]
    fn a_street_reads_like_a_stored_one() {
        let mut e = Engine::default();
        ask(&mut e, spot("Kd9s5h2c7d"));
        ask(&mut e, json!({"op": "multiMore", "iters": 1500, "ms": 60000}));
        let n = ask(&mut e, json!({"op": "multiNode", "samples": 6000, "ms": 60000}));
        let s = ask(&mut e, json!({"op": "multiStreet", "samples": 6000}));
        assert_eq!(s["settled"], true);
        let root = &s["street"]["nodes"][0];
        assert_eq!(root["acts"], n["acts"]);
        assert_eq!(s["street"]["ranges"].as_array().unwrap().len(), 3);
        let b: Vec<u8> = {
            let t = s["data"].as_str().unwrap().as_bytes();
            let v = |c: u8| match c { b'A'..=b'Z' => c - b'A', b'a'..=b'z' => c - b'a' + 26, b'0'..=b'9' => c - b'0' + 52, b'+' => 62, b'/' => 63, _ => 0 } as u32;
            t.chunks(4).flat_map(|c| { let x = c.iter().fold(0, |x, &c| x << 6 | v(c)); [(x >> 16) as u8, (x >> 8) as u8, x as u8] }).collect()
        };
        let hands = n["hands"].as_array().unwrap();
        let at = root["off"].as_u64().unwrap() as usize + hands.len() * root["acts"].as_array().unwrap().len();
        for (i, h) in hands.iter().enumerate() {
            let ev = i16::from_le_bytes([b[at + 2 * i], b[at + 2 * i + 1]]) as f64 / 100.0;
            assert!((ev - h[3][0].as_f64().unwrap()).abs() < 0.8, "{ev} {h}");
        }
    }

    /// The nuts always bet here, so nobody has learned what they do after a check. Counted by hand: 10 each in the pot and one bet
    /// of 30. A bet makes both others fold and wins the 30 in the middle. After a check the second player always bets 30 and the third
    /// folds: a call wins 60, a fold nothing. Half and half, which is all that is known of it, makes 30, as much as the bet.
    #[test]
    fn a_play_never_made_is_priced_with_the_best_that_can_follow() {
        use crate::multi::{Multi, Then};
        use pokey_bot::{buckets::Buckets, cards::*, game::*};
        use Action::*;
        let mut s = State::new(&[4000; 3]);
        s.apply(RaiseTo(1000));
        while s.street < 3 {
            s.apply(Call);
        }
        assert_eq!((s.pot(), s.to_act), (3000, 0));
        let board = parse_cards("Ks8d4c2h7s").unwrap();
        let ranges: Vec<Range> = ["KhKd", "QhJh", "TcTd"].map(|x| {
            let c = parse_cards(x).unwrap();
            let mut r = vec![0.0; NC];
            r[combo(c[0], c[1])] = 1.0;
            r
        }).to_vec();
        let menu = |s: &State, _: &[Action]| if s.to_call() > 0 { vec![Fold, Call] } else { vec![Call, RaiseTo(3000)] };
        let mut m = Multi::with_menu(s, &board, &ranges, Rake::NONE, 99, &menu).unwrap();
        m.lock(&[], |_, a| (a == 1) as u8 as f32); // the nuts bet
        m.lock(&[0], |_, a| (a == 1) as u8 as f32); // after a check the second player bets
        for path in [&[0, 1][..], &[1], &[1, 0]] {
            m.lock(path, |_, a| (a == 0) as u8 as f32); // and everybody else folds to a bet
        }
        let bk = Buckets::near(&board);
        let root = m.ids()[&vec![]];
        let ev = |then| m.worth_then(&bk, 240, 5, then)[root].ev.iter().map(|x| x.round() as i32).collect::<Vec<_>>();
        assert_eq!(ev(Then::Average), [3000, 3000]);
        assert_eq!(ev(Then::Best), [6000, 3000]);
        let one = m.worth_at(&bk, &[], 240, std::time::Duration::from_secs(60), 5);
        assert_eq!(one.ev.iter().map(|x| x.round() as i32).collect::<Vec<_>>(), [6000, 3000]);
        // The second player is priced against the others' average play, not against their best.
        let second = m.worth_then(&bk, 240, 5, Then::Best)[m.ids()[&vec![0]]].ev.clone();
        // Betting 30 with queen high: the third folds, the nuts call half of the time: half of 30 won, half of 30 lost.
        assert_eq!(second[1].round() as i32, 0);
    }

    #[test]
    fn more_work_is_never_called_less_exact() {
        use super::{enough, left, rounds};
        for street in 1..4 {
            for live in 2..9 {
                assert!((1..300).all(|k| left(street, live, k * 200) >= left(street, live, k * 200 + 200)));
                let need = rounds(street, live, enough(street));
                assert!(left(street, live, need) <= enough(street) && left(street, live, need - 1) > enough(street));
            }
        }
        assert!((left(2, 3, 2000) - 0.104 * super::crowded(2, 3)).abs() < 1e-9);
    }

    #[test]
    fn says_no_in_words() {
        let mut e = Engine::default();
        assert!(ask(&mut e, json!({"op": "multiMore"}))["error"].as_str().unwrap().contains("nothing"));
        assert!(ask(&mut e, spot("Kd9s5h"))["error"].as_str().unwrap().contains("flops"));
        let mut q = spot("Kd9s5h2c");
        q["pot"] = json!(10);
        assert!(ask(&mut e, q.clone())["error"].as_str().unwrap().contains("more than the pot"));
        q["pot"] = json!(20);
        q["line"] = json!([{"t": "x"}, {"t": "x"}, {"t": "x"}]);
        assert!(ask(&mut e, q.clone())["error"].as_str().unwrap().contains("ends the street"));
        q["over"] = json!(true);
        ask(&mut e, q);
        ask(&mut e, json!({"op": "multiMore", "iters": 60, "ms": 60000}));
        assert_eq!(ask(&mut e, json!({"op": "multiNode", "samples": 100, "ms": 60000}))["path"], json!([0, 0]));
        let mut q = spot("Kd9s5h2c");
        q["seats"][0]["stack"] = json!(0);
        q["seats"][1]["stack"] = json!(0);
        assert!(ask(&mut e, q)["error"].as_str().unwrap().contains("bet against"));
        assert!(ask(&mut e, spot("Kd9s5h2c2c"))["error"].is_string());
    }

    #[test]
    fn eight_players_with_dead_money_and_one_all_in() {
        let mut e = Engine::default();
        let mut seats: Vec<Value> = (0..8).map(|i| json!({"stack": 30 + i, "in": 3, "range": "22-JJ,A2s+,KTs+,QTs+,JTs,AJo+,KQo"})).collect();
        seats[4] = json!({"stack": 0, "in": 2, "range": "88+,AJs+,AQo+"});
        let v = ask(&mut e, json!({"op": "multi", "board": "Ts7h4c2d", "pot": 25, "seats": seats}));
        assert!(v["error"].is_null(), "{v}");
        ask(&mut e, json!({"op": "multiMore", "iters": 40, "ms": 60000}));
        let n = ask(&mut e, json!({"op": "multiNode", "samples": 100, "ms": 60000}));
        assert_eq!(n["player"], 0);
        assert!(n["hands"].as_array().unwrap().len() > 100);
    }
}
