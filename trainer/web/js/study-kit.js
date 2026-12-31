// Pieces shared by the three study modes: the action strip, class summaries, equity, links out.
import { h, fill, bb, pct } from "./util.js";
import { CLASS, COMBOS, classCombos, classSize, names, read, groupName } from "./cards.js";
import { actColor, actSay as sayAct, order, SEATS } from "./model.js";
import { equity, preflop } from "./engine.js";
import { markOf, mixFill, rangeGrid } from "./grid.js";
import { TURN } from "./tree.js";
import { unit } from "./setup.js";
import { barOf, saidShare } from "./close-opens.js";

const NC = 1326;
export const TOKEN = (a) => (a.t === "r" ? (a.allin ? "a" : "r" + a.to) : a.t);
/** "12.4%" for small shares, "43%" otherwise, "<0.1%" rather than a false zero. */
export const share = (x) => (x > 0 && x < 0.001 ? "<0.1%" : pct(x, x > 0 && x < 0.0995 ? 1 : 0));

// Amounts on this screen are written in the player's own unit (table-money.js). Texts for the tutor stay in big blinds.
export const num = (x) => unit().num(x);
export const amount = (x) => unit().chips(x);
export const actLabel = (a, o) => unit().act(a, o);
export const actSay = (who, a) => unit().text(sayAct(who, a));
/** An EV: "0.35" or "$0.70", with no "-0.00". `evs` names the unit: "0.35 bb". `evIn`: what bare figures count. */
export const ev2 = (x) => (unit().money ? unit().say(Math.abs(x) < 0.005 ? 0 : x) : Math.abs(x) < 0.005 ? "0.00" : x.toFixed(2));
export const evs = (x) => (unit().money ? ev2(x) : `${ev2(x)} bb`);
export const evIn = () => (unit().money ? "dollars" : "bb");
/** A bare EV that fits a square of the chart. */
export const evShort = (x) => {
  const v = x * unit().size;
  return Math.abs(v) < 0.05 ? "0" : v.toFixed(Math.abs(v) < 9.95 ? 1 : 0);
};
export const count = (n) => `${n < 20 ? bb(Math.round(n * 10) / 10) : n.toFixed(0)} combos`;

/** A row of choices of which exactly one is on. opts: [[value, label]] */
export function seg(opts, value, onPick, label, look = "seg") {
  const el = h("div." + look, { role: "group", "aria-label": label });
  const paint = (v) => [...el.children].forEach((b, i) => {
    const on = opts[i][0] === v;
    b.setAttribute("aria-pressed", String(on));
    if (on && el.scrollWidth > el.clientWidth) el.scrollLeft = b.offsetLeft - (el.clientWidth - b.offsetWidth) / 2;
  });
  opts.forEach(([v, t]) => el.append(h("button", { type: "button", onclick: () => { paint(v); onPick(v); } }, t)));
  paint(value);
  requestAnimationFrame(() => paint(opts.find((_, i) => el.children[i].getAttribute("aria-pressed") === "true")?.[0]));
  el.set = paint;
  return el;
}

/**
 * The line so far, a column for each decision with all its options, scrolling sideways inside itself. Items:
 *   {who, stack, acts, freq, chosen, custom, pot, now, onView, onPick(i)}  a decision; `chosen` is an index, -1 when still open
 *   {wait: name, stack, hint, onView}                                      a seat still to act
 *   {board: [elements], title, sub, hint, now, onView}                     cards dealt or to be picked
 *   {end: title, sub, now, onView}
 * keep: how far the strip before this one was scrolled.
 */
export function strip(items, keep) {
  const head = (x, a, b) => [h("b", a), h("span.num", b ?? "")];
  const el = h("div.strip", { role: "group", "aria-label": "Action so far" }, items.map((x) => {
    const cls = x.now ? "now" : "";
    if (x.acts) {
      const n = x.acts.length + (x.custom ? 1 : 0);
      return h("div.st", { class: `${cls}${n > 2 ? " wide" : ""}${n === 3 ? " three" : n > 4 ? " more" : ""}`, role: "group", "aria-label": x.who },
        h("button.st-head", { type: "button", "aria-current": x.now ? "step" : undefined, "aria-label": `${x.who}, ${x.stack} behind. Look at this decision`, onclick: x.onView }, head(x, x.who, x.stack)),
        h("div.st-acts", x.acts.map((a, i) => h("button.st-act", { type: "button", "aria-pressed": String(x.chosen === i), "aria-label": `${x.who}: ${actLabel(a, { pot: x.pot })}${x.freq ? ", " + share(x.freq[i]) : ""}`, style: { "--c": actColor(a, x.acts) }, onclick: () => x.onPick(i) },
          h("i", { "data-m": markOf(a) }), h("span", actLabel(a, { pot: x.pot }).replace("Raise to", "Raise")), x.freq && h("em.num", x.freq[i] > 0 && x.freq[i] < 0.005 ? "<1%" : pct(x.freq[i])))),
          x.custom && h("div.st-act", { "aria-current": "true", style: { "--c": "var(--bet1)" } }, h("i"), h("span", x.custom.replace("Raise to", "Raise")))));
    }
    const kind = x.wait ? "wait" : x.board ? "dealt" : "end";
    // A card with one step up and down beside it: {lower, higher: a name or null, go(dir), busy: the card being worked out, or ""}
    if (x.step) {
      const by = (dir, to, t) => h("button.st-by", { type: "button", "data-by": dir, disabled: !to, "aria-label": `${t} card${to ? `, ${to}` : ""}`, title: `${t} card`, onclick: () => x.step.go(dir) }, h("span", { "aria-hidden": "true" }, dir < 0 ? "\u2212" : "+"));
      return h("div.st.dealt.by", { class: cls, role: "group", "aria-label": x.title }, h("button.st-head", { type: "button", "aria-current": x.now ? "step" : undefined, "aria-label": `${x.title}. ${x.hint || ""}`, title: x.hint, onclick: x.onView }, head(x, x.title, x.step.busy || x.sub)),
        h("div.st-step", { class: x.step.busy ? "busy" : "" }, by(-1, x.step.lower, "Lower"), h("span.cards", x.board), by(1, x.step.higher, "Higher")));
    }
    return h("button.st", { type: "button", class: `${kind} ${cls}`, "aria-current": x.now ? "step" : undefined, "aria-label": x.wait ? `${x.wait}. ${x.hint}` : x.board ? `${x.title}. ${x.hint || ""}` : `${x.end}, ${x.sub}`, title: x.hint, onclick: x.onView },
      h("span.st-head", x.wait ? head(x, x.wait, x.stack) : x.board ? head(x, x.title, x.sub) : head(x, x.end)), x.board ? h("span.cards", x.board) : h("span.st-note", x.wait ? "Go here" : x.sub));
  }));
  if (keep !== undefined) requestAnimationFrame(() => {
    const now = el.querySelector(".now");
    el.scrollLeft = keep;
    if (!now) return;
    const from = now.offsetLeft;
    if (from < el.scrollLeft + 8 || from + now.offsetWidth + 24 > el.scrollLeft + el.clientWidth) el.scrollLeft = Math.max(0, from + now.offsetWidth + 60 - el.clientWidth);
  });
  return el;
}

/** Steps taken, so that they can be taken back and made again. */
export function trail(first) {
  let all = [first];
  let at = 0;
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  return {
    push(x) {
      if (!same(x, all[at])) (all = [...all.slice(Math.max(0, at - 60), at + 1), structuredClone(x)]), (at = all.length - 1);
    },
    undo: () => (at > 0 ? structuredClone(all[--at]) : null),
    redo: () => (at < all.length - 1 ? structuredClone(all[++at]) : null),
    get back() { return at > 0; },
    get on() { return at < all.length - 1; },
  };
}

/** The options as tiles, each filled as far as it is played. ev: bb per action, or null. onPick(i) follows the action;
 *  notes: a word under each instead of an EV.
 *  onPeek(i | null) is told which one a mouse or the keyboard rests on. */
export function tiles(acts, freq, { ev, notes, pot, chosen, combos, onPick, onPeek } = {}) {
  const best = ev && Math.max(...ev);
  let at = null; // only a mouse that moves peeks: after a click the next decision's tiles come to lie under one that rests
  return h("div.tiles", acts.map((a, i) => h("button.tile", { type: "button", "data-m": markOf(a), onpointermove: onPeek && ((e) => e.pointerType === "mouse" && at !== i && onPeek((at = i))), onpointerleave: onPeek && (() => at !== null && onPeek((at = null))), class: `${chosen === i ? "chosen" : ""} ${!freq || (freq[i] < 0.03 && !freq.words) ? "rare" : ""}`, "aria-label": `${actLabel(a, { pot })}${freq && saidShare(freq, i, share) ? ", " + saidShare(freq, i, share) : ""}${ev ? `, EV ${ev2(ev[i])}` : notes?.[i] ? `, ${notes[i]}` : ""}. Follow this action`, style: { "--c": actColor(a, acts), "--f": freq ? pct(barOf(freq, i), 1) : "0%" }, onclick: () => onPick(i) },
    h("span", actLabel(a, { pot })), h("b.num", { class: freq?.words ? "asword" : "" }, freq ? saidShare(freq, i, share) : ""), (ev || combos === undefined) && h("small.num", { class: ev && combos === undefined && ev[i] >= best - 0.005 ? "top" : "" }, ev && !Number.isNaN(ev[i]) ? `EV ${ev2(ev[i])}` : notes?.[i] || "\u00a0"), combos !== undefined && h("small.num", freq ? count(combos * freq[i]) : "\u00a0"), h("i"))));
}

/** The key under a chart: every action in its colour, and one tap shows the hands of that action alone. onPick(i | null) */
/** `all: false`: one action is always chosen, there is no "All". */
export function onlyRow(acts, { pot, value = null, label = actLabel, onPick, all = true }) {
  const el = h("div.only", { role: "group", "aria-label": all ? "Show one action alone" : "The play to price" });
  const paint = (v) => {
    value = v;
    [...el.children].forEach((b, i) => b.setAttribute("aria-pressed", String((all ? (i ? i - 1 : null) : i) === v)));
  };
  const pick = (v) => (paint(v), onPick(v));
  el.append(...(all ? [h("button", { type: "button", onclick: () => pick(null) }, h("span", "All"))] : []), ...acts.map((a, i) => h("button", { type: "button", "aria-label": `${all ? "Only" : "What it costs to"} ${label(a, { pot }).toLowerCase()}`, style: { "--c": actColor(a, acts) }, onclick: () => pick(all && value === i ? null : i) },
    h("span", h("i", { "data-m": markOf(a) }), label(a, { pot }).replace("Raise to", "Raise")))));
  paint(value);
  return el;
}

/** On a short phone the tiles lie under the fold. A hand that is tapped brings its numbers up; most of the chart stays. */
export const bringUp = (el) => innerWidth <= 760 && el.querySelector(".tiles")?.scrollIntoView({ block: "nearest" });

/** A stacked bar with its shares written into it, where they fit. */
export function mixLine(freq, acts, pot) {
  return h("span.mixline", { role: "img", "aria-label": acts.map((a, i) => `${actLabel(a, { pot })} ${share(freq[i])}`).join(", ") },
    acts.map((a, i) => [a, freq[i]]).reverse().filter(([, f]) => f >= 0.004).map(([a, f]) => h("i", { "data-m": markOf(a), style: { "flex-grow": f, background: actColor(a, acts) } },
      f >= 0.13 ? `${f >= 0.3 ? { f: "Fold ", x: "Check ", c: "Call ", b: "Bet ", r: "Raise " }[a.t] : ""}${pct(f)}` : "")));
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

/** What a hand is for. Every combo belongs to exactly one family and, inside it, to one kind. */
export const FAMILIES = [["value", "Value", "good top pair or better"], ["mid", "Middling", "smaller pairs and weaker top pairs"], ["draw", "Draws", "no pair, but a draw"], ["air", "Air", "no pair, no draw"]];
export const DRAWS = [["flush draw", "Flush draw"], ["straight draw", "Open-ended draw"], ["gutshot", "Gutshot"]];
const known = new Map();
/** For every combo on a board: {family, kind, at, draws: ["flush draw", ...]}, or null when the board blocks it. */
export function handKinds(board) {
  const key = board.join();
  if (!known.has(key)) {
    known.set(key, COMBOS.map((c) => {
      if (board.includes(c[0]) || board.includes(c[1])) return null;
      const r = read(c, board);
      const draws = DRAWS.filter(([k]) => r.draws.some((y) => y.k === k)).map(([k]) => k);
      const d = DRAWS.findIndex(([k]) => k === draws[0]);
      const [family, kind, at] = r.group >= 4 ? ["value", groupName(r.group, board), -r.group] : r.group >= 2 ? ["mid", groupName(r.group, board), -r.group] : d >= 0 ? ["draw", DRAWS[d][1], d] : ["air", groupName(r.group, board), -r.group];
      return { family, kind, at, draws };
    }));
    if (known.size > 12) known.delete(known.keys().next().value);
  }
  return known.get(key);
}
/** How value, middling hands, draws and air play: [{id, name, about, share, freq, ev, eq, combos, kinds: [same shape]}] */
export function families({ reach, board, node, eq }) {
  const make = (id, name, at) => ({ id, name, at, n: 0, known: 0, evs: 0, e: 0, en: 0, sums: node ? node.acts.map(() => 0) : null, combos: new Set(), sub: new Map() });
  const all = FAMILIES.map(([id, name, about]) => ({ ...make(id, name), about }));
  let tot = 0;
  const kinds = handKinds(board);
  for (let c = 0; c < NC; c++) {
    const w = reach[c];
    if (!w || !kinds[c]) continue;
    tot += w;
    const { family: id, kind: name, at } = kinds[c];
    const f = all.find((x) => x.id === id);
    if (!f.sub.has(name)) f.sub.set(name, make(`${id}.${name}`, name, at));
    const q = node?.at(c);
    const x = eq?.get(c);
    for (const g of [f, f.sub.get(name)]) {
      g.n += w;
      g.combos.add(c);
      if (x !== undefined) (g.e += w * x), (g.en += w);
      if (!q) continue;
      g.known += w;
      q.freq.forEach((y, i) => ((g.sums[i] += w * y), (g.evs += w * y * q.ev[i])));
    }
  }
  const done = (l) => l.filter((g) => g.n / (tot || 1) > 0.0005).map(({ sub, sums, evs, ...g }) => ({ ...g, share: g.n / tot, freq: g.known ? sums.map((x) => x / g.known) : null, ev: g.known ? evs / g.known : null, eq: g.en ? g.e / g.en : null, kinds: sub.size ? done([...sub.values()].sort((a, b) => a.at - b.at)) : [] }));
  return done(all);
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

/** "BTN vs CO open": who is to act before the flop, and against what. */
const BET = ["", "open", "3-bet", "4-bet", "5-bet"];
export function spotName(line, n) {
  const { last, raises, queue } = readLine(line, n);
  const names = SEATS[n];
  const who = names[queue[0]];
  if (queue[0] === undefined) return "End of the preflop round";
  // A raise over a limp opens nothing, and the limper's raise is no 3-bet.
  const up = line.findIndex((t) => /^[ra]/i.test(t));
  const bet = up > 0 && line.slice(0, up).includes("c") ? ["", "raise", "re-raise", "third raise"] : BET;
  // Who called the raise on the way: against two players it is another spot than against the raiser alone.
  const callers = raises === 1 && line.length < n ? line.flatMap((t, i) => (i > up && t === "c" ? [names[(i + 2) % n]] : [])) : [];
  if (raises) return `${who} vs ${names[last]} ${bet[raises] || "raise"}${callers.length ? `, ${callers.join(" and ")} call` : ""}`;
  return line.some((t) => t === "c") ? `${who} vs a limp` : n === 2 ? `${who} first in` : who === "BB" ? "BB" : `${who} first in`;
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

/** What the engine takes by itself on a flop, by how many pots are left behind: small enough to solve in a minute. */
export const flopSizes = (pot, stacks) => {
  const deep = Math.min(...stacks) / pot;
  return deep > 6 ? { flop: [0.33, 0.75], flopRaise: [0.75], turn: [0.75], river: [0.75] } : deep > 2 ? { flop: [0.33, 0.75], flopRaise: [0.6], turn: [0.5], river: [0.75] } : { flop: [0.25, 0.5], flopRaise: [], turn: [0.5], river: [0.5] };
};
/** Every size the engine uses when it is not told, by street (1 to 3), under the engine's names. */
export function sizesFor(street, pot, stacks) {
  if (street === 1) {
    const f = flopSizes(pot, stacks);
    return { flopBet: f.flop, flopRaise: f.flopRaise, turnBet: f.turn, turnRaise: [], riverBet: f.river, riverRaise: [] };
  }
  return street === 2 ? { ...TURN, turnRaise: [0.75], riverRaise: [0.75] } : { riverBet: [0.33, 0.75, 1.3], riverRaise: [0.75] };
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
export function postSpec(v, names, pot, players = 6) {
  const kind = { raised: "raised", "3-bet": "3bet", "4-bet": "4bet", limped: "limped" }[pot.toLowerCase().split(" ")[0]];
  if (!kind || !names.every((n) => SEATS[players].includes(n))) return null;
  const street = ["flop", "turn", "river"][v.street - 1];
  const facing = v.toCall > 0 ? (v.bets[v.player] > 0 ? "raise" : "bet") : "check";
  const [hero, villain] = [names[v.player], names[1 - v.player]];
  return { name: `${hero} vs ${villain}, ${pot}, ${{ bet: `${street} against a bet`, raise: `${street} against a raise`, check: `${street}, no bet yet` }[facing]}`, street, ...(players !== 6 && { seats: players }), hero: [hero], villain: [villain], pot: kind, facing };
}

const NS = "http://www.w3.org/2000/svg";
export const svgEl = (tag, at, text) => {
  const e = document.createElementNS(NS, tag);
  for (const k in at) e.setAttribute(k, at[k]);
  if (text !== undefined) e.textContent = text;
  return e;
};

/** A solve under way, over the place where its chart will stand, so that nothing moves when the answer comes. */
export function covered(panel) {
  const empty = rangeGrid({ cells: () => null, tips: false });
  empty.inert = true;
  empty.setAttribute("aria-hidden", "true");
  return h("div.board13.wait", empty, panel);
}
/** The same for the action tiles, with a word on how long it takes. */
export const tilesToCome = (note) => h("div.stackv", h("p.soft.small", note), h("div.tiles.to-come", { "aria-hidden": "true" }, h("i"), h("i"), h("i")));

/** A solve under way: how far off it still is, falling towards the goal. update({exploit, target, ms} | {lean}) */
export function progressPanel(title, note, onStop) {
  const [W, H, B] = [320, 110, 18];
  const big = h("b.num", "\u2013");
  const text = h("p.soft.num", note || "Starting the solver");
  const path = svgEl("polyline", { class: "ln" });
  const dot = svgEl("circle", { r: 4, visibility: "hidden" });
  const goal = svgEl("text", { x: W, y: H - 3, "text-anchor": "end" });
  const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}`, "aria-hidden": "true" });
  svg.append(svgEl("line", { class: "goal", x1: 0, x2: W, y1: H - B, y2: H - B }), goal, path, dot);
  const el = h("div.solving.fresh", h("h2", { role: "status" }, title), h("p.off", big, h("span", "of the pot away from perfect play")), svg, text, onStop && h("button.btn", { type: "button", onclick: onStop }, "Stop"));
  const seen = [];
  let said = -9;
  el.update = (p) => {
    if (p.lean) return (text.textContent = "Now adjusting to this opponent");
    if (!p.ms) return;
    seen.push(p);
    el.classList.remove("fresh");
    const s = Math.floor(p.ms / 1000);
    big.textContent = pct(p.exploit, p.exploit < 0.0995 ? 2 : 0);
    goal.textContent = `Goal ${pct(p.target, 2)}`;
    // Error falls roughly geometrically, so height is its logarithm.
    const top = Math.log(Math.max(seen[0].exploit, p.target * 2) / p.target);
    const at = (q) => [(q.ms / Math.max(p.ms, 1500)) * (W - 60), 6 + (1 - Math.max(0, Math.log(q.exploit / p.target)) / top) * (H - B - 6)];
    path.setAttribute("points", seen.map((q) => at(q).map((v) => v.toFixed(1)).join()).join(" "));
    const [x, y] = at(p);
    for (const [k, v] of [["cx", x], ["cy", y], ["visibility", "visible"]]) dot.setAttribute(k, v);
    if (s !== said) text.textContent = `${(said = s)} s so far. It stops at the goal${p.patient ? "" : ", or when its time is up"}.`;
  };
  return el;
}

export const plain = (e) => {
  const m = String(e?.message || e);
  if (/would need/.test(m)) return `These ranges are too wide to solve here (${m.match(/\d+ MB/)?.[0]} of memory). Tighten one range, use fewer bet sizes, or start from the river.`;
  if (/empty/.test(m)) return "One of the ranges has no hands left on this board.";
  // Sentences are meant for the player; anything else is the engine's own language ("unreachable executed").
  return /^[A-Z].*[.!?]$/s.test(m) ? m : "The solver stopped working on this spot. Go back a step and try again, or use fewer bet sizes.";
};
export { fill, bb };

/** A dialog with a title and a way to close it. */
export function sheet(title, ...kids) {
  const dlg = h("dialog.sheet.slim", { "aria-label": title }, h("div.spot-head", h("h2", title), h("button.btn.quiet.small", { type: "button", onclick: () => dlg.close() }, "Close")), kids);
  dlg.addEventListener("close", () => dlg.remove());
  dlg.addEventListener("click", (e) => e.target === dlg && dlg.close());
  document.body.append(dlg);
  dlg.showModal();
  return dlg;
}

export { FACETS, fitsFacets } from "./flop-kinds.js";
