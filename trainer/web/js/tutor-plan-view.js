// "This week" as it is shown: the pieces with their minutes and what is done of each (pieces), how it is going (weekEnd), and the whole of it on
// the Tutor screen (planPart). Progress uses the same parts, so there is one plan and one way to read it.
import { shutPlace } from "./skills.js";
import { BLUNT } from "./honest.js";
import { h, fill } from "./util.js";
import { go, icon } from "./app.js";
import * as store from "./store.js";
import { settings } from "./settings.js";
import { unit } from "./setup.js";
import { analyse } from "./leaks.js";
import { noLonger, riversKept } from "./guessed-answers.js";
import { strayFigures } from "./tutor-check.js";
import { CLOSERS, gains, nextPlan, outdated, planFacts, progress, soundPlan, works } from "./tutor-plan.js";
import { topic, topicOfSituation } from "./tutor-topics.js";
import { goal, session } from "./next.js";
import { kept as ranges } from "./range-progress.js";
import { narrow } from "./beginner.js";
import { closeOpens } from "./close-opens.js";
import { KNOWN_BEFORE } from "./table-rates.js";
import { SPOTS } from "./retest.js";
import { startQuiz } from "./tutor-quiz.js";
import { SURE, onlySure } from "./trust.js";

const DOC = "plan";
const read = () => {
  const p = store.get("meta", DOC)?.plan;
  return soundPlan(p) ? p : null;
};
const write = (plan) => store.put("meta", DOC, { kind: DOC, plan });

async function known() {
  const [tree, dr, spots] = await Promise.all([import("./tree.js"), import("./drills.js").catch(() => null), import("./range-spots.js").catch(() => null)]);
  const flops = await tree.libraryIndex().catch(() => []);
  const sessions = store.all("sessions");
  const now = Date.now();
  await Promise.all([closeOpens(), riversKept(store)]); // the measured values before the flop, which put the findings in order
  const g = goal();
  const about = topicOfSituation(g?.place);
  const gone = dr?.closed?.();
  const wish = about && !(gone && shutPlace(g.place, gone)) ? { topic: about.id, at: g.start || 0, name: g.name } : null; // a goal that practice cannot deal waits in Progress
  return { wish, seats: settings().seats || 6, check: store.get("meta", "check") || null, sessions, analysis: analyse(sessions), flops, ranges: ranges(), closers: new Map(CLOSERS.filter((id) => dr?.drill?.(id)?.available && (!onlySure() || SURE.has(id))).map((id) => [id, dr.drill(id).name])), whole: !narrow() && !!spots?.hasRanges(flops), now, due: store.all("cards").filter((c) => c.due <= now && c.attempt && !noLonger(c.attempt) && (!onlySure() || dr?.isSure(c.attempt))).length, drills: dr?.DRILLS ? new Set(dr.DRILLS.filter((d) => d.available !== false).map((d) => d.id)) : null, shut: dr?.closed?.() || null, byName: dr?.byName ? new Set(dr.byName().map((d) => d.id)) : null };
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
  // Looking at a spot leaves no result behind, so opening it is what counts. Each visit leads to the next hand.
  const now = read();
  const at = s.looks?.length ? s.n % s.looks.length : 0;
  if (s.kind === "study" && !s.done && now) write({ ...now, ticked: { ...now.ticked, [`${s.id}.${at}`]: Date.now() } });
  s.kind === "quiz" ? startQuiz(s.topic) : go(...(s.looks?.[at]?.go || s.go));
}
/** The pieces of the week, each with its minutes or how much of it is done. `tick(step)`: marks one by hand, where that is offered. */
export function pieces(plan, p, tick) {
  const up = p.steps.find((s) => !s.done);
  return h("ol.tm-steps", p.steps.map((s) => h("li", { class: s.done ? "done" : s === up ? "up" : "" },
    tick ? h("button.tm-tick", { type: "button", role: "checkbox", "aria-checked": String(s.done), "aria-label": s.text, disabled: s.done && !plan.ticked[s.id], onclick: () => tick(s) }, h("i", s.done && icon("check"))) : h("span.tm-tick", { "aria-checked": String(s.done), "aria-hidden": "true" }, h("i", s.done && icon("check"))),
    h("button.tm-step", { type: "button", onclick: () => openStep(s) }, h("b", s.text), h("span.soft", s.looks?.[s.n] && !s.done && s.n ? `Next: ${s.looks[s.n].sub}` : s.sub),
      !s.done && s.n > 0 && h("i.tm-bar", { "aria-hidden": "true", style: { "--n": `${(100 * s.n) / s.goal}%` } })),
    h("span.num.soft.tm-n", s.done ? "Done" : s.n ? `${s.n} of ${s.goal}` : `${s.min} min`))));
}
const DAYS = (n) => (n > 1 ? `${n} days left` : n ? "Last day" : "The week is over");
export const weekSay = (p) => `${p.done} of ${p.of} done, ${DAYS(p.left).toLowerCase()}`;
/** What the mistake costs at a table and what that rests on: measured prices only, hard hands apart. */
export function costSay(plan, short = false) {
  const c = plan.cost;
  if (!c || c.per100 === undefined) return "";
  if (c.per100 === null) return "What this costs at a table is not known: these were hard hands, or mistakes without a measured price.";
  const out = [c.hard && `${c.hard} hard ${c.hard === 1 ? "hand" : "hands"}`, c.open && `${c.open} without a measured price`].filter(Boolean).join(" and ");
  const size = c.per100 < 0.05 ? "At a table this costs less than 0.05 bb in every 100 hands, because such spots are rare" : `At a table this costs about ${unit().say(c.per100)} in every 100 hands`;
  const head = `${size}${plan.top ? ", more than anything else we found" : ""}.`;
  if (short) return c.per100 < 0.05 ? "Such spots are rare, so this costs little." : `This habit costs about ${unit().say(c.per100)} per 100 hands.`; // one line on a phone
  return `${head} Worked out from ${c.n} graded ${c.n === 1 ? "mistake" : "mistakes"}${out ? `, without ${out}` : ""}.${c.before ? ` ${c.before.n} of your ${c.before.of} answers before the flop have a measured price; at a table about ${Math.round(100 * KNOWN_BEFORE)} of 100 do.` : ""}`;
}
/** Did it get better: said once there is something to say, at the end of the week in any case. And how the last week ended. */
export function weekEnd(plan, p) {
  const v = p.verdict;
  const over = p.done === p.of || p.left <= 1;
  const last = plan.past?.[0];
  return h("div.tm-end", (over || v.say !== "few" || p.compared.n > 0) && h("p", { class: v.say === "up" ? "ok" : "" }, h("b", over ? "Did it get better? " : "So far: "), v.text),
    last?.end && plan.made - last.made < 21 * 864e5 && h("p.soft", h("b", `Last week, ${last.title[0].toLowerCase()}${last.title.slice(1)}: `), last.end));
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
    const talk = async () => {
      const { Chat, open: show } = await import("./tutor.js");
      const c = new Chat({ kind: "topic", title: `This week: ${plan.title}`, facts: planFacts(plan, p) });
      show(c);
      c.send("Talk me through this week's plan. What should I watch for?", { effort: "high", lookups: false });
    };
    fill(box,
      h("div.tm-plan-top", h("div", h("h3", `This week: ${topic(plan.topic).name}`), topic(plan.topic).term && h("small.soft", `Players say: ${topic(plan.topic).term}`), h("small.soft", DAYS(p.left))), h("span.num.tm-count", `${p.done} of ${p.of}`)),
      plan.note && h("p.tm-note", { role: "status" }, plan.note), why, costSay(plan) && h("p.soft", costSay(plan)),
      today.state !== "done" && !all && h("button.tm-first", { type: "button", onclick: () => go("practice", { mode: "daily" }) }, h("span", h("b", today.state === "begun" ? "First, carry on with today's session" : "First, today's session"), h("span.soft", `${today.left} spots, some of them on this`)), icon("next")),
      focuses.filter((w) => w.state === "ready").slice(0, 1).map((w) => h("button.tm-first", { type: "button", onclick: () => go("practice", { mode: "retest", focus: w.id }) }, h("span", h("b", "Take a re-test"), h("span.soft", `${SPOTS} spots show whether this has got better: ${w.title[0].toLowerCase()}${w.title.slice(1)}`)), icon("next"))),
      pieces(plan, p, tick),
      weekEnd(plan, p),
      focuses.filter((w) => w.state === "better" && !w.still).slice(0, 1).map((w) => h("p", h("b", `Better, shown by a re-test: ${w.title[0].toLowerCase()}${w.title.slice(1)}. `), `It went wrong ${w.last.now.o} times in ${w.last.now.n} chances, before that ${w.last.before.o} in ${w.last.before.n}.`)),
      better[0] && !focuses.some((w) => w.id === better[0].id && w.state === "better") && h("p", h("b", `Getting rarer: ${better[0].title[0].toLowerCase()}${better[0].title.slice(1)}. `), better[0].text),
      all && h("p", "All pieces done."),
      h("div.wrap", all && h("button.btn.small.main", { type: "button", onclick: () => draw(true) }, "Plan the next week"),
        !off && h("button.btn.small", { type: "button", onclick: talk }, "Talk me through it"),
        !all && h("button.btn.small.quiet", { type: "button", onclick: () => draw(true) }, "Something else")));
    if (fresh && !off) word(plan, p, (t) => (why.textContent = t));
  };
  draw().catch((e) => (console.warn("plan", e), fill(box, h("h3", "This week"), h("p.soft", "The plan could not be made."))));
  return box;
}
