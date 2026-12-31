// Ways to look at one decision after the flop: views of the chart, filters that combine, and a hand's own numbers.
import { h, fill, pct, sum } from "./util.js";
import { COMBOS, SUITS, className, parse, pretty, rank, suit } from "./cards.js";

import { mixFill } from "./grid.js";
import { costCell } from "./study-cost.js";
import { cardsCell } from "./study-blockers.js";
import { cardsText, holder, holdsOf, rankWord } from "./study-parts.js";
import { actLabel, amount, classes, count, DRAWS, ev2, evIn, evs, evShort, families, FAMILIES, handKinds, members, mixLine, num, shade, share } from "./study-kit.js";

const NC = COMBOS.length;
const SUIT_NAMES = { s: ["Spades", "♠"], h: ["Hearts", "♥"], d: ["Diamonds", "♦"], c: ["Clubs", "♣"] };

/** What the chart can show. `who`: only for the player to act; `before`: only when there is no bet to answer. */
export const VIEWS = [["mix", "Strategy", "who"], ["mixev", "Strategy + EV", "who"], ["ev", "EV", "who"], ["eq", "Equity"], ["eqr", "Equity realised", "who", "before"], ["weight", "Range"]];
/** The views that make sense here. Equity realised is EV over equity times pot, which says nothing once there is a price to pay. */
export const viewsFor = (v, acting) => VIEWS.filter(([k, , who, before]) => (acting || !who) && (!before || v.toCall === 0) && !(v.unpriced && /ev|eqr/.test(k)));

/* ---------- filters ---------- */

export const noFilter = () => ({ kinds: [], draws: [], hi: [], lo: [], holds: [], act: null, ev: null, eq: null });
export const filtered = (f) => f.kinds.length + f.draws.length + f.hi.length + f.lo.length + (f.holds?.length || 0) + (f.act ? 1 : 0) + (f.ev ? 1 : 0) + (f.eq ? 1 : 0);
/** Which combos match every part of a filter: (combo) -> boolean. Choices within a part add up. eq: Map(combo -> equity), once it is known. */
export function matcher(f, v, node, eq) {
  const kinds = handKinds(v.board);
  const holds = f.holds?.length ? holder(f.holds, v.board) : null; // a spot kept from before has no such part
  return (c) => {
    const k = kinds[c];
    if (!k) return false;
    if (f.kinds.length && !f.kinds.some((x) => x === k.family || x === `${k.family}.${k.kind}`)) return false;
    if (f.draws.length && !f.draws.some((d) => (d === "none" ? !k.draws.length : k.draws.includes(d)))) return false;
    if (holds && !holds(c)) return false;
    if (f.hi.length || f.lo.length) {
      const [a, b] = [...COMBOS[c]].sort((x, y) => rank(y) - rank(x) || suit(y) - suit(x)).map((x) => SUITS[suit(x)]);
      const fits = (x, y) => (!f.hi.length || f.hi.includes(x)) && (!f.lo.length || f.lo.includes(y));
      // The two cards of a pair rank the same, so either may be the first.
      if (!fits(a, b) && !(rank(COMBOS[c][0]) === rank(COMBOS[c][1]) && fits(b, a))) return false;
    }
    if (f.eq && eq) {
      const e = eq.get(c);
      if (e === undefined || e < f.eq[0] || e >= f.eq[1]) return false;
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
 *  freq per action, evs: value of each action, taken: value of each action over the hands that take it.
 *  Where the other player never comes this far (`alone`) there is nobody to win from: the plays stand, the values are null. */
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
  if (n && !deals) return { n, freq: freq.map((x) => x / n), evs: null, taken: null, ev: null, alone: true };
  return n ? { n, freq: freq.map((x) => x / n), evs: evs.map((x) => x / deals), taken: taken.map((x, i) => (took[i] > 1e-9 ? x / took[i] : NaN)), ev: ev / deals } : null;
}
export const everyCombo = Array.from({ length: NC }, (_, c) => c);

/** The settings of a filter as buttons. blockers: also by the cards held. change(filter) is told of every new one. p: whose range. */
export function filterPanel(f, { v, acting, span, change, blockers = false, p = acting ? v.player : 1 - v.player }) {
  const kinds = handKinds(v.board);
  const reach = v.reach[p];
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
  const cards = blockers ? holdsOf(v.board) : [];
  if (cards.length) {
    const on = f.holds || [];
    const pick = (x) => change({ ...f, holds: on.includes(x) ? on.filter((y) => y !== x) : x === "none" ? [x] : [...on.filter((y) => y !== "none"), x] });
    const b = (id, ...text) => h("button.chip-btn.holds", { type: "button", "aria-pressed": String(on.includes(id)), onclick: () => pick(id) }, text);
    parts.push(group("Holds a card that blocks", cards.map((x) => b(x.id, x.name, h("small.soft", ` ${x.about}`))), b("none", "None of these")));
  }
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
    (f.holds || []).map((x) => off(x === "none" ? "No blocker" : `Holds ${x.length === 2 ? pretty(parse(x)[0]) : rankWord(x)}`, { holds: f.holds.filter((y) => y !== x) })),
    f.act && v.acts?.[f.act.i] && off(`${actLabel(v.acts[f.act.i], { pot: v.pot })} ${pct(f.act.min)}+`, { act: null }),
    f.ev && off(`EV ${f.ev[0] ?? "any"} to ${f.ev[1] ?? "any"}`, { ev: null }),
    f.eq && off(BUCKETS.find((b) => b[1] === f.eq[0] && b[3] === f.eq[1])?.[2] ?? (f.eq[1] > 1 ? `${pct(f.eq[0])} equity or more` : `Equity ${pct(Math.max(0, f.eq[0]))} to ${pct(f.eq[1])}`), { eq: null }),
    h("button.fchip.all", { type: "button", onclick: () => change(noFilter()) }, "Clear"));
}

/* ---------- the chart ---------- */

/** Everything the chart of player p shows under a view and a filter: {cells, cls, reach, span, top, match}. only: the one action to show, or null. `cost`: costs() of study-cost.js, for the view of that name, which prices `only`. `ground`: groundOf() of study-blockers.js for "Cards that matter", null until it is there. */
export function chart(v, p, { lens, filter, eq, only = null, cost, ground }) {
  const acting = p === v.player;
  const node = acting ? v : null;
  const on = filtered(filter) > 0;
  const fits = on ? matcher(filter, v, node, eq?.by[p]) : () => true;
  const reach = on ? v.reach[p].map((x, c) => (x && fits(c) ? x : 0)) : v.reach[p];
  const all = classes({ reach: v.reach[p], board: v.board, node, eq: eq?.by[p] });
  const cls = on ? classes({ reach, board: v.board, node, eq: eq?.by[p] }) : all;
  const worth = all.filter((x) => x && x.ev !== null).map((x) => x.ev);
  const span = [Math.min(...worth), Math.max(...worth)];
  const top = Math.max(...all.map((x) => x?.weight || 0));
  const real = (x) => (x.eq > 0.1 && x.ev !== null ? x.ev / (x.eq * v.pot) : null);
  const made = lens === "weight" ? madeOf(reach, v.board) : null;
  const cells = (k) => {
    const y = cls[k];
    const x = y || all[k];
    if (!x || all[k].weight / top < 0.01) return null;
    const out = { weight: Math.min(1, x.weight / top), dim: !y, fill: shade(0.1) };
    if (lens === "mix" || lens === "mixev") {
      if (x.freq) out.fill = mixFill(only === null ? x.freq : x.freq.map((f, i) => (i === only ? f : 0)), v.acts);
      if (only !== null && x.freq && x.freq[only] < 0.005) out.dim = true;
      if (lens === "mixev" && x.ev !== null) out.note = evShort(x.ev);
      out.title = x.freq ? v.acts.map((a, i) => `${actLabel(a, { pot: v.pot })} ${share(x.freq[i])}`).join(", ") + (lens === "mixev" ? `, EV ${ev2(x.ev)}` : "") : "not solved";
    } else if (lens === "cost") {
      Object.assign(out, costCell(members(k).filter((c) => (y ? reach : v.reach[p])[c] > 0).map((c) => [v.reach[p][c], cost(c, only)])));
    } else if (lens === "cards") {
      if (ground) Object.assign(out, cardsCell(ground, members(k).filter((c) => (y ? reach : v.reach[p])[c] > 0).map((c) => [v.reach[p][c], c])));
    } else if (lens === "ev") {
      if (x.ev !== null) (out.fill = shade((x.ev - span[0]) / (span[1] - span[0] || 1))), (out.note = evShort(x.ev)), (out.title = `EV ${evs(x.ev)}`);
    } else if (lens === "eq") {
      if (x.eq !== null) (out.fill = shade(x.eq)), (out.note = Math.round(x.eq * 100)), (out.title = `Equity ${pct(x.eq, 1)}`);
    } else if (lens === "eqr") {
      const r = real(x);
      if (r !== null) (out.fill = shade(r / 2)), (out.note = Math.round(r * 100)), (out.title = `Wins ${pct(r)} of its fair share (equity times the pot)`);
    } else Object.assign(out, made(k), { title: `${pct(x.weight)} in range${made(k).says ? `, ${made(k).says}` : ""}` });
    return out;
  };
  return { cells, cls, all, reach, span, top, on, real };
}

/* The Range view: how much of each hand is held, in the colours of what it has made. One plain colour said nothing where every hand is held. */
const MADE = FAMILIES.map(([id, name, about]) => ({ id, name, about, fill: `var(--k-${id})` }));
/** (class) -> {fill, pale, says} for a range on a board. */
export function madeOf(reach, board) {
  const kinds = handKinds(board);
  return (k) => {
    const n = MADE.map(() => 0);
    for (const c of members(k)) if (reach[c] && kinds[c]) n[MADE.findIndex((m) => m.id === kinds[c].family)] += reach[c];
    const all = sum(n);
    if (!all) return { fill: shade(0.1) };
    let at = 0;
    const parts = MADE.map((m, i) => [m, n[i] / all]).filter(([, x]) => x > 0.004);
    const stops = parts.map(([m, x]) => `${m.fill} ${at.toFixed(1)}% ${(at += x * 100).toFixed(1)}%`);
    return { fill: `linear-gradient(90deg, ${stops.join(",")})`, pale: n[3] / all > 0.85, says: parts.map(([m, x]) => `${m.name.toLowerCase()} ${pct(x)}`).join(", ") };
  };
}
/** What the colours of the Range view mean, and how much of each every player has. sides: [[name, reach]], the one shown first. */
export function madeKey(sides, board) {
  const l = sides.map(([name, reach]) => [name, families({ reach, board })]);
  const has = (f, id) => f.find((x) => x.id === id)?.share || 0;
  return h("span.made", MADE.filter((m) => l.some(([, f]) => has(f, m.id) > 0)).map((m) => h("span", h("i", { style: { background: m.fill } }), h("span", h("b", `${m.name} ${share(has(l[0][1], m.id))}`), ` ${m.about}`,
    l.length > 1 && h("small", l.slice(1).map(([name, f]) => `${name} ${share(has(f, m.id))}`).join(", "))))));
}

/** What a view means, in a line. */
export const viewSays = (lens, c, name) => ({ ev: `Brighter is worth more, from ${ev2(c.span[0])} to ${evs(c.span[1])}.`, mixev: `The figure is the hand's EV in ${evIn()}.`, eq: "Equity in percent against the other range.",
  eqr: "How much of its fair share of the pot a hand really wins. 100 is exactly its equity; below, it is often pushed off the hand; above, it wins extra from later bets.", weight: `The fuller a square, the more of that hand ${name} still has.` }[lens] || "")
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
    h("div.hv-facts.num", [acting && x.ev !== null && !v.unpriced && ["EV", ev2(x.ev)], x.eq !== null && ["Equity", pct(x.eq)], acting && !v.unpriced && !v.multi && v.toCall === 0 && x.eq !== null && c.real(x) !== null && ["Realised", pct(c.real(x))]].filter(Boolean).map(([t, y]) => h("span", t + " ", h("b", y))))];
}

/* ---------- one hand, and every kind of hand ---------- */

const lowerFirst = (t) => t[0].toLowerCase() + t.slice(1);
/** One suit combination as a tile. o: {combo, board, w: how much of it is in range, f: {freq, ev} or null, acts, pot, eq, evs: write an EV for each action, ev: write the hand's EV, marks: the actions marked as mistakes, dim, pressed, onPick} */
export function comboTile({ combo: x, board, w, f, acts, pot, eq, each, ev = true, marks, dim, pressed, onPick }) {
  const dead = COMBOS[x].some((y) => board.includes(y));
  if (dead || !w) return h("div.combo.none", cardsText(x), h("small", dead ? "on the board" : "not in range"));
  const worth = f && sum(f.freq.map((y, i) => y * f.ev[i]));
  return h("button.combo", { class: dim ? "dim" : "", type: "button", "aria-pressed": pressed === undefined ? undefined : String(pressed), onclick: onPick, style: f ? { "--fill": mixFill(f.freq, acts) } : {} },
    h("span.cb-top", cardsText(x), h("small.num", w < 0.995 ? pct(w) : "")),
    f && acts.map((a, i) => f.freq[i] >= 0.005 && h("span.cb-act.num", h("span", actLabel(a, { pot })), h("b", share(f.freq[i])), each && ev && h("small", ev2(f.ev[i])))),
    marks?.length > 0 && h("span.cb-act.cb-marks", h("b", "Mistake: "), marks.map((i) => lowerFirst(actLabel(acts[i], { pot }))).join(", ")),
    h("span.cb-foot.num", f && ev && h("span", "EV ", h("b", ev2(worth))), eq !== undefined && eq !== null && h("span", "Eq ", h("b", pct(eq)))));
}

/** The draw kinds that are listed on their own, pairs with a draw included. */
const DRAWN = [["flush draw", "Flush draw"], ["straight draw", "Open-ended draw"], ["gutshot", "Gutshot"]];
/**
 * The breakdown of a range by what its hands have made, next to the other players' shares. Rows filter the chart.
 * o: {v, p, names, others: [player], eq, filter, refilter}
 */
export function kindsPanel({ v, p, names, others, eq, filter, refilter }) {
  const acting = p === v.player;
  const l = families({ reach: v.reach[p], board: v.board, node: acting ? v : null, eq: eq?.by[p] });
  const foes = others.map((q) => [names[q], new Map(families({ reach: v.reach[q], board: v.board }).flatMap((f) => [f, ...f.kinds]).map((x) => [x.id, x.share]))]);
  const on = filter.kinds;
  const flip = (id) => refilter({ ...filter, kinds: on.includes(id) ? on.filter((x) => x !== id) : [...on.filter((x) => !x.startsWith(id + ".") && !id.startsWith(x + ".")), id] });
  const figures = (x) => [x.ev !== null && !v.unpriced && `EV ${ev2(x.ev)}`, x.eq !== null && `equity ${pct(x.eq)}`, count(x.n)].filter(Boolean).join(", ");
  const row = (x, sub) => h("button.kind", { type: "button", class: sub ? "sub" : "", "aria-pressed": String(on.includes(x.id)), onclick: () => flip(x.id) },
    h("span.kind-top", h("b", x.name), x.about && h("span.soft", x.about), h("b.num", share(x.share))),
    x.freq ? mixLine(x.freq, v.acts, v.pot) : h("span.mixline.part", h("i", { style: { width: pct(x.share, 1), background: "var(--shade)" } })),
    h("span.kind-foot", h("small.soft.num", figures(x)), h("small.num.kind-vs", foes.map(([name, m]) => `${name} ${share(m.get(x.id) || 0)}`).join(", "))));
  const inside = (x) => x.kinds.length > 1 && on.some((y) => y === x.id || y.startsWith(x.id + "."));
  const all = sum(l.map((x) => x.n));
  const drawn = v.street < 3 ? DRAWN.map(([k, t]) => {
    const fits = matcher({ ...noFilter(), draws: [k] }, v, null);
    const reach = v.reach[p].map((x, c) => (x && fits(c) ? x : 0));
    const n = sum(Array.from(reach));
    if (n < 0.05) return null;
    const [g] = acting ? classes({ reach, board: v.board, node: v }).filter(Boolean).reduce(([s], x) => (x.freq ? [{ n: s.n + x.n, ev: s.ev + x.n * x.ev, freq: s.freq.map((y, i) => y + x.n * x.freq[i]) }] : [s]), [{ n: 0, ev: 0, freq: v.acts.map(() => 0) }]) : [null];
    const known = g && g.n > 0;
    return h("button.kind.sub", { type: "button", "aria-pressed": String(filter.draws.includes(k)), onclick: () => refilter({ ...filter, draws: filter.draws.includes(k) ? filter.draws.filter((x) => x !== k) : [...filter.draws, k] }) },
      h("span.kind-top", h("b", t), h("b.num", share(n / all))), known && mixLine(g.freq.map((x) => x / g.n), v.acts, v.pot), h("small.soft.num", [known && !v.unpriced && `EV ${ev2(g.ev / g.n)}`, count(n)].filter(Boolean).join(", ")));
  }).filter(Boolean) : [];
  return h("div.kinds", h("p.soft.small", `The large figure is the share of ${names[p]}'s range${foes.length ? `, the small one on the right the same for ${foes.length > 1 ? "the others" : foes[0][0]}` : ""}. Tap to filter the chart, more than one if you like.`),
    l.map((x) => [row(x), inside(x) && h("div.kind-subs", x.kinds.map((y) => row(y, true)))]),
    drawn.length > 0 && [h("h3", "All draws, pairs with a draw included"), drawn]);
}

/** Hands by their equity against the other range: [name, from, words, to]. */
export const BUCKETS = [["Best hands", 0.75, "75% equity or more", 1.01], ["Good hands", 0.5, "50 to 75%", 0.75], ["Weak hands", 0.33, "33 to 50%", 0.5], ["Very weak hands", -0.01, "under 33%", 0.33]];
/** The same against several players, where a fair share is less than half: twice that is strong, half of it weak. */
export function bucketsFor(n) {
  if (n < 3) return BUCKETS;
  const f = 1 / n;
  return [["Best hands", 2 * f, `${pct(2 * f)} equity or more`, 1.01], ["Good hands", f, `${pct(f)} to ${pct(2 * f)}`, 2 * f], ["Weak hands", f / 2, `${pct(f / 2)} to ${pct(f)}`, f], ["Very weak hands", -0.01, `under ${pct(f / 2)}`, f / 2]];
}
/** How much of the ranges is strong, how much weak, and how the player to act plays each. Rows filter the chart. who: the players shown. */
export function bucketsPanel({ v, p, names, eq, filter, refilter, who = [0, 1] }) {
  const list = bucketsFor(who.length);
  const many = who.length > 2;
  const both = who.map((q) => list.map(([, from, , to]) => {
    const o = { n: 0, freq: v.acts.map(() => 0), known: 0 };
    for (const [c, e] of eq.by[q]) {
      if (e < from || e >= to) continue;
      const w = v.reach[q][c];
      o.n += w;
      const f = q === v.player ? v.at(c) : null;
      if (f) (o.known += w), f.freq.forEach((x, i) => (o.freq[i] += w * x));
    }
    return o;
  }));
  const tot = both.map((l) => sum(l.map((x) => x.n)) || 1);
  return h("div.buckets", { class: many ? "many" : "", style: { "--n": who.length } }, h("h3", "Strong and weak hands"), many && h("p.soft.small", `A fair share for ${who.length} players is ${pct(1 / who.length)}. The bars show how ${names[v.player]} plays the hands.`), h("div.bk-head.soft.num", h("span", "Equity"), who.map((q) => h("b", names[q])), !many && h("span", `How ${names[v.player]} plays them`)),
    list.map(([name, from, words, to], i) => {
      const on = filter.eq?.[0] === from;
      const mine = both[who.indexOf(v.player)][i];
      return h("button.bk", { type: "button", "aria-pressed": String(on), onclick: () => refilter({ ...filter, eq: on ? null : [from, to] }) },
        h("span", h("b", name), h("small.soft", words)), both.map((l, j) => h("b.num", { class: who[j] === p ? "" : "soft" }, share(l[i].n / tot[j]))),
        mine.known > 0 ? mixLine(mine.freq.map((x) => x / mine.known), v.acts, v.pot) : h("span"));
    }));
}
