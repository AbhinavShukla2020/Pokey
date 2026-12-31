// The pieces of the postflop explorer: the deck, the table strip, and the charts of one range against the other.
import { h, pct, sum } from "./util.js";
import { COMBOS, RANKS, SUITS, combo as comboOf, name, parse, pretty, rank, suit, symbol } from "./cards.js";
import { equity } from "./engine.js";
import { card, chips, tableTop } from "./table.js";
import { amount, equities, num, svgEl } from "./study-kit.js";

export const isCard = (x) => typeof x === "string";

/**
 * All 52 cards as buttons, laid out on the cloth. on: chosen cards, off: cards that cannot be taken, stored: cards
 * with a dot. .note(card, text, tint -1..1, title) writes a figure on a card and tints it towards one player or the other.
 */
export function deckPicker({ on = [], off = [], stored = [], onPick }) {
  const at = new Map();
  const el = h("div.deck", { role: "group", "aria-label": "Pick a card" }, [3, 2, 1, 0].map((s) => h("div.suit", Array.from({ length: 13 }, (_, i) => {
    const c = (12 - i) * 4 + s;
    const label = pretty(c) + (stored.includes(c) ? ", ready" : "");
    const b = h("button", { type: "button", class: `c-${SUITS[s]}${stored.includes(c) ? " stored" : ""}`, disabled: off.includes(c), "aria-pressed": String(on.includes(c)), "aria-label": label, onclick: () => onPick(c) },
      h("b", RANKS[rank(c)] === "T" ? "10" : RANKS[rank(c)], h("span", symbol(c))), h("small.num"));
    at.set(c, b);
    return b;
  }))));
  el.note = (c, text, tint, title) => {
    const b = at.get(c);
    b.lastChild.textContent = text;
    b.style.setProperty("--tint", `color-mix(in srgb, var(--t${tint < 0 ? 0 : 1}) ${Math.round(Math.min(1, Math.abs(tint)) * 62)}%, var(--face))`);
    b.setAttribute("aria-label", title);
    b.title = title;
  };
  return el;
}

/** The table seen from above the board: both players, what they have in front of them, the board and the pot.
 *  Tapping a player shows that player's hands. view: 0, 1 or null; toAct likewise. */
export function tableau({ names, stacks, bets, board, slot, pot, toAct, view, onView }) {
  const plate = (p) => h("button.wk-seat", { type: "button", class: p ? "right" : "left", "aria-pressed": String(view === p), "aria-label": `Show ${names[p]}'s hands${toAct === p ? ", to act" : ""}`, disabled: !onView, onclick: () => onView?.(p) },
    h("b", names[p]), h("span.num", stacks[p] < 0.01 ? "all-in" : `${amount(stacks[p])}`), toAct === p && h("em", "to act"));
  return [tableTop(), plate(0), h("div.wk-mid", { style: { "--n": board.length + (slot ? 1 : 0) } }, h("div.board", board.map((c) => card(c)), slot && h("span.slot")), h("div.pot", "Pot ", h("b", num(pot)))),
    plate(1), [0, 1].map((p) => bets[p] > 0 && h("div.wk-bet", { class: p ? "right" : "left" }, chips(bets[p]), h("b.num", num(bets[p]))))];
}

export const cardsText = (c) => h("span.cc", [...COMBOS[c]].reverse().map((x) => h("span", { class: "c-" + SUITS[suit(x)] }, pretty(x))));

/** One range against the other in a line: equity, how much of each is close to the nuts, and what the hand is worth to the player to act. */
export function versus(names, v, eq) {
  if (!eq) return h("div.versus", h("p.soft.small", "Working out equity"));
  const nuts = [0, 1].map((p) => {
    let all = 0;
    let top = 0;
    for (const [c, e] of eq.by[p]) (all += v.reach[p][c]), e >= 0.8 && (top += v.reach[p][c]);
    return top / (all || 1);
  });
  return h("div.versus", equityBar(names, eq.avg),
    h("p.vssub.soft.num", "Hands with 80% equity or more: ", [0, 1].map((p) => [p ? ", " : "", names[p], " ", h("b", pct(nuts[p]))])));
}

/** Equity of both ranges as one bar, named at its ends. */
export const equityBar = (names, avg) => h("div.vsbar.num", { role: "img", "aria-label": `Equity: ${names[0]} ${pct(avg[0], 1)}, ${names[1]} ${pct(avg[1], 1)}` }, [0, 1].map((p) => h("span", names[p], h("b", pct(avg[p], 1)), p ? null : " equity")), h("div", [0, 1].map((p) => h("i", { class: "p" + p, style: { "flex-grow": avg[p] } }))));

/** Equity at every point of a range, from its worst hand to its best: 101 values. */
export function quantiles(reach, by) {
  const l = [...by].map(([c, e]) => [e, reach[c]]).filter((x) => x[1] > 0).sort((a, b) => a[0] - b[0]);
  const tot = sum(l.map((x) => x[1]));
  const out = [];
  let i = 0;
  let acc = l[0]?.[1] || 0;
  for (let q = 0; q <= 100; q++) {
    while (i < l.length - 1 && acc < (q / 100) * tot - 1e-9) acc += l[++i][1];
    out.push(l[i]?.[0] ?? 0);
  }
  return out;
}

/** How equity is spread over both ranges: a curve per player, with a crosshair. */
export function equityCurve(names, reach, eq) {
  const q = [0, 1].map((p) => quantiles(reach[p], eq.by[p]));
  const [W, H, L, T, B] = [420, 210, 36, 8, 24];
  const X = (i) => L + (i / 100) * (W - L - 6);
  const Y = (v) => T + (1 - v) * (H - T - B);
  const s = svgEl;
  const svg = s("svg", { viewBox: `0 0 ${W} ${H}`, class: "curve", role: "img", "aria-label": `Equity by hand strength. Median hand: ${names[0]} ${pct(q[0][50])}, ${names[1]} ${pct(q[1][50])}. Best tenth starts at: ${names[0]} ${pct(q[0][90])}, ${names[1]} ${pct(q[1][90])}.` });
  for (const v of [0, 0.25, 0.5, 0.75, 1]) svg.append(s("line", { class: "gl", x1: L, x2: W - 6, y1: Y(v), y2: Y(v) }), s("text", { x: L - 6, y: Y(v) + 4, "text-anchor": "end" }, pct(v)));
  svg.append(s("text", { x: L, y: H - 5 }, "Weakest hands"), s("text", { x: W - 6, y: H - 5, "text-anchor": "end" }, "Strongest hands"));
  q.forEach((l, p) => svg.append(s("polyline", { class: "ln", points: l.map((v, i) => `${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join(" "), style: `stroke:var(--p${p})` })));
  const cross = s("line", { class: "cross", y1: T, y2: H - B, x1: 0, x2: 0, visibility: "hidden" });
  const dots = [0, 1].map((p) => s("circle", { r: 4.5, visibility: "hidden", style: `fill:var(--p${p});stroke:var(--panel);stroke-width:2` }));
  svg.append(cross, ...dots);
  const read = h("p.curve-read.soft");
  const rest = () => {
    read.textContent = "Touch or hover the chart to compare hands of the same rank in each range.";
    [cross, ...dots].forEach((e) => e.setAttribute("visibility", "hidden"));
  };
  const move = (e) => {
    const r = svg.getBoundingClientRect();
    const i = Math.round(Math.min(100, Math.max(0, (((e.clientX - r.left) / r.width) * W - L) / (W - L - 6) * 100)));
    cross.setAttribute("x1", X(i));
    cross.setAttribute("x2", X(i));
    dots.forEach((d, p) => (d.setAttribute("cx", X(i)), d.setAttribute("cy", Y(q[p][i]))));
    [cross, ...dots].forEach((x) => x.setAttribute("visibility", "visible"));
    read.textContent = `Better than ${i}% of its range: ${names[0]} ${pct(q[0][i])}, ${names[1]} ${pct(q[1][i])} equity`;
  };
  svg.addEventListener("pointermove", move);
  svg.addEventListener("pointerdown", move);
  svg.addEventListener("pointerleave", rest);
  rest();
  // Each curve is named where the two are furthest apart.
  const far = q[0].reduce((b, v, i) => (i > 8 && i < 85 && Math.abs(v - q[1][i]) > Math.abs(q[0][b] - q[1][b]) ? i : b), 45);
  q.forEach((l, p) => {
    const over = l[far] === q[1 - p][far] ? p === 0 : l[far] > q[1 - p][far];
    svg.append(s("text", { class: "who", x: X(far) + (over ? -6 : 8), y: Y(l[far]) + (over || Y(l[far]) + 18 > H - B ? -8 : 18), "text-anchor": over ? "end" : "start", style: `fill:var(--p${p}t)` }, names[p]));
  });
  return h("div.stackv", { style: { gap: "6px" } }, svg, read);
}

const shifts = new WeakMap();
/**
 * Equity of the player out of position on every card that can come, one question at a time so that nothing else waits.
 * each(card, equity, average so far known) returns false to stop. Resolves to {avg, list: [[card, equity]]}, or null when stopped.
 */
export async function cardShifts(reach, board, each) {
  const { avg } = await equities(reach, board);
  if (!shifts.has(reach)) shifts.set(reach, new Map());
  const known = shifts.get(reach);
  for (let c = 51; c >= 0; c--) {
    if (board.includes(c)) continue;
    if (!known.has(c)) {
      const next = [...board, c];
      const [a, b] = reach.map((r) => {
        const l = [];
        r.forEach((x, i) => x > 0.002 && !COMBOS[i].some((y) => next.includes(y)) && l.push([i, x]));
        return l;
      });
      if (!a.length || !b.length) continue;
      known.set(c, (await equity({ a, b, board: next.map(name).join("") })).equity);
    }
    if (each(c, known.get(c), avg[0]) === false) return null;
  }
  return { avg: avg[0], list: [...known] };
}

const after = new WeakMap();
/** Both ranges after an action, the same arrays each time so that what is worked out about them is kept. */
export function reachAfter(v, i) {
  if (!after.has(v)) after.set(v, []);
  return (after.get(v)[i] ??= v.reachAfter(i));
}

export const readCombo = (x) => {
  if (typeof x === "number") return x >= 0 && x < COMBOS.length ? x : null;
  const c = isCard(x) ? parse(x) : x;
  return Array.isArray(c) && c.length === 2 ? comboOf(c[0], c[1]) : null;
};

/** Where a line's card for the street looked at stands among its steps, or -1 on the street the tree begins with. */
export const cardAt = (steps, at) => steps.slice(0, at).findLastIndex(isCard);
/** The next card up (dir 1) or down (-1) in the same suit that is not in `taken`, or null at the end of the suit. */
export function nextCard(c, dir, taken) {
  for (let x = c + 4 * dir; x >= 0 && x < 52; x += 4 * dir) if (!taken.includes(x)) return x;
  return null;
}
/** The action that is the same as `a` in another list: the same kind, the nearest size. -1 where there is none. */
export function sameAct(acts, a) {
  const l = acts.map((y, i) => [i, y.t === a.t ? Math.abs((y.to ?? 0) - (a.to ?? 0)) : Infinity]).sort((x, y) => x[1] - y[1]);
  return l[0]?.[1] < Infinity ? l[0][0] : -1;
}

/* ---------- cards held (blockers) ---------- */

const WORDS = { A: "an ace", K: "a king", Q: "a queen", J: "a jack", T: "a ten", 9: "a nine", 8: "an eight", 7: "a seven", 6: "a six", 5: "a five", 4: "a four", 3: "a three", 2: "a two" };
export const rankWord = (r) => WORDS[r];
/**
 * The cards worth asking about on a board: [{id, name, about}]. id: a card ("As") or a rank ("K").
 * The two highest missing cards of a suit that makes a flush or a draw to one, the ranks of the board, and those of the best straight there can be.
 */
export function holdsOf(board) {
  const out = [];
  for (const s of [3, 2, 1, 0]) {
    const n = board.filter((c) => suit(c) === s).length;
    if (n < (board.length === 5 ? 3 : 2)) continue;
    const free = Array.from({ length: 13 }, (_, i) => 12 - i).filter((r) => !board.some((c) => suit(c) === s && rank(c) === r)).slice(0, 2);
    free.forEach((r, i) => out.push({ id: RANKS[r] + SUITS[s], name: pretty(comboCard(r, s)), about: `${i ? "second" : "highest"} card of the ${n > 2 ? "flush" : "flush draw"}` }));
  }
  const ranks = [...new Set(board.map(rank))].sort((a, b) => b - a);
  const most = ["top card", "second card", "third card"];
  ranks.slice(0, 3).forEach((r, i) => out.push({ id: RANKS[r], name: cap(WORDS[RANKS[r]]), about: most[i] }));
  for (let hi = 12; hi >= 3; hi--) {
    const need = Array.from({ length: 5 }, (_, i) => (hi - i + 13) % 13);
    const miss = need.filter((r) => !ranks.includes(r));
    if (miss.length > 2) continue;
    if (miss.length) for (const r of miss) out.push({ id: RANKS[r], name: cap(WORDS[RANKS[r]]), about: "part of the best straight" });
    break;
  }
  return out;
}
const cap = (t) => t[0].toUpperCase() + t.slice(1);
const comboCard = (r, s) => parse(RANKS[r] + SUITS[s])[0];
/** (combo) -> does it hold one of these? "none": not one of those that holdsOf() names. */
export function holder(holds, board) {
  const test = (l) => { const cards = l.filter((x) => x.length === 2).map((x) => parse(x)[0]); const ranks = l.filter((x) => x.length === 1).map((x) => RANKS.indexOf(x)); return (c) => COMBOS[c].some((y) => cards.includes(y) || ranks.includes(rank(y))); };
  const some = test(holds.filter((x) => x !== "none"));
  const any = holds.includes("none") ? test(holdsOf(board).map((x) => x.id)) : null;
  return (c) => some(c) || (any !== null && !any(c));
}
