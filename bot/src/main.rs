use pokey_bot::{abstraction::*, arena, blueprint::Blueprint, bot::*, buckets::Buckets, cards::*, eval, exploit::{Book, Tendency}, game::*, mccfr, rng::Rng, solver::*};
use std::collections::HashMap;
use std::io::{BufRead, Write};
use std::path::{Path, PathBuf};
use std::time::Duration;

type Res<T> = Result<T, String>;

const HELP: &str = "\
pokey-bot: a GTO no-limit hold'em bot for micro and low stakes

  play    Play against the bot           [--players 2] [--stack 100] [--exploit NAME: it studies you under this name]
  advise  Best play in a given spot      --hero BTN --cards AhKh --actions \"f f f r2.5 f c x\" [--board Ts9s2d]
                                         [--players 6] [--stack 100 | --stacks 100,80,...]
                                         [--vs \"BTN=joe,SB=station\": exploit known players or types]
  learn   Study opponents in a past hand --names \"BTN=joe,SB=ann\" --actions \"...\" [--board ...] [--players 6]
  reads   Show what is known about each player
  chart   Preflop chart for a spot       [--actions \"f f\"] [--players 6] [--stack 100]
  solve   Solve a heads-up postflop spot --board Ks7h2d5c --oop RANGE --ip RANGE [--pot 10] [--stack 90] [--time 20]
  arena   Bot-vs-bot match               --lineup blueprint,station,nit,tag,tag,maniac [--deals 20000] [--learn 2000] [--stack 100]
  train   Train the preflop/multiway blueprint  [--minutes 60] [--out data/blueprint.bin]
                                         [--limpers FILE: start from FILE, train only replies to limpers]
                                         [--early FILE: the same for raises from early seats]
                                         [--big FILE: the same for opens to 4 or more big blinds]
                                         [--raised FILE: the same for all pots without limpers]
                                         [--reraised FILE: the same after the flop in 3-bet pots]
                                         [--flops FILE: two players after the flop in any raised pot]
                                         [--pots FILE: --reraised, with every deal in such a pot]
                                         [--whole FILE: --raised and --reraised at once]
                                         [--state FILE: save progress there and go on from it; FILE with ending .stop ends the run]
                                         [--apart flop: in 3-bet pots every hand by itself on the flop, 1.4 GB more]
                                         [--draw ranges: with --pots, deal hands from the ranges of FILE, not the whole deck]
                                         [--deals N: stop after N million deals, not by the clock]

Amounts are big blinds. Actions, in order: f fold, x check, c call, r3 bet or raise TO 3bb on this
street, a all-in. Stacks are listed SB, BB, UTG .. BTN (heads-up: BB, BTN).
Player types for --vs: station, nit, maniac. Reads on named players are kept in data/reads.txt.
Common options: --rake 5 --cap 4 (percent, bb)  --think 1.0 (scales thinking time)  --data data";

struct Args(HashMap<String, String>);

impl Args {
    fn parse(a: &[String]) -> Res<Args> {
        let mut m = HashMap::new();
        let mut it = a.iter();
        while let Some(k) = it.next() {
            let k = k.strip_prefix("--").ok_or_else(|| format!("unexpected '{k}'"))?;
            m.insert(k.to_string(), it.next().ok_or_else(|| format!("--{k} needs a value"))?.clone());
        }
        Ok(Args(m))
    }
    fn only(&self, ok: &[&str]) -> Res<()> {
        match self.0.keys().find(|k| !ok.contains(&k.as_str()) && !["rake", "cap", "think", "data"].contains(&k.as_str())) {
            Some(k) => Err(format!("unknown option --{k}")),
            None => Ok(()),
        }
    }
    fn get(&self, k: &str) -> Option<&str> {
        self.0.get(k).map(String::as_str)
    }
    fn need(&self, k: &str) -> Res<&str> {
        self.get(k).ok_or_else(|| format!("missing --{k}"))
    }
    fn num(&self, k: &str, d: f32) -> Res<f32> {
        match self.get(k) {
            None => Ok(d),
            Some(v) => v.parse().ok().filter(|x: &f32| x.is_finite() && *x >= 0.0).ok_or_else(|| format!("--{k}: bad number '{v}'")),
        }
    }
    fn rake(&self) -> Res<Rake> {
        Ok(Rake { pct: self.num("rake", 5.0)? / 100.0, cap: self.num("cap", 4.0)? * BB as f32 })
    }
    fn settings(&self) -> Res<Settings> {
        let d = Settings::default();
        let t = self.num("think", 1.0)?;
        Ok(Settings { rake: self.rake()?, flop_time: d.flop_time.mul_f32(t), time: d.time.mul_f32(t), multi_time: d.multi_time.mul_f32(t), ..d })
    }
    fn data(&self) -> PathBuf {
        self.get("data").map_or_else(
            || {
                // Work both from bot/ and from the repository root.
                let p = Path::new("data");
                if p.join("blueprint.bin").exists() { p.into() } else { Path::new(env!("CARGO_MANIFEST_DIR")).join("data") }
            },
            PathBuf::from,
        )
    }
    fn blueprint(&self) -> Res<Blueprint> {
        let f = self.data().join("blueprint.bin");
        Blueprint::load(&f).map_err(|e| format!("cannot load {}: {e} (run `train` first)", f.display()))
    }
    fn brain(&self) -> Res<Brain> {
        Ok(Brain { bp: self.blueprint()?, bk: Buckets::load_or_build(&self.data().join("cache")) })
    }
    fn book(&self) -> Res<(PathBuf, Book)> {
        let f = self.data().join("reads.txt");
        match Book::load(&f) {
            Ok(b) => Ok((f, b)),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok((f, Book::default())),
            Err(e) => Err(format!("cannot read {}: {e}", f.display())),
        }
    }
    fn stacks(&self) -> Res<Vec<i32>> {
        let v: Vec<f32> = match self.get("stacks") {
            Some(s) => s.split(',').map(|x| x.trim().parse().map_err(|_| format!("bad stack '{x}'"))).collect::<Res<_>>()?,
            None => vec![self.num("stack", 100.0)?; self.num("players", 6.0)? as usize],
        };
        if !(2..=MAXP).contains(&v.len()) {
            return Err("need 2 to 9 players".into());
        }
        if v.iter().any(|x| !(1.0..=10_000.0).contains(x)) {
            return Err("stacks must be between 1 and 10000 bb".into());
        }
        Ok(v.iter().map(|x| (x * BB as f32).round() as i32).collect())
    }
}

/// Split "BTN=joe,SB=ann" into seats and names.
fn seated(txt: &str, seats: &[&str]) -> Res<Vec<(usize, String)>> {
    txt.split(',')
        .map(|x| {
            let (seat, name) = x.split_once('=').ok_or_else(|| format!("'{x}' should look like BTN=joe"))?;
            let up = seat.trim().to_ascii_uppercase();
            let i = seats.iter().position(|n| *n == up).ok_or_else(|| format!("no seat '{up}'; seats are {}", seats.join(", ")))?;
            if name.trim().is_empty() {
                return Err(format!("no name given for {up}"));
            }
            Ok((i, name.trim().to_string()))
        })
        .collect()
}

fn seat_names(n: usize) -> Vec<&'static str> {
    (0..n).map(|q| position(n, q)).collect()
}

/// Parse an action for the current state, refusing anything the rules do not allow.
fn parse_action(s: &State, t: &str) -> Res<Action> {
    let t = t.to_ascii_lowercase();
    let call = s.to_call();
    match t.as_bytes()[0] {
        b'f' if t.len() == 1 && call > 0 => Ok(Action::Fold),
        b'f' if t.len() == 1 => Err("no bet to fold to; check instead".into()),
        b'x' if t.len() == 1 && call == 0 => Ok(Action::Call),
        b'x' if t.len() == 1 => Err(format!("cannot check facing {} bb", bb(call))),
        b'c' if t.len() == 1 => Ok(Action::Call),
        b'a' if t.len() == 1 => Ok(if s.can_raise() { Action::RaiseTo(s.max_to()) } else { Action::Call }),
        b'r' | b'b' => {
            let x: f32 = t[1..].parse().map_err(|_| format!("bad action '{t}'"))?;
            let to = (x * BB as f32).round() as i32;
            if !s.can_raise() {
                Err("a raise is not possible here".into())
            } else if to < s.min_to() || to > s.max_to() {
                Err(format!("raise must be to between {} and {} bb", bb(s.min_to()), bb(s.max_to())))
            } else {
                Ok(Action::RaiseTo(to))
            }
        }
        _ => Err(format!("unknown action '{t}' (use f, x, c, r<size>, a)")),
    }
}

fn bb(x: i32) -> String {
    let s = format!("{:.2}", x as f32 / BB as f32);
    s.trim_end_matches('0').trim_end_matches('.').to_string()
}

fn say(s: &State, a: Action) -> String {
    match a {
        Action::Fold => "fold".into(),
        Action::Call if s.to_call() == 0 => "check".into(),
        Action::Call => format!("call {}", bb(s.to_call())),
        Action::RaiseTo(x) => {
            let verb = if s.cur_bet == 0 { "bet" } else { "raise to" };
            format!("{verb} {}{}", bb(x), if x == s.max_to() { " (all-in)" } else { "" })
        }
    }
}

const STREET: [&str; 4] = ["preflop", "flop", "turn", "river"];

fn parse_line(a: &Args, stacks: &[i32], names: &[&str]) -> Res<(Vec<Action>, State)> {
    let toks = a.get("actions").unwrap_or("").split(|c: char| c.is_whitespace() || c == ',' || c == '/').filter(|t| !t.is_empty());
    let mut s = State::new(stacks);
    let mut acts = vec![];
    for (i, t) in toks.enumerate() {
        if s.done {
            return Err(format!("the hand is already over before action {} ('{t}')", i + 1));
        }
        let x = parse_action(&s, t).map_err(|e| format!("action {} ({} {t}): {e}", i + 1, names[s.to_act as usize]))?;
        acts.push(x);
        s.apply(x);
    }
    Ok((acts, s))
}

/// Deal the bot whatever board cards its street needs.
fn deal(b: &mut Bot, board: &[Card]) {
    let want = [0, 3, 4, 5][b.state.street as usize];
    let shown = b.board.len();
    if want > shown {
        b.on_board(&board[shown..want]);
    }
}

fn learn(a: &Args) -> Res<()> {
    a.only(&["names", "actions", "board", "players", "stack", "stacks"])?;
    let stacks = a.stacks()?;
    let names = seat_names(stacks.len());
    let who = seated(a.need("names")?, &names)?;
    let board = parse_cards(a.get("board").unwrap_or(""))?;
    let (acts, end) = parse_line(a, &stacks, &names)?;
    let want = [0, 3, 4, 5][end.street as usize];
    if board.len() < want {
        return Err(format!("the hand reaches the {}, so --board needs {want} cards, not {}", STREET[end.street as usize], board.len()));
    }
    let (file, mut book) = a.book()?;
    let brain = a.brain()?;
    let mut b = Bot::new(&brain, Settings { search: false, ..a.settings()? }, 1);
    // We only watch: no seat is ours.
    b.new_hand(&stacks, stacks.len(), [0, 1]);
    for x in acts {
        deal(&mut b, &board);
        b.on_action(x);
    }
    for (seat, name) in who {
        let t = book.0.entry(name.clone()).or_default();
        b.sights.iter().filter(|x| x.0 == seat).for_each(|x| t.observe(&x.1));
        println!("{name}: {} actions seen, {}", t.seen, t.describe());
    }
    book.save(&file).map_err(|e| format!("cannot write {}: {e}", file.display()))
}

fn reads(a: &Args) -> Res<()> {
    a.only(&[])?;
    let (file, book) = a.book()?;
    if book.0.is_empty() {
        println!("no reads yet in {} (use `learn`, or `play --exploit NAME`)", file.display());
    }
    book.0.iter().for_each(|(n, t)| println!("{n}: {} actions seen, {}", t.seen, t.describe()));
    Ok(())
}

fn advise(a: &Args) -> Res<()> {
    a.only(&["hero", "cards", "actions", "board", "players", "stack", "stacks", "vs"])?;
    let stacks = a.stacks()?;
    let names = seat_names(stacks.len());
    let hero = a.need("hero")?.to_ascii_uppercase();
    let hero = names.iter().position(|n| *n == hero).ok_or_else(|| format!("--hero must be one of {}", names.join(", ")))?;
    let cards = parse_cards(a.need("cards")?)?;
    let board = parse_cards(a.get("board").unwrap_or(""))?;
    if cards.len() != 2 {
        return Err("--cards needs exactly two cards".into());
    }
    if let Some(c) = cards.iter().find(|c| board.contains(c)) {
        return Err(format!("{} is both in hand and on the board", card_name(*c)));
    }
    // Check the whole hand before spending time on it.
    let (acts, s) = parse_line(a, &stacks, &names)?;
    if s.done {
        return Err("the hand is over; there is nothing to decide".into());
    }
    if s.to_act as usize != hero {
        return Err(format!("it is {}'s turn on the {}, not {}'s", names[s.to_act as usize], STREET[s.street as usize], names[hero]));
    }
    let want = [0, 3, 4, 5][s.street as usize];
    if board.len() != want {
        return Err(format!("the action is on the {}, so --board needs {want} cards, not {}", STREET[s.street as usize], board.len()));
    }
    let mut foes = vec![None; stacks.len()];
    if let Some(vs) = a.get("vs") {
        let book = a.book()?.1;
        for (seat, name) in seated(vs, &names)? {
            if seat == hero {
                return Err(format!("--vs names your own seat, {}", names[hero]));
            }
            // A saved player wins over a type of the same name.
            let t = book.0.get(&name).cloned().or_else(|| Tendency::typical(&name));
            foes[seat] = Some(t.ok_or_else(|| format!("no reads on '{name}' (use `learn`, or a type: station, nit, maniac)"))?);
        }
    }
    let brain = a.brain()?;
    let mut b = Bot::new(&brain, a.settings()?, 1);
    b.new_hand(&stacks, hero, [cards[0], cards[1]]);
    b.foes = foes;
    for x in acts {
        deal(&mut b, &board);
        // Working out our own past strategy keeps our range honest for the solver.
        if b.state.to_act as usize == hero && b.state.street > 0 {
            b.decide();
        }
        b.on_action(x);
    }
    deal(&mut b, &board);
    let d = b.decide();
    println!("{} with {} on the {}, pot {} bb, {} to call", names[hero], cards_name(&cards), STREET[s.street as usize], bb(s.pot()), bb(s.to_call()));
    for (x, p) in &d.mix {
        println!("  {:>5.1}%  {}", p * 100.0, say(&s, *x));
    }
    println!("play: {}   (from {})", say(&s, d.action), format!("{:?}", d.source).to_lowercase());
    Ok(())
}

fn chart(a: &Args) -> Res<()> {
    a.only(&["actions", "players", "stack", "stacks"])?;
    let stacks = a.stacks()?;
    let names = seat_names(stacks.len());
    let mut s = State::new(&stacks);
    for t in a.get("actions").unwrap_or("").split_whitespace() {
        let x = parse_action(&s, t)?;
        s.apply(x);
        if s.done || s.street > 0 {
            return Err("charts are for preflop spots".into());
        }
    }
    let bp = a.blueprint()?;
    let m = bp.menu(&s);
    println!("{} to act, {} bb to call", names[s.to_act as usize], bb(s.to_call()));
    for i in 0..m.n {
        let (txt, f) = bp.chart(&s, |x| x == m.abs[i]);
        if m.abs[i] != Abs::Fold {
            println!("\n{} - {:.1}% of hands (suited above the diagonal)\n{txt}", say(&s, m.act[i]), f * 100.0);
        }
    }
    Ok(())
}

fn solve(a: &Args) -> Res<()> {
    a.only(&["board", "oop", "ip", "pot", "stack", "time", "target"])?;
    let board = parse_cards(a.need("board")?)?;
    if !(3..=5).contains(&board.len()) {
        return Err("--board needs 3 to 5 cards".into());
    }
    let c = |x: f32| (x * BB as f32).round() as i32;
    let spot = Spot {
        board,
        pot: c(a.num("pot", 6.0)?),
        stacks: [c(a.num("stack", 97.0)?); 2],
        bets: [0; 2],
        to_act: 0,
        raises: 0,
        ranges: [parse_range(a.need("oop")?)?, parse_range(a.need("ip")?)?],
        rake: a.rake()?,
    };
    if spot.pot <= 0 {
        return Err("--pot must be positive".into());
    }
    let flop = spot.board.len() == 3;
    let sizes = if flop {
        // Keep an exact flop tree within reach of a normal machine.
        Sizes { bet: [vec![0.33, 0.75], vec![0.75], vec![0.75]], raise: [vec![0.75], vec![0.75], vec![]], allin_spr: 1.5, max_raises: 2 }
    } else {
        Sizes::default()
    };
    let mut s = Solver::new(spot, &sizes, &[]).ok_or("one of the ranges is empty on this board")?;
    let gb = s.memory() as f32 / 1e9;
    println!("tree needs about {gb:.1} GB");
    if gb > 8.0 {
        return Err("too large; use narrower ranges or a shorter stack".into());
    }
    let ex = s.solve(5000, Duration::from_secs_f32(a.num("time", if flop { 120.0 } else { 20.0 })?), a.num("target", 0.3)? / 100.0);
    println!("{} iterations, exploitable for {:.2}% of the pot", s.iters, ex * 100.0);
    println!("EV: OOP {:.2} bb, IP {:.2} bb", s.ev(0) / BB as f32, s.ev(1) / BB as f32);
    let show = |name: &str, path: &[usize]| {
        let acts = &s.at(path).acts;
        let label = |x: &Act| match x {
            Act::Fold => "fold".to_string(),
            Act::Call => "check".to_string(),
            Act::To(x) => format!("bet {}", bb(*x)),
        };
        println!("\n{name}: {}", acts.iter().map(label).collect::<Vec<_>>().join(" / "));
        let mut by: HashMap<usize, (f32, Vec<f32>)> = HashMap::new();
        let mut all = (0.0, vec![0.0; acts.len()]);
        for (c, w, p) in s.range_strategy(path) {
            let e = by.entry(CLASS[c] as usize).or_insert((0.0, vec![0.0; acts.len()]));
            for t in [e, &mut all] {
                t.0 += w;
                t.1.iter_mut().zip(&p).for_each(|(x, y)| *x += w * y);
            }
        }
        let line = |t: &(f32, Vec<f32>)| t.1.iter().map(|x| format!("{:>6.1}", x / t.0 * 100.0)).collect::<String>();
        println!("  all  {}", line(&all));
        let mut v: Vec<_> = by.into_iter().collect();
        v.sort_by_key(|x| std::cmp::Reverse((x.0 / 13).max(x.0 % 13) * 1000 + x.0));
        v.iter().for_each(|(c, t)| println!("  {:<4} {}", class_name(*c), line(t)));
    };
    show("OOP first action", &[]);
    show("IP after a check", &[0]);
    Ok(())
}

fn arena_cmd(a: &Args) -> Res<()> {
    a.only(&["lineup", "deals", "learn", "stack", "seed"])?;
    let line: Vec<arena::Kind> = a.need("lineup")?.split(',').map(|x| arena::Kind::parse(x.trim())).collect::<Res<_>>()?;
    if !(2..=MAXP).contains(&line.len()) {
        return Err("a lineup needs 2 to 9 players".into());
    }
    let brain = a.brain()?;
    let deals = (a.num("deals", 20000.0)? as usize).max(2);
    let r = arena::play(&brain, &line, deals, a.num("learn", 2000.0)? as usize, (a.num("stack", 100.0)? * BB as f32) as i32, &a.settings()?, a.num("seed", 1.0)? as u64);
    println!("{} hands (each deal replayed from every seat)", r.hands);
    for (k, (m, e)) in line.iter().zip(&r.rate) {
        println!("  {:<10} {:>8.1} bb/100  (95% range {:.1} to {:.1})", format!("{k:?}"), m, m - 1.96 * e, m + 1.96 * e);
    }
    if r.reads.iter().any(|t| t.seen > 0) {
        println!("reads:");
        for (k, t) in line.iter().zip(&r.reads).filter(|x| x.1.seen > 0) {
            println!("  {:<10} {} actions: {}", format!("{k:?}"), t.seen, t.describe());
        }
    }
    Ok(())
}

fn play(a: &Args) -> Res<()> {
    a.only(&["players", "stack", "exploit"])?;
    let me = a.get("exploit");
    let (file, mut book) = a.book()?;
    let n = a.num("players", 2.0)? as usize;
    let stack = (a.num("stack", 100.0)? * BB as f32) as i32;
    if !(2..=MAXP).contains(&n) || stack < BB {
        return Err("need 2 to 9 players and at least 1 bb".into());
    }
    let brain = a.brain()?;
    let set = a.settings()?;
    let names = seat_names(n);
    let seed = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(1, |d| d.as_nanos() as u64);
    let mut r = Rng::new(seed);
    let mut you = r.below(n);
    let mut total = 0.0;
    let mut count = 0;
    println!("Actions: f fold, x check, c call, r3 raise to 3 bb, a all-in, q quit. Amounts in bb.");
    loop {
        let mut deck: Vec<u8> = (0..52).collect();
        r.partial_shuffle(&mut deck, 5 + 2 * n);
        let cards = |p: usize| [deck[5 + 2 * p], deck[6 + 2 * p]];
        let stacks = vec![stack; n];
        let mut s = State::new(&stacks);
        let mut bots: Vec<Bot> = (0..n)
            .map(|p| {
                let mut b = Bot::new(&brain, set.clone(), r.next_u64());
                b.new_hand(&stacks, p, cards(p));
                b.foes[you] = me.and_then(|m| book.0.get(m).cloned());
                b
            })
            .collect();
        println!("\n--- hand {} --- you are {} with {}", count + 1, names[you], cards_name(&cards(you)));
        let mut shown = 0;
        while !s.done {
            let want = [0, 3, 4, 5][s.street as usize];
            if want > shown {
                bots.iter_mut().for_each(|b| b.on_board(&deck[shown..want]));
                shown = want;
                println!("  {}: {}   pot {}", STREET[s.street as usize], cards_name(&deck[..want]), bb(s.pot()));
            }
            let p = s.to_act as usize;
            let act = if p == you {
                loop {
                    print!("  your move (pot {}, {} to call): ", bb(s.pot()), bb(s.to_call()));
                    let _ = std::io::stdout().flush();
                    let mut l = String::new();
                    let got = std::io::stdin().lock().read_line(&mut l).map_err(|e| e.to_string())?;
                    let l = l.trim();
                    if got == 0 || l == "q" {
                        println!("\n{count} hands, you are {:+.1} bb", total);
                        return Ok(());
                    }
                    if l.is_empty() {
                        continue;
                    }
                    match parse_action(&s, l) {
                        Ok(x) => break x,
                        Err(e) => println!("  {e}"),
                    }
                }
            } else {
                bots[p].decide().action
            };
            println!("  {} {}", if p == you { "you" } else { names[p] }, say(&s, act));
            s.apply(act);
            for (q, b) in bots.iter_mut().enumerate() {
                if q != you && (s.is_live(q) || q == p) {
                    b.on_action(act);
                }
            }
        }
        if let Some(m) = me {
            // Whoever stayed in longest saw the most.
            let seen = (0..n).filter(|&p| p != you).map(|p| bots[p].sights.iter().filter(|x| x.0 == you)).max_by_key(|x| x.clone().count());
            let t = book.0.entry(m.to_string()).or_default();
            seen.into_iter().flatten().for_each(|x| t.observe(&x.1));
            book.save(&file).map_err(|e| format!("cannot write {}: {e}", file.display()))?;
        }
        let bd = eval::mask(&deck[..5]);
        let st: Vec<u32> = (0..n).map(|p| eval::eval(bd | eval::mask(&cards(p)))).collect();
        if s.live() > 1 {
            println!("  board: {}", cards_name(&deck[..5]));
            for p in (0..n).filter(|&p| s.is_live(p)) {
                println!("  {} shows {} ({})", names[p], cards_name(&cards(p)), eval::category(st[p]));
            }
        }
        let net = s.payoffs(&st, set.rake)[you] / BB as f32;
        total += net;
        count += 1;
        println!("  you {} {:.1} bb (total {:+.1})", if net >= 0.0 { "win" } else { "lose" }, net.abs(), total);
        you = (you + n - 1) % n;
    }
}

fn run() -> Res<()> {
    let argv: Vec<String> = std::env::args().skip(1).collect();
    let Some(cmd) = argv.first() else {
        println!("{HELP}");
        return Ok(());
    };
    if ["help", "--help", "-h"].contains(&cmd.as_str()) {
        println!("{HELP}");
        return Ok(());
    }
    let a = Args::parse(&argv[1..])?;
    match cmd.as_str() {
        "advise" => advise(&a),
        "learn" => learn(&a),
        "reads" => reads(&a),
        "chart" => chart(&a),
        "solve" => solve(&a),
        "arena" => arena_cmd(&a),
        "play" => play(&a),
        "train" => {
            a.only(&["minutes", "deals", "out", "seed", "limpers", "early", "big", "raised", "reraised", "pots", "flops", "whole", "state", "apart", "draw"])?;
            let bk = Buckets::load_or_build(&a.data().join("cache"));
            let out = a.get("out").map_or_else(|| a.data().join("blueprint.bin"), PathBuf::from);
            let cfg = mccfr::Config {
                state: a.get("state").map(PathBuf::from),
                draw: match a.get("draw") {
                    None => false,
                    Some("ranges") if a.get("pots").is_some() => true,
                    Some(x) => return Err(format!("--draw: only 'ranges' is known, and only with --pots, not '{x}'")),
                },
                apart: match a.get("apart") {
                    None => false,
                    Some("flop") => true,
                    Some(x) => return Err(format!("--apart: only 'flop' is known, not '{x}'")),
                },
                minutes: a.num("minutes", 60.0)?,
                deals: a.get("deals").map(|_| a.num("deals", 0.0)).transpose()?.map(|x| (x * 1e6) as usize),
                rake: a.rake()?,
                threads: std::thread::available_parallelism().map_or(4, |n| n.get()),
                seed: a.num("seed", 1.0)? as u64,
                part: [("limpers", mccfr::Part::Limped), ("early", mccfr::Part::Early), ("big", mccfr::Part::Big), ("raised", mccfr::Part::Raised), ("reraised", mccfr::Part::Reraised), ("pots", mccfr::Part::Pots), ("flops", mccfr::Part::Flops), ("whole", mccfr::Part::Whole)]
                    .into_iter()
                    .find_map(|(name, part)| a.get(name).map(|f| (part, f)))
                    .map(|(part, f)| Blueprint::load(std::path::Path::new(f)).map(|b| (part, b)).map_err(|e| format!("cannot load {f}: {e}")))
                    .transpose()?,
            };
            mccfr::train(&bk, &cfg, &out).map_err(|e| e.to_string())
        }
        _ => Err(format!("unknown command '{cmd}'\n\n{HELP}")),
    }
}

fn main() {
    if let Err(e) = run() {
        eprintln!("error: {e}");
        std::process::exit(1);
    }
}
