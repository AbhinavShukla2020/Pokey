// The study plan on the Tutor screen: the focus, its steps with links, and what has been ticked off.
import { BLUNT } from "./honest.js";
import { h, fill, ago } from "./util.js";
import { go, icon } from "./app.js";
import * as store from "./store.js";
import { settings } from "./settings.js";
import { analyse } from "./leaks.js";
import { noLonger } from "./guessed-answers.js";
import { strayFigures } from "./tutor-check.js";
import { gains, nextPlan, outdated, planFacts, progress, soundPlan, works } from "./tutor-plan.js";
import { topic, topicOfSituation } from "./tutor-topics.js";
import { goal, session } from "./next.js";
import { SPOTS } from "./retest.js";
import { startQuiz } from "./tutor-quiz.js";
import { onlySure } from "./trust.js";

const DOC = "plan";
const read = () => {
  const p = store.get("meta", DOC)?.plan;
  return soundPlan(p) ? p : null;
};
const write = (plan) => store.put("meta", DOC, { kind: DOC, plan });

async function known() {
  const [tree, dr] = await Promise.all([import("./tree.js"), import("./drills.js").catch(() => null)]);
  const flops = await tree.libraryIndex().catch(() => []);
  const sessions = store.all("sessions");
  const now = Date.now();
  const g = goal();
  const about = topicOfSituation(g?.place);
  const wish = about ? { topic: about.id, at: g.start || 0, name: g.name } : null;
  return { wish, seats: settings().seats || 6, check: store.get("meta", "check") || null, sessions, analysis: analyse(sessions), lessons: store.get("meta", "lessons")?.done || {}, flops, now, due: store.all("cards").filter((c) => c.due <= now && c.attempt && !noLonger(c.attempt) && (!onlySure() || dr?.isSure(c.attempt))).length, drills: dr?.DRILLS ? new Set(dr.DRILLS.filter((d) => d.available !== false).map((d) => d.id)) : null, byName: dr?.byName ? new Set(dr.byName().map((d) => d.id)) : null };
}
/** The plan as it stands, made or changed when the results call for it. */
export async function currentPlan(fresh = false) {
  const x = await known();
  let plan = read();
  const reason = plan && !fresh && outdated(plan, x);
  if (!plan || fresh || reason) write((plan = nextPlan(plan, x, reason || "", fresh)));
  const w = works(plan, x);
  return { plan, p: { ...progress(plan, x), works: w }, better: gains(plan, x), works: w };
}

/** Lead the player to a step of the plan. */
export function openStep(s) {
  // Looking at a spot leaves no result behind, so opening it is what counts.
  const now = read();
  if (s.kind === "study" && !s.done && now) write({ ...now, ticked: { ...now.ticked, study: Date.now() } });
  s.kind === "quiz" ? startQuiz(s.topic) : go(...s.go);
}

/** Claude's wording, once, for a plan the player has just asked for. A plan the app made by itself keeps the app's words. */
const tried = new Set();
async function word(plan, p, then) {
  if (plan.words || settings().coach === "ask" || tried.has(plan.made)) return;
  tried.add(plan.made);
  const { aiReady, ask } = await import("./ai.js");
  const { noted, resting } = await import("./coach.js");
  if (resting() || !(await aiReady()).ok) return;
  const facts = planFacts(plan, p);
  try {
    const r = await ask([{ role: "user", content: `You are the tutor in a poker trainer. The app chose this week's study plan:\n${facts.map((f) => "- " + f).join("\n")}\n\nWrite two sentences to the player, at most 45 words: what goes wrong at the table and what to watch for while doing the steps. ${BLUNT} Plain words, "you", no greeting, no headings, no em dashes. Use no figure that is not above and promise no result. Do not list the steps; they are on screen.` }], { effort: "high" });
    noted(null);
    const text = String(r.text || "").replace(/\s*\u2014\s*/g, ", ").replace(/[*_#`]/g, "").replace(/\s+/g, " ").trim();
    if (!text || r.truncated || /^\s*([-*#]|\d+\.)\s/m.test(r.text) || text.length > 420 || strayFigures(text, facts).length) return;
    const now = read();
    if (now?.made !== plan.made) return;
    write({ ...now, words: text });
    then(text);
  } catch (e) {
    noted(e);
  }
}

/** How the idea of the week is going, only as far as the answers can tell. */
const betterSay = (c) => (!c?.n ? "" : c.say === "few" ? `${c.n} ${c.n === 1 ? "answer" : "answers"} on this since. From ${c.need} on you will see how it is going.`
  : `On spots just as hard: ${c.before} of 100 before, ${c.now} over ${c.n} answers since. ${{ up: "That is more than luck.", down: "That is a real drop, so take these spots slowly.", same: "A gap like that can be chance." }[c.say]}`);
export function planPart({ off }) {
  const box = h("section.tm-plan", h("h3", "This week"), h("p.soft", "Looking at your results"));
  const draw = async (fresh) => {
    const { plan, p, better, works: focuses } = await currentPlan(fresh);
    const all = p.done === p.of;
    const why = h("p", plan.words || plan.why);
    const tick = (s) => {
      const now = read();
      if (!now) return;
      const ticked = { ...now.ticked };
      ticked[s.id] ? delete ticked[s.id] : (ticked[s.id] = Date.now());
      write({ ...now, ticked });
      draw();
    };
    // What comes first is decided in next.js: today's session, then the first open step.
    const today = session();
    const up = p.steps.find((s) => !s.done);
    const talk = async () => {
      const { Chat, open: show } = await import("./tutor.js");
      const c = new Chat({ kind: "topic", title: `This week: ${plan.title}`, facts: planFacts(plan, p) });
      show(c);
      c.send("Talk me through this week's plan. What should I watch for?", { effort: "high", lookups: false });
    };
    fill(box,
      h("div.tm-plan-top", h("div", h("h3", `This week: ${topic(plan.topic).name}`), topic(plan.topic).term && h("small.soft", `Players say: ${topic(plan.topic).term}`), h("small.soft", `Made ${ago(plan.made)}`)), h("span.num.tm-count", `${p.done} of ${p.of}`)),
      plan.note && h("p.tm-note", { role: "status" }, plan.note), why,
      today.state !== "done" && !all && h("button.tm-first", { type: "button", onclick: () => go("practice", { mode: "daily" }) }, h("span", h("b", today.state === "begun" ? "First, carry on with today's session" : "First, today's session"), h("span.soft", `${today.left} spots, some of them on this`)), icon("next")),
      focuses.filter((w) => w.state === "ready").slice(0, 1).map((w) => h("button.tm-first", { type: "button", onclick: () => go("practice", { mode: "retest", focus: w.id }) }, h("span", h("b", "Take a re-test"), h("span.soft", `${SPOTS} spots show whether this has got better: ${w.title[0].toLowerCase()}${w.title.slice(1)}`)), icon("next"))),
      h("ol.tm-steps", p.steps.map((s) => h("li", { class: s.done ? "done" : s === up ? "up" : "" },
        h("button.tm-tick", { type: "button", role: "checkbox", "aria-checked": String(s.done), "aria-label": s.text, disabled: s.done && !plan.ticked[s.id], onclick: () => tick(s) }, h("i", s.done && icon("check"))),
        h("button.tm-step", { type: "button", onclick: () => openStep(s) }, h("b", s.text), h("span.soft", s.sub)),
        s.goal > 1 && !s.done && h("span.num.soft.tm-n", `${s.n}/${s.goal}`)))),
      betterSay(p.compared) && h("p.soft.num", betterSay(p.compared)),
      focuses.filter((w) => w.state === "better" && !w.still).slice(0, 1).map((w) => h("p", h("b", `Better, shown by a re-test: ${w.title[0].toLowerCase()}${w.title.slice(1)}. `), `It went wrong ${w.last.now.o} times in ${w.last.now.n} chances, before that ${w.last.before.o} in ${w.last.before.n}.`)),
      better[0] && !focuses.some((w) => w.id === better[0].id && w.state === "better") && h("p", h("b", `Getting rarer: ${better[0].title[0].toLowerCase()}${better[0].title.slice(1)}. `), better[0].text),
      all && h("p", "All steps done."),
      h("div.wrap", all && h("button.btn.small.main", { type: "button", onclick: () => draw(true) }, "Make the next plan"),
        !off && h("button.btn.small", { type: "button", onclick: talk }, "Talk me through it"),
        !all && h("button.btn.small.quiet", { type: "button", onclick: () => draw(true) }, "New plan")));
    if (fresh && !off) word(plan, p, (t) => (why.textContent = t));
  };
  draw().catch((e) => (console.warn("plan", e), fill(box, h("h3", "This week"), h("p.soft", "The plan could not be made."))));
  return box;
}
