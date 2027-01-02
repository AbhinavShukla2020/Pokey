// Coaching under an answer: the reason at once, from solver data, then Claude in the same place, then a talk
// that needs no other screen.
//
//   coachPanel(ctx, {score, auto, onMatch})  -> {el, stop()}   ctx as for the tutor ({kind: "decision", decision, chosen});
//                                      onMatch() deals a spot like this one, and brings "Check that I understood"
//   sessionPanel(all, {onTen | tenBelow, list}) -> {el, stop(), ideas, ten: what those ten hands are, whose button is the caller's with tenBelow}   after a run: what cost most, the hand that shows it, ten hands on it. Without Claude and unasked;
//                                      onTen({spec} | {drill}) deals them, list([entry]) draws a hand that opens again on tap
//
// The player's Claude allowance is theirs: nothing is asked for a spot they leave within two seconds, one request
// at a time, the same answer to the same spot is used again, and a limit silences the coach for a while.
import { proofSay } from "./reasoning.js";
import { isReason } from "./realise.js";
import { h, fill } from "./util.js";
import * as store from "./store.js";
import { settings } from "./settings.js";
import { textOf, unit } from "./setup.js";
import { aiReady } from "./ai.js";
import { className, classOf, names } from "./cards.js";
import { AGAIN, actLabel, labelOf, toDo } from "./model.js";
import * as drills from "./drills.js";
import { nearWord, openOf } from "./close-opens.js";
import { quiz, why } from "./why.js";
import { ON_SCREEN } from "./plain.js";
import { restsRule } from "./told.js";
import { fold, opened, show } from "./study-fold.js";
import { worthWords } from "./defend.js";
import { JUDGEMENT, isOff, lowStakes, meetLow } from "./low-stakes.js";
import { remember, FEW, howSure, nearWords, review, runFacts, tenFor } from "./coach-notes.js";
import { suggestions } from "./tutor-facts.js";
import { isBeginner } from "./beginner.js";
import { taught, worded } from "./beginner-words.js";
import { explainWords } from "./beginner-view.js";
import { SHORT, opening } from "./tutor-lead.js";
import { understood } from "./tutor-understood.js";
import { CHOICES, PLAN, isOwn, ownAsks } from "./tutor-more.js";
import { planStrip } from "./tutor-ahead-card.js";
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
  return `${d.key}|${d.street ? names([...d.board, ...[...d.hero.cards].sort((a, b) => b - a)]) : className(classOf(...d.hero.cards))}|${ctx.chosen}${ctx.sm ? "|sm" : ""}${ctx.sized ? `|${ctx.sized}` : ""}|${settings().stakes}${settings().money ? "|money" : ""}${isBeginner() ? "|new" : ""}`;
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

/** Take the line with follow-up questions off an answer: {text, next}. */
export { followUps as split } from "./tutor-marks.js";

/* ---------- the talk itself ---------- */

/**
 * Answers, follow-ups and an input for one chat, in place. first(): the opening request, {text, note}, once `ready`.
 */
function talk(chat, { first, ready, key, wants, chips, onOpen }) {
  const log = h("div.co-log");
  const line = h("div.co-line");
  const row = h("div.co-chips");
  const input = h("textarea", { rows: 1, placeholder: "Ask a follow-up", "aria-label": "Ask the tutor about this", enterkeyhint: "send", maxlength: 1000 });
  const send = h("button.btn.co-send", { type: "submit", "aria-label": "Send" }, icon("send") || "Send");
  const form = h("form.co-form", { onsubmit: (e) => (e.preventDefault(), chat.live ? stop() : ask(input.value)) },
    onOpen && h("button.btn.quiet.co-open", { type: "button", "aria-label": "Open as a chat", title: "Open as a chat", onclick: onOpen }, icon(WIDER)), input, send);
  const el = h("div.co-talk", log, line, row, form);
  const pictures = new Map(); // drawn once, kept when the talk is drawn again
  const talked = () => chat.turns.some((t) => t.role === "assistant" && t.text !== "[[choices]]"); // by Claude
  const next = () => [...chat.turns].reverse().find((t) => t.role === "assistant" && t.next)?.next || []; // what fits the last answer
  let live = null;
  let gone = false;
  let off = "";
  let timer;
  let coming = false; // it will speak up by itself in a moment
  let own = chat.turns.some((t) => t.role === "user" && !t.lead); // the player has said something here
  let drawn = "";

  const stop = () => chat.stop();
  const grow = () => ((input.style.height = "auto"), (input.style.height = Math.min(input.scrollHeight + 2, 120) + "px"));
  input.addEventListener("input", grow);
  // While a question is typed the way on steps aside (phone.css). It comes back only when no button is held any more: pressing one
  // takes the focus from the box, and the way on would slide under the finger and swallow the tap.
  const away = () => document.activeElement !== input && (document.querySelector(".pr-fb :active") ? setTimeout(away, 100) : input.classList.remove("is-typing"));
  input.addEventListener("focus", () => input.classList.add("is-typing"));
  input.addEventListener("blur", () => setTimeout(away, 100));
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
      !off && !chat.live && !coming && (!talked() || (e && e.retry)) && h("button.btn.small", { type: "button", onclick: () => begin(true) }, e ? "Try now" : "Explain more"));
    if (off) pace.told = true;
    const fresh = (l) => l.filter((q) => !chat.turns.some((t) => t.text === q));
    const both = chat.ctx.decision ? [...fresh([CHOICES]), ...ownAsks(chat.ctx.decision, chat).filter((t) => t !== PLAN)].slice(0, 2) : []; // needs no Claude
    const list = chat.live ? [] : off || !talked() ? both : [...fresh(next().length ? next() : chips()).slice(0, 3 - both.length), ...both];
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
    if (key && !e && t?.role === "assistant" && !t.cut && !t.loose && !t.misread && !t.odds && chat.turns.length === 2) keep(key, t.text, t.next || []);
  };

  async function begin(asked) {
    clearTimeout(timer);
    coming = false;
    if (gone || chat.live || off) return;
    if (asked && chat.error) return void chat.retry();
    await ready; // Claude is told what the player reads, so that has to be there
    if (gone || chat.live) return;
    const { text, note } = first();
    chat.quiet = true;
    await chat.send(text, { note, effort: "high", lookups: false, lead: true });
  }
  function ask(q) {
    const t = q.trim();
    if (!t || chat.live || (off && !isOwn(t))) return;
    if (isOwn(t)) return (chat.quiet ||= !chat.turns.length), void chat.send(t); // the app answers this one itself, and Claude may still speak up
    clearTimeout(timer);
    coming = false;
    chat.error = null;
    input.value = "";
    grow();
    own = true;
    chat.quiet = false;
    hold(chat);
    chat.send(t, { note: taught(SHORT) });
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
    chat.turns.push({ role: "user", text: first().text, lead: true }, { role: "assistant", text: hit.text, ...(hit.next.length && { next: hit.next }) });
    chat.quiet = true;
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
      if (chat.live) {
        // A half-written explanation nobody asked for is not worth keeping.
        chat.dropped = chat.quiet;
        chat.stop();
      }
    },
  };
}

/* ---------- under an answer ---------- */

let said = false; // whether it was said in this visit that the part on low stakes is a judgement
const alike = new Set(); // which "play it like the solver" were said in this visit: once each is enough after a right answer
export function coachPanel(ctx, { score = 100, auto = true, onMatch } = {}) {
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
  let met = false; // whether what the words need has been worked out
  const ready = drills.rangeEquity(d, () => !gone).catch(() => {}).then(() => (met = true));
  // Against the players one meets at low stakes: a part of its own under the solver's reason, never mixed with it.
  const low = h("section.co-low", { hidden: true, "aria-label": "At low stakes" });
  // On a short phone it is one line, and the rest one tap away (css/practice.css). What stands there unread was not said.
  const seen = () => { const j = low.querySelector(".co-judge"); if (j && getComputedStyle(j).display !== "none") said = true; };
  const more = h("button.co-all", { type: "button", "aria-expanded": "false", onclick: () => { more.setAttribute("aria-expanded", String(low.classList.toggle("open"))); more.textContent = low.matches(".open") ? "Less" : "More"; seen(); } }, "More");
  if (!isOff()) ready.then(() => !gone && meetLow(d)).then(() => {
    const x = !gone && lowStakes(d, chosen, { simple: !!ctx.sm });
    if (!x || (x.same && !x.wrong && alike.has(x.text))) return;
    if (x.same) alike.add(x.text);
    low.hidden = false;
    low.classList.toggle("other", !x.same); // another play than the solver's: its condition is not cut off
    fill(low, h("p", h("b", "At low stakes: "), textOf(d)(x.text)), !said && h("p.soft.co-judge", JUDGEMENT), more);
    explainWords([low]);
    seen();
    // "More" only where there is more: words that are cut off, or the word on judgement.
    requestAnimationFrame(() => { const p = low.querySelector("p"); low.classList.toggle("more", p.scrollWidth > p.clientWidth + 1 || p.scrollHeight > p.clientHeight + 4 || (!x.same && !!low.querySelector(".co-judge"))); });
  }).catch(() => {});
  const fresh = isBeginner();
  const plan = fresh ? null : planStrip(d); // the rest of the hand, after a flop or a turn

  const say = () => {
    words();
    // Only the sentences that count: the figures behind them are for later.
    if (fresh) explainWords([...reasons.querySelectorAll(".co-lead,.co-next,.co-tip")]);
  };
  const words = () => {
    const w = why(d, chosen, { simple: !!ctx.sm, sized: ctx.sized });
    const text = (t) => worded(textOf(d)(t)); // amounts as the table above writes them
    const p = w.plain && { ...w.plain, text: ctx.sized === "wrong" ? w.plain.text.replace(ON_SCREEN, (t) => `${d.acts[chosen].t === "r" ? "Raising" : "Betting"} is right, only the size is wrong. `) : w.plain.text };
    if (p) {
      // First what a coach would say, then the rule. The figures behind it are one tap away and stay open once opened.
      const rest = !fresh && restsRule(d, p.tip, typeof score === "number" && score < 100); // read in the last days already, and nothing wrong here: no rule
      const [lead, later, long] = opened(p, fresh);
      reasons.classList.toggle("long", long);
      const nums = fold("numbers-hand", "The numbers", h("div.co-nums", w.lines.filter((t) => !(t.startsWith(AGAIN) && p.text.includes(AGAIN))).map((t) => h("p", text(t))), d.worth && !d.unsure && h("p", text(worthWords(d, chosen))), p.tip && w.tip !== p.tip && h("p", text(w.tip)), flip));
      return fill(reasons, lead && h("p.co-lead", text(lead)), p.tip && !rest && h("p.co-tip", h("b", "Remember: "), text(p.tip)), later && fold("more", "More on this hand", h("p.co-later", text(later))), nums);
    }
    // The words need a moment longer than the figures. Showing the figures first and swapping them would only confuse.
    if (!met && !d.multi && !d.proxy) return fill(reasons, h("p.soft", { role: "status" }, "Thinking it through..."));
    const lead = w.lead ?? 0; // pots with three or more players give their reasons in order and name none
    // The reason that decides it, what to take away, then the rest for whoever reads on.
    // On a phone the rule should be in view too, so long words are set a little smaller (phone.css).
    const next = isReason(w.lines[lead + 1]) ? lead + 1 : -1; // it takes back what the figures seem to say, so it stands right under them
    const size = w.lines[lead].length + (w.lines[next]?.length || 0) + w.tip.length;
    reasons.classList.toggle("long", size > 230);
    const more = next > 0 && h("p.co-next", text(w.lines[next]));
    const late = size > 420; // both would push the rule off a phone, so the rule goes first
    fill(reasons, h("p.co-lead", text(w.lines[lead])), !late && more, h("p.co-tip", h("b", "Remember: "), text(w.tip)), late && more, h("div.co-rest", w.lines.filter((_, k) => k !== lead && k !== next).map((t) => h("p", text(t))), flip));
  };
  /** The talk with the tutor in a row. What it says by itself is not hidden: then the row is open. */
  const tutorRow = (el) => {
    const row = fold("tutor", "Ask the tutor", el);
    const heard = () => el.querySelector(".co-log > *, .co-line > [role=status]") && show(row); // an answer, or why there is none
    heard();
    new MutationObserver(heard).observe(el, { childList: true, subtree: true });
    return row;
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
      first: () => opening(ctx, asked), ready,
    });
    fill(body, asked && h("p.co-react", asked.ok ? h("b.ok", "Right. ") : h("b.warn", "Wrong. "), textOf(d)(asked.after)), reasons, low, plan && fold("plan", "The rest of the hand", plan.el), onMatch && understood(ctx, { onMatch, chat }), tutorRow(part.el));
  }
  ready.then(() => !gone && part && say());
  drills.flips(d).then((t) => t && (flip.textContent = textOf(d)(t))).catch(() => {});

  const q = opt.socratic ? quiz(d) : null;
  if (q) {
    fill(body, h("div.co-quiz", h("p", h("b", textOf(d)(q.q))),
      h("div.co-options", q.options.map((o, k) => h("button.btn", { type: "button", onclick: () => ((asked = { q: q.q, said: o, right: q.options[q.right], ok: k === q.right, after: q.after }), tell()) }, o))),
      h("button.btn.small.quiet", { type: "button", onclick: () => tell() }, "Just tell me")));
  } else tell();
  return { el: box, stop: () => ((gone = true), plan?.stop(), part?.stop()) };
}

/* ---------- after a run ---------- */

/** `habit`: what the screen names above (habitOf() or leanOf() in lean.js): no other problem is named under it, and the hands to train are its own. `lean`: what lean.js says about the player on these streets; nothing is praised then that it speaks against. */
export function sessionPanel(all, { onTen, tenBelow, list, lean = null, habit = null, clean = "" } = {}) {
  const r = review(all, lean, habit);
  if (!r.n) return { el: h("div"), stop() {}, ideas: [] };
  const kept = remember(r);
  const p = r.pattern;
  const [facts, wrong] = runFacts(all, r, lean, habit);
  const spot = (e) => `${e.d.title}: ${className(classOf(...e.d.hero.cards))}${e.d.board.length ? ` on ${names(e.d.board)}` : ""}, chose ${actLabel(e.d.acts[e.i], { pot: e.d.street ? e.d.pot : undefined }).toLowerCase()}, ${openOf(e.d)?.turned ? "better" : "solver mostly"} ${actLabel(e.d.acts[e.d.freq.indexOf(Math.max(...e.d.freq))], { pot: e.d.street ? e.d.pot : undefined }).toLowerCase()} (${nearWord(e.d, e.i) || labelOf(e.g)})`;
  const chat = new Chat({ kind: "topic", title: "Your last practice run", facts: [...facts, ...(wrong.length ? [`Answers that differed: ${wrong.map(spot).join("; ")}.`] : [])] });
  const part = talk(chat, {
    key: null, wants: settings().coach === "all" && all.length >= 5, chips: () => ["Which hand from this run matters most?", "How do I practise this?", "Give me a rule of thumb I can remember"],
    first: () => ({ text: "What should I take from this run?", note: 'A short look back for the player, right under their score. [From the app: 60 to 90 words, no headings or lists. Start with the biggest problem, by what it cost, but not with the words the player has just read under their score: take the hand behind it, make them see why it was wrong, then how to notice it at the table. If nothing was wrong, say that in one sentence and stop there. Something that went right gets half a sentence at the end, and only if the facts count it over ten spots or more. With fewer than 20 spots, say that this proves no habit, good or bad. End with a last line of exactly this form: "Follow-ups: question | question | question"]' }),
  });
  // The screen says at its top how often they bet or check. A pattern of the same habit is not told a second time.
  const told = !!habit || lean && p?.id === (lean.act === "bet" ? "first-raise" : "first-x") && (!lean.street || !p.street || lean.street === p.street);
  const [top, next] = r.ideas;
  let ten = null;
  try {
    ten = (top || r.same) && (onTen || tenBelow) ? tenFor(top || r.same, drills) : null;
  } catch {
    // An odd stored hand costs the button, never the summary.
  }
  const el = h("div.co.co-run", h("h2", "What to take from it"),
    top ? lookAt(r, top, next, list)
      : p && !told && p.near === p.n ? h("p.co-tip", h("b", "Against the chart: "), `${p.text} (${p.n} of ${p.of} spots).${nearWords(p)}`)
        : h("p", r.same?.most ? "The habit you just read about is what to work on. It is also what cost most." : habit ? "What stands above the score is what to work on. The single mistakes come after it." : lean ? `How often you ${lean.act} is the thing to work on, not a single hand.` : r.good < r.n ? "Some answers were wrong, but they have nothing in common." : `${clean || "Nothing wrong in this run. "}${r.n < FEW ? `${r.n} ${r.n === 1 ? "spot is" : "spots are"} too few to prove that you play this well.` : ""}${clean && " Try a harder drill or the endless mix."}`),
    r.well.length > 0 && h("ul.co-well", r.well.map((t) => h("li", icon("check"), h("span", worded(t))))),
    top && ((t) => t && h("p.soft", t))(howSure(r)),
    ten && onTen && h("div.co-ten", h("button.btn.main", { type: "button", onclick: () => onTen(ten) }, "Ten hands on exactly this"), h("p.soft", worded(ten.say || `From the drill "${drills.drill(ten.drill).name}".`))),
    all.some((e) => e.g.score < 100) && h("div.wrap", h("button.btn.small", { type: "button", onclick: () => import("./tutor-review.js").then((m) => m.openReview(m.fromRun(all), { title: "Your last practice run" })) }, "Talk through the costliest")),
    kept && h("p.soft", h("small", "The tutor will remember this. You can delete it on the Tutor screen.")),
    part.el);
  if (isBeginner()) explainWords([...el.querySelectorAll(".co-idea p,.co-tip")]);
  return { el, stop: part.stop, ideas: r.ideas, ten, clean: !top && !(p && !told && p.near === p.n) && !r.same?.most && !habit && !lean && r.good === r.n };
}
/** What cost most: the idea and why it costs, what to ask next time, and the one hand that shows it. The figures come last. */
function lookAt(r, top, next, list) {
  const text = (t) => worded(textOf(top.hand.d)(t));
  const cap = (t) => t[0].toUpperCase() + t.slice(1);
  const { e, d, i } = { e: top.hand, d: top.hand.d, i: top.hand.i };
  const act = (a) => toDo(actLabel(a, { pot: d.street ? d.pot : undefined }));
  const best = d.acts[d.freq.indexOf(Math.max(...d.freq))];
  const said = top.said && proofSay({ id: top.said.i, q: typeof top.said.q === "string" ? top.said.q : "", say: typeof top.said.s === "string" ? top.said.s : "" });
  const count = top.reason ? `${top.n === 1 ? "One hand" : `${top.n} hands`} with a reason like this${top.wrong < top.n ? `, ${top.wrong ? `in ${top.wrong} of them the play was wrong, too` : top.n === 1 ? "and the play was right all the same" : "and the plays were right all the same"}` : ""}` : `${top.n} of ${top.of} ${top.of === 1 ? "decision" : "decisions"} of this kind`;
  const why = h("p");
  // The words for a single hand need the ranges that met there; they were worked out when it was answered.
  if (!said) drills.rangeEquity(d).catch(() => {}).then(() => { const w = whyOf(d, i); if (w) why.textContent = text(w); });
  return h("div.co-idea",
    r.both && h("p", h("b", text(r.both))),
    h("p.co-tip", h("b", top.wrong ? "What cost most: " : "Your plays held, your thinking did not: "), text(`${top.text}. ${top.truth}`)),
    h("p", h("b", "Next time: "), text(top.ask)),
    h("h3", "The hand that shows it"),
    list?.([e]),
    h("p", text(`${said ? `${said} ` : ""}${e.g.score < 100 ? `You chose to ${act(d.acts[i])}, ${openOf(d)?.turned ? "but the better play is to" : "where the solver would mostly"} ${act(best)}.` : `To ${act(d.acts[i])} was right, but not for that reason.`}`)),
    !said && why,
    next && h("p", h("b", next.wrong ? "Second: " : "And a reason to watch: "), text(`${next.text}. ${next.ask}`)),
    h("p.soft", h("small", unit().text(`${cap(count)}${top.lost > 0.05 ? `, about ${top.lost.toFixed(2)} bb given up` : ""}.`))));
}
/** Why the answer was wrong, in the words that stood under it. */
function whyOf(d, i) {
  try {
    const w = why(d, i);
    return w.plain?.text || w.lines[w.lead ?? 0] || "";
  } catch {
    return "";
  }
}
