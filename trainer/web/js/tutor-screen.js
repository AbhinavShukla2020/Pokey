// The Tutor screen: the chat panel of tutor.js, docked in the page. Before the first question it shows one hand to talk
// about, the player's costliest recent mistake or an empty table to put one on, and beside it three ways to begin that fit
// the player's own results. The plan, quizzes, lessons and notes are behind All topics. On a phone the question box is on top.
//
//   show(el, {topics: true})   the front with All topics open
//   show(el, {hand | id | ctx, ask})   open a hand, a stored chat or a context; `ask` is sent at once
import { PLAYED, openWalk } from "./tutor-played.js";
import { cutWalk } from "./tutor-walk.js";
import { h, fill, ago } from "./util.js";
import { go, icon } from "./app.js";
import * as store from "./store.js";
import { settings } from "./settings.js";
import { unit } from "./setup.js";
import { analyse, analysisFacts, mistakeText } from "./leaks.js";
import { nextLesson } from "./next.js";
import { GRADES, labelOf } from "./model.js";
import { storedAs } from "./size-mark.js";
import { cardRow, pokerTable, tableTop } from "./table.js";
import { dropNote, dropNotes, notes } from "./coach-notes.js";
import { openBuilder, openText } from "./hand-builder.js";
import { spotTable, spotTiles, tiles, toneOf } from "./hand-strip.js";
import { handChat } from "./hand-chat.js";
import { front as more } from "./tutor-front.js";
import { Chat, chatFor, drillsReady, open, resume, thePanel } from "./tutor.js";

const PLUS = "M12 5v14M5 12h14";
const CARDS = "M9.5 4.5h7A1.5 1.5 0 0118 6v11.5a1.5 1.5 0 01-1.5 1.5h-7A1.5 1.5 0 018 17.5V6a1.5 1.5 0 011.5-1.5zM5 7.5v9M13 9v5M10.5 11.5h5";

let last = null; // the chat to come back to during this visit
export const place = () => (thePanel().chat?.turns.length ? { id: thePanel().chat.id } : null);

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
const LIVE = "How do I play against people who limp?";
/** [{q, l}]: `l` is the habit a question comes from. */
function starters(a) {
  const own = a.leaks.map((l) => ({ l, q: ABOUT[`${l.focus?.place}-${l.focus?.act}`] || (l.id.startsWith("sizing") ? "How do I choose a bet size?" : null) })).filter((x) => x.q);
  const any = [...(/^live/.test(settings().stakes) ? [LIVE] : []), ...ANY].map((q) => ({ q }));
  return [...own, ...any].filter((x, i, l) => l.findIndex((y) => y.q === x.q) === i);
}
let topicsOpen = false; // all topics stay open until the player folds them away

export function show(el, opt = {}) {
  const panel = thePanel();
  const use = (c) => ((last = c), open(c));
  if (opt.topics) topicsOpen = true;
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
    c.chips = () => (c.turns.length ? ["Give me an example hand", "Give me a rule of thumb I can remember", "Make me a drill for this"] : []); // before the first question the front has its own
    c.blank = (off) => front(c, off);
    // A hand told in a question is worked out by a tool (tutor-tools.js), or, when Claude did not use it, from the table.
    c.tail = () => {
      if (c.told) return h("div.panel.tsolve", h("p", h("b", "This hand is worked out."), " Put it on the table to step through every decision."),
        h("button.btn.small", { type: "button", onclick: () => bring(c.told) }, "Put it on the table"));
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
    drillsReady().then((x) => x?.replay?.(m)).then((d) => d?.seats && String(d.hero?.cards) === String(m.c) && String(d.board) === String(m.b || []) && fill(seat, pokerTable(d, { num: unit().num })), () => {});
    return h("section.tf-stage", { "aria-label": "Your costliest recent mistake" },
      h("div.tf-bar", h("h3", "Your costliest recent mistake"), h("p.soft", `${m.n || "A hand from practice"}, ${ago(m.t)}`)),
      seat,
      // A phone has no room for the table: the same cards in one row.
      h("div.tf-cards", { "aria-hidden": "true" }, m.c?.length === 2 && cardRow(m.c), m.p && h("b", String(m.p)), m.b?.length > 0 && cardRow(m.b)),
      h("div.tf-dock", tiles(spotTiles(m, settings().showEv)),
        h("button.btn.main", { type: "button", onclick: talk }, "Talk it through"),
        h("p.tf-said", h("b", { class: toneOf(storedAs(m)) }, GRADES[m.g] ? labelOf(storedAs(m)) : "Mistake"), m.l >= 0.005 ? `, ${unit().money ? unit().say(m.l) : `${m.l.toFixed(2)} bb`} lost` : "")));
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
    const a = analyse(store.all("sessions"));
    const m = a.mistakes[0];
    const stage = m ? mistake(m) : empty();
    const ask = ({ q, l }) => (l ? topic(l.title, analysisFacts(a), q, off) : c.send(q));
    const line = (title, words, onclick, cls = "") => h("li", { class: cls }, h("button.tf-ask", { type: "button", onclick }, h("span", h("b", title), words && h("span.soft", words)), icon("next")));
    // Three ways to begin that fit this player now. What the table beside them shows is named here only where there is no table.
    const asks = off ? [] : starters(a).slice(0, 3).map((x, i) => line(x.q, x.l && `From your practice: ${x.l.title[0].toLowerCase()}${x.l.title.slice(1)}`, () => ask(x), i === 1 ? "tf-wide" : ""));
    const quiz = line("Quiz me on what I miss most", "Real spots, graded by the solver", () => import("./tutor-quiz.js").then((x) => x.startQuiz("mix")));
    const hand = m && line("Tap in a hand you played", "The solver works through every decision in it", () => openBuilder(null, bring));
    const mine = !m && line("Tap in a hand you played", "The solver works through every decision in it", () => openBuilder(null, bring), "tf-phone");
    const walk = line("Walk through a whole hand", "You decide on every street, the solver answers", () => import("./tutor-walk.js").then((x) => x.startWalk()));
    const own = line("Go through a hand you played", "Your decisions, the solver's beside them", () => c.send(PLAYED));
    // A walk that was cut off, through an own hand or one against the solver, by a reload or another screen, goes on at its decision.
    const [mineCut, whole] = [openWalk(), cutWalk()];
    const cut = whole && !(mineCut?.when > whole.when) ? whole : mineCut;
    const back = cut && line("Go on with your hand", cut === mineCut ? `${cut.title}, decision ${cut.at}` : `A whole hand against the solver, step ${cut.n}`, () => resume(cut.id).then(() => (last = panel.chat)));
    // The tutor asks: the one thing here that needs no idea of what to ask, so it comes first.
    const me = line("Ask me about a hand", "The tutor puts the questions: your play, your reason, then one step deeper", () => import("./tutor-ask.js").then((x) => x.startCoach()), "tf-coach");
    const fits = h("ul.tf-asks", back, me, mine, asks[0] || quiz, asks[1]); // the whole hand to walk through waits under All topics
    const { lesson, planned } = nextLesson();
    const next = !planned && lesson; // the plan already names its own lesson
    const [plan, quizzes, look] = more({ off });
    const kept = h("div");
    const notesPart = () => {
      const l = notes();
      fill(kept, l.length > 0 && h("details.tnotes", h("summary", `What the tutor remembers about you (${l.length})`),
        h("ul", l.map((x) => h("li", h("span", x.text, " ", h("small.soft", ago(x.t))), h("button.btn.small.quiet", { type: "button", "aria-label": `Delete the note: ${x.text}`, onclick: () => (dropNote(x.id), notesPart()) }, "Delete")))),
        h("button.btn.small", { type: "button", onclick: () => (dropNotes(), notesPart()) }, "Delete all")));
    };
    notesPart();
    const all = h("div.tf-all", { id: "tf-all", hidden: !topicsOpen },
      plan, quizzes, look,
      h("section", h("h3", "More to talk about"), h("ul.tf-asks",
        walk, own, hand,
        line("Paste or describe a hand", "From a site, or in your own words", () => openText(bring), m ? "" : "tf-phone"),
        next && line(`Next lesson: ${next.name}`, next.sum, () => (off ? go("learn", { lesson: next.id }) : topic(next.name, next.facts || [], "Explain the main idea of this lesson with one example hand."))))),
      kept);
    const toggle = h("button.morerow", { type: "button", "aria-expanded": String(topicsOpen), "aria-controls": "tf-all", onclick: () => {
      topicsOpen = !topicsOpen;
      toggle.setAttribute("aria-expanded", String(topicsOpen));
      all.hidden = !topicsOpen;
    } }, h("span", h("b", "All topics"), h("small", "This week's plan, quizzes and lessons")), icon("next"));
    fill(box, stage, h("div.tf-side", off && h("p.panel", off, " You can still bring a hand: the solver works on it without Claude."), fits, toggle, all));
    return box;
  }

  if (opt.hand) bring(opt.hand);
  else if (opt.id) resume(opt.id).then(() => (last = panel.chat));
  else if (opt.ctx) use(chatFor(opt.ctx));
  else use((!opt.topics && last) || start());
  if (opt.ask) panel.chat.send(opt.ask);
  return () => {
    // Opened somewhere else in the meantime: come back to that one.
    if (panel.chat?.turns.length || panel.chat?.versions) last = panel.chat;
    panel.undock();
  };
}
