// What the advice for low stakes earns when the other player really is as js/low-stakes.js takes them to be: the same spots, with the
// opponent held to the assumptions, and the best answer to that. Heads-up after the flop.
//   FLOPS=<folder> nice node trainer/test/tutor/low-measure.mjs POOL.jsonl PER_DRILL SEED drill,drill     collects spots (minutes to hours)
//   nice node trainer/test/tutor/low-measure.mjs POOL.jsonl                                              judges the rules on them
// The strength of the leaning is a guess (`HOLD`), so this shows whether an advice points the right way, never how much it earns.
import fs from "node:fs";
import { execSync } from "node:child_process";
import { pathToFileURL } from "node:url";
globalThis.pokeyAllSpots ??= false; // what Practice deals by default
const { cards: C, engine, load, model, stop } = await import("./app.mjs");
const { nested } = await import("../core/shim.mjs");
const { deal } = await import("./reasons.mjs");
const { Tree } = await load("tree.js");
const { RAKE, strength } = await load("dealer.js");
export const low = await load("low-stakes.js");
const sum = (l) => l.reduce((a, b) => a + b, 0);
const W = (l) => sum(l.map((x) => x[1]));

/** `folds`: how many of its folds with a pair or a draw this player calls instead; `air`: with less; `bluffs`, `light`: what is left of its bets without a pair and of its raises with less than two pair. */
export const HOLD = low.LEAN;
/** The same player, half as far from the solver: an advice that only holds against the first is a weak one. */
export const MILD = { folds: 0.25, air: 0.05, bluffs: 0.75, light: 0.7 };
/** [[combo, weight]], with the weights as they are: what is left of a range has to stay smaller than the whole. */
const held = (r) => { const out = []; r.forEach((w, c) => w > 0 && out.push([c, w])); return out; };
const group = (c, board) => C.read(C.COMBOS[c], board);
const paired = (r) => r.group >= 2 || r.draws.some((x) => x.k !== "backdoor");

/** A node's frequencies for one hand, as this player has them. */
export function bent(n, c, q, H = HOLD) {
  const r = group(c, n.board);
  const at = (t) => n.acts.findIndex((a) => a.t === t);
  const out = [...q];
  if (at("f") >= 0) {
    const [f, k] = [at("f"), at("c")];
    const s = out[f] * (paired(r) ? H.folds : H.air);
    out[f] -= s;
    out[k] += s;
    n.acts.forEach((a, i) => {
      if (!model.isAggro(a) || r.group >= 5) return;
      const less = out[i] * (1 - H.light);
      out[i] -= less;
      out[paired(r) ? k : f] += less;
    });
  } else if (n.street >= 2 && r.group < 2) {
    n.acts.forEach((a, i) => {
      if (!model.isAggro(a)) return;
      const less = out[i] * (1 - H.bluffs);
      out[i] -= less;
      out[at("x")] += less;
    });
  }
  return out;
}

const clear = (hero) => ([c]) => !C.COMBOS[c].some((x) => C.COMBOS[hero].includes(x));
/** After a call the next card comes: this many of them, the same ones for every choice. */
const DRAWN = [0, 4, 18, 0];
/**
 * What each of the hand's choices is worth in bb from here on, folding 0, against a range `foe` (weights by combo) that plays as `play` says, with
 * the best answer to that by the hand itself. Rivers are counted to the end. After a turn the river cards are solved with the ranges as they
 * then are and played the same way; after a flop the turn cards are solved, and there both sides play well again.
 */
export async function worthOf(d, foe, play, rnd) {
  const hero = C.combo(...d.hero.cards);
  const v0 = d.view;
  const me = v0.player;
  const deck = C.deckWithout([...v0.board, ...d.hero.cards]);
  const cards = [];
  while (cards.length < DRAWN[v0.street]) { const c = deck[Math.floor(rnd() * deck.length)]; if (!cards.includes(c)) cards.push(c); }
  return values(d.tree, d.steps, v0, me, hero, foe, play, cards, v0.reach[me], true);
}
const clean = (m, me) => {
  const back = m.bets.map((b, p) => Math.max(0, b - m.bets[1 - p]));
  const pot = m.pot - sum(back);
  return { back, pot, net: pot - Math.min(RAKE.cap / 100, RAKE.pct * pot) };
};
async function values(tree, steps, v0, me, hero, foe, play, cards, mine, top) {
  const ok = clear(hero);
  const had = v0.stacks[me];
  const heads = v0.street === 3 && strength([...C.COMBOS[hero], ...v0.board]);
  const all = W(held(foe).filter(ok));
  const show = async (m, l) => {
    const x = clean(m, me);
    const spent = had - m.stacks[me] - x.back[me];
    let [won, w] = [0, 0];
    const list = held(l).filter(ok);
    if (v0.street === 3) for (const [c, q] of list) (won += (q * (1 + Math.sign(heads - strength([...C.COMBOS[c], ...v0.board])))) / 2), (w += q);
    else if (list.length) {
      const most = Math.max(...list.map((y) => y[1]));
      const e = await engine.equity({ a: [[hero, 1]], b: list.map(([c, q]) => [c, q / most]).filter((y) => y[1] > 1e-4), board: C.names(v0.board) });
      (w = W(list)), (won = w * e.equity);
    }
    return won * x.net - w * spent;
  };
  /** The next street, over the drawn cards. */
  const next = async (m, l, own) => {
    const x = clean(m, me);
    const stacks = m.stacks.map((s, p) => s + x.back[p]);
    if (Math.min(...stacks) < 0.01) return show(m, l);
    const spent = had - stacks[me];
    let [t, n] = [0, 0];
    for (const card of cards) {
      const cut = (r) => Float32Array.from(r, (y, c) => (C.COMBOS[c].includes(card) ? 0 : y));
      const [r, o] = [cut(l), cut(own)];
      const w = W(held(r).filter(ok));
      if (w < 1e-6) continue;
      o[hero] ||= Math.max(...o) * 0.02;
      const after = new Tree({ board: [...v0.board, card], pot: x.pot, stacks, ranges: me ? [r, o] : [o, r], rake: tree.rake, sizes: tree.sizes, late: tree.late });
      const v = await after.node([]);
      const e = v.street === 3 ? await values(after, [], v, me, hero, r, play, [], o, false) : await solved(after, v, me, hero, r);
      t += e - w * spent;
      n += w;
    }
    return n ? (t / n) * W(held(l).filter(ok)) : NaN;
  };
  const value = async (n, st, l, own, first) => {
    const out = [];
    for (let i = 0; i < n.acts.length; i++) {
      const m = n.after(i);
      const mineNow = n.player === me;
      let [go, o] = [l, own];
      if (mineNow) {
        o = Float32Array.from(own, (y, c) => (y ? y * (n.at(c)?.freq[i] || 0) : 0));
        if (sum(o) < 0.01 * sum(own)) o = own; // the solver never does this: any hand of the range may
      } else {
        // A bet the solver never makes has no answer worth the name.
        if (!n.hands.size) return NaN;
        go = Float32Array.from(l, (y, c) => (y && n.at(c) ? y * play(n, c, n.at(c).freq)[i] : 0));
        if (W(held(go).filter(ok)) < 1e-6 * all) { out[i] = 0; continue; }
      }
      const what = n.next(i);
      const w = W(held(go).filter(ok));
      const x = clean(m, me);
      out[i] = what === "fold" ? (mineNow ? -w * (had - m.stacks[me]) : w * (x.net + x.back[me] - (had - m.stacks[me]))) : what === "show" ? await show(m, go) : what === "card" ? await next(m, go, o)
        : tree.has([...st, i]) ? await value(await tree.node([...st, i]), [...st, i], go, o) : NaN;
    }
    if (first) return out.map((y) => y / all);
    return n.player === me ? Math.max(...out.filter((y) => Number.isFinite(y))) : sum(out);
  };
  return value(v0, steps, foe, mine, top);
}
/** A solved turn both sides play well: what the hand is worth, over what the other player does first when that is not the hand itself. */
async function solved(tree, v, me, hero, foe) {
  const l = held(foe).filter(clear(hero));
  const mean = (h) => (h ? sum(h.freq.map((f, i) => f * h.ev[i])) : 0);
  if (v.player === me) return W(l) * mean(v.at(hero));
  let t = 0;
  for (let i = 0; i < v.acts.length; i++) {
    const w = sum(l.map(([c, q]) => q * (v.at(c)?.freq[i] || 0)));
    if (w > 1e-9) t += w * mean((await tree.node([i])).at(hero));
  }
  return t;
}

/** The other player's range with fewer bluffs in what was just bet or raised with. */
function thinned(v, H = HOLD) {
  const foe = 1 - v.player;
  const raised = v.bets[v.player] > 0.01;
  return Float32Array.from(v.reach[foe], (x, c) => {
    if (!x || !(v.toCall > 0) || (!raised && v.street === 1)) return x;
    const g = group(c, v.board).group;
    return raised ? (g < 5 ? x * H.light : x) : g < 2 ? x * H.bluffs : x;
  });
}

/** {check, bent}: every choice's value against the solver's own play, which must come out as the solution says, and against the player described above. */
export async function measure(d, rnd, seed = 1) {
  const v = d.view;
  if (d.street === 1 && v.player === 0 && !(d.toCall > 0)) return null; // betting first on a flop: too many lines for this
  const run = (foe, play) => worthOf(d, foe, play, rnd(seed));
  const real = v.reach[1 - v.player];
  const check = await run(real, (n, c, q) => q);
  // Only some of the next cards are drawn, the same ones both times: what counts is how much the value moves. An action hardly any hand takes
  // has no answer worth the name in the solution, and on a river the values must come out as the solution has them.
  const known = v.acts.map((_, i) => v.acts[i].t === "f" || (v.mix[i] >= 0.02 && (d.street < 3 || Math.abs(check[i] - d.ev[i]) < 0.02 * d.pot)));
  const against = async (H) => (await run(thinned(v, H), (n, c, q) => bent(n, c, q, H))).map((x, i) => (known[i] ? d.ev[i] + x - check[i] : NaN));
  return { check, bent: await against(HOLD), mild: await against(MILD) };
}

const hot = () => { try { return +execSync("notifyutil -g com.apple.system.thermalpressurelevel").toString().trim().split(" ").pop() > 0; } catch { return false; } };
async function collect(file, per, seed, ids) {
  nested.cores = 3;
  const { rng } = await import("../core/shim.mjs");
  for await (const { id, d } of deal(per, seed, ids)) {
    while (hot()) await new Promise((r) => setTimeout(r, 20000)); // a warm computer is left alone
    if (d.proxy || !d.meet || d.multi) continue;
    const f = low.factsOf(d);
    if (process.env.ONLY && low.adviceOf(f)?.rule !== process.env.ONLY && (process.env.ONLY !== "any" || !low.adviceOf(f))) continue; // flops are slow: only those a rule speaks on
    const t0 = Date.now();
    const m = await measure(d, rng).catch((e) => (console.error(id, e.message), null));
    if (!m) continue;
    const row = { id, key: d.key, hand: C.names(d.hero.cards), board: C.names(d.board), title: d.title, pot: d.pot, stake: Math.max(1, d.toCall > 0 ? model.price(d).win : d.pot), ev: d.ev, freq: d.freq, f, ...m, ms: Date.now() - t0 };
    fs.appendFileSync(file, JSON.stringify(row) + "\n");
    console.log(id, row.hand, row.board, d.acts.map((a, i) => `${model.actLabel(a, { pot: d.pot })} ${Math.round(d.freq[i] * 100)}% ${d.ev[i].toFixed(2)}>${m.bent[i]?.toFixed(2)}${m.check ? ` (${m.check[i].toFixed(2)})` : ""}`).join(" | "), row.ms);
  }
}

/** How often the advised change gains against that player, by rule. Within half a percent of the pot counts for neither side. */
export function judge(rows, near = 0.005, who = "bent") {
  const by = new Map();
  for (const row of rows) {
    if (!row[who]) continue;
    const r = { ...row, bent: row[who] };
    const x = low.adviceOf(r.f);
    if (!x) continue;
    const e = by.get(x.rule) || { n: 0, gains: 0, loses: 0, same: 0, open: 0, list: [] };
    by.set(x.rule, e);
    const others = r.bent.filter((y, i) => i !== x.from && Number.isFinite(y));
    // Nothing to hold it against is no agreement.
    if (!Number.isFinite(r.bent[x.to]) || !Number.isFinite(r.bent[x.from]) || !others.length) { e.open++; continue; }
    const g = (x.to === x.from ? r.bent[x.from] - Math.max(...others) : r.bent[x.to] - r.bent[x.from]) / r.stake;
    e.n++;
    e[g > near ? "gains" : g < -near ? "loses" : "same"]++;
    e.list.push([g, r]);
    by.set(x.rule, e);
  }
  return by;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [file, per, seed, ids] = process.argv.slice(2);
  if (per) await collect(file, +per, +(seed || 1), ids?.split(","));
  const rows = fs.readFileSync(file, "utf8").trim().split("\n").map((l) => JSON.parse(l));
  console.log(rows.length, "spots");
  for (const who of ["bent", "mild"]) {
    console.log(who === "bent" ? "\nagainst the player described in HOLD" : "\nagainst a milder one");
    for (const [rule, e] of [...judge(rows, 0.005, who)].sort()) console.log(`${rule}: ${e.n} spots, gains in ${e.gains}, loses in ${e.loses}, no difference in ${e.same}, not measurable ${e.open}${process.env.SHOW ? e.list.filter((x) => x[0] < -0.005).map(([g, r]) => `\n     ${(100 * g).toFixed(1)}% ${r.title} ${r.hand} ${r.board} ${JSON.stringify(r.f).slice(0, 700)}`).join("") : ""}`);
  }
  await stop();
  process.exit(0);
}
