// What Claude is asked for and given, in the places where it used to mislead: the note under an answer against the grade on
// screen, what stays certain in a pot that cannot be graded, odd chart entries, amounts in money, and the checks on a reply.
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
process.env.FLOPS = fileURLToPath(new URL("./claims/", import.meta.url)); // flops with known turns and rivers
const { app } = await import("./eval/play.mjs");
const { facts: F, decision } = app;
const store = await import("../../web/js/store.js");
const { opening } = await import("../../web/js/tutor-lead.js");
const { settled } = await import("../../web/js/tutor-crowd.js");
const { atOdds, doubts } = await import("../../web/js/tutor-check.js");
const { moneyLine, seatLine } = await import("../../web/js/tutor-units.js");
after(app.stop);

const LIVE = { game: "live12", stakes: "live $1/$2", seats: 8, money: true, opens: 4 };
const ONLINE = { game: "online", stakes: "online", seats: 6, money: false, opens: 0 };
const as = (s) => store.put("meta", "settings", s);
const RIVER = "co-bb-TsTd6c|0.1.1.Qh.0.1.1.4c.0";
const at = async (k, c, chose) => {
  const d = await decision(k, c);
  const i = F.optionNames(d).findIndex((n) => n.startsWith(chose));
  assert.ok(i >= 0, `${chose} in ${F.optionNames(d)}`);
  return { decision: d, chosen: i };
};
const note = async (...x) => opening(await at(...x)).note;
const lines = async (...x) => { const a = await at(...x); return F.decisionFacts(a.decision, a.chosen, await F.gather(a.decision, a.chosen)); };

test("the note asks for what the grade says", async () => {
  as(LIVE);
  assert.match(await note(RIVER + ".1", "7h7d", "Call"), /mostly prefers folding, and the player's choice of calling costs too little.*Do not praise/);
  assert.match(await note("pf|f f f r2.5 f r11", "AhQc", "Fold"), /Nobody has worked out what it costs, so give no figure/);
  assert.match(await note("btn-bb4-Kd8c5h|0", "AcAh", "Bet 50%"), /close between bet 50% and bet 25%/);
  assert.match(await note(RIVER, "9hQc", "Bet 75%"), /The player got this wrong\. The first sentence says /);
  assert.match(await note("co-bb-TsTd6c|0.1.1.Qh.0", "JhTc", "Check"), /only roughly known, because the solver never does it: say "about"/);
  assert.match(await note("pf|f f f", "Ad5d", "Raise"), /got this right/);
});

test("several players: what is plain is said, and what is open stays open", async () => {
  const [k, c] = ["mw|limp4-Kd8c5h|0.0.1", "8hKh"];
  const { decision: d } = await at(k, c, "Fold");
  const s = settled(d);
  assert.equal(s.wrong, "fold");
  assert.ok(s.eq > s.need + 0.25 && Math.max(...d.ev) > d.pot / 2);
  assert.match(await note(k, c, "Fold"), /facts are plain that folding is wrong here/);
  assert.match(await note(k, c, "Call"), /folding would be wrong, then what stays open/);
  const l = (await lines(k, c, "Fold")).join("\n");
  assert.match(l, /Not in doubt: folding is wrong here/);
  assert.doesNotMatch(l, /do not call the player's choice a mistake/);
  // The same on a flop with three, which is not graded facing a bet.
  assert.match(await note("mw|co-btn-bb-Kd8c5h|0.0.1", "5c5s", "Fold"), /facts are plain that folding is wrong here/);
  // A graded fold keeps its grade, whatever else is open.
  assert.match(await note("mw|co-btn-bb-Kd8c5h|1.0.0.1", "5c5s", "Fold"), /The player got this wrong/);
  // Ace high with a tenth of the wins: a lean and no more.
  assert.equal(settled((await at("mw|co-btn-bb-Kd8c5h|0.1", "3hAd", "Call")).decision), null);
  assert.match((await lines("mw|co-btn-bb-Kd8c5h|0.1", "3hAd", "Call")).join("\n"), /Every figure leans to folding.*Call that a lean/);
  // Close to the price, nothing leans.
  assert.doesNotMatch((await lines("mw|co-btn-bb-Kd8c5h|0.0.1", "QcAs", "Call")).join("\n"), /leans to folding|Not in doubt/);
});

test("an odd chart entry comes with the hands on both sides of it, or with none", async () => {
  const odd = (await lines("pf|f f f r2.5 f", "Ad7c", "Call")).join("\n");
  assert.match(odd, /Go by the hands around it: A9o goes on \d+%, A8o goes on \d+%, A6o goes on \d+%/);
  assert.doesNotMatch(odd, /still folds this hand|judge by the equity and the price/);
  const end = (await lines("pf|r2.5 f f f f", "5h4h", "Call")).join("\n");
  assert.match(end, /contradicts itself here: 54s/);
  assert.doesNotMatch(end, /Go by the hands around it/);
});

test("with two players in, the hand is held against both", async () => {
  const l = (await lines("pf|f f f f r2.5 c f|100|8", "Jh2h", "Fold")).join("\n");
  assert.match(l, /BTN is in as well, with \d+% of hands/);
  const [, both] = /Dealt out against both at once, the hand wins (\d+)%/.exec(l);
  const [, one] = /J2s has (\d+)% equity against CO's range/.exec(l);
  assert.ok(+both < +one, `${both} against both, ${one} against one`);
});

test("chart lookups name no odd hands and no list of folds", async () => {
  const { decision: d, chosen } = await at("pf|f f f r2.5 f", "Ad7c", "Call");
  const tool = F.toolsFor({ kind: "decision", decision: d, chosen }).find((x) => x.name === "preflop_lookup");
  const ask = (hand) => tool.execute({ line: "f f f r2.5 f", players: 6, ...(hand && { hand }) });
  const r = await ask();
  assert.equal(r.hands_by_main_action.Fold, "everything not named here");
  assert.match(r.hands_by_main_action.uncertain, /A7o.*break the order/);
  assert.match((await ask("A7o")).hand.uncertain, /contradicts itself/);
  assert.equal((await ask("A9o")).hand.uncertain, undefined);
});

test("amounts and seats in the terms of the player's own table", async () => {
  const { decision: d, chosen } = await at(RIVER, "9hQc", "Bet 75%");
  as(LIVE);
  assert.equal(moneyLine(d, chosen), "In the player's money: pot $36, Bet 33% = $12, Bet 75% = $27, Bet 130% = $47, given up by the player's choice $3.52.");
  const utg = (await at("pf|", "KhJd", "Fold")).decision;
  const kings = await at("pf|f r2.5", "KcKd", "Fold");
  assert.match(F.suggestions({ kind: "decision", ...kings })[0], /raising to \$\d+ better than folding/);
  assert.match(seatLine(utg), /table of 8 that is the LJ seat/);
  assert.equal(seatLine(d), "");
  as(ONLINE);
  assert.equal(moneyLine(d, chosen), "");
  assert.equal(seatLine(utg), "");
  as(LIVE);
});

test("a wrong amount of money in a reply is found, a right one is not", () => {
  const how = { given: ["In the player's money: pot $36, Bet 75% = $27, given up by the player's choice $3.80.", "The pot is 18.2 bb."], unit: 2 };
  assert.deepEqual(doubts("The bet gives up about $4 of a $36 pot, and $3.80 exactly.", how), {});
  assert.deepEqual(doubts("It costs you $11 every time.", how).loose, ["$11"]);
  assert.deepEqual(doubts("Say you had $300 behind.", how), {}, "an example");
  assert.deepEqual(doubts("It costs you $11 every time.", { ...how, unit: 0 }), {}, "without a hand there is nothing to hold it against");
});

test("a reply that judges the choice the other way round from the grade is found", async () => {
  const bad = await at(RIVER, "9hQc", "Bet 75%"), good = await at("co-bb-TsTd6c|0.1.1.Qh.0.1", "QdKh", "Call");
  const odds = (t, a) => atOdds(t, a.decision, a.chosen);
  assert.equal(odds("Good bet. Worse hands call.", bad), "Blunder");
  assert.equal(odds("Your bet was a mistake.", bad), null);
  assert.equal(odds("That is not a good bet.", bad), null);
  assert.equal(odds("Your call was a mistake.", good), "Best");
  assert.equal(odds("Good call. A raise would be a mistake.", good), null);
  const fold = await at("mw|limp4-Kd8c5h|0.0.1", "8hKh", "Fold");
  assert.equal(odds("Your fold was a mistake.", fold), null, "not graded, but plain");
  assert.equal(odds("Your call was a mistake.", await at("mw|co-btn-bb-Kd8c5h|0.1", "3hAd", "Call")), "Uncertain");
});
