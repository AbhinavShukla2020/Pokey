// The Tutor screen: the chat panel of tutor.js, docked in the page. Before the first question it shows one hand to talk
// about, the player's costliest recent mistake or an empty table to put one on, and beside it questions that fit
// the player's own results, recent talks, and what the tutor remembers.
//
//   show(el, {hand | id | ctx, ask})   open a hand, a stored chat or a context; `ask` is sent at once
import { h, fill, ago } from "./util.js";
import { go, icon } from "./app.js";
import * as store from "./store.js";
import { setSetting, settings } from "./settings.js";
import { analyse, analysisFacts, mistakeText } from "./leaks.js";
import { focus, nextLesson } from "./next.js";
import { GRADES } from "./model.js";
import { pokerTable, tableTop } from "./table.js";
import { motif } from "./motif.js";
import { dropNote, dropNotes, notes } from "./coach-notes.js";
import { openBuilder, openText } from "./hand-builder.js";
import { spotTable, spotTiles, tiles, toneOf } from "./hand-strip.js";
import { handChat } from "./hand-chat.js";
import { front as more } from "./tutor-front.js";
import { Chat, chatFor, chatMark, drillsReady, open, resume, thePanel } from "./tutor.js";

const PLUS = "M12 5v14M5 12h14";
const CARDS = "M9.5 4.5h7A1.5 1.5 0 0118 6v11.5a1.5 1.5 0 01-1.5 1.5h-7A1.5 1.5 0 018 17.5V6a1.5 1.5 0 011.5-1.5zM5 7.5v9M13 9v5M10.5 11.5h5";

let last = null; // the chat to come back to during this visit

/** Words that tell of one hand the player held: two exact cards, and something that happened with them. */
const CARDS_SAID = /\b(?:[2-9TJQKA][shdc]\s?[2-9TJQKA][shdc]|(?:10|[2-9TJQKA])\s?(?:10|[2-9TJQKA])(?:s|o| suited| offsuit)|pocket \w+|([2-9TJQKA])\1)\b/i;
const TOLD = /\b(flop|turn|river|raises?|raised|calls?|called|bets?|limps?|limped|checks?|shoves?|3-?bets?)\b/gi;
export const tellsHand = (t) => t.length > 40 && CARDS_SAID.test(t) && new Set((t.match(TOLD) || []).map((x) => x.toLowerCase())).size > 1;

/** Questions to start with: about the player's habits first (leaks.js), then ones every player has. */
const ABOUT = {
  "facing-fold": "Which weak hands still call a small bet?", "facing-call": "How do I spot a bluff worth calling?", "facing-raise": "When is raising a bet better than calling?",
  "first-check": "Which hands should bet when nobody has?", "first-raise": "When is checking a good hand right?",
  "pre-fold": "Which hands should I stop folding before the flop?", "pre-call": "When is raising better than calling before the flop?", "pre-raise": "How many hands should I open from each seat?", "pre-check": "When should I raise limpers from the big blind?",
};
const ANY = ["How do I choose between calling and folding?", "When should I bet the flop?", "How do I play against two opponents?"];
function starters(a) {
  const own = a.leaks.map((l) => ABOUT[`${l.focus?.place}-${l.focus?.act}`] || (l.id === "sizing" ? "How do I choose a bet size?" : null)).filter(Boolean);
  return [...new Set([...own, ...ANY])].slice(0, 3);
}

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
    c.chips = () => (c.turns.length ? ["Give me an example hand", "Give me a rule of thumb I can remember", "Make me a drill for this"] : starters(analyse(store.all("sessions"))));
    c.blank = (off) => front(c, off);
    // A hand told in a question gets an answer from general knowledge only; the solver needs it on the table.
    c.tail = () => {
      const t = c.turns.find((x) => x.role === "user" && tellsHand(x.text));
      return t && h("div.panel.tsolve", h("p", h("b", "Want numbers for this hand?"), " An answer to typed words is general advice. Put the hand on the table and the solver works through each decision."),
        h("button.btn.small", { type: "button", onclick: () => openText(bring, t.text) }, "Work it out with the solver"));
    };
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

  const tapIn = (cls = "") => h("button.btn" + cls, { type: "button", onclick: () => openBuilder(null, bring) }, icon(CARDS), "Tap it in");
  const paste = () => h("button.btn", { type: "button", onclick: () => openText(bring) }, icon("paste"), "Paste or describe");

  /** The mistake on its table. Drawn from the stored answer at once; the seats join when the solver has the spot back. */
  function mistake(m) {
    const talk = () => use(new Chat({ kind: "decision" }, { attempt: m, title: mistakeText(m).split(":")[0] }));
    const seat = h("div.tf-felt", spotTable(m));
    drillsReady().then((x) => x?.replay?.(m)).then((d) => d?.seats && String(d.hero?.cards) === String(m.c) && String(d.board) === String(m.b || []) && fill(seat, pokerTable(d)), () => {});
    return h("section.tf-stage", { "aria-label": "Your costliest recent mistake" },
      h("div.tf-bar", h("h3", "Your costliest recent mistake"), h("p.soft", `${m.n || "A hand from practice"}, ${ago(m.t)}`)),
      seat,
      h("div.tf-dock", tiles(spotTiles(m, settings().showEv)),
        h("button.btn.main", { type: "button", onclick: talk }, "Talk it through"),
        h("p.tf-said", h("b", { class: toneOf(m.g) }, GRADES[m.g]?.label || "Mistake"), m.l >= 0.005 ? `, ${m.l.toFixed(2)} bb lost` : "")));
  }
  function empty() {
    const slot = () => h("span.tf-slot", icon(PLUS));
    return h("section.tf-stage.is-empty", { "aria-label": "Bring a hand" },
      h("div.tf-bar", h("h3", "Put a hand on the table"), h("p.soft", "One you played, or one you wonder about. The solver works through every decision in it.")),
      h("div.tf-felt", h("div.felt", tableTop(), h("button.tf-slots", { type: "button", "aria-label": "Choose your cards", onclick: () => openBuilder(null, bring) }, slot(), slot()))),
      h("div.tf-dock", h("div.tbring", tapIn(".main"), paste())));
  }

  function front(c, off) {
    const box = h("div.tfront");
    const row = (mark, title, words, onclick) => h("li", h("button.tf-row", { type: "button", onclick }, mark instanceof Node ? mark : h("span.tf-mark", icon(mark)), h("span", h("b", title), h("span.soft", words))));
    // What the mistake table is built from stays the same while notes are being deleted.
    const a = analyse(store.all("sessions"));
    const m = a.mistakes[0];
    const stage = m ? mistake(m) : empty();
    const extra = more({ off });
    const draw = () => {
      const l = a.leaks[0];
      const { lesson, planned } = nextLesson();
      const week = focus(); // the plan above may already say the same about this habit
      const next = !planned && lesson; // the plan above already names its own lesson
      const points = [
        l && !week?.why?.startsWith(l.title) && row(l.drill ? motif({ id: l.drill, street: l.focus?.street }) : "leak", l.title, l.detail, () => topic(l.title, analysisFacts(a), "What is behind this habit, and how do I fix it?", off)),
        next && row("learn", `Next lesson: ${next.name}`, next.sum, () => (off ? go("learn", { lesson: next.id }) : topic(next.name, next.facts || [], "Explain the main idea of this lesson with one example hand."))),
      ].filter(Boolean);
      const recent = store.all("chats").filter((x) => x.id !== c.id && (x.turns?.length || x.hand)).sort((x, y) => (y.at || 0) - (x.at || 0)).slice(0, 4);
      const kept = notes();
      const asks = h("input", { type: "checkbox", role: "switch" });
      asks.checked = !!settings().socratic;
      asks.addEventListener("change", () => setSetting("socratic", asks.checked));
      fill(box, stage, h("div.tf-side",
        off && h("p.panel", off, " You can still bring a hand: the solver works on it without Claude."),
        m && h("section", h("h3", "Talk about a hand"), h("div.tbring", tapIn(), paste())),
        extra.slice(0, 2),
        points.length > 0 && h("section", h("h3", m || l ? "From your practice" : "A good place to start"), h("ul.tf-rows", points)),
        recent.length > 0 && h("section", h("h3", "Recent"), h("ul.tf-talks", recent.map((x) => h("li", h("button", { type: "button", onclick: () => resume(x.id).then(() => (last = panel.chat)) }, chatMark(x), h("b", String(x.title || "Chat")), h("small.soft", x.at ? ago(x.at) : "")))))),
        extra[2],
        !m && h("p.soft", "Once you have practised a little, your own mistakes and habits show up here to talk about."),
        kept.length > 0 && h("details.tnotes", h("summary", `What the tutor remembers about you (${kept.length})`),
          h("ul", kept.map((x) => h("li", h("span", x.text, " ", h("small.soft", ago(x.t))), h("button.btn.small.quiet", { type: "button", "aria-label": `Delete the note: ${x.text}`, onclick: () => (dropNote(x.id), draw()) }, "Delete")))),
          h("button.btn.small", { type: "button", onclick: () => (dropNotes(), draw()) }, "Delete all")),
        h("label.set-row", h("span", h("b", "Question first"), h("span", "The tutor asks you one question before it explains")), asks)));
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
