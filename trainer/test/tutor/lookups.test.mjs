// What the tutor's lookups say, held against the stored solutions and the engine, counted a second way.
import "../core/late-on.mjs"; // its examples are graded hands, also on streets where none are graded now
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { app } from "./eval/wire.mjs";
const { load, cards: C, tutor } = app;
const { question } = await load("tutor-understood.js");
const { neighbour, mainKind, KIND, byAction } = await load("tutor-contrast.js");
const facts = await load("tutor-facts.js");
const { openPot } = await load("multiway-lib.js");
const { preflop } = await load("engine.js");
const store = await load("store.js");
after(app.stop);

const num = (t) => (t === "<1%" ? 0.5 : parseFloat(t));
const chatOf = async (k, c, chosen = 0) => {
  const chat = new tutor.Chat(k ? { kind: "decision", decision: await app.decision(k, c), chosen } : { kind: "topic", title: "Ask anything", facts: [] });
  await chat.prepare();
  const tools = chat.toolList(null);
  chat.ask = async (n, i) => JSON.parse(JSON.stringify(await tools.find((t) => t.name === n).execute(i)));
  chat.names = tools.map((t) => t.name);
  return chat;
};
const MW = "mw|co-btn-bb-Kd8c5h|0.0";

test("several players: every lookup is there, and each figure is the stored one", async () => {
  const chat = await chatOf(MW, "AsKh");
  for (const n of ["hand_at_this_spot", "range_at_this_spot", "opponent_range", "after_action", "other_line", "equity", "my_results", "work_out_hand"]) assert.ok(chat.names.includes(n), n);
  assert.ok(chat.names.length <= 14 && new Set(chat.names).size === chat.names.length);
  const v = (await openPot("co-btn-bb-Kd8c5h")).node(0, [0]);
  // One hand, straight from the store.
  const h = v.at(C.combo(...C.parse("QsQh")));
  const one = await chat.ask("hand_at_this_spot", { hand: "QsQh" });
  Object.values(one.plays).forEach((t, i) => assert.ok(Math.abs(num(t) - 100 * h.freq[i]) <= 0.6));
  Object.values(one.ev_bb).forEach((x, i) => assert.ok(Math.abs(x - h.ev[i]) < 0.006));
  // The answers to a bet: summed by hand over the ranges, not read from the stored mix.
  const bet = v.acts.findIndex((a) => a.t === "b");
  const r = await chat.ask("after_action", { option: facts.optionNames(chat.ctx.decision)[bet] });
  let path = [0, bet];
  let all = 1;
  for (const a of r.answers) {
    const n = v.from.node(0, path);
    assert.equal(a.to_act, n.name);
    const f = n.acts.findIndex((x) => x.t === "f");
    let [x, y] = [0, 0];
    for (const [c, q] of n.hands) (x += n.reach[n.p][c] * q.freq[f]), (y += n.reach[n.p][c]);
    assert.ok(Math.abs(num(a.plays.Fold) - (100 * x) / y) < 2, `${a.to_act} ${a.plays.Fold} ${x / y}`);
    all *= x / y;
    path = [...path, f];
  }
  assert.equal(r.answers.length, 2);
  assert.ok(Math.abs(num(r.everybody_folds) - 100 * all) < 2);
  // The first message says the same.
  assert.ok(chat.facts.some((l) => l.startsWith("Bet 33%") && l.includes(`All of them fold ${r.everybody_folds}`)), chat.facts.join("\n"));
  // Against both at once: the stored equity and a deal of our own agree.
  const eq = await chat.ask("equity", { a: "AsKh", b: "BTN", more: ["BB"] });
  assert.ok(Math.abs(num(eq.wins) - 100 * v.at(C.combo(...C.parse("AsKh"))).eq) < 3, eq.wins);
  const who = await chat.ask("opponent_range", {});
  assert.deepEqual(who.players.map((x) => x.player).sort(), ["BB", "BTN"]);
  await assert.rejects(chat.ask("equity", { a: "AsKh", b: "opponent_range" }), /Name a seat/);
});

test("another way the street could have gone: the same place as its own key", async () => {
  for (const [k, c, line, to] of [[MW, "AsKh", ["x", "b2.6", "f"], "mw|co-btn-bb-Kd8c5h|0.0.1.0"], ["btn-bb4-Kd8c5h|0.1", "8d6d", ["check", "b24"], "btn-bb4-Kd8c5h|0.2"]]) {
    const chat = await chatOf(k, c);
    const hole = k === MW ? "8s7s" : c;
    const got = await chat.ask("other_line", { line, hand: hole });
    const d = await app.decision(to, hole);
    assert.equal(got.to_act, d.seats[d.hero.seat].name);
    Object.values(got.hand.plays).forEach((t, i) => assert.ok(Math.abs(num(t) - 100 * d.freq[i]) <= 0.6, `${t} ${d.freq[i]}`));
    Object.values(got.hand.ev_bb).forEach((x, i) => assert.ok(Math.abs(x - d.ev[i]) < 0.006));
    assert.ok(Math.abs(got.pot - d.pot) < 0.01);
    await assert.rejects(chat.ask("other_line", { line: ["f"] }), /can do/);
  }
});

test("charts: the player's table, what is borrowed, and silence where nothing was trained", async () => {
  store.put("meta", "settings", { stakes: "live $1/$2", seats: 8 });
  const chat = await chatOf();
  const utg = await chat.ask("preflop_lookup", { line: "" });
  assert.match(utg.seats_in_order, /^UTG UTG1 LJ/);
  const { borrowed } = await load("seats.js");
  assert.match(utg.note, /^TSolver's chart, not ours/); // nine.js: the first seats have another program's chart, named as such
  const note = async () => (await chat.ask("preflop_lookup", { line: "f f" })).note || "";
  assert.match(await note(), /^Chart: TSolver, six players/, "two folds on, this is the chart of six, named as such");
  globalThis.pokeyTsolver = "off"; // our own: borrowed where the bigger table was not trained
  try { assert.equal(/borrows its 6-max/.test(await note()), await borrowed(8)); } finally { delete globalThis.pokeyTsolver; }
  const six = await chat.ask("preflop_lookup", { line: "f f f r2.5 f", players: 6, hand: "87s" });
  const v = await preflop(["f", "f", "f", "r2.5", "f"], { players: 6 });
  const k = C.classOf(...C.parse("8s7s"));
  Object.values(six.hand.plays).forEach((t, i) => assert.ok(Math.abs(num(t) - 100 * v.grid[k][i]) <= 0.6));
  assert.match((await chat.ask("preflop_lookup", { line: "f f f r7.5 f", players: 6 })).note, /not trained on a raise to 7.5/);
  assert.match((await chat.ask("preflop_lookup", { line: "r40 c", players: 6 })).result, /no answer/);
  await assert.rejects(chat.ask("preflop_lookup", { line: "", players: 9 }), /between 2 and 8/);
});

test("equity against a crowd: known figures, and one opponent agrees with the exact count", async () => {
  const chat = await chatOf();
  const any = (n) => Array(n).fill("any");
  // Aces against 1 to 4 random hands: 85.2, 73.4, 63.9, 55.9.
  for (const [n, x] of [[2, 73.4], [3, 63.9], [4, 55.9]]) assert.ok(Math.abs(num((await chat.ask("equity", { a: "AA", b: "any", more: any(n - 1) })).wins) - x) < 1.6);
  const mixed = await chat.ask("equity", { a: "AsAc", b: "JJ-99, JTs, AhKh", board: "JhTh9c" });
  const plain = await chat.ask("equity", { a: "AsAc", b: "JJ-99, JTs", board: "JhTh9c" });
  assert.ok(num(mixed.equity_a) > num(plain.equity_a), "the draw is a worse hand than the sets");
  await assert.rejects(chat.ask("equity", { a: "AsAc", b: "KK", more: ["AsKs"] }), /cannot all be dealt|uses a card|Widen/);
});

test("the player's results: none, and those of the results page", async () => {
  for (const s of store.all("sessions")) store.remove("sessions", s.id);
  assert.match((await (await chatOf()).ask("my_results", {})).note, /No practice answers/);
  const { sessions } = (await import("node:module")).createRequire(import.meta.url)("./fakes.js");
  for (const [k, v] of Object.entries(sessions(8))) store.put("sessions", k, v);
  const { analyse, analysisFacts } = await load("leaks.js");
  const chat = await chatOf();
  assert.deepEqual((await chat.ask("my_results", {})).results, analysisFacts(analyse(store.all("sessions"))));
  // A chat opened at a habit has them already.
  const at = new tutor.Chat({ kind: "topic", title: "Folding", facts: analysisFacts(analyse(store.all("sessions"))) });
  assert.ok(!at.toolList(null).some((t) => t.name === "my_results"));
});

test("check that I understood: the second hand is one the solution is clear about", async () => {
  let asked = 0;
  for (const [k, c] of [["btn-bb4-Kd8c5h|0.1", "8d6d"], ["btn-bb4-Kd8c5h|0.1", "AhKh"], ["btn-bb4-Kd8c5h|0.1.1.2s.0.1.1.3h.0.1", "AhKh"], [MW, "8h8s"], ["mw|limp4-Kd8c5h|0.0.0.1", "Ac8s"], ["pf|f f f f|100|8", "KcTd"], ["pf|f f f r2.5 f", "Ah9h"], ["pf|c f f", "KsJs"]]) {
    const d = await app.decision(k, c);
    const q = question(d);
    if (!q) continue;
    asked++;
    assert.notEqual(String(q.cards), String(d.hero.cards));
    assert.ok(!q.cards.some((x) => d.board.includes(x)), "not a card from the board");
    const other = await app.decision(k, C.names ? q.cards.map(C.name).join("") : q.cards);
    const by = byAction(other.acts, other.freq);
    const [kind, often] = Object.entries(by).sort((a, b) => b[1] - a[1])[0];
    assert.ok(often >= 0.85, `${k} ${q.name} ${often}`);
    assert.equal(q.options[q.right].toLowerCase(), kind === "up" ? (d.acts.some((a) => a.t === "b") ? "bet" : "raise") : kind);
    assert.equal(q.same, kind === mainKind(d));
    if (other.ev) for (const [i, a] of other.acts.entries()) if (KIND(a) !== kind) assert.ok(Math.max(...other.ev) > other.ev[i], "worth more than every other kind of action");
  }
  assert.ok(asked >= 4, `${asked} questions`);
  assert.equal(neighbour({ freq: [1], acts: [{ t: "x" }] }), null);
});

test("what is suggested next names this hand", async () => {
  for (const [k, c, re] of [["btn-bb4-Kd8c5h|0.1", "8d6d", /BTN/], [MW, "AsKh", /Who calls|opponent/], ["pf|f f f f|100|8", "KcTd", /K\d?|KTo/]]) {
    const d = await app.decision(k, c);
    const l = facts.suggestions({ kind: "decision", decision: d, chosen: 0 });
    assert.ok(l.slice(0, 3).some((t) => re.test(t)), l.slice(0, 4).join(" | "));
    console.log(l.slice(0, 4).join(" | "), "//", question(d)?.name, question(d)?.after);
  }
});

test("a new chat offers a similar hand, whatever was answered, and all the app can show itself", async () => {
  const more = await app.load("tutor-more.js");
  for (const [k, c] of [["btn-bb4-Kd8c5h|0.1", "8d6d"], ["btn-bb4-Kd8c5h|", "AhQh"], [MW, "AsKh"], ["pf|f f f f|100|8", "KcTd"]]) {
    const d = await app.decision(k, c);
    for (const chosen of [undefined, ...d.acts.keys()]) for (const drills of [true, false]) {
      const chat = new app.tutor.Chat({ kind: "decision", decision: d, chosen });
      const l = more.chips(chat, () => facts.suggestions(chat.ctx).filter((s) => drills || !/drill/i.test(s)), "");
      const at = `${k} ${chosen}: ${l.join(" | ")}`;
      assert.ok(l.includes("Show me a similar hand"), at);
      if (d.street && d.street < 3 && !d.multi) assert.ok(l.some((t) => /card I can solve/.test(t)), at);
      for (const t of [...more.ownAsks(d, chat), "Quiz me on this"]) assert.ok(l.includes(t), `${t}: ${at}`);
      assert.equal(new Set(l).size, l.length, at);
      assert.ok(l.length <= more.FRESH, at);
    }
  }
});
