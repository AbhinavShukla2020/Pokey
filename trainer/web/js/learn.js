// Learn: the course list and one lesson at a time. The words are in lessons.js, the live examples
// in lesson-live.js.
import { h, fill, markdown } from "./util.js";
import { go, icon } from "./app.js";
import * as store from "./store.js";
import { pages } from "./pages.js";
import { LESSONS, lesson } from "./lessons.js";
import { LIVE, liveQuestion } from "./lesson-live.js";

/** A phrase as a sentence. */
export const stopped = (t) => (/[.?!]$/.test(t) ? t : t + ".");
const TICK = "M5 12.5l4.5 4.5L19 7.5";
const doneMap = () => store.get("meta", "lessons")?.done || {};
/** The first lesson not finished yet, or null when all are. */
export const nextLesson = () => LESSONS.find((l) => !doneMap()[l.id]) || null;
export const lessonsDone = () => LESSONS.filter((l) => doneMap()[l.id]).length;
const finish = (id) => {
  if (doneMap()[id]) return;
  const old = store.get("meta", "lessons") || {};
  store.put("meta", "lessons", { ...old, done: { ...old.done, [id]: Date.now() } });
};

/** The first of these drills that can be played now, or null. */
export async function drillFor(ids = []) {
  const m = await import("./drills.js").catch(() => null);
  return ids.map((id) => m?.DRILLS?.find((d) => d.id === id)).find(Boolean) || null;
}

/** Draw a part of the page only when the reader is about to reach it. */
function lazy(make) {
  const el = h("div.live");
  const put = () => {
    try {
      fill(el, make());
    } catch (e) {
      console.error(e);
      el.remove();
    }
  };
  if (!("IntersectionObserver" in window)) return put(), el;
  const io = new IntersectionObserver((x) => x.some((e) => e.isIntersecting) && (io.disconnect(), put()), { rootMargin: "500px" });
  io.observe(el);
  return el;
}

function question(c, no, onAnswer) {
  const el = h("div.check", { role: "group", "aria-label": `Question ${no}` });
  const draw = ({ a, good, why }) => {
    const said = h("p.why", { role: "status" });
    const row = h("div.answers", a.map((t, i) => h("button.btn", { type: "button", onclick: () => {
      if (row.dataset.done) return;
      row.dataset.done = "1";
      [...row.children].forEach((b, k) => {
        b.setAttribute("aria-disabled", "true");
        if (good(k)) b.classList.add("right");
        else if (k === i) b.classList.add("wrong");
      });
      fill(said, h("b", { class: good(i) ? "ok" : "bad" }, good(i) ? "Right. " : "Not quite. "), why);
      onAnswer(good(i));
    } }, t)));
    fill(el, h("p.q", c.q), row, said);
  };
  if (!c.solver) draw({ a: c.a, good: (i) => i === c.ok, why: c.why });
  else {
    fill(el, h("p.q", c.q), h("p.soft", "Asking the solver"));
    liveQuestion(c.solver).then((r) => draw({ a: r.options, good: (i) => r.good[i], why: r.why }), () => (el.remove(), onAnswer(null)));
  }
  return el;
}

function lessonPage(el, l, pg) {
  const at = LESSONS.indexOf(l);
  const after = LESSONS[at + 1];
  const end = h("p.soft", { role: "status" });
  let left = l.checks.length;
  let right = 0;
  let asked = 0;
  const say = () => {
    if (left > 0) fill(end, doneMap()[l.id] ? "You have finished this lesson before." : `Answer ${left === l.checks.length ? "the questions" : left === 1 ? "one more question" : `${left} more questions`} to finish the lesson.`);
    else fill(end, `Lesson finished. ${right} of ${asked} right.`);
  };
  const answered = (ok) => {
    left--;
    if (ok !== null) asked++, (right += ok ? 1 : 0);
    if (left === 0) finish(l.id);
    say();
  };
  say();
  const actions = h("div.wrap.lesson-acts");
  const practise = h("span.link-slot");
  const tutor = h("span.link-slot");
  const tutorCtx = { kind: "topic", title: l.name, facts: [`The player is reading the lesson "${l.name}".`, ...l.facts], opener: `Help me understand ${l.name[0].toLowerCase() + l.name.slice(1)}.` };
  drillFor(l.drills).then((d) => fill(practise, h("button.btn.main", { type: "button", title: d?.name, onclick: () => go("practice", d ? { drill: d.id } : {}) }, d ? "Practise this" : "Practise")));
  import("./tutor.js").then((m) => fill(tutor, m.tutorButton(tutorCtx, "Ask the tutor"))).catch(() => {});
  add(actions, practise, tutor, after && h("button.btn", { type: "button", onclick: () => pg.open(after.id, true) }, `Next: ${after.name}`));
  fill(el,
    h("button.btn.quiet.small.back", { type: "button", onclick: () => pg.close() }, icon("M15 5l-7 7 7 7"), "All lessons"),
    h("article.lesson",
      h("header", h("h1", l.name), h("p.soft", `Lesson ${at + 1} of ${LESSONS.length}. ${stopped(l.sum)}`)),
      l.body.map((b) => (typeof b === "string" ? markdown(b) : b.h ? h("h2", b.h) : lazy(() => LIVE[b.live](b))))),
      h("section.checks", h("h2", "Check yourself"), l.checks.map((c, i) => question(c, i + 1, answered))),
      end, actions);
}
const add = (el, ...kids) => el.append(...kids.filter(Boolean));

function front(el, pg) {
  const done = doneMap();
  const n = lessonsDone();
  const next = nextLesson();
  fill(el,
    h("div.head", h("div", h("h1", "Learn"), h("p.soft", n === 0 ? "Fourteen short lessons, in order. Each has a live example from the solver and a few questions.".replace("Fourteen", String(LESSONS.length)) : n === LESSONS.length ? "You have finished every lesson. They stay open to read again." : `${n} of ${LESSONS.length} lessons finished.`)),
      next && h("button.btn.main", { type: "button", onclick: () => pg.open(next.id) }, n ? `Continue: ${next.name}` : "Start the first lesson")),
    h("ol.lessons", LESSONS.map((l, i) => h("li", h("button.lesson-row", { type: "button", class: l === next ? "next" : "", onclick: () => pg.open(l.id) },
      h("span.no", { class: done[l.id] ? "done" : "", "aria-hidden": "true" }, done[l.id] ? icon(TICK) : i + 1), h("span", h("b", l.name), h("span.soft", l.sum)), done[l.id] && h("span.sr-only", "Finished"))))));
}

export function show(el, opt = {}) {
  let shown;
  const pg = pages("learn", (id) => draw(id));
  function draw(id) {
    const l = id && lesson(id);
    shown = l ? id : null;
    l ? lessonPage(el, l, pg) : front(el, pg);
  }
  // Swapped in, so that Back leads to the page the lesson was opened from.
  if (opt.lesson && lesson(opt.lesson)) pg.open(opt.lesson, true);
  else draw(pg.now());
  // Another device may finish a lesson, or the account may open after this page did.
  const off = store.watch(() => shown === null && front(el, pg));
  return () => (off(), pg.stop());
}
