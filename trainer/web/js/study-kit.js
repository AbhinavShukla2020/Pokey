// Pieces shared by the three study modes: the action strip, class summaries, equity, links out.
import { h, fill, bb, pct } from "./util.js";
import { CLASS, COMBOS, classCombos, classSize, names, read, GROUPS } from "./cards.js";
import { actColor, actLabel, order, SEATS } from "./model.js";
import { equity, preflop } from "./engine.js";
import { mixFill } from "./grid.js";

const NC = 1326;
export const TOKEN = (a) => (a.t === "r" ? (a.allin ? "a" : "r" + a.to) : a.t);
/** "12.4%" for small shares, "43%" otherwise, "<0.1%" rather than a false zero. */
export const share = (x) => (x > 0 && x < 0.001 ? "<0.1%" : pct(x, x > 0 && x < 0.0995 ? 1 : 0));

/** An EV with two decimals and no "-0.00". */
export const ev2 = (x) => (Math.abs(x) < 0.005 ? "0.00" : x.toFixed(2));
export const count = (n) => `${n < 20 ? bb(Math.round(n * 10) / 10) : n.toFixed(0)} combos`;

/** A row of choices of which exactly one is on. opts: [[value, label]] */
export function seg(opts, value, onPick, label) {
  const el = h("div.seg", { role: "group", "aria-label": label });
  const paint = (v) => [...el.children].forEach((b, i) => b.setAttribute("aria-pressed", String(opts[i][0] === v)));
  opts.forEach(([v, t]) => el.append(h("button", { type: "button", onclick: () => { paint(v); onPick(v); } }, t)));
  paint(value);
  el.set = paint;
  return el;
}

/**
 * The line so far, step by step, scrolling sideways inside itself. Items:
 *   {who, sub, acts, freq|null, chosen, now, pot, onPick(i), onView}  a decision
 *   {wait: name, sub, onView}                                        a seat still to act
 *   {board: [elements], title, onView, now}                          cards dealt or to be picked
 *   {end: title, sub, now}
 */
export function strip(items, keep) {
  const el = h("div.strip", { role: "list", "aria-label": "Action so far" }, items.map((x) => {
    if (x.wait) return h("div.st.wait", { role: "listitem" }, h("button.st-head", { type: "button", onclick: x.onView, title: x.hint }, h("b", x.wait), h("span", x.sub)));
    if (x.board) return h("div.st.dealt", { role: "listitem", class: x.now ? "now" : "" }, h("button.st-head", { type: "button", onclick: x.onView }, h("b", x.title), h("span.cards", x.board)));
    if (x.end) return h("div.st.end", { role: "listitem", class: x.now ? "now" : "" }, h("button.st-head", { type: "button", onclick: x.onView }, h("b", x.end), h("span", x.sub)));
    return h("div.st", { role: "listitem", class: x.now ? "now" : "" },
      h("button.st-head", { type: "button", onclick: x.onView, "aria-label": `Look at ${x.who}'s decision` }, h("b", x.who), h("span", x.sub)),
      x.acts.map((a, i) => h("button.st-act", { type: "button", "aria-pressed": String(x.chosen === i), onclick: () => x.onPick(i) },
        h("i", { style: { background: actColor(a, x.acts) } }), h("span", actLabel(a, { pot: x.pot })), h("em", x.freq ? share(x.freq[i]) : ""))),
      x.custom && h("div.st-act", { "aria-current": "true" }, h("i", { style: { background: "var(--bet1)" } }), h("span", x.custom), h("em", "custom")));
  }));
  if (keep !== undefined) requestAnimationFrame(() => {
    const now = el.querySelector(".now");
    el.scrollLeft = keep;
    if (!now) return;
    const from = now.offsetLeft - el.offsetLeft;
    if (from < el.scrollLeft || from + now.offsetWidth + 60 > el.scrollLeft + el.clientWidth) el.scrollLeft = Math.max(0, from - el.clientWidth * 0.45);
  });
  return el;
}

export const stack = (freq, acts, label) => h("span.stackbar", { style: { background: mixFill(freq, acts) }, role: "img", "aria-label": label || acts.map((a, i) => `${actLabel(a)} ${pct(freq[i])}`).join(", ") });

/** One quantity shaded from quiet to strong; used for equity, EV and weight. x is 0..1. */
export const shade = (x) => {
  const c = `color-mix(in oklab, var(--shade) ${Math.round(8 + 84 * Math.min(1, Math.max(0, x)))}%, var(--panel))`;
  return `linear-gradient(${c},${c})`;
};

const MEMBERS = Array.from({ length: 169 }, (_, k) => classCombos(k));
export const members = (k) => MEMBERS[k];

/**
 * Average a range per class, every combo counted by how much of it is still in range.
 * Returns classes[k] = null | {n, weight, freq, ev, eq}: n combos, weight 0..1 of the live ones.
 */
export function classes({ reach, board, node, eq }) {
  const dead = new Set(board);
  return MEMBERS.map((cs) => {
    let n = 0;
    let live = 0;
    let known = 0;
    let ev = 0;
    let e = 0;
    let en = 0;
    const freq = node?.acts.map(() => 0);
    for (const c of cs) {
      if (dead.has(COMBOS[c][0]) || dead.has(COMBOS[c][1])) continue;
      live++;
      const w = reach[c];
      if (!w) continue;
      n += w;
      const x = eq?.get(c);
      if (x !== undefined) (e += w * x), (en += w);
      const q = node?.at(c);
      if (!q) continue;
      known += w;
      q.freq.forEach((f, i) => ((freq[i] += w * f), (ev += w * f * q.ev[i])));
    }
    if (!n) return null;
    return { n, weight: n / live, freq: known ? freq.map((f) => f / known) : null, ev: known ? ev / known : null, eq: en ? e / en : null };
  });
}

/** How each kind of made hand (and draw) plays. */
export function groups({ reach, board, node, eq }) {
  const make = (name, id) => ({ name, id, n: 0, known: 0, ev: 0, e: 0, en: 0, freq: node ? node.acts.map(() => 0) : null, combos: new Set() });
  const rows = GROUPS.map((g, i) => make(g, i));
  const draws = [["flush draw", "Flush draw"], ["straight draw", "Open-ended draw"], ["gutshot", "Gutshot"]].map(([k, t]) => make(t, k));
  let tot = 0;
  for (let c = 0; c < NC; c++) {
    const w = reach[c];
    if (!w || board.includes(COMBOS[c][0]) || board.includes(COMBOS[c][1])) continue;
    tot += w;
    const r = read(COMBOS[c], board);
    const q = node?.at(c);
    const x = eq?.get(c);
    for (const g of [rows[r.group], ...draws.filter((d) => r.draws.some((y) => y.k === d.id))]) {
      g.n += w;
      g.combos.add(c);
      if (x !== undefined) (g.e += w * x), (g.en += w);
      if (!q) continue;
      g.known += w;
      q.freq.forEach((f, i) => ((g.freq[i] += w * f), (g.ev += w * f * q.ev[i])));
    }
  }
  const done = (l) => l.filter((g) => g.n / (tot || 1) > 0.0005).map((g) => ({ ...g, share: g.n / tot, freq: g.known ? g.freq.map((f) => f / g.known) : null, ev: g.known ? g.ev / g.known : null, eq: g.en ? g.e / g.en : null }));
  return { made: done(rows).reverse(), draws: done(draws), total: tot };
}

const pairs = (r, board) => {
  let top = 0;
  for (const x of r) if (x > top) top = x;
  const out = [];
  r.forEach((x, c) => x > top * 0.002 && !board.includes(COMBOS[c][0]) && !board.includes(COMBOS[c][1]) && out.push([c, Math.max(0.002, x / top)]));
  return out;
};
const eqMemo = new WeakMap();
/** Equity of both ranges, in total and per combo: {avg: [oop, ip], by: [Map, Map]} */
export function equities(reach, board) {
  if (!eqMemo.has(reach)) {
    const r = reach.map((x) => pairs(x, board));
    const p = !r[0].length || !r[1].length ? Promise.reject(new Error("One of the ranges is empty.")) : Promise.all([0, 1].map((i) => equity({ a: r[i], b: r[1 - i], board: names(board), combos: true })))
      .then((x) => ({ avg: x.map((y) => y.equity), by: x.map((y) => new Map(y.combos)) }));
    p.catch(() => {});
    eqMemo.set(reach, p);
  }
  return eqMemo.get(reach);
}
export const combosIn = (reach, board) => reach.reduce((t, x, c) => t + (board.includes(COMBOS[c][0]) || board.includes(COMBOS[c][1]) ? 0 : x), 0);

/** 169 class weights to 1326 combos. */
export const spread = (w) => Float32Array.from({ length: NC }, (_, c) => w[CLASS[c]]);
export const handsIn = (w) => w.reduce((t, x, k) => t + x * classSize(k), 0);

/** Replay a preflop line without the engine: who is left, who raised last, who opened. */
export function readLine(line, n = 6) {
  const live = order(n);
  let queue = [...live];
  const alive = new Set(live);
  let last = null;
  let raises = 0;
  for (const t of line) {
    const p = queue.shift();
    if (p === undefined) break;
    if (t === "f") alive.delete(p);
    else if (t[0] === "r" || t[0] === "a") {
      raises++;
      last = p;
      const at = live.indexOf(p);
      queue = [...live.slice(at + 1), ...live.slice(0, at)].filter((q) => alive.has(q));
    }
  }
  return { alive: [...alive].sort((a, b) => a - b), last, raises, queue };
}
export const potType = (raises) => ["Limped pot", "Raised pot", "3-bet pot", "4-bet pot"][raises] || "5-bet pot";
export const seatNames = (n) => SEATS[n];

/** The same action pattern with sizes that are close: null, or the largest difference as a ratio. */
export function sameLine(a, b) {
  if (a.length !== b.length) return null;
  let off = 0;
  for (let i = 0; i < a.length; i++) {
    const [x, y] = [a[i], b[i]].map((t) => (t === "x" ? "c" : t));
    if (x[0] !== y[0]) return null;
    if (x[0] === "r") off = Math.max(off, Math.abs(Math.log(parseFloat(x.slice(1)) / parseFloat(y.slice(1)))));
  }
  return off < 0.25 ? off : null;
}

/** Turn a pattern with "R" into a real line for this format. */
export async function resolve(pattern, opt) {
  const line = [];
  for (const t of pattern) {
    if (t !== "R") line.push(t);
    else {
      const pf = await preflop(line, opt);
      const a = pf.over ? null : pf.acts.find((x) => x.t === "r");
      if (!a) break;
      line.push(TOKEN(a));
    }
  }
  return line;
}

// Other people's modules may be missing; ask once and hide what cannot work.
let tutor;
let drills;
const getTutor = () => (tutor ??= import("./tutor.js").catch(() => null));
const getDrills = () => (drills ??= import("./drills.js").catch(() => null));

/** "Ask the tutor", with the facts gathered at the moment it is pressed. */
export function tutorLink(ctx, label = "Ask the tutor") {
  const el = h("span.link-slot");
  getTutor().then((m) => m?.openTutor && fill(el, h("button.btn.small", { type: "button", onclick: async () => m.openTutor(await ctx()) }, label)));
  return el;
}
/** "Practise this" for a drill description (SPEC_HELP in drills.js); hidden when no such drill can be dealt. */
export function drillLink(spec, label = "Practise this") {
  const el = h("span.link-slot");
  if (spec) getDrills().then(async (m) => {
    const v = m?.validateSpec?.(spec);
    if (!v?.ok) return;
    const { go } = await import("./app.js");
    fill(el, h("button.btn.small", { type: "button", onclick: () => go("practice", { spec: v.spec || spec }) }, label));
  }).catch(console.error);
  return el;
}
/** The drill for a decision after the flop. pot: "raised pot", "3-bet pot", "4-bet pot" or "limped pot". */
export function postSpec(v, names, pot) {
  const kind = { raised: "raised", "3-bet": "3bet", "4-bet": "4bet", limped: "limped" }[pot.toLowerCase().split(" ")[0]];
  if (!kind || !names.every((n) => SEATS[6].includes(n))) return null;
  const street = ["flop", "turn", "river"][v.street - 1];
  const facing = v.toCall > 0 ? (v.bets[v.player] > 0 ? "raise" : "bet") : "check";
  const [hero, villain] = [names[v.player], names[1 - v.player]];
  return { name: `${hero} vs ${villain}, ${pot}, ${{ bet: `${street} against a bet`, raise: `${street} against a raise`, check: `${street}, no bet yet` }[facing]}`, street, hero: [hero], villain: [villain], pot: kind, facing };
}

export function progressPanel(title, note, onStop) {
  const bar = h("i", { style: { width: "2%" } });
  const text = h("p.soft.num", note || "Starting the solver");
  const el = h("div.load.solving", { role: "status" }, h("h3", title), h("div.bar", bar), text, onStop && h("button.btn.small", { type: "button", onclick: onStop }, "Stop"));
  el.update = (p) => {
    if (p.lean) {
      bar.style.width = "100%";
      text.textContent = "Now adjusting to this opponent";
      return;
    }
    // Error falls roughly geometrically, so progress runs along its logarithm.
    const done = Math.min(1, Math.max(0.03, 1 - Math.log(Math.max(p.exploit, p.target) / p.target) / Math.log(1 / p.target)));
    bar.style.width = pct(done);
    text.textContent = `Within ${pct(p.exploit, 1)} of the pot of perfect play, aiming for ${pct(p.target, 1)}. ${(p.ms / 1000).toFixed(0)} s`;
  };
  return el;
}

export const plain = (e) => {
  const m = String(e?.message || e);
  if (/would need/.test(m)) return `These ranges are too wide to solve here (${m.match(/\d+ MB/)?.[0]} of memory). Tighten one range, use fewer bet sizes, or start from the river.`;
  if (/empty/.test(m)) return "One of the ranges has no hands left on this board.";
  return m;
};
export { fill, bb };
