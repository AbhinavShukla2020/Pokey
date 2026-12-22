// Matches between the table's players, straight through the engine:
//   node trainer/test/play/arena.mjs OPPONENT [HANDS] [PLAYERS] [MS] [SEED] [HERO]
// OPPONENT is caller (never folds or bets), random, station, nit, maniac, quick or balanced.
// Every deal is played once from each side heads-up, so most of the luck in the cards cancels.
import { deal, act, legal, publicLog, fromToken, shuffled } from "../../web/js/dealer.js";
import { names } from "../../web/js/cards.js";
import { load, seeded } from "./engine.mjs";

export function choose(call, h, kind, r, id, ms) {
  const l = legal(h);
  if (kind === "caller") return l.toCall ? "c" : "x";
  if (kind === "random") {
    const x = r();
    if (x < 1 / 3 && l.canRaise) return { to: l.minTo + Math.floor(r() * r() * (l.maxTo - l.minTo)) };
    return l.toCall ? (x < 2 / 3 ? "f" : "c") : "x";
  }
  const v = call({ op: "table", do: "decide", hand: id, seed: id.length + Math.floor(r() * 1e6), stacks: h.start.map((x) => x / 100), log: publicLog(h), seat: l.seat, cards: names(h.holes[l.seat]), kind, ms });
  if (v.act === "f" && !l.canFold) throw new Error("folded for free");
  return fromToken(h, v.act);
}

export function match(call, { foe, hero = "balanced", hands = 1000, players = 2, ms = 60, seed = 1 }) {
  const r = seeded(seed);
  const out = [];
  for (let k = 0; k * players < hands; k++) {
    const deck = shuffled(r);
    let sum = 0;
    for (let me = 0; me < players; me++) {
      const h = deal(Array(players).fill(10000), { deck: [...deck] });
      while (!h.done) act(h, choose(call, h, h.toAct === me ? hero : foe, r, `${seed}-${k}-${me}`, ms));
      sum += h.result.net[me] / 100;
    }
    out.push(sum / players); // average result per hand on this deck
  }
  const mean = out.reduce((a, b) => a + b, 0) / out.length;
  const se = Math.sqrt(out.reduce((a, b) => a + (b - mean) ** 2, 0) / out.length / (out.length - 1));
  return { foe, hero, players, hands: out.length * players, bb100: mean * 100, error: se * 100 };
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  const [foe = "caller", hands = 1000, players = 2, ms = 60, seed = 1, hero = "balanced"] = process.argv.slice(2);
  const t = Date.now();
  const m = match(await load(), { foe, hero, hands: +hands, players: +players, ms: +ms, seed: +seed });
  console.log(`${hero} against ${foe}, ${players} players, ${m.hands} hands: ${m.bb100.toFixed(0)} bb/100, standard error ${m.error.toFixed(0)} (${((Date.now() - t) / 1000).toFixed(0)} s)`);
}
