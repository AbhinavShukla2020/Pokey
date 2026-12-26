// Is a file of charts fit to go live? Everything is measured on the charts themselves; no share or size is expected by name.
//   node trainer/test/core/charts.mjs [PREFLOP.bin] [ENGINE.wasm] [--all] [--write]
// Without files the ones the app has now are checked. With --write (trainer/jobs.sh fit) web/data/bigopens.json is written too, which lets the app judge folds first in
// by the chart for big opens at tables that play so. Charts and engine belong together: give the engine built with the charts, else the
// app's own is used. Ends with 0 when fit, 1 when not. --all prints every line of a list. Under two minutes.
//
// What stops a file (STOP): the engine cannot read it; seven or eight seats only borrow; a drill that cannot deal or a deal that
// differs from the engine; no answer in an everyday line or after an action the app itself offers there; AA folding, KK folding
// below a 4-bet; a hand that is played far less than a clearly worse one in an everyday line; later seats opening fewer hands.
// What is only told (LOOK): the same in rare lines, which practice never deals or calls uncertain by itself.
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { install, rawEngine, rng, stopWorkers } from "./shim.mjs";

/** Play this much less than a worse hand: told from LOOK_GAP on, and a stop from STOP_GAP on. */
export const LOOK_GAP = 0.25;
export const STOP_GAP = 0.5;
const RANKS = "23456789TJQKA";
const classAt = (hi, lo, suited) => (suited ? hi * 13 + lo : lo * 13 + hi);
const size = (k) => (k % 14 === 0 ? 6 : Math.floor(k / 13) > k % 13 ? 4 : 12);
const nameOf = (k) => {
  const [r, c] = [Math.floor(k / 13), k % 13];
  return RANKS[Math.max(r, c)] + RANKS[Math.min(r, c)] + (r === c ? "" : r > c ? "s" : "o");
};
const sum = (l) => l.reduce((a, b) => a + b, 0);
const pct = (x) => `${Math.round(x * 100)}%`;

/** The hands a hand must be played at least as often as: the same ranks offsuit, lower pairs, the same high card with a lower kicker. */
export function worse(k) {
  const [r, c] = [Math.floor(k / 13), k % 13];
  const [hi, lo] = [Math.max(r, c), Math.min(r, c)];
  if (r === c) return Array.from({ length: r }, (_, x) => ["pair", x * 14]);
  const out = r > c ? [["suited", classAt(hi, lo, false)]] : [];
  // A low ace makes straights: A5 may well be played where A8 is not.
  if (hi < 12 || lo > 3) for (let x = hi === 12 ? 4 : 0; x < lo; x++) out.push(["kicker", classAt(hi, x, r > c)]);
  return out;
}
/** Hands out of order on one chart: [{k, than, kind, plays, other, gap}], each hand against the worse one that beats it by most. */
export function gapsIn(pf, least = LOOK_GAP, reached = 0.1) {
  const f = pf.acts.findIndex((a) => a.t === "f");
  const reach = pf.seats[pf.seat].reach;
  const play = (k) => (pf.grid[k] && reach[k] >= reached ? 1 - pf.grid[k][f] / sum(pf.grid[k]) : null);
  const out = [];
  if (f >= 0) for (let k = 0; k < 169; k++) {
    const mine = play(k);
    if (mine === null) continue;
    let top = null;
    for (const [kind, j] of worse(k)) {
      const other = play(j);
      if (other !== null && other - mine >= least && (!top || other - mine > top.gap)) top = { k, than: j, kind, plays: mine, other, gap: other - mine };
    }
    if (top) out.push(top);
  }
  return out;
}

/**
 * What is wrong with the charts for whoever is first in when the raise is a big one, by table size: Map of n to [words]. A table
 * without any may be judged by them. `lists`: openCharts() of seats.js at each depth.
 */
export function openFaults(lists) {
  const out = new Map();
  const raises = (pf) => sum(pf.grid.map((q, k) => (q ? (size(k) * sum(pf.acts.map((a, i) => (a.t === "r" ? q[i] : 0)))) / (sum(q) || 1) : 0))) / 1326;
  for (const list of lists) list.forEach(({ n, line, usual, big }, i) => {
    const say = (t) => out.get(n).push(`${line.length + 1}. seat to act: ${t}`);
    out.has(n) || out.set(n, []);
    if (!big.known || !big.grid || !big.acts.some((a) => a.t === "r" && !a.allin)) return say("no chart");
    if (usual.known && usual.grid && String(usual.acts.map((a) => a.to)) === String(big.acts.map((a) => a.to))) return say("no big raise of its own");
    for (const g of gapsIn(big, STOP_GAP)) say(`${nameOf(g.k)} ${pct(g.plays)} under ${nameOf(g.than)} ${pct(g.other)}`);
    const f = big.acts.findIndex((a) => a.t === "f");
    if (f >= 0) for (const k of [168, 154]) if (big.grid[k] && big.grid[k][f] / sum(big.grid[k]) > 0.02) say(`${nameOf(k)} folds`);
    const open = raises(big);
    if (usual.grid && open > raises(usual) + 0.02) say(`a big raise is made with more hands (${pct(open)}) than a small one (${pct(raises(usual))})`);
    const before = list[i - 1];
    // The small blind plays without position and is not compared.
    if (before?.n === n && line.length < n - 2 && before.big.grid && open < raises(before.big) - 0.02) say("opens fewer hands than the seat before it");
  });
  return out;
}

/** An everyday line: one the player meets all the time. Opens, answers to one raise with at most one caller or limper, 3-bets and 4-bets. */
const everyday = (l) => ["rfi", "vs_open", "vs_3bet", "vs_4bet", "bvb"].includes(l.spot) || (l.spot === "squeeze" && (l.callers || 1) === 1) || (l.spot === "vs_limp" && l.line.filter((t) => t === "c").length === 1);
/** Without the seats that folded first, a line at eight seats is the same decision as one at a smaller table. */
const core = (line, n) => {
  const first = line.findIndex((t) => t !== "f");
  const cut = Math.min(first < 0 ? line.length : first, n - 2);
  return `${n - cut}|${line.slice(cut).join(" ")}`;
};

/** Measure charts. `app`: the modules of the app. Returns {stops: [[title, rows]], looks: [...], notes: [...]}. */
export async function measure({ call, app, deals = 40, seed = 1, say = () => {} }) {
  const { SEATS, linesOf, D, M, classOf } = app;
  const stops = new Map();
  const looks = new Map();
  const notes = [];
  const put = (m, title, row, w = 0) => (m.has(title) || m.set(title, []), m.get(title).push([w, row]));
  const cache = new Map();
  const ask = (line, n, stack = 100, big) => {
    const key = `${n}|${stack}|${!!big}|${line.join(" ")}`;
    if (!cache.has(key)) {
      let pf;
      try {
        pf = call({ op: "preflop", line, players: n, stack, ...(big && { big }) });
      } catch (e) {
        pf = { error: "crash: " + e.message };
      }
      if (pf.error) put(stops, "The engine refuses a line", `${n} seats, ${stack} bb: ${line.join(" ") || "first in"}: ${pf.error}`);
      cache.set(key, pf);
    }
    return cache.get(key);
  };
  const where = (n, stack, line, pf) => `${SEATS[n][pf.seat]}, ${n} seats${stack === 100 ? "" : `, ${stack} bb`}, ${line.join(" ") || "first in"}`;
  const answers = (pf) => pf.known && !!pf.grid && pf.grid.some((q) => q && sum(q) > 0.97);

  // The sizes sizeLine() in drills.js deals, for each raise of a plan: the usual one with all others left alone, then each other one.
  const sized = (plan, n, stack, live) => {
    const out = [];
    const go = (line, i, odd) => {
      if (i === plan.length) return out.push(line);
      if (plan[i] !== "R") return go([...line, plan[i]], i + 1, odd);
      const pf = ask(line, n, stack, live && line.includes("c"));
      const a = pf.acts?.find((x) => x.t === "r" && !x.allin);
      if (!a) return pf.acts?.some((x) => x.allin) ? go([...line, "a"], i + 1, odd) : null;
      const list = pf.raises === 0 && !line.includes("c")
        ? stack >= 100 && live ? [4, 5] : stack < 60 ? [a.to, 2, 2.2, 2.5] : line.length === n - 2 ? [a.to, 2.5, 3, 3.5] : [a.to, 2, 2.2, 2.5, 3]
        : [1, 0.9, 1.12].map((x) => Math.round(a.to * x * 2) / 2);
      const own = [...new Set(list.map((to) => (to < pf.minTo || to > pf.maxTo * 0.6 ? a.to : to)))];
      go([...line, "r" + own[0]], i + 1, odd);
      if (!odd) own.slice(1).forEach((to) => go([...line, "r" + to], i + 1, true));
    };
    go([], 0, false);
    return out;
  };

  // Every situation the drills know, at every table, with every size and depth they are dealt with.
  const count = { lines: 0, none: 0, rough: 0 };
  const share = {};
  const seen = new Set();
  const gaps = new Map();
  for (let n = 2; n <= 8; n++) {
    share[n] = { lines: 0, none: 0, rough: 0 };
    for (const l of linesOf(n)) {
      const daily = everyday(l);
      const depths = [100, ...(daily ? [150, 60] : []), ...(["rfi", "vs_open", "vs_3bet", "bvb"].includes(l.spot) ? [40, 20] : [])];
      for (const stack of depths) for (const live of stack === 100 ? [false, true] : [false]) for (const line of sized(l.line, n, stack, live)) {
        const id = `${core(line, n)}|${stack}`;
        const twice = seen.has(id);
        const pf = ask(line, n, stack);
        if (pf.error || pf.over) continue; // the last raise put everybody all in
        const mine = share[n];
        count.lines++;
        mine.lines++;
        if (!answers(pf)) {
          count.none++;
          mine.none++;
          put(daily && stack === 100 ? stops : looks, daily && stack === 100 ? "No answer in an everyday line" : "No answer in a rarer line or at another depth", where(n, stack, line, pf), daily ? 1 : 0);
          continue;
        }
        if (pf.grid.some((q) => q && (q.length !== pf.acts.length || (sum(q) > 0 && Math.abs(sum(q) - 1) > 0.03)))) put(stops, "Shares that do not add up", where(n, stack, line, pf));
        const rough = M.disorder(pf) > M.ROUGH;
        if (rough) count.rough++, mine.rough++;
        // Whatever the app offers here must have an answer when the hand goes on.
        if (daily && stack === 100) for (const a of pf.acts) {
          const next = [...line, a.t === "r" ? (a.allin ? "a" : "r" + a.to) : a.t];
          const q = ask(next, n, stack);
          if (!q.error && !q.over && !answers(q)) put(looks, "No answer after an action that is offered", `${where(n, stack, line, pf)}: ${next.at(-1)}`, a.t === "r" ? 1 : 0);
        }
        const f = pf.acts.findIndex((a) => a.t === "f");
        const reach = pf.seats[pf.seat].reach;
        if (f >= 0) for (const [k, nm, most] of [[168, "AA", 0.02], [154, "KK", pf.raises < 3 ? 0.05 : stack <= 100 ? 0.25 : 1]]) {
          const q = pf.grid[k];
          if (q && reach[k] >= 0.03 && q[f] / sum(q) > most) put(daily ? stops : looks, `${nm} folds`, `${pct(q[f])} ${where(n, stack, line, pf)}`, q[f]);
        }
        if (twice) continue; // the same decision as at a bigger or smaller table
        seen.add(id);
        // One decision, whatever the size of the raises and whichever of the others called: the widest gap of a hand is told.
        const big = pf.log.some((x) => x.a.t === "r" && x.a.to >= 4 && pf.log.filter((y) => y.a.t === "r").indexOf(x) === 0) && !line.includes("c");
        const plan = line.map((t) => (t[0] === "r" ? "R" : t));
        // The first raise has a second chart, for a big size: Play and imported hands are graded by it.
        const second = !pf.raises && stack === 100 && ask(line, n, stack, true);
        for (const [c, own] of [[pf, ""], ...(second && answers(second) ? [[second, ", for a big raise"]] : [])]) for (const g of gapsIn(c)) {
          const id = [n, stack, pf.seat, [...plan].sort().join(""), plan.filter((t) => t === "R").length, big, own].join("|");
          const one = gaps.get(id) || gaps.set(id, { n, stack, daily, where: where(n, stack, line, pf) + own, order: [stack !== 100, n, l.hero, line.length], hands: new Map() }).get(id);
          if (!(one.hands.get(g.k)?.gap >= g.gap)) one.hands.set(g.k, g);
        }
      }
    }
    say(`${n} seats: ${share[n].lines} situations, ${share[n].none} without an answer, ${share[n].rough} too rough to be graded by`);
  }
  const told = (g) => `${nameOf(g.k)} ${pct(g.plays)} under ${nameOf(g.than)} ${pct(g.other)}`;
  const kinds = { suited: 0, pair: 0, kicker: 0 };
  for (const one of [...gaps.values()].sort((a, b) => a.order.reduce((d, x, i) => d || x - b.order[i], 0))) {
    const hands = [...one.hands.values()].sort((a, b) => b.gap - a.gap);
    const bad = one.daily && one.stack === 100 ? hands.filter((g) => g.gap >= STOP_GAP) : [];
    bad.forEach((g) => kinds[g.kind]++);
    // Listed by seat and line, not by size, so that one seat's faults stand together.
    if (bad.length) put(stops, "Out of order in an everyday line", `${pct(bad[0].gap).padStart(4)}  ${one.where}: ${bad.map(told).join(", ")}`);
    else put(looks, one.daily ? "A little out of order, or at another depth" : "Out of order in a rare line", `${pct(hands[0].gap).padStart(4)}  ${one.where}: ${hands.slice(0, 6).map(told).join(", ")}${hands.length > 6 ? `, ${hands.length - 6} more` : ""}`, one.daily ? 0 : hands[0].gap);
  }
  if (sum(Object.values(kinds))) notes.push([`Hands played at least ${STOP_GAP * 100} points less than a worse one, everyday lines at 100 bb`, [`suited under offsuit ${kinds.suited}, pair under a lower pair ${kinds.pair}, higher kicker under a lower one ${kinds.kicker}`]]);

  // How many hands each seat opens, and whether later seats open more.
  const opens = [];
  for (let n = 2; n <= 8; n++) {
    const row = [];
    for (let i = 0; i < n - 1; i++) {
      const pf = ask(Array(i).fill("f"), n);
      if (!answers(pf)) continue;
      const by = (t) => sum(pf.grid.map((q, k) => (q ? (size(k) * sum(pf.acts.map((a, j) => (t(a) ? q[j] : 0)))) / sum(q) : 0))) / 1326;
      row.push({ seat: SEATS[n][pf.seat], raise: by((a) => a.t === "r"), call: by((a) => a.t === "c") });
    }
    // The small blind has only one player behind but plays without position, so it is not compared.
    row.slice(1).forEach((x, i) => x.seat !== "SB" && x.raise < row[i].raise - 0.02 && put(stops, "A later seat opens fewer hands", `${n} seats: ${x.seat} ${pct(x.raise)}, ${row[i].seat} ${pct(row[i].raise)}`));
    opens.push(`${n} seats: ${row.map((x) => `${x.seat} ${pct(x.raise)}${x.call > 0.005 ? ` (limps ${pct(x.call)})` : ""}`).join(", ")}`);
  }
  notes.push(["Hands raised first in, 100 bb", opens]);

  const big = openFaults(await Promise.all([100, 150].map((stack) => app.openCharts(async (l, o) => ask(l, o.players || 6, stack, o.big)))));
  notes.push(["First in with a big raise: judged by these charts at tables that open to 4 or 5 bb", [...big].map(([n, l]) => `${n} seats: ${l.length ? `not yet, ${l.length} faults: ${l.slice(0, 4).join("; ")}` : "in order"}`)]);
  const tables = [...big].filter(([, l]) => !l.length).map(([n]) => n);

  // A bigger raise should not be folded to less: where it is, one of the sizes is answered from the wrong training.
  for (const n of [6, 8]) for (const l of linesOf(n).filter((x) => (x.spot === "vs_open" || x.spot === "vs_3bet") && (x.villain ?? 0) >= 0)) {
    const at = l.line.lastIndexOf("R");
    const before = sized(l.line.slice(0, at), n, 100, false)[0];
    const pf = before && ask(before, n);
    const a = pf?.acts?.find((x) => x.t === "r" && !x.allin);
    if (!a) continue;
    let most = null;
    let last = null;
    for (const x of [0.8, 0.9, 1, 1.1, 1.2, 1.35, 1.5, 1.7, 2]) {
      const to = Math.round(a.to * x * 2) / 2;
      if (to < pf.minTo || to > pf.maxTo * 0.5) continue;
      const q = ask([...before, "r" + to, ...l.line.slice(at + 1)], n);
      if (!answers(q)) {
        put(looks, "A raise size without an answer", where(n, 100, [...before, "r" + to, ...l.line.slice(at + 1)], q));
        continue;
      }
      const f = q.acts.findIndex((y) => y.t === "f");
      const reach = q.seats[q.seat].reach;
      const w = q.grid.map((g, k) => (g ? reach[k] * size(k) : 0));
      const folds = sum(q.grid.map((g, k) => (g ? w[k] * g[f] : 0))) / sum(w);
      if (most && folds < most.folds - 0.08) put(looks, "A bigger raise is folded to less", `${where(n, 100, l.line, q)}: to ${most.to} ${pct(most.folds)}, to ${to} ${pct(folds)}`, most.folds - folds);
      if (last && folds > last.folds + 0.15 && to < last.to * 1.2) put(looks, "A slightly bigger raise is folded to much more", `${where(n, 100, l.line, q)}: to ${last.to} ${pct(last.folds)}, to ${to} ${pct(folds)}`, folds - last.folds);
      last = { folds, to };
      if (!most || folds > most.folds) most = { folds, to };
    }
  }

  // The drills themselves, as the app deals them.
  let dealt = 0;
  let unsure = 0;
  const failed = {};
  for (const d of D.DRILLS.filter((x) => x.lines)) for (const n of [6, 7, 8]) for (let i = 0; i < deals; i++) {
    let x;
    try {
      x = await d.make({ seats: n, now: true });
    } catch (e) {
      failed[`${d.id}, ${n} seats: ${e.message}`] = (failed[`${d.id}, ${n} seats: ${e.message}`] || 0) + 1;
      continue;
    }
    dealt++;
    if (M.doubtful(x)) unsure++;
    const key = M.readPreKey(x.key);
    const pf = call({ op: "preflop", line: key.line, players: key.players, stack: key.stack });
    const q = pf.grid[classOf(...x.hero.cards)];
    if (pf.pot !== x.pot || pf.toCall !== x.toCall || q.some((y, j) => Math.abs(y / sum(q) - x.freq[j]) > 0.006)) put(stops, "A deal differs from the engine", `${d.id}: ${x.key} ${nameOf(classOf(...x.hero.cards))}`);
  }
  for (const [t, k] of Object.entries(failed)) put(stops, "A drill cannot deal", `${t} (${k} of ${deals})`, k);
  notes.push(["Practice", [`${dealt} hands dealt from every drill before the flop at 6, 7 and 8 seats, ${unsure} of them uncertain`]]);
  notes.push(["Lines", [`${count.lines} situations at 2 to 8 seats, ${count.none} without an answer, ${count.rough} too rough to be graded by`, ...Object.entries(share).map(([n, s]) => `${n} seats: ${s.lines}, ${s.none} without an answer, ${s.rough} rough`)]]);
  const answersTo = [];
  for (const { pf, line, name } of await app.blindAnswers(async (l, o) => ask(l, o.players))) {
    const w = pf.grid.map((q, k) => (q ? (pf.seats[pf.seat].reach[k] * size(k)) / sum(q) : 0));
    const by = (t) => pct(sum(pf.acts.map((a, i) => (a.t === t ? sum(pf.grid.map((q, k) => (q ? w[k] * q[i] : 0))) : 0))) / sum(pf.grid.map((q, k) => (q ? w[k] * sum(q) : 0))));
    answersTo.push(`${name}, ${line.filter((t) => t[0] === "r").join(" ")}: folds ${by("f")}, calls ${by("c")}, raises ${by("r")}`);
  }
  notes.push(["Answers to a 3-bet from a blind", [...answersTo, app.loose ? "Practice warns about these pots and leaves them out of the mix: too many calls, or not measured on these charts (trainer/jobs.sh threebets)" : "measured on these charts: the calls pay for themselves, no warning"]]);
  const list = (m) => [...m].map(([t, l]) => [t, l.sort((a, b) => b[0] - a[0]).map((x) => x[1])]);
  return { stops: list(stops), looks: list(looks), notes, tables };
}

/** The app's modules on top of the files given. Only once per process: they keep what they have loaded. */
export async function open({ charts, engine, seed = 1 } = {}) {
  const at = (f) => path.resolve(f);
  install({ data: { ...(charts && { "preflop.bin": at(charts) }), ...(engine && { "engine.wasm": at(engine) }) } });
  globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
  Math.random = rng(seed);
  const call = rawEngine();
  const [D, M, S, C] = await Promise.all(["drills", "model", "seats", "cards"].map((m) => import(`../../web/js/${m}.js`)));
  const trained = await S.bigTables();
  await D.bigReady();
  return { call, trained, print: () => S.openPrint(async (line, o) => call({ op: "preflop", line, ...o })), app: { SEATS: M.SEATS, linesOf: S.linesOf, blindAnswers: S.blindAnswers, openCharts: S.openCharts, loose: S.looseNow(), D, M, classOf: C.classOf } };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const files = process.argv.slice(2).filter((x) => !x.startsWith("--"));
  const all = process.argv.includes("--all");
  const from = performance.now();
  let out;
  try {
    const x = await open({ charts: files.find((f) => !f.endsWith(".wasm")), engine: files.find((f) => f.endsWith(".wasm")) });
    out = await measure({ ...x, say: (t) => console.error(t) });
    // Like the mark on 3-bets, it holds for these very charts only: the app compares their print.
    // Only when asked: "node --test" without names runs every file under test/, this one too, and must leave the app's data alone.
    if (!files.length && process.argv.includes("--write")) fs.writeFileSync(new URL("../../web/data/bigopens.json", import.meta.url), JSON.stringify({ charts: await x.print(), tables: x.trained ? out.tables : out.tables.filter((n) => n === 6) }) + "\n");
    if (!x.trained) out.stops.unshift(["Seven and eight seats borrow the answers for six", ["the first two seats of a bigger table open exactly alike"]]);
  } catch (e) {
    out = { stops: [["The check could not finish", [e.stack || e.message]]], looks: [], notes: [] };
  }
  const show = (tag, [t, l]) => console.log(`\n${tag} ${t}${tag ? `: ${l.length}` : ""}\n${(all ? l : l.slice(0, tag ? 12 : 99)).map((x) => "   " + x).join("\n")}${!all && tag && l.length > 12 ? `\n   and ${l.length - 12} more (--all)` : ""}`);
  out.notes.forEach((x) => show("", x));
  out.looks.forEach((x) => show("LOOK", x));
  out.stops.forEach((x) => show("STOP", x));
  console.log(`\n${out.stops.length ? `NOT FIT to go live: ${out.stops.map(([t, l]) => `${t.toLowerCase()} (${l.length})`).join("; ")}` : "FIT to go live"}. ${Math.round((performance.now() - from) / 1000)} s`);
  await stopWorkers();
  process.exit(out.stops.length ? 1 : 0);
}
