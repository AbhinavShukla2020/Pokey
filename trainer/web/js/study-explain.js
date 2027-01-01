// "Why this way?" in Study, without asking: a panel under the options with the app's own reasons at once (study-say.js) and, a moment later,
// Claude's fuller ones in the same place (study-tutor.js).
//
//   const says = explains();          one for each view; says.el goes into the page
//   says.show(at, k, combo, topic, ask)   at every decision drawn; `at` as in study-say.js, topic() -> what a chat is told (facts, place,
//                                     opener), ask: a button for the foot of the panel
//   says.told(ctx)                    the same for a chat that goes on from the text on screen
//   says.hide(), says.stop()
import { h, fill } from "./util.js";
import { settings } from "./settings.js";
import { textOf } from "./setup.js";
import { leadOf } from "./study-fold.js";
import { say } from "./study-say.js";
import { explainWords } from "./beginner-view.js";
import { worded } from "./beginner-words.js";
import { keyOf, memory, requestFor, teller } from "./study-tutor.js";

const mode = () => settings().studyExplain;
let ai; // asked for when first needed: Study works without it
const claude = () => (ai ??= Promise.all([import("./ai.js"), import("./coach.js")]).then(([a, c]) => ({ ask: a.ask, aiReady: a.aiReady, noted: c.noted, resting: c.resting })));
let rested = () => false;
let can = null; // whether Claude answers here at all: without it no room is held for its words. null: not known yet
let open = null; // the panel in view
const awake = () => !document.hidden && navigator.onLine !== false && !!open?.seen();
let one = null;
function shared() {
  return (one ??= teller({
    ask: async (turns, o) => (await claude()).ask(turns, { ...o, effort: "medium" }),
    ready: async () => { const m = await claude(); rested = m.resting; can = (await m.aiReady()).ok; return can && !m.resting(); },
    full: () => mode() === "full", resting: () => rested(), noted: (e) => claude().then((m) => m.noted(e)), awake, memory: memory(),
  }));
}
const wake = () => one?.wake();
if (globalThis.document?.addEventListener) {
  document.addEventListener("visibilitychange", wake);
  globalThis.addEventListener?.("online", wake);
}

const known = new WeakMap(); // by place: the words, so that drawing the page again changes none of them
function words(at, k, c) {
  const of = at.v || at.multi || at.pf;
  if (!known.has(of)) known.set(of, new Map());
  const m = known.get(of);
  const id = `${k}|${c}|${settings().lowStakes}`;
  if (!m.has(id)) m.set(id, say(at, k, c).catch(() => null));
  return m.get(id);
}
/** How much room a full paragraph takes: held free from the start, so that nothing moves when it comes. */
const LONG = 380; // letters
const LEAD = 260; // of the idea of a range
const roomFor = (el, n) => { const s = getComputedStyle(el); const line = parseFloat(s.lineHeight); return Math.max(Math.ceil(n / Math.max(20, el.clientWidth / (parseFloat(s.fontSize) * 0.475))) * line, 3 * line + 44); }; // never less than three lines and "Read on"

export function explains() {
  const title = h("h4.sx-title");
  const by = h("span.sx-by.soft");
  const text = h("p.sx-text");
  const on = h("button.btn.quiet.small.sx-on", { type: "button", hidden: true, onclick: () => { text.style.maxHeight = ""; text.classList.remove("cut"); on.hidden = true; if (shown?.cut) put(shown.text); } }, "Read on");
  const rest = h("div.sx-rest");
  const heard = h("p.sx-heard", { role: "status" });
  if (mode() === "full") claude().then((m) => m.aiReady()).then((r) => { can = r.ok; if (!can && open === me && !shown?.better) (text.style.minHeight = ""), text.classList.remove("will"); }, () => {});
  const el = h("section.sx", { hidden: true, "aria-label": "Why it is played this way" }, h("div.sx-head", title, by), text, on, rest, heard);
  let now = 0; // the place drawn last
  let shown = null; // {x, text}
  const me = { el, seen: () => el.isConnected && !el.hidden && el.getClientRects().length > 0 };

  /** `lead`: only the first sentences, with the rest behind "Read on". `shown.text` is always the whole. */
  const put = (t, lead = false) => {
    const x = lead ? leadOf(t) : { lead: t, rest: "" };
    shown.text = t;
    shown.cut = !!x.rest;
    if (x.rest) on.hidden = false;
    fill(text, worded(textOf(shown.x?.d)(x.lead)));
    explainWords([text]);
  };
  /** Claude's words take the place of the app's. They get the room that is there; what does not fit waits behind "Read on". */
  const better = ({ state, text: t, kept }) => {
    el.setAttribute("aria-busy", String(state === "asking"));
    by.textContent = state === "asking" ? "Claude is adding to this" : state === "done" ? "Explained by Claude" : "";
    text.classList.toggle("will", state === "asking");
    if (state !== "done") return;
    const [room, tall] = [text.offsetHeight, el.offsetHeight];
    const had = !on.hidden;
    on.hidden = true;
    put(t, kept && shown.x.kind === "range");
    shown.better = true;
    if (!kept && room && text.scrollHeight > room + 3) {
      const line = parseFloat(getComputedStyle(text).lineHeight);
      on.hidden = false;
      text.classList.add("cut");
      const foot = el.offsetHeight - tall - (text.offsetHeight - room); // what the button takes comes off the text
      text.style.minHeight = "";
      text.style.maxHeight = `${Math.max(3 * line, room - foot)}px`;
    } else if (!kept && had) el.style.minHeight = `${tall}px`; // the button is gone, and what stands below stays where it is
    if (!kept) heard.textContent = "Claude's fuller explanation is there.";
  };
  const clear = () => {
    text.style.maxHeight = "";
    text.classList.remove("cut", "will");
    on.hidden = true;
    by.textContent = heard.textContent = "";
    el.removeAttribute("aria-busy");
  };
  const hide = () => {
    now++;
    shown = null;
    el.hidden = true;
    if (open === me) one?.look(null), (open = null);
  };

  return Object.defineProperties(me, Object.getOwnPropertyDescriptors({
    hide, stop: hide,
    async show(at, k = null, c = null, topic = null, ask = null) {
      if (mode() === "off") return hide();
      const mine = ++now;
      open = me;
      const id = [at.v || at.multi || at.pf, k, c];
      const same = shown && id.every((y, i) => y === shown.id[i]);
      if (!same) {
        one?.look(null);
        el.style.minHeight = el.hidden ? "" : `${el.offsetHeight}px`;
        el.classList.add("waits");
      }
      const x = await words(at, k, c);
      if (mine !== now) return;
      if (!x) return hide();
      const full = mode() === "full" && !x.uncertain && x.kind !== "set";
      if (!same) {
        clear();
        shown = { id, x };
        title.textContent = x.title;
        el.hidden = false;
        put(x.text, x.kind === "range"); // a hand picked is a question, and gets its whole answer
        fill(rest, x.change && h("p.sx-change", h("b", "What would change it "), textOf(x.d)(x.change)), x.low && h("div.sx-low", h("h5", "At low stakes"), h("p", textOf(x.d)(x.low)), h("p.soft.small", "A judgement about usual players there, not a solver result.")),
          (x.note || (x.mark && !x.marked)) && h("p.soft.small", [!x.marked && x.mark, x.note].filter(Boolean).join(" ")), ask);
        const room = full && can !== false && me.seen() && shared().may();
        text.style.minHeight = room ? `${roomFor(text, x.kind === "range" ? LEAD : LONG)}px` : "";
        text.classList.toggle("will", !!room); // faint lines where the rest will stand
        el.style.minHeight = "";
        el.classList.remove("waits");
      }
      if (!full) return void one?.look(null);
      shared().look({ key: keyOf(at, k, c, x, settings().stakes), make: () => requestFor(at, x, topic) }, (y) => mine === now && better(y));
    },
    /** The hand on screen as a decision (model.js), when the words are about one. */
    get hand() { return shown?.x.d || null; },
    told(ctx) {
      if (!shown || el.hidden) return ctx;
      // Where nothing is graded, a talk is told no costs either and cannot look them up.
      const { place, facts, ...rest } = ctx;
      const bare = shown.x.rough && facts ? { facts: facts.map((f) => f.replace(/;? ?\(?(?:Average )?EV -?[\d.]+(?: bb)?\)?/g, "")).filter((f) => !/\bEVs?\b/.test(f)).concat(shown.x.marked ? [] : "This solution is good for what to do and not exact enough to grade: call no play right or wrong and name no cost.") } : { ...(facts && { facts }), ...(place && { place }) };
      return { ...rest, ...bare, said: shown.text };
    },
  }));
}
