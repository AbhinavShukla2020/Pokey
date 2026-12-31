// How the players at a table really play, counted: node trainer/test/play/habits.mjs [KIND] [HANDS] [MS] [SEED]
// KIND is one of KINDS in js/playbot.js. Six seats, all of them bots, with the same rules as the table (seatKind, typical).
import { act, alive, deal, fromToken, legal, shuffled } from "../../web/js/dealer.js";
import { KINDS, askSeat, seatKind, typical } from "../../web/js/playbot.js";
import { load, seeded } from "./engine.mjs";

export function count(call, { kind = "mix", hands = 1000, ms = 80, seed = 1, n = 6 } = {}) {
  const r = seeded(seed);
  const by = {};
  const all = { hands: 0, flops: 0, saw: 0, down: 0 };
  const add = (who, what, yes) => [who, "table"].forEach((k) => { const x = ((by[k] ??= {})[what] ??= [0, 0]); x[0] += +yes; x[1]++; });
  for (let k = 0; k < hands; k++) {
    const h = deal(Array(n).fill(10000), { deck: shuffled(r) });
    const kinds = Array.from({ length: n }, () => seatKind(kind, r));
    const g = { h, id: `h${seed}-${k}`, seed: Math.floor(r() * 1e9) };
    const did = kinds.map(() => ({ in: false, up: false, chance: false }));
    let flop = false;
    while (!h.done) {
      const p = h.toAct;
      const l = legal(h);
      let t = call(askSeat(g, p, kinds[p], ms)).act;
      if (kind === "mix") t = typical(h, p, t, kinds[p], r);
      const street = h.street;
      const ups = h.log.filter((e) => e.street === street && (e.t === "r" || e.t === "b")).length;
      const who = kinds[p];
      if (!street) {
        did[p].chance = true;
        if (t[0] === "c") did[p].in = true;
        if (t[0] === "r") did[p].in = did[p].up = true;
        if (!ups && l.toCall) add(who, "limps when nobody raised", t[0] === "c");
        if (ups === 1) add(who, "calls a raise", t[0] === "c"), add(who, "raises a raise", t[0] === "r");
      } else {
        const s = ["", "flop", "turn", "river"][street];
        if (l.toCall) add(who, `${s} bet: folds`, t[0] === "f"), add(who, `${s} bet: raises`, t[0] === "r");
        else add(who, `${s}: bets`, t[0] === "b" || t[0] === "r");
      }
      act(h, fromToken(h, t));
      if (h.street > 0 && !flop && h.board.length === 3) (flop = true), all.flops++, (all.saw += alive(h).length);
    }
    all.hands++;
    all.down += h.result.showdown ? 1 : 0;
    did.forEach((x, p) => x.chance && (add(kinds[p], "enters", x.in), add(kinds[p], "raises first", x.up)));
  }
  return { by, all };
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  const [kind = "mix", hands = 1000, ms = 80, seed = 1] = process.argv.slice(2);
  if (!KINDS[kind]) throw new Error("no such table");
  const t = Date.now();
  const { by, all } = count(await load(), { kind, hands: +hands, ms: +ms, seed: +seed });
  const who = Object.keys(by).sort();
  const rows = [...new Set(who.flatMap((k) => Object.keys(by[k])))].sort();
  console.log(`${kind}, ${all.hands} hands, ${((Date.now() - t) / 1000).toFixed(0)} s. Flops: ${((100 * all.flops) / all.hands).toFixed(0)}%, ${(all.saw / all.flops).toFixed(2)} players each. Showdowns: ${((100 * all.down) / all.hands).toFixed(0)}%`);
  console.log(["".padEnd(28), ...who.map((k) => k.padStart(15))].join(""));
  for (const w of rows) console.log(w.padEnd(28) + who.map((k) => (by[k][w] ? `${((100 * by[k][w][0]) / by[k][w][1]).toFixed(0)}% of ${by[k][w][1]}` : "").padStart(15)).join(""));
}
