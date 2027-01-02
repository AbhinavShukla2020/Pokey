// Are the explanations before the flop true? The same idea as claims.mjs: every sentence belongs to a kind of claim, and every
// kind is held against the charts, card by card, and against equity. Nothing is taken from the code that writes the sentences.
//   node trainer/test/tutor/pre-claims.mjs [all | false | KIND] [hands per line] [lines per situation and table] [tables, 2,6,7,8]
// true, false, "trivial" (right but makes no difference) and "unproven" (only values could show it, and there are none).
import { pathToFileURL } from "node:url";
import { measuredBB } from "./plain-claims.mjs";
import fs from "node:fs";
import { cards as C, drills, engine, load, model, stop } from "./app.mjs";
import { OLD, OLD_TIPS, plays, token } from "./pre-claims-old.mjs";
import * as now from "./pre-rules.mjs";
import { reasonFaults } from "./reason-faults.mjs";
import { inStandard, saidByStandard } from "./standard-claims.mjs";

const { linesOf, preKey, preOpt } = await load("seats.js");
const { why } = await load("why.js");
const { plainPre, TURNED, calledTurned, measuredThree } = await import("./plain-claims.mjs");
const sum = (l) => l.reduce((a, b) => a + b, 0);
const kind = (a) => (model.isAggro(a) ? "r" : a.t);

/* ---------- which decisions ---------- */

export function dice(seed) {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s ^ (s >>> 15), 2246822507) + 0x9e3779b9) >>> 0) / 2 ** 32);
}
/** Real decisions: {spot, d}. Lines of every kind of situation, and for each hands from the edge, the plays and the folds. */
export async function* preSample({ tables = [2, 6, 7, 8], lines = 6, hands = 8, seed = 1, stack = 100 } = {}) {
  const rnd = dice(seed);
  for (const n of tables) {
    const by = new Map();
    for (const l of linesOf(n)) by.set(l.spot, [...(by.get(l.spot) || []), l]);
    by.set("vs_allin", [{ line: ["R", ...Array(n - 2).fill("f"), "R", "R", "a"] }]);
    for (const [spot, list] of by) for (const l of [...list].map((x) => [rnd(), x]).sort((a, b) => a[0] - b[0]).slice(0, lines).map((x) => x[1])) {
      const line = [];
      let pf;
      for (const t of [...l.line, null]) {
        pf = await engine.preflop([...line], preOpt(stack, n));
        if (t === null || pf.over) break;
        const up = pf.acts?.find((a) => a.t === "r" && !a.allin) || pf.acts?.find((a) => a.allin);
        if (t === "R" && !up) { pf = null; break; }
        line.push(t === "R" ? token(up) : t);
      }
      if (!pf || pf.over || !pf.grid || !pf.known) continue;
      const reach = pf.seats[pf.seat].reach;
      const f = pf.acts.findIndex((a) => a.t === "f");
      const all = pf.grid.map((q, k) => [k, q]).filter(([k, q]) => q && reach[k] >= 0.1).map(([k, q]) => ({ k, top: Math.max(...q), play: f < 0 ? 1 : 1 - q[f] }));
      const take = (ok, m) => all.filter(ok).map((x) => [rnd(), x.k]).sort((a, b) => a[0] - b[0]).slice(0, m).map((x) => x[1]);
      const ks = new Set([...take((x) => x.top < 0.85, Math.ceil(hands / 3)), ...take((x) => x.play > 0.5, Math.ceil(hands / 3)), ...take((x) => x.play <= 0.5, Math.ceil(hands / 3)), ...take(() => true, 1)]);
      for (const k of ks) {
        const cs = C.classCombos(k);
        const d = await drills.replay({ k: preKey(line, stack, n), c: C.COMBOS[cs[Math.floor(rnd() * cs.length)]] }).catch(() => null);
        if (d) yield { spot, d, l };
      }
    }
  }
}

/** The same decision with made-up values, to hear the sentences that wait for data/worth.json. Never shown to anybody. */
export function valued(d, rnd) {
  const ev = d.acts.map((a) => (a.t === "f" || (a.t === "x" && rnd() < 0.5) ? 0 : Math.round((rnd() < 0.3 ? 0.1 : 1.6) * (rnd() - 0.5) * 100) / 100));
  return { ...d, ev, meet: undefined, eq: undefined, told: undefined };
}

/* ---------- what is so ---------- */

const over = (list) => sum(list.map((x) => x[1]));
/** Classes to combos the player does not hold. */
const open = (w, mine) => C.COMBOS.map((x, c) => [c, w[C.CLASS[c]] || 0]).filter(([c, x]) => x > 1e-4 && !C.COMBOS[c].some((q) => mine.includes(q)));
const eqs = new Map();
async function eq(mine, list) {
  if (over(list) < 1e-6) return null;
  const top = Math.max(...list.map((x) => x[1]));
  const key = mine.join() + list.map(([c, w]) => c + ":" + w.toFixed(3)).join();
  if (!eqs.has(key)) eqs.set(key, (await engine.equity({ a: [[C.combo(...mine), 1]], b: list.map(([c, w]) => [c, w / top]) })).equity);
  return eqs.get(key);
}
export async function preTruth(d) {
  const pf = d.view;
  const n = d.seats.length;
  const opt = preOpt(d.stackSize || 100, n);
  const mine = d.hero.cards;
  const k = C.classOf(...mine);
  const share = (t) => sum(d.freq.filter((_, i) => kind(d.acts[i]) === t));
  const does = ["f", "x", "c", "r"].reduce((a, b) => (share(b) > share(a) ? b : a));
  const log = pf.log;
  const up = [...log].reverse().find((l) => model.isAggro(l.a) && l.seat !== pf.seat);
  const o = up || log.find((l) => l.a.t === "c" && l.seat !== pf.seat);
  const did = (s) => log.some((l) => l.seat === s && l.a.t !== "f");
  const t = {
    n, k, does, sure: share(does), share, foe: o ? d.seats[o.seat].name : null, raised: !!up, raises: log.filter((l) => model.isAggro(l.a)).length,
    need: d.toCall > 0 ? model.price(d).need : null, behind: d.seats.map((s, i) => i).filter((i) => i !== pf.seat && !d.seats[i].folded && !did(i)), inn: d.seats.map((s, i) => i).filter((i) => i !== pf.seat && !d.seats[i].folded && did(i)),
    limps: log.filter((l, i) => l.a.t === "c" && !log.slice(0, i).some((x) => model.isAggro(x.a))).length,
  };
  const theirs = o ? open(pf.seats[o.seat].reach, mine) : [];
  t.theirs = theirs;
  t.seat = o?.seat;
  t.equity = o ? await eq(mine, theirs) : null;
  t.foeShare = o ? over(C.COMBOS.map((_, c) => [c, pf.seats[o.seat].reach[C.CLASS[c]]])) / 1326 : null;
  // Nobody can bet after a call: no one else is in or to come, and one of the two has no chips left.
  t.closed = !!up && !t.behind.length && t.inn.length === 1 && Math.min(d.seats[o.seat].stack, d.seats[pf.seat].stack - d.toCall) < 0.01;
  const three = measuredThree(d);
  t.pays = measuredBB(d)?.[0] === "call" || three?.[0] === "call"; // a call measured above a fold, clearly
  // What the player's favourite raise runs into, seat after seat. By the charts themselves (x.chart): only some hands were measured one by one, and the words count with the charts.
  const best = d.acts.map((_, i) => i).filter((i) => model.isAggro(d.acts[i])).sort((a, b) => d.freq[b] - d.freq[a])[0];
  if (best !== undefined) {
    let line = [...d.line, token(d.acts[best])];
    const r = { i: best, risk: d.acts[best].to - d.seats[pf.seat].bet, fold: 1, fold0: 1, on: [], known: true };
    for (let go = 0; go < 12; go++) {
      const x = await engine.preflop(line, opt);
      if (x.over || x.seat === pf.seat) break;
      const f = x.acts.findIndex((a) => a.t === "f");
      if (f < 0 || !x.grid || !x.known) { r.known = false; break; }
      const part = (list) => { let [a, b] = [0, 0]; const go = []; for (const [c, w] of list) { const q = (x.chart || x.grid)[C.CLASS[c]]; if (!q) continue; b += w; a += w * q[f]; if (q[f] < 1) go.push([c, w * (1 - q[f])]); } return { f: b ? a / b : null, go }; };
      const seen = part(open(x.seats[x.seat].reach, mine));
      const any = part(C.COMBOS.map((_, c) => [c, x.seats[x.seat].reach[C.CLASS[c]]]).filter((y) => y[1] > 1e-4));
      if (seen.f === null) { r.known = false; break; }
      r.on.push({ seat: x.seat, name: d.seats[x.seat].name, first: r.fold * (1 - seen.f), fold: seen.f, go: seen.go, eq: await eq(mine, seen.go) });
      r.fold *= seen.f;
      r.fold0 *= any.f;
      line = [...line, "f"];
    }
    r.need = r.risk / (r.risk + d.pot);
    const w = r.on.filter((x) => x.eq !== null && x.first > 1e-6);
    // One caller, nothing more bet: folds win the pot, the rest is a showdown for a final pot of both stakes.
    const put = (s) => Math.min(d.acts[best].to - d.seats[s].bet, d.seats[s].stack);
    r.eq = w.length ? sum(w.map((x) => x.first * x.eq)) / sum(w.map((x) => x.first)) : null;
    if (w.length) r.full = r.fold * d.pot + sum(w.map((x) => x.first * (x.eq * (d.pot + r.risk + put(x.seat)) - r.risk)));
    t.raise = r.known ? r : null;
  }
  // Out of order: a hand of the same kind with a worse kicker is played more, or a better one less, across the line of half.
  t.odd = oddOnes(pf, k);
  if (d.ev) {
    const bestOf = {};
    d.acts.forEach((a, i) => (bestOf[kind(a)] === undefined || d.ev[i] > d.ev[bestOf[kind(a)]]) && (bestOf[kind(a)] = i));
    const main = bestOf[does];
    const other = Object.keys(bestOf).filter((x) => x !== does).sort((a, b) => d.ev[bestOf[b]] - d.ev[bestOf[a]])[0];
    t.ev = { at: main, other: bestOf[other], gap: d.ev[main] - d.ev[bestOf[other]], call: bestOf.c === undefined ? null : d.ev[bestOf.c], raise: bestOf.r === undefined ? null : d.ev[bestOf.r] };
  }
  // Against each single hand: the favourite before the flop is counted hand by hand, not from an average.
  const met = [...new Set([...theirs, ...(t.raise?.on || []).flatMap((x) => x.go)].map(([c]) => c))];
  const each = met.length ? (await engine.equity({ a: met.map((c) => [c, 1]), b: [[C.combo(...mine), 1]], combos: true })).combos : [];
  t.wins = new Map(each.map(([c, e]) => [c, 1 - e]));
  t.opens = async (seat) => { const l = Array(seat).fill("f"); return plays(l, opt); };
  t.opt = opt;
  t.seatPlays = await seatPlays(d, t, opt);
  t.playShare = (await plays(d.line, opt))?.play;
  if (!o && t.behind.length === 1) t.priced = await eq(mine, open(pf.seats[t.behind[0]].reach, mine));
  return t;
}

/** What every seat before the small blind does with this hand first in, or the big blind with it against a raise from there: the share it plays, and a measured hand's own mark. The first seats of seven or eight were never measured, and nothing may be said of them. */
const marks = JSON.parse(fs.readFileSync(new URL("../../web/data/close-opens.json", import.meta.url), "utf8")).marks;
/** What may be said of a measured hand: its mark, or for a close one "close", or the side of its value where the error is small enough. */
function may([mark, value, error, , f, c, r, note], up) {
  if (up === "call" && r > f && r > c) return mark === "call" && !note && value >= 0.05 ? ["play"] : null; // the chart mostly 3-bets, which was not measured: its own shares hold, but where even a call clearly beats a fold, a fold is graded wrong
  if (note === "either") return ["close"];
  if (mark !== "close") return [mark === up ? "play" : "fold", ...(note === "borderline" ? ["close"] : [])]; // settled by little more than its error
  return error > (up === "call" ? 0.2 : 0.05) ? ["close"] : Math.abs(value) < 0.02 ? ["close"] : ["close", value > 0 ? "play" : "fold"];
}
async function seatPlays(d, t, opt) {
  const n = d.seats.length;
  const up = d.line.filter((x) => x !== "f");
  if (n < 4 || (t.foe ? up.length !== 1 || d.line.length !== n - 1 : up.length)) return null;
  const out = [];
  for (let j = Math.max(0, n - 6); j < n - 2; j++) {
    const line = t.foe ? [...Array(j).fill("f"), up[0], ...Array(n - 2 - j).fill("f")] : Array(j).fill("f");
    const q = await engine.preflop(line, opt);
    const f = q.acts.findIndex((a) => a.t === "f");
    const g = q.grid?.[t.k];
    if (!g || f < 0) return null;
    const raw = t.foe ? null : q.measured && marks[n - 1 - j]?.[C.className(t.k)];
    const bb = t.foe && measuredBB({ ...d, line, view: q });
    const play = 1 - g[f];
    out.push({ name: d.seats[(j + 2) % n].name, play, value: raw?.[1], may: raw ? may(raw, "open") : bb ? may(bb, "call") : null });
  }
  return out;
}

/** Hands of the same kind whose answer contradicts this one: worse kickers that play, better ones that fold. */
export function oddOnes(pf, k, gap = 0.25) {
  const f = pf.acts.findIndex((a) => a.t === "f");
  if (f < 0 || !pf.grid[k] || pf.measured || pf.standard) return []; // each hand measured by itself: neighbours prove nothing
  const [r, c] = [Math.floor(k / 13), k % 13];
  const [hi, lo] = [Math.max(r, c), Math.min(r, c)];
  const at = (x) => (r === c ? x * 14 : r > c ? hi * 13 + x : x * 13 + hi);
  const p = (j) => 1 - pf.grid[j][f];
  const me = p(k);
  const out = [];
  for (let x = 0; x < (r === c ? 13 : hi); x++) {
    if (x === lo || !pf.grid[at(x)] || pf.seats[pf.seat].reach[at(x)] < 0.1) continue;
    if (r !== c && hi === 12 && (x <= 3 || lo <= 3)) continue; // an ace with a five or lower makes straights
    const o = p(at(x));
    if (x < lo ? me < 0.5 && o >= 0.5 && o - me >= gap : me >= 0.5 && o < 0.5 && me - o >= gap) out.push(at(x));
  }
  // The same two ranks suited are never worse.
  if (r !== c) {
    const twin = c * 13 + r;
    if (pf.grid[twin] && pf.seats[pf.seat].reach[twin] >= 0.1) {
      const o = p(twin);
      if (r > c ? me < 0.5 && o >= 0.5 && o - me >= gap : me >= 0.5 && o < 0.5 && me - o >= gap) out.push(twin);
    }
  }
  return out;
}

/* ---------- the claims ---------- */

export const LINE = ["the line on the chart", (d, w) => { const f = reasonFaults(d, w).filter((x) => /does not play|leaves out|wrong side/.test(x)); return !f.length; }];

const [LINES, TIPS] = process.env.OLD ? [OLD, OLD_TIPS] : [now.LINES, now.TIPS];

export async function judgePre(text0, t, d, rules) {
  // There the page calls the chart what is the solver elsewhere (ofChart in why.js).
  const text = inStandard(d) && !/^The chart \w+s \S+ here|^The chart always/.test(text0) ? text0.replace(/^The chart/, "The solver") : text0;
  const std = saidByStandard(text0, d, 0);
  if (std !== null) return { kind: "what the chart by which it is graded says", ok: std, text };
  for (const [k, re, f] of rules) {
    const m = re.exec(text);
    if (!m) continue;
    let ok = false;
    try { ok = await f(m, t, d); } catch (e) { if (!(e instanceof TypeError)) throw e; }
    return { kind: k, ok, text };
  }
  if (rules === LINES && TURNED.test(text)) return { kind: "not the chart's own play", ok: calledTurned(text, d), text };
  return { kind: "unknown", ok: false, text };
}
/** Everything said about a decision, for every action the player could have taken: {w, r}. */
export async function preVerdicts(d, t) {
  await drills.rangeEquity(d);
  const main = d.freq.indexOf(Math.max(...d.freq));
  const w = why(d, main);
  const r = [];
  const heard = new Set();
  for (const i of new Set([main, ...d.acts.keys()])) {
    const x = why(d, i);
    for (const [l, rules] of [...x.lines.map((y) => [y, LINES]), [x.tip, TIPS]]) {
      if (!l || heard.has(l)) continue; // where nothing is settled there is no tip
      heard.add(l);
      const j = await judgePre(l, t, d, rules);
      if (rules === TIPS && /pocket pair|(suited|offsuit) \S+-high hand/.test(l)) {
        r.push({ kind: LINE[0], ok: LINE[1](d, { ...x, tip: l }), text: l });
        if (j.kind === "unknown") continue;
      }
      r.push(j);
    }
    for (const j of plainPre(x.plain, t, d, i)) if (!heard.has(j.text)) heard.add(j.text), r.push(j);
    // Whatever is out of order must be called uncertain and not be explained.
    if (i === main) r.push({ kind: "out of order is called uncertain", ok: t.odd.length ? /uncertain|contradicts itself/.test(x.lines.join(" ")) : null, text: x.lines[0] });
  }
  return { w, r };
}
export const showPre = (d) => `${d.title} (${d.seats.length} seats) | ${C.className(C.classOf(...d.hero.cards))} | ${d.key}\n   ${d.acts.map((a, i) => `${model.actLabel(a)} ${Math.round(d.freq[i] * 100)}%${d.ev ? ` (${d.ev[i].toFixed(2)})` : ""}`).join(", ")}`;

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [, , what = "", hands = 8, lines = 5, tables = "2,6,7,8"] = process.argv;
  const by = new Map();
  let n = 0;
  const spots = {};
  const rnd = dice(7);
  for await (const { spot, d: real } of preSample({ tables: tables.split(",").map(Number), lines: +lines, hands: +hands, seed: +(process.env.SEED || 1) })) {
    const d = process.env.VALUES ? valued(real, rnd) : real; // VALUES=1: made-up values
    const t = await preTruth(d);
    const { w, r } = await preVerdicts(d, t);
    n++;
    spots[spot] = (spots[spot] || 0) + 1;
    for (const x of r) {
      const g = by.get(x.kind) || by.set(x.kind, { true: 0, false: 0, trivial: 0, unproven: 0, null: 0 }).get(x.kind);
      g[x.ok]++;
    }
    if (what === "all" || (what === "false" ? r.some((x) => x.ok === false) : what && r.some((x) => x.kind.includes(what) && x.ok !== null))) {
      const q = t.raise;
      console.log(`\n${showPre(d)}\n${w.lines.map((x, i) => `   ${i === w.lead ? "*" : "-"} ${x}`).join("\n")}\n   = ${w.tip}\n   ${r.filter((x) => x.ok === false).map((x) => `FALSE ${x.kind}: ${x.text}`).join("\n   ")}\n   {eq ${t.equity?.toFixed(2)}, need ${t.need?.toFixed(2)}, raise fold ${q?.fold.toFixed(2)} (${q?.fold0.toFixed(2)}) needs ${q?.need.toFixed(2)}, eq when called ${q?.eq?.toFixed(2)}, odd ${t.odd.map(C.className)}}`);
    }
  }
  console.log(`\n${n} decisions`, JSON.stringify(spots));
  for (const [k, g] of [...by].sort()) console.log(`${k.padEnd(46)} true ${String(g.true).padStart(4)}  trivial ${String(g.trivial).padStart(4)}  unproven ${String(g.unproven).padStart(4)}  false ${String(g.false).padStart(4)}  not checked ${String(g.null).padStart(4)}`);
  await stop();
}
