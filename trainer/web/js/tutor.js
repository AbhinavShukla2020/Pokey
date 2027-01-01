// The tutor: a chat about one hand or topic, beside the page on a computer and over it on a phone.
//
//   openTutor(ctx)          opens the panel. The same hand opens the same chat again.
//   tutorButton(ctx, label) a button that does so
//   explainInline(ctx)      a short explanation written in place, with a way to carry on in the chat
//   ctx: {kind: "decision", decision, chosen, sm: 1 when the answer had no size} or {kind: "topic", title, facts: [string], opener, place}
//        place: the spot a topic is about, so pictures can show it: {line, stack, players} before the flop,
//        {flop, steps} for a stored flop, and {tree, steps, names, title} for one solved here (that is not stored)
//
// A chat lives apart from the panel, so closing the panel does not lose an answer on its way.
import { h, fill, toast, uid, ago } from "./util.js";
import { className, classOf } from "./cards.js";
import { cardRow } from "./table.js";
import { attempt } from "./model.js";
import { plays, unit } from "./setup.js";
import * as store from "./store.js";
import { settings } from "./settings.js";
import { aiReady, ask } from "./ai.js";
import { noteLines } from "./coach-notes.js";
import { RULES, decisionFacts, gather, holeCards, suggestions, toolSay, toolsFor } from "./tutor-facts.js";
import { FOLLOW_HELP, followUps, plainText } from "./tutor-marks.js";
import { atOdds, doubts } from "./tutor-check.js";
import { checkTool, helpFor, render, shownNote, tidy } from "./tutor-show.js";
import { isBeginner } from "./beginner.js";
import { TEACH } from "./beginner-words.js";
import { cameBack } from "./tutor-cards.js";
import * as more from "./tutor-more.js";
import { planLines, playerTools } from "./tutor-tools.js";

const SEND = "M12 20V5M6 11l6-6 6 6";
const CLOSE = "M6 6l12 12M18 6L6 18";
const LIST = "M4 6h16M4 12h16M4 18h10";
const STOP = "M8 8h8v8H8z";
const LATEST = "M12 5v13M6 12.5l6 6 6-6";
const WARN = "M12 8v5M12 16.2v.2M12 3.5a8.5 8.5 0 100 17 8.5 8.5 0 000-17z";
const TALK = "M5.5 4.5h13A1.5 1.5 0 0120 6v9a1.5 1.5 0 01-1.5 1.5H12L7.5 20v-3.5h-2A1.5 1.5 0 014 15V6a1.5 1.5 0 011.5-1.5zM8.5 9h7M8.5 12.3h4.5";
function svg(d) {
  const s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  s.setAttribute("viewBox", "0 0 24 24");
  s.setAttribute("class", "ico");
  s.setAttribute("aria-hidden", "true");
  const p = document.createElementNS(s.namespaceURI, "path");
  p.setAttribute("d", d);
  s.append(p);
  return s;
}
const limit = (p, ms, other) => Promise.race([Promise.resolve(p).catch(() => other), new Promise((r) => setTimeout(() => r(other), ms))]);

/* ---------- drills Claude proposes ---------- */

let drillsModule;
/** The practice module, or null while it is missing. */
export const drillsReady = () => (drillsModule ??= import("./drills.js").then((m) => (typeof m.validateSpec === "function" ? m : null)).catch(() => null));

const MAX_CARDS = 4;
/** The tool that lets Claude put a drill in front of the player. onSpec(spec) gets only checked ones. */
export async function drillTool(onSpec) {
  const m = await drillsReady();
  if (!m) return null;
  let shown = 0;
  const help = typeof m.SPEC_HELP === "string" ? m.SPEC_HELP : JSON.stringify(m.SPEC_HELP || "");
  // The full format does not fit in a description of 1 KB; it travels in the first message instead.
  return {
    name: "create_drill",
    help,
    description: "Propose a practice drill. The app checks `spec` and shows the player a card with Start and Save; nothing starts or is saved until they tap. The fields of `spec` are described under \"Drill format\" in the first message. If the spec is wrong you get the reason back: correct it and call again. Call once per drill.",
    inputSchema: { type: "object", properties: { spec: { type: "object", description: "The drill, following the drill format." } }, required: ["spec"] },
    async execute(input) {
      if (shown >= MAX_CARDS) throw new Error("Enough drills are on screen already. Finish your answer.");
      const raw = input.spec && typeof input.spec === "object" ? input.spec : input;
      if (!raw || Array.isArray(raw) || !Object.keys(raw).length || JSON.stringify(raw).length > 6000) throw new Error("Give `spec` as one small object. " + help.slice(0, 1500));
      const v = await m.validateSpec(raw);
      if (!v?.ok) throw new Error(`That drill does not work: ${v?.error || "it does not follow the format"} Correct it and call create_drill again.`);
      shown++;
      onSpec(v.spec || raw);
      const says = m.sureSays?.(m.sureOf(v.spec || raw), v.spec || raw) || "";
      return { shown: true, name: (v.spec || raw).name, note: `The player sees a card with Start and Save. It has not started.${says && ` The card also says, because the setting Every kind of spot is off: "${says}" The player can still have all of it dealt.`}` };
    },
  };
}
export const drillHelp = (tool) => (tool ? `\n\nDrill format, for create_drill:\n${tool.help}` : "");

const sameSpec = (a, b) => JSON.stringify(a) === JSON.stringify(b);
/** A proposed drill. Starting and saving both need a tap. */
export function drillCard(spec, by = "tutor", onStart) {
  const list = (v) => (Array.isArray(v) ? v.join(", ") : v);
  const said = (v) => (typeof v === "string" || typeof v === "number" || (Array.isArray(v) && v.every((x) => typeof x !== "object")) ? String(list(v)) : "");
  const bits = [said(spec.street), said(spec.hero) && said(spec.hero) + (said(spec.villain) ? ` against ${said(spec.villain)}` : ""), { 1: "easier hands", 3: "close decisions" }[spec.difficulty]].filter((x) => x && x.length < 60);
  const saved = store.all("meta").some((d) => d.kind === "drill" && sameSpec(d.spec, spec));
  const save = h("button.btn.small", {
    type: "button", disabled: saved,
    onclick() {
      store.put("meta", "drill-" + uid(), { kind: "drill", spec, created: Date.now(), by });
      save.disabled = true;
      save.textContent = "Saved";
      toast("Saved to your drills");
    },
  }, saved ? "Saved" : "Save");
  const sure = h("p.soft", { hidden: true });
  drillsReady().then((m) => {
    const v = m?.validateSpec(spec);
    const says = v?.ok && m.sureSays?.(m.sureOf(v.spec || spec), v.spec || spec);
    if (says) fill(sure, h("small", says)), (sure.hidden = false);
  });
  return h("div.drillcard",
    h("h4", String(spec.name || "Practice drill")),
    spec.blurb && h("p", String(spec.blurb)),
    bits.length > 0 && h("p.soft", h("small", bits.join(", ").replace(/^./, (c) => c.toUpperCase()))), sure,
    h("div.wrap", h("button.btn.small.main", {
      type: "button",
      async onclick() {
        onStart?.();
        const { go } = await import("./app.js");
        go("practice", { spec });
      },
    }, "Start"), save));
}

/* ---------- one chat ---------- */

const FIRST = "Everything below comes from the app, not from the player.";

/** Errors after which another question to Claude would meet the same one. */
const NO_ANSWER = new Set(["offline", "day_limit", "rate_limited"]);

export class Chat {
  constructor(ctx, saved) {
    this.ctx = ctx;
    this.id = saved?.id || uid();
    this.turns = (saved?.turns || []).filter((t) => t && (t.role === "user" || t.role === "assistant") && typeof t.text === "string").map((t) => ({ ...t }));
    this.facts = Array.isArray(saved?.facts) ? saved.facts.map(String) : null;
    this.attempt = saved?.attempt || null;
    this.title = saved?.title || "";
    this.live = null; // the answer being written: {text, status, drills, since}
    this.error = null;
    this.watchers = new Set();
    this.ready = null;
    this.quiet = false;
    this.place = ctx.place || saved?.place || null;
    this.table = saved?.table || (saved?.turns ? 6 : settings().seats || 6); // a chat keeps the table its lines were written for
    if (ctx.kind === "topic") {
      this.title ||= ctx.title || "Poker question";
      this.facts ||= (ctx.facts || []).map(String);
    } else if (ctx.decision) {
      const d = ctx.decision;
      const cs = holeCards(d);
      this.title ||= [cs && className(classOf(...cs)), d.title].filter(Boolean).join(", ") || "A hand";
      if (!this.attempt && cs && d.acts[ctx.chosen]) this.attempt = attempt(d, ctx.chosen, ctx.sm ? { sm: 1 } : {});
    }
  }

  /** Slow facts, looked up once. A chat from storage gets its hand back so the solver can be asked again. */
  prepare() {
    return (this.ready ??= (async () => {
      const d = this.ctx.decision;
      if (d && !this.facts) this.facts = decisionFacts(d, this.ctx.chosen, await limit(gather(d, this.ctx.chosen, { simple: this.ctx.sm, sized: this.ctx.sized }), 12000, []), { simple: this.ctx.sm });
      else if (!d && this.attempt) await limit(this.rebuild(), 8000, null);
      this.facts ||= [];
      if (this.ctx.decision?.street) this.planned = await limit(planLines(this.ctx.decision), 3000, []).catch(() => []);
      this.tell();
    })());
  }

  /** Get the hand of a stored chat back from the solver. A turn or river may take longer than an answer can wait. */
  rebuild() {
    return (this.back ??= drillsReady().then((m) => m && m.replay(this.attempt).then((d) => m.withAnswer(d, this.attempt))).then((d) => {
      if (d?.acts && !this.ctx.decision) this.ctx = { kind: "decision", decision: d, chosen: d.did ?? this.attempt.a, ...(this.attempt.sm && { sm: 1 }) };
    }).catch(() => {}));
  }
  /** What came of the markers in one answer: {marker: {say, ...}} */
  shownIn(i) {
    return (this.turns[i] || (i === this.turns.length ? this.live : null))?.shown;
  }
  /** The decision one answer is about when it is not the chat's own hand: a quiz question or a step of a hand. */
  async aboutIn(i) {
    const a = (this.turns[i] || (i === this.turns.length ? this.live : null))?.about;
    if (!a?.k) return null;
    const key = `${a.k} ${a.c} ${a.a}`;
    const m = (this.abouts ??= new Map());
    if (!m.has(key)) m.set(key, drillsReady().then((x) => x && x.replay(a).then((d) => x.withAnswer(d, a))).then((d) => (d?.acts ? { decision: d, chosen: d.did ?? a.a } : null)).catch(() => null));
    return m.get(key);
  }
  /** Remember a decision that is at hand, so that nothing has to be solved again. Gives back what is stored with the turn. */
  about(at) {
    if (!at?.record) return null;
    const a = at.record;
    if (at.decision) (this.abouts ??= new Map()).set(`${a.k} ${a.c} ${a.a}`, Promise.resolve({ decision: at.decision, chosen: at.chosen }));
    return a;
  }
  noteShown(i, src, x) {
    const t = this.turns[i] || (i === this.turns.length ? this.live : null);
    if (!t) return;
    const was = t.shown?.[src];
    const now = { ...was, ...x };
    if (JSON.stringify(was) === JSON.stringify(now)) return;
    (t.shown ??= {})[src] = now;
    if (this.turns[i]) clearTimeout(this.later), (this.later = setTimeout(() => this.save(), 400));
  }

  watch(f) {
    this.watchers.add(f);
    return () => this.watchers.delete(f);
  }
  tell() {
    this.watchers.forEach((f) => f());
  }
  /** The player deleted it: what is still on its way must not bring it back. */
  forget() {
    this.gone = true;
    clearTimeout(this.later);
    this.stop();
  }
  save() {
    if (this.gone) return;
    // An explanation under a result is kept only once the player carries on from it.
    if (this.quiet || !this.turns.some((t) => t.role === "assistant")) return;
    store.put("chats", this.id, {
      title: this.title, table: this.table, facts: this.facts || [], turns: this.turns.map(({ note, ...t }) => t), ...this.extra?.(), ...(this.attempt && { attempt: this.attempt }),
      ...((this.place?.line || this.place?.flop) && { place: (({ line, stack, players, flop, steps, k }) => ({ ...(k !== undefined && { k }), ...(line ? { line, stack, players } : { flop, steps }) }))(this.place) }),
    });
  }

  /** What is known about the player, as it was when the talk began. It changes with every answer, and a changed first message is read and paid for afresh. */
  lasting() {
    return (this.known ??= [...noteLines(), ...more.lines(this), ...(this.planned || [])]);
  }
  /** Everything Claude may look up in this chat. `index`: the turn being written. */
  toolList(drill, index = this.turns.length, at = null) {
    const own = at?.decision ? { kind: "decision", decision: at.decision, chosen: at.chosen } : { ...this.ctx, place: this.place };
    return [...toolsFor(own, { seats: this.table }), ...(this.tools?.() || []), ...playerTools(this), checkTool(this, index), drill].filter(Boolean);
  }

  messages(drill, note) {
    const head = `${RULES(plays())}\n\n${(this.teach ??= isBeginner() ? `${TEACH}\n\n` : "")}${this.help || ""}${drillHelp(drill)}\n\n${FOLLOW_HELP}\n\n${FIRST}\n\nFacts about ${this.ctx.kind === "topic" ? `the topic "${this.title}"` : "the hand"}:\n${[...this.facts, ...(this.more?.() || []), ...this.lasting()].map((f) => "- " + f).join("\n") || "- None given."}`;
    const rules = RULES(plays()).length;
    const out = [{ role: "user", content: head, fixed: rules }]; // the part before `fixed` is the same in every chat
    let cards = null;
    let shown = "";
    for (const t of this.turns) {
      if (t.off) continue;
      let content = t.text;
      if (t.role === "user" && cards) content = `[From the app: the drills on screen are ${cards}]\n\n${content}`;
      if (t.role === "user" && t.aside) content = `[From the app: ${t.aside}]\n\n${content}`;
      if (t.role === "user" && shown) content = `${shown}\n\n${content}`;
      shown = t.role === "assistant" ? [shown, shownNote(t)].filter(Boolean).join("\n") : "";
      cards = t.role === "assistant" && t.drills?.length ? JSON.stringify(t.drills) : t.role === "user" ? null : cards;
      if (t.role === "assistant" && t.next?.length) content += `\n\nFollow-ups: ${t.next.join(" | ")}`; // as it was written, so that the habit stays
      if (t.role === "assistant" && t.loose?.length) shown += `${shown ? "\n" : ""}[From the app: it did not find these figures of your last answer in the facts or lookups: ${t.loose.join(", ")}. The player was told so. Do not repeat them as facts.]`;
      out.push({ role: t.role, content: t.role === "user" ? "The player asks: " + content : content });
      // What the app added stays where it was: a talk that only grows can be read from the cache.
      if (t.role === "user" && t.note) out.push({ role: "user", content: t.note });
    }
    if (note && note !== this.turns.at(-1)?.note) out.push({ role: "user", content: note });
    return out;
  }

  /** Ask a question. `note` adds an instruction the player does not see. */
  async send(text, { note, effort = "high", lookups = true, lead, app } = {}) {
    if (this.live || !text.trim()) return;
    this.gone = false; // asking on makes it a chat again
    if (!app) this.upTo = null, this.fresh = true; // a new question of the player's brings the view along; the app speaking up about a card (app) does not
    this.turns.push({ role: "user", text: text.trim().slice(0, 4000), ...(lead && { lead: true }), ...(this.aside && { aside: this.aside }) }); // lead: asked by the app; aside: what happened on the page since
    this.aside = null;
    const own = !note && more.reply(this.turns.at(-1).text, this);
    if (own) {
      this.error = null;
      this.quizOver = !!own.over;
      const about = this.about(own.about);
      this.turns.push({ role: "assistant", text: own.text, shown: own.shown || {}, ...(about && { about }) });
      this.save();
      return this.tell();
    }
    await this.answer({ note, effort, lookups });
  }
  /** Figures and claims in an answer that nothing the app knows supports: {loose, misread, odds}, kept with the turn. */
  check(text, looked, at) {
    const d = at?.decision || this.ctx.decision;
    const given = [...(this.facts || []), ...(this.more?.() || []), ...this.lasting(), ...looked];
    for (const t of this.turns) {
      if (t.role === "assistant" && t.loose) continue;
      given.push(t.text, t.note || "", t.aside || "", ...Object.values(t.shown || {}).flatMap((x) => [x?.say, x?.tip, ...(Array.isArray(x?.lines) ? x.lines : []), ...(Array.isArray(x?.nums) ? x.nums : [])]).filter((x) => typeof x === "string"));
    }
    const u = this.versions ? this.versions[0].hand.cur && this.versions[0].hand.bb : d && unit().money && unit().size;
    // Later answers may be about another hand, so only the first is held against the grade.
    const odds = !at && d && this.turns.length < 2 ? atOdds(text, d, this.ctx.chosen, { simple: this.ctx.sm }) : null;
    return { ...doubts(text, { given, looked, hole: d && holeCards(d), board: d?.board, unit: u || 0 }), ...(odds && { odds }) };
  }
  /** Answer the last question again, dropping what came of the first try. */
  retry() {
    if (this.live) return;
    if (this.turns.at(-1)?.role === "assistant") this.turns.pop();
    if (this.turns.at(-1)?.role === "user") return this.answer(this.last || {});
  }
  stop() {
    this.control?.abort();
  }

  async answer({ note, effort = "high", lookups = true }) {
    this.last = { note, effort, lookups };
    this.error = null;
    const control = (this.control = new AbortController());
    const live = (this.live = { text: "", status: "", drills: [], shown: {}, since: Date.now() });
    this.tell();
    this.save(); // a chat that is kept already keeps this question too, whatever becomes of the page before the answer is there
    const question = this.turns.at(-1);
    const keep = (text, extra) => {
      const said = followUps(text);
      const t = tidy(said.text).trim();
      // Markers that were only tried out are not on screen.
      for (const k of Object.keys(live.shown)) if (!t.replace(/\s+/g, " ").includes(k)) delete live.shown[k];
      if (t || live.drills.length) this.turns.push({ role: "assistant", text: t || "Here is a drill for this.", shown: live.shown, ...(live.drills.length && { drills: live.drills }), ...(said.next.length && { next: said.next.map(tidy) }), ...(live.about && { about: live.about }), ...this.check(t, looked, at), ...extra });
    };
    const looked = []; // what lookups gave back
    let at = null; // the quiz question or step of a hand this is about
    try {
      await Promise.race([this.prepare(), new Promise((r) => control.signal.addEventListener("abort", r, { once: true }))]);
      if (control.signal.aborted) throw { code: "cancelled" }; // stopped before the facts were there
      if (!note && !control.signal.aborted) {
        at = await limit(more.aside(this), 9000, null);
        if (at?.note) note = at.note;
        live.about = this.about(at);
      }
      if (note) question.note = note;
      const drill = lookups ? await drillTool((spec) => { live.drills.push(spec); this.tell(); }) : null;
      const tools = (lookups ? this.toolList(drill, this.turns.length, at) : []).map((t) => ({ ...t, execute: async (input) => {
        const r = await t.execute(input);
        looked.push(typeof r === "string" ? r : JSON.stringify(r));
        return r;
      } }));
      this.help = await limit(helpFor(this.ctx, this.place, this.table), 5000, "");
      const r = await ask(this.messages(drill, note), {
        signal: control.signal, effort, tools,
        onText: (t) => { if (!control.signal.aborted) { live.text = followUps(t, true).text; live.status = ""; this.tell(); } },
        onTool: (name, input) => { live.status = toolSay(name, input); this.tell(); },
      });
      keep(r.text, { ...(r.truncated && { cut: true }), ...(r.model ? {} : { other: true }) });
    } catch (e) {
      if (this.dropped) this.turns = [];
      else if (e.code === "refused") question.off = true;
      else keep(e.text || (e.code === "cancelled" ? live.text : ""), { cut: true });
      this.error = this.dropped ? null : { code: e.code, message: e.code === "cancelled" ? "Stopped." : e.message || "The answer was interrupted.", retry: e.code === "cancelled" || !!e.retry, off: !!e.off };
      if (!e.code) console.error(e);
    }
    this.live = null;
    this.dropped = false;
    this.save();
    more.after(this);
    this.tell();
  }
}

/* ---------- drawing a chat ---------- */

const flat = (t) => t.replace(/[*_`#|]/g, "").replace(/\s+/g, " ").trim();

/** What stands before a stored chat in a list: the two cards it is about, or a speech bubble. */
export function chatMark(doc) {
  const cs = doc.hand?.cards || doc.attempt?.c;
  const ok = Array.isArray(cs) && cs.length === 2 && cs.every((c) => Number.isInteger(c) && c >= 0 && c < 52);
  return h("span.tmark", ok ? cardRow(cs, { small: true }) : svg(TALK));
}

/** `o` goes on to render(): {chat, index, keep, leave} */
export function bubble(t, onStart, o) {
  if (t.role === "user") return h("div.say.you", h("p", t.text));
  return h("div.say", render(t.text, o), (t.drills || []).map((s) => drillCard(s, "tutor", onStart)),
    t.misread && h("p.tdoubt", `Careful, the answer names another hand than yours. By the cards you have ${t.misread}.`),
    t.odds && h("p.tdoubt", `Careful, this does not match the grade. The solver's grade for your choice is ${t.odds}.`),
    t.loose?.length > 0 && h("p.tdoubt", `Not found in the solver's data: ${t.loose.slice(0, 3).join(", ")}${t.loose.length > 3 ? " and more" : ""}. Take ${t.loose.length > 1 ? "these" : "this"} as the tutor's own estimate.`),
    t.cut && h("p.tdoubt", "This answer was cut off before its end."),
    t.other && h("p.soft", h("small", "Another Claude model answered this one, not Opus 5.6.")));
}

/** A live answer that repaints at most once a frame and says what it is doing before the first word. */
export function liveView(chat, onStart, o = {}) {
  const at = { chat: chat instanceof Chat ? chat : null, index: chat.turns?.length || 0, ...o, live: true };
  const text = render("", at);
  const cards = h("div.stackv");
  const status = h("p.thinking", { role: "status" });
  const el = h("div.say.live", text, cards, status);
  let drawn = null;
  let queued = false;
  const paint = () => {
    queued = false;
    const l = chat.live;
    if (!l) return;
    if (l.text !== drawn) render((drawn = l.text), { ...at, into: text });
    while (cards.children.length < l.drills.length) cards.append(drillCard(l.drills[cards.children.length], "tutor", onStart));
    const words = l.status || (l.text ? "" : Date.now() - l.since > 60000 ? "Still thinking. You can stop and ask in other words" : Date.now() - l.since > 9000 ? "Thinking. This can take up to a minute" : "Thinking");
    if (status.textContent !== words) status.textContent = words;
    status.hidden = !words;
  };
  paint();
  return { el, paint, update() { if (!queued) queued = true, requestAnimationFrame(paint); } };
}

/* ---------- the panel ---------- */

let panel;
const phone = matchMedia("(max-width: 760px)");

function build() {
  const title = h("p.tsub.soft");
  const log = h("div.tlog", { tabindex: 0, role: "region", "aria-label": "Conversation" });
  const chips = h("div.tchips");
  const input = h("textarea", { rows: 1, placeholder: "Ask about this hand", "aria-label": "Your question", enterkeyhint: "send", maxlength: 4000 });
  const sendBtn = h("button.btn.main.tsend", { type: "submit", "aria-label": "Send" });
  const form = h("form.tform", { onsubmit: (e) => { e.preventDefault(); submit(); } }, input, sendBtn);
  const said = h("p.sr", { role: "status" });
  const listBtn = h("button.btn.quiet.ticon", { type: "button", "aria-label": "Past chats", title: "Past chats", onclick: () => (view === "list" ? show("chat") : show("list")) }, svg(LIST));
  const el = h("section.tutor", { role: "dialog", "aria-label": "Tutor", hidden: true },
    h("header.thead", h("div.grow", h("h2", "Tutor"), title), listBtn,
      h("button.btn.quiet.ticon", { type: "button", "aria-label": "Close the tutor", title: "Close (Esc)", onclick: () => close() }, svg(CLOSE))),
    log, chips, form, said);
  const pin = h("div.ttop");
  log.before(pin);
  const jump = h("button.btn.small.tjump", { type: "button", hidden: true, onclick: () => ((stick = true), log.scrollTo({ top: log.scrollHeight, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" })) }, svg(LATEST), "Latest");
  log.after(h("div.tjump-at", jump));
  const scrim = h("div.tscrim", { hidden: true, onclick: () => close() });
  document.body.append(scrim, el);

  let chat;
  let unwatch;
  let view = "chat";
  let live;
  let before; // what had focus when the panel opened
  let off = ""; // why the tutor cannot answer at the moment
  let drills = false;
  let stick = true;
  let extras = []; // buttons of the Tutor screen
  let docked = false; // part of the Tutor screen rather than over another one
  let keep = new Map(); // the pictures of this chat, handed on when it is drawn anew
  const leaving = () => phone.matches && close();
  /** Off to another screen from a link in the chat; gives back the way to return to this very place. */
  const leave = () => {
    const [c, top] = [chat, log.scrollTop];
    leaving();
    return () => (el.hidden || chat !== c) && api.open(c, top);
  };

  const grow = () => {
    input.style.height = "auto";
    input.style.height = Math.min(input.scrollHeight + 2, 140) + "px";
  };
  const below = () => log.scrollHeight - log.scrollTop - log.clientHeight;
  const far = () => (jump.hidden = view === "list" || below() < 140 || el.classList.contains("at-front"));
  /** To the end, but never past the beginning of the newest answer: a long one is read from its top. */
  const down = (force) => {
    if (force) log.scrollTop = log.scrollHeight;
    else if (stick) {
      const said = [...log.querySelectorAll(":scope>.say")];
      const asked = said.findLastIndex((x) => x.classList.contains("you"));
      const from = said[asked + 1] && (said[asked]?.offsetHeight < log.clientHeight / 3 ? said[asked] : said[asked + 1]);
      const top = from ? from.getBoundingClientRect().top - log.getBoundingClientRect().top + log.scrollTop - 14 : Infinity;
      log.scrollTop = Math.min(top, log.scrollHeight);
      const over = chat?.upTo?.isConnected ? log.getBoundingClientRect().top + 12 - chat.upTo.getBoundingClientRect().top : 0; // an answered quiz card stays in view
      if (over > 0) log.scrollTop -= over;
    }
    far();
  };
  log.addEventListener("scroll", () => ((stick = below() < 60), far()), { passive: true });
  let strips = null; // hand-strip.js, which needs the page around it
  import("./hand-strip.js").then((m) => ((strips = m), chat && view === "chat" && !el.hidden && pinned()), () => {});
  /** The hand of the chat beside or above the talk: one the player brought, or the spot it began with. */
  function pinned() {
    const own = !chat.versions && strips && (chat.ctx.decision || chat.attempt) ? (chat.spot ??= strips.spotStrip(chat)) : null;
    const strip = chat.strip?.() || own?.el || null;
    const fresh = pin.firstChild !== strip;
    if (fresh) fill(pin, strip);
    el.classList.toggle("has-hand", !!strip);
    el.classList.toggle("has-spot", !!own);
    // How it is drawn depends on where it stands.
    if (own) own.draw();
    else if (fresh) chat.bar?.draw();
  }

  function submit(text) {
    const t = (text ?? input.value).trim();
    if (chat.live) return text === undefined ? chat.stop() : undefined;
    if (!t || (off && !more.reply(t, chat))) return;
    if (text === undefined) input.value = "", grow();
    stick = true;
    chat.send(t);
  }

  let allOf = null; // the chat whose further questions were asked for
  function controls() {
    const busy = !!chat.live;
    fill(sendBtn, svg(busy ? STOP : SEND));
    sendBtn.classList.toggle("is-stop", busy);
    sendBtn.setAttribute("aria-label", busy ? "Stop the answer" : "Send");
    form.hidden = !!off || view === "list";
    const asked = new Set(chat.turns.map((t) => t.text));
    const usual = () => (chat.chips?.() || suggestions(chat.ctx.decision || chat.ctx.kind === "topic" ? chat.ctx : {})).filter((s) => !asked.has(s) && (drills || !/drill/i.test(s)));
    // With no line to Claude, or no answers left today, only what the app answers itself is offered.
    const without = off || (NO_ANSWER.has(chat.error?.code) && chat.error.message);
    const list = busy || view === "list" ? [] : more.chips(chat, usual, without, !chat.turns.length && !!chat.blank);
    // Before the first question a phone has the room to show the likeliest ones whole, one under the other (tutor.css).
    const fresh = !chat.turns.length && list.length > 1;
    chips.classList.toggle("is-rows", fresh);
    chips.classList.toggle("is-all", fresh && allOf === chat);
    fill(chips, list.slice(0, chat.turns.length ? 3 : more.FRESH).map((s) => h("button.chip-btn", { type: "button", onclick: () => submit(s) }, s)),
      fresh && list.length > 4 && h("button.btn.quiet.tmore", { type: "button", onclick: () => ((allOf = chat), chips.classList.add("is-all"), chips.children[4]?.focus({ preventScroll: true })) }, "More questions"));
    chips.hidden = !list.length;
  }

  function drawChat() {
    title.textContent = chat.title;
    pinned();
    const blank = !chat.turns.length && !chat.live && chat.blank?.(off);
    el.classList.toggle("at-front", !!blank);
    input.placeholder = chat.placeholder || (chat.ctx.kind === "topic" ? "Ask about this" : "Ask about this hand");
    live = chat.live ? liveView(chat, leaving, { keep, leave }) : null;
    // An old chat may end with a question that never got its answer: the page was closed, or nothing came.
    const open = !chat.live && !chat.error && chat.turns.length > 1 && chat.turns.at(-1).role === "user" && !chat.turns.at(-1).off;
    const e = open ? { message: "This question was not answered.", retry: true } : chat.error;
    fill(log,
      chat.facts?.length > 0 && h("details.tfacts", h("summary", "What the tutor has been told"), h("ul", chat.facts.map((f) => h("li", f)))),
      !blank && chat.before?.(),
      blank || (!chat.turns.length && !chat.before && !off && h("p.tempty.soft", chat.ctx.kind === "topic" ? "Ask anything about this. Pick a question below or write your own." : "Ask anything about this hand. The tutor has the exact spot and can look things up in the solver.")),
      chat.turns.map((t, index) => bubble(t, leaving, { chat, index, keep, leave })),
      live?.el,
      !blank && chat.tail?.(),
      e && !e.off && h("div.terr", svg(WARN), h("p", { role: "status" }, e.message), e.retry && !off && h("button.btn.small", { type: "button", onclick: () => ((stick = true), chat.retry()) }, "Try again")),
      off && !blank && !chat.coach && h("div.panel", h("p", off)));
    controls();
    blank ? (log.scrollTop = 0) : down();
  }

  function drawList() {
    title.textContent = "Past chats";
    fill(pin);
    el.classList.remove("has-hand", "has-spot", "at-front");
    jump.hidden = true;
    live = null;
    const list = store.all("chats").filter((c) => c.turns?.length || c.hand).sort((a, b) => (b.at || 0) - (a.at || 0)).slice(0, 100);
    fill(log, list.length ? h("ul.tpast", list.map((c) => {
      const last = [...c.turns].reverse().find((t) => t.role === "assistant");
      const del = h("button.btn.small.quiet", {
        type: "button", "aria-label": `Delete the chat ${c.title}`,
        onclick() {
          if (!del.dataset.sure) {
            del.dataset.sure = 1;
            del.textContent = "Delete?";
            setTimeout(() => { delete del.dataset.sure; del.textContent = "Delete"; }, 3000);
            return;
          }
          recent.get(c.id)?.forget();
          if (chat.id === c.id) chat.forget();
          store.remove("chats", c.id);
          recent.delete(c.id);
          if (chat.id === c.id) use(new Chat({ kind: "topic", title: "Poker question", facts: [] })), show("list");
          else drawList();
        },
      }, "Delete");
      return h("li", h("button.tpick", { type: "button", onclick: () => resume(c.id) }, chatMark(c), h("b", c.title || "Chat"), h("span.soft", flat(plainText(last?.text || "")).slice(0, 90)), h("small.soft", c.at ? ago(c.at) : "")), del);
    })) : h("p.soft", "Chats you have with the tutor are kept here. Ask about a hand to start one."));
    log.scrollTop = 0;
    controls();
  }

  function show(v) {
    view = v;
    listBtn.setAttribute("aria-pressed", v === "list");
    v === "list" ? drawList() : drawChat();
  }

  function use(c) {
    unwatch?.();
    if (chat !== c) keep = new Map();
    chat = c;
    if (c.quiet) {
      c.quiet = false;
      if (!c.live) c.save();
    }
    let was = !!c.live;
    unwatch = c.watch(() => {
      if (c.error?.off) off = c.error.message;
      if (view === "list") return;
      if (c.fresh) stick = true, c.fresh = false;
      const now = !!c.live;
      if (now && live) return live.update(), requestAnimationFrame(() => down());
      const at = log.scrollTop;
      drawChat();
      if (!stick) log.scrollTop = at;
      if (was && !now) said.textContent = c.error ? c.error.message : "The answer is ready.";
      was = now;
    });
    stick = true;
    c.prepare();
    show("chat");
  }

  // The words "Thinking" change after a while even when nothing arrives.
  setInterval(() => !el.hidden && live?.update(), 3000);

  /** On a phone the page behind must not react, and the sheet has to stay above the keyboard. */
  function shape() {
    const open = !el.hidden;
    const over = open && phone.matches && !docked;
    scrim.hidden = !over;
    const app = document.getElementById("app");
    if (app) app.inert = over;
    el.setAttribute("aria-modal", over);
    document.body.classList.toggle("tutor-on", open && !docked);
    const v = window.visualViewport;
    // Zoomed in with two fingers, less of the page shows too, but that is no keyboard.
    const up = open && v && !(v.scale > 1.02) ? Math.max(0, innerHeight - v.height - v.offsetTop) : 0;
    el.style.setProperty("--kb", (up > 60 ? up : 0) + "px");
    el.classList.toggle("typing", up > 60);
    if (over) down();
  }
  phone.addEventListener("change", shape);
  window.visualViewport?.addEventListener("resize", shape);
  // An iPhone also pushes the page up under the keyboard, without changing any size.
  window.visualViewport?.addEventListener("scroll", () => el.hidden || shape());

  function close() {
    if (el.hidden || docked) return;
    el.hidden = true;
    shape();
    if (before?.isConnected) before.focus({ preventScroll: true });
  }
  addEventListener("hashchange", () => phone.matches && close());
  addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !el.hidden && !e.defaultPrevented) close();
  });
  // Letters typed here must not play a hand on the page behind.
  el.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !docked) close(), e.preventDefault();
    else if (e.key === "Enter" && e.target === input && !e.shiftKey && !e.isComposing) e.preventDefault(), !chat.live && submit();
    e.stopPropagation();
  });
  input.addEventListener("input", grow);

  const api = {
    open(c, top) {
      cameBack();
      if (el.hidden) before = document.activeElement;
      el.hidden = false;
      use(c);
      shape();
      grow();
      if (c.turns.length || c.live) down(true);
      if (top !== undefined) {
        stick = false;
        log.scrollTop = top;
      }
      if (docked) phone.matches || input.focus({ preventScroll: true });
      else if (phone.matches) el.querySelector(".thead>button:last-child").focus({ preventScroll: true });
      else input.focus({ preventScroll: true });
      drillsReady().then((m) => ((drills = !!m), chat === c && !c.live && view === "chat" && controls()));
      off = "";
      aiReady().then((r) => {
        off = r.ok ? "" : r.why;
        if (off && chat === c && view === "chat") drawChat();
      });
    },
    list: () => show("list"),
    get chat() { return chat; },
    /** Live inside `host` until undock(): no scrim, no way to close, the page beside it stays usable. */
    dock(host, tools = []) {
      docked = true;
      listBtn.before(...(extras = tools));
      host.append(el);
      el.classList.add("docked");
      el.setAttribute("role", "region");
    },
    undock() {
      if (!docked) return;
      docked = false;
      extras.forEach((x) => x.remove());
      el.hidden = true;
      el.classList.remove("docked");
      el.setAttribute("role", "dialog");
      document.body.append(el);
      shape();
    },
  };
  return api;
}

const chats = new WeakMap(); // decision or context -> its chat
const recent = new Map(); // id -> chat with an answer on its way or just finished

const keyOf = (ctx) => (ctx.kind === "decision" ? ctx.decision : ctx);
export function chatFor(ctx) {
  const k = keyOf(ctx);
  let c = chats.get(k);
  // Looking at a spot and then answering it are two different conversations.
  if (!c || (ctx.kind === "decision" && c.ctx.kind === "decision" && c.ctx.chosen !== ctx.chosen)) chats.set(k, (c = new Chat(ctx)));
  // An explanation the player has read already (study-explain.js): the talk goes on from it, and it is not paid for again.
  if (ctx.said && !c.turns.length && !c.live) c.turns.push({ role: "user", text: ctx.opener || "Why?", lead: true }, { role: "assistant", text: ctx.said });
  remember(c);
  return c;
}
export function remember(c) {
  recent.set(c.id, c);
  if (recent.size > 20) recent.delete(recent.keys().next().value);
}
export const open = (c) => (panel ??= build()).open(c);

/** The one panel, for the Tutor screen to dock. */
export const thePanel = () => (panel ??= build());

export function openTutor(ctx) {
  open(chatFor(ctx));
}
/** Open a stored chat again, with its hand if it can be rebuilt. */
export async function resume(id) {
  let c = recent.get(id);
  if (!c) {
    const doc = store.get("chats", id);
    if (!doc) return toast("That chat is no longer here.");
    c = doc.hand ? (await import("./hand-chat.js")).fromDoc(id, doc) : new Chat(doc.attempt ? { kind: "decision" } : { kind: "topic", title: doc.title, facts: doc.facts }, { id, ...doc });
    remember(c);
  }
  open(c);
}
/** The list of past chats. */
export function openChats() {
  open(new Chat({ kind: "topic", title: "Poker question", facts: [] }));
  panel.list();
}

export function tutorButton(ctx, label = "Ask the tutor") {
  return h("button.btn", { type: "button", onclick: () => openTutor(typeof ctx === "function" ? ctx() : ctx) }, label);
}

const SHORT = "[From the app: answer in about 90 words, in one or two short paragraphs with no headings or lists. If the player made a choice, the first sentence says whether it was right, wrong or too close to call, with no cushion. Then the reason this hand plays the way it does here, in words about what each player is likely to hold and what the bet or call does, with at most one number and only if it carries the point. Then one idea to reuse. The player sees this under the result and can ask more afterwards.]";

export function explainInline(ctx) {
  const chat = ctx.kind === "decision" ? chatFor(ctx) : new Chat(ctx);
  const el = h("div.explain", { "aria-live": "off" });
  let live;
  let done = false;
  const keep = new Map();
  const draw = () => {
    // Once the talk goes on in the panel, this stays as it was.
    if (done || (done = chat.turns.filter((x) => x.role === "user").length > 1)) return;
    if (chat.live) {
      if (!live) {
        live = liveView(chat, undefined, { keep });
        fill(el, live.el, h("div.wrap", h("button.btn.small.quiet", { type: "button", onclick: () => chat.stop() }, "Stop")));
      } else live.update();
      return;
    }
    live = null;
    const t = chat.turns.find((x) => x.role === "assistant");
    const e = chat.error;
    fill(el, t && bubble(t, undefined, { chat, index: chat.turns.indexOf(t), keep }), e && h("p.soft", { role: "status" }, e.message),
      h("div.wrap",
        t && h("button.btn.small", { type: "button", onclick: () => open(chat) }, "Ask a follow-up"),
        e?.retry && h("button.btn.small", { type: "button", onclick: () => chat.retry() }, "Try again")));
  };
  chat.watch(draw);
  if (!chat.turns.length) chat.quiet = true;
  const watch = setInterval(() => {
    // The player has moved on to the next hand: no reason to keep writing.
    if (el.isConnected) el.seen = true;
    else if (el.seen) {
      clearInterval(watch);
      if (chat.live && chat.quiet) chat.stop();
    }
    if (el.isConnected && chat.live) live?.update();
    if (!chat.live && !el.isConnected && Date.now() - born > 60000) clearInterval(watch);
  }, 700);
  const born = Date.now();
  if (chat.turns.length || chat.live) draw();
  else chat.send(ctx.opener || "Explain this decision to me briefly.", { note: SHORT, effort: "high", lookups: false });
  return el;
}
