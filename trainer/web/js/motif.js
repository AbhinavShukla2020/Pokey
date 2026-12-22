// Small drawings that show what a drill is about: who sits where before the flop, the board and the bet after it.
const NS = "http://www.w3.org/2000/svg";
const s = (tag, attrs, ...kids) => {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  el.append(...kids.flat().filter(Boolean));
  return el;
};
// Seats round the little table, clockwise from top left.
const AT = { UTG: [22, 11], HJ: [58, 11], CO: [70, 26], BTN: [58, 41], SB: [36, 44.5], BB: [14, 38] };
const MID = [40, 27];

/** hero, vs: seats. chips: {seat: n} what lies in front of them. board: cards shown. face: a bet to answer, bet: a bet to make. */
const SHOWS = {
  open: { hero: ["CO"] },
  "bb-defend": { hero: ["BB"], vs: ["BTN"], chips: { BTN: 2, BB: 1 } },
  "vs-3bet": { hero: ["CO"], vs: ["BB"], chips: { CO: 1, BB: 3 } },
  "vs-open": { hero: ["BTN"], vs: ["HJ"], chips: { HJ: 2 } },
  limpers: { hero: ["BTN"], vs: ["UTG", "HJ"], chips: { UTG: 1, HJ: 1 } },
  squeeze: { hero: ["BB"], vs: ["CO", "BTN"], chips: { CO: 2, BTN: 2 } },
  blinds: { hero: ["SB"], vs: ["BB"], chips: { SB: 1, BB: 1 } },
  "vs-4bet": { hero: ["BTN"], vs: ["CO"], chips: { CO: 4, BTN: 2 } },
  short: { hero: ["SB"], vs: ["BTN"], chips: { BTN: 1 } },
  "cbet-ip": { board: 3, bet: 1 }, "cbet-oop": { board: 3, bet: 1 }, "vs-cbet": { board: 3, face: 2 }, "vs-raise": { board: 3, face: 4, mine: 2 },
  "turn-barrel": { board: 4, bet: 2 }, "turn-defence": { board: 4, face: 2 }, "turn-probe": { board: 4, bet: 1 },
  "river-call": { board: 5, face: 3 }, "river-bet": { board: 5, bet: 2 }, "3bet-pots": { board: 3, pot: 3 }, "4bet-pots": { board: 3, pot: 5 },
};
const BOARD = [["K", "s"], ["8", "h"], ["5", "c"], ["J", "d"], ["2", "s"]];

const pile = (x, y, n, ghost) => Array.from({ length: n }, (_, i) => s("ellipse", { cx: x, cy: y - i * 2.6, rx: 4.6, ry: 2.5, class: ghost ? "mo-ghost" : "mo-chip" }));
function seats(o) {
  const kind = (k) => (o.hero?.includes(k) ? "hero" : o.vs?.includes(k) ? "vs" : "out");
  return [
    s("ellipse", { cx: 40, cy: 27, rx: 36, ry: 22.5, class: "mo-rail" }), s("ellipse", { cx: 40, cy: 27, rx: 31, ry: 18, class: "mo-cloth" }),
    Object.entries(o.chips || {}).map(([k, n]) => pile(AT[k][0] + (MID[0] - AT[k][0]) * 0.46, AT[k][1] + (MID[1] - AT[k][1]) * 0.42 + 2, n)),
    Object.entries(AT).map(([k, [x, y]]) => s("circle", { cx: x, cy: y, r: { hero: 6, vs: 4.6, out: 2.6 }[kind(k)], class: "mo-" + kind(k) })),
  ].flat(2);
}
function board(o) {
  const n = o.board;
  const w = { 3: 16, 4: 14, 5: 12.4 }[n];
  const x0 = 40 - (n * w + (n - 1) * 1.6) / 2;
  const top = o.face || o.pot ? 19 : 11;
  return [
    s("rect", { width: 80, height: 54, rx: 9, class: "mo-cloth" }),
    BOARD.slice(0, n).map(([r, u], i) => {
      const x = x0 + i * (w + 1.6);
      return [s("rect", { x, y: top, width: w, height: w * 1.38, rx: 2.4, class: "mo-face" }), s("text", { x: x + w / 2, y: top + w * 1.02, "text-anchor": "middle", "font-size": w * 0.95, class: "mo-" + u }, r)];
    }),
    o.face && pile(40, 13, Math.min(o.face, 4)), o.mine && pile(40, 50, o.mine),
    o.pot && [pile(34, 14, Math.min(4, o.pot)), pile(45, 14, Math.min(4, o.pot - 1))], o.bet && pile(40, 47, o.bet, true),
  ].flat(2);
}
/** An svg for a drill from drills.js, or for a custom one from its spec. Purely visual. */
export function motif(d) {
  const x = d.spec || {};
  const one = (v) => [].concat(v || []).slice(0, 1);
  const o = SHOWS[d.id] || (d.street ? { board: d.street + 2, ...(["bet", "raise"].includes(x.facing) ? { face: 2 } : { bet: 1 }) }
    : { hero: one(x.hero || "BTN"), vs: one(x.villain), chips: Object.fromEntries(one(x.villain).map((v) => [v, 2])) });
  return s("svg", { viewBox: "0 0 80 54", class: "motif", "aria-hidden": "true" }, o.board ? board(o) : seats(o));
}
