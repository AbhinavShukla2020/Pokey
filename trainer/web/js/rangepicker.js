// Ranges as text and as a paintable chart. A range is a Float32Array of 1326 weights, 0 to 1.
import { h, pct, clamp } from "./util.js";
import { COMBOS, RANKS, className, combo, name, parse } from "./cards.js";
import { rangeGrid } from "./grid.js";
import { preflop } from "./engine.js";
import { classes, members, resolve, seg, shade, spread } from "./study-kit.js";

const NC = 1326;
const PAIR = 0, SUITED = 1, OFF = 2, BOTH = 3;
const classAt = (hi, lo, kind) => (kind === PAIR ? [hi * 14] : kind === SUITED ? [hi * 13 + lo] : kind === OFF ? [lo * 13 + hi] : [hi * 13 + lo, lo * 13 + hi]);

function hand(s) {
  const m = /^([2-9TJQKA])([2-9TJQKA])([so]?)$/i.exec(s);
  if (!m) return null;
  const [x, y] = [m[1], m[2]].map((r) => RANKS.indexOf(r.toUpperCase()));
  if (x === y) return m[3] ? null : [x, x, PAIR];
  return [Math.max(x, y), Math.min(x, y), !m[3] ? BOTH : m[3].toLowerCase() === "s" ? SUITED : OFF];
}

function classList(t) {
  const out = [];
  const add = (hi, lo, k) => out.push(...classAt(hi, lo, k));
  if (t.endsWith("+")) {
    const a = hand(t.slice(0, -1));
    if (!a) return null;
    if (a[2] === PAIR) for (let r = a[0]; r < 13; r++) add(r, r, PAIR);
    else for (let r = a[1]; r < a[0]; r++) add(a[0], r, a[2]);
    return out;
  }
  if (t.includes("-")) {
    const [a, b] = t.split("-").map(hand);
    if (!a || !b || a[2] !== b[2]) return null;
    const lo = Math.min(a[1], b[1]);
    const hi = Math.max(a[1], b[1]);
    if (a[2] === PAIR) for (let r = lo; r <= hi; r++) add(r, r, PAIR);
    else if (a[0] === b[0]) for (let r = lo; r <= hi; r++) add(a[0], r, a[2]);
    else if (a[0] - a[1] === b[0] - b[1]) for (let r = lo; r <= hi; r++) add(r + a[0] - a[1], r, a[2]);
    else return null;
    return out;
  }
  const a = hand(t);
  return a && classAt(...a);
}

/** "22+, A5s-A2s, KQo:0.5, AhKh" to {range} or {error}. The same rules as the engine's own reader. */
export function parseRange(text) {
  const out = new Float32Array(NC);
  for (const tok of text.split(/[,;\n]+/).map((t) => t.trim().replace(/\s+/g, "")).filter(Boolean)) {
    const [body, wt, more] = tok.split(":");
    const w = wt === undefined ? 1 : /%$/.test(wt) ? parseFloat(wt) / 100 : Number(wt);
    if (more !== undefined || !(w >= 0 && w <= 1)) return { error: `The weight in "${tok}" must be between 0 and 1.` };
    if (/^random$/i.test(body)) {
      out.fill(w);
      continue;
    }
    const cs = /^([2-9TJQKA][cdhs]){2}$/i.test(body) && parse(body);
    if (cs) {
      out[combo(cs[0], cs[1])] = w;
      continue;
    }
    const l = classList(body);
    if (!l) return { error: `"${tok.slice(0, 20)}" is not a hand or range.` };
    for (const k of l) for (const c of members(k)) out[c] = w;
  }
  return { range: out };
}

const num = (w) => (w >= 0.995 ? "" : ":" + (Math.round(w * 100) / 100).toString());
/** Shortest usual spelling of a range given as 169 class weights or 1326 combo weights. */
export function rangeText(r) {
  const loose = [];
  let w;
  if (r.length === 169) w = Array.from(r);
  else {
    w = Array(169).fill(0);
    for (let k = 0; k < 169; k++) {
      const cs = members(k);
      const v = cs.map((c) => r[c]);
      if (Math.max(...v) - Math.min(...v) < 0.005) w[k] = v[0];
      else cs.forEach((c) => r[c] >= 0.005 && loose.push(name(COMBOS[c][1]) + name(COMBOS[c][0]) + num(r[c])));
    }
  }
  const key = w.map((x) => (x < 0.005 ? "" : num(x) || ":1"));
  const out = [];
  const runs = (list, plus) => {
    // list: classes from strongest to weakest; plus: whether a run from the top may be written "X+".
    for (let i = 0; i < list.length; ) {
      const v = key[list[i]];
      let j = i;
      while (j + 1 < list.length && key[list[j + 1]] === v) j++;
      if (v) {
        const [a, b] = [className(list[i]), className(list[j])];
        out.push((i === j ? a : i === 0 && plus ? b + "+" : `${a}-${b}`) + (v === ":1" ? "" : v));
      }
      i = j + 1;
    }
  };
  runs(Array.from({ length: 13 }, (_, i) => (12 - i) * 14), true);
  for (let hi = 12; hi > 0; hi--) runs(Array.from({ length: hi }, (_, i) => hi * 13 + hi - 1 - i), true);
  for (let hi = 12; hi > 0; hi--) runs(Array.from({ length: hi }, (_, i) => (hi - 1 - i) * 13 + hi), true);
  return [...out, ...loose].join(", ");
}

/** Preflop ranges worth starting from: [group, [[label, line pattern, seat]]] for 6-max at 100 bb. */
export const PRESETS = [
  ["Opening", [["UTG open", "R", 2], ["HJ open", "f R", 3], ["CO open", "f f R", 4], ["BTN open", "f f f R", 5], ["SB open", "f f f f R", 0]]],
  ["Calling an open", [["BB calls BTN", "f f f R f c", 1], ["BB calls CO", "f f R f f c", 1], ["BB calls UTG", "R f f f f c", 1], ["BB calls SB", "f f f f R c", 1], ["BTN calls CO", "f f R c", 5]]],
  ["3-betting", [["BB 3-bets BTN", "f f f R f R", 1], ["SB 3-bets BTN", "f f f R R", 0], ["BTN 3-bets CO", "f f R R", 5], ["BB 3-bets CO", "f f R f f R", 1]]],
  ["Calling a 3-bet", [["BTN calls BB 3-bet", "f f f R f R c", 5], ["BTN calls SB 3-bet", "f f f R R f c", 5], ["CO calls BTN 3-bet", "f f R R f f c", 4]]],
];
/** Preflop lines where exactly two players see the flop. */
export const MATCHUPS = [
  ["BTN vs BB, raised pot", "f f f R f c"], ["CO vs BB, raised pot", "f f R f f c"], ["UTG vs BB, raised pot", "R f f f f c"], ["SB vs BB, raised pot", "f f f f R c"],
  ["SB vs BB, limped pot", "f f f f c x"], ["BTN vs BB, 3-bet pot", "f f f R f R c"], ["BTN vs SB, 3-bet pot", "f f f R R f c"], ["CO vs BTN, 3-bet pot", "f f R R f f c"], ["BTN vs BB, 4-bet pot", "f f f R f R R c"],
];
export async function presetLine(pattern) {
  const line = await resolve(pattern.split(" "), { players: 6, stack: 100 });
  return preflop(line, { players: 6, stack: 100 });
}

/** A small chart of a range, for summaries. */
export function rangePreview(range) {
  const k = classes({ reach: range, board: [] });
  const el = h("span.mini13", { "aria-hidden": "true" });
  for (let r = 0; r < 13; r++) for (let c = 0; c < 13; c++) {
    const x = k[(12 - r) * 13 + 12 - c];
    el.append(h("i", { style: { opacity: x ? 0.15 + 0.85 * x.weight : 0 } }));
  }
  return el;
}

/**
 * Edit a range in a dialog: paint with a weight brush, type, or start from a preflop range.
 * Resolves to the new Float32Array(1326), or null when cancelled.
 */
export function editRange({ range, title }) {
  return new Promise((done) => {
    let cur = Float32Array.from(range);
    let brush = 1;
    let out = null;
    const avg = () => classes({ reach: cur, board: [] });
    let k = avg();
    const grid = rangeGrid({ cells: (c) => (k[c] ? { fill: shade(0.75), weight: k[c].weight, title: pct(k[c].weight) } : null), label: title });
    const text = h("textarea", { rows: 3, spellcheck: "false", autocapitalize: "off", "aria-label": "Range as text" });
    const note = h("p.small", { role: "status" });
    const count = () => {
      const n = cur.reduce((a, b) => a + b, 0);
      note.className = "small soft num";
      note.textContent = `${n.toFixed(0)} combos, ${pct(n / NC, 1)} of all hands`;
    };
    const drawn = (write = true) => {
      k = avg();
      grid.paint();
      if (write) text.value = rangeText(cur);
      count();
    };
    const load = (r, write) => {
      cur = Float32Array.from(r);
      drawn(write);
    };
    text.addEventListener("input", () => {
      const p = parseRange(text.value);
      if (p.error) {
        note.className = "small bad";
        note.textContent = p.error;
      } else load(p.range, false);
    });
    // Painting: the first hand touched decides whether this stroke draws or rubs out.
    let stroke = null;
    const put = (c) => {
      if (stroke.seen.has(c)) return;
      stroke.seen.add(c);
      members(c).forEach((i) => (cur[i] = stroke.w));
      k = avg();
      grid.paint();
      count();
    };
    const start = (c) => (stroke = { seen: new Set(), w: k[c] && Math.abs(k[c].weight - brush) < 0.01 ? 0 : brush });
    const at = (e) => document.elementFromPoint(e.clientX, e.clientY)?.closest?.(".grid13 button")?.dataset.k;
    const end = () => {
      if (stroke) text.value = rangeText(cur);
      stroke = null;
    };
    grid.classList.add("paint");
    grid.addEventListener("pointerdown", (e) => {
      const c = at(e);
      if (c === undefined || e.button) return;
      e.preventDefault();
      grid.setPointerCapture(e.pointerId);
      start(+c);
      put(+c);
    });
    grid.addEventListener("pointermove", (e) => {
      const c = stroke && at(e);
      if (c) put(+c);
    });
    grid.addEventListener("pointerup", end);
    grid.addEventListener("pointercancel", end);
    grid.addEventListener("click", (e) => {
      const b = e.target.closest("button");
      if (e.detail || !b) return; // the pointer has already painted
      start(+b.dataset.k);
      put(+b.dataset.k);
      end();
    });
    const slider = h("input", { type: "range", min: 0, max: 100, step: 5, value: "100", "aria-label": "Brush weight" });
    const val = h("b.num", "100%");
    const setBrush = (w) => {
      brush = clamp(w, 0, 1);
      slider.value = String(Math.round(brush * 100));
      val.textContent = pct(brush);
    };
    slider.addEventListener("input", () => setBrush(slider.value / 100));
    const from = h("select", { "aria-label": "Start from a preflop range" }, h("option", { value: "" }, "Start from a preflop range"),
      PRESETS.map(([g, l], i) => h("optgroup", { label: g }, l.map(([t], j) => h("option", { value: `${i}.${j}` }, t)))));
    from.addEventListener("change", async () => {
      if (!from.value) return;
      const [i, j] = from.value.split(".");
      const [, line, seat] = PRESETS[i][1][j];
      from.value = "";
      const pf = await presetLine(line);
      load(spread(pf.seats[seat].reach.map((x) => (x < 0.02 ? 0 : x))));
    });
    const dlg = h("dialog.sheet", { "aria-label": title },
      h("div.spot-head", h("h2", title), h("button.btn.small", { type: "button", onclick: () => load(new Float32Array(NC)) }, "Clear")),
      h("div.sheet-cols",
        grid,
        h("div.stackv",
          h("div.brush", h("span", "Brush"), slider, val),
          seg([[1, "100%"], [0.75, "75%"], [0.5, "50%"], [0.25, "25%"], [0, "Erase"]], null, setBrush, "Brush weight"),
          from, text, note)),
      h("div.sheet-foot", h("button.btn", { type: "button", onclick: () => dlg.close() }, "Cancel"), h("button.btn.main", { type: "button", onclick: () => ((out = cur), dlg.close()) }, "Use this range")));
    dlg.addEventListener("close", () => {
      dlg.remove();
      done(out);
    });
    dlg.addEventListener("click", (e) => e.target === dlg && dlg.close());
    document.body.append(dlg);
    drawn();
    dlg.showModal();
  });
}
