// The bones of a hand in about ten seconds, between two hands: one screen, one question at a time under the thumb, each answered with a tap and each
// but the cards free to be skipped. It is kept from the second card on, so the phone can be put away at any moment. Finished later in hand-builder.js.
import { h, fill, toast } from "./util.js";
import { icon } from "./app.js";
import { SEATS, order } from "./model.js";
import { RANKS, SUITS, pretty } from "./cards.js";
import { card } from "./table.js";
import { covered, sheet } from "./sheet.js";
import * as store from "./store.js";
import { MEANS } from "./seat-names.js";
import { dollars } from "./table-money.js";
import { DID, ENDS, PLAYERS, current, dropNote, notes, saveNote, seatsNow, signedDollars, tableOf } from "./notes.js";

export const PEN = "M4 20l1-4.5L16.2 4.3a1.8 1.8 0 012.6 0l.9.9a1.8 1.8 0 010 2.6L8.5 19zM14 6.5L17.5 10";
const BACK = "M9 6h10a1 1 0 011 1v10a1 1 0 01-1 1H9l-6-6zM12 9.5l5 5M17 9.5l-5 5";
const STEPS = ["seat", "did", "players", "end", "won", "text"];
const NAME = { seat: "Seat", did: "Before the flop", players: "Players", end: "The end", won: "Result", text: "A line" };
const ASK = { seat: "Your seat", did: "What happened before the flop?", players: "How many saw the flop, with you?", end: "How did it end?", won: "What did you win or lose?", text: "Anything to remember?" };

const SUIT = { s: "spades", h: "hearts", d: "diamonds", c: "clubs" };
const PIP = { s: "\u2660", h: "\u2665", d: "\u2666", c: "\u2663" };

/** start: a note to change, or nothing for a new one. done(id) is called when it closes, with "" when nothing is kept. */
export function quickNote(start, done) {
  if (covered()) return null;
  const first = !start && !notes().length;
  const live = current();
  let x = start ? { ...start } : { when: Date.now(), ...(live && { session: live.id }) };
  // A table of the size of tonight's session. A note keeps the name of the seat, so another size does no harm.
  const n = start ? tableOf(start).n || (SEATS[seatsNow()].includes(start.seat) ? seatsNow() : 8) : seatsNow(live);
  let step = "cards";
  let typed = "";
  let gone = false;

  const known = h("div.qn-known", { role: "group", "aria-label": "Your note so far" });
  const pad = h("div.qn-pad");
  const foot = h("footer.hb-foot");
  /*
   * The cards. Most hands are remembered as "ace-king suited": two ranks and Suited or Offsuit, a pair without either. Who knows the suits
   * taps them, after each rank or after both. held: [{r, s}], s undefined while it was not said.
   */
  const read = () => (x.cards ? x.cards.map((c) => ({ r: c >> 2, s: c & 3 })) : x.hand ? [...x.hand.slice(0, 2)].map((r) => ({ r: RANKS.indexOf(r) })) : []);
  let held = read();
  const open = () => held.filter((c) => c.s === undefined);
  const mine = h("div.picker", { role: "group", "aria-label": "Your cards" });
  const label = (r) => (RANKS[r] === "T" ? "10" : RANKS[r]);
  const kept = (what) => (put({ cards: undefined, hand: undefined, ...what }), on("cards"));
  /** kind: "s" or "o" once it was said, "" for a pair. */
  const named = (kind) => ((a, b) => kept({ hand: RANKS[a] + RANKS[b] + kind }))(...held.map((c) => c.r).sort((a, b) => b - a));
  function tapRank(r) {
    if (held.length === 2) held = [held[0]]; // the second one was a slip
    const bare = held.length === 1 && held[0].s === undefined;
    held = [...held, { r }];
    bare && held[0].r === r ? named("") : drawCards();
  }
  function tapSuit(s) {
    held.find((c) => c.s === undefined).s = s;
    held.length === 2 && !open().length ? kept({ cards: held.map((c) => c.r * 4 + c.s) }) : drawCards();
  }
  function drawCards() {
    const at = open()[0];
    const two = held.length === 2 && at;
    const pair = two && held[0].r === held[1].r;
    // One suit known and "suited": then the other one is known as well.
    const tell = (k) => ((s) => (k === "s" && s !== undefined ? kept({ cards: held.map((c) => c.r * 4 + s) }) : named(pair ? "" : k)))(held.find((c) => c.s !== undefined)?.s);
    const gone = (r, s) => held.some((c) => c.r === r && c.s === s);
    fill(mine,
      h("div.slots", [0, 1].map((i) => ((c) => (c ? h("button.slot", { type: "button", "aria-label": `Remove ${c.s === undefined ? label(c.r) : pretty(c.r * 4 + c.s)}`, onclick: () => ((held = held.filter((x) => x !== c)), (step = "cards"), draw()) }, c.s === undefined ? h("span.card.bare", h("b", label(c.r))) : card(c.r * 4 + c.s))
        : h("span.slot.empty", { class: i === held.length ? "next" : "" })))(held[i])),
        step !== "cards" && x.hand?.[2] && h("span.soft", x.hand[2] === "s" ? "suited" : "offsuit")),
      h("div.pad", step === "cards" && [
        h("div.ranks", { role: "group", "aria-label": "Rank" }, [...RANKS].map((_, k) => 12 - k).map((r) => h("button", { type: "button", "aria-pressed": String(held.some((c) => c.r === r)), onclick: () => tapRank(r) }, label(r))),
          [["s", "Suited"], ["o", "Offsuit"]].map(([k, t]) => h("button.qn-kind", { type: "button", disabled: !two || (pair && k === "s"), onclick: () => tell(k) }, t))),
        h("div.suits", { role: "group", "aria-label": "Suit" }, ["s", "h", "d", "c"].map((k) => h("button", { type: "button", class: "s-" + k, "aria-label": SUIT[k], disabled: !at || gone(at.r, SUITS.indexOf(k)), onclick: () => tapSuit(SUITS.indexOf(k)) }, PIP[k])))]));
  }
  const body = h("div.qn", mine, known, pad);
  const box = sheet(start ? "Your note" : "Quick note", [body, foot], () => {
    if (!gone && x.id && !start) toast("Saved. Finish it when you are home.");
    done?.(gone ? "" : x.id || "");
  });
  box.el.firstChild.classList.add("qn-sheet");

  /** Kept at once, whatever comes next. */
  function put(more) {
    x = { ...x, ...(x.id && store.get("meta", x.id)), ...more }; // it may have been changed or finished somewhere else meanwhile
    x.id = saveNote(x);
  }
  const said = (k) => (k === "cards" ? !!(x.cards || x.hand) : x[k] !== undefined && x[k] !== "");
  /** On to the next thing that was not said yet. */
  function on(from) {
    step = STEPS.slice(STEPS.indexOf(from) + 1).find((k) => !said(k)) || "text";
    typed = "";
    draw(true);
  }
  const say = (k, v) => () => (put({ [k]: v }), on(k));
  const big = (text, pressed, onclick, o = {}) => h("button.qn-big", { type: "button", "aria-pressed": String(pressed), onclick, ...o }, text);

  const VIEW = {
    seat: () => h("div.qn-grid.four", order(n).map((p) => SEATS[n][p]).map((s) => big(s, x.seat === s, say("seat", s), { "aria-label": `${s}, ${MEANS[s]}` }))),
    did: () => h("div.qn-grid.two", DID.map(([k, t]) => big(t, x.did === k, say("did", k)))),
    players: () => h("div.qn-grid.six", PLAYERS.map(([k, t]) => big(t, x.players === k, say("players", k), { "aria-label": k ? `${t} players` : t }))),
    end: () => h("div.qn-grid.two", ENDS.map(([k, t]) => big(t, x.end === k, say("end", k)))),
    won: () => {
      const shown = h("output.qn-sum", { "aria-live": "polite" });
      const ends = h("div.qn-grid.two");
      const paint = () => {
        const v = +typed;
        shown.textContent = typed ? dollars(v) : said("won") ? signedDollars(x.won) : "$0";
        shown.classList.toggle("soft", !typed);
        fill(ends, [["lost", -1, "bad"], ["won", 1, "ok"]].map(([w, sign, c]) => h("button.qn-big." + c, { type: "button", disabled: !v, onclick: say("won", sign * v) }, `${w[0].toUpperCase()}${w.slice(1)}${v ? ` ${dollars(v)}` : ""}`)));
      };
      const key = (d) => () => ((typed = d === "" ? typed.slice(0, -1) : (typed + d).replace(/^0+/, "").slice(0, 5)), paint());
      paint();
      return [shown, h("div.qn-keys", [1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => big(String(d), false, key(String(d)))), big("Even", x.won === 0, say("won", 0)), big("0", false, key("0")), big(icon(BACK), false, key(""), { "aria-label": "Delete the last digit" })), ends];
    },
    text: () => {
      const i = h("input", { type: "text", maxlength: "140", enterkeyhint: "done", autocomplete: "off", "aria-label": "One line about the hand", placeholder: "They showed a set of sevens" });
      i.value = x.text || "";
      i.addEventListener("input", () => put({ text: i.value.trim() }));
      i.addEventListener("keydown", (e) => e.key === "Enter" && (e.preventDefault(), box.close()));
      const del = h("button.btn.quiet.small", { type: "button", onclick: () => {
        if (!del.dataset.sure) return void ((del.dataset.sure = "1"), (del.textContent = "Tap again to delete it"));
        dropNote(x.id);
        gone = true;
        toast("Note deleted");
        box.close();
      } }, "Delete this note");
      return [i, del];
    },
  };

  function draw(moved) {
    const cards = step === "cards";
    fill(known, cards && !said("cards") ? first && h("p.soft", "For between hands. Card rooms have their own rules about phones at the table, so ask about yours.")
      : STEPS.map((k) => h("button.qn-tab", { type: "button", "aria-current": k === step ? "step" : undefined, class: said(k) ? "has" : "", "aria-label": `${NAME[k]}: ${said(k) ? word(k) : "not said"}`, onclick: () => ((held = read()), (step = k), (typed = ""), draw(true)) }, said(k) ? word(k) : NAME[k])));
    const q = !cards && h("h3", { tabindex: "-1" }, ASK[step]);
    fill(pad, q && [q, VIEW[step]()]);
    drawCards();
    fill(foot, !cards && step !== "text" && h("button.btn.quiet", { type: "button", onclick: () => on(step) }, "Skip"),
      h("p.soft", { role: "status" }, x.id ? "Saved" : "Your two cards are enough"),
      h("button.btn.main", { type: "button", disabled: !x.id, onclick: () => box.close() }, "Done"));
    // The question is read out, and the keys go on from there.
    if (moved && q) q.focus({ preventScroll: true });
  }
  function word(k) {
    return k === "end" ? ENDS.find(([e]) => e === x.end)?.[1] : k === "did" ? DID.find(([d]) => d === x.did)?.[1] : k === "players" ? (x.players === 0 ? "No flop" : `${x.players === 5 ? "5+" : x.players} players`) : k === "won" ? (x.won ? signedDollars(x.won) : "Even") : x[k];
  }
  // With a keyboard: a k u for ace-king suited (o for offsuit), or a h k d, then digits for the result.
  box.el.addEventListener("keydown", (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey || e.target.closest("input")) return;
    const k = e.key.toLowerCase();
    const press = (sel, text) => {
      const b = [...box.el.querySelectorAll(sel)].find((y) => (text ? y.textContent === text : true) && !y.disabled);
      if (b) e.preventDefault(), b.click();
    };
    if (step === "cards") {
      if (/^[2-9tjqka]$/.test(k)) press(".ranks button", k === "t" ? "10" : k.toUpperCase());
      else if (/^[shdc]$/.test(k)) press(`.suits .s-${k}`);
      else if (k === "u" || k === "o") press(".qn-kind", k === "u" ? "Suited" : "Offsuit");
    } else if (step === "won" && /^\d$/.test(k)) press(".qn-keys button", k);
    else if (step === "won" && k === "backspace") press(".qn-keys button[aria-label]");
  });
  if (start) on("cards");
  else draw();
  return box;
}
