// Small drawings: what a drill is about, seen from the player's own chair, and rings that show how far along something is.
import { h } from "./util.js";

const NS = "http://www.w3.org/2000/svg";
const s = (tag, attrs, ...kids) => {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  el.append(...kids.flat(5).filter(Boolean));
  return el;
};

/**
 * One entry per drill. After the flop, cards "A" to "2" with their suit: board. What the others and the player have
 * in front of them, in chips: they, me; bet: a bet the player may make (dashed). ip: the player has the button.
 * pot: chips already in the middle. Before the flop: hero's seat, who else is in, and chips by seat.
 */
const SHOWS = {
  "cbet-ip": { board: "As 7d 2c", bet: 1, ip: true }, "cbet-oop": { board: "Qh Jh 6s", bet: 1 },
  "vs-cbet": { board: "Kd 8c 5h", they: 2 }, "vs-raise": { board: "9s 8s 4d", they: 4, me: 1 },
  "turn-barrel": { board: "Kc 9h 3d 2s", bet: 2, pot: 1, ip: true }, "turn-defence": { board: "Jd 7c 5d Qs", they: 3 }, "turn-probe": { board: "8d 6c 4h As", bet: 1 },
  "river-call": { board: "Qs Th 7d 3c Kh", they: 4 }, "river-bet": { board: "Ad Js 6c 6h 2s", bet: 3, ip: true },
  "3bet-pots": { board: "Qd 7s 5h", pot: 3 }, "4bet-pots": { board: "Ah 8h 3c", pot: 5 },
  "mw-bet": { board: "Kd 8c 5h 2s", bet: 1, crowd: true, pot: 1 }, "mw-face": { board: "Td 9d 4s Jc", they: 2, crowd: true }, "mw-limp": { board: "Jh 7c 3d 9s", bet: 1, crowd: true }, "mw-late": { board: "Qc 8h 5s 2d", they: 3, crowd: true },
  "river-catch": { board: "Kd Tc 6h 4s 2c", they: 3 }, "river-bluff": { board: "Qh 9h 5c 3d Kc", bet: 3 }, "turn-again": { board: "Js 7d 3c Ah", bet: 2, pot: 1, ip: true }, "how-much": { board: "Qc 8s 3d 7h 2c", bet: 3, ip: true }, "river-thin": { board: "Tc 8d 4h 4s Jd", bet: 1, ip: true },
  draws: { board: "Th 9h 4s", they: 2 }, "big-opens": { hero: "BB", chips: { CO: 4, BB: 1 } },
  open: { hero: "CO" },
  "bb-defend": { hero: "BB", chips: { BTN: 2, BB: 1 } }, "vs-3bet": { hero: "CO", chips: { CO: 2, BB: 4 } }, "vs-open": { hero: "BTN", chips: { HJ: 2 } },
  limpers: { hero: "BTN", chips: { UTG: 1, HJ: 1 } }, "live-pots": { hero: "BTN", chips: { UTG: 1, HJ: 1, CO: 4 } }, squeeze: { hero: "BB", chips: { CO: 2, BTN: 2, BB: 1 } }, blinds: { hero: "SB", chips: { SB: 1, BB: 1 } },
  "vs-4bet": { hero: "BTN", chips: { CO: 5, BTN: 3 } }, short: { hero: "SB", chips: { BTN: 2, SB: 1 }, low: true },
};
/** Boards for drills without an entry of their own, picked by the drill's id so that each keeps its own. */
const BOARDS = ["Ks Jd 4h 7c 2d", "Tc 9d 6h Qs 3s", "Ac Qd 5s 8h 8c", "7h 6h 2d Kc Js", "Jc 8s 3h Ah 5d"];
const SUIT = {
  s: "M12 1.5C9.6 5.2 2.5 9 2.5 14.2c0 2.9 2.1 4.7 4.6 4.7 1.6 0 2.9-.7 3.8-1.9-.2 2.2-1 3.9-2.7 5.5h7.6c-1.7-1.6-2.5-3.3-2.7-5.5.9 1.2 2.2 1.9 3.8 1.9 2.5 0 4.6-1.8 4.6-4.7C21.5 9 14.4 5.2 12 1.5z",
  h: "M12 22C9.8 18.3 2 13.7 2 7.9 2 4.6 4.3 2.5 7 2.5c2.2 0 4.1 1.3 5 3.4.9-2.1 2.8-3.4 5-3.4 2.7 0 5 2.1 5 5.4C22 13.7 14.2 18.3 12 22z",
  d: "M12 1c2 4.2 4.9 7.9 8.5 11C16.9 15.1 14 18.8 12 23c-2-4.2-4.9-7.9-8.5-11C7.1 8.9 10 5.2 12 1z",
  c: "M12 1.5a4.9 4.9 0 0 0-3.9 7.9 4.9 4.9 0 1 0 2.7 7.7c-.2 2.2-1 3.9-2.6 5.4h7.6c-1.6-1.5-2.4-3.2-2.6-5.4a4.9 4.9 0 1 0 2.7-7.7A4.9 4.9 0 0 0 12 1.5z",
};

const pile = (x, y, n, cls = "mo-chip") => Array.from({ length: n }, (_, i) => s("ellipse", { cx: x, cy: y - i * 2.7, rx: 5.2, ry: 2.8, class: cls }));
const button = (x, y) => [s("circle", { cx: x, cy: y, r: 3.6, class: "mo-face" }), s("text", { x, y: y + 2, "text-anchor": "middle", "font-size": 5.6, class: "mo-s" }, "D")];
const back = (x, y) => [-3.4, 3.4].map((dx) => s("rect", { x: x + dx - 3.6, y: y - 5, width: 7.2, height: 10, rx: 1.3, class: "mo-back", transform: `rotate(${dx * 2} ${x + dx} ${y})` }));
const mine = (x, y) => [-4.4, 4.4].map((dx) => s("rect", { x: x + dx - 4.6, y: y - 6.4, width: 9.2, height: 12.8, rx: 1.6, class: "mo-face", transform: `rotate(${dx * 1.4} ${x + dx} ${y})` }));
const cloth = () => [s("rect", { x: -60, y: -60, width: 224, height: 192, class: "mo-floor" }), s("ellipse", { cx: 52, cy: 33, rx: 60, ry: 40, class: "mo-rail" }), s("ellipse", { cx: 52, cy: 33, rx: 54, ry: 34.5, class: "mo-cloth" })];

function board(o) {
  const cs = o.board.split(" ");
  const n = cs.length;
  const w = { 3: 18.5, 4: 16.5, 5: 14.8 }[n];
  const gap = 1.7;
  const x0 = 52 - (n * w + (n - 1) * gap) / 2;
  const top = 36 - w * 0.7;
  // The card just dealt stands a little higher than the ones that were there.
  return [
    ...cloth(), back(52, 9), o.crowd && back(20, 18),
    cs.map(([r, u], i) => {
      const x = x0 + i * (w + gap);
      const y = top - (n > 3 && i === n - 1 ? 2.4 : 0);
      return [s("rect", { x, y, width: w, height: w * 1.4, rx: 2.4, class: "mo-face" }),
        s("text", { x: x + w * 0.1, y: y + w * 0.7, "font-size": w * 0.82, class: "mo-" + u }, r === "T" ? "10" : r),
        s("path", { d: SUIT[u], class: "mo-" + u, transform: `translate(${x + w * 0.46} ${y + w * 0.84}) scale(${(w * 0.44) / 24})` })];
    }),
    mine(52, 65),
    o.pot && (o.pot > 1 ? [pile(16, 42, o.pot), pile(88, 42, o.pot), o.pot > 4 && [pile(16, 25, 3), pile(88, 25, 3)]] : pile(27, 13, 2)),
    o.they && pile(72, 15, Math.min(o.they, 4)), o.me && pile(73, 62, o.me), o.bet && pile(74, 63, o.bet, "mo-ghost"),
    o.they || o.bet || o.pot ? (o.ip ? button(35, 65) : button(34, 9)) : null,
  ];
}

// The same places as at the real table, the player at the bottom: seat x, y, then chips x, y.
const RING = [[52, 61, 73, 60], [18, 47, 33, 45], [18, 22, 33, 25], [52, 9, 52, 24], [86, 22, 71, 25], [86, 47, 71, 45]];
const ROUND = ["SB", "BB", "UTG", "HJ", "CO", "BTN"];
function seats(o) {
  const me = Math.max(0, ROUND.indexOf(o.hero));
  return [...cloth(), ROUND.map((k, i) => {
    const [x, y, cx, cy] = RING[(i - me + 6) % 6];
    const n = o.chips?.[k] || 0;
    // Seats that act after the player still hold cards; whoever is out leaves an empty chair.
    const first = (q) => (ROUND.indexOf(q) + 4) % 6;
    const live = n > 0 || first(k) > first(o.hero);
    return [i === me ? mine(x, y) : live ? back(x, y) : s("circle", { cx: x, cy: y, r: 3, class: "mo-out" }), k === "BTN" && (i === me ? button(35, 63) : button(x + (x > 52 ? -11 : 11), y + 5)), n > 0 && pile(cx, cy, Math.min(n, 5), o.low ? "mo-chip low" : "mo-chip")];
  })];
}

/** An svg for a drill from drills.js, or for a custom one from its spec. Purely visual. */
export function motif(d) {
  const x = d.spec || d.plan || {};
  const one = (v) => [].concat(v || [])[0];
  let o = SHOWS[d.id];
  if (!o && d.street) {
    const at = [...String(d.id)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 9973, 7);
    const facing = one(x.facing);
    o = { board: BOARDS[at % BOARDS.length].split(" ").slice(0, d.street + 2).join(" "), ...(facing === "bet" ? { they: 2 } : facing === "raise" ? { they: 4, me: 1 } : { bet: 1 }), ip: x.side === "ip" || one(x.hero) === "BTN" };
  }
  o ??= { hero: one(x.hero) || "BTN", chips: one(x.villain) ? { [one(x.villain)]: 2 } : {} };
  return s("svg", { viewBox: "9 0 86 72", class: "motif", "aria-hidden": "true" }, o.board ? board(o) : seats(o));
}

/**
 * A ring filled to `value` (0 to 1) around some text: mastery of a drill, the daily goal. `value` null draws an empty,
 * dashed ring. Colour comes from the surrounding text colour; size from --ring. `label` names it for a screen reader.
 */
export function ring(value, text, { label, cls = "" } = {}) {
  const v = Math.min(1, Math.max(0, value || 0));
  const el = h("span.ring", { class: `${cls}${value === null || value === undefined ? " none" : ""}`, ...(label ? { role: "img", "aria-label": label } : {}) },
    s("svg", { viewBox: "0 0 44 44", "aria-hidden": "true" }, s("circle", { cx: 22, cy: 22, r: 19.5, class: "ring-bg" }), v > 0 && s("circle", { cx: 22, cy: 22, r: 19.5, pathLength: 100, "stroke-dasharray": `${(v * 100).toFixed(1)} 100`, class: "ring-on" })),
    h("b", { "aria-hidden": label ? "true" : undefined }, text));
  return el;
}
