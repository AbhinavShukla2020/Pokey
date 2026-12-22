// The poker table: rail and cloth, seats around it, bets, board and the player's own cards.
import { h, bb } from "./util.js";
import { rank, suit, symbol, RANKS, SUITS, pretty } from "./cards.js";

export function card(c, { small, dim, back } = {}) {
  if (back) return h("span.card.back", { class: small ? "small" : "", "aria-label": "hidden card" });
  return h("span.card", { class: `s-${SUITS[suit(c)]}${small ? " small" : ""}${dim ? " dim" : ""}`, role: "img", "aria-label": pretty(c) }, h("b", RANKS[rank(c)] === "T" ? "10" : RANKS[rank(c)]), h("i", symbol(c)));
}
export const cardRow = (cs, o) => h("span.cards", cs.map((c) => card(c, o)));

/** The table itself, without anybody at it. Its parent decides how much of it shows. */
export const tableTop = () => h("div.tt", { "aria-hidden": "true" }, h("i.lip"), h("i.cloth"), h("i.mark"));

/** A small stack of chips worth about x big blinds: ivory 1, charcoal 5, brass 25. */
export function chips(x) {
  const vs = [];
  for (const v of [25, 5, 1]) while (x >= v && vs.length < 4) vs.push(v), (x -= v);
  if (!vs.length) vs.push(1);
  return h("span.pile", { style: { "--n": vs.length }, "aria-hidden": "true" }, vs.map((v, k) => h("i.chip", { class: "v" + v, style: { "--k": k } })));
}

// Places around the table in percent, clockwise from the player: seat x, y, then that seat's bet x, y.
// Bets lie level with their seat, clear of the board, which has the middle band to itself.
const PLACES = [[50, 88, 77, 80], [13, 65, 30, 64], [13, 28, 30, 22], [50, 10, 50, 24.5], [87, 28, 70, 22], [87, 65, 70, 64]];
const TAKEN = { 2: [0, 3], 3: [0, 2, 4], 4: [0, 2, 3, 4], 5: [0, 1, 2, 4, 5], 6: [0, 1, 2, 3, 4, 5] };
function place(at, n) {
  if (TAKEN[n]) return PLACES[TAKEN[n][at]];
  if (!at) return PLACES[0];
  const a = Math.PI / 2 + (at / n) * 2 * Math.PI;
  return [50 + 40 * Math.cos(a), 48 + 39 * Math.sin(a), 50 + 22 * Math.cos(a), 48 + 24 * Math.sin(a)];
}

/**
 * Draws a decision (see model.js). Options:
 *   reveal: {seatIndex: [a, b]}  cards to show for other seats
 *   deal: true to deal the whole hand in; otherwise only the newest street moves
 */
export function pokerTable(d, { reveal = {}, deal = false } = {}) {
  const n = d.seats.length;
  const me = d.hero.seat;
  const el = h("div.felt", { class: `n${n}${deal ? " fresh" : ""}`, role: "img", "aria-label": `Poker table. Pot ${bb(d.pot)} big blinds.` }, tableTop());
  const back = () => card(0, { back: true, small: true });
  d.seats.forEach((s, i) => {
    // Seats run clockwise from the player, who sits at the bottom.
    const [px, py, bx, by] = place((i - me + n) % n, n);
    const hero = i === me;
    const live = !s.folded;
    el.append(h("div.seat", { class: `${hero ? "hero" : py < 15 ? "top" : ""} ${live ? "" : "out"}`, style: { left: px + "%", top: py + "%" } },
      hero ? h("span.cards.mine", d.hero.cards.map((c, k) => (deal ? h("span.deal", { style: { "--i": k } }, card(c)) : card(c))))
        : live ? h("span.cards.theirs", reveal[i] ? reveal[i].map((c) => card(c, { small: true })) : [back(), back()]) : null,
      h("span.plate", h("b", s.name), h("span", s.folded ? "folded" : s.stack < 0.01 ? "all-in" : bb(s.stack))),
      s.button && h("span.button", { title: "Dealer button" }, "D")));
    if (s.bet > 0) el.append(h("div.bet", { class: hero ? "me" : py < 15 ? "top" : py < 50 ? "high" : "low", style: { left: bx + "%", top: by + "%" } }, chips(s.bet), h("b", bb(s.bet))));
  });
  const bets = d.seats.reduce((x, s) => x + (s.bet || 0), 0);
  const old = deal || d.board.length < 4 ? 0 : d.board.length - 1;
  el.append(h("div.middle",
    h("div.board", d.board.map((c, i) => h("span.deal", { class: i < old ? "still" : "", style: { "--i": Math.max(0, i - old) + (deal ? 2 : 0) } }, card(c)))),
    h("div.pot", "Pot ", h("b", bb(d.pot)), bets > 0 && d.street > 0 && h("small", ` (${bb(d.pot - bets)} before bets)`))));
  return el;
}
