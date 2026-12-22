// The Tutor screen: the chat panel of tutor.js, docked in the page. Before the first question it shows a way to
// bring a hand, starting points from the player's own results, recent chats, and what the tutor remembers.
//
//   show(el, {hand | id | ctx, ask})   open a hand, a stored chat or a context; `ask` is sent at once
import { h, fill, ago } from "./util.js";
import { go, icon } from "./app.js";
import * as store from "./store.js";
import { setSetting, settings } from "./settings.js";
import { analyse, analysisFacts, mistakeText } from "./leaks.js";
import { nextLesson } from "./learn.js";
import { cardRow } from "./table.js";
import { dropNote, dropNotes, notes } from "./coach-notes.js";
import { openBuilder, openText } from "./hand-builder.js";
import { handChat } from "./hand-chat.js";
import { Chat, chatFor, open, resume, thePanel } from "./tutor.js";

const PLUS = "M12 5v14M5 12h14";
const CARDS = "M9.5 4.5h7A1.5 1.5 0 0118 6v11.5a1.5 1.5 0 01-1.5 1.5h-7A1.5 1.5 0 018 17.5V6a1.5 1.5 0 011.5-1.5zM5 7.5v9M13 9v5M10.5 11.5h5";

let last = null; // the chat to come back to during this visit

export function show(el, opt = {}) {
  const panel = thePanel();
  const use = (c) => ((last = c), open(c));
  const bring = (hand) => use(handChat(hand, panel.chat?.versions ? null : panel.chat));
  const fresh = () => use(start());
  const tools = [
    h("button.btn.quiet.ticon", { type: "button", "aria-label": "Bring a hand", title: "Bring a hand", onclick: () => openBuilder(null, bring) }, icon(CARDS)),
    h("button.btn.quiet.ticon", { type: "button", "aria-label": "New chat", title: "New chat", onclick: fresh }, icon(PLUS)),
  ];
  el.className = "screen tutor-host"; // the name of the screen is also the class of the panel
  panel.dock(el, tools);
  const name = el.querySelector(".thead h2"); // the heading of the whole page here, of a panel elsewhere
  name?.setAttribute("aria-level", "1");

  function start() {
    const c = new Chat({ kind: "topic", title: "Ask anything", facts: [] });
    c.placeholder = "Ask anything about poker";
    c.chips = () => (c.turns.length ? ["Give me an example hand", "Give me a rule of thumb I can remember", "Make me a drill for this"] : []);
    c.blank = (off) => front(c, off);
    // Name it after the first question, so it can be found again.
    const watch = c.watch(() => {
      const q = c.turns.find((t) => t.role === "user");
      if (q) (c.title = q.text.replace(/\s+/g, " ").slice(0, 60)), watch();
    });
    return c;
  }
  /** Open a topic and ask its first question straight away. */
  const topic = (title, facts, q, off) => {
    const c = new Chat({ kind: "topic", title, facts });
    use(c);
    if (!off) c.send(q);
  };

  function front(c, off) {
    const box = h("div.tfront");
    const row = (mark, title, words, onclick) => h("li", h("button.lesson-row", { type: "button", onclick }, h("span.no", typeof mark === "string" ? icon(mark) : mark), h("span", h("b", title), h("span.soft", words))));
    const draw = () => {
      const a = analyse(store.all("sessions"));
      const points = [];
      const m = a.mistakes[0];
      if (m) points.push(row("review", "Your costliest recent mistake", mistakeText(m), () => use(new Chat({ kind: "decision" }, { attempt: m, title: mistakeText(m).split(":")[0] }))));
      const l = a.leaks[0];
      if (l) points.push(row("leak", l.title, l.detail, () => topic(l.title, analysisFacts(a), "What is behind this habit, and how do I fix it?", off)));
      const next = nextLesson();
      if (next) points.push(row("learn", `Next lesson: ${next.name}`, next.sum, () => (off ? go("learn", { lesson: next.id }) : topic(next.name, next.facts || [], "Explain the main idea of this lesson with one example hand."))));
      const recent = store.all("chats").filter((x) => x.id !== c.id && (x.turns?.length || x.hand)).sort((x, y) => (y.at || 0) - (x.at || 0)).slice(0, 3);
      const kept = notes();
      const asks = h("input", { type: "checkbox", role: "switch" });
      asks.checked = !!settings().socratic;
      asks.addEventListener("change", () => setSetting("socratic", asks.checked));
      fill(box,
        off && h("p.panel", off, " You can still bring a hand: the solver works on it without Claude."),
        h("section", h("h3", "Talk about a hand"), h("div.tbring",
          h("button.btn", { type: "button", onclick: () => openBuilder(null, bring) }, icon(CARDS), "Tap it in"),
          h("button.btn", { type: "button", onclick: () => openText(bring) }, icon("paste"), "Paste or describe"))),
        points.length > 0 && h("section", h("h3", "From your practice"), h("ul.lessons", points)),
        !m && h("p.soft", "Once you have practised a little, your own mistakes and habits show up here to talk about."),
        recent.length > 0 && h("section", h("h3", "Recent"), h("ul.lessons", recent.map((x) => row(x.hand?.cards?.length === 2 && x.hand.cards.every((y) => y >= 0 && y < 52) ? cardRow(x.hand.cards, { small: true }) : "tutor", String(x.title || "Chat"), x.at ? ago(x.at) : "", () => resume(x.id).then(() => (last = panel.chat)))))),
        kept.length > 0 && h("details.tnotes", h("summary", `What the tutor remembers about you (${kept.length})`),
          h("ul", kept.map((x) => h("li", h("span", x.text, " ", h("small.soft", ago(x.t))), h("button.btn.small.quiet", { type: "button", "aria-label": `Delete the note: ${x.text}`, onclick: () => (dropNote(x.id), draw()) }, "Delete")))),
          h("button.btn.small", { type: "button", onclick: () => (dropNotes(), draw()) }, "Delete all")),
        h("label.set-row", h("span", h("b", "Question first"), h("span", "The tutor asks you one question before it explains")), asks));
    };
    draw();
    return box;
  }

  if (opt.hand) bring(opt.hand);
  else if (opt.id) resume(opt.id).then(() => (last = panel.chat));
  else if (opt.ctx) use(chatFor(opt.ctx));
  else use(last || start());
  if (opt.ask) panel.chat.send(opt.ask);
  return () => {
    // Opened somewhere else in the meantime: come back to that one.
    if (panel.chat?.turns.length || panel.chat?.versions) last = panel.chat;
    panel.undock();
  };
}
