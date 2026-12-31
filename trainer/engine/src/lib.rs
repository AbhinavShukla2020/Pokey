//! The solver as one function: a JSON request in, a JSON answer out. Runs in a browser worker as
//! WebAssembly, and natively in tests and data builders.

use pokey_bot::abstraction::{nearest, Abs};
use pokey_bot::blueprint::Blueprint;
use pokey_bot::cards::*;
use pokey_bot::eval::{bit, eval, mask};
use pokey_bot::game::{Action, Rake, State, BB};
use pokey_bot::live::{Config, LiveSolver};
use pokey_bot::rng::Rng;
use pokey_bot::solver::{Act, Lean, Sizes, Solver, Spot, Step, Width};
use serde_json::{json, Value};
use std::time::Duration;

pub mod crowd;
/// The bot's multiway solver, with prices added by build.rs.
#[allow(dead_code)]
pub mod multi {
    include!(concat!(env!("OUT_DIR"), "/multi.rs"));
}
pub mod locked;
pub mod street;
pub mod table;

type Res<T> = Result<T, String>;

#[derive(Default)]
pub struct Engine {
    bp: Option<Blueprint>,
    solver: Option<Solver>,
    /// The flop solver; at most one of the two holds a spot.
    flop: Option<LiveSolver>,
    /// A turn or river with three or more players.
    crowd: Option<crowd::Crowd>,
    exploit: f32,
    /// The solution has been bent against an opponent, see [`Engine::lean`].
    leant: bool,
    table: Option<table::Table>,
}

fn num(v: &Value, k: &str, or: f64) -> f64 {
    v[k].as_f64().unwrap_or(or)
}

/// A time limit from the page, kept within reason.
fn time(v: &Value, or: f64) -> Duration {
    Duration::from_secs_f64(num(v, "ms", or).clamp(0.0, 600_000.0) / 1000.0)
}

fn chips(x: f64) -> i32 {
    (x * BB as f64).round() as i32
}

fn bb(x: i32) -> f64 {
    x as f64 / BB as f64
}

fn round(x: f32, k: f32) -> f64 {
    ((x * k).round() / k) as f64
}

fn cards(v: &Value) -> Res<Vec<Card>> {
    match v {
        Value::Null => Ok(vec![]),
        Value::String(s) if s.is_empty() => Ok(vec![]),
        Value::String(s) => parse_cards(s),
        _ => Err("cards must be text like AhKd".into()),
    }
}

/// A range given as text, as 169 class weights, or as [combo, weight] pairs.
fn range(v: &Value) -> Res<Range> {
    match v {
        Value::String(s) => parse_range(s),
        Value::Array(a) if a.len() == 169 && a[0].is_number() => {
            let mut r: Range = vec![0.0; NC];
            (0..NC).for_each(|c| r[c] = a[CLASS[c] as usize].as_f64().unwrap_or(0.0) as f32);
            Ok(r)
        }
        Value::Array(a) => {
            let mut r: Range = vec![0.0; NC];
            for x in a {
                let i = x[0].as_u64().ok_or("bad range entry")? as usize;
                *r.get_mut(i).ok_or("bad range entry")? = x[1].as_f64().unwrap_or(0.0) as f32;
            }
            Ok(r)
        }
        _ => Err("missing range".into()),
    }
}

fn rake(v: &Value) -> Rake {
    match v["rake"].as_str() {
        Some("none") => Rake::NONE,
        _ => Rake::MICRO,
    }
}

fn act_json(a: &Act, facing: bool) -> Value {
    match a {
        Act::Fold => json!({"t": "f"}),
        Act::Call => json!({"t": if facing { "c" } else { "x" }}),
        Act::To(x) => json!({"t": if facing { "r" } else { "b" }, "to": bb(*x)}),
    }
}

pub use pokey_bot::buckets::limper;

/// Distance from perfect play of a live flop solution, as a share of the pot, from [`LiveSolver::gap`].
pub fn distance(gap: f32) -> f32 {
    2.5 * gap + 0.001
}

/// Bet sizes for a flop, by how many pots are left behind. The stored library uses the same ones. More sizes on the
/// turn and river cost memory and time and hardly change the flop: on Td9h4h (BTN against BB) an extra 150% bet on the
/// turn took 1.7 times the memory and 2.5 times the time, and moved the button's bets from 38 to 40%, less than the
/// solution is exact. When a turn or river is played it is solved again with more sizes, see `start`.
pub fn flop_sizes(spr: f32) -> Sizes {
    if spr > 6.0 {
        Sizes { bet: [vec![0.33, 0.75], vec![0.75], vec![0.75]], raise: [vec![0.75], vec![], vec![]], allin_spr: 1.0, max_raises: 2 }
    } else if spr > 2.0 {
        Sizes { bet: [vec![0.33, 0.75], vec![0.5], vec![0.75]], raise: [vec![0.6], vec![], vec![]], allin_spr: 2.0, max_raises: 2 }
    } else {
        Sizes { bet: [vec![0.25, 0.5], vec![0.5], vec![0.5]], raise: [vec![], vec![], vec![]], allin_spr: 3.0, max_raises: 2 }
    }
}

/// Bet sizes for the turns stored with a flop: the ones the app asks for when it solves a turn itself (`TURN` in tree.js).
/// The 150% bet costs a third more memory and time than half pot and pot alone. After a small bet and a call on Qh7s3s
/// 2c (BTN against BB) the button then makes it with a third of its range.
pub fn turn_sizes() -> Sizes {
    Sizes { bet: [vec![], vec![0.5, 1.0, 1.5], vec![0.75]], raise: [vec![], vec![0.75], vec![0.75]], allin_spr: 1.5, max_raises: 2 }
}

impl Engine {
    /// The turn or river that is being solved, for programs that check it.
    pub fn exact(&self) -> Option<&Solver> {
        self.solver.as_ref()
    }

    pub fn load(&mut self, bytes: &[u8]) -> Res<()> {
        self.bp = Some(Blueprint::parse(bytes).map_err(|e| e.to_string())?);
        Ok(())
    }

    /// Entries on top of those that are loaded, in a file of the same kind. A phone is short of memory: given in pieces, the
    /// charts are never there twice, once as a file and once as tables.
    pub fn load_more(&mut self, bytes: &[u8]) -> Res<()> {
        let more = Blueprint::parse(bytes).map_err(|e| e.to_string())?;
        let bp = self.bp.as_mut().filter(|b| b.rules == more.rules).ok_or("these charts do not belong together")?;
        bp.blocks.extend(more.blocks);
        Ok(())
    }

    pub fn call(&mut self, req: &str) -> String {
        let out = serde_json::from_str::<Value>(req).map_err(|e| e.to_string()).and_then(|v| self.route(&v));
        match out {
            Ok(v) => v.to_string(),
            Err(e) => json!({"error": e}).to_string(),
        }
    }

    fn route(&mut self, v: &Value) -> Res<Value> {
        match v["op"].as_str().unwrap_or("") {
            "preflop" => self.preflop(v),
            "solve" => self.start(v),
            "more" => self.more(v),
            "node" => self.node(v),
            "exploit" => self.lean(v),
            "why" => self.against(v),
            "locked" => self.locked(v),
            "equity" => equity(v),
            "multi" => {
                // One spot at a time: a phone has no room for two.
                (self.solver, self.flop, self.crowd) = (None, None, None);
                self.crowd = Some(crowd::Crowd::new(v)?);
                Ok(self.crowd()?.more(&json!({"iters": 0, "ms": 0})))
            }
            "multiMore" => Ok(self.crowd()?.more(v)),
            "multiNode" => self.crowd()?.node(v),
            "multiStreet" => Ok(self.crowd()?.street(v)),
            "table" => table::run(&mut self.table, self.bp.as_ref(), v),
            "names" => Ok(json!({
                "classes": (0..169).map(class_name).collect::<Vec<_>>(),
                "combos": (0..NC).map(|i| [COMBOS[i].0, COMBOS[i].1]).collect::<Vec<_>>(),
            })),
            x => Err(format!("unknown request {x}")),
        }
    }

    fn crowd(&self) -> Res<&crowd::Crowd> {
        self.crowd.as_ref().ok_or("nothing is being solved".into())
    }

    /// Walk a preflop line and describe the decision at its end, with every seat's range so far.
    fn preflop(&self, v: &Value) -> Res<Value> {
        let bp = self.bp.as_ref().ok_or("the preflop strategy has not been loaded")?;
        let stacks: Vec<i32> = match v["stacks"].as_array() {
            Some(a) => a.iter().map(|x| chips(x.as_f64().unwrap_or(100.0))).collect(),
            None => vec![chips(num(v, "stack", 100.0)); num(v, "players", 6.0).clamp(0.0, 10.0) as usize],
        };
        if !(2..=9).contains(&stacks.len()) || stacks.iter().any(|&x| x < BB) {
            return Err("need 2 to 9 players with at least 1 bb each".into());
        }
        let mut s = State::new(&stacks);
        let n = stacks.len();
        let mut reach = vec![[1.0f32; 169]; n];
        let mut known = true;
        let mut log = vec![];
        for x in v["line"].as_array().into_iter().flatten() {
            if s.done || s.street > 0 {
                return Err("the line goes on after preflop is over".into());
            }
            let t = x.as_str().unwrap_or("");
            let a = match t.as_bytes().first() {
                Some(b'f') => Action::Fold,
                Some(b'c') | Some(b'x') => Action::Call,
                Some(b'r') => Action::RaiseTo(t[1..].parse::<f64>().map(chips).unwrap_or(s.min_to())),
                Some(b'a') => Action::RaiseTo(s.max_to()),
                _ => return Err(format!("unknown action {t}")),
            };
            let a = s.legalize(a);
            let p = s.to_act as usize;
            let m = bp.menu_for(&s, a);
            let i = nearest(&s, &m, a);
            // Our strategy never limps in, so a limper is taken to be a typical recreational player.
            let limp = pokey_bot::abstraction::phantom(&s, &m) == Some(i);
            for (c, r) in reach[p].iter_mut().enumerate() {
                if limp {
                    *r *= limper(c);
                    continue;
                }
                match bp.strategy(&s, &m, c) {
                    Some(q) => *r *= q[i].max(0.0),
                    None => known = false,
                }
            }
            log.push(json!({"seat": p, "a": match a {
                Action::Fold => json!({"t": "f"}),
                Action::Call => json!({"t": if s.to_call() > 0 { "c" } else { "x" }, "to": bb(s.to_call() + s.bet[p])}),
                Action::RaiseTo(x) => json!({"t": "r", "to": bb(x), "allin": x >= s.max_to()}),
            }}));
            s.apply(a);
        }
        let over = s.done || s.street > 0;
        // Chips behind an all-in that nobody could match go back to their owner.
        let top = (0..n).max_by_key(|&q| s.total[q]).unwrap();
        let next = (0..n).filter(|&q| q != top).map(|q| s.total[q]).max().unwrap();
        let back = if over && s.live() > 1 { s.total[top] - next } else { 0 };
        s.total[top] -= back;
        s.stack[top] += back;
        let seats: Vec<Value> = (0..n)
            .map(|q| json!({
                "stack": bb(s.stack[q]), "bet": bb(if s.street == 0 { s.bet[q] } else { 0 }), "in": bb(s.total[q]),
                "folded": !s.is_live(q), "allin": s.allin >> q & 1 == 1,
                "reach": reach[q].iter().map(|&x| round(x, 1e4)).collect::<Vec<_>>(),
            }))
            .collect();
        let mut out = json!({
            "over": over, "pot": bb(s.pot()), "seats": seats, "log": log, "known": known, "raises": s.pf_raises,
        });
        if over {
            return Ok(out);
        }
        let big = v["big"].as_bool().unwrap_or(false);
        let m = bp.menu_sized(&s, big);
        let ph = pokey_bot::abstraction::phantom(&s, &m);
        out["seat"] = json!(s.to_act);
        out["toCall"] = json!(bb(s.to_call()));
        out["minTo"] = json!(bb(s.min_to()));
        out["maxTo"] = json!(bb(s.max_to()));
        out["acts"] = (0..m.n)
            .filter(|&i| Some(i) != ph)
            .map(|i| match m.act[i] {
                Action::Fold => json!({"t": "f"}),
                Action::Call => json!({"t": if s.to_call() > 0 { "c" } else { "x" }, "to": bb(s.to_call() + s.bet[s.to_act as usize])}),
                Action::RaiseTo(x) => json!({"t": "r", "to": bb(x), "allin": m.abs[i] == Abs::AllIn}),
            })
            .collect();
        out["grid"] = (0..169)
            .map(|c| match bp.strategy(&s, &m, c) {
                Some(q) => {
                    let keep: Vec<f32> = (0..m.n).filter(|&i| Some(i) != ph).map(|i| q[i]).collect();
                    let sum: f32 = keep.iter().sum();
                    json!(keep.iter().map(|x| round(if sum > 0.0 { x / sum } else { 0.0 }, 1e3)).collect::<Vec<_>>())
                }
                None => Value::Null,
            })
            .collect();
        Ok(out)
    }

    fn start(&mut self, v: &Value) -> Res<Value> {
        self.solver = None;
        self.flop = None;
        self.crowd = None;
        self.exploit = 0.0;
        self.leant = false;
        let board = cards(&v["board"])?;
        if !(3..=5).contains(&board.len()) {
            return Err("solving needs a flop, turn or river board".into());
        }
        let pair = |k: &str, or: f64| match &v[k] {
            Value::Array(a) => [0, 1].map(|i| chips(a.get(i).and_then(|x| x.as_f64()).unwrap_or(or))),
            x => [chips(x.as_f64().unwrap_or(or)); 2],
        };
        let fr = |k: &str, or: &[f32]| -> Vec<f32> {
            v["sizes"][k].as_array().map_or(or.to_vec(), |a| a.iter().filter_map(|x| x.as_f64()).map(|x| x as f32).collect())
        };
        let turn = board.len() == 4;
        let flop = board.len() == 3;
        let sizes = if flop { Sizes::default() } else { Sizes {
            bet: [vec![], fr("turnBet", &[0.5, 1.0]), fr("riverBet", if turn { &[0.5, 1.3] } else { &[0.33, 0.75, 1.3] })],
            raise: [vec![], fr("turnRaise", &[0.75]), fr("riverRaise", &[0.75])],
            allin_spr: num(v, "allinSpr", if turn { 1.5 } else { 2.5 }) as f32,
            max_raises: num(v, "maxRaises", if turn { 2.0 } else { 3.0 }) as u8,
        } };
        let spot = Spot {
            board,
            pot: chips(num(v, "pot", 0.0)),
            stacks: pair("stack", 100.0),
            bets: pair("bets", 0.0),
            to_act: num(v, "toAct", 0.0) as usize & 1,
            raises: num(v, "raises", 0.0) as u8,
            ranges: [range(&v["ranges"][0])?, range(&v["ranges"][1])?],
            rake: rake(v),
        };
        if spot.pot <= 0 {
            return Err("the pot must be positive".into());
        }
        let line: Vec<Act> = v["line"]
            .as_array()
            .into_iter()
            .flatten()
            .map(|x| match x["t"].as_str() {
                Some("f") => Act::Fold,
                Some("c") | Some("x") => Act::Call,
                _ => Act::To(chips(num(x, "to", 0.0))),
            })
            .collect();
        if flop {
            let left = spot.stacks[0].min(spot.stacks[1]) as f32;
            let d = flop_sizes(left / (spot.pot + spot.bets[0] + spot.bets[1]) as f32);
            let sizes = Sizes {
                bet: [fr("flopBet", &d.bet[0]), fr("turnBet", &d.bet[1]), fr("riverBet", &d.bet[2])],
                raise: [fr("flopRaise", &d.raise[0]), fr("turnRaise", &d.raise[1]), fr("riverRaise", &d.raise[2])],
                allin_spr: num(v, "allinSpr", d.allin_spr as f64) as f32,
                max_raises: num(v, "maxRaises", d.max_raises as f64) as u8,
            };
            let most = num(v, "maxMb", 300.0);
            let cfg = Config { budget: (most * 0.8e6) as usize, ..Default::default() };
            let s = LiveSolver::new(spot, &sizes, &line, cfg).ok_or("one of the ranges is empty on this board")?;
            let mb = s.memory() as f64 / 1e6;
            if mb > most {
                return Err(format!("this spot would need {mb:.0} MB; use fewer bet sizes"));
            }
            self.flop = Some(s);
            return Ok(json!({"mb": mb.round()}));
        }
        let mut s = Solver::new(spot, &sizes, &line).ok_or("one of the ranges is empty on this board")?;
        // Tables of 16 or 32 bits other than usual, for programs that compare the two.
        match v["bits"].as_u64() {
            Some(16) => s = s.with_width(Width::Half),
            Some(32) => s = s.with_width(Width::Full),
            _ => {}
        }
        let mb = s.memory() as f64 / 1e6;
        if mb > num(v, "maxMb", 900.0) {
            return Err(format!("this spot would need {mb:.0} MB; use tighter ranges"));
        }
        self.solver = Some(s);
        Ok(json!({"mb": mb.round()}))
    }

    /// Solve a little longer. Returns how far the result still is from equilibrium.
    fn more(&mut self, v: &Value) -> Res<Value> {
        if let Some(s) = &mut self.flop {
            let gap = s.solve(num(v, "iters", 25.0) as u32, time(v, 5000.0));
            // The measured gap leaves out what is lost on later streets. Set against true best responses
            // (`flopcheck loss`), this comes out near the truth, or a little above it.
            self.exploit = distance(gap);
            return Ok(json!({"iters": s.iters, "exploit": self.exploit, "estimate": true, "ev": [round(s.ev(0) / BB as f32, 1e3), round(s.ev(1) / BB as f32, 1e3)]}));
        }
        let s = self.solver.as_mut().ok_or("nothing is being solved")?;
        // `blind`: only the rounds, for a caller who knows that the goal is still far.
        if v["blind"].as_bool() == Some(true) {
            s.rounds(num(v, "iters", 25.0) as u32);
            return Ok(json!({"iters": s.iters}));
        }
        let ex = s.solve(num(v, "iters", 25.0) as u32, time(v, 5000.0), 0.0);
        self.exploit = ex;
        Ok(json!({"iters": s.iters, "exploit": ex, "ev": [round(s.ev(0) / BB as f32, 1e3), round(s.ev(1) / BB as f32, 1e3)]}))
    }

    /// One step of a turn solve shared between workers; as [`Engine::share`], with `b` = 1 to measure and learn nothing.
    fn share_turn(&mut self, op: u32, a: usize, b: usize, data: &[f32]) -> Option<Vec<f32>> {
        let s = self.solver.as_mut().filter(|s| s.shares())?;
        if matches!(op, 1 | 8 | 9) && a >= s.rivers() || matches!(op, 2..=5 | 7) && a > 1 {
            return None;
        }
        let check = b > 0;
        match op {
            0 => return Some(vec![s.rivers() as f32]),
            1 => s.own(a, check),
            2 => {
                s.begin(a, check);
                return Some(s.reach(a));
            }
            3 => s.work(a, check),
            4 => s.add(data),
            5 => s.end(a, check),
            6 => s.advance(),
            7 => {
                s.follow(a, data, check);
                s.work(a, check);
                return Some(s.values());
            }
            8 => return Some(s.take(a)),
            9 => s.give(a, data),
            _ => return None,
        }
        Some(vec![])
    }

    /// One step of a flop or turn solve shared between workers (see [`LiveSolver::advance`] and `solver/share.rs`). `web/js/worker.js`
    /// drives it with these numbers.
    pub fn share(&mut self, op: u32, a: usize, b: usize, data: &[f32]) -> Option<Vec<f32>> {
        if self.flop.is_none() {
            return self.share_turn(op, a, b, data);
        }
        let s = self.flop.as_mut()?;
        if matches!(op, 1 | 8..=10) && a >= s.turns() || matches!(op, 2..=5 | 7) && a > 1 {
            return None;
        }
        match op {
            0 => return Some(vec![s.turns() as f32]),
            1 => s.own(a, b > 0),
            2 => {
                s.begin(a);
                return Some(s.reach(a));
            }
            3 => s.work(a),
            4 => s.add(a, data),
            5 => s.end(a),
            6 => s.advance(),
            // A solve that is written down half way and taken up again: every card, the flop, and back with `a` = rounds done.
            10 => return Some(s.copy(a)),
            11 => return Some(s.notes()),
            12 => return s.resume(a as u32, data).then(Vec::new),
            7 => {
                s.follow(a, data);
                s.work(a);
                return Some(s.values(a));
            }
            8 => return Some(s.take(a)),
            9 => s.give(a, data),
            _ => return None,
        }
        Some(vec![])
    }

    /// Best answer to an opponent who leans away from equilibrium.
    fn lean(&mut self, v: &Value) -> Res<Value> {
        if self.flop.is_some() {
            return Err("leaning against an opponent works from the turn on".into());
        }
        let s = self.solver.as_mut().ok_or("nothing is being solved")?;
        let l = Lean {
            bet: num(v, "bet", 0.0) as f32,
            fold: num(v, "fold", 0.0) as f32,
            raise: num(v, "raise", 0.0) as f32,
            trust: num(v, "trust", 0.85) as f32,
        };
        self.leant = true;
        s.exploit(num(v, "foe", 1.0) as usize & 1, l, num(v, "iters", 200.0) as u32, time(v, 6000.0));
        Ok(json!({"iters": s.iters, "ev": [round(s.ev(0) / BB as f32, 1e3), round(s.ev(1) / BB as f32, 1e3)]}))
    }

    fn node(&self, v: &Value) -> Res<Value> {
        let steps: Vec<Step> = v["steps"]
            .as_array()
            .into_iter()
            .flatten()
            .map(|x| match x {
                Value::String(c) => parse_cards(c)?.first().map(|&c| Step::Card(c)).ok_or("a step names no card".to_string()),
                x => x.as_u64().map(|i| Step::Act(i as usize)).ok_or("a step must be an action number or a card".into()),
            })
            .collect::<Res<_>>()?;
        let pr = if let Some(s) = &self.flop {
            let path = steps.iter().map(|s| match s {
                Step::Act(i) => Ok(*i),
                Step::Card(_) => Err("a flop solution stops at the turn; solve that board next"),
            }).collect::<Result<Vec<_>, _>>()?;
            s.probe(&path).ok_or("that line ends the flop")?
        } else {
            let s = self.solver.as_ref().ok_or("nothing is being solved")?;
            // Grades go by these values, so every action counts for what it is worth when the hand is played well
            // from there on. Against a player who leans away from the solution both sides show their real play.
            let pr = if self.leant { s.probe(&steps) } else { s.prospects(&steps) };
            pr.ok_or("that line ends the hand, or leads to a card solved as another suit")?
        };
        let facing = pr.acts[0] == Act::Fold;
        Ok(json!({
            "player": pr.player,
            "acts": pr.acts.iter().map(|a| act_json(a, facing)).collect::<Vec<_>>(),
            "put": [bb(pr.put[0]), bb(pr.put[1])],
            "before": bb(pr.before),
            "hands": pr.hands.iter().map(|h| json!([
                h.combo, round(h.reach, 1e4),
                h.strategy.iter().map(|&x| round(x, 1e3)).collect::<Vec<_>>(),
                // Money already put in is gone whatever we do now: show values from this decision on.
                h.values.iter().map(|&x| round((x + pr.put[pr.player] as f32) / BB as f32, 1e2)).collect::<Vec<_>>(),
            ])).collect::<Vec<_>>(),
        }))
    }
}

impl Engine {
    /// What every play of one hand is worth against each hand of the other player, by the answer: `{op: "why", steps: [action numbers], hand: combo}`
    /// for a decision on the street that was solved. Values in bb from this decision on, as in [`Engine::node`].
    /// `{foe: [[combo, weight]], acts: [null or {loose, deals, by: [{t, p: how often each hand answers so, v: worth then}]}]}`; "end" where nobody answers.
    /// null when no turn or river is solved, when it was bent against an opponent, or when the hand or the decision is not in it.
    fn against(&self, v: &Value) -> Res<Value> {
        // Not an error: the page takes an error as the loss of what was solved.
        let Some(s) = self.solver.as_ref().filter(|_| !self.leant) else { return Ok(Value::Null) };
        let path: Vec<usize> = v["steps"].as_array().into_iter().flatten().map(|x| x.as_u64().map(|i| i as usize).ok_or("a step must be an action number")).collect::<Result<_, _>>()?;
        let hand = v["hand"].as_u64().ok_or("which hand?")? as usize;
        let Some(x) = s.against(&path, hand, num(v, "rare", 0.05) as f32) else { return Ok(Value::Null) };
        let bbs = |l: &[f32]| l.iter().map(|&y| round((y + x.put as f32) / BB as f32, 1e3)).collect::<Vec<_>>();
        let acts: Vec<Value> = x
            .plays
            .iter()
            .map(|p| {
                let Some(p) = p else { return Value::Null };
                let facing = p.replies.first().is_some_and(|r| r.act == Act::Fold);
                let by: Vec<Value> = if p.replies.is_empty() {
                    vec![json!({"t": "end", "v": bbs(&p.worth)})]
                } else {
                    p.replies
                        .iter()
                        .map(|r| json!({"t": act_json(&r.act, facing)["t"], "p": r.often.iter().map(|&y| round(y, 1e4)).collect::<Vec<_>>(), "v": bbs(&r.worth)}))
                        .collect()
                };
                json!({"loose": round(p.loose, 1e4), "deals": p.deals, "by": by})
            })
            .collect();
        Ok(json!({"foe": x.foe.iter().map(|f| json!([f.0, round(f.1, 1e5)])).collect::<Vec<_>>(), "acts": acts}))
    }
}

impl Engine {
    /// The river that is solved, against a player who does one thing differently (locked.rs): `{op: "locked", foe: 0 or 1, how: "folds" | "calls" | "bluffs" | "strong", share: 0..1,
    /// steps: [action numbers]}` for a decision of ours. Our values are in bb from that decision on, as in [`Engine::node`]; those of the whole river from its start.
    /// `{river: [the solution's play, the play shown, the best play] against them, foe: [{steps, came: [share of their hands that gets there: solution, now], acts, mix: [solution, now], ways: how often we lead there}],
    /// here: {came, acts, worth: [solution's play, play shown], half: the same two against somebody who does it half as much, none: and against the solution, hands: [[combo, weight, [solution], [now], [worth of each action], [solution's play, play shown], how much of their range here in the solution it beats]]}}`.
    /// Null when no river is solved, or it was bent against an opponent.
    fn locked(&self, v: &Value) -> Res<Value> {
        let Some(s) = self.solver.as_ref().filter(|_| !self.leant) else { return Ok(Value::Null) };
        let Some(r) = locked::River::new(s) else { return Ok(Value::Null) };
        let foe = num(v, "foe", 1.0) as usize & 1;
        let me = 1 - foe;
        let how = locked::How::named(v["how"].as_str().unwrap_or("")).ok_or("unknown way to play differently")?;
        let at: Vec<usize> = v["steps"].as_array().into_iter().flatten().map(|x| x.as_u64().map(|i| i as usize).ok_or("a step must be an action number")).collect::<Result<_, _>>()?;
        let share = num(v, "share", 0.5);
        let plays = r.strays(foe, how, share);
        let (river, seen) = r.against(me, &plays);
        let Some(x) = seen.get(&at) else { return Err("that is not a decision of ours on this river".into()) };
        let sum = |l: &[f64]| l.iter().sum::<f64>();
        let whole = [me, foe].map(|p| r.hands[p].iter().map(|h| h.1).sum::<f64>());
        let mix = |p: &Vec<Vec<f64>>, w: &[f64]| p.iter().map(|a| round((a.iter().zip(w).map(|(x, y)| x * y).sum::<f64>() / sum(w).max(1e-12)) as f32, 1e4)).collect::<Vec<_>>();
        let acts = |n: &pokey_bot::solver::Node| n.acts.iter().map(|a| act_json(a, n.acts[0] == Act::Fold)).collect::<Vec<_>>();
        let mut theirs = vec![];
        locked::nodes(&s.root, &mut vec![], &mut |p, n| {
            if n.player == foe {
                let (a, b) = (r.reach(foe, &r.plays, p), r.reach(foe, &plays, p));
                theirs.push(json!({"steps": p, "came": [round((sum(&a) / whole[1]) as f32, 1e4), round((sum(&b) / whole[1]) as f32, 1e4)], "acts": acts(n),
                    "mix": [mix(&r.plays[p], &a), mix(&plays[p], &b)], "ways": round((sum(&r.reach(me, &r.plays, p)) / whole[0]) as f32, 1e4)}));
            }
        });
        let n = s.at(&at);
        let mine = r.reach(me, &r.plays, &at);
        let paid = n.put[me] as f64;
        let beats: Vec<f64> = r.split(me, &r.reach(foe, &r.plays, &at)).iter().map(|[w, t, l]| (w + t / 2.0) / (w + t + l).max(1e-12)).collect();
        let bbs = |y: f64, i: usize| round(((y / x.meets[i].max(1e-12) + paid) / BB as f64) as f32, 1e3);
        let dealt: f64 = mine.iter().zip(&x.meets).map(|(a, b)| a * b).sum();
        let mean = |l: &[f64]| round(((l.iter().zip(&mine).map(|(a, b)| a * b).sum::<f64>() / dealt.max(1e-12) + paid) / BB as f64) as f32, 1e3);
        // The same answer, should the other player do less of it than was assumed.
        let ours: locked::Plays = seen.iter().map(|(at, x)| (at.clone(), x.now.clone())).collect();
        let held = |theirs: &locked::Plays| {
            let (a, b) = (r.holding(me, &r.plays, theirs).1, r.holding(me, &ours, theirs).1);
            let dealt: f64 = mine.iter().zip(&a[&at].meets).map(|(a, b)| a * b).sum();
            [&a, &b].map(|x| round(((x[&at].worth.solver.iter().zip(&mine).map(|(a, b)| a * b).sum::<f64>() / dealt.max(1e-12) + paid) / BB as f64) as f32, 1e3))
        };
        let (half, none) = (held(&r.strays(foe, how, share / 2.0)), held(&r.plays));
        Ok(json!({
            "river": river.iter().map(|&y| round((y / BB as f64) as f32, 1e4)).collect::<Vec<_>>(),
            "foe": theirs,
            "here": {
                "came": [round((sum(&r.reach(foe, &r.plays, &at)) / whole[1]) as f32, 1e4), round((sum(&r.reach(foe, &plays, &at)) / whole[1]) as f32, 1e4)],
                "acts": acts(n),
                "worth": [mean(&x.worth.solver), mean(&x.worth.now)],
                "half": half,
                "none": none,
                "hands": (0..mine.len()).filter(|&i| mine[i] > 0.0 && x.meets[i] > 1e-9 * whole[1]).map(|i| json!([
                    r.hands[me][i].0, round(mine[i] as f32, 1e4),
                    r.plays[&at].iter().map(|a| round(a[i] as f32, 1e3)).collect::<Vec<_>>(),
                    x.now.iter().map(|a| round(a[i] as f32, 1e3)).collect::<Vec<_>>(),
                    x.acts.iter().map(|a| bbs(a[i], i)).collect::<Vec<_>>(),
                    [bbs(x.worth.solver[i], i), bbs(x.worth.now[i], i)], round(beats[i] as f32, 1e3),
                ])).collect::<Vec<_>>(),
            },
        }))
    }
}

/// Equity of one range against another on any board, for the total and for every combo.
fn equity(v: &Value) -> Res<Value> {
    let board = cards(&v["board"])?;
    let (a, b) = (range(&v["a"])?, range(&v["b"])?);
    let dead = mask(&board) | mask(&cards(&v["dead"])?);
    let list = |r: &Range| (0..NC).filter(|&i| r[i] > 1e-3 && dead & (bit(COMBOS[i].0) | bit(COMBOS[i].1)) == 0).collect::<Vec<_>>();
    let (la, lb) = (list(&a), list(&b));
    if la.is_empty() || lb.is_empty() {
        return Err("one of the ranges is empty on this board".into());
    }
    if board.len() > 5 || mask(&board).count_ones() as usize != board.len() {
        return Err("the board needs at most five different cards".into());
    }
    let need = 5 - board.len();
    let deck: Vec<Card> = (0..52).filter(|&c| dead & bit(c) == 0).collect();
    let mut runs: Vec<u64> = vec![];
    match need {
        0 => runs.push(0),
        1 => runs.extend(deck.iter().map(|&c| bit(c))),
        2 if deck.len() * deck.len() / 2 * (la.len() + lb.len()) < 2_000_000 => {
            for i in 0..deck.len() {
                (0..i).for_each(|j| runs.push(bit(deck[i]) | bit(deck[j])));
            }
        }
        _ => {
            let mut rng = Rng::new(num(v, "seed", 7.0) as u64);
            let n = (4_000_000 / (la.len() + lb.len())).clamp(400, 20_000);
            for _ in 0..n {
                let mut m = 0u64;
                while m.count_ones() < need as u32 {
                    m |= bit(deck[rng.below(deck.len())]);
                }
                runs.push(m);
            }
        }
    }
    let base = mask(&board);
    let mut win = vec![0.0f64; NC];
    let mut tot = vec![0.0f64; NC];
    let mut order: Vec<(u32, usize)> = Vec::with_capacity(lb.len());
    for run in runs {
        let bd = base | run;
        order.clear();
        order.extend(lb.iter().filter_map(|&i| {
            let h = bit(COMBOS[i].0) | bit(COMBOS[i].1);
            (h & run == 0).then(|| (eval(bd | h), i))
        }));
        order.sort_unstable();
        // Running weight below each strength, in total and per card, to take blockers out.
        let mut mine: Vec<(u32, usize)> = la
            .iter()
            .filter_map(|&i| {
                let h = bit(COMBOS[i].0) | bit(COMBOS[i].1);
                (h & run == 0).then(|| (eval(bd | h), i))
            })
            .collect();
        mine.sort_unstable();
        let (mut all, mut by) = (0.0f64, [0.0f64; 52]);
        for &(_, i) in &order {
            let w = b[i] as f64;
            all += w;
            by[COMBOS[i].0 as usize] += w;
            by[COMBOS[i].1 as usize] += w;
        }
        let (mut lt, mut lb_, mut le, mut leb) = (0.0f64, [0.0f64; 52], 0.0f64, [0.0f64; 52]);
        let (mut p, mut q) = (0, 0);
        for &(s, i) in &mine {
            while p < order.len() && order[p].0 < s {
                let (j, w) = (order[p].1, b[order[p].1] as f64);
                lt += w;
                lb_[COMBOS[j].0 as usize] += w;
                lb_[COMBOS[j].1 as usize] += w;
                p += 1;
            }
            while q < order.len() && order[q].0 <= s {
                let (j, w) = (order[q].1, b[order[q].1] as f64);
                le += w;
                leb[COMBOS[j].0 as usize] += w;
                leb[COMBOS[j].1 as usize] += w;
                q += 1;
            }
            let (x, y) = (COMBOS[i].0 as usize, COMBOS[i].1 as usize);
            let own = b[i] as f64;
            let t = all - by[x] - by[y] + own;
            let l = lt - lb_[x] - lb_[y];
            // The same combo on the other side always ties with ours.
            let e = le - leb[x] - leb[y] + own - l;
            win[i] += l + e / 2.0;
            tot[i] += t;
        }
    }
    let (mut num_, mut den) = (0.0, 0.0);
    for &i in &la {
        num_ += a[i] as f64 * win[i];
        den += a[i] as f64 * tot[i];
    }
    if den <= 0.0 {
        return Err("these hands share cards, so they cannot meet".into());
    }
    let full = v["combos"].as_bool().unwrap_or(false);
    Ok(json!({
        "equity": num_ / den,
        "combos": if full {
            json!(la.iter().filter(|&&i| tot[i] > 0.0).map(|&i| json!([i, round((win[i] / tot[i]) as f32, 1e3)])).collect::<Vec<_>>())
        } else { Value::Null },
    }))
}

#[cfg(target_arch = "wasm32")]
mod web {
    use super::Engine;
    use std::cell::RefCell;

    thread_local!(static ENGINE: RefCell<Engine> = RefCell::default());

    /// Makes room for this many bytes in one step and leaves it free, or says that there is none (0). Nothing is written, so nothing is used up yet.
    /// Memory that grows bit by bit is copied by some browsers at every step, and then it is there twice.
    #[no_mangle]
    pub extern "C" fn reserve(n: usize) -> i32 {
        let mut v: Vec<u8> = vec![];
        let ok = v.try_reserve_exact(n).is_ok();
        std::hint::black_box(v.as_ptr());
        ok as i32
    }

    #[no_mangle]
    pub extern "C" fn alloc(n: usize) -> *mut u8 {
        Box::leak(vec![0u8; n].into_boxed_slice()).as_mut_ptr()
    }

    /// # Safety
    /// `p` must come from [`alloc`] or [`call`] with the same length.
    #[no_mangle]
    pub unsafe extern "C" fn free(p: *mut u8, n: usize) {
        drop(Box::from_raw(std::ptr::slice_from_raw_parts_mut(p, n)));
    }

    /// # Safety
    /// `p` must point to `n` bytes written by the page.
    #[no_mangle]
    pub unsafe extern "C" fn load(p: *const u8, n: usize) -> i32 {
        ENGINE.with(|e| e.borrow_mut().load(std::slice::from_raw_parts(p, n)).is_ok() as i32)
    }

    /// [`Engine::load_more`]; 0 for a failure.
    /// # Safety
    /// `p` must point to `n` bytes written by the page.
    #[no_mangle]
    pub unsafe extern "C" fn load_more(p: *const u8, n: usize) -> i32 {
        ENGINE.with(|e| e.borrow_mut().load_more(std::slice::from_raw_parts(p, n)).is_ok() as i32)
    }

    /// [`Engine::share`] on raw floats: `n` bytes at `p` in, the result as from [`call`], 0 for a failure.
    /// # Safety
    /// `p` must point to `n` bytes written by the page.
    #[no_mangle]
    pub unsafe extern "C" fn share(op: u32, a: usize, b: usize, p: *const u8, n: usize) -> u64 {
        let data: Vec<f32> = if n == 0 { vec![] } else { std::slice::from_raw_parts(p, n).chunks_exact(4).map(|x| f32::from_le_bytes([x[0], x[1], x[2], x[3]])).collect() };
        let Some(out) = ENGINE.with(|e| e.borrow_mut().share(op, a, b, &data)) else { return 0 };
        let out: Box<[u8]> = out.iter().flat_map(|x| x.to_le_bytes()).collect();
        let len = out.len();
        (Box::leak(out).as_mut_ptr() as u64) << 32 | len as u64
    }

    /// Answer a request; the result is a pointer and a length packed into 64 bits.
    /// # Safety
    /// `p` must point to `n` bytes of UTF-8 written by the page.
    #[no_mangle]
    pub unsafe extern "C" fn call(p: *const u8, n: usize) -> u64 {
        let req = std::str::from_utf8(std::slice::from_raw_parts(p, n)).unwrap_or("");
        let out = ENGINE.with(|e| e.borrow_mut().call(req)).into_bytes().into_boxed_slice();
        let len = out.len();
        (Box::leak(out).as_mut_ptr() as u64) << 32 | len as u64
    }
}
