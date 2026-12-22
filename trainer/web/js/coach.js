// Coaching under an answer: the reason at once, from solver data, then Claude in the same place, then a talk
// that needs no other screen.
//
//   coachPanel(ctx, {score, auto})  -> {el, stop()}   ctx as for the tutor ({kind: "decision", decision, chosen})
//   sessionPanel(all)               -> {el, stop()}   after a run
//
// The player's Claude allowance is theirs: nothing is asked for a spot they leave within two seconds, one request
// at a time, the same answer to the same spot is used again, and a limit silences the coach for a while.
import { h, fill } from "./util.js";
import * as store from "./store.js";
import { settings } from "./settings.js";
import { unit } from "./setup.js";
import { aiReady } from "./ai.js";
import { className, classOf, names } from "./cards.js";
import { GRADES, actLabel } from "./model.js";
import { flips, rangeEquity } from "./drills.js";
import { quiz, why } from "./why.js";
import { remember, review, runFacts } from "./coach-notes.js";
import { suggestions } from "./tutor-facts.js";
import { Chat, bubble, chatFor, liveView, open, remember as hold } from "./tutor.js";
import { icon } from "./app.js";

const WIDER = "M9.5 4H4v5.5M14.5 4H20v5.5M9.5 20H4v-5.5M14.5 20H20v-5.5";
const STOP = "M8 8h8v8H8z";
export const PAUSE = 2000;
const KEEP = 40;
const DOC = "coach-answers";

/* ---------- when to ask ---------- */

/** Shared by every panel. `until` is when the coach may speak up by itself again. */
export const pace = { until: 0, step: 0, fails: 0, told: false, reset() { Object.assign(pace, { until: 0, step: 0, fails: 0, told: false }); } };
const MIN = 60000;
export function noted(error, now = Date.now()) {
  if (!error) return Object.assign(pace, { until: 0, step: 0, fails: 0 });
  if (error.code === "cancelled") return;
  if (error.code === "rate_limited") pace.until = now + Math.min(120, 10 * 2 ** pace.step++) * MIN;
  else if (++pace.fails >= 2) pace.until = now + 2 * MIN;
}
export const resting = (now = Date.now()) => now < pace.until;

/* ---------- the same spot again ---------- */

const answers = new Map();
/** The cards keep their suits after the flop, where they matter. */
export const spotKey = (ctx) => {
  const d = ctx.decision;
  return `${d.key}|${d.street ? names([...d.board, ...[...d.hero.cards].sort((a, b) => b - a)]) : className(classOf(...d.hero.cards))}|${ctx.chosen}${ctx.sm ? "|sm" : ""}|${settings().stakes}${settings().money ? "|money" : ""}`;
};
const stored = () => {
  const l = store.get("meta", DOC)?.list;
  return Array.isArray(l) ? l.filter((x) => x && typeof x.k === "string" && typeof x.t === "string") : [];
};
function recall(k) {
  const x = answers.get(k) || stored().find((y) => y.k === k);
  return x && { text: x.t.slice(0, 2000), next: (Array.isArray(x.n) ? x.n : []).filter((y) => typeof y === "string").slice(0, 3) };
}
let later;
function keep(k, text, next) {
  answers.set(k, { k, t: text, n: next });
  // One write for a few answers: every write is synced.
  clearTimeout(later);
  later = setTimeout(() => {
    const fresh = [...answers.values()].reverse();
    store.put("meta", DOC, { kind: "coach-answers", list: [...fresh, ...stored().filter((x) => !answers.has(x.k))].slice(0, KEEP) });
  }, 15000);
}

/* ---------- what is asked ---------- */

const FOLLOW = /\n+[\s*_#-]*(?:follow[\s-]?ups?|next questions?)\b[\s*_]*:?[\s*_]*([\s\S]*)$/i;
/** Take the line with follow-up questions off an answer: {text, next}. */
export function split(raw, live) {
  const m = FOLLOW.exec(raw);
  if (!m) return { text: live ? raw.replace(/\n+[\s*_#-]*f(o(l(l(o(w)?)?)?)?)?$/i, "") : raw, next: [] };
  const next = m[1].split(/\||\n/).map((x) => x.replace(/^[\s\-*\d.)]+/, "").replace(/[*_`]/g, "").trim()).filter((x) => x.length > 5 && x.length < 90).slice(0, 3);
  return { text: raw.slice(0, m.index).trim(), next };
}
const ASK = (read, asked) => `[From the app: the player sees this right under the result. Write 60 to 90 words, one or two short paragraphs, no headings or lists. They have already read this, worked out by the app, so build on it instead of repeating it: "${read}"${asked ? ` Before that the app asked "${asked.q}". The player said "${asked.said}"; the answer from the solver is "${asked.right}". Start by reacting to that in half a sentence.` : ""} Explain the one thing that decides this spot, then one idea to reuse that adds to the one above and does not contradict it. End with a last line of exactly this form, with two or three short questions the player could ask next, about this spot: "Follow-ups: question | question | question"]`;
const SHORT = "[From the app: this chat sits under a practice result. Keep the answer under 90 words unless the player asks for more.]";

/* ---------- the talk itself ---------- */

/**
 * Answers, follow-ups and an input for one chat, in place. first(): the opening request, {text, note}.
 */
function talk(chat, { first, key, wants, chips, onOpen }) {
  const log = h("div.co-log");
  const line = h("div.co-line");
  const row = h("div.co-chips");
  const input = h("textarea", { rows: 1, placeholder: "Ask a follow-up", "aria-label": "Ask the tutor about this", enterkeyhint: "send", maxlength: 1000 });
  const send = h("button.btn.co-send", { type: "submit", "aria-label": "Send" }, icon("send") || "Send");
  const form = h("form.co-form", { onsubmit: (e) => (e.preventDefault(), chat.live ? stop() : ask(input.value)) },
    onOpen && h("button.btn.quiet.co-open", { type: "button", "aria-label": "Open as a chat", title: "Open as a chat", onclick: onOpen }, icon(WIDER)), input, send);
  const el = h("div.co-talk", log, line, row, form);
  const pictures = new Map(); // drawn once, kept when the talk is drawn again
  let next = [];
  let live = null;
  let gone = false;
  let off = "";
  let timer;
  let coming = false; // it will speak up by itself in a moment
  let own = chat.turns.some((t) => t.role === "user" && !t.lead); // the player has said something here
  let drawn = "";

  chat.clean = (t, on) => {
    const s = split(t, on);
    if (!on && s.next.length) next = s.next;
    return s.text;
  };
  const stop = () => chat.stop();
  const grow = () => ((input.style.height = "auto"), (input.style.height = Math.min(input.scrollHeight + 2, 120) + "px"));
  input.addEventListener("input", grow);
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing) e.preventDefault(), chat.live || ask(input.value);
    e.stopPropagation();
  });

  function draw() {
    if (gone) return;
    if (chat.live && live) return live.update();
    const shown = chat.turns.filter((t) => !t.lead); // the opening request is not the player's own words
    live = chat.live ? liveView(chat, undefined, { chat, index: chat.turns.length, keep: pictures }) : null;
    const now = JSON.stringify([shown.length, !!live, shown.at(-1)?.text]);
    if (now !== drawn) {
      drawn = now;
      fill(log, shown.map((t) => bubble(t, undefined, { chat, index: chat.turns.indexOf(t), keep: pictures })), live?.el);
    }
    const e = chat.error;
    const auto = !own;
    fill(line,
      off ? !pace.told && h("p.soft", off) : e && !chat.live && e.code !== "cancelled" && h("p.soft", { role: "status" }, e.message, auto && resting() ? " The reasons above need no connection." : ""),
      !off && !chat.live && !coming && (!chat.turns.length || (e && e.retry)) && h("button.btn.small", { type: "button", onclick: () => begin(true) }, chat.turns.length || e ? "Try now" : "Explain more"));
    if (off) pace.told = true;
    const list = off || chat.live || !chat.turns.some((t) => t.role === "assistant") ? [] : (next.length ? next : chips()).filter((q) => !chat.turns.some((t) => t.text === q)).slice(0, 3);
    fill(row, list.map((q) => h("button.chip-btn", { type: "button", onclick: () => ask(q) }, q)));
    row.hidden = !list.length;
    form.hidden = !!off;
    fill(send, icon(chat.live ? STOP : "send"));
    send.classList.toggle("is-stop", !!chat.live);
    send.setAttribute("aria-label", chat.live ? "Stop the answer" : "Send");
  }
  const done = () => {
    const e = chat.error;
    if (e?.off) off = e.message;
    noted(e);
    const t = chat.turns[1];
    if (key && !e && t?.role === "assistant" && !t.cut && chat.turns.length === 2) keep(key, t.text, next);
  };

  async function begin(asked) {
    clearTimeout(timer);
    coming = false;
    if (gone || chat.live || off) return;
    if (asked && chat.turns.length) return void chat.retry();
    const { text, note } = first();
    chat.quiet = true;
    await chat.send(text, { note, effort: "low", lookups: false, lead: true });
  }
  function ask(q) {
    const t = q.trim();
    if (!t || chat.live || off) return;
    clearTimeout(timer);
    coming = false;
    chat.error = null;
    input.value = "";
    grow();
    own = true;
    next = [];
    chat.quiet = false;
    hold(chat);
    chat.send(t, { note: SHORT });
  }

  let was = false;
  const unwatch = chat.watch(() => {
    if (was && !chat.live) done();
    was = !!chat.live;
    draw();
  });
  const tick = setInterval(() => live?.update(), 3000);
  const hit = key && !chat.turns.length && recall(key);
  if (hit) {
    chat.turns.push({ role: "user", text: first().text, lead: true }, { role: "assistant", text: hit.text });
    chat.quiet = true;
    next = hit.next;
  }
  coming = !chat.turns.length && wants && !resting();
  draw();
  if (!chat.turns.length) {
    if (wants && !resting()) timer = setTimeout(begin, PAUSE);
    else if (wants && !pace.told) {
      pace.told = true;
      line.prepend(h("p.soft", "Claude is resting after a usage limit. The reasons above need no connection."));
    }
  }
  const check = setTimeout(() => aiReady().then((r) => !gone && !r.ok && ((off = r.why), clearTimeout(timer), draw())), wants ? PAUSE - 100 : 600);
  return {
    el,
    stop() {
      gone = true;
      clearTimeout(timer);
      clearTimeout(check);
      clearInterval(tick);
      unwatch();
      delete chat.clean;
      if (chat.live) {
        // A half-written explanation nobody asked for is not worth keeping.
        chat.dropped = chat.quiet;
        chat.stop();
      }
    },
  };
}

/* ---------- under an answer ---------- */

export function coachPanel(ctx, { score = 100, auto = true } = {}) {
  const { decision: d, chosen } = ctx;
  const opt = settings();
  const wants = auto && (opt.coach === "all" || (opt.coach === "mistakes" && score < 100));
  const reasons = h("div.co-why");
  const body = h("div.co-body");
  const flip = h("p");
  const box = h("div.co", body);
  let part = null;
  let gone = false;
  let asked = null;

  const say = () => {
    const w = why(d, chosen);
    const { text } = unit(); // amounts as the table above writes them
    const lead = w.lead ?? 0; // pots with three or more players give their reasons in order and name none
    // The reason that decides it, what to take away, then the rest for whoever reads on.
    fill(reasons, h("p.co-lead", text(w.lines[lead])), h("p.co-tip", h("b", "Remember: "), text(w.tip)), h("div.co-rest", w.lines.filter((_, k) => k !== lead).map((t) => h("p", text(t))), flip));
  };
  function tell() {
    say();
    const chat = chatFor(ctx);
    const onOpen = () => {
      if (chat.live) chat.stop();
      if (!chat.turns.length) return import("./tutor.js").then((m) => m.openTutor(ctx));
      open(chat);
    };
    part = talk(chat, {
      key: asked ? null : spotKey(ctx), wants, onOpen, chips: () => suggestions(ctx).filter((q) => !/drill/i.test(q)),
      first: () => ({ text: "Explain this decision to me briefly.", note: ASK([...why(d, chosen).lines, `Remember: ${why(d, chosen).tip}`].join(" "), asked) }),
    });
    fill(body, asked && h("p.co-react", asked.ok ? h("b.ok", "Yes. ") : h("b.warn", "Not quite. "), unit().text(asked.after)), reasons, part.el);
  }
  rangeEquity(d, () => !gone).then(() => !gone && part && say());
  flips(d).then((t) => t && (flip.textContent = unit().text(t))).catch(() => {});

  const q = opt.socratic ? quiz(d) : null;
  if (q) {
    fill(body, h("div.co-quiz", h("p", h("b", unit().text(q.q))),
      h("div.co-options", q.options.map((o, k) => h("button.btn", { type: "button", onclick: () => ((asked = { q: q.q, said: o, right: q.options[q.right], ok: k === q.right, after: q.after }), tell()) }, o))),
      h("button.btn.small.quiet", { type: "button", onclick: () => tell() }, "Just tell me")));
  } else tell();
  return { el: box, stop: () => ((gone = true), part?.stop()) };
}

/* ---------- after a run ---------- */

export function sessionPanel(all, { onDrill, nameOf = (x) => x } = {}) {
  const r = review(all);
  if (!r.n) return { el: h("div"), stop() {} };
  const kept = remember(r);
  const p = r.pattern;
  const [facts, wrong] = runFacts(all, r);
  const spot = (e) => `${e.d.title}: ${className(classOf(...e.d.hero.cards))}${e.d.board.length ? ` on ${names(e.d.board)}` : ""}, chose ${actLabel(e.d.acts[e.i], { pot: e.d.street ? e.d.pot : undefined }).toLowerCase()}, solver mostly ${actLabel(e.d.acts[e.d.freq.indexOf(Math.max(...e.d.freq))], { pot: e.d.street ? e.d.pot : undefined }).toLowerCase()} (${GRADES[e.g.grade].label})`;
  const chat = new Chat({ kind: "topic", title: "Your last practice run", facts: [...facts, ...(wrong.length ? [`Answers that differed: ${wrong.map(spot).join("; ")}.`] : [])] });
  const part = talk(chat, {
    key: null, wants: settings().coach === "all" && all.length >= 5, chips: () => ["Which hand from this run matters most?", "How do I practise this?", "Give me a rule of thumb I can remember"],
    first: () => ({ text: "What should I take from this run?", note: 'A short look back for the player, right under their score. [From the app: 60 to 90 words, no headings or lists. Name what went well, then the one pattern to fix and how to notice it at the table. A few hands prove little, so say so when the run was short. End with a last line of exactly this form: "Follow-ups: question | question | question"]' }),
  });
  const el = h("div.co.co-run", h("h2", "What to take from it"),
    r.well.length > 0 && h("ul.co-well", r.well.map((t) => h("li", icon("check"), h("span", t)))),
    p ? h("p.co-tip", h("b", "Work on: "), `${p.text} (${p.n} of ${p.of} spots). ${p.fix}${r.once ? " It was only one hand, so it may be chance." : p.n < 4 ? " A few hands prove no habit yet." : ""}`) : h("p", "No pattern to fix in this run."),
    p && onDrill && r.drills.length > 0 && h("div.wrap", r.drills.map((id) => h("button.btn.small", { type: "button", onclick: () => onDrill(id) }, `Practise ${String(nameOf(id)).toLowerCase()}`))),
    all.some((e) => e.g.score < 100) && h("div.wrap", h("button.btn.small", { type: "button", onclick: () => import("./tutor-review.js").then((m) => m.openReview(m.fromRun(all), { title: "Your last practice run" })) }, "Talk through the costliest")),
    kept && h("p.soft", h("small", "The tutor will remember this. You can delete it on the Tutor screen.")),
    part.el);
  return { el, stop: part.stop };
}
