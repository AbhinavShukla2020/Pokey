// Every kind of decision before the flop that the app grades: where the grade comes from, and how often other sources contradict it.   Method and results: ../PREFLOP-AUDIT.md
//
//   node bot/eval/preflop-audit/audit.mjs DATA [--only first,stacks] [--deals 300] [--json OUT]       DATA: the folder bot/data of the main checkout (read only; it is not in git)
//
// It changes nothing and decides nothing. Parts (--only): six, tables, stacks, sizes, dealt (what the drills really deal), mix (what Endless deals), play (what comes up at the app's table against bots).
// Grades are those of the app's own modules. The others:
//   own     five more trainings of our own program, other seeds or code: long, s102, s103, next, dec23. They show noise, not faults that all of them share.
//   gtopen  a solution by another program (gtop.mjs), six seats, 100 bb, no limps but the small blind's. Three to five seats are held against it with the first seats folded.
// A source is asked about a hand only where that hand gets to the decision by its own charts at least one time in fifty.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { openGtop } from "./gtop.mjs";

const T = new URL("../../../trainer/", import.meta.url).href;
const args = process.argv.slice(2);
const DATA = args.shift();
const opt = {};
while (args.length) opt[args.shift().replace(/^--/, "")] = args.shift();
const wanted = (x) => !opt.only || opt.only.split(",").includes(x);
if (!DATA) throw new Error("give the folder bot/data");

globalThis.pokeyAllSpots = false; // an ordinary player
const shim = await import(T + "test/core/shim.mjs");
const { load, stop, drills: D } = await import(T + "test/tutor/app.mjs");
const [S, M, C, O, B, TR, E, MIX, store, SZ] = await Promise.all(["seats", "model", "cards", "close-opens", "bb-exact", "trust", "engine", "mix", "store", "size-mark"].map((f) => load(f + ".js")));
await O.closeOpens();
await S.bigTables();

/* ---------- the other sources ---------- */
const own = {};
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "preflop-audit-"));
for (const [k, f] of Object.entries({ long: "deep-runs/fourbet-agree-2027-01-01/charts/long.bin", s102: "deep-runs/fourbet-agree-2027-01-01/charts/s102.bin", s103: "deep-runs/fourbet-agree-2027-01-01/charts/s103.bin", next: "blueprint-next.bin", dec23: "cache/preflop-2026-12-23/final-now.bin" })) {
  let b = fs.readFileSync(path.join(DATA, f));
  if (b[0] === 0x1f && b[1] === 0x8b) b = zlib.gunzipSync(b);
  const at = path.join(tmp, k + ".bin");
  fs.writeFileSync(at, b);
  shim.install({ data: { "preflop.bin": at } });
  own[k] = shim.rawEngine();
}
fs.rmSync(tmp, { recursive: true });
shim.install();
globalThis.pokeyAllSpots = false;
const gtop = openGtop(path.join(DATA, "deep-runs/fourbet-agree-2027-01-01/gto/six.gtop"));

const KINDS = { fold: 0, check: 1, call: 1, raise: 2 };
const sum = (l) => l.reduce((a, b) => a + b, 0);
const size = (k) => C.classSize(k);
const upTo = (line) => line.filter((t) => t[0] === "r").length;
/** The other sources at a decision: {name: (k) -> [fold, check or call, raise] or null}. */
function others(line, n, stack) {
  const out = {};
  const extra = n > 6 && S.beforeLojack(line, n); // a seat that six players do not have: only dec23 was trained for it
  for (const [k, ask] of Object.entries(own)) {
    if (extra && k !== "dec23") continue;
    let p;
    try { p = ask({ op: "preflop", line, players: n, stack }); } catch { continue; }
    if (!p.known || p.over || !p.grid) continue;
    const reach = p.seats[p.seat].reach;
    out[k] = (c) => {
      const q = p.grid[c];
      const t = q ? sum(q) : 0;
      if (t < 0.97 || E.untaught(q) || reach[c] < 0.02) return null;
      const o = [0, 0, 0];
      p.acts.forEach((a, i) => (o[KINDS[M.kindOf(a)]] += q[i] / t));
      return o;
    };
  }
  const six = n > 6 ? TR.asSix(line, n) : n > 2 ? [...Array(6 - n).fill("f"), ...line] : null;
  const first = line.find((t) => t[0] === "r");
  const g = six && stack === 100 && !(first && +first.slice(1) > 3.01) && gtop.at(six);
  if (g) out.gtopen = (c) => (g.reach(c) < 0.02 ? null : g.q(c));
  return out;
}

/* ---------- counting ---------- */
const FIELDS = ["plays", "graded", "measured", "rough", "right", "wrong", "hands", "none", ...["own", "gto"].flatMap((s) => ["seen", "seenWrong", "wrongMain", "wrongPlayed", "seenRight", "rightGone", "blame", "blameM", "asked"].map((f) => s + f))];
const rows = new Map();
const rowOf = (part, name, extra = {}) => { const k = part + "|" + name; if (!rows.has(k)) rows.set(k, { part, name, lines: 0, freq: 0, ...extra, ...Object.fromEntries(FIELDS.map((f) => [f, 0])), by: {} }); return rows.get(k); };
/**
 * One hand of one decision, with weight w. Of the plays with a grade: `measured`, a value worked out on solved flops for that very hand stands behind it; else the chart decides, `rough`: with a rough value
 * from playing the hand out beside it (data/defend.json, known to 0.3 to 0.5 bb), which counts as the chart alone here.
 *   wrongMain     called wrong by the chart alone, and the main play of the other source       wrongPlayed   the same, made there at least 15% of the time
 *   rightGone     called right by the chart alone, and there made under 15% and not the main play
 *   blame         how often the app says "wrong" to somebody who plays as the other source does, by the chart alone; blameM: by a measured value
 */
function count(r, d, w, src, k) {
  const o = O.openOf(d) || B.recordOf(d);
  const g = M.byKind(d).map((x) => { const m = M.grade(d, x.i, { simple: true }); return { j: KINDS[x.kind], m, on: M.counts(m), right: m.score === 100, value: !!(o || B.threeBetOf(d, x.i)), rough: !!d.worth }; });
  r.hands += w;
  r.none += w * !g.some((x) => x.on);
  for (const x of g) { r.plays += w; r.graded += w * x.on; r.measured += w * (x.on && x.value); r.rough += w * (x.on && !x.value && x.rough); r.right += w * (x.on && x.right); r.wrong += w * (x.on && !x.right); }
  const list = Object.entries(src).map(([name, f]) => [name, f(k)]).filter(([, q]) => q);
  tryRule(r, d, w, g.map((x) => x.j), Object.fromEntries(list), Object.keys(src));
  for (const s of ["own", "gto"]) {
    const l = list.filter(([name]) => (name === "gtopen") === (s === "gto"));
    for (const [name, q] of l) {
      const v = w / l.length;
      const top = Math.max(...q);
      let [blame, blameM] = [0, 0];
      for (const x of g) {
        if (!x.on) continue;
        if (!x.right) (x.value ? (blameM += q[x.j]) : (blame += q[x.j]));
        if (x.value) continue;
        r[s + "seen"] += v;
        if (x.right) { r[s + "seenRight"] += v; r[s + "rightGone"] += v * (q[x.j] < 0.15 && q[x.j] < top - 1e-6); }
        else { r[s + "seenWrong"] += v; r[s + "wrongMain"] += v * (q[x.j] >= top - 1e-6); r[s + "wrongPlayed"] += v * (q[x.j] >= 0.15); }
      }
      r[s + "blame"] += v * blame; r[s + "blameM"] += v * blameM; r[s + "asked"] += v;
      const y = (r.by[name] ??= [0, 0]);
      y[0] += w * blame; y[1] += w;
    }
  }
}
/**
 * What a rule by agreement would leave, and how it does: the rule of ../PREFLOP-AGREE.md. Right: every voter makes the play at least 30% of the time. Wrong: our chart makes it at most 5%, every other voter at most 10%. Else, or where a voter
 * lacks the hand, no grade. Judged (a) by gtopen, which then has no vote, and (b) by each of our own trainings in turn, with gtopen voting where it has the spot. Turned: called right and made under 15% by the judge and not its main play, or
 * called wrong and made at least 15%. `all`: every source votes, as it would ship. "live": without the hands that every voter folds at least 95% of the time.
 */
const verdict = (me, l, j) => (me[j] >= 0.3 && l.every((q) => q[j] >= 0.3) ? 1 : me[j] <= 0.05 && l.every((q) => q[j] <= 0.1) ? -1 : 0);
function tryRule(r, d, w, plays, votes, names) {
  const row = d.view?.chart?.[C.classOf(...d.hero.cards)] || d.freq;
  const me = [0, 0, 0];
  const t = sum(row);
  d.acts.forEach((a, i) => (me[KINDS[M.kindOf(a)]] += row[i] / t));
  const all = names.map((n) => votes[n]);
  const full = all.every(Boolean) && all.length > 1;
  const dull = [me, ...all.filter(Boolean)].every((q) => q[0] >= 0.95);
  const u = (r.rule ??= {});
  const put = (k, l, judge) => {
    for (const c of dull ? ["all"] : ["all", "live"]) {
      const o = (u[k + " " + c] ??= { plays: 0, graded: 0, wrong: 0, hands: 0, right: 0, turned: 0, large: 0, wrongTurned: 0 });
      const v = plays.map((j) => (l && (!judge || judge !== "none") ? verdict(me, l, j) : 0));
      o.hands += w;
      o.right += w * v.includes(1);
      plays.forEach((j, i) => {
        o.plays += w;
        if (!v[i]) return;
        o.graded += w;
        o.wrong += w * (v[i] < 0);
        if (!judge) return;
        const main = judge[j] >= Math.max(...judge) - 1e-6;
        const bad = v[i] > 0 ? judge[j] < 0.15 && !main : judge[j] >= 0.15;
        o.turned += w * bad;
        o.wrongTurned += w * (bad && v[i] < 0);
        o.large += w * (v[i] > 0 ? judge[j] < 0.05 && !main : main);
      });
    }
  };
  put("ships", full ? all : null, null);
  const mine = names.filter((n) => n !== "gtopen");
  if (names.includes("gtopen") && votes.gtopen) put("gtopen", mine.every((n) => votes[n]) ? mine.map((n) => votes[n]) : null, votes.gtopen);
  for (const n of mine) if (votes[n]) put("own", names.every((x) => x === n || votes[x]) ? names.filter((x) => x !== n).map((x) => votes[x]) : null, votes[n]);
}
const CARDS = Array.from({ length: 169 }, (_, k) => C.COMBOS[C.COMBOS.findIndex((c) => C.classOf(...c) === k)]);
/** A whole decision: every hand by how often it gets there. `p`: how often the decision comes up, per hand dealt to the table. */
async function decision(r, line, n, stack, p = 1) {
  const pf = await S.openingChart(line, { ...(n !== 6 && { players: n }), ...(stack !== 100 && { stack }) });
  if (!pf?.known || !pf.grid || pf.over) return null;
  const src = others(line, n, stack);
  const reach = pf.seats[pf.seat].reach;
  const all = sum(reach.map((x, k) => x * size(k)));
  for (let k = 0; k < 169; k++) {
    const w = (reach[k] * size(k)) / all;
    if (!(w > 1e-4)) continue;
    const d = pf.grid[k] && (await D.preflopSpot(pf, line, stack, CARDS[k], "audit"));
    if (!d) { r.hands += p * w; r.none += p * w; continue; }
    count(r, d, p * w, src, k);
  }
  r.lines++;
  r.freq += p;
  return pf;
}

/* ---------- the kinds ---------- */
/** What sort of decision a line leads to. Null: a limper or a caller is in, which has a check of its own (../PREFLOP-AGREE.md). */
function sortOf(line, n) {
  const names = S.acting(n);
  const out = new Set();
  const did = [];
  let s = 0;
  const on = () => { while (out.has(s)) s = (s + 1) % n; };
  for (const t of line) { on(); if (t === "f") out.add(s); did.push([s, t]); s = (s + 1) % n; }
  on();
  const ups = did.filter(([, t]) => /^[ra]/.test(t));
  const mine = did.filter(([x]) => x === s).length > 0;
  const blind = (x) => x >= n - 2;
  const first = did.findIndex(([, t]) => t !== "f");
  if (n === 2) return ups.length ? `heads-up: against a ${["raise", "3-bet", "4-bet", "5-bet"][ups.length - 1]}` : line.length ? "heads-up: big blind after a limp" : "heads-up: small blind first in";
  if (first < 0) return s === n - 2 ? "first in: SB" : `first in: ${names[s]}`;
  if (did[first][0] === n - 2) {
    const limp = did[first][1] === "c";
    return `blinds: ${names[s]} ${ups.length === 0 ? "after a limp" : ups.length === 1 ? (limp ? "limped, then raised" : "against a raise") : limp ? "after a limp and raises" : ups.length === 2 ? "against a 3-bet" : "against a 4-bet or more"}`;
  }
  if (did.some(([, t]) => t === "c")) return null;
  const last = ups.at(-1)[0];
  if (ups.length === 1) return s === n - 1 ? `BB against a raise from ${names[last]}` : blind(s) ? "SB against one raise" : "one raise, seats before the blinds";
  if (ups.length === 2) return !mine ? "a raise and a 3-bet before you" : TR.checkedThree(line, n) ? `BTN's raise against a blind's 3-bet` : blind(last) ? "other raises against a blind's 3-bet" : "a raise against a 3-bet in position";
  return ups.length === 3 ? (mine ? "against a 4-bet" : "three raises before you") : "against a 5-bet";
}
const broad = (s) => (/^first in: SB/.test(s) ? "small blind first in" : /^first in/.test(s) ? "first in, before the small blind" : /^blinds/.test(s) ? "blind against blind" : /^BB/.test(s) ? "big blind against one raise" : /one raise/.test(s) ? "one raise, other seats" : /4-bet|three raises|5-bet/.test(s) && !/heads/.test(s) ? "4-bets and more" : /heads-up/.test(s) ? s : "3-bets");
/** All decisions that come up at least once in 1 / LEAST hands when everybody plays our charts. Ranges are taken as independent of each other. */
const LEAST = 2e-5;
async function walk(n, stack, name, least = LEAST) {
  const go = async (line, p) => {
    const pf = await S.openingChart(line, { ...(n !== 6 && { players: n }), ...(stack !== 100 && { stack }) });
    if (!pf || pf.over || !pf.known || !pf.grid) return;
    const s = sortOf(line, n);
    if (s) await decision(name(s, line), line, n, stack, p);
    const raw = await E.chartPreflop(line, { ...(n !== 6 && { players: n }), ...(stack !== 100 && { stack }) });
    const reach = raw.seats[raw.seat].reach;
    const all = sum(reach.map((x, k) => x * size(k)));
    const share = raw.acts.map((_, i) => sum(reach.map((x, k) => (raw.grid[k] ? x * size(k) * raw.grid[k][i] : 0))) / all);
    const usual = raw.acts.map((a, i) => [a, i]).filter(([a]) => a.t === "r" && !a.allin).sort((a, b) => share[b[1]] - share[a[1]])[0]?.[1];
    for (const [i, a] of raw.acts.entries()) {
      if (a.t === "r" && !a.allin && i !== usual) continue; // one size of each raise
      const q = p * (i === usual ? sum(raw.acts.map((b, j) => (b.t === "r" && !b.allin ? share[j] : 0))) : share[i]);
      if (q >= least) await go([...line, a.t === "r" ? (a.allin ? "a" : "r" + a.to) : a.t], q);
    }
  };
  await go([], 1);
}

const say = (...a) => process.stderr.write(a.join(" ") + "\n");
const began = Date.now();
const lap = (x) => say(`${x}: ${Math.round((Date.now() - began) / 1000)} s`);
if (wanted("six")) await walk(6, 100, (s) => rowOf("six", s)), lap("six");
if (wanted("tables")) for (const n of [2, 3, 4, 5, 7, 8]) {
  const extra = (line) => n > 6 && S.beforeLojack(line, n);
  await walk(n, 100, (s, line) => rowOf("tables", `${n > 6 ? (extra(line) ? `${n} players, a seat before the lojack is in or to act` : `${n} players, those seats folded`) : `${n} players`}: ${n > 6 && extra(line) ? (line.every((t) => t === "f") ? "first in" : "all else") : broad(s)}`), 1e-4);
  lap(n + " players");
}
if (wanted("stacks")) for (const stack of [20, 40, 60, 150, 200]) await walk(6, stack, (s) => rowOf("stacks", `${stack} bb: ${broad(s)}`), 1e-4), lap(stack + " bb");
if (wanted("sizes")) for (const to of [2, 2.2, 3, 3.5, 4, 5]) for (const l of S.linesOf(6).filter((x) => x.spot === "vs_open")) await decision(rowOf("sizes", `raise to ${to}: ${l.hero === 5 ? "big blind" : "other seats"}`), l.line.map((t) => (t === "R" ? "r" + to : t)), 6, 100, l.w || 1);
if (wanted("sizes")) for (const to of [3, 4]) for (const l of S.linesOf(6).filter((x) => x.spot === "vs_3bet")) {
  const line = [];
  for (const t of l.line) line.push(t !== "R" ? t : !upTo(line) ? "r" + to : "r" + (await E.preflop(line)).acts.find((a) => a.t === "r" && !a.allin).to);
  await decision(rowOf("sizes", `opened to ${to}, against a 3-bet`), line, 6, 100, l.w || 1);
}
if (wanted("sizes")) lap("sizes");

/* ---------- two more places ---------- */
if (wanted("other")) {
  // Quickfire, "Range recall" and "Paint a range": play or fold first in, one time in five from the small blind (rangesGame in quickfire-games.js). Only hands the chart plays or folds clearly are asked as right or wrong there.
  const line = Array(4).fill("f");
  const pf = await E.preflop(line);
  const src = others(line, 6, 100);
  console.log("\n### Quickfire, the small blind first in: play or fold, combos\n");
  for (const [n, f] of Object.entries(src)) {
    let [asked, off, all] = [0, 0, 0];
    const names = [];
    for (let k = 0; k < 169; k++) {
      const [q, a] = [f(k), pf.grid[k][0]];
      if (!q) continue;
      all += size(k) * (1 - q[0]);
      if (M.outOfOrder(pf, k) !== null || (a > 0.1 && a < 0.9)) continue;
      asked += size(k);
      if (a <= 0.1 ? q[0] > 0.5 : q[0] < 0.5) (off += size(k)), names.push(C.className(k));
    }
    console.log(`- ${n} plays ${((100 * all) / 1326).toFixed(0)}% of hands. Of ${asked} combos asked as clear it does the other thing with ${off} (${((100 * off) / asked).toFixed(1)}%): ${names.join(" ")}`);
  }
  // A live rake: 10% up to 3 bb takes 0.30 bb more from a call by the big blind than the 5% up to 4 bb the values were worked out with (../big-opens-plan.md, an average over hands).
  console.log("\n### The big blind's clear calls at a live rake, combos\n");
  const m = JSON.parse(fs.readFileSync(new URL(T + "web/data/bb-exact.json"), "utf8"));
  for (const z of [m, ...m.sizes]) for (const [seat, l] of Object.entries(z.marks)) {
    let [all, open, lost] = [0, 0, 0];
    for (const [h, [mark, v, e]] of Object.entries(l)) {
      if (mark !== "call") continue;
      const w = h.length === 2 ? 6 : h[2] === "s" ? 4 : 12;
      all += w;
      if (v - 0.3 < -e) lost += w;
      else if (v - 0.3 <= Math.max(e, 0.05)) open += w;
    }
    console.log(`- raise to ${z.to} from ${seat}: ${all} combos are clear calls; ${open} would not be clear any more, ${lost} would be clear folds`);
  }
}

/* ---------- what is really dealt ---------- */
const N = +opt.deals || 300;
const signal = new AbortController().signal;
/** A dealt decision counts once. */
async function dealt(r, d) {
  const stack = d.stackSize ?? 100;
  const even = new Set(d.seats.map((s) => Math.round((s.stack + s.bet) * 100))).size === 1;
  count(r, d, 1, even ? others(d.line, d.seats.length, stack) : {}, C.classOf(...d.hero.cards));
  r.lines = (r.seen ??= new Set()).add(d.line.join(" ")).size;
  r.freq++;
}
const SPOTS = { limpers: 1, squeeze: 1, "live-pots": 1 }; // closed or being repaired by another helper
if (wanted("dealt")) for (const d of [...D.DRILLS, ...D.byName()].filter((x) => x.lines && !SPOTS[x.id])) {
  const avoid = new Set();
  const name = `${d.name} (${D.DRILLS.includes(d) ? "in the mixes" : "by name"})`;
  for (let i = 0; i < N; i++) {
    const x = await d.make({ level: 2, avoid, signal }).catch(() => null);
    if (!x) { avoid.clear(); continue; }
    avoid.add(x.sig);
    await dealt(rowOf("dealt", name), x);
  }
  lap(d.name);
}
if (wanted("mix")) {
  const mix = MIX.endlessMix();
  const avoid = new Set();
  for (let i = 0; i < N; i++) {
    const x = await mix.source({ avoid, flops: [], turns: new Set(), signal, fast: true }).catch((e) => (say("mix:", e.message), null));
    if (!x) continue;
    avoid.add(x.sig);
    if (x.kind === "preflop") await dealt(rowOf("mix", x.drill), x);
    else rowOf("mix", "(after the flop, or a question)").freq++;
  }
  lap("mix");
}

if (wanted("play")) {
  // The bots of the "Typical low stakes" table, which is what Play begins with; the player there is a solver-like bot. `judged`: the table that keeps to pots the app can judge.
  const { run } = await import(T + "test/play/judged.mjs");
  const call = await (await import(T + "test/play/engine.mjs")).load();
  const hands = +opt.hands || 1500;
  for (const [what, n, cfg] of [["play", 6, { judged: true }], ["play, any hand", 6, {}], ["play, any hand, 8 seats", 8, {}]]) {
    const all = [];
    await run(call, { kind: "mix", ...cfg }, { hands, ms: 3, seed: 5, n, each: (g) => all.push(...g.notes.filter((x) => !x.street)) });
    for (const x of all) {
      const early = !x.line;
      const r = rowOf(what, early ? "no grade: an early seat, or too rare" : sortOf(x.line, n) ?? "a limper or a caller is in");
      r.per100 ??= 0;
      r.per100 += 100 / hands;
      if (early || !x.d?.freq) { r.hands++; r.none++; continue; }
      await dealt(r, x.d);
    }
    lap(what);
  }
}

/* ---------- the table ---------- */
const pc = (a, b) => (b > 1e-12 ? +((100 * a) / b).toFixed(1) : null);
const table = [...rows.values()].map((r) => {
  const o = { part: r.part, name: r.name, lines: r.lines, freq: r.freq, graded: pc(r.graded, r.plays), measured: pc(r.measured, r.graded), rough: pc(r.rough, r.graded), none: pc(r.none, r.hands) };
  for (const s of ["own", "gto"]) Object.assign(o, { [s + "Main"]: pc(r[s + "wrongMain"], r[s + "seenWrong"]), [s + "Played"]: pc(r[s + "wrongPlayed"], r[s + "seenWrong"]), [s + "Gone"]: pc(r[s + "rightGone"], r[s + "seenRight"]), [s + "Blame"]: pc(r[s + "blame"], r[s + "asked"]), [s + "BlameM"]: pc(r[s + "blameM"], r[s + "asked"]), [s + "Seen"]: pc(r[s + "asked"], r.hands) });
  o.by = Object.fromEntries(Object.entries(r.by).map(([k, [a, b]]) => [k, pc(a, b)]));
  // Somebody at the table meets the decision `freq` times a hand; a player is one of n. Harm: how often in 1,000 hands the app blames a play that the worse of the two sources makes.
  const n = r.part === "tables" ? +r.name[0] : 6;
  o.per100 = r.per100 !== undefined ? +r.per100.toFixed(2) : ["six", "tables", "stacks"].includes(r.part) ? +((100 * r.freq) / n).toFixed(3) : null;
  o.harm = o.per100 === null ? null : +((Math.max(o.ownBlame || 0, o.gtoBlame || 0) / 100) * o.per100 * 10).toFixed(2);
  return o;
});
/** The trial of the rule, for the rows where our chart alone decides. */
for (const o of table) {
  const u = [...rows.values()].find((r) => r.part === o.part && r.name === o.name).rule || {};
  o.rule = Object.fromEntries(Object.entries(u).map(([k, x]) => [k, { graded: pc(x.graded, x.plays), known: pc(x.right, x.hands), ...(!/^ships/.test(k) && { turned: pc(x.turned, x.graded), large: pc(x.large, x.graded), falseWrong: pc(x.wrongTurned, x.wrong) }) }]));
}
if (opt.json) fs.writeFileSync(opt.json, JSON.stringify(table, null, 1) + "\n");
const f = (x) => (x === null || x === undefined ? "–" : x);
const HEAD = ["Decision", "Lines", "Per 100 hands", "Plays graded %", "of these measured / by a rough value %", "\"Wrong\" that is the main play: own / GTOpen %", "\"Right\" hardly made: own / GTOpen %", "Blames the other source's play: own / GTOpen %", "the same by a measured value %", "Harm per 1,000 hands"];
for (const part of [...new Set(table.map((r) => r.part))]) {
  console.log(`\n### ${part}\n\n| ${HEAD.join(" | ")} |\n|${HEAD.map(() => "---").join("|")}|`);
  for (const r of table.filter((x) => x.part === part)) console.log(`| ${[r.name, r.lines, part === "dealt" || part === "mix" ? r.freq + " dealt" : f(r.per100), f(r.graded), `${f(r.measured)} / ${f(r.rough)}`, `${f(r.ownMain)} / ${f(r.gtoMain)}`, `${f(r.ownGone)} / ${f(r.gtoGone)}`, `${f(r.ownBlame)} / ${f(r.gtoBlame)}`, `${f(r.ownBlameM)} / ${f(r.gtoBlameM)}`, f(r.harm)].join(" | ")} |`);
}
console.log("\n### a rule by agreement: trial, in percent\n\n| Decision | Hands | Ships: plays graded / a right play known | Judged by GTOpen: turned / at large / false \"wrong\" | Judged by our own, mean |\n|---|---|---|---|---|");
for (const o of table.filter((x) => ["six", "stacks"].includes(x.part) && (x.measured ?? 0) < 90)) for (const c of ["all", "live"]) {
  const [a, g, m] = ["ships", "gtopen", "own"].map((k) => o.rule[`${k} ${c}`]);
  const three = (x) => (x ? `${f(x.turned)} / ${f(x.large)} / ${f(x.falseWrong)}` : "–");
  if (a) console.log(`| ${o.name} | ${c} | ${f(a.graded)} / ${f(a.known)} | ${three(g)} | ${three(m)} |`);
}
await stop();
process.exit(0);
