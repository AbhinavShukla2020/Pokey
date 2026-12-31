// The search on Study's front page: what a player types, and what it finds among the stored flops.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { className } from "../../web/js/cards.js";
import { entries } from "../../web/js/stored.js";
import { findFlops, findSpots, heard, read } from "../../web/js/study-find.js";

const ix = entries(JSON.parse(fs.readFileSync(new URL("../../web/data/flops/index.json", import.meta.url), "utf8")));
const lines = (t, n) => findSpots(read(t), n).map((x) => `${x.name}: ${x.line.join(" ")}`);

test("a flop with its seats in words", () => {
  const o = read("K72 rainbow button big blind");
  assert.deepEqual([o.ranks, o.looks, o.seats, o.rest], [[11, 5, 0], ["rainbow"], ["BTN", "BB"], []]);
  assert.equal(heard(o), "K 7 2, rainbow, BTN, BB");
  const f = findFlops(o, ix);
  assert.ok(f.flops.length ? f.flops.every(({ x }) => x.match.startsWith("btn-bb")) : f.miss?.who === "BTN vs BB" && f.near.length === 3);
  assert.equal(findSpots(o).length, 0, "a flop is no spot before the flop");
});
test("other ways to write the same", () => {
  for (const t of ["k72r btn vs bb", "72K, rainbow, the button against the big blind", "K-7-2 rainbow bu bb"]) assert.equal(heard(read(t)), "K 7 2, rainbow, BTN, BB", t);
  assert.deepEqual(read("10 9 8").ranks, null);
  assert.deepEqual(read("1098 two tone").ranks, [8, 7, 6]);
  assert.equal(read("Kd8c5h co bb").board.length, 3);
  assert.deepEqual(read("ace high two-tone cutoff").looks, ["ace", "two-tone"]);
});
test("exact cards are found whatever suits the store gives them, and only with the same suits in pairs", () => {
  const x = ix.find((y) => y.match === "btn-bb");
  const turn = x.board.replace(/[cdhs]/g, (s) => "dhsc"["cdhs".indexOf(s)]);
  assert.equal(findFlops(read(`${turn} button bb`), ix).flops[0].x.id, x.id);
});
test("a flop that is not stored is never passed off as one", () => {
  const have = new Set(ix.filter((x) => x.match === "co-btn").map((x) => x.board.replace(/[cdhs]/g, "")));
  const t = ["982", "K72", "J63", "Q85", "T43"].find((r) => !have.has(r));
  const f = findFlops(read(`${t} co vs btn raised pot`), ix);
  assert.equal(f.flops.length, 0);
  assert.equal(f.miss.who, "CO vs BTN");
  assert.equal(f.near.length, 3);
});
test("a stack is no big blind, a hand is no flop", () => {
  const o = read("A5s button 40 bb");
  assert.deepEqual([className(o.hand), o.stack, o.seats, o.ranks], ["A5s", 40, ["BTN"], null]);
  assert.equal(className(read("77 utg").hand), "77");
  assert.equal(className(read("kqo sb").hand), "KQo");
});
test("lines before the flop", () => {
  assert.deepEqual(lines("bb vs button"), ["BB vs BTN open: f f f R f", "BTN vs BB 3-bet: f f f R f R", "BTN open: f f f"]);
  assert.deepEqual(lines("co btn 3-bet"), ["CO vs BTN 3-bet: f f R R f f"]);
  assert.deepEqual(lines("sb"), ["SB open: f f f f", "SB vs BB 3-bet: f f f f R R"]);
  assert.deepEqual(lines("btn bb 4bet"), ["BB vs BTN 4-bet: f f f R f R R"]);
  assert.deepEqual(lines("utg", 8)[0], "LJ open: f f");
  assert.deepEqual(lines("heads-up button")[0], "BTN open: ");
});
test("words that mean nothing here are named", () => assert.deepEqual(read("banana button").rest, ["banana"]));
