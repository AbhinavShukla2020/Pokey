// The solved flops (data/flops) and multiway pots (data/multi), wherever the app was opened. Our own server and the iPhone app have each one
// as a packed file, id.bin. The hosted copy has them as JSON that anybody can read (trainer/plain.mjs), under names that change with their content:
// several to a file. Its list says which. A file is fetched
// when something in it is opened and then kept on the device (js/kept-files.js). All ways end in the same bytes, which Tree (tree.js) and
// Pot (multiway-lib.js) read.
import { drop, keep, take } from "./kept-files.js";
import { NEWER, notHere } from "./menu.js";
import { ask } from "./files.js";
import { COMBOS, parse } from "./cards.js";
import { Near, Rows, cellsOf, flat, leads, order, twins } from "./rows.js";

const WORDS = { flops: ["flop", "solved flops"], multi: ["pot", "multiway pots"] };
const at = (f) => new URL("../" + f, import.meta.url).href;
/** The address of a list; `kind` is "flops" or "multi". */
export const listOf = (kind) => at(globalThis.pokeyData?.[kind] || `data/${kind}/index.json`);

/**
 * The bytes of one solution. `list()` gives the entries of its kind. Fails with `lost: true` when it is missing, damaged or out of reach, and with
 * `newer: true` as well when that is because a new version of the app has taken this one's place: then no other file of this page is worth a try.
 */
export const stored = (kind, id, list) => bytes(kind, id, list).catch(async (e) => {
  if (e.lost && (e.gone || (await globalThis.pokeyNewer?.()))) throw Object.assign(new Error(NEWER), { lost: true, newer: true });
  throw e;
});
async function bytes(kind, id, list) {
  const sorry = () => Object.assign(new Error(`That ${WORDS[kind][0]} could not be loaded.`), { lost: true });
  if (globalThis.pokeyData?.[kind]) {
    const { file } = (await list()).find((x) => x.id === id) || {};
    if (!file) throw sorry();
    const text = await textOf(file, sorry);
    try {
      return kind === "flops" ? flopOf(text, id) : bytesOf(text.includes(',\n"pots":[\n') ? partOf(text, id) : text);
    } catch {
      throw sorry(); // where nothing can be checked by its sum
    }
  }
  const r = await ask(at(`data/${kind}/${id}.bin`)).catch(() => null);
  if (!r) throw Object.assign(new Error(notHere(`That ${WORDS[kind][0]}`)), { lost: true, away: true });
  if (!r?.ok) throw Object.assign(sorry(), { gone: r?.status === 410 }); // sw.js: the server has another one by now
  const b = await r.arrayBuffer().catch(() => null);
  if (!b) throw Object.assign(new Error(notHere(`That ${WORDS[kind][0]}`)), { lost: true, away: true }); // it broke off on the way
  const [x, y] = new Uint8Array(b, 0, 2);
  if (x !== 0x1f || y !== 0x8b) return b; // a server may have unpacked it, and the first pots never were packed
  if (typeof DecompressionStream !== "function") throw new Error(`This browser is too old to open ${WORDS[kind][1]}. Update it to use them.`);
  return new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer().catch(() => Promise.reject(sorry()));
}

const texts = new Map(); // the last files, since the next flop is often in the same one; two asked for at once are fetched once
function textOf(file, sorry) {
  if (!texts.has(file)) {
    const p = whole(file, sorry).then((b) => new TextDecoder().decode(b));
    texts.set(file, p);
    p.catch(() => texts.delete(file));
    if (texts.size > 2) texts.delete(texts.keys().next().value);
  }
  return texts.get(file);
}
/** What belongs to one flop or pot in a file of several, in the form of a file of its own. */
export function partOf(text, id) {
  const from = text.indexOf(`\n{"id":${JSON.stringify(id)},\n"head":`);
  const to = text.indexOf("\n]}", from + 1);
  if (from < 0 || to < 0) throw new Error("not in this file");
  return text.slice(from + 1, to + 3);
}
/** The bytes of one flop out of a file of several (`packText` in trainer/plain.mjs says how it is laid out). Only what belongs to it is read. */
export function flopOf(text, id) {
  const { head: { group = 0, tree, every, ...own }, nodes } = JSON.parse(partOf(text, id));
  const { rows, same, ranges, trees } = [JSON.parse(text.split("\n", 2)[1].slice('"shared":'.length, -1))].flat()[group];
  const head = { ...same, ...own };
  if (!head.hands) {
    const on = new Set(parse(head.board));
    const both = ranges.map(({ hands, weights }) => {
      const w = flat(weights, hands.length);
      return hands.map((c, i) => [c, w[i]]).filter(([c]) => !COMBOS[c].some((k) => on.has(k)));
    });
    head.hands = both.map((l) => l.map(([c]) => c));
    head.weights = both.map((l) => l.map(([, w]) => w));
  }
  let off = 0;
  head.nodes = trees[tree].map((x, i) => {
    const at = off;
    off += 3 * x.acts.length * head.hands[x.p].length;
    return { ...x, ...head.nodes[i], off: at };
  });
  if (nodes.length !== head.nodes.length) throw new Error("a stored solution is not whole");
  const lead = new TextEncoder().encode(JSON.stringify(head));
  const base = 4 + lead.length;
  const out = new ArrayBuffer(base + head.nodes.reduce((s, x) => s + 3 * x.acts.length * head.hands[x.p].length, 0));
  const see = new DataView(out);
  see.setUint32(0, lead.length, true);
  new Uint8Array(out).set(lead, 4);
  // `rows` 2: written by `Near`, and of twins one stands for all, unless the flop says `every`. Files without it are from before, and every hand stands in them.
  const sets = head.hands.map((l) => (rows !== 2 ? order(head.board, l).map((i) => [i]) : every ? twins(head.board, l).flat().map((i) => [i]) : twins(head.board, l)));
  const kinds = head.hands.map((l) => Array.from({ length: 3 }, () => (rows === 2 ? new Near(l.length) : new Rows(l.length))));
  head.nodes.forEach((x, i) => {
    const { hands, round, freq, ev } = nodes[i];
    const n = head.hands[x.p].length;
    const na = x.acts.length;
    const at = base + x.off;
    if (freq.length !== na - 1 || ev.length !== na) throw new Error("a stored solution is not whole");
    const mine = cellsOf(sets[x.p], hands);
    const cells = mine.map(([c]) => c);
    if (hands) for (let j = 0; j < na * n; j++) see.setInt16(at + na * n + 2 * j, NEVER, true);
    const [rounds, freqs, evs] = kinds[x.p];
    const worth = ev.map((text) => evs.read(cells, text));
    const lead = rows === 2 ? leads(worth) : [];
    const first = rounds.read(cells, round, [lead[0]]).map((v) => 200 - v);
    const put = (a, l) => l.forEach((v, j) => mine[j].forEach((c) => see.setUint8(at + a * n + c, v)));
    freq.forEach((text, a) => ((l) => (put(a + 1, l), l.forEach((v, j) => (first[j] -= v))))(freqs.read(cells, text, [lead[a + 1]])));
    put(0, first);
    worth.forEach((l, a) => l.forEach((v, j) => mine[j].forEach((c) => see.setInt16(at + na * n + 2 * (a * n + c), v, true))));
  });
  return out;
}

/** A file that is what its name promises (`...-<start of its sum>.json`): the one kept here, or fetched. One that is not is asked for once more, past the browser's store. */
async function whole(file, sorry) {
  const sure = async (b) => {
    const sum = [...new Uint8Array(await crypto.subtle.digest("SHA-256", b))].map((v) => v.toString(16).padStart(2, "0")).join("");
    return file.endsWith(`-${sum.slice(0, 12)}.json`);
  };
  const checks = !!globalThis.crypto?.subtle;
  const mine = checks && (await take(file));
  if (mine) {
    if (await sure(mine)) return mine;
    drop(file);
  }
  for (const how of [undefined, { cache: "reload" }]) {
    const b = await ask(at(file), how).then((r) => (r.ok ? r.arrayBuffer() : null)).catch(() => null);
    if (!b) continue;
    if (!checks) return b;
    if (await sure(b)) {
      keep(file, b);
      return b;
    }
  }
  throw sorry();
}

/**
 * The entries of a list. That of the flops says once per kind of pot what its flops have in common (`listText` in trainer/plain.mjs),
 * or it would grow by 600 bytes a flop; what comes out is the same as the plain list, which is read too.
 */
export function entries(list) {
  if (Array.isArray(list)) return list;
  return list.pots.flatMap(({ keys, same, own, flops }) => flops.map((row) => {
    const x = {};
    for (const k of keys) {
      const [, a, b] = /^([^.]+)\.?(.*)$/.exec(k);
      const i = own.indexOf(k);
      const the = (n) => (own.includes(n) ? row[own.indexOf(n)] : same[n]);
      const v = i < 0 ? (k === "id" && !(k in same) ? `${the("match")}-${the("board")}` : structuredClone(same[k])) : k === "file" ? list.files[row[i]] : row[i];
      if (a === "face" && b && v === null) continue; // no such bet on this flop
      if (b) (x[a] ??= {})[b] = v;
      else x[a] = v;
    }
    return x;
  }));
}

const NEVER = -32768; // the value of a hand that does not get there
/** The JSON of a multiway pot (`potText` in trainer/plain.mjs) as the unpacked .bin file has it, to the last byte (engine/src/bin/multilib.rs says how that is laid out). */
export function bytesOf(text) {
  const { head, ranges, nodes } = JSON.parse(text);
  const lead = new TextEncoder().encode(text.split("\n", 2)[1].slice('"head":'.length, -1)); // as it was written: 4.0 stays 4.0
  const base = 4 + lead.length;
  let size = 0;
  for (const s of head.streets) {
    for (const r of s.ranges) size += 4 * r.n;
    for (const x of s.nodes) size += (4 * x.acts.length + 1) * s.ranges[x.p].n;
  }
  const out = new ArrayBuffer(base + size);
  const see = new DataView(out);
  see.setUint32(0, lead.length, true);
  new Uint8Array(out).set(lead, 4);
  const lines = nodes.values();
  const lists = ranges.values();
  const next = (all) => {
    const { value, done } = all.next();
    if (done) throw new Error("a stored solution is not whole");
    return value;
  };
  for (const s of head.streets) {
    const seats = s.ranges.map(({ n, off }) => {
      const { hands, weights } = next(lists);
      const list = Array.from(new Rows(n).read([...Array(n).keys()], hands));
      const sorted = order(s.board, list);
      list.forEach((c, i) => see.setUint16(base + off + 2 * i, c, true));
      new Rows(n).read(sorted, weights).forEach((w, j) => see.setUint16(base + off + 2 * (n + sorted[j]), w, true));
      return { n, sorted, rows: Array.from({ length: 5 }, () => new Rows(n)) };
    });
    for (const x of s.nodes) {
      const { hands, round, freq, ev, noise, eq } = next(lines);
      const { n, sorted, rows } = seats[x.p];
      const at = base + x.off;
      const na = x.acts.length;
      if (freq.length !== na - 1 || ev.length !== na || noise.length !== na) throw new Error("a stored solution is not whole");
      const cells = cellsOf(sorted, hands);
      if (hands) {
        for (let j = 0; j < na * n; j++) see.setInt16(at + na * n + 2 * j, NEVER, true), see.setUint8(at + 3 * na * n + j, 255);
        for (let j = 0; j < n; j++) see.setUint8(at + 4 * na * n + j, 255);
      }
      const first = rows[0].read(cells, round).map((v) => 200 - v); // the first action was played as often as the others leave
      freq.forEach((r, a) => rows[1].read(cells, r).forEach((v, j) => (see.setUint8(at + (a + 1) * n + cells[j], v), (first[j] -= v))));
      first.forEach((v, j) => see.setUint8(at + cells[j], v));
      ev.forEach((r, a) => rows[2].read(cells, r).forEach((v, j) => see.setInt16(at + na * n + 2 * (a * n + cells[j]), v, true)));
      noise.forEach((r, a) => rows[3].read(cells, r).forEach((v, j) => see.setUint8(at + 3 * na * n + a * n + cells[j], v)));
      rows[4].read(cells, eq).forEach((v, j) => see.setUint8(at + 4 * na * n + cells[j], v));
    }
  }
  if (!lines.next().done || !lists.next().done) throw new Error("a stored solution is not whole");
  return out;
}
