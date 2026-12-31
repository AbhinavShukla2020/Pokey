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

const GAP = 5; // between a bet and the cards or the plate of its own seat
const EASE = 2; // things may touch by this much before anything is moved; the tests allow the same
/**
 * A bet lies in front of the player who made it: on the way from the seat to the middle of the table, as close to the cards as it goes.
 * Sums are of any length and tables of any height, and the style sheet cannot know both: a bet or the dealer button that lies on a plate,
 * a card, the pot or another bet moves to the nearest free place that is still nearer to its own seat than to any other. Where there is
 * none, its chips step back and leave the number. The places for bets in the style sheets hold only until the table has its size.
 */
export function settle(el, tight = false) {
  if (!el.isConnected || !el.clientWidth) return;
  el.gliding?.splice(0).forEach((a) => a.cancel());
  el.classList.toggle("tight", tight);
  const moving = el.getAnimations?.({ subtree: true }).some((a) => a.playState === "running" && a.effect.getTiming().iterations !== Infinity);
  if (moving) el.classList.add("still"); // where things come to rest, not where their movement begins
  const all = el.getBoundingClientRect();
  const box = (e) => e.getBoundingClientRect();
  const textOf = (e) => {
    const g = document.createRange();
    g.selectNodeContents(e);
    return g.getBoundingClientRect();
  };
  const lap = (a, b) => [Math.min(a.right, b.right) - Math.max(a.left, b.left), Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)];
  const hits = (a, b, by) => lap(a, b).every((x) => x > by);
  const within = (r, by) => r.left >= all.left - by && r.right <= all.right + by && r.top >= all.top - by && r.bottom <= all.bottom + by;
  const far = (a, b) => Math.hypot(...lap(a, b).map((x) => Math.min(0, x)));
  const seats = [...el.querySelectorAll(".seat")];
  const plates = seats.map((s) => box(s.querySelector(".plate")));
  const taken = [];
  const owns = seats.map((s) => [...s.querySelectorAll(".plate, .cards .card")].map(box).filter((r) => r.width));
  const near = (r, i) => Math.min(...owns[i].map((q) => far(r, q)));
  seats.forEach((s, i) => s.querySelectorAll(".plate, .plate :is(.did, .pr-did), .cards .card").forEach((e) => taken.push({ r: box(e), seat: i, plate: e.matches(".plate") })));
  // A long pot beside five cards on the small table under an answer: both a little smaller, in the middle.
  const middle = el.querySelector(".middle");
  middle?.classList.remove("snug");
  const parts = () => [...el.querySelectorAll(".board .card, .pot")].map(box);
  if (middle) middle.style.translate = "";
  if (parts().some((r) => plates.some((q) => hits(r, q, EASE)))) middle.classList.add("snug");
  // The player's own bet belongs between the player's cards and the pot. Where that is too narrow, board and pot make room towards the seat across,
  // whether there is a bet or not: they must not move when one is made.
  const mine = seats.findIndex((s) => s.matches(".hero"));
  const chip = el.querySelector(".seat .button")?.offsetWidth;
  if (el.matches(".places") && !el.closest(".done") && chip && owns[mine]?.length) {
    const now = parts().filter((r) => r.width);
    const lack = 1.1 * chip + 6 + 2 * GAP - (Math.min(...owns[mine].map((q) => q.top)) - Math.max(...now.map((r) => r.bottom)));
    const [l, t, w] = [Math.min(...now.map((r) => r.left)), Math.min(...now.map((r) => r.top)), Math.max(...now.map((r) => r.right))];
    const above = taken.filter((x) => x.seat !== mine && x.r.width && x.r.left < w && x.r.right > l && x.r.top < t).map((x) => x.r.bottom);
    const up = Math.floor(Math.min(lack, t - Math.max(all.top, ...above) - GAP));
    if (up > 0) middle.style.translate = `0 ${-up}px`;
    // Still too narrow: all cards a little smaller.
    if (lack > Math.max(0, up) + 1 && !tight) return el.classList.remove("still"), settle(el, true);
  }
  parts().forEach((r) => taken.push({ r }));
  // The pot gets longer with the next call, and a sum right beside it reads as part of it: room on both sides, where there is any.
  const pot = el.matches(".places") && el.querySelector(".pot");
  if (pot) taken.push({ pad: true, r: ((r, by) => ({ left: r.left - by, right: r.right + by, top: r.top, bottom: r.bottom, width: r.width }))(box(pot), all.height < 240 ? 2 : 20) });
  // What nobody touched since the table before stays where it was, if there is still room: `kept` holds the middles from then, for a table of that size.
  const kept = el.kept?.size === `${Math.round(all.width)}x${Math.round(all.height)}` ? el.kept.at : {};
  const keyOf = (e) => (e.matches(".button") ? "D" : `${e.dataset.seat} ${e.textContent}`);
  /** Places every bet and the button, one after another. False when something found no room. */
  const placed = (bare, back) => {
    const at0 = taken.length;
    let all = true;
    const bets = [...el.querySelectorAll(".bet")];
    const list = [...(back ? bets.reverse() : bets), ...el.querySelectorAll(".seat .button")];
    for (const e of [...list.filter((x) => kept[keyOf(x)]), ...list.filter((x) => !kept[keyOf(x)])]) all = put(e, bare) && all;
    return all || ((taken.length = at0), false);
  };
  const put = (e, bare) => {
    const button = e.matches(".button");
    const seat = button ? seats.indexOf(e.closest(".seat")) : +e.dataset.seat;
    e.style.translate = "";
    e.classList.toggle("bare", bare && !button);
    // The button lies on the rim of its own plate: there only the writing counts.
    const others = taken.filter((t) => t.r.width && !(button && t.plate && t.seat === seat));
    if (button) seats[seat].querySelectorAll(".plate > b, .plate > span:not(.did, .pr-did)").forEach((t) => others.push({ r: textOf(t) }));
    const free = (q, by, pad = true) => within(q, Math.min(by, 0.5)) && !others.some((t) => (pad || !t.pad) && hits(q, t.r, by));
    const find = () => {
      let r = box(e);
      let [sx, sy] = [0, 0];
      const was = kept[keyOf(e)];
      if (was) {
        const [x, y] = [was[0] - (r.left + r.right) / 2, was[1] - (r.top + r.bottom) / 2].map((v, i) => Math.round(v + (i ? all.top : all.left)));
        if (free({ left: r.left + x, right: r.right + x, top: r.top + y, bottom: r.bottom + y, width: r.width }, EASE, false)) return [x, y];
      }
      const own = !button && owns[seat];
      if (own?.length && r.width) {
        const [x0, y0] = [(Math.min(...own.map((q) => q.left)) + Math.max(...own.map((q) => q.right))) / 2, (Math.min(...own.map((q) => q.top)) + Math.max(...own.map((q) => q.bottom))) / 2];
        const [w, hi] = [r.width / 2, r.height / 2];
        // Straight up or down for the seats in the middle, else level with the seat and a little towards the pot.
        const [dx, dy] = [(all.left + all.right) / 2 - x0, (all.top + all.bottom) / 2 - y0];
        const long = Math.hypot(dx, dy) || 1;
        for (let t = 0; t < long; t++) {
          const [x, y] = [x0 + (dx * t) / long, y0 + (dy * t) / long];
          const q = { left: x - w, right: x + w, top: y - hi, bottom: y + hi };
          if (own.some((o) => hits(q, o, -GAP))) continue;
          [sx, sy] = [Math.round(q.left - r.left), Math.round(q.top - r.top)];
          break;
        }
        r = { left: r.left + sx, right: r.right + sx, top: r.top + sy, bottom: r.bottom + sy, width: r.width };
      }
      const at = (x, y) => ({ left: r.left + x, right: r.right + x, top: r.top + y, bottom: r.bottom + y, width: r.width });
      if (free(r, EASE)) return [sx, sy];
      for (const strict of [true, false]) for (let d = 3; d <= 140; d += 3) for (let k = 0, all = d < 40 ? 16 : 64; k < all; k++) {
        const [x, y] = [d * Math.cos((2 * k * Math.PI) / all), d * Math.sin((2 * k * Math.PI) / all)].map(Math.round);
        const q = at(x, y);
        if (free(q, -1) && !(strict && owns[seat].length && plates.some((_, i) => i !== seat && near(q, i) <= near(q, seat)))) return [x + sx, y + sy];
      }
      return null;
    };
    let to = find();
    if (!to && !button) e.classList.add("bare"), (to = find());
    if (to?.[0] || to?.[1]) e.style.translate = `${to[0]}px ${to[1]}px`;
    taken.push({ r: box(e) });
    return !!to;
  };
  placed(false) || placed(true) || placed(true, true); // so many long sums on a small table that every one has to do without its chips
  if (moving) el.classList.remove("still");
  el.settled?.();
}
// Tables come and go, and turn with the phone: each is looked at when it has its size, before it is painted.
const sized = typeof ResizeObserver === "undefined" ? null : new ResizeObserver((l) => l.forEach((x) => settle(x.target)));

/**
 * Draws a decision (see model.js). Options:
 *   reveal: {seatIndex: [a, b]}  cards to show for other seats
 *   deal: true to deal the whole hand in; otherwise only the newest street moves
 *   places: a seat that folds keeps the room of its cards, so that no name, chip or button moves when it does
 *   num: how to write an amount, big blinds unless told otherwise (see table-money.js)
 */
export function pokerTable(d, { reveal = {}, deal = false, places = false, num = bb } = {}) {
  const n = d.seats.length;
  const me = d.hero.seat;
  const el = h("div.felt", { class: `${places ? "places " : ""}n${n}${n > 6 ? " full" : ""}${d.board.length > 4 ? " five" : ""}${deal ? " fresh" : ""}`, role: "img", "aria-label": `Poker table. Pot ${num(d.pot)}${num === bb ? " big blinds" : ""}.` }, tableTop());
  const back = () => card(0, { back: true, small: true });
  d.seats.forEach((s, i) => {
    // Seats run clockwise from the player, who sits at the bottom.
    const [px, py, bx, by] = place((i - me + n) % n, n);
    const hero = i === me;
    const live = !s.folded;
    el.append(h("div.seat", { class: `${hero ? "hero" : py < 15 ? "top" : ""} ${px > 60 ? "right" : px < 40 ? "left" : ""} ${live ? "" : "out"}`, style: { left: px + "%", top: py + "%" } },
      hero ? h("span.cards.mine", d.hero.cards.map((c, k) => (deal ? h("span.deal", { style: { "--i": k } }, card(c)) : card(c))))
        : live ? h("span.cards.theirs", reveal[i] ? reveal[i].map((c) => card(c, { small: true })) : [back(), back()]) : places ? h("span.cards.theirs.gone", back(), back()) : null,
      h("span.plate", h("b", s.name), h("span", s.folded ? "folded" : s.stack < 0.01 ? "all-in" : num(s.stack))),
      s.button && h("span.button", { title: "Dealer button" }, "D")));
    if (s.bet > 0) el.append(h("div.bet", { "data-seat": i, class: `${num(s.bet).length > 4 ? "long " : ""}${hero ? "me" : px === 50 ? "top" : by < 50 ? "high" : by < 60 ? "mid" : "low"} ${bx < 40 ? "left" : bx > 60 ? "right" : ""}`, style: { left: bx + "%", top: by + "%" } }, chips(s.bet), h("b", num(s.bet))));
  });
  const bets = d.seats.reduce((x, s) => x + (s.bet || 0), 0);
  const old = deal || d.board.length < 4 ? 0 : d.board.length - 1;
  el.append(h("div.middle",
    h("div.board", d.board.map((c, i) => h("span.deal", { class: i < old ? "still" : "", style: { "--i": Math.max(0, i - old) + (deal ? 2 : 0) } }, card(c)))),
    h("div.pot", "Pot ", h("b", num(d.pot)), d.street > 0 && h("small", bets > 0 && ` (${num(d.pot - bets)} before bets)`))));
  sized?.observe(el);
  return el;
}

/** Where the bets and the dealer button lie on a table, for the one that takes its place (settle). */
function middles(el) {
  const f = el.getBoundingClientRect();
  const at = {};
  for (const e of el.querySelectorAll(".bet, .seat .button")) {
    const r = e.getBoundingClientRect();
    at[e.matches(".button") ? "D" : `${e.dataset.seat} ${e.textContent}`] = [(r.left + r.right) / 2 - f.left, (r.top + r.bottom) / 2 - f.top];
  }
  return { at, size: `${Math.round(f.width)}x${Math.round(f.height)}` };
}
/**
 * One step of a hand being played out (playout.js): the table as it is then, with what a seat has just done over its plate. Only the cards that are new move.
 * `was`: the table before it, still on the screen: bets and the dealer button that nobody touched keep their places.
 */
export function stepTable(s, { deal = false, num, was } = {}) {
  const el = pokerTable(s, { deal, num, places: true });
  if (was?.isConnected && !s.fresh) el.kept = middles(was);
  const cards = [...el.querySelectorAll(".board .deal")];
  cards.forEach((c, i) => {
    const j = i - (cards.length - (s.fresh || 0));
    c.classList.toggle("still", j < 0);
    c.style.setProperty("--i", Math.max(0, j) * 2);
  });
  const seats = el.querySelectorAll(".seat");
  for (const [i, t] of Object.entries(s.did || {})) {
    seats[i].classList.add("acts");
    seats[i].querySelector(".plate").append(h("span.pr-did", t));
  }
  return el;
}

/** The table is about to get lower or higher: everything on it moves from where it is to its new place, instead of being there at once. */
export function glide(el) {
  if (!el || !el.animate || matchMedia("(prefers-reduced-motion:reduce)").matches) return;
  const box = (e) => e.getBoundingClientRect();
  const was = [...el.querySelectorAll(".tt, .pot, .card, .plate, .bet, .seat .button")].map((e) => [e, box(e)]);
  const f = box(el);
  const how = { duration: 260, easing: "cubic-bezier(.3,.7,.2,1)" };
  // Once settle() has found the new places, before they are painted.
  el.settled = () => {
    el.settled = null;
    const now = box(el);
    if (Math.abs(now.height - f.height) < 2 || Math.abs(now.width - f.width) > 1) return;
    el.gliding = was.map(([e, a]) => [e, a, box(e)]).filter(([, a, b]) => a.width && b.width).map(([e, a, b]) => {
      const by = e.matches(".tt") ? [a.width / b.width, a.height / b.height] : e.matches(".card") ? [a.width / b.width, a.width / b.width] : [1, 1];
      return e.animate([{ transform: `translate(${(a.left + a.right - b.left - b.right) / 2}px,${(a.top + a.bottom - b.top - b.bottom) / 2}px) scale(${by})` }, { transform: "none" }], { ...how, composite: "add" });
    });
    // What is cut off below goes little by little too.
    el.gliding.push(el.animate([{ overflowX: "clip", overflowY: "visible", clipPath: `inset(0 0 ${Math.min(0, now.bottom - f.bottom)}px)` }, { overflowX: "clip", overflowY: "visible", clipPath: "inset(0)" }], how));
  };
}

/**
 * A street has ended: its bets go to the pot. `was` is the table still on the screen; the function that comes back is called with the next one once that
 * is in its place. The next cards come at the same time, so nobody waits for the chips.
 */
export function gather(was) {
  if (!was || matchMedia("(prefers-reduced-motion:reduce)").matches) return () => {};
  const box = (e) => e.getBoundingClientRect();
  const f = box(was);
  const bets = [...was.querySelectorAll(".bet")].map((b) => ({ b, x: (box(b).left + box(b).width / 2 - f.left) / f.width, y: (box(b).top + box(b).height / 2 - f.top) / f.height, size: getComputedStyle(b).fontSize }));
  return (el) => {
    const [t, pot] = [box(el), el.querySelector(".pot") && box(el.querySelector(".pot"))];
    if (!pot || !t.width) return;
    for (const { b, x, y, size } of bets) {
      const go = h("div.going", { "aria-hidden": "true", style: { left: x * 100 + "%", top: y * 100 + "%", "font-size": size } }, [...b.childNodes].map((n) => n.cloneNode(true)));
      el.append(go);
      const [dx, dy] = [(pot.left + pot.right) / 2 - t.left - x * t.width, (pot.top + pot.bottom) / 2 - t.top - y * t.height];
      go.animate([{ translate: "0 0", opacity: 1 }, { translate: `${dx * 0.85}px ${dy * 0.85}px`, opacity: 1, offset: 0.75 }, { translate: `${dx}px ${dy}px`, opacity: 0 }], { duration: 260, easing: "cubic-bezier(.4,0,.3,1)", fill: "both" }).finished.then(() => go.remove(), () => go.remove());
    }
  };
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
