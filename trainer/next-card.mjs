// Writes web/data/next/, what Study shows of every next card on one flop (web/js/next-card.js): node trainer/next-card.mjs FOLDER [how many flops, to try it out]
// One digit for each hand takes a third less room than the rows of js/rows.js (20 kB a flop against 30), and is as easy to read.
// FOLDER is one that turns.mjs reads: stored flops with all their turn cards solved with three bet sizes. This solves nothing, and it only reads there.
import fs from "node:fs";
import { execFile } from "node:child_process";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { gunzipSync, gzipSync } from "node:zlib";
import { install, stopWorkers } from "./test/core/shim.mjs";
import { solved } from "./turns.mjs";

const OUT = new URL("./web/data/next/", import.meta.url);

/** {match: {board: {is, lines: {key: [equity, hands, one text a card]}}}} */
export async function flops(folder, files) {
  install({ library: "bare" });
  const { Tree, libraryIndex } = await import("./web/js/tree.js");
  const { pack, unpack, packBB, unpackBB, cardsToStore, sealOf } = await import("./web/js/next-card.js");
  const { COMBOS, parse, name } = await import("./web/js/cards.js");
  const { dealt, kindOn } = await import("./web/js/range-score.js");
  const list = new Map((await libraryIndex()).map((x) => [x.id, x]));
  const STRONG = ["big", "set", "two"], PAIRS = [...STRONG, "over", "top", "topweak"];
  const figures = {}; // the equities turns.mjs has worked out
  const pots = {};
  for (const f of files) {
    const { b, h, say } = solved(folder, f, list);
    const t = new Tree(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
    const known = (figures[h.match] ??= JSON.parse(gunzipSync(fs.readFileSync(new URL(`./turns-full/${h.match}.json.gz`, import.meta.url)))))[h.board];
    if (!known) say("turns.mjs has no figures for it");
    const flop = parse(h.board);
    const cards = cardsToStore(flop);
    const kinds = new Map();
    const kind = (c, board) => { const k = `${board[3]} ${c}`; if (!kinds.has(k)) kinds.set(k, kindOn(COMBOS[c], board)); return kinds.get(k); };
    const lines = {};
    const bb = {};
    for (const [key, x] of Object.entries(known.lines)) {
      if (Object.keys(x.cards).map((c) => parse(c)[0]).sort((a, b) => a - b).join() !== cards.join()) say("other cards than expected");
      const l = [];
      const nodes = [];
      for (const c of cards) {
        const first = await t.node([...key.split(".").map(Number), name(c)]);
        const v = await t.node([...key.split(".").map(Number), name(c), 0]);
        const w = dealt(v);
        nodes.push({ c, first, v });
        const share = (p, ids) => { let [all, some] = [0, 0]; first.reach[p].forEach((q, i) => { if (!q || COMBOS[i].some((y) => first.board.includes(y))) return; all += q; if (ids.includes(kind(i, first.board))) some += q; }); return some / all; };
        l.push({ c, eq: x.cards[name(c)][2] / 1000, bet: 1 - v.mix[0], lead: 1 - first.mix[0], s0: share(1, STRONG), s1: share(0, STRONG), p0: share(1, PAIRS), p1: share(0, PAIRS), at: (i) => { const q = v.at(i); return q && w[i] > 0 ? [w[i], 1 - q.freq[0]] : null; } });
      }
      const text = pack(flop, l);
      // Read as the app reads it, and written again: nothing is stored that does not come out the same.
      const back = unpack(flop, JSON.parse(JSON.stringify(text)));
      const again = cards.map((c) => { const o = back.find((y) => y.c === c); return { ...o, s0: o.strong[0], s1: o.strong[1], p0: o.pairs[0], p1: o.pairs[1], at: (i) => { const q = o.at(i); return q === null ? null : [1, q]; } }; });
      if (JSON.stringify(pack(flop, again)) !== JSON.stringify(text)) say("it does not come out the same: nothing was written");
      lines[key] = [x.eq, ...text];
      // The big blind: its bets before the raiser acts, and its answers to the bet the raiser takes most over all cards.
      const taken = [1, 2, 3].map((i) => nodes.reduce((s, { first: a, v }) => s + a.mix[0] * v.mix[i], 0));
      const size = 1 + taken.indexOf(Math.max(...taken));
      const RARE = 0.05;
      const rows = [];
      for (const { c, first, v } of nodes) {
        const wf = dealt(first);
        const n = v.mix[size] >= RARE && first.mix[0] >= RARE ? await t.node([...key.split(".").map(Number), name(c), 0, size]) : null;
        const wn = n && dealt(n);
        const raise = (q) => q.slice(2).reduce((a, y) => a + y, 0);
        rows.push({ c, lead: 1 - first.mix[0] >= RARE ? (i) => { const q = first.at(i); return q && wf[i] > 0 ? [wf[i], 1 - q.freq[0]] : null; } : null,
          fold: n?.mix[0], raise: n && raise(n.mix), answer: n && ((i) => { const q = n.at(i); return q && wn[i] > 0 ? [wn[i], q.freq[0], raise(q.freq)] : null; }) });
      }
      const mine = packBB(flop, size, (i) => nodes.some(({ first: a }) => a.reach[0][i] > 0 && a.at(i)), rows);
      const got = unpackBB(flop, JSON.parse(JSON.stringify(mine)));
      for (const r of rows) for (const [f, g] of [[r.lead, got.cards.get(r.c).lead], [r.answer, got.cards.get(r.c).answer]]) for (let i = 0; i < 1326; i++) if (f && f(i) && g(i) === null) say("the big blind's part does not come out the same: nothing was written");
      bb[key] = mine;
    }
    if (Object.keys(lines).length) (pots[h.match] ??= {})[h.board] = { is: sealOf(list.get(h.id)), lines, bb };
  }
  return pots;
}

if (import.meta.url === pathToFileURL(process.argv[1] || "").href) {
  const [folder, some, batch, to] = process.argv.slice(2);
  const all = fs.readdirSync(folder).filter((f) => f.endsWith(".bin")).sort();
  if (batch) {
    const [i, n] = batch.split("/").map(Number);
    fs.writeFileSync(to, JSON.stringify(await flops(folder, all.slice(i, i + n))));
    await stopWorkers();
    process.exit(0);
  }
  if (+some) {
    const p = await flops(folder, all.filter((_, i) => i % Math.floor(all.length / some) === 0));
    for (const [m, l] of Object.entries(p)) console.log(m, Object.entries(l).map(([b, x]) => `${b} ${(JSON.stringify(x).length / 1024).toFixed(1)}`).join(", "));
    const s = Object.values(p).flatMap((l) => Object.values(l)).map((x) => JSON.stringify(x));
    const n = s.reduce((a, x) => a + x.length, 0) / s.length;
    const bb = Object.values(p).flatMap((l) => Object.values(l)).map((x) => JSON.stringify(x.bb)).join("");
    console.log(`big blind: ${(bb.length / s.length / 1024).toFixed(1)} kB each, packed ${(gzipSync(bb).length / s.length / 1024).toFixed(1)}, ${((bb.length / s.length) * all.length / 1e6).toFixed(1)} MB for all`);
    console.log(`${s.length} flops, ${(n / 1024).toFixed(1)} kB each, packed ${(gzipSync(s.join("")).length / s.length / 1024).toFixed(1)}: about ${((n * all.length) / 1e6).toFixed(1)} MB for all ${all.length}`);
    await stopWorkers();
    process.exit(0);
  }
  // In batches, two at a time: all flops in one process take more memory than node has.
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "next-"));
  const SIZE = 60;
  const jobs = Array.from({ length: Math.ceil(all.length / SIZE) }, (_, i) => i);
  const work = async () => { for (let i; (i = jobs.shift()) !== undefined; ) await new Promise((ok, no) => execFile(process.execPath, [fileURLToPath(import.meta.url), folder, "0", `${i * SIZE}/${SIZE}`, path.join(dir, `${i}.json`)], (e, _, err) => (e ? no(new Error(err || e.message)) : ok()))); };
  await Promise.all([work(), work()]);
  const pots = {};
  for (let i = 0; i * SIZE < all.length; i++) for (const [m, p] of Object.entries(JSON.parse(fs.readFileSync(path.join(dir, `${i}.json`))))) Object.assign((pots[m] ??= {}), p);
  fs.rmSync(dir, { recursive: true });
  install({ library: "bare" });
  const { ABOUT, ABOUT_BB, PART } = await import("./web/js/next-card.js");
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(OUT, { recursive: true });
  let size = 0, n = 0;
  for (const [m, p] of Object.entries(pots)) {
    const l = Object.entries(p);
    for (let i = 0; i * PART < l.length; i++) for (const [stem, about, of] of [[m, ABOUT, ({ is, lines }) => ({ is, lines })], [`bb-${m}`, ABOUT_BB, ({ is, bb }) => ({ is, lines: bb })]]) {
      // One flop a line: anybody can read it, and a change stays small.
      const s = `{\n"about":${JSON.stringify(about)},\n${l.slice(i * PART, (i + 1) * PART).map(([b, x]) => `${JSON.stringify(b)}:${JSON.stringify(of(x))}`).join(",\n")}\n}\n`;
      fs.writeFileSync(new URL(`${stem}-${i + 1}.json`, OUT), s);
      size += s.length, n++;
    }
  }
  fs.writeFileSync(new URL("index.json", OUT), `${JSON.stringify({ pots: Object.fromEntries(Object.entries(pots).map(([m, p]) => [m, Object.keys(p)])) })}\n`);
  console.log(`${Object.values(pots).reduce((s, p) => s + Object.keys(p).length, 0)} flops in ${n} files, ${(size / 1e6).toFixed(1)} MB`);
}
