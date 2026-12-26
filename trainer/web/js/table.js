// The poker table: rail and cloth, seats around it, bets, board and the player's own cards.
import { h, bb, pct } from "./util.js";
import { actColor, actLabel } from "./model.js";
import { rank, suit, symbol, RANKS, SUITS, pretty } from "./cards.js";
import { barOf, saidShare } from "./close-opens.js";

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
  for (const v of [25, 5, 1]) while (x >= v && vs.length < 3) vs.push(v), (x -= v);
  if (!vs.length) vs.push(1);
  return h("span.pile", { style: { "--n": vs.length }, "aria-hidden": "true" }, vs.map((v, k) => h("i.chip", { class: "v" + v, style: { "--k": k } })));
}

// Places around the table in percent, clockwise from the player: seat x, y, then that seat's bet x, y.
// Bets lie level with their seat, clear of the board, which has the middle band to itself.
const ME = [50, 88, 77, 80];
const LOW = [50, 88, 83, 91]; // where the seat beside the player leaves no room
const TOP = [50, 10, 50, 24.5];
const SIX = [ME, [12, 65, 28.7, 64.3], [12, 28, 30, 20.5], TOP, [88, 28, 70, 20.5], [88, 65, 71.3, 64.3]];
const PLACES = {
  2: [ME, TOP], 3: [ME, SIX[2], SIX[4]], 4: [ME, SIX[2], TOP, SIX[4]], 5: [ME, SIX[1], SIX[2], SIX[4], SIX[5]], 6: SIX,
  7: [LOW, [13, 72, 28.3, 66.8], [9.5, 43, 26, 56], [27, 9, 39, 25], [73, 9, 61, 25], [90.5, 43, 74, 56], [87, 72, 71.2, 66.8]],
  8: [LOW, [13, 73, 28.3, 66.8], [9.5, 47, 27, 56.5], [13, 19.5, 32, 21], TOP, [87, 19.5, 68, 21], [90.5, 47, 73, 56.5], [87, 73, 71.2, 66.8]],
};
function place(at, n) {
  if (PLACES[n]) return PLACES[n][at];
  if (!at) return ME;
  const a = Math.PI / 2 + (at / n) * 2 * Math.PI;
  return [50 + 40 * Math.cos(a), 48 + 39 * Math.sin(a), 50 + 22 * Math.cos(a), 48 + 24 * Math.sin(a)];
}

/**
 * Draws a decision (see model.js). Options:
 *   reveal: {seatIndex: [a, b]}  cards to show for other seats
 *   deal: true to deal the whole hand in; otherwise only the newest street moves
 *   num: how to write an amount, big blinds unless told otherwise (see table-money.js)
 */
export function pokerTable(d, { reveal = {}, deal = false, num = bb } = {}) {
  const n = d.seats.length;
  const me = d.hero.seat;
  const el = h("div.felt", { class: `n${n}${n > 6 ? " full" : ""}${d.board.length > 4 ? " five" : ""}${deal ? " fresh" : ""}`, role: "img", "aria-label": `Poker table. Pot ${num(d.pot)}${num === bb ? " big blinds" : ""}.` }, tableTop());
  const back = () => card(0, { back: true, small: true });
  d.seats.forEach((s, i) => {
    // Seats run clockwise from the player, who sits at the bottom.
    const [px, py, bx, by] = place((i - me + n) % n, n);
    const hero = i === me;
    const live = !s.folded;
    el.append(h("div.seat", { class: `${hero ? "hero" : py < 15 ? "top" : ""} ${px > 60 ? "right" : px < 40 ? "left" : ""} ${live ? "" : "out"}`, style: { left: px + "%", top: py + "%" } },
      hero ? h("span.cards.mine", d.hero.cards.map((c, k) => (deal ? h("span.deal", { style: { "--i": k } }, card(c)) : card(c))))
        : live ? h("span.cards.theirs", reveal[i] ? reveal[i].map((c) => card(c, { small: true })) : [back(), back()]) : null,
      h("span.plate", h("b", s.name), h("span", s.folded ? "folded" : s.stack < 0.01 ? "all-in" : num(s.stack))),
      s.button && h("span.button", { title: "Dealer button" }, "D")));
    if (s.bet > 0) el.append(h("div.bet", { class: `${num(s.bet).length > 4 ? "long " : ""}${hero ? "me" : px === 50 ? "top" : by < 50 ? "high" : by < 60 ? "mid" : "low"} ${bx < 40 ? "left" : bx > 60 ? "right" : ""}`, style: { left: bx + "%", top: by + "%" } }, chips(s.bet), h("b", num(s.bet))));
  });
  const bets = d.seats.reduce((x, s) => x + (s.bet || 0), 0);
  const old = deal || d.board.length < 4 ? 0 : d.board.length - 1;
  el.append(h("div.middle",
    h("div.board", d.board.map((c, i) => h("span.deal", { class: i < old ? "still" : "", style: { "--i": Math.max(0, i - old) + (deal ? 2 : 0) } }, card(c)))),
    h("div.pot", "Pot ", h("b", num(d.pot)), bets > 0 && d.street > 0 && h("small", ` (${num(d.pot - bets)} before bets)`))));
  return el;
}

/**
 * The action buttons after an answer: each filled as high as the solver takes it, with the share, the value and the
 * player's own choice marked. `own` writes amounts in the player's unit (setup.js). They take the place of the buttons, so the eye does not have to move.
 */
export function toldActs(acts, freq, { ev, pot, chosen, own } = {}) {
  const label = own?.act || actLabel;
  const best = ev && Math.max(...ev);
  return h("div.acts.told", { role: "list", "aria-label": freq.words ? "Which action is better" : "How often the solver takes each action" }, acts.map((a, i) => {
    const share = saidShare(freq, i, (x) => pct(x, x > 0 && x < 0.0995 ? 1 : 0));
    const worth = ev && (own?.money ? own.say(ev[i]) : `${ev[i].toFixed(2)} bb`.replace("-", "\u2212"));
    return h("div.tell", { role: "listitem", class: chosen === i ? "mine" : "", style: { "--c": actColor(a, acts), "--f": barOf(freq, i).toFixed(3) }, "aria-label": `${chosen === i ? "Your choice: " : ""}${label(a, { pot })}${share && `, ${share}`}${ev ? `, worth ${worth}` : ""}` },
      !freq.words && h("i"), h("span", label(a, { pot })), share && h("b", { class: freq.words ? "asword" : "" }, share), ev && h("small", { class: ev[i] >= best - 0.005 ? "top" : "" }, worth), chosen === i && h("em", "You"));
  }));
}
