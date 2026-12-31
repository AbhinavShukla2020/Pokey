// Writes web/data/turns/ (for each pot what the page shows at once, and its turn cards in files of their own) and turns-full/ (every figure, for the tests), what the report "Turn cards" in Study shows: node trainer/turns.mjs FOLDER
// FOLDER holds stored flops with every turn card solved, as engine/src/bin/turns.rs writes them. This solves nothing. A folder that lacks cards, or that was solved from other flops
// than the app has today, is refused. The weights of the flops are worked out for the ones that are there (flop-set.mjs).
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { gunzipSync, gzipSync } from "node:zlib";
import { install, stopWorkers } from "./test/core/shim.mjs";
import { weigh } from "./flop-set.mjs";

const OUT = new URL("./web/data/turns/", import.meta.url);
const FULL = new URL("./turns-full/", import.meta.url);
const plain = (f) => { const r = fs.readFileSync(f); return r[0] === 0x1f && r[1] === 0x8b ? gunzipSync(r) : r; };
const headOf = (b) => JSON.parse(b.subarray(4, 4 + b.readUInt32LE(0)));
/** How exact a turn has to be, and with which bets it has to be solved: those of TURN in tree.js. */
export const NEED = { exploit: 0.002, betting: { bet: [[0.5, 1, 1.5], [0.5, 1.3]], raise: [[0.75], [0.75]] } };

const own = fileURLToPath(new URL("./web/data/flops/", import.meta.url));
/** A flop of the folder with its turns: {b (the file), h (its head)}. Fails unless the app has this very solution of the flop, and its turns are solved as the app does it. `list`: the app's flops by id. */
export function solved(folder, f, list) {
  const b = plain(path.join(folder, f));
  const h = headOf(b);
  const say = (t) => { throw new Error(`${f}: ${t}`); };
  if (!list.has(h.id) || !fs.existsSync(own + f)) say("the app does not have this flop");
  const a = plain(own + f);
  const was = headOf(a);
  // The same flop solution to the last byte: ranges, bets, play.
  const flop = h.nodes.filter((n) => !n.s.some((s) => typeof s === "string"));
  const [da, db] = [a.subarray(4 + a.readUInt32LE(0)), b.subarray(4 + b.readUInt32LE(0))];
  if (JSON.stringify(flop) !== JSON.stringify(was.nodes) || !da.equals(db.subarray(0, da.length)) || h.charts !== was.charts) say("solved from another solution of the flop");
  if (!(h.turn_exploit <= NEED.exploit) || JSON.stringify(h.turn_betting, (_, x) => (typeof x === "number" ? Math.round(x * 100) / 100 : x)) !== JSON.stringify(NEED.betting)) say("the turns are not solved the way the app does it");
  return { b, h, say };
}
/** `files`: only these of the folder, for a batch. */
export async function figures(folder, files = fs.readdirSync(folder).filter((f) => f.endsWith(".bin")).sort()) {
  install({ library: "bare" });
  const { Tree, libraryIndex } = await import("./web/js/tree.js");
  const { record, markOf } = await import("./web/js/turns.js");
  const { parse, name } = await import("./web/js/cards.js");
  const { equity } = await import("./web/js/engine.js");
  const { RARE } = await import("./web/js/model.js");
  const list = new Map((await libraryIndex()).map((x) => [x.id, x]));
  const pots = {};
  const seen = {};
  for (const f of files) {
    const { b, h, say } = solved(folder, f, list);
    const t = new Tree(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
    const lines = {};
    for (const n of h.nodes) {
      const i = n.s.findIndex((s) => typeof s === "string");
      if (i === n.s.length - 1 && i > 0) (lines[n.s.slice(0, i).join(".")] ??= []).push(n.s[i]);
    }
    const eqOf = async (v, board) => {
      const [x, y] = v.reach.map((r) => Array.from(r, (w, c) => [c, w]).filter(([, w]) => w > 0));
      return 1 - (await equity({ a: x, b: y, board: board.map(name).join("") })).equity;
    };
    const board = parse(h.board);
    const out = {};
    for (const [key, cards] of Object.entries(lines)) {
      const steps = key.split(".").map(Number);
      // The solver reads the shares rounded in the file; the app's list is what the app goes by (one flop at 4.9 or 5.0%).
      const x = list.get(h.id);
      if (steps.length > 1 && !(x.root.mix[0] >= RARE && x.reply.mix[steps[1]] >= RARE && (steps.length < 3 || x.face[`0.${steps[1]}`][1] >= RARE))) continue;
      if (cards.reduce((s, c) => s + h.like[c], 0) !== 49) say(`cards are missing after ${key}`);
      const last = await t.node(steps.slice(0, -1));
      const before = { reach: last.reachAfter(steps.at(-1)) };
      out[key] = { eq: Math.round((await eqOf(before, board)) * 1000), cards: {} };
      for (const c of cards) {
        const v = await t.node([...steps, c]);
        out[key].cards[c] = await record(t, steps, c, { times: h.like[c], eq: await eqOf(v, v.board) });
      }
      seen[key] = steps.length < 3 ? 0 : Math.round((last.acts.length && (await t.node([0])).acts[steps[1]].to / h.pot) * 100);
    }
    if (Object.keys(out).length) (pots[h.match] ??= {})[h.board] = { is: markOf(list.get(h.id)), lines: out };
  }
  return { lines: Object.keys(seen).sort().map((key) => ({ key, bet: seen[key] })), pots };
}

if (import.meta.url === pathToFileURL(process.argv[1] || "").href) {
  const { KINDS } = await import("./web/js/range-score.js");
  // A batch: its figures go to a file. All flops in one process take more memory than node has.
  const [folder, batch, to] = process.argv.slice(2);
  const all = fs.readdirSync(folder).filter((f) => f.endsWith(".bin")).sort();
  const SOME = 100;
  if (batch) {
    fs.writeFileSync(to, JSON.stringify(await figures(folder, all.slice(batch * SOME, (+batch + 1) * SOME))));
    await stopWorkers();
    process.exit(0);
  }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "turns-"));
  const data = { lines: [], pots: {} };
  for (let i = 0; i * SOME < all.length; i++) {
    const f = path.join(dir, `${i}.json`);
    execFileSync(process.execPath, [fileURLToPath(import.meta.url), folder, String(i), f], { stdio: "inherit" });
    const x = JSON.parse(fs.readFileSync(f));
    for (const l of x.lines) if (!data.lines.some((y) => y.key === l.key)) data.lines.push(l);
    for (const [m, p] of Object.entries(x.pots)) Object.assign((data.pots[m] ??= {}), p);
  }
  fs.rmSync(dir, { recursive: true });
  data.lines.sort((a, b) => (a.key < b.key ? -1 : 1));
  for (const p of Object.values(data.pots)) weigh(Object.keys(p)).forEach((w, i) => (Object.values(p)[i].w = Math.round(w * 1e4) / 1e4));
  const about = `The turn behind stored flops. For a pot, a flop (w: its weight in an average, is: what tells its solution from another one of the same flop) and the actions on the flop: the raiser's equity before the turn (eq), and for every card a list: how many cards that differ only by a suit it stands for, how often it comes, then in thousandths the raiser's equity, how often the big blind bets first, the raiser after a check: check, bet 50, 100, 150%, and the big blind's folds and calls against each of these bets (0 0 where the bet is made in under 5% of the cases); then for each of ${KINDS.map(([k]) => k).join(", ")} the share of the raiser's hands in thousandths and in how many percent of the cases they bet.`;
  const { digest, cardFiles } = await import("./web/js/turns.js");
  for (const d of [OUT, FULL]) fs.rmSync(d, { recursive: true, force: true }), fs.mkdirSync(d, { recursive: true });
  for (const [m, p] of Object.entries(data.pots)) {
    const cards = cardFiles(data, m);
    fs.writeFileSync(new URL(`${m}.json`, OUT), JSON.stringify({ ...digest(data, m), ...(cards.length === 1 && { cards: cards[0] }) }));
    if (cards.length > 1) cards.forEach((x, i) => fs.writeFileSync(new URL(`${m}-cards-${i + 1}.json`, OUT), JSON.stringify(x)));
    fs.writeFileSync(new URL(`${m}.json.gz`, FULL), gzipSync(JSON.stringify(p), { level: 9 }));
  }
  fs.writeFileSync(new URL("index.json", OUT), `${JSON.stringify({ lines: data.lines, pots: Object.fromEntries(Object.entries(data.pots).map(([m, p]) => [m, Object.keys(p).length])) }, null, 1)}\n`);
  fs.writeFileSync(new URL("about.json", FULL), `${JSON.stringify({ about, lines: data.lines }, null, 1)}\n`);
  for (const [m, p] of Object.entries(data.pots)) console.log(m, Object.keys(p).length, "flops", data.lines.map(({ key, bet }) => `${bet || "checked"}: ${Object.values(p).filter((x) => x.lines[key]).length}`).join(", "));
  console.log(fs.readdirSync(OUT).map((f) => { const b = fs.readFileSync(new URL(f, OUT)); return `${f} ${(b.length / 1024).toFixed(0)} kB, packed ${(gzipSync(b).length / 1024).toFixed(0)}`; }).join("\n"));
}
