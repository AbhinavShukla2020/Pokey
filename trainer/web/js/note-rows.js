// Rows for notes that wait to be finished: on My hands and in the log of a session.
import { h, day } from "./util.js";
import { icon } from "./app.js";
import { cardRow } from "./table.js";
import { brief, cardsSay, signedDollars } from "./notes.js";
import { PEN, quickNote } from "./quick-note.js";

const TIME = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit" });
const DAY = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short" });
export const whenSay = (t) => `${day(t) === day() ? "Today" : DAY.format(t)}, ${TIME.format(t)}`;
export const wonSay = (won) => won !== undefined && won !== null && h("span.num", { class: won > 0 ? "ok" : won < 0 ? "bad" : "soft" }, won ? signedDollars(won) : "$0");

/** Two cards; without suits where none were noted. */
const noteCards = (x) => (x.cards ? cardRow(x.cards, { small: true }) : h("span.cards", { role: "img", "aria-label": cardsSay(x) }, [...x.hand.slice(0, 2)].map((r) => h("span.card.small.bare", h("b", r === "T" ? "10" : r)))));

/** finish(note) opens the builder; changed() is called when a note was changed or deleted. */
export const noteRows = (list, { finish, changed }) => h("ul.nt-list", list.map((x) => h("li",
  h("button.nt-row", { type: "button", "aria-label": `Finish ${cardsSay(x)}, ${[brief(x), whenSay(x.when)].filter(Boolean).join(", ")}`, onclick: () => finish(x) }, noteCards(x),
    h("span", h("b", brief(x) || "Only your cards"), h("span.soft", x.text ? `"${x.text}"` : whenSay(x.when))), wonSay(x.won)),
  h("button.btn.quiet.ticon", { type: "button", "aria-label": `Change the note on ${cardsSay(x)}`, title: "Change the note", onclick: () => quickNote(x, changed) }, icon(PEN)))));
