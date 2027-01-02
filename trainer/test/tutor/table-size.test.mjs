// One answer never mixes two tables: a chart looked up, the picture beside it, a link to Study and an example hand are all for the
// seats and stacks of the hand or, without a hand, of the player's own table.
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { cards as C, decision, engine, facts, load, model as M, stop, tutor } from "./app.mjs";
after(stop);
const spot = await load("tutor-spot.js");
const show = await load("tutor-show.js");
const store = await load("store.js");
const { inPlace } = await load("nine.js");
/** The chart as Study shows it: that of the engine, but TSolver's for the first seats of seven and eight. */
const shown = async (line, o) => inPlace(await engine.preflop(line, o), line, o);
const same = (s, pf) => assert.deepEqual([s.pf.grid.map(String), s.pf.pot, s.pf.seat], [pf.grid.map(String), pf.pot, pf.seat]);
const pctOf = (t) => Number(String(t).replace(/[^\d.]/g, ""));
const lookup = (ctx, seats, input) => facts.toolsFor(ctx, { seats }).find((t) => t.name === "preflop_lookup").execute(input);

for (const n of [6, 7, 8]) test(`a player at ${n} seats sees charts for ${n}`, async () => {
  const pf = await shown([], { players: n });
  assert.equal(!!pf.nine, n > 6);
  const ctx = { table: n };
  const s = await spot.findSpot(ctx, { line: "" });
  same(s, pf);
  assert.equal(s.players, n);
  assert.deepEqual(s.names, M.SEATS[n]);
  const l = await lookup({ kind: "topic" }, n, { line: "" });
  assert.equal(l.seats_in_order.split(" ").length, n);
  Object.values(l.whole_range_plays).forEach((t, i) => assert.ok(Math.abs(pctOf(t) - 100 * spot.mixOf(s)[i]) < 1));
  assert.equal((await spot.studyLink(s)).players, n);
  assert.equal(/seats/.test(spot.spotSub(s)), n !== 6, "another table than six is named");
  // Steps after the line stay at the table.
  const open = await spot.findSpot(ctx, { line: Array(n - 6).fill("f").join(" "), then: "raise" });
  assert.equal(open.pf.seats.length, n);
  if (n > 6) await assert.rejects(spot.findSpot(ctx, { line: "", then: "raise" }), /no chart that fits/);
  const help = await show.helpFor({ kind: "topic" }, null, n);
  assert.match(help, new RegExp(`${n} seats in the order UTG`));
  const line = /line="([^"]+)" is any preflop spot/.exec(help)[1];
  const at = await spot.findSpot(ctx, { line });
  assert.deepEqual([at.names[at.pf.seat], at.pf.log.at(-2).seat], ["BB", n - 1], "the example is BB against BTN at this table");
});

test("the marker and the lookup can both name another table", async () => {
  const s = await spot.findSpot({ table: 8 }, { line: "", players: "6", stack: "40" });
  same(s, await engine.preflop([], { players: 6, stack: 40 }));
  const l = await lookup({ kind: "topic" }, 8, { line: "", players: 6, stack: 40 });
  assert.equal(l.stack, "40 bb");
});

for (const [key, opt] of [["pf|f f r2.5|40", { players: 6, stack: 40 }], ["pf|f f f f r2.5|100|8", { players: 8 }], ["pf|f f f|100|6|100,100,100,100,100,30", { stacks: [100, 100, 100, 100, 100, 30] }]]) test(`${key}: other lines, next steps, examples and links keep the table and stacks`, async () => {
  const d = await decision(key, "AsKs");
  const ctx = { decision: d, table: 6 };
  const other = await spot.findSpot(ctx, { line: "f" });
  same(other, await shown(["f"], opt));
  const l = await lookup({ kind: "decision", decision: d }, 6, { line: "f" });
  Object.values(l.whole_range_plays).forEach((t, i) => assert.ok(Math.abs(pctOf(t) - 100 * spot.mixOf(other)[i]) < 1));
  const here = await spot.findSpot(ctx, {});
  const next = await spot.findSpot(ctx, { then: "raise" });
  same(next, await engine.preflop([...d.line, facts.lineAct(d.acts[spot.matchAct("raise", d.acts, spot.mixOf(here), d.pot)])], opt));
  const at = spot.dealable(here, C.parse("AsKs"), 0, "");
  assert.deepEqual(M.readPreKey(at.k), M.readPreKey(key));
  const link = await spot.studyLink(here);
  if (opt.stacks) assert.equal(link, null, "Study knows only equal stacks");
  else assert.deepEqual([link.players, link.stack], [opt.players, opt.stack || 100]);
});

test("a chat keeps the table its lines were written for", () => {
  store.put("meta", "settings", { ...store.get("meta", "settings"), seats: 8 });
  assert.equal(new tutor.Chat({ kind: "topic", title: "x" }).table, 8);
  assert.equal(new tutor.Chat({ kind: "topic", title: "x" }, { turns: [] }).table, 6, "chats from before were about six seats");
  assert.equal(new tutor.Chat({ kind: "topic", title: "x" }, { turns: [], table: 7 }).table, 7);
});
