#!/usr/bin/env python3
"""Collects what the cloud needs to build the library program, and nothing else, and looks through it for private things.

    package.py OUT_DIR PREFLOP.bin [COMMIT]

COMMIT is the source of the library program: a64f024 made the files the app will ship (16-bit tables, checks of every flop). Its
program cannot be asked for a single flop, so the option --flops is added to the copy; it only leaves flops out."""
import io, json, hashlib, pathlib, shutil, subprocess, sys, tarfile

sys.path.insert(0, str(pathlib.Path(__file__).parent))
import guard, quicker, turn_notes

FILES = ["bot/Cargo.toml", "bot/Cargo.lock", "bot/src", "bot/exact/Cargo.toml", "bot/exact/build.rs", "bot/exact/src", "trainer/library.json", "trainer/engine/Cargo.toml", "trainer/engine/Cargo.lock", "trainer/engine/build.rs", "trainer/engine/src"]


KEEP = r"""    /// So many rounds, without asking how far it is.
    pub fn run_rounds(&mut self, n: u32) {
        for _ in 0..n {
            let ctx = Ctx::cfr(self.iters);
            (0..2).for_each(|p| drop(self.run(p, &ctx)));
            self.iters += 1;
        }
    }

    /// Everything learned so far, to a file. `what` names the spot; [`Solver::load_tables`] wants the same.
    pub fn save_tables(&self, file: &std::path::Path, what: &str) -> std::io::Result<()> {
        use std::io::Write;
        let new = file.with_extension("new");
        let mut f = std::io::BufWriter::with_capacity(1 << 20, std::fs::File::create(&new)?);
        f.write_all(&(what.len() as u32).to_le_bytes())?;
        f.write_all(what.as_bytes())?;
        f.write_all(&self.iters.to_le_bytes())?;
        for s in self.stores.iter().flatten() {
            let s = s.lock().unwrap();
            for n in [s.regret.len(), s.avg.len(), s.regret16.len(), s.avg16.len(), s.scale.len()] {
                f.write_all(&(n as u64).to_le_bytes())?;
            }
            s.regret.iter().chain(&s.avg).chain(s.scale.iter().flatten()).try_for_each(|x| f.write_all(&x.to_le_bytes()))?;
            s.regret16.iter().try_for_each(|x| f.write_all(&x.to_le_bytes()))?;
            s.avg16.iter().try_for_each(|x| f.write_all(&x.to_le_bytes()))?;
        }
        f.write_all(b"whole")?;
        f.into_inner().map_err(|e| e.into_error())?.sync_all()?;
        std::fs::rename(&new, file)
    }

    /// Goes on from such a file. Leaves the solver as it was if the file is not whole or is for another spot.
    pub fn load_tables(&mut self, file: &std::path::Path, what: &str) -> std::io::Result<()> {
        use std::io::{Error, Read, Seek, SeekFrom};
        let mut raw = std::fs::File::open(file)?;
        let mut end = [0u8; 5];
        raw.seek(SeekFrom::End(-5))?;
        raw.read_exact(&mut end)?;
        if &end != b"whole" {
            return Err(Error::other("not whole"));
        }
        raw.seek(SeekFrom::Start(0))?;
        let mut f = std::io::BufReader::with_capacity(1 << 20, raw);
        let (mut two, mut four, mut eight) = ([0u8; 2], [0u8; 4], [0u8; 8]);
        f.read_exact(&mut four)?;
        let mut name = vec![0; (u32::from_le_bytes(four) as usize).min(4096)];
        f.read_exact(&mut name)?;
        if name != what.as_bytes() {
            return Err(Error::other("for something else"));
        }
        f.read_exact(&mut four)?;
        let iters = u32::from_le_bytes(four);
        for s in self.stores.iter_mut().flatten() {
            let s = s.get_mut().unwrap();
            // Tables come into being with the first round that needs them, so here they are made as they were.
            let mut n = [0usize; 5];
            for x in n.iter_mut() {
                f.read_exact(&mut eight)?;
                *x = u64::from_le_bytes(eight) as usize;
            }
            (s.regret, s.avg, s.regret16, s.avg16, s.scale) = (vec![0.0; n[0]], vec![0.0; n[1]], vec![0; n[2]], vec![0; n[3]], vec![[0.0; 2]; n[4]]);
            for x in s.regret.iter_mut().chain(&mut s.avg).chain(s.scale.iter_mut().flatten()) {
                f.read_exact(&mut four)?;
                *x = f32::from_le_bytes(four);
            }
            for x in s.regret16.iter_mut() {
                f.read_exact(&mut two)?;
                *x = i16::from_le_bytes(two);
            }
            for x in s.avg16.iter_mut() {
                f.read_exact(&mut two)?;
                *x = u16::from_le_bytes(two);
            }
        }
        self.iters = iters;
        *self.worth.lock().unwrap() = [None; 2];
        *self.gain.lock().unwrap() = None;
        Ok(())
    }

    /// Turn a finished equilibrium into a best answer to an opponent who leans away from it.
"""

KEEP_TEST = r"""    /// Stopped, kept and taken up again, a solve ends with the same numbers to the last bit.
    #[test]
    fn kept_tables_go_on_as_if_nothing_had_been() {
        for width in [Width::Full, Width::Half] {
            let sizes = Sizes { bet: [vec![], vec![0.5, 1.0], vec![0.75]], raise: [vec![], vec![0.75], vec![0.75]], allin_spr: 1.5, max_raises: 2 };
            let fresh = || Solver::new(spot("AcJsTs8s", "22+,A2s+,KTs+,QTs+,ATo+,KJo+", "22+,A2s+,K9s+,Q9s+,A9o+,KTo+,QJo", 550, 9750), &sizes, &[]).unwrap().with_width(width);
            let file = std::env::temp_dir().join(format!("kept-{}-{width:?}", std::process::id()));
            let (mut a, mut b, mut c) = (fresh(), fresh(), fresh());
            a.run_rounds(60);
            b.run_rounds(35);
            b.save_tables(&file, "this one").unwrap();
            assert!(c.load_tables(&file, "another").is_err() && c.iters == 0);
            c.load_tables(&file, "this one").unwrap();
            c.run_rounds(25);
            let _ = std::fs::remove_file(&file);
            assert_eq!(c.iters, 60);
            assert_eq!(a.exploitability().to_bits(), c.exploitability().to_bits());
            let all = |s: &Solver| s.prospects(&[]).unwrap().hands.iter().flat_map(|h| h.strategy.iter().chain(&h.values).map(|x| x.to_bits()).collect::<Vec<_>>()).collect::<Vec<_>>();
            assert_eq!(all(&a), all(&c));
        }
    }

    /// Two solvers that each do some of the rivers find what one finds"""


def once(text, old, new):
    assert text.count(old) == 1, f"library.rs changed near {old!r}"
    return text.replace(old, new)


def main(out, charts, commit="a64f0245c3bab0bc9b4e939dde938158937a5ba5"):
    out = pathlib.Path(out).resolve()
    if out.exists() and any(out.iterdir()):
        sys.exit(f"{out} is not empty")
    root = subprocess.run(["git", "rev-parse", "--show-toplevel"], cwd=pathlib.Path(__file__).parent, capture_output=True, text=True, check=True).stdout.strip()
    tar = subprocess.run(["git", "archive", commit, *FILES], cwd=root, capture_output=True, check=True).stdout
    source = out / "source"
    source.mkdir(parents=True)
    tarfile.open(fileobj=io.BytesIO(tar)).extractall(source, filter="data")
    lib = source / "trainer/engine/src/bin/library.rs"
    t = lib.read_text()
    if '"--flops"' not in t:
        t = once(t, '"--max-mb", "--full"', '"--max-mb", "--flops", "--full"')
        t = once(t, '    let only = opt("--only");\n', '    let only = opt("--only");\n    let some = opt("--flops");\n')
        t = once(t, "        for (k, flop) in flops.iter().enumerate().take(n) {\n", "        for (k, flop) in flops.iter().enumerate().take(n) {\n            if some.as_ref().is_some_and(|o| !o.split(',').any(|y| y == *flop)) {\n                continue;\n            }\n")
    # The check for look-alike hands took suits for alike that became so only with the turn card. Such hands came there in different ways and may
    # play apart: ThTc6c Td was refused although nothing was wrong. Only suits that were alike on the flop too have to agree.
    if "alike on the flop" not in t:
        t = once(t, "    let alike = suits_alike(cards);\n", """    // Suits that only the turn made alike came there in different ways: only those alike on the flop as well have to agree.
    let flop = suits_alike(&cards[..3]);
    let alike: Vec<(u8, u8)> = suits_alike(cards).into_iter().filter(|x| flop.contains(x)).collect();
""")
        t = once(t, "        assert_eq!(suits_alike(&board), [(1, 2)]);\n", """        // The ten of diamonds makes hearts and diamonds alike, but the flop had only the ten of hearts.
        let late = parse_cards("ThTc6cTd").unwrap();
        let apart = [hand("4c4d", [0.571, 0.429], [392.5, 394.0]), hand("4c4h", [0.537, 0.463], [392.0, 394.9])];
        assert_eq!(wrong(&apart.iter().collect::<Vec<_>>(), &late, 100.0, -9500.0, 10500.0, 3.0), None);
        // Diamonds and spades are alike on the flop and stay so when a club falls.
        let early = parse_cards("ThTc6c2c").unwrap();
        let apart = [hand("4c4d", [0.571, 0.429], [392.5, 394.0]), hand("4c4s", [0.537, 0.463], [392.0, 394.9])];
        assert!(wrong(&apart.iter().collect::<Vec<_>>(), &early, 100.0, -9500.0, 10500.0, 3.0).unwrap().contains("differ"));
        assert_eq!(suits_alike(&board), [(1, 2)]);
""")
    # A refused flop is kept beside the good ones as NAME.refused, so that a wrong check never costs a solve again. Nothing reads such files by itself.
    if '"refused"' not in t:
        t = once(t, """    if let Some(w) = &o.fault {
        return Err(format!("not stored: {w}"));
    }
""", "")
        t = once(t, """    let tmp = j.file.with_extension(format!("tmp{}", std::process::id()));
    std::fs::write(&tmp, &b).and_then(|_| std::fs::rename(&tmp, &j.file))""", """    let tmp = j.file.with_extension(format!("tmp{}", std::process::id()));
    let to = if o.fault.is_some() { j.file.with_extension("refused") } else { j.file.clone() };
    std::fs::write(&tmp, &b).and_then(|_| std::fs::rename(&tmp, &to))""")
        t = once(t, """    Ok(format!("{gb:.1} GB at {bits} bits,""", """    if let Some(w) = &o.fault {
        return Err(format!("not stored, kept as {}: {iters} rounds, {w}", to.display()));
    }
    Ok(format!("{gb:.1} GB at {bits} bits,""")
    # With a target tighter than the library's own (--target 0.0005, to look at a refused flop again) the turns are solved to it as well, not to 0.3%.
    if "fn turn(&mut self, target" not in t:
        t = once(t, "    fn turn(&mut self, board:", "    fn turn(&mut self, target: f32, board:")
        t = once(t, "o.turn(&board, line, *put, c)", "o.turn(target, &board, line, *put, c)")
        t = once(t, "        let ex = s.solve(600, Duration::from_secs(120), 0.003);\n", """        let (rounds, goal) = if target < 0.00099 { (3000, target) } else { (600, 0.003) };
        let ex = s.solve(rounds, Duration::from_secs(120), goal);
""")
    # For a library that grows: the list of pots and flops comes from a file (--list), the bets have a name (--menu, written into every file, so that old
    # and new never mix) and stored turns their own exactness (--turn-target). Without these options every file is what it was.
    if '"--menu"' not in t:
        t = once(t, '"--max-mb", "--flops"', '"--max-mb", "--list", "--menu", "--turn-target", "--wide-gb", "--save", "--save-minutes", "--sizes", "--flops"')
        t = once(t, "    let plan: Value = serde_json::from_str(PLAN).unwrap();\n", """    let plan: Value = match opt("--list") {
        Some(f) => serde_json::from_str(&std::fs::read_to_string(&f).expect("cannot read --list")).expect("--list is not JSON"),
        None => serde_json::from_str(PLAN).unwrap(),
    };
    MENU.set(opt("--menu").unwrap_or_default()).unwrap();
    assert!(["", "river2", "mixed", "three", "four"].contains(&menu()), "unknown menu {}", menu());
    TURNS_TO.set(num("--turn-target", 0.003)).unwrap();
    // Tables of 32 bits up to here, of 16 bits above it. The same as --max-gb unless a bigger machine may hold more.
    WIDE.set(num("--wide-gb", max_gb)).unwrap();
    SIZES.store(a.iter().any(|x| x == "--sizes"), std::sync::atomic::Ordering::Relaxed);
    if let Some(f) = opt("--save") {
        SAVE.set((f, num("--save-minutes", 25.0))).unwrap();
    }
""")
        t = once(t, "    if s.memory() as f32 / 1e9 > max_gb && !j.full {\n", "    if s.memory() as f32 / 1e9 > WIDE.get().copied().unwrap_or(max_gb).min(max_gb) && !j.full {\n")
        t = once(t, "const WORST: f32 = 0.003;\n", """const WORST: f32 = 0.003;
/// Name of the bets (--menu), empty for `library_sizes`, and how exact stored turns are (--turn-target).
static MENU: std::sync::OnceLock<String> = std::sync::OnceLock::new();
static TURNS_TO: std::sync::OnceLock<f32> = std::sync::OnceLock::new();
static WIDE: std::sync::OnceLock<f32> = std::sync::OnceLock::new();
/// Only say how big each flop is (--sizes).
static SIZES: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);
/// Where to keep the tables of a long solve now and then, and after how many minutes (--save, --save-minutes).
static SAVE: std::sync::OnceLock<(String, f32)> = std::sync::OnceLock::new();

/// Rounds until the target is reached, always a multiple of 25. To find out how far it is costs as much as a round or two, so it is not asked while the last
/// answer says that the target is far away: the distance falls about with the square of the rounds. Now and then the tables are kept: a machine that is
/// taken away costs only what came after. The rounds are those of [`Solver::solve`], in the same order.
fn solve_long(s: &mut Solver, name: &str, limit: Duration, target: f32) -> f32 {
    let t0 = Instant::now();
    let (file, minutes) = SAVE.get().cloned().unwrap_or_default();
    let what = format!("{name} {} {}", menu(), CHARTS.get().map_or("", |x| x));
    if !file.is_empty() && s.load_tables(Path::new(&file), &what).is_ok() {
        println!("goes on after round {}", s.iters);
    }
    let mut kept = Instant::now();
    let mut n = if s.iters == 0 { 100 } else { 25 };
    loop {
        // In pieces, so that the time limit holds.
        while n > 0 {
            s.run_rounds(25);
            n = if t0.elapsed() >= limit { 0 } else { n - 25 };
        }
        let ex = s.exploitability() / s.spot.pot as f32;
        if ex <= target || t0.elapsed() >= limit || s.iters >= 4000 {
            return ex;
        }
        let far = ((ex / target).sqrt() - 1.0) * s.iters as f32;
        n = (((far * 0.6) as u32) / 25 * 25).clamp(25, 200);
        if !file.is_empty() && kept.elapsed().as_secs_f32() > minutes * 60.0 {
            if let Err(e) = s.save_tables(Path::new(&file), &what) {
                println!("could not keep the tables: {e}");
            }
            kept = Instant::now();
        }
    }
}

fn menu() -> &'static str {
    MENU.get().map_or("", |x| x)
}

/// Bets of a flop and what follows it. river2: `library_sizes` with river bets of 50 and 130%. mixed: three bets on the flop, two on turn and river.
/// three: three bets on every street. four: one more on each, only to hold the three-size files against (bot/eval/SIZE-FLOP.md). All have a raise on every street. All-in is
/// added when stacks are short, as in `library_sizes`.
fn sizes_for(spr: f32) -> Sizes {
    let z = library_sizes(spr);
    let up = if spr > 6.0 { 0.75 } else { 0.6 };
    match menu() {
        "river2" => Sizes { bet: [z.bet[0].clone(), z.bet[1].clone(), vec![0.5, 1.3]], ..z },
        "mixed" => Sizes { bet: [vec![0.33, 0.75, 1.3], vec![0.5, 1.0], vec![0.5, 1.3]], raise: [vec![up], vec![up], vec![0.75]], ..z },
        "three" => Sizes { bet: [vec![0.33, 0.75, 1.3], vec![0.5, 1.0, 1.5], vec![0.33, 0.75, 1.3]], raise: [vec![up], vec![up], vec![0.75]], ..z },
        "four" => Sizes { bet: [vec![0.33, 0.5, 0.75, 1.3], vec![0.25, 0.5, 1.0, 1.5], vec![0.33, 0.75, 1.3, 2.0]], raise: [vec![up], vec![up], vec![0.75]], ..z },
        _ => z,
    }
}

/// The same for the turns that are stored: they are solved again by themselves, with a richer menu.
fn turn_sizes_for() -> Sizes {
    let z = turn_sizes();
    match menu() {
        "river2" | "mixed" => Sizes { bet: [vec![], z.bet[1].clone(), vec![0.5, 1.3]], ..z },
        "three" => Sizes { bet: [vec![], z.bet[1].clone(), vec![0.33, 0.75, 1.3]], ..z },
        _ => z,
    }
}
""")
        t = t.replace("library_sizes(m.stack as f32 / m.pot as f32)", "sizes_for(m.stack as f32 / m.pot as f32)")
        t = once(t, "    let ex = s.solve(2000, Duration::from_secs_f32(cap * 60.0), target);\n", """    let limit = Duration::from_secs_f32(cap * 60.0);
    let ex = if menu().is_empty() { s.solve(2000, limit, target) } else { solve_long(&mut s, &format!("{}-{}-{bits}", m.id, j.flop), limit, target) };
""")
        t = once(t, "    s = s.with_width(Width::Full);\n    let mut bits = 32;\n", """    s = s.with_width(Width::Full);
    if SIZES.load(std::sync::atomic::Ordering::Relaxed) {
        return Ok(format!("{:.3} GB with 32 bits", s.memory() as f32 / 1e9));
    }
    let mut bits = 32;
""")
        t = once(t, "        let mut s = Solver::new(spot, &turn_sizes(), &[])?;\n", "        let mut s = Solver::new(spot, &turn_sizes_for(), &[])?;\n")
        t = once(t, "(3000, target) } else { (600, 0.003) };", "(3000, target) } else { (600, TURNS_TO.get().copied().unwrap_or(0.003)) };")
        t = once(t, "    // Files for a table of six stay as they always were.\n", """    if !menu().is_empty() {
        o["menu"] = json!(menu());
    }
    let to = TURNS_TO.get().copied().unwrap_or(0.003);
    if to != 0.003 {
        o["turn_target"] = json!(to);
    }
    // Files for a table of six stay as they always were.
""")
    lib.write_text(t)
    # Numbers of an earlier pass, past the last hand of a row, could set the scale of a row packed in 16 bits. What was there depended on which thread
    # had used the buffer before, so that two solves with several threads never gave the same file (found on branch gpu-solver, commit 01484f5).
    solver = out / "source/bot/src/solver.rs"
    t = solver.read_text()
    if "past the last hand would count" not in t:
        t = once(t, """                            t.val[v * w..].iter_mut().zip(&all).for_each(|(v, y)| *v = x * y);
""", """                            let row = &mut t.val[v * w..][..w];
                            row.iter_mut().zip(&all).for_each(|(v, y)| *v = x * y);
                            // What an earlier pass left past the last hand would count towards the scale of packed regrets.
                            row[all.len()..].fill(0.0);
""")
    # Twins (hands that differ only by suits that are alike) were tied on flop and turn, not on the river. With 16 bits, which stored turns always use, rounding
    # drove them apart there, by up to 2 points and 6 chips: hj-bb AcJsTs was refused for it, rightly. Tied on the river too, they stay equal.
    if "fn river_twins" not in t:
        t = once(t, """        if s + self.street == 3 {
            return;
        }
        let Some(first) = self.twins.get(if s == 0 { 0 } else { slot + 1 }).and_then(|x| x.as_ref()) else { return };
""", """        let river = if s + self.street == 3 { self.river_twins(s, slot) } else { None };
        let first = if s + self.street == 3 { river.as_ref() } else { self.twins.get(if s == 0 { 0 } else { slot + 1 }).and_then(|x| x.as_ref()) };
        let Some(first) = first else { return };
""")
        t = once(t, "    /// Price the endings of a river, several at once.\n", """    /// For a river: every hand's first look-alike, in the order of its rows. Only suits that no card dealt since the root tells apart.
    fn river_twins(&self, s: usize, slot: usize) -> Option<[Vec<u16>; 2]> {
        let dealt = self.slot_mask(s, slot);
        let ok: Vec<usize> = (0..self.sym.len()).filter(|&i| (0..52u8).all(|c| dealt & bit(c) == 0 || swap(c, self.sym[i]) == c)).collect();
        if ok.is_empty() {
            return None;
        }
        let b = self.board(s, slot)?;
        Some([0, 1].map(|p: usize| {
            let mut place = vec![0u16; self.hands[p].len()];
            b.ord[p].iter().enumerate().for_each(|(i, &h)| place[h as usize] = i as u16);
            let mut first: Vec<u16> = (0..b.ord[p].len() as u16).collect();
            // Three or four suits alike take more than one swap to bring together.
            for _ in 0..3 {
                for &e in &ok {
                    for i in 0..first.len() {
                        first[i] = first[i].min(first[place[self.perm[e][p][b.ord[p][i] as usize] as usize] as usize]);
                    }
                }
            }
            first
        }))
    }

    /// Price the endings of a river, several at once.
""")
        t = once(t, "    /// Two solvers that each do some of the rivers find what one finds", """    /// Twins stay equal on rivers too, in both table widths, when a turn is solved. Suits that the river card tells apart are left alone.
    #[test]
    fn twins_stay_equal_on_rivers() {
        for width in [Width::Full, Width::Half] {
            let sizes = Sizes { bet: [vec![], vec![0.5, 1.0], vec![0.75]], raise: [vec![], vec![0.75], vec![0.75]], allin_spr: 1.5, max_raises: 2 };
            let mut s = Solver::new(spot("AcJsTs8s", "22+,A2s+,KTs+,QTs+,J9s+,T8s+,97s+,ATo+,KJo+", "22+,A2s+,K9s+,Q9s+,J8s+,T8s+,97s+,A9o+,KTo+,QJo", 550, 9750), &sizes, &[]).unwrap().with_width(width);
            assert_eq!(s.sym.len(), 1);
            s.solve(60, LONG, 0.0);
            let sw = s.sym[0];
            let (mut same, mut apart) = (0.0f32, 0.0f32);
            for card in ["2c", "7s", "Kc", "4d"] {
                for first in [0, 1] {
                    let steps = [vec![Step::Act(0), Step::Act(0), Step::Card(parse_cards(card).unwrap()[0])], vec![Step::Act(first)]].concat();
                    let Some(pr) = s.prospects(&steps) else { continue };
                    let at: std::collections::HashMap<usize, &ProbeHand> = pr.hands.iter().map(|h| (h.combo, h)).collect();
                    for h in &pr.hands {
                        let (a, b) = COMBOS[h.combo];
                        let Some(o) = at.get(&combo(swap(a, sw), swap(b, sw))) else { continue };
                        let gap = h.strategy.iter().zip(&o.strategy).map(|(x, y)| (x - y).abs()).fold(0.0, f32::max);
                        if card == "4d" { apart = apart.max(gap) } else { same = same.max(gap) }
                    }
                }
            }
            assert!(same < 1e-5, "{same}");
            // On the 4d diamonds and hearts are not alike any more: tying those hands would be wrong.
            assert!(apart > 0.01, "{apart}");
        }
    }

    /// Two solvers that each do some of the rivers find what one finds""")
    # A solve can be kept in a file and taken up again. Nothing else of the solver changes.
    if "fn save_tables" not in t:
        t = once(t, "    /// Turn a finished equilibrium into a best answer to an opponent who leans away from it.\n", KEEP)
        t = once(t, "    /// Two solvers that each do some of the rivers find what one finds", KEEP_TEST)
        solver.write_text(t)
    # Vector code for these processors, and turn cards written beside a flop if asked for. Neither changes a number of a flop's file.
    quicker.apply(source)
    turn_notes.apply(source)
    # Only the library program is wanted.
    for f in (source / "trainer/engine/src/bin").iterdir():
        if f.name != "library.rs":
            f.unlink()
    shutil.copy(charts, out / "preflop.bin")
    bad = guard.private([out])
    if bad:
        sys.exit("NOT to be uploaded:\n" + "\n".join(bad))
    files = [f for f in sorted(out.rglob("*")) if f.is_file()]
    about = {"commit": commit, "charts_md5": hashlib.md5((out / "preflop.bin").read_bytes()).hexdigest(), "files": len(files), "bytes": sum(f.stat().st_size for f in files)}
    (out / "about.json").write_text(json.dumps(about))
    print(json.dumps(about), "nothing private found")


if __name__ == "__main__":
    main(*sys.argv[1:])
