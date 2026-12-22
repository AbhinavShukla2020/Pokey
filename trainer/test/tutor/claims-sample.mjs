// Solved decisions to check the app's explanations against (claims.mjs): flops from a folder, turns and rivers solved
// from them, written in the layout of the library's own flops, so that the app's code opens them like any other.
//   FLOPS=<folder with id.bin and id.json> node trainer/test/tutor/claims-sample.mjs OUT [seed] [ids]
// Writes OUT/<id>.bin, <id>.json (the library entry) and <id>.hands.json ([{k, c, p}] for drills.replay). One thread.
// A folder already holding a flop's files is left alone, so a run can be stopped and started again.
//   node trainer/test/tutor/claims-sample.mjs --flop FOLDER ID "f f f r2.5 f c" Qs8s3s   solves one more flop for it
//   node trainer/test/tutor/claims-sample.mjs --small FROM TO FRAMES HANDS   cuts a small part out of a big sample
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { pathToFileURL } from "node:url";
import { cards as C, load, stop } from "./app.mjs";
import { nested, rng } from "../core/shim.mjs";

nested.helpers = false; // one thread: other solvers need the machine
const { Tree, openFlop } = await load("tree.js");
const { isAggro, SEATS } = await load("model.js");
const RARE = 0.03; // as in drills.js: nothing is dealt after an action rarer than this
const THIN = 0.02;
const total = (r) => r.reduce((a, b) => a + b, 0);

/** A tree of kept nodes as a file of the library. nodes: Map "0.1.Th" -> NodeView. */
export function pack(head, start, nodes) {
  const hands = start.reach.map((r) => [...r.keys()].filter((c) => r[c] > 0.0005));
  const weights = hands.map((l, p) => l.map((c) => Math.round(start.reach[p][c] * 1000)));
  const parts = [];
  let off = 0;
  const list = [...nodes].map(([key, v]) => {
    const hs = hands[v.player];
    const na = v.acts.length;
    const b = Buffer.alloc(na * hs.length * 3);
    hs.forEach((c, i) => {
      const h = v.at(c);
      for (let a = 0; a < na; a++) {
        b[a * hs.length + i] = h ? Math.round(h.freq[a] * 255) : 0;
        b.writeInt16LE(h ? Math.max(-32000, Math.min(32000, Math.round(h.ev[a] * 100))) : -32768, na * hs.length + (a * hs.length + i) * 2);
      }
    });
    const at = off;
    off += b.length;
    parts.push(b);
    return { s: key ? key.split(".").map((x) => (/^\d+$/.test(x) ? +x : x)) : [], p: v.player, acts: v.acts.map((a) => ({ ...a })), off: at };
  });
  const json = Buffer.from(JSON.stringify({ ...head, hands, weights, nodes: list }));
  const n = Buffer.alloc(4);
  n.writeUInt32LE(json.length);
  return zlib.gzipSync(Buffer.concat([n, json, ...parts]), { level: 9 });
}

/** Every decision on one street, in the order of the tree: [[steps, view]]. Branches too rare to be stored are left out. */
async function street(tree, steps, out = []) {
  const v = await tree.node(steps);
  out.push([steps, v]);
  for (let i = 0; i < v.acts.length; i++) if (v.next(i) === "node" && tree.has([...steps, i])) await street(tree, [...steps, i], out);
  return out;
}
/** Which decisions of a street the app would deal, and which of its ends lead to another card. */
function reachable(list, root) {
  const first = root.reach.map(total);
  const at = new Map([[list[0][0].join("."), 1]]);
  const asks = [];
  const ends = [];
  for (const [s, v] of list) {
    const p = at.get(s.join("."));
    if (p === undefined) continue;
    asks.push([s, v]);
    v.acts.forEach((a, i) => {
      if (v.mix[i] < RARE) return;
      const r = v.reachAfter(i);
      if (total(r[v.player]) < THIN * first[v.player]) return;
      const k = v.next(i);
      if (k === "node") at.set([...s, i].join("."), p * v.mix[i]);
      else if (k === "card") ends.push({ s: [...s, i], p: p * v.mix[i], bet: v.toCall > 0 });
    });
  }
  return { asks, ends: ends.sort((a, b) => b.p - a.p) };
}
/** Hands of different kinds at a decision, kinds that come up more often first. */
function pickHands(v, n, rand) {
  const reach = v.reach[v.player];
  const most = Math.max(...reach);
  const by = new Map();
  for (const [c, h] of v.hands) {
    if (reach[c] < most * 0.1) continue;
    const r = C.read(C.COMBOS[c], v.board);
    const k = r.cat + (r.draws.some((x) => x.k !== "backdoor") ? "+draw" : "") + (Math.max(...h.freq) < 0.8 ? "?" : "") + v.acts[h.freq.indexOf(Math.max(...h.freq))].t;
    const g = by.get(k) || by.set(k, { k, w: 0, l: [] }).get(k);
    g.w += reach[c];
    g.l.push(c);
  }
  return [...by.values()].map((g) => [rand() ** (1 / Math.sqrt(g.w)), g]).sort((a, b) => b[0] - a[0]).slice(0, n).map(([, g]) => g.l[rand.int(g.l.length)]);
}

async function build(file, out, seed) {
  const entry = JSON.parse(fs.readFileSync(file));
  const rand = rng(seed + [...entry.id].reduce((s, c) => (s * 31 + c.charCodeAt(0)) >>> 0, 7));
  const tree = await openFlop(entry.id);
  tree.fine = { target: 0.004, maxMs: 180000 };
  const nodes = new Map();
  const asks = [];
  let worst = entry.exploit;
  const take = async (steps, hands) => {
    const list = await street(tree, steps);
    list.forEach(([s, v]) => (nodes.set(s.join("."), v), (worst = Math.max(worst, v.exploit))));
    const r = reachable(list, list[0][1]);
    for (const [s, v] of r.asks) for (const c of pickHands(v, hands, rand)) asks.push({ k: `${entry.id}|${s.join(".")}`, c: [...C.COMBOS[c]].reverse(), p: SEATS[6][entry.seats[v.player]] });
    return { ends: r.ends, board: list[0][1].board };
  };
  const card = (board) => C.name(rand.deal(1, board)[0]);
  /** The likeliest end after a bet and the likeliest without one. */
  const two = (ends) => [ends.find((e) => e.bet), ends.find((e) => !e.bet)].filter(Boolean);
  const flop = await take([], 4);
  for (const e of two(flop.ends)) {
    // A card that is stored needs no solving.
    const ready = [...tree.stored.values()].filter((x) => x.s.length === e.s.length + 1 && x.s.slice(0, -1).join(".") === e.s.join(".")).map((x) => x.s.at(-1));
    const t = [...e.s, ready.length ? ready[rand.int(ready.length)] : card(flop.board)];
    const turn = await take(t, 3);
    console.log(entry.id, t.join("."), "turn", tree.cache.get(t.join(".")).exploit);
    for (const f of two(turn.ends).slice(0, 1 + +(e === flop.ends[0]))) {
      const r = [...f.s, card(turn.board)];
      await take(r, 4);
      console.log(entry.id, r.join("."), "river", tree.cache.get(r.join(".")).exploit);
    }
  }
  const head = { id: entry.id, match: entry.match, line: entry.line, seats: entry.seats, board: entry.board, pot: entry.pot, stack: entry.stack, exploit: worst, ev: entry.ev };
  fs.writeFileSync(path.join(out, entry.id + ".bin"), pack(head, tree.start, nodes));
  fs.writeFileSync(path.join(out, entry.id + ".hands.json"), JSON.stringify(asks));
  fs.writeFileSync(path.join(out, entry.id + ".json"), JSON.stringify({ ...entry, exploit: worst }));
  console.log(entry.id, nodes.size, "decisions kept,", asks.length, "hands");
}

/** Cut a sample down: `frames` streets of each flop and `hands` hands at each decision, with only what those need. */
async function small(from, to, hands, only) {
  fs.mkdirSync(to, { recursive: true });
  for (const f of fs.readdirSync(from).filter((x) => x.endsWith(".hands.json") && (!only || only.includes(x.split(".")[0])))) {
    const entry = JSON.parse(fs.readFileSync(path.join(from, f.replace(".hands", ""))));
    const tree = await openFlop(entry.id);
    const all = JSON.parse(fs.readFileSync(path.join(from, f)));
    const by = Map.groupBy ? Map.groupBy(all, (x) => x.k) : all.reduce((m, x) => m.set(x.k, [...(m.get(x.k) || []), x]), new Map());
    const keep = [...by.values()].flatMap((l) => l.slice(0, hands));
    const need = new Map();
    const add = async (s) => tree.has(s) && need.set(s.join("."), await tree.node(s));
    for (const x of keep) {
      const s = x.k.split("|")[1].split(".").filter(Boolean).map((q) => (/^\d+$/.test(q) ? +q : q));
      for (let n = 0; n <= s.length; n++) if (typeof s[n] !== "string") await add(s.slice(0, n));
      const v = await tree.node(s);
      for (let i = 0; i < v.acts.length; i++) if (v.next(i) === "node") await add([...s, i]);
    }
    const nodes = new Map([...need].sort((a, b) => a[0].split(".").length - b[0].split(".").length));
    const head = { id: entry.id, match: entry.match, line: entry.line, seats: entry.seats, board: entry.board, pot: entry.pot, stack: entry.stack, exploit: entry.exploit, ev: entry.ev };
    fs.writeFileSync(path.join(to, entry.id + ".bin"), pack(head, tree.start, nodes));
    fs.writeFileSync(path.join(to, entry.id + ".hands.json"), JSON.stringify(keep));
    fs.writeFileSync(path.join(to, entry.id + ".json"), JSON.stringify(entry));
    console.log(entry.id, nodes.size, keep.length, fs.statSync(path.join(to, entry.id + ".bin")).size);
  }
}

/** A flop solved here: one thread, up to ten minutes. */
async function flop(dir, id, line, board) {
  const { entryFor, pack: bytes } = await load("flop-pool.js");
  const { engine } = await import("./app.mjs");
  const e = await entryFor(line.split(" "), 100, board);
  const pf = await engine.preflop(line.split(" "), {});
  const dead = C.parse(board);
  const ranges = e.seats.map((s) => C.COMBOS.map((c, i) => (c.some((x) => dead.includes(x)) ? 0 : pf.seats[s].reach[C.CLASS[i]])));
  const tree = new Tree({ ranges, board: dead, pot: e.pot, stacks: [e.stack, e.stack], limit: { target: 0.003, maxMs: 600000, maxMb: 1200 } });
  const list = await street(tree, []);
  const [, v] = list[0];
  fs.writeFileSync(path.join(dir, id + ".bin"), zlib.gzipSync(Buffer.from(bytes(tree, v.exploit))));
  fs.writeFileSync(path.join(dir, id + ".json"), JSON.stringify({ id, match: id, who: e.who, pot_type: e.pot_type, line: e.line, seats: e.seats, board, pot: e.pot, stack: e.stack, exploit: v.exploit, ev: [0, 0], kb: 1 }));
  console.log(id, v.exploit, list.length);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const a = process.argv.slice(2);
  if (a[0] === "--small") await small(a[1], a[2], +(a[3] || 1), a[4]?.split(","));
  else if (a[0] === "--flop") await flop(...a.slice(1));
  else {
    const [out, seed = "1", ids] = a;
    fs.mkdirSync(out, { recursive: true });
    for (const f of fs.readdirSync(process.env.FLOPS).filter((x) => /^[^.]+\.json$/.test(x) && (!ids || ids.split(",").includes(x.slice(0, -5))))) {
      if (fs.existsSync(path.join(out, f.replace(".json", ".hands.json")))) continue;
      await build(path.join(process.env.FLOPS, f), out, +seed).catch((e) => console.error(f, e));
    }
  }
  await stop();
}
