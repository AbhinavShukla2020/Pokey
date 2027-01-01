// Writes web/data/agree.json: for flops of 3-bet and 4-bet pots, which plays several solutions with different starting ranges call right or wrong alike. Rule, limits and judges: bot/eval/THREEBET-AGREE.md, FOURBET-AGREE.md.
//
//   node trainer/agree.mjs FOLDER .. [--pots btn-bb3,co-bb3] [--voters long,dec23,s102,s103] [--out FILE] [--keep yes]
//
// FOLDER (or FOLDER/flops) has the voters' solves, POT_VOTER-FLOP.bin ("btn-bb3_long-Kd8c5h.bin"); the first voter, the app's charts, is the stored flop itself, web/data/flops/POT-FLOP.bin. A flop that lacks
// a voter is left out and named. `--pots`: only the kinds of pots that passed their test; say them, since a kind that did not pass must not go out. The file is written anew each time, with the flops of this call only;
// with `--keep yes` those of other kinds of pots in it stay as they are, letter by letter.
// The form of the file and how it is read: web/js/agree.js. Before it is written every verdict is read back through grade() of the app.
//
// The rule, for a play (all bets are one, all raises are one) of a hand:
//   right    the app's grade says so, and in every other voter's solve it is the favourite, made at least 15% of the time, or under 0.5% of the pot behind
//   wrong    the app's grade says so and it loses at least 3% of the pot, and in every other voter's solve it is not played (under 15%) and at least 3% behind
//   else, or where a voter does not have the hand: no grade
// Losses are shares of the pot as grade() measures it, rounded as in bot/eval/pot-trust/rows.mjs, by which the rule was chosen and is judged. Like there, decisions that come up under 1% of the time are left out.
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
const { Tree } = await import("./web/js/tree.js");
const { sumOf, useAgreed, withAgreed } = await import("./web/js/agree.js");
const M = await import("./web/js/model.js");
const { COMBOS } = await import("./web/js/cards.js");

export const VOTERS = ["long", "dec23", "s102", "s103"];
export const RULE = Object.freeze({ played: 0.15, near: 0.005, behind: 0.03, least: 0.01 });
const ABOUT = "Flops of 3-bet and 4-bet pots, solved with several sets of starting ranges. at: by the way to a decision (places of the actions) and the kind of play, one digit for every hand in the order of the solved flop: 1 right, 2 wrong, 0 no grade. sum: of the numbers of the solved flop.";

/** The tree of a .bin file, or of its bytes. */
export function open(file) {
  let b = typeof file === "string" ? fs.readFileSync(file) : Buffer.from(file);
  if (b[0] === 0x1f && b[1] === 0x8b) b = zlib.gunzipSync(b);
  return new Tree(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
}
const step = (a) => a.t + (a.to ? a.to.toFixed(2) : "");
const cut = (x) => Math.round(x * 1e4) / 1e4;
/** A decision as Practice builds it (postDecision in drills.js), without what grade() does not look at. */
export function decision(v, c, h) {
  const p = v.player;
  const t = h.freq.reduce((a, b) => a + b, 0) || 1;
  return { kind: "postflop", street: v.street, board: v.board, pot: v.pot, toCall: Math.min(v.toCall, v.stacks[p]), seats: v.stacks.map((stack, i) => ({ stack, bet: v.bets[i], hero: i === p })), hero: { seat: p, cards: [...COMBOS[c]].reverse() }, acts: v.acts, freq: h.freq.map((x) => x / t), ev: h.ev, view: v, exploit: v.exploit, trail: [] };
}
/** By kind of play: {i, f: how often, loss, played}. */
export function plays(d) {
  const l = M.byKind(d).map((x) => ({ kind: x.kind, i: x.i, f: x.all.reduce((s, j) => s + d.freq[j], 0), ev: Math.max(...x.all.map((j) => d.ev[j])) }));
  const [best, top] = [Math.max(...l.map((x) => x.ev)), Math.max(...l.map((x) => x.f))];
  const base = Math.max(d.toCall > 0 ? M.price(d).win : d.pot, 1);
  return Object.fromEntries(l.map((x) => [x.kind, { i: x.i, f: x.f, loss: cut((best - x.ev) / base), played: x.f >= top - 1e-6 || x.f >= RULE.played }]));
}
/** The verdict on one play: 1 right, 2 wrong, 0 none. `mark`: the app's own, 1 right, 0 wrong, -1 no grade; `loss` by the app's solve; `others`: the same play in the other solves, null where one does not have the hand. */
export function verdict(mark, loss, others) {
  if (mark < 0 || others.some((x) => !x)) return 0;
  if (mark === 1) return others.every((x) => x.played || x.loss < RULE.near) ? 1 : 0;
  return loss >= RULE.behind && others.every((x) => !x.played && x.loss >= RULE.behind) ? 2 : 0;
}
/** {sum, at, plays, graded: {right, wrong}} of a stored flop and its other solves, shares of the plays as they come up. Fails where one of them is another flop or another tree. */
export async function agree(stored, others) {
  const t = open(stored);
  const o = others.map(open);
  for (const x of o) for (const k of ["line", "seats", "pot", "stack", "board", "betting"]) if (JSON.stringify(x[k]) !== JSON.stringify(t[k])) throw new Error(`not the same flop: ${k}`);
  const out = { sum: sumOf(t.buf, t.base), at: {}, plays: 0, right: 0, wrong: 0 };
  const walk = async (steps, ways, came) => {
    const v = await t.node(steps);
    const w = await Promise.all(o.map((x, k) => x.node(ways[k])));
    const list = t.hands[v.player];
    const kinds = [...new Set(v.acts.map(M.kindOf))];
    const rows = Object.fromEntries(kinds.map((k) => [k, Array(list.length).fill(0)]));
    const reach = v.reach[v.player];
    const total = reach.reduce((a, b) => a + b, 0);
    list.forEach((c, n) => {
      const h = v.at(c);
      if (!h || !(reach[c] > 0)) return;
      const d = decision(v, c, h);
      const own = plays(d);
      const theirs = w.map((x) => ((q) => q && plays(decision(x, c, q)))(x.at(c)));
      for (const k of kinds) {
        const g = M.grade(d, own[k].i);
        const y = (rows[k][n] = verdict(!M.counts(g) ? -1 : g.score === 100 ? 1 : 0, own[k].loss, theirs.map((q) => q?.[k])));
        const share = (came * reach[c]) / total;
        out.plays += share;
        if (y) out[y === 1 ? "right" : "wrong"] += share;
      }
    });
    if (kinds.some((k) => rows[k].some(Boolean))) out.at[steps.join(".")] = Object.fromEntries(kinds.map((k) => [k, rows[k].join("")]));
    for (const [i, a] of v.acts.entries()) {
      const to = w.map((x) => x.acts.findIndex((b) => step(b) === step(a)));
      if (to.includes(-1)) throw new Error("another tree");
      if (came * v.mix[i] >= RULE.least && v.next(i) === "node") await walk([...steps, i], ways.map((x, k) => [...x, to[k]]), came * v.mix[i]);
    }
  };
  await walk([], o.map(() => []), 1);
  return out;
}
/** Does grade() of the app say just what the rule does, for every hand of every decision that the app can show? */
export async function check(stored, id, file) {
  useAgreed(file);
  const t = withAgreed(open(stored), id);
  const { at } = file.flops[id];
  for (const x of t.stored.values()) {
    const v = await t.node(x.s);
    for (const [n, c] of t.hands[v.player].entries()) {
      const h = v.at(c);
      if (!h) continue;
      const d = decision(v, c, h);
      d.acts.forEach((a, i) => {
        const g = M.grade(d, i);
        const [is, want] = [!M.counts(g) ? 0 : g.score === 100 ? 1 : 2, +(at[x.s.join(".")]?.[M.kindOf(a)]?.[n] || 0)];
        if (is !== want) throw new Error(`${id}|${x.s.join(".")} hand ${c}: the app says ${is}, the rule ${want}`);
      });
    }
  }
}
/** The file as text, a line for each decision. `flops`: {id: {sum, at}}. */
export const textOf = (flops, voters) => (Object.keys(flops).length ? `{"about":${JSON.stringify(ABOUT)},\n"voters":${JSON.stringify(voters)},\n"flops":{\n${Object.entries(flops).map(([id, x]) => `${JSON.stringify(id)}:{"sum":${x.sum},"at":{\n${Object.entries(x.at).map(([k, y]) => `${JSON.stringify(k)}:${JSON.stringify(y)}`).join(",\n")}}}`).join(",\n")}\n}}\n` : "{}\n");

async function main(args) {
  const opt = { voters: VOTERS.join(), out: fileURLToPath(new URL("./web/data/agree.json", import.meta.url)) };
  const dirs = [];
  while (args.length) ((a) => (a.startsWith("--") ? (opt[a.slice(2)] = args.shift()) : dirs.push(a)))(args.shift());
  if (!dirs.length || !opt.pots) throw new Error("give the folders of the voters' solves and --pots");
  const [voters, pots] = [opt.voters.split(","), opt.pots.split(",")];
  const found = {}; // flop -> voter -> file
  for (const dir of dirs.flatMap((d) => [d, path.join(d, "flops")]).filter((d) => fs.existsSync(d))) for (const f of fs.readdirSync(dir).sort()) {
    const [, pot, by, board] = /^([a-z]+-[a-z]+[34])_(\w+)-(\w{6})\.bin$/.exec(f) || [];
    if (!pots.includes(pot) || !voters.includes(by)) continue;
    const l = (found[`${pot}-${board}`] ??= {});
    if (l[by]) throw new Error(`two solves of ${f}`);
    l[by] = path.join(dir, f);
  }
  const flops = {};
  for (const [id, l] of Object.entries(found).sort()) {
    const stored = fileURLToPath(new URL(`./web/data/flops/${id}.bin`, import.meta.url));
    const lacks = voters.filter((x) => !l[x]);
    if (lacks.length || !fs.existsSync(stored)) { console.log(`${id}: left out, ${lacks.length ? `no solve by ${lacks.join(", ")}` : "not a stored flop"}`); continue; }
    const x = await agree(stored, voters.map((v) => l[v]));
    console.log(`${id}: ${((100 * (x.right + x.wrong)) / x.plays).toFixed(0)}% of the plays have a grade (${((100 * x.right) / x.plays).toFixed(0)}% right, ${((100 * x.wrong) / x.plays).toFixed(0)}% wrong)`);
    if (!x.right) { console.log(`${id}: left out, nothing in it is right`); continue; } // such as a pot without grades of its own (SHUT in menu.js)
    flops[id] = { sum: x.sum, at: x.at };
    await check(stored, id, { flops: { [id]: flops[id] } });
  }
  if (!Object.keys(flops).length) throw new Error("no flop with all its voters: nothing was written");
  const before = opt.keep && fs.existsSync(opt.out) ? fs.readFileSync(opt.out, "utf8") : "{}";
  const old = JSON.parse(before);
  if (old.flops && old.voters.join() !== voters.join()) throw new Error("the file is by other voters");
  const stay = Object.fromEntries(Object.entries(old.flops || {}).filter(([id]) => !pots.includes(id.slice(0, id.lastIndexOf("-")))));
  const text = textOf({ ...stay, ...flops }, voters);
  for (const [id, x] of Object.entries(stay)) { const own = textOf({ [id]: x }, voters).split("\n").slice(3, -2).join("\n"); if (!text.includes(own) || !before.includes(own)) throw new Error(`${id} would change`); }
  fs.writeFileSync(opt.out, text);
  console.log(`${Object.keys(flops).length} flops${Object.keys(stay).length ? ` beside ${Object.keys(stay).length} that stay` : ""}, ${Math.round(fs.statSync(opt.out).size / 1000)} kB: ${opt.out}`);
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main(process.argv.slice(2));
