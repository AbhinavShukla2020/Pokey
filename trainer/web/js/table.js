// The poker table: seats around the felt, bets, board and the player's own cards.
import { h, bb } from "./util.js";
import { rank, suit, symbol, RANKS, SUITS, pretty } from "./cards.js";

export function card(c, { small, dim, back } = {}) {
  if (back) return h("span.card.back", { class: small ? "small" : "", "aria-label": "hidden card" });
  return h("span.card", { class: `s-${SUITS[suit(c)]}${small ? " small" : ""}${dim ? " dim" : ""}`, role: "img", "aria-label": pretty(c) }, h("b", RANKS[rank(c)] === "T" ? "10" : RANKS[rank(c)]), h("i", symbol(c)));
}
export const cardRow = (cs, o) => h("span.cards", cs.map((c) => card(c, o)));

/**
 * Draws a decision (see model.js). Options:
 *   reveal: {seatIndex: [a, b]}  cards to show for other seats
 *   street: animate the newest board card when it changes
 */
export function pokerTable(d, { reveal = {} } = {}) {
  const n = d.seats.length;
  const me = d.hero.seat;
  const el = h("div.felt", { class: `n${n}`, role: "img", "aria-label": `Poker table. Pot ${bb(d.pot)} big blinds.` });
  d.seats.forEach((s, i) => {
    const at = (i - me + n) % n;
    // Seats run clockwise from the player, who sits at the bottom.
    const ang = Math.PI / 2 + (at / n) * 2 * Math.PI;
    const px = 50 + 43 * Math.cos(ang);
    const py = 50 + 40 * Math.sin(ang);
    const hero = i === me;
    // The player's own chips sit beside the cards, which would cover them.
    const bx = hero ? 72 : 50 + 23.5 * Math.cos(ang);
    // A turn or river card makes the board as wide as the side bets, so those move up out of its way.
    const high = d.board.length > 3 && Math.sin(ang) < -0.1 && Math.abs(Math.cos(ang)) > 0.3;
    const by = hero ? 80 : 50 + (high ? 44 : 23) * Math.sin(ang);
    const live = !s.folded;
    el.append(h("div.seat", { class: `${hero ? "hero" : ""} ${live ? "" : "out"}`, style: { left: px + "%", top: py + "%" } },
      hero ? h("span.cards.mine", d.hero.cards.map((c) => card(c)))
        : live ? h("span.cards.theirs", reveal[i] ? reveal[i].map((c) => card(c, { small: true })) : [card(0, { back: true, small: true }), card(0, { back: true, small: true })]) : null,
      h("span.plate", h("b", s.name), h("span", s.folded ? "folded" : s.stack < 0.01 ? "all-in" : bb(s.stack))),
      s.button && h("span.button", { title: "Dealer button" }, "D")));
    if (s.bet > 0) el.append(h("div.bet", { style: { left: bx + "%", top: by + "%" } }, h("i.chip"), h("b", bb(s.bet))));
  });
  const bets = d.seats.reduce((x, s) => x + (s.bet || 0), 0);
  el.append(h("div.middle",
    h("div.board", d.board.map((c, i) => h("span.deal", { style: { "--i": i } }, card(c)))),
    h("div.pot", "Pot ", h("b", bb(d.pot)), bets > 0 && d.street > 0 && h("small", ` (${bb(d.pot - bets)} before bets)`))));
  return el;
}
