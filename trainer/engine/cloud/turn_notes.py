"""An option --notes for the library program: beside NAME.bin it writes NAME.turns.json, what both players do on every turn card after every line that ends the flop.

Read out of the finished solve, so it costs a few seconds and the flop's own file stays the same to the last byte. For a report about turn cards; the app
does not read it. [{"line": choices on the flop, "chance": how often it is played, "put": bb each has put in, "acts": of the first player on the turn,
"cards": {"2c": {"ev": bb of the first player from the pot on, "mix": [..], "then": [the other player's mix after each of these choices, or null]}}}].
Cards that are the same as another but for suits that are alike are left out. The flop as a whole is exact to 0.1% of the pot; a line of small chance is
known less well, and a single turn less well than the app solves it by itself."""
from quicker import once

CODE = r'''
/// What both players do on every turn card, from the solution of the whole flop. See trainer/engine/cloud/turn_notes.py.
fn notes(s: &Solver, board: &[Card], ends: &[(Vec<Step>, f32, i32)]) -> Value {
    let r3 = |x: f32| (x as f64 * 1000.0).round() / 1000.0;
    let mix = |p: &Probe| -> Vec<f64> {
        let all: f32 = p.hands.iter().map(|h| h.reach).sum::<f32>().max(1e-9);
        (0..p.acts.len()).map(|a| r3(p.hands.iter().map(|h| h.reach * h.strategy[a]).sum::<f32>() / all)).collect()
    };
    Value::Array(ends.iter().map(|(line, chance, put)| {
        let (mut cards, mut acts) = (serde_json::Map::new(), Value::Null);
        for c in (0..52).filter(|c| !board.contains(c)) {
            let at = [&line[..], &[Step::Card(c)]].concat();
            let Some(p) = s.probe(&at) else { continue };
            let all: f32 = p.hands.iter().map(|h| h.reach).sum::<f32>().max(1e-9);
            let ev = p.hands.iter().map(|h| h.reach * h.strategy.iter().zip(&h.values).map(|(q, v)| q * (v + p.put[p.player] as f32)).sum::<f32>()).sum::<f32>() / all / 100.0;
            let then: Vec<Value> = (0..p.acts.len()).map(|a| s.inspect(&[&at[..], &[Step::Act(a)]].concat(), false).map_or(Value::Null, |q| json!(mix(&q)))).collect();
            acts = p.acts.iter().map(|a| act(a, false)).collect();
            cards.insert(card_name(c).to_string(), json!({"ev": r3(ev), "mix": mix(&p), "then": then}));
        }
        json!({"line": line.iter().map(|x| if let Step::Act(i) = x { *i } else { 99 }).collect::<Vec<_>>(), "chance": r3(*chance), "put": *put as f64 / 100.0, "acts": acts, "cards": cards})
    }).collect())
}

'''


def apply(source):
    f = source / "trainer/engine/src/bin/library.rs"
    t = f.read_text()
    if "fn notes(" in t:
        return
    t = once(t, '"--flops", "--full"', '"--flops", "--notes", "--full"')
    t = once(t, "fn solve(m: &Match, j: &Job,", CODE + "fn solve(m: &Match, j: &Job,")
    t = once(t, "    if j.dump {\n", """    if std::env::args().any(|x| x == "--notes") {
        let _ = std::fs::write(j.file.with_extension("turns.json"), notes(&s, &board, &ends).to_string());
    }
    if j.dump {
""")
    f.write_text(t)
