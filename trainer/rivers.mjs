// Which river helps whom, over the solved flops of a pot: node trainer/rivers.mjs FOLDER PART OF FILE    (one share of the flops; its figures go to FILE)
//                                                     node trainer/rivers.mjs join FILE..              (writes web/data/rivers.json)
//                                                     node trainer/rivers.mjs picks FOLDER FILE [id..]  (which turns and rivers the solver takes: bot/eval/river-report-plan.md)
// FOLDER holds stored flops with every turn card solved (turns.mjs). This solves nothing: the ranges that reach the river come out of the turn's play, and what a river makes of them is counted.
// Of each flop PICK turn cards stand for all 49: one of every kind there is and the rest from the commonest kinds, always the same ones for the same flop.
import fs from "node:fs";
import { load, stop } from "./test/tutor/app.mjs";
import { solved } from "./turns.mjs";
import { weigh } from "./flop-set.mjs";

export const PICK = 6, RIVERS = 8;
const [R, T, C, G, P, M, U] = await Promise.all(["rivers", "tree", "cards", "card-groups", "study-parts", "model", "util"].map((f) => load(`${f}.js`)));
const mil = (x) => Math.round(x * 1000);

/** The turn cards that stand for a flop: [{c (a name), w}], w: how much of all turns each stands for. `cards`: [{name, kind, w}] */
export function picked(id, cards, many = PICK) {
  let x = 2166136261;
  for (const c of id) x = Math.imul(x ^ c.charCodeAt(0), 16777619) >>> 0;
  const rnd = () => ((x = (Math.imul(x, 1664525) + 1013904223) >>> 0) / 4294967296);
  const all = U.sum(cards.map((y) => y.w));
  const kinds = [...new Set(cards.map((y) => y.kind))].map((k) => ({ k, l: cards.filter((y) => y.kind === k), n: 1 })).map((y) => ({ ...y, w: U.sum(y.l.map((z) => z.w)) }));
  for (let i = kinds.length; i < Math.min(many, cards.length); i++) kinds.filter((y) => y.n < y.l.length).sort((a, b) => b.w / b.n - a.w / a.n)[0].n++;
  return kinds.flatMap(({ l, n, w }) => {
    const left = [...l];
    return Array.from({ length: n }, () => { let r = rnd() * U.sum(left.map((y) => y.w)); const i = left.findIndex((y) => (r -= y.w) <= 0); return left.splice(i < 0 ? left.length - 1 : i, 1)[0]; }).map((y) => ({ c: y.name, w: w / n / all }));
  });
}
/** Both ways from a turn to a river: [{way, share (how often the turn goes so), reach, i}] */
export async function ways(tree, steps, c) {
  const v = await tree.node([...steps, c, 0]);
  const first = await tree.node([...steps, c]);
  if (!(first.mix[0] >= M.RARE)) return [];
  const out = v.mix[0] >= M.RARE ? [{ way: "x", share: first.mix[0] * v.mix[0], reach: v.reachAfter(0), i: 0 }] : [];
  const i = v.mix.reduce((a, f, j) => (j && (!a || f > v.mix[a]) ? j : a), 0);
  if (v.mix[i] >= M.RARE) { const n = await tree.node([...steps, c, 0, i]); if (n.mix[1] >= M.RARE) out.push({ way: "b", share: first.mix[0] * v.mix[i] * n.mix[1], reach: n.reachAfter(1), i }); }
  return out;
}
const [K, S] = await Promise.all(["turns.js", "range-score.js"].map(load));
/** Every way to a river that a flop is looked at in: calls each({key, steps, c, w, on, way, share, reach, i}). */
async function walk(folder, f, list, each) {
  const { b, h } = solved(folder, f, list);
  const t = new T.Tree(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
  const board = C.parse(h.board), x = list.get(h.id);
  for (const key of ["0.0", "0.1.1", "0.2.1", "0.3.1"]) {
    const steps = key.split(".").map(Number);
    const cards = h.nodes.filter((n) => n.s.length === steps.length + 1 && n.s.slice(0, -1).join(".") === key && typeof n.s.at(-1) === "string").map((n) => n.s.at(-1));
    if (!cards.length || !(x.root.mix[0] >= M.RARE && x.reply.mix[steps[1]] >= M.RARE && (steps.length < 3 || x.face[`0.${steps[1]}`][1] >= M.RARE))) continue;
    const all = [];
    for (const c of cards) all.push({ name: c, kind: K.cardKind(C.parse(c)[0], board), w: h.like[c] * U.sum(Array.from(S.dealt(await t.node([...steps, c])))) });
    for (const { c, w } of picked(`${h.id} ${key}`, all)) for (const y of await ways(t, steps, c)) await each({ key, steps, c, w, on: [...board, C.parse(c)[0]], ...y });
  }
  return { id: h.id, match: h.match, board: h.board, is: K.markOf(x) };
}
async function flop(folder, f, list) {
  const got = {};
  const x = await walk(folder, f, list, async ({ key, w, on, way, share, reach }) => {
    const shifts = await P.cardShifts(reach, on, () => true);
    (got[`${key} ${way}`] ??= []).push({ w: w * share, d: await G.cardFigures({ reach, board: on, shifts, p: 1 }) });
  });
  return { ...x, lines: Object.fromEntries(Object.entries(got).map(([k, l]) => [k, R.record(l)])) };
}
/** For the solver: [{line, card, w, ways: [{path, share, rivers: [{c, w, kind}]}]}]. A river is drawn as a turn card is; `w`: how much of all rivers it stands for. The 130% bet is left out. */
async function picks(folder, f, list) {
  const out = [];
  const { id } = await walk(folder, f, list, ({ key, steps, c, w, on, share, reach, i }) => {
    if (key === "0.3.1") return;
    const cards = Array.from({ length: 52 }, (_, k) => k).filter((k) => !on.includes(k)).map((k) => ({ name: C.name(k), kind: K.cardKind(k, on), w: U.sum(Array.from(S.dealt({ player: 0, reach: reach.map((r) => r.map((y, j) => (C.COMBOS[j].some((q) => q === k || on.includes(q)) ? 0 : y))) }))) })).filter((y) => y.w > 0);
    const rivers = picked(`${f.slice(0, -4)} ${key} ${c} ${i}`, cards, RIVERS).map((y) => ({ ...y, kind: K.cardKind(C.parse(y.c)[0], on) }));
    const last = out.at(-1);
    const o = last?.card === c && last.line.join(".") === key ? last : (out.push({ line: steps, card: c, w, ways: [] }), out.at(-1));
    o.ways.push({ path: i ? [0, i, 1] : [0, 0], share, rivers });
  });
  return [id, out];
}

if (process.argv[1]?.endsWith("/rivers.mjs")) {
  const [a, ...rest] = process.argv.slice(2);
  if (a === "solved") {
    // solved RIVERS PICKS.json FILE: what the solved rivers say, one line a flop, for `join`.
    const [folder, picksFile, to] = rest, { play, rows } = await import("./rivers-solved.mjs"), chosen = JSON.parse(fs.readFileSync(picksFile));
    fs.writeFileSync(to, "");
    for (const f of fs.readdirSync(folder).filter((x) => x.endsWith(".bin")).sort()) fs.appendFileSync(to, JSON.stringify({ id: f.slice(0, -4), solved: play(rows(`${folder}/${f}`, chosen).rows) }) + "\n");
  } else if (a === "join") {
    const flops = rest.flatMap((f) => fs.readFileSync(f, "utf8").trim().split("\n").map((l) => JSON.parse(l)));
    const pots = {}, by = new Map();
    for (const x of flops) by.set(x.id, { ...by.get(x.id), ...x });
    flops.splice(0, flops.length, ...[...by.values()].filter((x) => x.lines));
    for (const x of flops.sort((p, q) => (p.id < q.id ? -1 : 1))) if (Object.keys(x.lines).length) (pots[x.match] ??= []).push(x);
    for (const l of Object.values(pots)) weigh(l.map((x) => x.board)).forEach((w, i) => (l[i].w = Math.round(w * 1e4) / 1e4));
    const text = JSON.stringify(R.digest(pots));
    fs.writeFileSync(new URL("./web/data/rivers.json", import.meta.url), text);
    console.log(Object.entries(pots).map(([m, l]) => `${m} ${l.length}`).join(", "), `${(text.length / 1024).toFixed(0)} kB`);
  } else if (a === "picks") {
    const [folder, to, ...ids] = rest;
    const list = new Map((await T.libraryIndex()).map((x) => [x.id, x]));
    const out = {};
    for (const f of fs.readdirSync(folder).filter((f) => f.endsWith(".bin") && (!ids.length || ids.some((x) => f.startsWith(x + ".") || f.startsWith(x + "-")))).sort()) { const [id, l] = await picks(folder, f, list); if (l.length) out[id] = l; }
    fs.writeFileSync(to, JSON.stringify(out));
    const w = Object.values(out).flat().flatMap((x) => x.ways);
    console.log(Object.keys(out).length, "flops", w.length, "ways", w.reduce((s, x) => s + x.rivers.length, 0), "rivers");
  } else {
    // MOST: so many flops and no more, for a loop: what the pages keep for speed fills the memory after about 40. What is in FILE already is not counted again.
    const [part, of, to] = rest;
    const list = new Map((await T.libraryIndex()).map((x) => [x.id, x]));
    const had = new Set(fs.existsSync(to) ? fs.readFileSync(to, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l).id) : []);
    const files = fs.readdirSync(a).filter((f) => f.endsWith(".bin")).sort().filter((_, i) => i % +of === +part).filter((f) => !had.has(f.slice(0, -4)));
    for (const f of files.slice(0, +process.env.MOST || files.length)) { const s = Date.now(); fs.appendFileSync(to, JSON.stringify(await flop(a, f, list)) + "\n"); if (process.env.MOST) console.log(f, Date.now() - s, "ms"); }
    if (!files.length) process.exitCode = 3;
  }
  stop();
}
