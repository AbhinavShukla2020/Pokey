// Learn: the course as a drawn path, and one lesson at a time, a step per screen. The words are in
// lessons.js, the pictures in lesson-show.js.
import { h, feel, fill, markdown, clamp } from "./util.js";
import { go, icon } from "./app.js";
import * as store from "./store.js";
import { pages } from "./pages.js";
import { BASIC_ART } from "./basics-lessons.js";
import { MULTI_ART } from "./multiway-lessons.js";
import { LATE_ART } from "./late-lessons.js";
import { LESSONS, PARTS, lesson, minutes } from "./lessons.js";
import { LIVE, actTiles, cardsOf, liveQuestion } from "./lesson-show.js";
import { cardRow, tableTop } from "./table.js";
import { PROOF, nextQuestion } from "./lesson-spots.js";
import { glossaryPage, linkTerms } from "./glossary.js";
import { prettyAll } from "./cards.js";
import { adviceAsk, adviceIn, cut as sentencesOf } from "./lesson-advice.js";
import { checkToday, focus, nextLesson as chosen } from "./next.js";
import { CHECK, againSay, checked, proved } from "./lesson-checks.js";

/** A phrase as a sentence. */
export const stopped = (t) => (/[.?!]$/.test(t) ? t : t + ".");
const kept = () => store.get("meta", "lessons") || {};
const doneMap = () => kept().done || {};
/** The first lesson not finished yet, or null when all are. */
export const nextLesson = () => LESSONS.find((l) => !doneMap()[l.id]) || null;
/** Shown by graded questions, not by reading: seven of eight right, once. */
export const mastered = (id) => !!kept().mastery?.[id];
/** The first of these lessons that exists, for a link from elsewhere, or null. */
export const lessonOf = (ids = []) => ids.map(lesson).find(Boolean) || null;
const proves = (l) => !!l.prove && !mastered(l.id);
export const lessonsDone = () => LESSONS.filter((l) => doneMap()[l.id]).length;
const finish = (id, right, of) => {
  const old = kept();
  const best = old.right?.[id];
  const better = !best || right / of > best[0] / best[1];
  store.put("meta", "lessons", { ...old, done: { ...old.done, [id]: old.done?.[id] || Date.now() }, right: { ...old.right, [id]: better ? [right, of] : best }, step: { ...old.step, [id]: 0 } });
};

/** The first of these drills that can be played now, or null. */
export async function drillFor(ids = []) {
  const m = await import("./drills.js").catch(() => null);
  return ids.map((id) => m?.drill(id)).find((d) => d?.available && !d.least) || null;
}

/* ---------- drawings ---------- */

const chip = (x, y, n, c = "ar-chip") => Array.from({ length: n }, (_, i) => `<ellipse cx="${x}" cy="${y - i * 3.4}" rx="6" ry="3.2" class="${c}"/>`).join("");
const face = (x, y, w = 12, on = "") => `<rect x="${x}" y="${y}" width="${w}" height="${w * 1.4}" rx="2" class="ar-face ${on}"/>`;
const row = (n, w = 9) => Array.from({ length: n }, (_, i) => face(32 - (n * (w + 1.6) - 1.6) / 2 + i * (w + 1.6), 32 - w * 0.7, w, i === n - 1 && n > 3 ? "" : i % 2 ? "b" : "")).join("");
const seat = (a, r = 3.4, c = "ar-seat") => `<circle cx="${32 + 20 * Math.cos(a)}" cy="${32 + 15 * Math.sin(a)}" r="${r}" class="${c}"/>`;
const ring6 = (n, live) => Array.from({ length: n }, (_, i) => seat(Math.PI / 2 + (i / n) * 2 * Math.PI, live.includes(i) ? 5 : 3, live.includes(i) ? "ar-face" : "ar-seat")).join("");
/** One small picture per lesson, 64 by 64, on cloth. */
const ART = {
  ...BASIC_ART,
  ...MULTI_ART,
  ...LATE_ART,
  position: ring6(6, [0]) + '<circle cx="42.5" cy="48" r="3" class="ar-line"/>',
  ranges: Array.from({ length: 25 }, (_, i) => `<rect x="${18 + (i % 5) * 5.8}" y="${18 + Math.floor(i / 5) * 5.8}" width="4.8" height="4.8" rx=".8" class="${[0, 1, 2, 3, 5, 6, 7, 10, 12, 18, 24].includes(i) ? "ar-face" : "ar-dim"}"/>`).join(""),
  equity: '<circle cx="32" cy="32" r="14" class="ar-dim"/><path d="M32 32V18A14 14 0 1 1 20 39.2z" class="ar-face"/>',
  odds: '<rect x="14" y="27" width="22" height="10" rx="2" class="ar-dim"/><rect x="37" y="27" width="6" height="10" rx="1" class="ar-red"/><rect x="44" y="27" width="6" height="10" rx="2" class="ar-face"/>',
  threebet: chip(18, 40, 1) + chip(32, 40, 3) + chip(46, 40, 6),
  blinds: chip(24, 34, 1) + chip(40, 34, 2) + '<path d="M16 44h32" class="ar-line"/>',
  advantage: '<path d="M14 20C26 22 30 36 50 44" class="ar-line fat"/><path d="M14 26C24 30 34 34 50 38" class="ar-line dash"/>',
  cbet: row(3) + chip(32, 48, 1),
  sizing: chip(22, 42, 1) + chip(42, 42, 6),
  facing: row(3) + chip(32, 17, 2),
  checkraise: chip(24, 40, 2) + chip(40, 40, 5) + '<path d="M24 24l8-8 8 8" class="ar-line fat"/>',
  turn: row(4), river: row(5, 7.6),
  threebetpots: chip(24, 43, 5) + chip(38, 46, 6) + chip(32, 49, 3),
  limped: ring6(6, [0, 2, 3, 5]),
  oop: ring6(6, [3]) + chip(32, 34, 2),
  turndefence: row(4) + chip(32, 17, 3), thinvalue: row(5, 7.6) + chip(32, 50, 2),
  stacks: chip(17, 46, 2) + chip(32, 46, 5) + chip(47, 46, 9),
  adjust: '<path d="M18 23h28M18 32h28M18 41h28" class="ar-line"/><circle cx="26" cy="23" r="4" class="ar-face"/><circle cx="39" cy="32" r="4" class="ar-face"/><circle cx="31" cy="41" r="4" class="ar-face"/>',
};
/** Only fixed drawings from this file go in as markup. */
function art(id) {
  const el = h("span.ar", { "aria-hidden": "true" });
  el.innerHTML = `<svg viewBox="0 0 64 64">${ART[id] || ""}</svg>`;
  return el;
}
/** The drawing inside a ring that fills with progress. */
function medal(l, share, done) {
  const el = h("span.medal", { class: done ? "done" : "", style: { "--p": clamp(share, 0, 1) } }, art(l.id));
  if (done) el.append(h("span.medal-tick", icon("check")));
  return el;
}

/* ---------- one lesson ---------- */

/** The lesson cut at its headings: one idea and one picture per step. */
export function steps(l) {
  const out = [{ title: l.name, words: [], live: null }];
  for (const b of l.body) {
    if (typeof b === "string") out.at(-1).words.push(b);
    else if (b.h) out.push({ title: b.h, words: [], live: null });
    else out.at(-1).live = b;
  }
  return [...out, ...l.checks.map((c, i) => ({ title: `Check yourself, ${i + 1} of ${l.checks.length}`, check: c })), { title: "End", end: true }];
}

function picture(b) {
  try {
    return LIVE[b.live](b);
  } catch (e) {
    console.error(e);
    return null;
  }
}

/** The paragraphs of a step, with the sentences that are general advice (their numbers in `list`) in spans of their own. */
function paragraphs(words, list) {
  let n = 0;
  return words.map((t) => {
    const cut = sentencesOf(t);
    const on = cut.map(() => list.includes(n++));
    if (!on.includes(true)) return markdown(t);
    const p = h("p");
    cut.forEach((s, i) => {
      const inner = markdown(s).firstChild.childNodes;
      p.append(i ? " " : "", ...(on[i] ? [h("span.adv", ...inner)] : inner));
    });
    return h("div.md", p);
  });
}
const NOTE = "General advice, not checked with the solver.";
/** One quiet line under a step; where only part of it is advice, a tap shows which part. */
function adviceNote({ list, all }, root) {
  root.classList.remove("show-adv");
  if (!list.length) return null;
  if (all) return h("p.adv-note", NOTE);
  const b = h("button.adv-show", { type: "button", "aria-pressed": "false", onclick: () => {
    const on = root.classList.toggle("show-adv");
    b.setAttribute("aria-pressed", String(on));
    b.textContent = on ? "Hide" : "Show which";
  } }, "Show which");
  return h("p.adv-note", "Part of this is general advice, not checked with the solver. ", b);
}

/** A question on its own screen. onAnswer(right | null) once; null when the solver could not be asked. */
function question(c, no, onAnswer, loose) {
  const el = h("div.check", { role: "group", "aria-label": `Question ${no}` });
  const said = h("div.why", { role: "status" });
  const tell = (ok, why) => {
    fill(said, h("div.said.land", { class: ok ? "yes" : "no" }, h("span.said-mark", icon(ok ? "check" : "cross")), h("div", h("b", ok ? "Right. " : "Not quite. "), h("p", why), loose && h("p.adv-note", NOTE))));
    onAnswer(ok);
    said.scrollIntoView({ block: "nearest" });
  };
  if (!c.solver) {
    const list = h("div.answers", c.a.map((t, i) => h("button.btn", { type: "button", onclick: () => {
      if (list.dataset.done) return;
      list.dataset.done = "1";
      [...list.children].forEach((b, k) => {
        b.setAttribute("aria-disabled", "true");
        b.classList.add(k === c.ok ? "right" : k === i ? "wrong" : "rest");
        if (k === c.ok || k === i) b.append(icon(k === c.ok ? "check" : "cross"));
      });
      tell(i === c.ok, c.why);
    } }, h("span", t))));
    return fill(el, list, said);
  }
  fill(el, h("p.soft", "Asking the solver"));
  liveQuestion(c.solver).then(
    (r) => fill(el, r.board && h("div.proof-spot", h("div.proof-cards", cardRow(r.board))), h("div.check-cards", cardRow(r.cards || cardsOf(c.solver.hand))), actTiles(r.acts, r.freq, (i) => tell(r.good[i], r.why), (i) => r.good[i]), said),
    (e) => (fill(el, h("p.soft", e?.shut ? "Our solution is too rough to grade this spot, so this one does not count. Carry on." : "The solver could not be asked just now, so this one does not count. Carry on.")), onAnswer(null)));
  return el;
}

function lessonPage(el, l, pg) {
  const all = steps(l);
  const last = all.length - 1;
  const firstCheck = all.findIndex((s) => s.check);
  const after = LESSONS[LESSONS.indexOf(l) + 1];
  const answers = new Map();
  let at = doneMap()[l.id] ? 0 : clamp(kept().step?.[l.id] || 0, 0, firstCheck);
  const tutorOf = (s) => ({ kind: "topic", title: l.name, facts: [`The player is reading the lesson "${l.name}"${s.words ? `, at the part "${s.title}"` : ""}.`, ...l.facts], opener: `Help me understand ${l.name[0].toLowerCase() + l.name.slice(1)}.` });

  const bar = h("div.ln-bar", { role: "progressbar", "aria-label": "Progress in this lesson", "aria-valuemin": "1", "aria-valuemax": String(last + 1) }, all.map(() => h("i")));
  const count = h("button.btn.quiet.small.ln-count", { type: "button", "aria-expanded": "false", onclick: () => toggle(list.hidden) });
  const list = h("ol.ln-list", { hidden: true, "aria-label": "Steps in this lesson" });
  const toggle = (open) => ((list.hidden = !open), count.setAttribute("aria-expanded", String(open)), open && list.querySelector("button:not([disabled])")?.focus());
  const page = h("div.ln-page");
  const back = h("button.btn", { type: "button", "aria-label": "Previous step", onclick: () => move(at - 1) }, icon("M15 5l-7 7 7 7"));
  const on = h("button.btn.main", { type: "button", onclick: () => move(at + 1) });
  const dock = h("div.ln-dock");
  const root = h("article.ln.split", h("header.ln-top", h("button.btn.quiet.small.back", { type: "button", onclick: () => pg.close() }, icon("M15 5l-7 7 7 7"), "All lessons"), h("b.ln-name", l.name), count, bar, list), page, dock);

  const open = (i) => i <= firstCheck || [...Array(i - firstCheck).keys()].every((k) => answers.has(firstCheck + k));
  function move(i) {
    if (i < 0 || i > last || !open(i)) return;
    at = i;
    const old = kept();
    if (!all[i].check && !all[i].end && i > 0 && !doneMap()[l.id] && i > (old.step?.[l.id] || 0)) store.put("meta", "lessons", { ...old, step: { ...old.step, [l.id]: i } });
    draw();
    scrollTo(0, 0);
    page.querySelector("h1,h2")?.focus({ preventScroll: true });
  }
  function paintBar() {
    [...bar.children].forEach((x, i) => (x.className = `${i < at ? "past" : i === at ? "now" : ""}${answers.get(i) === false ? " miss" : ""}`));
    bar.setAttribute("aria-valuenow", String(at + 1));
    fill(count, h("span.num", `${at + 1} of ${last + 1}`));
    fill(list, all.map((s, i) => h("li", h("button", { type: "button", disabled: !open(i), "aria-current": i === at ? "step" : undefined, onclick: () => (toggle(false), move(i)) }, h("span.num", i + 1), s.title))));
  }
  function draw() {
    const s = all[at];
    paintBar();
    const tutor = h("span.link-slot");
    import("./tutor.js").then((m) => fill(tutor, m.tutorButton(tutorOf(s), "Ask the tutor"))).catch(() => {});
    const head = (tag, t) => h(tag, { tabindex: "-1" }, t);
    root.classList.toggle("asks", !!s.check);
    root.classList.toggle("ends", !!s.end);
    root.classList.toggle("on", at > 0);
    root.classList.toggle("words", !!s.words && !s.live);
    if (s.end) return end(s, tutor);
    if (s.check) {
      const old = answers.has(at);
      on.disabled = !old;
      fill(on, old ? "Continue" : "Pick an answer");
      const me = at;
      fill(page, h("section.ln-ask.land", { "aria-label": s.title }, h("p.soft", s.title), head("h2", s.check.q.replace(/(\d)-(max|bet)/g, "$1\u2011$2")), old ? h("p.soft", answers.get(at) === null ? "Skipped." : answers.get(at) ? "You had this one right." : "You missed this one.", " ", s.check.why || "") : question(s.check, at - firstCheck + 1, (ok) => {
        answers.set(me, ok);
        on.disabled = false;
        fill(on, me === last - 1 ? "Finish the lesson" : "Continue", kbd());
        paintBar();
      }, adviceAsk(l.id, at - firstCheck)), tutor));
    } else {
      const pic = s.live && picture(s.live);
      const loose = adviceIn(l.id, at, s.words);
      const [first, ...rest] = paragraphs(s.words, loose.list);
      fill(page,
        h("div.ln-lead", at ? head("h2", s.title) : [head("h1", s.title), h("p.soft", stopped(l.sum))], first),
        pic ? h("div.ln-stage.live", { class: "is-" + s.live.live }, pic) : h("div.ln-stage.ln-art", tableTop(), art(l.id)),
        h("div.ln-rest.split-side", rest, adviceNote(loose, root), tutor));
      on.disabled = false;
      fill(on, at + 1 === firstCheck ? "Check yourself" : "Continue", kbd());
    }
    linkTerms([...page.querySelectorAll(".md")], { here: l.id, onLesson: (id) => pg.open(id) });
    back.disabled = at === 0;
    fill(dock, back, on);
  }
  const kbd = () => matchMedia("(hover: hover)").matches && h("kbd", { "aria-hidden": "true" }, "\u2192");
  function end(s, tutor) {
    const told = [...answers.values()].filter((x) => x !== null);
    const right = told.filter(Boolean).length;
    const first = !doneMap()[l.id];
    if (told.length || first) finish(l.id, right, Math.max(1, told.length));
    const next = nextLesson();
    // A lesson counts once it is proven, so until then that is the main thing to do next.
    const owed = l.prove && !mastered(l.id);
    const drill = h("div.ln-drill");
    fill(page, h("section.ln-end", { "aria-label": s.title },
      h("div.ln-prize", tableTop(), h("div", medal(l, 1, !l.prove || mastered(l.id)), h("h2", { tabindex: "-1" }, l.prove ? "Lesson read" : "Lesson finished"), h("p", told.length ? `${right} of ${told.length} right. ` : "", next ? `${lessonsDone()} of ${LESSONS.length} lessons read.` : "That was the last one. You have finished the course."))),
      h("div.ln-next", l.prove && h("div.ln-prove", h("h3", mastered(l.id) ? "Proven" : "Now show it"), h("p", mastered(l.id) ? "You have proved this lesson. Another round deals new questions." : `${PROOF.of} new decisions, graded by the solver. Get ${PROOF.pass} right and the lesson is yours.`), !owed && h("button.btn", { type: "button", onclick: () => pg.open("prove:" + l.id, true) }, "Prove it again")), h("h3", "Play it"), drill, tutor)));
    const link = (make, title, words, act) => h("button.ln-go", { type: "button", onclick: act }, make, h("span", h("b", title), h("small", words)), icon("M9 5l7 7-7 7"));
    const main = owed ? "" : ".main";
    const practise = h("button.btn" + main, { type: "button", onclick: () => go("practice") }, "Practise");
    Promise.all([drillFor(l.drills), import("./motif.js").catch(() => null), l.game && import("./quickfire-games.js").catch(() => null)]).then(([d, m, q]) => {
      const g = q?.GAMES?.find((x) => x.id === l.game);
      if (d) practise.replaceWith(h("button.btn" + main, { type: "button", title: d.name, onclick: () => go("practice", { drill: d.id }) }, "Practise this"));
      fill(drill, d && link(m?.motif(d), d.name, d.blurb, () => go("practice", { drill: d.id })), g && link(h("span.ln-bolt", icon("bolt")), g.name, `Quickfire. ${g.blurb}`, () => go("quickfire", { game: g.id })));
    });
    if (owed) fill(dock, practise, h("button.btn.main", { type: "button", onclick: () => pg.open("prove:" + l.id, true) }, "Prove it"));
    else fill(dock, practise, after ? h("button.btn", { type: "button", onclick: () => pg.open(after.id, true) }, `Next: ${after.name}`) : h("button.btn", { type: "button", onclick: () => pg.close() }, "All lessons"));
  }
  root.onKey = (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey || document.querySelector("dialog[open]")) return;
    if (e.key === "Escape" && !list.hidden) return toggle(false), count.focus();
    if (e.target.closest?.("input,select,textarea,.grid13,[role=dialog]")) return;
    if (e.key === "ArrowRight" && !on.disabled) move(at + 1);
    else if (e.key === "ArrowLeft") move(at - 1);
    else if (all[at].check && !answers.has(at) && +e.key > 0) page.querySelectorAll(".answers .btn,.acts .act")[+e.key - 1]?.click();
  };
  draw();
  fill(el, root);
  return root.onKey;
}

/* ---------- showing it ---------- */

/** Eight questions from the lesson's own subject, dealt fresh each time and graded by the solver or by a sum. `short`: the check of a proven lesson, with four. */
function proofPage(el, l, pg, short = false) {
  const GOAL = short ? CHECK : PROOF;
  const marks = [];
  const used = new Set();
  const kinds = {};
  let q = null;
  let gone = false;
  const bar = h("div.ln-bar", { role: "progressbar", "aria-label": "Questions answered", "aria-valuemin": "0", "aria-valuemax": String(GOAL.of) }, Array.from({ length: GOAL.of }, () => h("i")));
  const count = h("span.num.soft");
  const page = h("div.ln-page");
  const on = h("button.btn.main", { type: "button", onclick: () => (marks.length < GOAL.of ? ask() : result()) });
  const dock = h("div.ln-dock.one", on);
  const root = h("article.ln.split.asks.proof", h("header.ln-top", h("button.btn.quiet.small.back", { type: "button", onclick: () => pg.close() }, icon("M15 5l-7 7 7 7"), "All lessons"), h("b.ln-name", l.name), h("span.ln-count", count), bar), page, dock);
  const paint = () => {
    [...bar.children].forEach((x, i) => (x.className = marks[i] === false ? "past miss" : marks[i] ? "past" : i === marks.length ? "now" : ""));
    bar.setAttribute("aria-valuenow", String(marks.length));
    count.textContent = `${Math.min(marks.length + 1, GOAL.of)} of ${GOAL.of}`;
  };
  const face = (x) => x.length > 0 && h("div.proof-cards", cardRow(x));
  function table() {
    if (q.d) return h("div.proof-spot", face(q.d.board), h("div.check-cards", cardRow(q.d.hero.cards), h("p.soft", `Pot ${Math.round(q.d.pot * 100) / 100} bb${q.d.toCall && q.d.acts.some((a) => a.t === "c") ? `, ${Math.round(q.d.toCall * 100) / 100} to call` : ""}`)));
    if (!q.cards) return null;
    return h("div.proof-spot", face(q.cards.board), q.cards.me && h("div.proof-both", [["You", q.cards.me], q.cards.foe && ["They", q.cards.foe]].filter(Boolean).map(([w, c]) => h("div", h("small.soft", w), cardRow(c)))));
  }
  async function ask() {
    paint();
    on.disabled = true;
    fill(on, "Pick an answer");
    fill(page, h("section.ln-ask", h("p.soft", { role: "status" }, "Dealing a question")));
    try {
      q = await nextQuestion(l.prove, { used, kinds, at: marks.length });
    } catch (e) {
      console.warn("proof:", e.message || e);
      if (!gone && e.shut) fill(page, h("section.ln-ask", h("h2", "This lesson cannot be proven right now"), h("p", "The spots it asks about are not graded: our solutions are too rough there. Reading it is enough.")));
      else if (!gone) fill(page, h("section.ln-ask", h("h2", "No question came up"), h("p", "The solved examples could not be loaded. Nothing is lost, try again in a moment."), h("div", h("button.btn", { type: "button", onclick: ask }, "Try again"))));
      return;
    }
    if (gone) return;
    used.add(q.id);
    kinds[q.kind] = (kinds[q.kind] || 0) + 1;
    const said = h("div.why", { role: "status" });
    const answer = (i) => {
      const r = q.answer(i);
      marks.push(r.right);
      feel(r.right ? "right" : "wrong");
      fill(said, h("div.said.land", { class: r.right ? "yes" : "no" }, h("span.said-mark", icon(r.right ? "check" : "cross")), h("div", h("b", r.right ? "Right. " : "Not this time. "), h("p", r.why))));
      on.disabled = false;
      fill(on, marks.length < GOAL.of ? "Next question" : "See the result");
      paint();
      on.focus({ preventScroll: true });
      said.scrollIntoView({ block: "nearest" });
      return r;
    };
    let given = false;
    const choices = q.options ? h("div.answers", q.options.map((t, i) => h("button.btn", { type: "button", "aria-label": q.boards ? prettyAll(q.boards[i]) : undefined, onclick: (e) => {
      if (given) return;
      given = true;
      const { ok } = answer(i);
      [...e.currentTarget.parentNode.children].forEach((b, k) => {
        b.setAttribute("aria-disabled", "true");
        b.classList.add(k === ok ? "right" : k === i ? "wrong" : "rest");
        if (k === ok || k === i) b.append(icon(k === ok ? "check" : "cross"));
      });
    } }, q.boards ? cardRow(q.boards[i], { small: true }) : h("span", t)))) : actTiles(q.acts, q.freq, (i) => answer(i), (i) => q.answer(i).right);
    fill(page, h("section.ln-ask.land", { "aria-label": `Question ${marks.length + 1}` }, h("h2", { tabindex: "-1" }, q.ask || "What do you do?"), q.say && h("p", q.say), table(), h("div.check", choices, said)));
    page.querySelector("h2").focus({ preventScroll: true });
  }
  function result() {
    const right = marks.filter(Boolean).length;
    const passed = right >= GOAL.pass;
    if (short) {
      const old = kept();
      store.put("meta", "lessons", { ...old, mastery: { ...old.mastery, [l.id]: checked(old.mastery?.[l.id] || { at: Date.now(), right, of: GOAL.of }, right) } });
      return checkEnd(right, passed);
    }
    if (passed) {
      const old = kept();
      const step = { ...old.step, [l.id]: 0 };
      store.put("meta", "lessons", { ...old, done: { ...old.done, [l.id]: old.done?.[l.id] || Date.now() }, step, mastery: { ...old.mastery, [l.id]: proved(old.mastery?.[l.id], right, GOAL.of) } });
    }
    const next = nextLesson();
    const again = () => ((marks.length = 0), Object.keys(kinds).forEach((k) => delete kinds[k]), restart());
    count.textContent = "";
    fill(page, h("section.ln-ask", h("div.proof-end", medal(l, passed ? 1 : right / GOAL.of, passed), h("h2", { tabindex: "-1" }, passed ? "Proven" : `${right} of ${GOAL.of}`), h("p", passed ? `${right} of ${GOAL.of} right. ${stopped("You can " + l.can[0].toLowerCase() + l.can.slice(1))}` : `${GOAL.pass} are needed. The questions are new each time, so another round is real practice. Reading the lesson once more helps too.`)),
      h("div.wrap.proof-more", passed && h("button.btn", { type: "button", onclick: again }, "Another round"), h("button.btn", { type: "button", onclick: () => pg.open(l.id, true) }, "Read the lesson"))));
    // The next step is the main one: on with the course after a pass, another round after a miss.
    const go2 = !passed ? h("button.btn.main", { type: "button", onclick: again }, "Try again") : next ? h("button.btn.main", { type: "button", onclick: () => pg.open(next.id, true) }, `Next: ${next.name}`) : h("button.btn.main", { type: "button", onclick: () => pg.close() }, "All lessons");
    fill(dock, go2);
    page.querySelector("h2").focus({ preventScroll: true });
  }
  /** One round is all: whoever missed it reads the lesson again, and it comes back in a week. */
  function checkEnd(right, passed) {
    count.textContent = "";
    fill(page, h("section.ln-ask", h("div.proof-end", medal(l, passed ? 1 : right / GOAL.of, passed), h("h2", { tabindex: "-1" }, passed ? "Still there" : "Worth another look"),
      h("p", `${right} of ${GOAL.of} right. ${passed ? againSay(kept().mastery[l.id]) : "Your proof stays. Read the lesson once more; the check comes back in a week."}`))));
    const done = (main) => h(main ? "button.btn.main" : "button.btn", { type: "button", onclick: () => go("home") }, "Done");
    const reread = h("button.btn.main", { type: "button", onclick: () => pg.open(l.id, true) }, "Read the lesson");
    dock.classList.toggle("one", passed);
    dock.classList.toggle("two", !passed);
    fill(dock, passed ? done(true) : [done(false), reread]);
    page.querySelector("h2").focus({ preventScroll: true });
  }
  const restart = () => (fill(dock, on), ask());
  const onKey = (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey || document.querySelector("dialog[open]") || e.target.closest?.("input,select,textarea,[role=dialog]")) return;
    if (+e.key > 0) page.querySelectorAll(".answers .btn,.acts .act")[+e.key - 1]?.click();
  };
  fill(el, root);
  ask();
  return Object.assign(onKey, { stop: () => (gone = true) });
}

/* ---------- the course ---------- */

const time = (m) => (m < 90 ? `${m} minutes` : `about ${Math.round(m / 30) / 2} hours`);

function front(el, pg) {
  const done = doneMap();
  const { step = {}, mastery = {} } = kept();
  const n = LESSONS.filter((l) => done[l.id] && !proves(l)).length;
  const unread = nextLesson();
  // Which lesson leads is decided in next.js, for every screen: the week's focus first, then the course in its order.
  const { lesson: next, prove: proof, planned } = chosen();
  const far = LESSONS.find((l) => !done[l.id] || proves(l)) || null;
  const share = (l) => (done[l.id] ? (proves(l) ? 0.8 : 1) : ((step[l.id] || 0) / (steps(l).length - 1)) * 0.8);
  const due = checkToday()?.lesson;
  const begun = next && step[next.id] > 0;
  const state = (l) => (l === due ? "Proven, a short check is due" : mastery[l.id] ? `Proven, ${mastery[l.id].right} of ${mastery[l.id].of}` : done[l.id] ? (l.prove ? "Read, not proven yet" : "Finished") : step[l.id] ? `Step ${step[l.id] + 1} of ${steps(l).length}` : `${minutes(l)} min`);
  const stop = (l) => h("li.stop", { class: l === next ? "next" : done[l.id] ? "past" : "" }, h("button", { type: "button", onclick: () => pg.open(l.id) },
    medal(l, share(l), !!done[l.id] && !proves(l)),
    h("span.stop-say", h("b", l.name), h("small", l.can || l.sum), h("small.stop-state", state(l)))), done[l.id] && l.prove && h("button.btn.quiet.small.stop-prove", { type: "button", "aria-label": `${l === due ? "Check" : mastery[l.id] ? "Prove again" : "Prove it"}: ${l.name}`, onclick: () => pg.open((l === due ? "check:" : "prove:") + l.id) }, l === due ? "Check" : mastery[l.id] ? "Again" : "Prove it"));
  const path = h("div.path", PARTS.map((p) => {
    const ls = p.ids.map(lesson).filter(Boolean);
    const k = ls.filter((l) => done[l.id] && !proves(l)).length;
    return h("section", h("header", h("h2", p.name), h("span.soft.num", k === ls.length ? "Done" : k ? `${k} of ${ls.length}` : time(ls.reduce((m, l) => m + minutes(l), 0)))), h("ol", ls.map(stop)));
  }));
  const wire = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  wire.setAttribute("class", "wire");
  wire.setAttribute("aria-hidden", "true");
  path.prepend(wire);
  fill(el, h("div.course",
    h("div.course-now",
      h("div.head", h("h1", "Learn"), h("p.soft", n === LESSONS.length ? "Course finished" : n ? `${n} of ${LESSONS.length} lessons done` : `${LESSONS.length} short lessons, ${time(LESSONS.reduce((m, l) => m + minutes(l), 0))}. A lesson counts when you have proved it.`)),
      next ? h("button.course-hero", { type: "button", onclick: () => pg.open(proof ? "prove:" + next.id : next.id) },
        h("span.course-art", tableTop(), medal(next, share(next), false)),
        h("b", next.name), h("span", planned && next !== far ? `Fits this week's focus, ${focus().name}. ` : "", proof ? `You have read it. ${PROOF.of} questions show whether it stuck.` : stopped(next.can || next.sum)),
        h("span.course-go", proof ? "Prove it" : begun ? `Continue, step ${step[next.id] + 1}` : lessonsDone() ? `Start, ${minutes(next)} minutes` : next === LESSONS[0] ? "Start the first lesson" : `Start, ${minutes(next)} minutes`, icon("M9 5l7 7-7 7")))
        : h("div.course-hero", h("span.course-art", tableTop()), h("b", "Every lesson finished"), h("span", "They stay open to read again. Practice is where it sticks."), h("button.course-go", { type: "button", onclick: () => go("practice") }, "Go to practice", icon("M9 5l7 7-7 7"))),
      n > 0 && h("div.course-sum", h("div.bar", { role: "progressbar", "aria-label": "Lessons finished", "aria-valuemin": "0", "aria-valuemax": String(LESSONS.length), "aria-valuenow": String(n) }, h("i", { style: { width: (n / LESSONS.length) * 100 + "%" } }))),
      h("div.wrap", unread && unread !== next && h("button.btn", { type: "button", onclick: () => pg.open(unread.id) }, proof ? `Next lesson: ${unread.name}` : `Next in the course: ${unread.name}`), h("button.btn", { type: "button", onclick: () => pg.open("glossary") }, "Glossary"))),
    path));
  // The line through the stops: solid as far as the player has come, dashed after that.
  const string = () => {
    const box = path.getBoundingClientRect();
    if (!box.width) return;
    const pts = [...path.querySelectorAll(".medal")].map((m) => {
      const r = m.getBoundingClientRect();
      return [r.left + r.width / 2 - box.left, r.top + r.height / 2 - box.top];
    });
    const curve = (list) => list.map(([x, y], i) => {
      if (!i) return `M${x} ${y}`;
      const [a, b] = list[i - 1];
      return `C${a} ${(b + y) / 2} ${x} ${(b + y) / 2} ${x} ${y}`;
    }).join("");
    const k = far ? LESSONS.indexOf(far) : pts.length - 1;
    wire.setAttribute("viewBox", `0 0 ${box.width} ${box.height}`);
    wire.innerHTML = `<path class="todo" d="${curve(pts.slice(k))}"/><path class="done" d="${curve(pts.slice(0, k + 1))}"/>`;
  };
  string();
  const ro = "ResizeObserver" in window ? new ResizeObserver(string) : null;
  ro?.observe(path);
  return () => ro?.disconnect();
}

export function show(el, opt = {}) {
  let shown;
  let clean = null;
  let key = null;
  const pg = pages("learn", (id) => draw(id));
  function draw(id) {
    clean?.();
    clean = key = null;
    const [, how, name] = id?.match(/^(prove|check):(.*)$/) || [];
    const toProve = !!how;
    const l = id && lesson(name || id);
    shown = l || id === "glossary" ? id : null;
    if (l && toProve && l.prove) clean = (key = proofPage(el, l, pg, how === "check" && checkToday()?.lesson === l)).stop;
    else if (l) key = lessonPage(el, l, pg);
    else if (id === "glossary") fill(el, glossaryPage((to) => pg.open(to), () => pg.close()));
    else clean = front(el, pg);
  }
  const onKey = (e) => key?.(e);
  addEventListener("keydown", onKey);
  // Swapped in, so that Back leads to the page the lesson was opened from.
  if (opt.lesson && lesson(opt.lesson)) pg.open((opt.check ? "check:" : opt.prove ? "prove:" : "") + opt.lesson, true);
  else draw(pg.now());
  // Another device may finish a lesson, or the account may open after this page did.
  const off = store.watch(() => shown === null && draw(null));
  return () => (off(), clean?.(), removeEventListener("keydown", onKey), pg.stop());
}
