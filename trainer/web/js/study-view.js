// Ways to look at one decision after the flop: views of the chart, filters that combine, and a hand's own numbers.
import { h, fill, bb, pct } from "./util.js";
import { COMBOS, SUITS, className, rank, suit } from "./cards.js";
import { actLabel } from "./model.js";
import { mixFill } from "./grid.js";
import { DRAWS, FAMILIES, classes, count, ev2, handKinds, mixLine, shade, share } from "./study-kit.js";

const NC = COMBOS.length;
const SUIT_NAMES = { s: ["Spades", "♠"], h: ["Hearts", "♥"], d: ["Diamonds", "♦"], c: ["Clubs", "♣"] };

/** What the chart can show. `who`: only for the player to act; `before`: only when there is no bet to answer. */
export const VIEWS = [["mix", "Strategy", "who"], ["mixev", "Strategy + EV", "who"], ["ev", "EV", "who"], ["eq", "Equity"], ["eqr", "Equity realised", "who", "before"], ["weight", "Range"]];
/** The views that make sense here. Equity realised is EV over equity times pot, which says nothing once there is a price to pay. */
export const viewsFor = (v, acting) => VIEWS.filter(([k, , who, before]) => (acting || !who) && (!before || v.toCall === 0) && !(v.unpriced && /ev|eqr/.test(k)));

/* ---------- filters ---------- */

export const noFilter = () => ({ kinds: [], draws: [], hi: [], lo: [], act: null, ev: null });
export const filtered = (f) => f.kinds.length + f.draws.length + f.hi.length + f.lo.length + (f.act ? 1 : 0) + (f.ev ? 1 : 0);
/** Which combos match every part of a filter: (combo) -> boolean. Choices within a part add up. */
export function matcher(f, v, node) {
  const kinds = handKinds(v.board);
  return (c) => {
    const k = kinds[c];
    if (!k) return false;
    if (f.kinds.length && !f.kinds.some((x) => x === k.family || x === `${k.family}.${k.kind}`)) return false;
    if (f.draws.length && !f.draws.some((d) => (d === "none" ? !k.draws.length : k.draws.includes(d)))) return false;
    if (f.hi.length || f.lo.length) {
      const [a, b] = [...COMBOS[c]].sort((x, y) => rank(y) - rank(x) || suit(y) - suit(x)).map((x) => SUITS[suit(x)]);
      const fits = (x, y) => (!f.hi.length || f.hi.includes(x)) && (!f.lo.length || f.lo.includes(y));
      // The two cards of a pair rank the same, so either may be the first.
      if (!fits(a, b) && !(rank(COMBOS[c][0]) === rank(COMBOS[c][1]) && fits(b, a))) return false;
    }
    if (!f.act && !f.ev) return true;
    const q = node?.at(c);
    if (!q) return false;
    if (f.act && !(q.freq[f.act.i] >= f.act.min - 1e-6)) return false;
    if (f.ev) {
      const ev = q.freq.reduce((t, x, i) => t + x * q.ev[i], 0);
      if ((f.ev[0] !== null && ev < f.ev[0]) || (f.ev[1] !== null && ev > f.ev[1])) return false;
    }
    return true;
  };
}

/** Totals over some combos, each counted as often as it is dealt against the other range.
 *  freq per action, evs: value of each action, taken: value of each action over the hands that take it. */
export function totals(v, reach, combos) {
  const foe = v.reach[1 - v.player];
  const by = new Float64Array(52);
  let all = 0;
  foe.forEach((x, c) => x && ((all += x), (by[COMBOS[c][0]] += x), (by[COMBOS[c][1]] += x)));
  const zero = () => v.acts.map(() => 0);
  const [freq, evs, taken, took] = [zero(), zero(), zero(), zero()];
  let n = 0;
  let deals = 0;
  let ev = 0;
  for (const c of combos) {
    const q = v.at(c);
    const w = reach[c];
    if (!q || !w) continue;
    const d = w * (all - by[COMBOS[c][0]] - by[COMBOS[c][1]] + foe[c]);
    n += w;
    deals += d;
    q.freq.forEach((f, i) => {
      freq[i] += w * f;
      evs[i] += d * q.ev[i];
      taken[i] += d * f * q.ev[i];
      took[i] += d * f;
      ev += d * f * q.ev[i];
    });
  }
  return n && deals ? { n, freq: freq.map((x) => x / n), evs: evs.map((x) => x / deals), taken: taken.map((x, i) => (took[i] > 1e-9 ? x / took[i] : NaN)), ev: ev / deals } : null;
}
export const everyCombo = Array.from({ length: NC }, (_, c) => c);

/** The settings of a filter as buttons. change(filter) is told of every new one. */
export function filterPanel(f, { v, acting, span, change }) {
  const kinds = handKinds(v.board);
  const reach = v.reach[acting ? v.player : 1 - v.player];
  const there = new Map();
  const draws = new Set();
  kinds.forEach((k, c) => {
    if (!k || !reach[c]) return;
    if (!there.has(k.family)) there.set(k.family, new Map());
    there.get(k.family).set(k.kind, k.at);
    k.draws.forEach((d) => draws.add(d));
  });
  const flip = (part, x) => change({ ...f, [part]: f[part].includes(x) ? f[part].filter((y) => y !== x) : [...f[part], x] });
  const chip = (part, x, ...text) => h("button.chip-btn", { type: "button", "aria-pressed": String(f[part].includes(x)), onclick: () => flip(part, x) }, text);
  const group = (title, ...kids) => h("div.fl", h("h4", title), h("div.wrap", { role: "group", "aria-label": title }, kids));
  const suits = (part, label) => h("div.suitset", { role: "group", "aria-label": label }, h("span.soft", label), ["s", "h", "d", "c"].map((s) => h("button", { type: "button", class: "c-" + s, "aria-label": `${label}: ${SUIT_NAMES[s][0]}`, "aria-pressed": String(f[part].includes(s)), onclick: () => flip(part, s) }, SUIT_NAMES[s][1])));
  const parts = [
    group("Made hand", FAMILIES.filter(([id]) => id !== "draw" && id !== "air").flatMap(([id]) => [...(there.get(id) || [])].sort((a, b) => a[1] - b[1]).map(([name]) => chip("kinds", `${id}.${name}`, name))),
      there.has("draw") && chip("kinds", "draw", "Draws without a pair"), [...(there.get("air") || [])].sort((a, b) => a[1] - b[1]).map(([name]) => chip("kinds", `air.${name}`, name))),
    v.street < 3 && draws.size > 0 && group("Draw", DRAWS.filter(([k]) => draws.has(k)).map(([k, t]) => chip("draws", k, t)), chip("draws", "none", "No draw")),
    h("div.fl", h("h4", "Suits"), suits("hi", "Higher card"), suits("lo", "Lower card"))];
  if (acting) {
    const act = h("select", { "aria-label": "Action taken" }, h("option", { value: "" }, "Any action"), v.acts.map((a, i) => h("option", { value: String(i), selected: f.act?.i === i }, `${actLabel(a, { pot: v.pot })}, at least`)));
    const min = h("select", { "aria-label": "How often at least" }, [1, 25, 50, 75, 95].map((x) => h("option", { value: String(x), selected: Math.round((f.act?.min ?? 0.5) * 100) === x }, `${x}% of the time`)));
    const send = () => change({ ...f, act: act.value === "" ? null : { i: +act.value, min: min.value / 100 } });
    act.addEventListener("change", send);
    min.addEventListener("change", send);
    parts.push(h("div.fl", h("h4", "Action"), h("div.pairup", act, min)));
    if (!v.unpriced) {
      const box = (i, label) => {
        const e = h("input", { type: "number", inputmode: "decimal", step: "0.5", placeholder: span[i].toFixed(1), value: f.ev?.[i] ?? "", "aria-label": label });
        e.addEventListener("change", () => {
          const to = [...(f.ev || [null, null])];
          to[i] = e.value === "" ? null : parseFloat(e.value);
          change({ ...f, ev: to.every((x) => x === null) ? null : to });
        });
        return e;
      };
      parts.push(h("div.fl", h("h4", "EV in bb"), h("div.pairup", box(0, "EV at least"), h("span", "to"), box(1, "EV at most"))));
    }
  }
  return h("div.filters", parts, h("button.btn", { type: "button", disabled: !filtered(f), onclick: () => change(noFilter()) }, "Clear the filter"));
}

/** What is filtered, each part with a button that takes it away. */
export function filterChips(f, v, change) {
  if (!filtered(f)) return null;
  const off = (label, next) => h("button.fchip", { type: "button", "aria-label": `Remove ${label}`, onclick: () => change({ ...f, ...next }) }, label, h("span", { "aria-hidden": "true" }, "×"));
  const family = (x) => (x.includes(".") ? x.split(".")[1] : FAMILIES.find(([id]) => id === x)[1]);
  return h("div.fchips", { role: "group", "aria-label": "Filter in use" },
    f.kinds.map((x) => off(family(x), { kinds: f.kinds.filter((y) => y !== x) })),
    f.draws.map((x) => off(x === "none" ? "No draw" : DRAWS.find(([k]) => k === x)[1], { draws: f.draws.filter((y) => y !== x) })),
    [["hi", "Higher"], ["lo", "Lower"]].map(([p, t]) => f[p].length > 0 && off(`${t} card ${f[p].map((s) => SUIT_NAMES[s][1]).join("")}`, { [p]: [] })),
    f.act && v.acts?.[f.act.i] && off(`${actLabel(v.acts[f.act.i], { pot: v.pot })} ${pct(f.act.min)}+`, { act: null }),
    f.ev && off(`EV ${f.ev[0] ?? "any"} to ${f.ev[1] ?? "any"}`, { ev: null }),
    h("button.fchip.all", { type: "button", onclick: () => change(noFilter()) }, "Clear"));
}

/* ---------- the chart ---------- */

/** Everything the chart of player p shows under a view and a filter: {cells, cls, reach, span, top, match}. */
export function chart(v, p, { lens, filter, eq }) {
  const acting = p === v.player;
  const node = acting ? v : null;
  const on = filtered(filter) > 0;
  const fits = on ? matcher(filter, v, node) : () => true;
  const reach = on ? v.reach[p].map((x, c) => (x && fits(c) ? x : 0)) : v.reach[p];
  const all = classes({ reach: v.reach[p], board: v.board, node, eq: eq?.by[p] });
  const cls = on ? classes({ reach, board: v.board, node, eq: eq?.by[p] }) : all;
  const evs = all.filter((x) => x && x.ev !== null).map((x) => x.ev);
  const span = [Math.min(...evs), Math.max(...evs)];
  const top = Math.max(...all.map((x) => x?.weight || 0));
  const real = (x) => (x.eq > 0.1 && x.ev !== null ? x.ev / (x.eq * v.pot) : null);
  const cells = (k) => {
    const y = cls[k];
    const x = y || all[k];
    if (!x || all[k].weight / top < 0.01) return null;
    const out = { weight: Math.min(1, x.weight / top), dim: !y, fill: shade(0.1) };
    if (lens === "mix" || lens === "mixev") {
      if (x.freq) out.fill = mixFill(x.freq, v.acts);
      if (lens === "mixev" && x.ev !== null) out.note = short(x.ev);
      out.title = x.freq ? v.acts.map((a, i) => `${actLabel(a, { pot: v.pot })} ${share(x.freq[i])}`).join(", ") + (lens === "mixev" ? `, EV ${ev2(x.ev)}` : "") : "not solved";
    } else if (lens === "ev") {
      if (x.ev !== null) (out.fill = shade((x.ev - span[0]) / (span[1] - span[0] || 1))), (out.note = short(x.ev)), (out.title = `EV ${x.ev.toFixed(2)} bb`);
    } else if (lens === "eq") {
      if (x.eq !== null) (out.fill = shade(x.eq)), (out.note = Math.round(x.eq * 100)), (out.title = `Equity ${pct(x.eq, 1)}`);
    } else if (lens === "eqr") {
      const r = real(x);
      if (r !== null) (out.fill = shade(r / 2)), (out.note = Math.round(r * 100)), (out.title = `Wins ${pct(r)} of its fair share (equity times the pot)`);
    } else (out.fill = shade(0.75)), (out.title = `${pct(x.weight)} in range`);
    return out;
  };
  return { cells, cls, all, reach, span, top, on, real };
}
const short = (x) => x.toFixed(Math.abs(x) < 9.95 ? 1 : 0).replace("-0.0", "0.0");

/** What a view means, in a line. */
export const viewSays = (lens, c, name) => ({ ev: `Brighter is worth more, from ${bb(c.span[0])} to ${bb(c.span[1])} bb.`, mixev: "The figure is the hand's EV in bb.", eq: "Equity in percent against the other range.",
  eqr: "How much of its fair share of the pot a hand really wins. 100 is exactly its equity; below, it is often pushed off the hand; above, it wins extra from later bets.", weight: `How much of each hand ${name} still has.` }[lens] || "")
  + (c.top < 0.5 ? ` Heights are relative to the most common hand, here ${share(c.top)} of the time.` : "");

/** A hand's numbers next to the pointer. Returns {show(k, cell), hide()}. */
export function hoverCard(host, tell) {
  const el = h("div.hover", { hidden: true });
  host.append(el);
  return {
    hide: () => (el.hidden = true),
    show(k, cell) {
      const kids = tell(k);
      if (!kids) return (el.hidden = true);
      fill(el, kids);
      el.hidden = false;
      const [c, r] = [cell.getBoundingClientRect(), host.getBoundingClientRect()];
      const right = c.right - r.left + 10;
      el.style.left = `${right + el.offsetWidth > r.width ? c.left - r.left - el.offsetWidth - 10 : right}px`;
      el.style.top = `${Math.max(0, Math.min(c.top - r.top - 20, r.height - el.offsetHeight))}px`;
    },
  };
}
export function handSays(v, c, k, acting) {
  const x = c.cls[k] || c.all[k];
  if (!x) return null;
  return [h("div.hv-top", h("b", className(k)), h("span.num", count(x.n))),
    acting && x.freq && v.acts.map((a, i) => h("div.hv-row.num", { class: x.freq[i] < 0.005 ? "soft" : "" }, h("span", actLabel(a, { pot: v.pot })), h("b", share(x.freq[i])))),
    acting && x.freq && mixLine(x.freq, v.acts, v.pot),
    h("div.hv-facts.num", [acting && x.ev !== null && !v.unpriced && ["EV", ev2(x.ev)], x.eq !== null && ["Equity", pct(x.eq)], acting && !v.unpriced && v.toCall === 0 && x.eq !== null && c.real(x) !== null && ["Realised", pct(c.real(x))]].filter(Boolean).map(([t, y]) => h("span", t + " ", h("b", y))))];
}
