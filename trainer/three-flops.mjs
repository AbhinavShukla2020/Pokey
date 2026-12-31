// The three-way flops on which plays are marked, from the solutions and the counted costs of bot/ to files the app opens like any other pot.
//   node trainer/three-flops.mjs FOLDER      FOLDER/btn-sb-bb-<flop>-<1|2>/{play,costs-nodes,costs-own,costs-judged}, FOLDER/ranges.txt
// The rule that was tested (bot/eval/RESULTS.md on the branch three-way-flops): a play is marked where a solution's own figures put it more than 20%
// of the pot behind the best play and the exact judge of that solution, with all eight turn cards, more than 10%. The app marks only where BOTH
// solutions say so. Since 31 December 2026 the judge has to say it twice: with the player's own play on turn and river, and with the best play there. The first figure alone
// can put a play far behind only because the solution plays badly after it. The condition was added to the tested rule and only takes marks away. What a file holds: the ranges, how the first solution plays, how often each hand wins if the rest were dealt out, and the marks.
// It holds no values: only the distance to the best play was judged, and that not finely. Only decisions that both judges looked at are kept.
// The layout is that of engine/src/bin/multilib.rs. A street with "marks" in its head has 1 or 0 for "marked" where others have the value of a play.
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";
import { load, stop } from "./test/tutor/app.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const POT = { id: "btn-sb-bb", title: "BTN raises, both blinds call", kind: "raised pot", line: ["f", "f", "f", "r2.5", "c", "c"], players: 6, seats: [0, 1, 5], full: 100, pot: 7.5, stack: 97.5 };
// The flops that passed. No other may stand here: RESULTS.md, "Three-way flops with marks, a longer list", names those that failed.
// With each: what one player could still win by changing only their own flop play, the worst of SB, BB and BTN in the worse of the two solutions, standard error on top.
const GAIN = { AhJd3d: 0.0091, KhJsTd: 0.0105, KcTc7d: 0.0122, Js8s4c: 0.0122, AhTh6s: 0.0055, Qs9c4c: 0.007, JhTh9c: 0.006, JcTd4c: 0.0095 };
const FLOPS = Object.keys(GAIN);
// Marks taken out one by one: GTOpen, another solver, prices these plays under 1% of the pot both with everybody held to our flop play and in a solve of its own
// (bot/eval/GTOPEN-THREE.md on the branch gtopen-three; on Js8s4c its own solve stopped just short of its target; the last four raises of AhJd3d come out as the same play, at most 2.1%). The five raises of AhJd3d after a bet of 125%: nothing in its own solve, 7 to 8% held.
// On the four flops without a solve of its own it is every mark under 1% held. [the choices up to there, the choice, hands].
const OUT = {
  AhJd3d: [["0.0.2", 2, "Ad4d Ad6d Ad8d Ad9d Ad2d Ad5d Ad7d AdTd"], ["0.0.3.0", 1, "Jc2c Jc2s Jh2c Jh2d Jh2s Jc8c Jc8h Jc6d Jc6h Jc6s Jh6c Jh6s"], ["3", 2, "AcTh AsTh AcQd AsQd AsQh"]],
  AhTh6s: [["0.0.3.0", 1, "6h5c 6h5d 6h8c 6h8d 6h3c 6h3s 6cKh"]],
  Js8s4c: [["1.1.2", 1, "8hAh"], ["3.0", 1, "9dAs 9hAs 9cAs AsTd AsTh AsTc"], ["1.1.2.0", 1, "6s8d 6s8h 6s8c"], ["2.1", 2, "AsKs"], ["0.0.3.0", 1, "4hAh AdQs AhQs AcQc"], ["0.0.2.1", 1, "6sJc 6sJd 6sJh"]],
  JhTh9c: [["0.0.1.2.0", 1, "AcKd AcKs AdKd AdKs AsKc AsKd AsKs"], ["0.0.2.0", 1, "7dKd 7sKs"], ["1.2", 1, "8hKd 8hKs"], ["2.0", 2, "9hJc 9hJd 9hJs"], ["2.1", 1, "KdTc KdTd KdTs KsTc KsTd KsTs"], ["3.0", 1, "AcTc"]],
  Qs9c4c: [["0.0.2.1", 2, "8sJs JsKd"], ["0.0.3.0", 1, "8sTs"], ["2.1", 2, "6cAc"]],
  KhJsTd: [["0.0.2.1", 2, "JhTc JhKs"]],
  KcTc7d: [["2.0", 1, "2hAc"]],
};
// A bet or raise that the range makes under 3% of the time in one of the two solutions has no mark: how the others answer a bet nobody makes is hardly fixed by a solution, so what
// the bet would cost is open. Only a solve of GTOpen's own that ended well and passed on just these bets clears a flop of that doubt.
const RARE = 0.03;
const CLEARED = new Set(["AhTh6s", "AhJd3d"]);
// On the other six some of these marks stay all the same: three-back.txt has them, one line for each raise (flop, choices up to there, raise to, hands). Each is a raise of a bet that all three
// prices, our judge in both solutions and GTOpen with everybody held to our flop play, put at least BACK% of the pot behind with the best play later. An opening bet never comes back, nor does the
// big blind's raise after check, check, a bet of 125% and a fold. The rule was found on these same flops and has not been tested on others. OUT goes last: what it names stays out.
const BACK = 20;
const KEPT = fs.readFileSync(new URL("three-back.txt", import.meta.url), "utf8").trim().split("\n").map((l) => l.split(" ")).map(([flop, way, to, ...hands]) => ({ flop, way, to: +to, hands }));
const OWN = 20;
const JUDGED = 10;

const from = process.argv[2];
if (!from) throw new Error("which folder?");
const C = await load("cards.js");
const E = await load("study-multi-equity.js");
const N = C.COMBOS.length;

/** The ranges the solves were given: [Float64Array(1326)] for SB, BB, BTN. */
function rangesOf(text, board) {
  const out = POT.seats.map(() => new Float64Array(N));
  for (const l of text.split("\n")) {
    const m = /^(\d) (.*)$/.exec(l);
    if (!m) continue;
    const r = out[POT.seats.indexOf(+m[1])];
    for (const part of m[2].split(",")) {
      const [name, w] = part.split(":");
      for (const c of C.classCombos(classByName(name))) if (!C.COMBOS[c].some((x) => board.includes(x))) r[c] = +w;
    }
  }
  return out;
}
const names = new Map(Array.from({ length: 169 }, (_, k) => [C.className(k), k]));
function classByName(t) {
  if (!names.has(t)) throw new Error(`no hand is called ${t}`);
  return names.get(t);
}

/** The decisions of the flop in the order the solver numbered them (a decision before what follows it), from the choices alone. Chips are hundredths of a big blind. */
function tree(lines) {
  const acts = lines.map((l) => [...l.slice(l.indexOf("[")).matchAll(/(Fold|Call|RaiseTo)(?:\((\d+)\))?/g)].map((m) => ({ k: m[1], to: +m[2] })));
  const nodes = [];
  const STACK = POT.stack * 100;
  const grow = (s, way) => {
    const id = nodes.length;
    const n = { id, p: s.p, path: way, acts: acts[id], bets: [...s.bets], in: [...s.in], kids: [] };
    nodes.push(n);
    n.acts.forEach((a, i) => {
      const t = { ...s, bets: [...s.bets], in: [...s.in], acted: [...s.acted] };
      if (a.k === "Fold") t.in[s.p] = false;
      else if (a.k === "Call") t.bets[s.p] = Math.max(...s.bets);
      else (t.bets[s.p] = a.to), (t.acted = [false, false, false]);
      t.acted[s.p] = true;
      const top = Math.max(...t.bets);
      const live = [1, 2].map((d) => (s.p + d) % 3).filter((q) => t.in[q] && t.bets[q] < STACK);
      const next = t.in.filter(Boolean).length < 2 ? undefined : live.find((q) => t.bets[q] < top || (!t.acted[q] && (top < STACK || t.bets[q] < top)));
      n.kids.push(next === undefined ? null : grow({ ...t, p: next }, [...way, i]));
    });
    return id;
  };
  grow({ p: 0, bets: [0, 0, 0], in: [true, true, true], acted: [false, false, false] }, []);
  if (nodes.length !== lines.length) throw new Error(`${nodes.length} decisions instead of ${lines.length}`);
  return nodes;
}
/** The kept play (`pack_play` in bot/src/whole.rs): decisions with the last branch first, shares in steps of 1/250, the last action left out. */
function unpack(bytes, nodes, hands) {
  const b = zlib.inflateSync(bytes);
  let at = 0;
  const todo = [0];
  while (todo.length) {
    const n = nodes[todo.pop()];
    n.kids.forEach((k) => k !== null && todo.push(k));
    const w = hands[n.p].length;
    const last = n.acts.length - 1;
    n.freq = n.acts.map(() => new Float64Array(N));
    hands[n.p].forEach((c, i) => {
      let rest = 1;
      for (let a = 0; a < last; a++) {
        const x = Math.min(b[at + a * w + i] / 250, rest);
        n.freq[a][c] = x;
        rest -= x;
      }
      n.freq[last][c] = rest < 1e-3 ? 0 : rest;
    });
    at += last * w;
  }
  if (at !== b.length) throw new Error("the play belongs to another spot");
}
const costs = (file) => fs.readFileSync(file, "utf8").split("\n").filter(Boolean).map((l) => l.split(" ").map(Number));

/** How much of the others' ranges is left beside each hand of `p`, both of them holding different cards. */
function beside(reach, p, hands) {
  const [q, r] = [(p + 1) % 3, (p + 2) % 3];
  const other = hands[r];
  // Weight of the third player's hands by one card and in all, for "without these four cards".
  const card = new Float64Array(52);
  let all = 0;
  const pair = new Map();
  for (const c of other) {
    const w = reach[r][c];
    const [a, b] = C.COMBOS[c];
    all += w, card[a] += w, card[b] += w;
    pair.set(a * 52 + b, w), pair.set(b * 52 + a, w);
  }
  const two = (a, b) => pair.get(a * 52 + b) || 0;
  return new Map(hands[p].map((c) => {
    const [a, b] = C.COMBOS[c];
    let t = 0;
    for (const e of hands[q]) {
      const [x, y] = C.COMBOS[e];
      if (x === a || x === b || y === a || y === b || !reach[q][e]) continue;
      t += reach[q][e] * (all - card[a] - card[b] - card[x] - card[y] + two(a, b) + two(a, x) + two(a, y) + two(b, x) + two(b, y) + two(x, y));
    }
    return [c, t];
  }));
}

const round = (x, n) => Math.round(x * 10 ** n) / 10 ** n;
const list = [];
for (const flop of FLOPS) {
  const board = C.parse(flop);
  const ranges = rangesOf(fs.readFileSync(path.join(from, "ranges.txt"), "utf8"), board);
  const hands = ranges.map((r) => Array.from({ length: N }, (_, c) => c).filter((c) => r[c] > 0));
  const both = [1, 2].map((seed) => {
    const at = (f) => path.join(from, `${POT.id}-${flop}-${seed}`, f);
    const nodes = tree(fs.readFileSync(at("costs-nodes"), "utf8").trim().split("\n"));
    unpack(fs.readFileSync(at("play")), nodes, hands);
    nodes[0].reach = ranges;
    for (const n of nodes) n.kids.forEach((k, a) => k !== null && (nodes[k].reach = n.reach.map((r, q) => (q === n.p ? r.map((w, c) => w * n.freq[a][c]) : r))));
    // The judge wrote down how often every hand comes to each decision. The same must come out of the play as it was read here.
    const [own, judged] = ["costs-own", "costs-judged"].map((f) => costs(at(f)));
    const seen = new Map();
    for (const [p, id, a, c, w] of own) {
      if (POT.seats[nodes[id].p] !== p || a >= nodes[id].acts.length) throw new Error(`decision ${id} is read wrongly`);
      if (!a) (seen.get(id) || seen.set(id, new Map()).get(id)).set(c, w);
    }
    let all = null;
    let off = 0;
    for (const [id, l] of [...seen].sort((x, y) => x[0] - y[0])) {
      const n = nodes[id];
      const free = beside(n.reach, n.p, hands);
      all ??= [0, 1, 2].map((p) => { const f = beside(ranges, p, hands); return hands[p].reduce((t, c) => t + f.get(c) * ranges[p][c], 0); });
      n.odds = hands[n.p].reduce((t, c) => t + free.get(c) * n.reach[n.p][c], 0) / all[n.p];
      for (const [c, w] of l) off = Math.max(off, Math.abs((free.get(c) * n.reach[n.p][c]) / all[n.p] - w) / (w + 1e-6));
    }
    console.error(`${flop} ${seed}: ${seen.size} decisions judged, weights off by at most ${(100 * off).toFixed(2)}%`);
    if (off > 0.02) throw new Error("the play and the costs do not belong together");
    const key = (x) => x.slice(1, 4).join();
    const j = new Map(judged.map((x) => [key(x), Math.min(x[5], x[6])])); // own play later, best play later
    const marks = new Set(own.filter((x) => x[5] > OWN && j.get(key(x)) > JUDGED).map(key));
    // How often the range takes each bet or raise when it comes to the decision.
    const often = new Map();
    for (const [id, l] of seen) nodes[id].acts.forEach((x, a) => {
      let [t, all] = [0, 0];
      if (x.k === "RaiseTo") for (const [c, w] of l) (t += w * nodes[id].freq[a][c]), (all += w);
      if (all) often.set([id, a].join(), t / all);
    });
    return { nodes, seen, marks, often, later: new Map(judged.map((x) => [key(x), x[6]])) };
  });
  const [one, two] = both;
  const keep = one.nodes.filter((n) => one.seen.has(n.id) && two.seen.has(n.id));
  const ids = new Set(keep.map((n) => n.id));
  for (const n of keep) if (n.id && !ids.has(one.nodes.find((x) => x.kids.includes(n.id)).id)) throw new Error("a decision is kept without the one before it");

  const rarely = (id, a) => !CLEARED.has(flop) && both.some((s) => s.often.get([id, a].join()) < RARE);
  const back = new Set();
  for (const { way, to, hands: l } of KEPT.filter((x) => x.flop === flop)) {
    const n = keep.find((x) => x.path.join(".") === way);
    const a = n.acts.findIndex((x) => x.to === to);
    if (!(a > 0) || !rarely(n.id, a) || Math.max(...n.bets) <= n.bets[n.p] || way === "0.0.3.0") throw new Error(`no mark returns at ${flop} ${way}`);
    for (const h of l) {
      const k = [n.id, a, C.combo(...C.parse(h))].join();
      if (!both.every((x) => x.marks.has(k) && x.later.get(k) >= BACK)) throw new Error(`${h} at ${flop} ${way} may not return`);
      back.add(k);
    }
  }
  const out = new Set();
  for (const [way, a, l] of OUT[flop] || []) {
    const n = keep.find((x) => x.path.join(".") === way);
    for (const h of l.split(" ")) {
      const k = [n.id, a, C.combo(...C.parse(h))].join();
      if (!both.every((x) => x.marks.has(k))) throw new Error(`${h} has no mark at ${way} that could be taken out`);
      out.add(k);
    }
  }
  const blocks = [];
  let size = 0;
  const put = (b) => { const off = size; blocks.push(b); size += b.length; return off; };
  const u16 = (l) => { const b = Buffer.alloc(2 * l.length); l.forEach((x, i) => b.writeUInt16LE(x, 2 * i)); return b; };
  const head = ranges.map((r, p) => ({ n: hands[p].length, off: put(Buffer.concat([u16(hands[p]), u16(hands[p].map((c) => Math.max(1, Math.round(r[c] * 65535))))])) }));
  let marked = 0;
  const nodes = keep.map((n) => {
    const l = hands[n.p];
    const na = n.acts.length;
    const live = [0, 1, 2].filter((q) => n.in[q]);
    const job = E.crowdHands(n.reach, live, board);
    while (!job.step(1000));
    const { by } = job.read();
    const b = Buffer.alloc((4 * na + 1) * l.length);
    const total = l.reduce((t, c) => t + n.reach[n.p][c], 0);
    l.forEach((c, i) => {
      const here = one.seen.get(n.id).has(c) && two.seen.get(n.id).has(c);
      // Shares in steps of 1/200, the most common action taking what is left over.
      const f = n.freq.map((x) => Math.round(x[c] * 200));
      const top = f.indexOf(Math.max(...f));
      f[top] += 200 - f.reduce((x, y) => x + y, 0);
      n.acts.forEach((_, a) => {
        const k = [n.id, a, c].join();
        const m = both.every((s) => s.marks.has(k)) && (!rarely(n.id, a) || back.has(k)) && !out.has(k);
        if (m && !here) throw new Error("a mark on a hand that was not judged");
        marked += m;
        b[a * l.length + i] = f[a];
        b.writeInt16LE(m ? 1 : 0, na * l.length + 2 * (a * l.length + i));
        b[3 * na * l.length + a * l.length + i] = 255;
      });
      const e = by[n.p]?.get(c);
      b[4 * na * l.length + i] = e === undefined ? 255 : Math.round(e * 200);
    });
    const eq = [0, 1, 2].map((q) => {
      if (!n.in[q]) return null;
      let [t, w] = [0, 0];
      const free = live.length === 3 ? beside(n.reach, q, hands) : null;
      for (const [c, x] of by[q]) { const y = n.reach[q][c] * (free?.get(c) ?? 1); (t += y * x), (w += y); }
      return t / w;
    });
    const sum = eq.reduce((t, x) => t + (x ?? 0), 0);
    const top = Math.max(...n.bets);
    const pot = POT.pot + n.bets.reduce((x, y) => x + y, 0) / 100;
    return {
      acts: n.acts.map((a) => (a.k === "Fold" ? { t: "f" } : a.k === "Call" ? { t: top > n.bets[n.p] ? "c" : "x" } : { t: top ? "r" : "b", to: a.to / 100, ...(a.to >= POT.stack * 100 && { allin: true }) })),
      bets: n.bets.map((x) => x / 100), call: (top - n.bets[n.p]) / 100, eq: eq.map((x) => x === null ? null : round(x / sum, 3)), in: n.in.map(Number),
      mix: n.acts.map((_, a) => round(l.reduce((t, c) => t + n.reach[n.p][c] * n.freq[a][c], 0) / total, 3)), odds: round(n.odds, 3), off: put(b), p: n.p, pot: round(pot, 2), s: n.path, stacks: n.bets.map((x) => round(POT.stack - x / 100, 2)),
    };
  });
  const g = GAIN[flop];
  const id = `${POT.id}-${flop}`;
  const json = Buffer.from(JSON.stringify({ board: flop, full: POT.full, id, kind: POT.kind, line: POT.line, made: "three-flops", match: POT.id, players: POT.players, pot: POT.pot, rake: [0.05, 4], seats: POT.seats, solo: null, stack: POT.stack,
    streets: [{ board: flop, chance: 1, from: null, gain: [g], iters: 17000, marks: true, nodes, ranges: head }], title: POT.title, unit: 1, v: 2, worst: [g] }));
  const lead = Buffer.alloc(4);
  lead.writeUInt32LE(json.length);
  const file = zlib.gzipSync(Buffer.concat([lead, json, ...blocks]), { level: 9 });
  fs.writeFileSync(path.join(HERE, "web/data/multi", `${id}.bin`), file);
  console.error(`${id}: ${keep.length} decisions, ${marked} plays marked, ${Math.round(file.length / 1024)} KB`);
  list.push({ board: flop, full: POT.full, id, kb: Math.round(file.length / 1024), kind: POT.kind, line: POT.line, marks: true, match: POT.id, players: POT.players, pot: POT.pot, rake: [0.05, 4], seats: POT.seats, solo: null, stack: POT.stack, streets: [[flop, g]], title: POT.title, worst: [g] });
}
// The list of the pots, one line each; these stand after the others of their kind.
const at = path.join(HERE, "web/data/multi/index.json");
const was = fs.readFileSync(at, "utf8").trim().split("\n").slice(1, -1).map((l) => l.replace(/,$/, "")).filter((l) => !JSON.parse(l).marks);
was.splice(was.findLastIndex((l) => JSON.parse(l).match === POT.id) + 1, 0, ...list.map((x) => JSON.stringify(x)));
fs.writeFileSync(at, `[\n${was.join(",\n")}\n]\n`);
stop();
