// The answer key: what the solver says about a spot, in more detail than the tutor is told.
// Written apart from web/js/tutor-why.js on purpose (own hand comparison, separate equity questions), so that a
// mistake there shows up as a contradiction here.
import { cards as C, engine, model } from "./app.mjs";
import { best, compare } from "../core/shim.mjs";

const p1 = (x) => (x * 100).toFixed(1) + "%";
const n2 = (x) => x.toFixed(2);
const total = (l) => l.reduce((s, x) => s + x[1], 0);
const eq = async (hole, range, board) => (range.length ? (await engine.equity({ a: [[C.combo(...hole), 1]], b: range, board: C.names(board) })).equity : null);
const label = (d, a) => model.actLabel(a, { pot: d.street ? d.pot : undefined });

/** Classes of a weighted range, largest first, with what they have made. */
function show(range, board, most = 14) {
  const by = new Map();
  for (const [c, w] of range) by.set(C.CLASS[c], (by.get(C.CLASS[c]) || 0) + w);
  const t = total(range) || 1;
  const cat = new Map();
  for (const [c, w] of range) {
    const r = C.read(C.COMBOS[c], board);
    const k = r.cat + (r.draws.some((x) => x.k !== "backdoor") ? " + draw" : "");
    cat.set(k, (cat.get(k) || 0) + w);
  }
  const f = (m, name, n) => [...m].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, w]) => `${name(k)} ${p1(w / t)}`).join(", ");
  return `${f(cat, (k) => k, 9)} | biggest hands: ${f(by, C.className, most)}`;
}

export async function solved(d, chosen) {
  const out = [];
  const g = chosen === undefined ? null : model.grade(d, chosen);
  const cs = d.hero.cards;
  const hc = C.combo(...cs);
  out.push(`${d.title}. ${d.history.join("; ")}. Player: ${d.seats[d.hero.seat].name} with ${C.prettyAll(cs)}. Pot ${d.pot}, to call ${d.toCall}.`);
  out.push("Solver for this exact hand: " + d.acts.map((a, i) => `${label(d, a)} ${p1(d.freq[i])}${d.ev ? ` EV ${n2(d.ev[i])}` : ""}`).join(" | "));
  if (g) out.push(`Player took: ${label(d, d.acts[chosen])}. Grade ${g.grade}${g.loss === null ? "" : `, loss ${n2(g.loss)} bb = ${p1(g.loss / d.pot)} of the pot`}.`);
  if (d.ev) {
    const s = [...d.ev].sort((a, b) => b - a);
    out.push(`Gap between the best and second-best action: ${n2(s[0] - s[1])} bb (${p1((s[0] - s[1]) / d.pot)} of the pot). Under 1% of the pot is within the solver's own error.`);
  }
  const v = d.view;
  if (d.street) {
    const me = v.player;
    const range = (r, dead = cs) => {
      const l = [];
      r.forEach((w, c) => w > 0.002 && !C.COMBOS[c].some((x) => dead.includes(x) || d.board.includes(x)) && l.push([c, Math.min(1, w)]));
      return l;
    };
    const foe = range(v.reach[1 - me]);
    const mine = best([...cs, ...d.board]);
    const rel = new Map(foe.map(([c]) => [c, compare(mine, best([...C.COMBOS[c], ...d.board]))]));
    const wins = (l) => total(l.filter(([c]) => rel.get(c) > 0)) / (total(l) || 1);
    out.push(`Hand: ${C.read(cs, d.board).label}. Equity against the whole opposing range ${p1(await eq(cs, foe, d.board))}. Best hand right now against ${p1(wins(foe))} of it.`);
    if (d.toCall) {
      const need = d.toCall / (d.pot + d.toCall);
      const i = d.acts.findIndex((a) => a.t === "c");
      out.push(`Pot odds: needs ${p1(need)}. Value of calling as a share of the pot after calling: ${p1((d.ev[i] + d.toCall) / (d.pot + d.toCall))} (compare with raw equity: lower means it realises less).`);
      const any = range(v.reach[1 - me], []);
      const x = any.filter(([c]) => compare(mine, best([...C.COMBOS[c], ...d.board])) > 0);
      out.push(`Blockers when calling: beats ${p1(total(x) / total(any))} of the opposing range before taking out the player's own cards, ${p1(wins(foe))} after.`);
    }
    const own = range(v.reach[me], []);
    const re = await engine.equity({ a: own, b: range(v.reach[1 - me], []), board: C.names(d.board) });
    out.push(`Average equity of the player's whole range: ${p1(re.equity)}.`, `Opposing range, player's own cards removed: ${show(foe, d.board, 20)}`, `The same without removing them (the tutor may quote either): ${show(range(v.reach[1 - me], []), d.board, 0)}`, `Player's range: ${show(own, d.board, 20)}`);
    out.push("Whole range plays: " + d.acts.map((a, i) => `${label(d, a)} ${p1(v.mix[i])}`).join(" | "));
    const cat = C.read(cs, d.board).cat;
    const like = [...v.hands].filter(([c]) => v.reach[me][c] > 0.05 && C.read(C.COMBOS[c], d.board).cat === cat).sort((a, b) => Math.abs(C.CLASS[a[0]] - C.CLASS[hc]) - Math.abs(C.CLASS[b[0]] - C.CLASS[hc])).slice(0, 22);
    out.push(`Hands of the same kind (${d.acts.map((a) => label(d, a)).join("/")}): ${like.map(([c, h]) => `${C.prettyAll([...C.COMBOS[c]].reverse())} ${h.freq.map((f) => Math.round(f * 100)).join("/")}`).join("; ")}`);
    for (let i = 0; i < d.acts.length; i++) {
      const a = d.acts[i];
      if (a.t === "f" || a.t === "c" || !d.tree.has([...d.steps, i])) continue;
      const n = await d.tree.node([...d.steps, i]);
      if (n.player === me) continue;
      const parts = n.acts.map((_, j) => foe.map(([c, w]) => [c, w * (n.at(c)?.freq[j] || 0)]).filter((x) => x[1] > 0.002));
      out.push(`After ${label(d, a)}, the opponent: ${n.acts.map((x, j) => `${model.actLabel(x, { pot: n.pot })} ${p1(total(parts[j]) / total(foe))}`).join(" | ")}`);
      for (let j = 0; j < parts.length; j++) if (parts[j].length) out.push(`  ${model.actLabel(n.acts[j], { pot: n.pot })}: the player's hand has ${p1(await eq(cs, parts[j], d.board))} equity against these and beats ${p1(wins(parts[j]))} of them now. They are ${show(parts[j], d.board, 10)}`);
      const f = n.acts.findIndex((x) => x.t === "f");
      if (f >= 0) {
        const any = range(v.reach[1 - me], []);
        const foldAny = any.reduce((s, [c, w]) => s + w * (n.at(c)?.freq[f] || 0), 0) / total(any);
        const add = a.to - v.bets[me];
        out.push(`  Fold share without the player's blockers ${p1(foldAny)}. Folds a bet with no equity needs: ${p1(add / (add + d.pot))}.`);
      }
    }
    if (d.street < 3) {
      const l = [];
      for (let c = 51; c >= 0; c--) if (!d.board.includes(c) && !cs.includes(c)) l.push([c, await eq(cs, foe.filter(([x]) => !C.COMBOS[x].includes(c)), [...d.board, c])]);
      l.sort((a, b) => b[1] - a[1]);
      const s = (q) => q.map(([c, e]) => `${C.pretty(c)} ${Math.round(e * 100)}`).join(", ");
      out.push(`Equity after each next card, best to worst: ${s(l.slice(0, 16))} ... ${s(l.slice(-16))}`);
    }
    out.push(`Solution error: ${p1(v.exploit)} of the pot. EV counts from here on, fold = 0. Position: the player ${me ? "acts last" : "acts first"}.`);
  } else {
    const o = [...v.log].reverse().find((l) => l.a.t === "r" && l.seat !== d.hero.seat) || v.log.find((l) => l.a.t === "c" && l.seat !== d.hero.seat);
    if (o) {
      const r = v.seats[o.seat].reach;
      out.push(`${d.seats[o.seat].name}'s range by class (share kept): ${r.map((w, k) => [k, w]).filter((x) => x[1] > 0.05).sort((x, y) => y[0] - x[0]).map(([k, w]) => `${C.className(k)}${w < 0.95 ? " " + Math.round(w * 100) : ""}`).join(", ")}`);
      out.push(`Equity against that range: ${p1((await engine.equity({ a: [[hc, 1]], b: Array.from(r) })).equity)}.${d.toCall ? ` Pot odds: needs ${p1(d.toCall / (d.pot + d.toCall))}.` : ""}`);
    }
    const k = C.classOf(...cs);
    const near = v.grid.map((q, x) => [x, q]).filter(([x, q]) => q && (Math.floor(x / 13) === Math.floor(k / 13) || x % 13 === k % 13 || x % 14 === 0));
    out.push(`Related hands (${d.acts.map((a) => label(d, a)).join("/")}): ${near.map(([x, q]) => `${C.className(x)} ${q.map((f) => Math.round(f * 100)).join("/")}`).join("; ")}`);
    out.push("Whole range plays: " + model.preflopMix(v).mix.map((x, i) => `${label(d, d.acts[i])} ${p1(x)}`).join(" | "));
    for (const a of d.acts.filter(model.isAggro)) {
      let line = [...d.line, a.allin ? "a" : "r" + a.to];
      let pass = 1;
      for (let i = 0; i < 7; i++) {
        const n = await engine.preflop(line);
        if (n.over || !n.grid || n.seat === d.hero.seat) break;
        const mix = model.preflopMix(n).mix;
        const who = d.seats[n.seat].name;
        if (n.acts[0].t !== "f") break;
        const go = n.grid.map((q, x) => (q ? n.seats[n.seat].reach[x] * (1 - q[0]) : 0));
        if (!go.some((x) => x > 0.01)) break;
        out.push(`After ${label(d, a)}, if folded to ${who}: ${n.acts.map((x, j) => `${label(d, x)} ${p1(mix[j])}`).join(" | ")}. Equity against the hands that continue ${p1((await engine.equity({ a: [[hc, 1]], b: go })).equity)}.`);
        pass *= mix[0];
        line = [...line, "f"];
      }
      out.push(`  Everyone folds: about ${p1(pass)}.`);
    }
    out.push("Preflop answers come from self-play training: frequencies only, noisy for single hands.");
  }
  return out.map((x) => "- " + x).join("\n");
}

/** No solution exists: the exact situation, and equities against the opponents' estimated ranges. */
export async function unsolved(x, h) {
  const { publicLog } = await import("../../web/js/dealer.js");
  const d = x.d;
  const req = { op: "table", hand: "key", seed: 3, stacks: h.start.map((s) => s / 100), log: publicLog(h, x.at) };
  const { ranges } = await engine.engine().call({ ...req, do: "ranges" });
  const out = [`${d.title}. ${d.history.join("; ")}. Player: ${d.seats[d.hero.seat].name} with ${C.prettyAll(d.hero.cards)} (${C.read(d.hero.cards, d.board).label}). Pot ${d.pot}, to call ${d.toCall}. Player did: ${x.did}.`,
    "No exact solution. The numbers below are estimates; the tutor must say its advice is judgement or an estimate."];
  for (const [i, r] of Object.entries(ranges)) if (+i !== d.hero.seat) {
    const l = r.filter(([c]) => !C.COMBOS[c].some((y) => d.hero.cards.includes(y) || d.board.includes(y)));
    out.push(`${d.seats[i].name}: equity ${p1(await eq(d.hero.cards, l, d.board))} against ${show(l, d.board)}`);
  }
  for (const seed of [3, 4]) {
    const say = await engine.engine().call({ ...req, hand: "key" + seed, seed, do: "decide", seat: d.hero.seat, cards: C.names(d.hero.cards), kind: "balanced", ms: 6000 });
    out.push(`Approximate multiway solver (${say.from}, ${say.iters} rounds, not proven accurate): ${say.mix.map(([t, f]) => `${t} ${p1(f)}`).join(" | ")}`);
  }
  return out.map((y) => "- " + y).join("\n");
}
