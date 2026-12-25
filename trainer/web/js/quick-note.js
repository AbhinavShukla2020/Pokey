// The bones of a hand in about ten seconds, between two hands: one screen, one question at a time under the thumb, each answered with a tap and each
// but the cards free to be skipped. It is kept from the second card on, so the phone can be put away at any moment. Finished later in hand-builder.js.
import { h, fill, toast } from "./util.js";
import { icon } from "./app.js";
import { SEATS, order } from "./model.js";
import { cardPicker } from "./tools.js";
import { covered, sheet } from "./sheet.js";
import { MEANS } from "./seat-names.js";
import { dollars } from "./table-money.js";
import { DID, PLAYERS, current, dropNote, notes, saveNote, seatsNow, signedDollars, tableOf } from "./notes.js";

export const PEN = "M4 20l1-4.5L16.2 4.3a1.8 1.8 0 012.6 0l.9.9a1.8 1.8 0 010 2.6L8.5 19zM14 6.5L17.5 10";
const BACK = "M9 6h10a1 1 0 011 1v10a1 1 0 01-1 1H9l-6-6zM12 9.5l5 5M17 9.5l-5 5";
const STEPS = ["seat", "did", "players", "won", "text"];
const NAME = { seat: "Seat", did: "Before the flop", players: "Players", won: "Result", text: "A line" };
const ASK = { seat: "Your seat", did: "What happened before the flop?", players: "How many saw the flop, with you?", won: "What did you win or lose?", text: "Anything to remember?" };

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
  const mine = cardPicker({ n: 2, cards: x.cards || [], label: "Your cards", onChange: (c) => {
    if (c.length === 2) {
      put({ cards: c });
      if (step === "cards") on("cards");
      else draw();
    } else step = "cards", draw();
  } });
  const body = h("div.qn", mine, known, pad);
  const box = sheet(start ? "Your note" : "Quick note", [body, foot], () => {
    if (!gone && x.id && !start) toast("Saved. Finish it when you are home.");
    done?.(gone ? "" : x.id || "");
  });
  box.el.firstChild.classList.add("qn-sheet");

  /** Kept at once, whatever comes next. */
  function put(more) {
    x = { ...x, ...more };
    x.id = saveNote(x);
  }
  const said = (k) => x[k] !== undefined && x[k] !== "";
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
      : STEPS.map((k) => h("button.qn-tab", { type: "button", "aria-current": k === step ? "step" : undefined, class: said(k) ? "has" : "", "aria-label": `${NAME[k]}: ${said(k) ? word(k) : "not said"}`, onclick: () => (mine.set(x.cards), (step = k), (typed = ""), draw(true)) }, said(k) ? word(k) : NAME[k])));
    const q = !cards && h("h3", { tabindex: "-1" }, ASK[step]);
    fill(pad, q && [q, VIEW[step]()]);
    if (cards && !mine.querySelector("[aria-expanded=true]")) mine.querySelector(".slot.empty")?.click();
    fill(foot, !cards && step !== "text" && h("button.btn.quiet", { type: "button", onclick: () => on(step) }, "Skip"),
      h("p.soft", { role: "status" }, x.id ? "Saved" : "Two cards are enough"),
      h("button.btn.main", { type: "button", disabled: !x.id, onclick: () => box.close() }, "Done"));
    // The question is read out, and the keys go on from there.
    if (moved && q) q.focus({ preventScroll: true });
  }
  function word(k) {
    return k === "did" ? DID.find(([d]) => d === x.did)?.[1] : k === "players" ? (x.players === 0 ? "No flop" : `${x.players === 5 ? "5+" : x.players} players`) : k === "won" ? (x.won ? signedDollars(x.won) : "Even") : x[k];
  }
  // With a keyboard: a h, k d for the cards, then digits for the result.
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
    } else if (step === "won" && /^\d$/.test(k)) press(".qn-keys button", k);
    else if (step === "won" && k === "backspace") press(".qn-keys button[aria-label]");
  });
  if (start) on("cards");
  else draw();
  return box;
}
