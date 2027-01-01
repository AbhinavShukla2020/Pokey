// The turns and rivers of THREEBET-TURNS.md, drawn once: node pick.mjs LIST.json SEEN_FOLDER   writes test.json and flops-list.json, and never over a test.json that exists. Solves nothing.
//
// LIST.json: the list of the flop queue, whose order is not used, only which flops it has. SEEN_FOLDER: the rows of the 24 flops that chose the rule for flops (POT_SOURCE-FLOP.json).
// choose: the flops of 3-bets by a blind in ../threebet-agree/test.json but hj-bb3. judge: 8 fresh flops of each of btn-bb3, btn-sb3 and co-bb3, by their share of all flops, none of them in any suits or pot among the seen or the tested ones.
// For each flop two ways to the turn, by how often our stored solution goes there (every action at least WAY of the time), and two turn cards each. The river card, and a number that later picks the way through the turn, are drawn here as well.
import fs from "node:fs";
import { fileURLToPath } from "node:url";
const web = new URL("../../../trainer/", import.meta.url);
const { open } = await import(new URL("agree.mjs", web));
const { rng } = await import(new URL("test/core/shim.mjs", web));
const { canon } = await import(new URL("web/js/flop-pool.js", web));
const { name, parse } = await import(new URL("web/js/cards.js", web));
const SEED = 20270101, WAY = 0.07, EACH = 8, POTS = ["btn-bb3", "btn-sb3", "co-bb3"];
const here = (f) => fileURLToPath(new URL(f, import.meta.url));
const read = (f) => JSON.parse(fs.readFileSync(f, "utf8"));
const FLOPS = fileURLToPath(new URL("web/data/flops/", web));
const say = (a) => a.t + (a.to ?? "");

/** Every way through the flop to a turn card: [{line, w}], `w` by how often both players go there. No all-in, after which nobody decides any more. */
export async function waysOf(tree, steps = [], line = [], w = 1) {
  const v = await tree.node(steps);
  const out = [];
  for (const [i, a] of v.acts.entries()) {
    if (v.mix[i] < WAY || a.allin) continue;
    const go = [[...steps, i], [...line, say(a)], w * v.mix[i]];
    if (v.next(i) === "card") out.push({ line: go[1], w: go[2] });
    else if (v.next(i) === "node") out.push(...(await waysOf(tree, ...go)));
  }
  return out;
}
/** One of a list by its weight, taken out of it. */
const take = (l, random) => {
  let r = random() * l.reduce((s, x) => s + x.w, 0);
  const k = l.findIndex((x) => (r -= x.w) < 0);
  return l.splice(k < 0 ? l.length - 1 : k, 1)[0];
};

async function main([list, seenIn]) {
  if (fs.existsSync(here("test.json"))) throw new Error("test.json is there already: nothing is drawn again");
  const tested = read(here("../threebet-agree/test.json"));
  const seen = fs.readdirSync(seenIn).map((f) => /^([a-z]+-[a-z]+3)_\w+-(\w{6})\.json$/.exec(f)).filter(Boolean).map(([, pot, flop]) => ({ pot, flop }));
  const not = new Set([...tested, ...seen, { flop: "AcQd2d" }].map((x) => canon(x.flop)));
  const w = {};
  for (const p of read(`${FLOPS}index.json`).pots) for (const row of Object.entries(p).find(([k]) => !["keys", "same", "own"].includes(k))[1]) w[`${p.same.match}-${row[p.own.indexOf("board")]}`] = row[p.own.indexOf("w")];
  const random = rng(SEED);
  const flops = tested.filter((x) => x.kind === "3-bet by a blind" && x.pot !== "hj-bb3").map((x) => ({ set: "choose", pot: x.pot, flop: x.flop }));
  for (const pot of POTS) {
    const l = [...new Set(read(list).filter((x) => x[0] === pot).map((x) => x[1]))].sort().filter((f) => !not.has(canon(f)) && w[`${pot}-${f}`] > 0).map((flop) => ({ flop, w: w[`${pot}-${flop}`] }));
    for (let n = 0; n < EACH; n++) {
      let x;
      do x = take(l, random); while (not.has(canon(x.flop)));
      not.add(canon(x.flop)); // 24 flops are 24 boards
      flops.push({ set: "judge", pot, flop: x.flop });
    }
  }
  const spots = [];
  for (const f of flops) {
    const ways = await waysOf(open(`${FLOPS}${f.pot}-${f.flop}.bin`));
    const two = ways.length > 1 ? [take(ways, random), take(ways, random)] : [ways[0], ways[0]];
    const deck = Array.from({ length: 52 }, (_, c) => c).filter((c) => !parse(f.flop).includes(c));
    const card = () => name(deck.splice(Math.floor(random() * deck.length), 1)[0]);
    for (const [k, way] of two.entries()) for (const n of [1, 2]) spots.push({ id: `${f.pot}-${f.flop}-${2 * k + n}`, ...f, line: way.line, came: +way.w.toFixed(3), turn: card(), river: card(), roll: +random().toFixed(6) });
  }
  fs.writeFileSync(here("test.json"), `[\n${spots.map((x) => JSON.stringify(x)).join(",\n")}\n]\n`, { flag: "wx" });
  const rows = ["long", "dec23", "s102", "s103", "next", "gtopen"].flatMap((s) => flops.filter((f) => f.set === "judge").map((f) => [f.pot, f.flop, s]));
  fs.writeFileSync(here("flops-list.json"), `[\n${rows.map((x) => JSON.stringify(x)).join(",\n")}\n]\n`);
  fs.writeFileSync(here("used.json"), `${JSON.stringify({ about: "Flops that chose the rule for flops of 3-bet pots. None of them, in any suits or pot, is among the 24 that judge.", seen: [...new Set([...seen.map((x) => `${x.pot}-${x.flop}`), "btn-bb3-AcQd2d"])].sort() }, null, 1)}\n`);
  console.log(`${spots.length} turns on ${flops.length} flops`);
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await main(process.argv.slice(2));
