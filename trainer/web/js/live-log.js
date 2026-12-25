// The log of live sessions: starting and ending one, its hands, and the totals with what they are worth. A page of More, go("more", {page: "live"}).
// Nothing in here is practice: notes.js keeps it in `meta`, and no score, streak or goal counts it.
import { h, fill, toast } from "./util.js";
import { icon } from "./app.js";
import { settings } from "./settings.js";
import { blinds, dollars } from "./table-money.js";
import { cardRow } from "./table.js";
import { seg } from "./tools.js";
import { SEATS } from "./model.js";
import { prettyAll } from "./cards.js";
import * as store from "./store.js";
import { kept, keyOf } from "./own-hands.js";
import { finishNote } from "./handhistory.js";
import { LONG, dropSession, honestly, hours, lasted, net, noteOf, openSession, saveSession, seatsNow, sessions, signedDollars, stakesSay, toFinish, totals } from "./notes.js";
import { noteRows, whenSay, wonSay } from "./note-rows.js";
import { quickNote } from "./quick-note.js";

const STAKES = [[1, 2], [1, 3], [2, 5], [5, 10]];
const btn = (cls, text, onclick, o = {}) => h("button.btn" + cls, { type: "button", onclick, ...o }, text);
const amount = (i) => {
  const t = i.value.replace(/[$,\s]/g, "");
  return /^\d+(\.\d+)?$/.test(t) ? +t : NaN;
};
const field = (label, value, o = {}) => {
  const i = h("input", { type: "text", inputmode: "decimal", autocomplete: "off", value: value === undefined ? "" : String(value), ...o });
  const el = h("label.nt-field", h("span", label), i);
  return { el, i };
};
const row = (label, ...x) => h("div.nt-field", h("span", label), x);
const handsOf = (id) => kept().filter((x) => x.session === id);
const notesOf = (id) => toFinish().filter((x) => x.session === id);
const count = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;

/** id: a session to open, or nothing for the log. open(page) and close() move between pages. */
export function show(root, { id, open, close }) {
  let alive = true;
  let timer = 0;
  const back = (text, to = close) => h("button.btn.quiet.small.back", { type: "button", onclick: to }, icon("M15 5l-7 7 7 7"), text);
  const error = () => h("p.bad", { role: "alert" });

  function startForm() {
    const usual = /^live/.test(settings().stakes) && blinds(settings().stakes);
    const x = { sb: usual ? usual.sb : 1, bb: usual ? usual.bb : 2, n: seatsNow(null) };
    const buy = field("Buy-in, in dollars", undefined, { placeholder: String(x.bb * 100) });
    const bad = error();
    const all = STAKES.some(([a, b]) => a === x.sb && b === x.bb) ? STAKES : [[x.sb, x.bb], ...STAKES];
    const go = () => {
      const paid = amount(buy.i);
      if (!(paid > 0)) return void ((bad.textContent = "Say what you bought in for."), buy.i.focus());
      saveSession({ start: Date.now(), ...x, in: paid });
      toast("Session started");
      draw();
    };
    return h("form.nt-card", { onsubmit: (e) => (e.preventDefault(), go()) }, h("h2", "Start a session"),
      row("Stakes", seg(all.map((s) => [s.join("/"), "$" + s.join("/$")]), `${x.sb}/${x.bb}`, (v) => (([x.sb, x.bb] = v.split("/").map(Number)), (buy.i.placeholder = String(x.bb * 100))), "Stakes")),
      row("Players at the table", seg([5, 6, 7, 8].map((k) => [k, k === 8 ? "8 or 9" : k === 5 ? "5" : String(k)]), x.n, (v) => (x.n = v), "Players at the table")),
      buy.el, bad, h("button.btn.main", { type: "submit" }, "Start"));
  }

  /** Ending one, and putting an ended one right. */
  function endForm(s, done) {
    const long = !s.end && Date.now() - s.start >= LONG;
    const paid = field("Bought in for, all together", s.in);
    const out = field("Cashed out", s.out, { placeholder: "0 if you lost it all" });
    // Hours are taken from the clock and can be put right; after a session nobody ended the clock knows nothing.
    const h0 = Math.round(hours(s) * 100) / 100;
    const time = field("Hours played", long ? undefined : h0, { placeholder: "For example 4.5" });
    const bad = error();
    const go = () => {
      const [a, b, t] = [paid, out, time].map((f) => amount(f.i));
      const wrong = !(a > 0) ? [paid, "Say what you bought in for."] : !(b >= 0) ? [out, "Say what you cashed out, 0 if nothing was left."] : !(t > 0 && t <= 72) ? [time, "Say how many hours you played."] : null;
      if (wrong) return void ((bad.textContent = wrong[1]), wrong[0].i.focus());
      saveSession({ ...s, in: a, out: b, end: t === h0 && !long ? s.end || Date.now() : s.start + Math.round(t * 36e5) });
      done();
    };
    return h("form.nt-card", { onsubmit: (e) => (e.preventDefault(), go()) }, h("h2", s.end ? "Correct it" : "End the session"), long && h("p", "This one was never ended, so its hours have to come from you."), paid.el, out.el, time.el, bad,
      h("div.wrap", h("button.btn.main", { type: "submit" }, s.end ? "Save" : "End session"), btn(".quiet", "Back", draw)));
  }

  function handList(s) {
    const list = handsOf(s.id);
    const left = notesOf(s.id);
    return [left.length > 0 && h("section.nt-todo", h("h2", "To finish"), noteRows(left, { finish: (x) => finishNote(x, (k) => open("hand:" + k)).catch(() => toast("That could not be loaded. Check the connection.")), changed: draw })),
      list.length > 0 && h("section.nt-todo", h("h2", "Hands"), h("ul.nt-list", list.map((x) => {
        const jot = noteOf(keyOf(x));
        const won = jot?.won ?? (x.net === null ? null : Math.round(x.net * x.bb));
        return h("li", h("button.nt-row", { type: "button", "aria-label": `Open ${prettyAll(x.cards)}`, onclick: () => open("hand:" + keyOf(x)) }, cardRow(x.cards, { small: true }), h("span", h("b", `In ${SEATS[x.n][x.hero]}`), h("span.soft", whenSay(x.when))), wonSay(won)));
      }))),
      !list.length && !left.length && h("p.soft", s.end ? "No hands were noted in this session." : "Hands you note or enter while it runs are listed here.")];
  }

  function running(s) {
    const long = Date.now() - s.start >= LONG;
    const time = h("b.num", lasted(hours(s)));
    clearInterval(timer);
    timer = setInterval(() => (time.textContent = lasted(hours(s))), 30000);
    const slot = h("div.nt-slot");
    const more = () => {
      const f = field("Added, in dollars");
      const bad = error();
      const go = () => {
        if (!(amount(f.i) > 0)) return void (bad.textContent = "Say how much you added.");
        const now = store.get("meta", s.id) || s; // another device may have added one too
        saveSession({ ...now, id: s.id, in: now.in + amount(f.i) });
        draw();
      };
      fill(slot, h("form.nt-more", { onsubmit: (e) => (e.preventDefault(), go()) }, f.el, h("button.btn", { type: "submit" }, "Add"), bad));
      f.i.focus();
    };
    return [h("section.nt-card.nt-now", h("h2", long ? "Never ended" : "Running"), h("p", !long && [time, ", "], `${stakesSay(s)}, ${s.n === 8 ? "8 or 9" : s.n} players, in for ${dollars(s.in)}. Started ${whenSay(s.start).replace("Today, ", "at ")}.`),
      h("div.wrap", !long && btn(".main", "Quick note", () => quickNote(null, draw)), !long && btn("", "Add a buy-in", more), btn(long ? ".main" : "", "End session", () => ending(s))), slot), handList(s)];
  }
  const ending = (s) => page(endForm(s, () => (toast("Session kept"), draw())));

  function sum(list) {
    const t = totals(list);
    if (!t.n) return null;
    const big = (v, w, c) => h("div", h("dt", w), h("dd", { class: c }, v));
    return h("section.nt-sum", h("dl.bignums", big(signedDollars(t.net), t.net < 0 ? "lost" : "won", t.net > 0 ? "ok" : t.net < 0 ? "bad" : ""), big(lasted(t.hours), "played"), big(String(t.n), t.n === 1 ? "session" : "sessions")),
      h("p.soft", honestly(t)), h("p.soft", "The reviews of your hands judge your decisions, not how they turned out."));
  }

  function page(...x) {
    if (!alive) return;
    fill(root, h("div.hh.nt", back(id ? "Session log" : "My hands"), h("div.head", h("h1", id ? "Session" : "Session log")), ...x));
  }
  function draw() {
    clearInterval(timer);
    if (!alive) return; // a note was closed by leaving the page
    if (id) return one();
    const list = sessions();
    const open1 = openSession();
    const past = list.filter((s) => s.end);
    page(open1 ? running(open1) : startForm(), sum(list),
      past.length > 0 && h("section.nt-todo", h("h2", "Past sessions"), h("ul.nt-list", past.map((s) => h("li", h("button.nt-row.nt-past", { type: "button", onclick: () => open("live:" + s.id) },
        h("span", h("b", whenSay(s.start)), h("span.soft", `${stakesSay(s)}, ${lasted(hours(s))}, ${count(handsOf(s.id).length + notesOf(s.id).length, "hand")}`)), wonSay(net(s))))))));
  }
  function one() {
    const s = store.get("meta", id) && { ...store.get("meta", id), id };
    if (!s || s.kind !== "live") return page(h("p", "This session is not there any more."));
    if (!s.end) return page(running(s));
    const wipe = h("div");
    const del = btn(".quiet.small", "Delete this session", () => fill(wipe, h("p", "Delete the session? Its hands stay in My hands."), h("div.wrap", btn("", "Delete it", () => (dropSession(id), toast("Session deleted"), close())), btn(".quiet", "Keep it", () => fill(wipe, del)))));
    fill(wipe, del);
    page(h("section.nt-card", h("h2", whenSay(s.start)), h("p", `${stakesSay(s)}, ${s.n === 8 ? "8 or 9" : s.n} players, ${lasted(hours(s))}. In for ${dollars(s.in)}, out with ${dollars(s.out)}: `, wonSay(net(s)), "."),
      h("p.soft", "One session says nothing about how well you play. The hands do."), h("div.wrap", btn("", "Correct it", () => page(endForm(s, draw))))), handList(s), wipe);
  }
  draw();
  return () => ((alive = false), clearInterval(timer));
}
