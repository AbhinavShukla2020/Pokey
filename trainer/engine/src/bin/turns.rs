//! Every turn card behind stored flops, for the turn report in Study (trainer/turns.mjs reads what this writes):
//! `turns OUT_DIR FILE.bin.. [--lines 0.0,0.1.1] [--target 0.002] [--river 0.5,1.3] [--cards Th,9c]`
//!
//! It starts from the ranges a stored flop line ends with and solves each turn the way the app does (`TURN` and `LATE` in web/js/tree.js):
//! bets of 50, 100 and 150% and a raise on the turn, two bets and a raise behind it on the river. OUT_DIR gets a file of the same name in the
//! same form, with the flop's own decisions, and for every card the first decision, the raiser's after a check and the answers to its bets.
//! Of cards that only differ by suits that are alike on the flop one is solved; `like` in the head says how many it stands for.
//! A file that is there is not solved again. Lines the flop solution takes in less than 5% of the cases at any step are left out (RARE in model.js).
use flate2::{read::GzDecoder, write::GzEncoder, Compression};
use pokey_bot::cards::*;
use pokey_bot::game::Rake;
use pokey_bot::solver::*;
use serde_json::{json, Value};
use std::collections::HashMap;
use std::io::{Read, Write};
use std::path::Path;
use std::time::{Duration, Instant};

const RARE: f64 = 0.05;

struct Flop {
    head: Value,
    data: Vec<u8>,
    hands: [Vec<usize>; 2],
}

fn read(file: &Path) -> Flop {
    let raw = std::fs::read(file).unwrap();
    let mut b = vec![];
    if raw[0] == 0x1f { GzDecoder::new(&raw[..]).read_to_end(&mut b).unwrap(); } else { b = raw; }
    let n = u32::from_le_bytes(b[..4].try_into().unwrap()) as usize;
    let head: Value = serde_json::from_slice(&b[4..4 + n]).unwrap();
    let hands = [0, 1].map(|p| head["hands"][p].as_array().unwrap().iter().map(|x| x.as_u64().unwrap() as usize).collect());
    Flop { head, data: b[4 + n..].to_vec(), hands }
}

impl Flop {
    fn node(&self, steps: &[usize]) -> Option<&Value> {
        self.head["nodes"].as_array().unwrap().iter().find(|n| n["s"].as_array().unwrap().iter().map(|x| x.as_u64().map(|x| x as usize)).eq(steps.iter().map(|&s| Some(s))))
    }
    /// Both ranges after a line, and the chips each player has put in. None where the line is not one, does not end in a call or two checks, or is rare.
    fn end(&self, line: &[usize]) -> Option<([Range; 2], i32)> {
        let mut out = [0, 1].map(|p| {
            let mut r: Range = vec![0.0; NC];
            self.hands[p].iter().zip(self.head["weights"][p].as_array().unwrap()).for_each(|(&c, w)| r[c] = w.as_f64().unwrap() as f32 / 1000.0);
            r
        });
        let mut put = 0.0f64;
        for k in 0..line.len() {
            let n = self.node(&line[..k])?;
            let (p, i, na) = (n["p"].as_u64().unwrap() as usize, line[k], n["acts"].as_array().unwrap().len());
            if n["mix"][i].as_f64()? < RARE || n["acts"][i]["t"] == "f" { return None; }
            put = put.max(n["acts"][i]["to"].as_f64().unwrap_or(0.0));
            let (off, nh) = (n["off"].as_u64().unwrap() as usize, self.hands[p].len());
            for (h, &c) in self.hands[p].iter().enumerate() {
                let all: u32 = (0..na).map(|a| self.data[off + a * nh + h] as u32).sum();
                out[p][c] *= self.data[off + i * nh + h] as f32 / all.max(1) as f32;
            }
        }
        if self.node(line).is_some() { return None; } // the flop goes on
        Some((out, (put * 100.0).round() as i32))
    }
}

/// Cards of the deck with how many each stands for. Suits are alike when the board has the same ranks in them: ranges before the flop know no suits, and
/// check.mjs holds stored flops to playing such hands alike.
fn deck(board: &[Card]) -> Vec<(Card, usize)> {
    let on = |s: usize| { let mut r: Vec<usize> = board.iter().filter(|&&c| suit(c) == s).map(|&c| rank(c)).collect(); r.sort(); r };
    let twin = |s: usize| (0..=s).find(|&t| on(t) == on(s)).unwrap();
    let mut out: Vec<(Card, usize)> = vec![];
    for c in (0..52u8).filter(|c| !board.contains(c)) {
        match out.iter_mut().find(|(d, _)| rank(*d) == rank(c) && twin(suit(*d)) == twin(suit(c))) {
            Some(x) => x.1 += 1,
            None => out.push((c, 1)),
        }
    }
    out
}

fn main() {
    let a: Vec<String> = std::env::args().skip(1).collect();
    let opt = |k: &str| a.iter().position(|x| x == k).map(|i| a[i + 1].clone());
    let files: Vec<&String> = a[1..].iter().filter(|x| x.ends_with(".bin")).collect();
    let nums = |s: String| -> Vec<f32> { s.split(',').map(|x| x.parse().unwrap()).collect() };
    let target = opt("--target").map_or(0.002, |x| x.parse().unwrap());
    let river = opt("--river").map_or(vec![0.5, 1.3], nums);
    let only: Option<Vec<Card>> = opt("--cards").map(|x| x.split(',').map(|c| parse_cards(c).unwrap()[0]).collect());
    let lines: Vec<Vec<usize>> = opt("--lines").unwrap_or("0.0,0.1.1,0.2.1,0.3.1".into()).split(',').map(|l| l.split('.').map(|x| x.parse().unwrap()).collect()).collect();
    let sizes = Sizes { bet: [vec![], vec![0.5, 1.0, 1.5], river.clone()], raise: [vec![], vec![0.75], vec![0.75]], allin_spr: 1.5, max_raises: 2 };
    std::fs::create_dir_all(&a[0]).unwrap();
    for file in files {
        let to = Path::new(&a[0]).join(Path::new(file).file_name().unwrap());
        if to.exists() { continue; }
        let f = read(Path::new(file));
        let t0 = Instant::now();
        let board = parse_cards(f.head["board"].as_str().unwrap()).unwrap();
        let ch = |k: &str| (f.head[k].as_f64().unwrap() * 100.0).round() as i32;
        let (pot, stack) = (ch("pot"), ch("stack"));
        let mut data = f.data.clone();
        let mut nodes = f.head["nodes"].as_array().unwrap().clone();
        let (mut worst, mut solved, mut most, mut skipped) = (0.0f32, 0, 0.0f64, vec![]);
        let mut like: HashMap<String, usize> = HashMap::new();
        for line in &lines {
            let Some((ranges, put)) = f.end(line) else { skipped.push(line.iter().map(|x| x.to_string()).collect::<Vec<_>>().join(".")); continue };
            for (card, times) in deck(&board) {
                if only.as_ref().is_some_and(|l| !l.contains(&card)) { continue; }
                like.insert(card_name(card), times);
                // As in tree.js: hands under a hundredth of the commonest one are left out.
                let ranges = ranges.clone().map(|mut r| {
                    for c in 0..NC { if COMBOS[c].0 == card || COMBOS[c].1 == card { r[c] = 0.0; } }
                    let top = r.iter().copied().fold(0.0, f32::max);
                    r.iter_mut().for_each(|x| *x = if *x > top * 0.01 { *x / top } else { 0.0 });
                    r
                });
                let spot = Spot { board: [&board[..], &[card]].concat(), pot: pot + 2 * put, stacks: [stack - put; 2], bets: [0; 2], to_act: 0, raises: 0, ranges, rake: Rake::MICRO };
                let mut s = Solver::new(spot, &sizes, &[]).expect("a range is empty");
                most = most.max(s.memory() as f64 / 1e6);
                let ex = s.solve(4000, Duration::from_secs(600), target);
                worst = worst.max(ex);
                solved += 1;
                // The first decision, the one after a check, and the answers to the bets there.
                let mut save = |steps: &[usize]| -> Option<Vec<Act>> {
                    let pr = s.prospects(&steps.iter().map(|&i| Step::Act(i)).collect::<Vec<_>>())?;
                    let (p, na) = (pr.player, pr.acts.len());
                    let facing = pr.acts[0] == Act::Fold;
                    let by: HashMap<usize, &ProbeHand> = pr.hands.iter().map(|h| (h.combo, h)).collect();
                    let rows: Vec<Option<&&ProbeHand>> = f.hands[p].iter().map(|c| by.get(c)).collect();
                    let off = data.len();
                    for a in 0..na { data.extend(rows.iter().map(|h| h.map_or(0, |h| (h.strategy[a] * 200.0).round() as u8))); }
                    for a in 0..na { for h in &rows { data.extend(h.map_or(i16::MIN, |h| (h.values[a] + pr.put[p] as f32).round().clamp(-32000.0, 32000.0) as i16).to_le_bytes()); } }
                    let mut way: Vec<Value> = line.iter().map(|x| json!(x)).collect();
                    way.push(json!(card_name(card)));
                    way.extend(steps.iter().map(|x| json!(x)));
                    let act = |a: &Act| match a { Act::Fold => json!({"t": "f"}), Act::Call => json!({"t": if facing { "c" } else { "x" }}), Act::To(x) => json!({"t": if facing { "r" } else { "b" }, "to": *x as f64 / 100.0}) };
                    nodes.push(json!({"s": way, "p": p, "acts": pr.acts.iter().map(act).collect::<Vec<_>>(), "off": off}));
                    Some(pr.acts.clone())
                };
                save(&[]);
                for i in 1..save(&[0]).map_or(0, |x| x.len()) { save(&[0, i]); }
            }
        }
        let mut head = f.head.clone();
        head["nodes"] = json!(nodes);
        head["turn_exploit"] = json!(worst);
        head["turn_target"] = json!(target);
        let river: Vec<f64> = river.iter().map(|x| (*x as f64 * 100.0).round() / 100.0).collect();
        head["turn_betting"] = json!({"bet": [[0.5, 1.0, 1.5], river], "raise": [[0.75], [0.75]]});
        head["like"] = json!(like);
        let h = head.to_string();
        let part = to.with_extension("part");
        let mut z = GzEncoder::new(std::fs::File::create(&part).unwrap(), Compression::new(6));
        z.write_all(&(h.len() as u32).to_le_bytes()).unwrap();
        z.write_all(h.as_bytes()).unwrap();
        z.write_all(&data).unwrap();
        z.finish().unwrap();
        std::fs::rename(&part, &to).unwrap();
        println!("{}", json!({"id": f.head["id"], "turns": solved, "secs": t0.elapsed().as_secs_f64(), "mb": most, "worst": worst, "left_out": skipped}));
    }
}
