// What lies behind the patterns of flops in Study: node trainer/flop-why.mjs   (writes web/data/flop-why.json, read by js/flop-why.js)
// It reads the stored flops and solves nothing. Only flops that are new or solved again are worked out, about half a second each.
import fs from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { install, stopWorkers } from "./test/core/shim.mjs";

const OUT = new URL("./web/data/flop-why.json", import.meta.url);
export async function figures(had = {}, ids) {
  install();
  const { libraryIndex, openFlop } = await import("./web/js/tree.js");
  const { equity } = await import("./web/js/engine.js");
  const { COMBOS, name, parse, suit } = await import("./web/js/cards.js");
  const { dealt, kindOn } = await import("./web/js/range-score.js");
  const { cardsToStore, sealOf, suitsLike } = await import("./web/js/next-card.js");
  const { STRONG } = await import("./web/js/openers.js");
  const out = {};
  for (const x of await libraryIndex()) {
    if (ids && !ids.includes(x.id)) continue;
    const seal = sealOf(x);
    if (had[x.id]?.[0] === seal) { out[x.id] = had[x.id]; continue; }
    const { reach } = await (await openFlop(x.id)).node([]);
    const board = parse(x.board);
    const shares = [0, 1].flatMap((player) => {
      let [all, strong, none] = [0, 0, 0];
      dealt({ player, reach }).forEach((w, c) => {
        if (!w) return;
        const k = kindOn(COMBOS[c], board);
        all += w;
        if (STRONG.has(k)) strong += w;
        if (k === "air" || k === "high") none += w;
      });
      return [strong / all, none / all];
    });
    const [a, b] = reach.map((r) => Array.from(r, (w, c) => [c, w]).filter(([, w]) => w > 0));
    // Every turn card counts, one for each group of suits that are alike on this flop is worked out.
    const like = suitsLike(board);
    let [n, s, q] = [0, 0, 0];
    for (const c of cardsToStore(board)) {
      const times = like.filter((y, i) => y === suit(c) && !board.includes(c - suit(c) + i)).length;
      const e = (await equity({ a, b, board: x.board + name(c) })).equity;
      n += times;
      s += times * e;
      q += times * e * e;
    }
    if (n !== 49) throw new Error(`${x.id}: ${n} turn cards`);
    out[x.id] = [seal, ...[...shares, Math.sqrt(Math.max(0, q / n - (s / n) ** 2))].map((v) => Math.round(v * 1000))];
  }
  return out;
}
if (import.meta.url === pathToFileURL(process.argv[1] || "").href) {
  const had = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, "utf8")).flops : {};
  const data = await figures(had);
  await stopWorkers();
  const about = "What both players have on a stored flop before anybody acts. Under the name of a flop: a mark of its solution, then in thousandths the share of strong hands (a good top pair or better) and of hands without a pair or a draw of the player who acts first, the same two of the other player, and how far the equity moves from one turn card to another (standard deviation over the 49 cards).";
  fs.writeFileSync(OUT, `{"about":${JSON.stringify(about)},"flops":{\n${Object.entries(data).map(([k, v]) => `${JSON.stringify(k)}:${JSON.stringify(v)}`).join(",\n")}\n}}\n`);
  console.log(`${Object.keys(data).length} flops, ${(fs.statSync(fileURLToPath(OUT)).size / 1024).toFixed(0)} kB`);
}
