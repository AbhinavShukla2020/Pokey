// Progress: what the stored answers say, with the most useful finding first, and the coach's report.
import { simple as sizeless } from "./beginner.js";
import { h, fill, toast, sum, clamp, markdown, day, uid, ago } from "./util.js";
import { className, prettyAll } from "./cards.js";
import { rangeGrid, mixFill } from "./grid.js";
import { rangeSay, rangeTimes } from "./range-progress.js";
import { card, cardRow } from "./table.js";
import { motif } from "./motif.js";
import { setSetting, settings } from "./settings.js";
import { plays } from "./setup.js";
import { plainly } from "./finding-words.js";
import { MOST, handView, headOf, leadOf, leakDrill, playSays, topLeaks } from "./top-leaks.js";
import * as store from "./store.js";
import { go, icon } from "./app.js";
import { SURE, lateOwn, onlySure } from "./trust.js";
import { noTurn, shutTurn } from "./multiway-lib.js";
import { recountNote } from "./recount.js";
import { activity, analyse, analysisFacts, flatten, mistakeText, playedSay, suggestDrills } from "./leaks.js";
import { leanOf, leanSay, leanWord } from "./lean.js";
import { MIN_SKILL, direction, drillFor, focusProgress, goingSay, habits, keyOf, lessonsFor, shutPlace, skillFacts, skillMap, trends, week as weekOf } from "./skills.js";
import { crowdSay } from "./crowd.js";
import { GRADES, STREETS, tooFine } from "./model.js";
import { guessedIn, noLonger, otherRaise, riversKept } from "./guessed-answers.js";
import { crowdView, date, habitsView, reviewView, skillMapView, trendChart, weekView } from "./progress-parts.js";
import { whenLine, wonLine, worksView } from "./retest-view.js";
import { skillRow, tests } from "./skill-card.js";
import { STEP_DO, focus, goal as goalDoc, nextUp } from "./next.js";
import { topicOfSituation } from "./tutor-topics.js";
import { costSay as weekCost, pieces, weekEnd, weekSay as weekDone, currentPlan } from "./tutor-plan-view.js";
import { aiReady, ask } from "./ai.js";
import { RULES, decisionFacts, toolSay, toolsFor } from "./tutor-facts.js";
import { taught } from "./beginner-words.js";
import { drillCard, drillHelp, drillsReady, drillTool, liveView, openTutor } from "./tutor.js";
import { closeOpens, inWords } from "./close-opens.js";
import { reasoning, reasoningFacts, sizing, sizingFacts, weekLine } from "./reasoning.js";
import { thenLine, thenNow } from "./leak-then.js";
import { reasoningSay, reasoningView, sizesSay, sizesView } from "./reasoning-view.js";

/** Weaknesses practice deals spots for now: see trust.js. */
const sureOf = (l) => !onlySure() || !l.drill || SURE.has(l.drill);

/** Hands needed before the coach has something to say, and before a new report is worth writing. */
const ENOUGH = 20;
const AGAIN = 40;
/** With fewer spots than this and nothing found it is too early to say that nothing stands out: the same number as in analysisFacts(). */
const MANY = 250;
const count = (n, w) => `${n.toLocaleString("en")} ${w}${n === 1 ? "" : "s"}`;

/* ---------- drawings ---------- */

const S = (tag, a = {}, ...kids) => {
  const e = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [k, v] of Object.entries(a)) e.setAttribute(k, v);
  e.append(...kids);
  return e;
};

/** A ring filled to a share of one, with words in the middle. */
function ring(share, big, small, label) {
  const C = 2 * Math.PI * 42;
  const on = clamp(share, 0, 1) * C;
  return h("span.ring", { role: "img", "aria-label": label },
    S("svg", { viewBox: "0 0 100 100", "aria-hidden": "true" }, S("circle", { cx: 50, cy: 50, r: 42 }), S("circle", { cx: 50, cy: 50, r: 42, class: "on", "stroke-dasharray": `${on} ${C - on}`, transform: "rotate(-90 50 50)", ...(!share && { visibility: "hidden" }) })),
    h("span", h("b", big), small && h("small", small)));
}


/* ---------- work Claude does here ---------- */

// Kept outside the screen, so looking at another screen does not lose an answer on its way.
let job = null; // {kind: "report" | "drills", live, error, control}
let fresh = null; // {specs, own} the drills asked for last
const watchers = new Set();
const tell = () => watchers.forEach((f) => f());

const REPORT = (n, before) => `Write the player's coaching report from the facts above. This is a written report, so the length rule for chat answers does not apply: aim for about 350 words.

First call create_drill for ${n} drills that train the biggest leaks, if that tool is available. Then write the whole report in one go, in this order:
- Two or three sentences on where the player stands, starting with the biggest problem and what it costs. No greeting, no praise to open with.
- "#### What costs you most": at most three leaks, most costly first. For each: what happens, with the numbers from the facts, why it costs money, and one thing to do instead at the table.
- "#### What holds up": at most two things, each with the number behind it. Leave it out when no large sample shows one; do not look for something nice.
- "#### Your next 7 days": a list of seven days, one line each, about 15 to 20 minutes a day, naming the drills you made or the ones the player already uses. Include one review day.
Say plainly where the sample is small, and claim nothing from it. Do not describe the drill cards; the player sees them below the report.${before ? "\nCompare with the previous report where the numbers allow it: say what got worse, what did not move and what improved, in that order. A gap that can be chance is no progress." : ""}`;
const DRILLS = `Make the player 3 new practice drills with create_drill, aimed at different leaks from the facts above. Prefer spots they get wrong over spots they already play well, and make each one narrow enough to teach a single idea. Then write one or two sentences on what to start with and why.`;

async function work(kind, a) {
  if (job?.live) return;
  const control = new AbortController();
  const live = { text: "", status: "", drills: [], since: Date.now() };
  const mine = (job = { kind, live, error: null, control });
  const before = latest();
  tell();
  let text = "";
  let other = false;
  let failed = null;
  try {
    const m = await drillsReady();
    const drill = await drillTool((s) => (live.drills.push(s), tell()));
    const facts = [...analysisFacts(a), ...skillFacts(flatten(store.all("sessions")))];
    if (m?.DRILLS) facts.push(`Drills in the app: ${m.DRILLS.map((d) => d.name).slice(0, 60).join(", ")}.`);
    if (kind === "report" && before) facts.push(`Previous report, from ${date(before.start)} after ${count(before.hands, "spot")}:\n${String(before.text).slice(0, 3000)}`);
    const r = await ask([{ role: "user", content: `${taught(RULES(plays()))}${drillHelp(drill)}\n\nEverything below comes from the app. It sums up all of the player's practice so far.\n${facts.map((f) => "- " + f).join("\n")}\n\n${kind === "report" ? REPORT("2 to 4", !!before) : DRILLS}` }], {
      signal: control.signal, tools: [drill, ...toolsFor({ kind: "topic" })].filter(Boolean),
      onText: (t) => { if (!control.signal.aborted) { live.text = t; live.status = ""; tell(); } },
      onTool: (n, i) => { live.status = toolSay(n, i); tell(); },
    });
    text = r.text;
    other = !r.model;
    // Cut off by a length limit: worth reading, not worth keeping as the report.
    if (r.truncated) failed = { message: "The answer was cut short.", retry: true };
  } catch (e) {
    text = e.text || (e.code === "cancelled" ? live.text : "");
    if (e.code === "refused") live.drills = [];
    failed = { message: e.code === "cancelled" ? "Stopped." : e.message, retry: e.code === "cancelled" || !!e.retry, off: !!e.off };
    if (!e.code) console.error(e);
  }
  text = text.replace(/\s*\u2014\s*/g, ", ").trim();
  mine.live = null;
  if (kind === "report" && !failed && text) {
    const specs = live.drills.length ? live.drills : (await checked(suggestDrills(a, sureOf), true)).slice(0, 3);
    store.put("meta", "report-" + uid(), { text, start: Date.now(), hands: a.hands, drills: specs, ...(other && { other }) });
    job = null;
  } else if (kind === "drills" && (!failed || live.drills.length)) {
    fresh = live.drills.length ? { specs: live.drills, text, other } : { specs: await checked(suggestDrills(a, sureOf), true), own: true, text: "" };
    job = failed ? { ...mine, error: failed } : null;
  } else Object.assign(mine, { error: failed, text });
  tell();
}

/** Only specs the practice screen can run. `own`: the app's own ideas, which leave out what practice does not deal now (trust.js). */
async function checked(specs, own) {
  const m = await drillsReady();
  if (!m) return [];
  const out = [];
  for (const s of specs) {
    // A detail the practice screen cannot use is dropped before the whole drill is.
    for (const t of [s, { ...s, hands: undefined }, { ...s, hands: undefined, facing: undefined }, { ...s, hands: undefined, facing: undefined, hero: undefined }]) {
      const v = await Promise.resolve(m.validateSpec(JSON.parse(JSON.stringify(t)))).catch(() => null);
      if (v?.ok) {
        if (!(own && onlySure() && m.sureOf(v.spec) === "none")) out.push(v.spec || t);
        break;
      }
    }
  }
  return out;
}

const reports = () => store.all("meta").filter((d) => d.id.startsWith("report-") && d.text).sort((a, b) => b.start - a.start);
const latest = () => reports()[0] || null;

/* ---------- one stored answer, opened again ---------- */

const opened = new Map();
/** Opens the tutor about a stored answer (from leaks.flatten()). */
export async function askAbout(m) {
  const key = m.t + m.k;
  if (!opened.has(key)) {
    let d = null;
    try {
      const x = await drillsReady();
      d = x?.withAnswer(await x.replay(m), m);
    } catch { /* the record itself still says a lot */ }
    opened.set(key, d?.acts ? { kind: "decision", decision: d, chosen: d.did ?? m.a }
      : { kind: "topic", title: `${m.c?.length === 2 ? prettyAll(m.c) + ", " : ""}${m.n || "a past hand"}`, facts: factsOf(m), opener: "Why was my choice wrong here?" });
  }
  openTutor(opened.get(key));
}
function factsOf(m) {
  if (shutTurn(m)) return [`${m.n || "A hand"}: the player chose to ${m.kind}. ${noTurn()}`, "Say this openly and do not guess what the solver does here."];
  const d = {
    title: m.n, street: m.s, board: m.b || [], pot: m.pot || 1, toCall: 0, acts: m.x, freq: inWords(m, m.f.map((x) => x / 100)), ev: m.e || null,
    seats: [{ name: m.p || "the player's seat", stack: 0 }], hero: { seat: 0, cards: m.c }, view: null,
  };
  // The line of play and the stacks are not in the record, so lines about them are left out.
  return decisionFacts(d, m.a).filter((f) => !/^The pot is|^The player sits/.test(f)).concat(mistakeText(m) + ".", "The full action, the stacks and the opponent's range are not known here. Say so if they matter.");
}

/* ---------- the screen ---------- */

// What the player has opened stays open while the page draws itself again, and when they come back.
const seen = { nums: false, coach: false, work: null, week: false, pieces: null, moods: false, more: false, tab: null, leak: null };
const WIDE = () => innerWidth > 760;
/** Room for two columns: the chart stands under the verdict. On a phone it is the first of All the numbers. */
const ROOM = () => innerWidth > 1000;
const cap = (t) => t[0].toUpperCase() + t.slice(1);
const lower = (t) => t[0].toLowerCase() + t.slice(1);

export async function show(el) {
  let gone = false;
  let sig = "";
  let allDrills = false;
  let picked = null;
  let a = null;
  let skills = null;
  let all = []; // every answer that counts, oldest first
  let every = []; // those without a grade as well
  let why = null; // why Claude cannot be asked, once known
  let drills = null;
  let up = null; // what comes first, from next.js
  const body = h("div.prog");
  const coach = h("section.coach");
  const makes = h("section.makes");
  fill(el, h("div.head", h("h1", "Progress")), body);

  const known = (id) => {
    try {
      return (id && drills?.drill?.(id)) || null;
    } catch {
      return null;
    }
  };
  const playable = (id) => {
    const d = known(id);
    return !!d && d.available !== false;
  };
  /** A small drawing of the spot: the drill's own, or one of the street. */
  const picture = (id, street) => motif(known(id) || { id, street });

  /** Starts a drill for a situation: one made to fit, else the drill nearest to it, else the mix. */
  async function practiseSkill(c) {
    const { drill, spec } = drillFor(c);
    // Reliable spots only: a drill of other pots stands in rather than the right pot with rough answers.
    const [fit] = spec && !(playable(drill) && c.pot === "raised" && !c.side) ? await checked([spec], true) : [];
    go("practice", fit ? { spec: fit } : playable(drill) ? { drill } : undefined);
  }
  const lessonLink = (c, cls) => lessonNamed(lessonsFor(c), cls);
  const lessonNamed = (ids, cls = "btn quiet") => {
    const slot = h("span.pg-slot");
    import("./learn.js").then((m) => {
      const l = m.lessonOf?.(ids);
      if (l) fill(slot, h("button", { class: cls, type: "button", onclick: () => go("learn", { lesson: l.id }) }, `Lesson: ${l.name}`));
    }).catch(() => {});
    return slot;
  };

  /* how am I doing */

  const hardWords = () => (a.tough?.n >= 20 && !a.tough.inAll ? `On your last ${a.tough.n} hard spots, which simple rules get wrong, you score ${a.tough.score}. Lower there is normal.` : "");
  function lead() {
    const d = direction(all);
    const early = a.hands < d.need; // direction() says how many it takes
    const score = a.hands >= ENOUGH ? ` So far you score ${a.score} of 100${a.tough ? (a.tough.inAll ? ", nearly all of it on hard spots, where lower is normal" : ", hard spots aside") : ""}. 100 is playing every spot the way the solver does.` : "";
    const but = a.lean ? ` What a score cannot show: ${lower(leanSay(a.lean).head)}.` : "";
    const say = d.say === "few" ? (a.hands < ENOUGH ? "Just getting started" : "Too early to say if you are improving")
      : goingSay(d).head;
    const more = d.say === "few" ? (early ? `You have ${count(a.hands, "spot")}. From about ${d.need} on you will see here if you are getting better.` : "Your latest spots are too unlike the earlier ones to compare them fairly yet.") + score
      : goingSay(d).text;
    return h("div.pg-lead",
      h("div.pg-top", h("h2", say), h("p", more, but), h("div.pg-won", up && wonLine(up.works))),
      ROOM() && over());
  }
  /** Haste, late hours, trusting a feeling. */
  const moods = () => a.moods.map((x) => h("p.pg-mood", h("b", `${x.title}. `), x.detail, x.fix && ` ${x.fix}`));
  /** Why the plain score moved otherwise than the comparison above. */
  const easier = (d = direction(all)) => d.easier && h("p.soft", `Your recent spots were ${d.easier} than before, so your plain score ${Math.round(Math.abs(d.raw)) < 1 ? "stands still" : d.raw > 0 ? `rose by ${Math.round(d.raw)}` : `fell by ${Math.round(-d.raw)}`}. That part is left out here.`);
  /** Pots with three or more players have a row of their own; it opens the table by street. */
  function crowdRow() {
    return h("button.morerow.pg-crowd", { type: "button", onclick: () => {
      seen.tab = "players";
      const row = body.querySelector("[aria-controls=pg-nums]");
      if (row?.getAttribute("aria-expanded") === "false") row.click();
      else drawNumbers();
      numbers.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion:reduce)").matches ? "auto" : "smooth", block: "start" });
    } }, h("span", h("b", "Three or more players"), a.crowd.judged > 0 && h("small", crowdSay(a.crowd))), icon("next"));
  }
  /** The player's own hands, entered or imported: one line, never mixed into the numbers here. The page of the hands says the rest. */
  const ownSay = h("small", "Looking at them");
  const ownRow = h("button.morerow.pg-own", { type: "button", hidden: true, onclick: () => go("more", { page: "hands" }) }, h("span", h("b", "The hands you brought"), ownSay), icon("next"));
  async function own() {
    if (!store.all("meta").some((d) => d.kind === "hands" && d.hands?.length)) return void (ownRow.hidden = true);
    ownRow.hidden = false;
    const o = await import("./own-hands.js").then((m) => m.ownLeaks()).catch((e) => console.warn("own hands", e));
    if (gone) return;
    const n = o && count(o.graded, "graded hand");
    ownSay.textContent = !o ? "Compare them with the solver" : o.leaks.length ? `${o.leaks[0].title}, in ${o.leaks[0].hands.length} of them` : !o.n ? "None is graded yet" : `No pattern yet in ${n}${o.more ? `. About ${o.more} more would tell` : ""}`;
  }

  /** Whole ranges, played by kinds of hands: judged apart from single hands, so they have a line of their own. */
  const rangeRow = () => ((s) => s && h("button.morerow.pg-range", { type: "button", onclick: () => go("range", { from: "progress" }) }, h("span", h("b", s.head), h("small", s.text)), icon("next")))(rangeSay());

  /** Hard and easy spots over time, and what the numbers cost: beside the verdict where there is room, else under All the numbers. */
  function over(steps = trends(all)) {
    return steps.length > 1 && steps.some((x) => x.hard !== null || x.easy !== null) ? [trendChart(steps, ROOM() ? 300 : 190), h("p.soft", h("small", "Each dot is few spots, so the lines jump by chance. The words at the top of Progress compare like with like."))]
        : h("div.pg-first", h("p.pg-count", h("b.num", String(a.hands)), h("span", a.hands === 1 ? " spot graded" : " spots graded")), h("p.soft", "The two lines, one for hard spots and one for easy ones, start after about 40 hands."));
  }
  function cost() {
    const o = skills.overall;
    return h("p.pg-foot", o.sure === "none" ? "" : [h("b", `${o.per100.toFixed(1)} bb`), ` is what 100 spots after the flop cost you against perfect play, likely between ${o.lo.toFixed(1)} and ${o.hi.toFixed(1)}. ${a.tough?.inAll ? "Nearly all of yours were hard spots, which simple rules get wrong, so losing more is normal." : `Hard spots are left out of it. A hard spot is one that simple rules get wrong${a.tough ? `: there you score ${a.tough.score} of 100 over the last ${a.tough.n}. They are in no other score here` : ""}.`}`]);
  }

  /* what costs me most, what does it look like, what do I do next */

  /** One of the player's own hands: the cards, and what they did against what was right. */
  function example(m, label) {
    if (m?.c?.length !== 2) return false;
    const x = playSays(m);
    return h("div.pg-eg", h("p.soft", label), h("div.pg-cards", cardRow(m.c, { small: true }), m.b?.length > 0 && cardRow(m.b, { small: true })),
      h("p", h("b", x.fine ? `You ${x.did}. The play was right.` : x.size ? `You ${x.did} ${x.size === "bigger" ? "small" : "big"}. The solver ${x.often}goes ${x.size}.` : `You ${x.did}. The solver ${x.often}${x.right}.`), h("small", `${STREETS[m.s]}${m.n ? `, ${m.n}` : ""}`)));
  }
  const firstWords = (first) => (first.id === "session" ? (first.session.state === "waiting" ? "Start today's session" : "Carry on with today's session") : first.id === "retest" ? first.label
    : first.id === "plan" && !first.done ? STEP_DO[first.step.kind] : first.title);

  function next() {
    const talk = (title, facts) => {
      const ctx = opened.get(title + a.hands) || { kind: "topic", title, facts: [...facts, ...analysisFacts(a), ...skillFacts(all), ...reasoningFacts(thought), ...sizingFacts(sized)], opener: "Why is this costing me, and how do I fix it?" };
      opened.set(title + a.hands, ctx);
      openTutor(ctx);
    };
    // One focus a week and one next step, the same on every screen: next.js decides, this page brings the evidence.
    if (!up) return h("div.pg-leak.is-wait", h("p.soft", { role: "status" }, "Looking at your results"));
    const f = up.focus;
    const first = up.list[0];
    const same = skills.worst.find((c) => !!f && topicOfSituation(c)?.id === f.id);
    // Said from today's results; the plan's own words are as old as the plan.
    const all_ = [...a.leaks, ...a.signs];
    const own = f && (all_.find((l) => l.id === up.plan?.leak) || all_.find((l) => l.topic === f.id));
    // Proven habits only, dearest first. What is no more than a sign is never named as a leak, only as what the week is about.
    const list = topLeaks(a, all, every, (m) => !onlySure() || !drills?.isSure || drills.isSure(m));
    const x = list.find((y) => y.id === seen.leak) || leadOf(list);
    const few = a.hands < MANY;
    const rest = a.leaks.slice(MOST);
    const miss = x ? x.hands[0] : a.mistakes[0];
    const open = (m) => go("practice", { attempt: m, from: "progress" });
    const more = h("details.pg-ways", { open: seen.more, ontoggle: (e) => (seen.more = e.currentTarget.open) }, h("summary", x ? "What to do instead, and the numbers" : "More ways to work on it"),
      x && [h("p", h("b", "Do this instead: "), x.fix), x.leak && thenLine(x.leak, all), x.figure && h("p.soft", x.figure), x.detail && h("p.soft", x.detail)],
      x?.hands[1] && handView(x.hands[1], open),
      hardWords() && h("p.soft", hardWords()),
      up.plan && weekCost(up.plan) && h("p.soft", weekCost(up.plan)), // which answers it comes from; the week below only names the sum
      h("div.wrap", f && !x && h("button.btn", { type: "button", onclick: () => (playable(f.drill) ? go("practice", { drill: f.drill }) : go("practice")) }, "Practise only this"),
        miss && !/^play/.test(miss.k) && h("button.btn", { type: "button", onclick: () => go("practice", { spot: miss }) }, "Play that hand again"),
        h("button.btn.quiet", { type: "button", onclick: () => talk(x?.title || f?.title || "My results", [x ? `The player asks about one of their proven leaks: ${x.title}. ${x.detail || x.figure}` : list.length ? `Proven, but practice deals no such spots for now: ${list.map((y) => y.title).join("; ")}.` : "No weakness is proven yet.", f && `This week's focus, chosen by the app from the player's results: ${f.title}. ${f.why}`].filter(Boolean)) }, "Talk it through"),
        x?.leak?.lesson ? lessonNamed([x.leak.lesson]) : same && (!x || own === x.leak) && lessonLink(same)),
      rest.length > 0 && h("div.pg-rest", h("h3", "Also proven"), rest.map((l) => h("p", h("b", `${l.title}. `), plainly(l.id)?.what || l.detail, ` ${l.fix}`))),
      whenLine(up.works, up.plan?.leak));
    // Whether it grew or shrank stands above its name where that is sure; "no change" and "too early" wait in the row with their numbers.
    const moved = x?.leak && ["smaller", "larger"].find((w) => thenNow(x.leak.id, all)?.say === w);
    const day = () => h("button.btn.main", { type: "button", onclick: first.open }, firstWords(first));
    // One button, and it trains what is named above it. Where practice has no drill for that it may deal, this is said, and the day's own next step stands there.
    const slot = h("div.pg-do", !x && day());
    if (x) drillsReady().then((m) => leakDrill(x, drills || m)).then((to) => fill(slot, to ? h("button.btn.main", { type: "button", onclick: () => go("practice", to) }, "Work on exactly this") : [h("p.soft", "Practice has no drill for this that we trust enough yet."), day()]));
    return h("div.pg-leak",
      x && h("p.pg-tag.sure", headOf(list.length, x === list[0], x, list), moved && h("span", { class: moved === "larger" ? "bad" : "ok" }, `, ${moved} than before`)),
      h("h2", x ? x.title : list.length ? "No leak that you can train now" : few ? "Too few answers to name a leak" : "No leak is proven"),
      x ? [h("p", x.what, " ", x.why), x.hands[0] && handView(x.hands[0], open)]
        : [h("p", list.length ? `${list.length === 1 ? "One is" : `${list.length} are`} proven, but only in spots that Practice does not deal for now. ${list.length === 1 ? "It stands" : "They stand"} below.` : few ? `${count(a.hands, "spot")} ${a.hands === 1 ? "is" : "are"} too few to show a habit. It usually takes a few hundred.` : "Your mistakes are spread over many kinds of spots, so there is no one habit to fix."), example(miss, "Your costliest miss lately")],
      slot,
      !up.p && focusWords(), // with no pieces there is no row of the week to say it
      (list.length > 1 || (list.length > 0 && !x)) && h("div.tl", { role: "group", "aria-label": x ? "Your other proven leaks" : "Your proven leaks" }, list.filter((y) => y !== x).map((y) => h("button.tl-head", { type: "button", "data-id": y.id, onclick: () => turn(y.id) }, h("span", y.title), icon("next")))),
      more);
  }
  /** What the week is about, in the row of the week. */
  function focusWords() {
    const f = up.focus;
    const own = f && ([...a.leaks, ...a.signs].find((l) => l.id === up.plan?.leak) || [...a.leaks, ...a.signs].find((l) => l.topic === f.id));
    return f && h("p.soft.pg-focus", up.plan?.wish ? "The goal you chose for this week: " : "This week's focus: ", h("b", f.title), own?.sure === "early" ? ". That is an early sign, not proven." : ".", !a.leaks.length && ` ${f.why}`);
  }
  /** Shows another of the proven leaks in the place of this one. */
  function turn(id) {
    seen.leak = id;
    body.querySelector(".pg-leak").replaceWith(next());
    const card = body.querySelector(".pg-leak");
    card.scrollIntoView({ block: "nearest" });
    const head = card.querySelector("h2");
    head.tabIndex = -1;
    head.focus({ preventScroll: true });
  }
  /** What comes first may take a moment to work out, and it changes with every answer. */
  async function look() {
    try {
      up = await nextUp();
    } catch (e) {
      return console.warn("next", e);
    }
    if (gone) return;
    body.querySelector(".pg-leak")?.replaceWith(next());
    paintPieces();
    const won = body.querySelector(".pg-won");
    if (won) fill(won, wonLine(up.works));
    paintWork();
  }
  /** The pieces of the week with what is done of each, and at its end whether it got better. */
  const piecesBox = h("section.pg-pieces.tm-plan", { id: "pg-pieces", hidden: true, "aria-label": "This week" });
  let piecesRow = null;
  function paintPieces() {
    if (!piecesRow) return;
    const first = up?.list[0];
    piecesRow.hidden = !up?.p;
    piecesBox.hidden = !up?.p || !seen.pieces;
    if (!up?.p) return;
    const done = up.p.done === up.p.of;
    piecesRow.querySelector("small").textContent = weekDone(up.p);
    fill(piecesBox, focusWords(), first?.id === "session" && h("div.wrap", h("button.btn", { type: "button", onclick: first.open }, firstWords(first)), h("span.soft", first.text)), up.plan.note && h("p.tm-note", up.plan.note), weekCost(up.plan, true) && h("p.soft", weekCost(up.plan, true)), weekLine(thought, a.leaks) && h("p", weekLine(thought, a.leaks)), pieces(up.plan, up.p), weekEnd(up.plan, up.p),
      done && h("button.btn.main", { type: "button", onclick: () => currentPlan(true).then(look) }, "Plan the next week"));
  }
  /** Is the work paying off: a row that opens by itself when a re-test waits. */
  let thought = reasoning([]);
  let sized = sizing([]);
  const sizesBox = h("section.pg-why", { id: "pg-sizes", hidden: true, "aria-label": "Your bet sizes" });
  const whyBox = h("section.pg-why", { id: "pg-why", hidden: true, "aria-label": "Your reasons" });
  const workBox = h("div.pg-work", { id: "pg-work" });
  let workRow = null;
  function paintWork() {
    const view = up && worksView(up.works, up.focus);
    fill(workBox, view);
    workBox.hidden = !view;
    if (!workRow) return;
    workRow.hidden = !view;
    if (!view) return;
    const by = (s) => up.works.filter((w) => w.state === s).length;
    workRow.querySelector("small").textContent = by("ready") ? "A re-test is ready" : by("better") ? `${count(by("better"), "weakness").replace("weaknesss", "weaknesses")} got better, shown by a re-test` : "Nothing proven yet";
    const on = seen.work ?? by("ready") > 0; // a re-test that waits opens its row by itself
    workRow.setAttribute("aria-expanded", String(on));
    workBox.hidden = !on;
  }

  /* the week, and one goal the player chose */

  function thisWeek(act) {
    const g = goalDoc();
    return weekView(act.days, day, { days: clamp(+settings().weekDays || 3, 1, 7), hands: Math.max(1, +settings().dailyGoal || 16) }, g && { name: g.name, p: focusProgress(all, g), now: topicOfSituation(g.place)?.id === (up?.focus || focus())?.id, shut: !!drills && shutPlace(g.place, drills.closed()) }, {
      plan: (k, v) => setSetting(k, v), practise: () => practiseSkill(g.place), clear: () => store.remove("meta", "goal"),
    });
  }
  const setGoal = (c) => {
    store.put("meta", "goal", { kind: "goal", situation: c.id, name: c.name, start: Date.now(), from: c.per100, unit: c.unit, ...(c.hard && { hard: true }), place: { id: c.id, street: c.street, pot: c.pot, side: c.side, act: c.act, spot: c.spot } });
    toast("Your goal is set, and this week's plan follows it.");
  };

  const moodBox = h("div.pg-moods", { id: "pg-moods" });
  const week = h("div", { id: "pg-week" });
  /** The week in a few words, for its row. */
  const weekSay = (act) => {
    const n = weekOf(act.days, day).played;
    const aim = clamp(+settings().weekDays || 3, 1, 7);
    return n >= aim ? `${count(n, "day")} played, your aim is met` : `${n} of the ${count(aim, "day")} you aim for`;
  };

  function habit(act) {
    const total = sum(Object.values(act.days));
    const days = Object.keys(act.days).length;
    return h("p.soft.pg-total", playedSay(total, days, a.hands));
  }

  function results() {
    const box = h("section");
    const draw = () => {
      const max = allDrills ? 99 : WIDE() ? 9 : 5;
      fill(box, h("h2", "Every drill you have played"), h("p.soft", "Weakest first, scored out of 100 with hard spots left out. Tap one to play it."),
        h("ul.pg-drills", a.byDrill.slice(0, max).map((x) => {
          const inside = [picture(x.id, all.find((y) => y.d === x.id)?.s), h("span", h("b", x.name), h("small", count(x.n, "spot") + (x.evHands >= 5 ? `, ${(x.evLost / x.evHands).toFixed(2)} bb lost in each` : "") + ((l) => (l ? `, ${leanWord(l)}` : ""))(leanOf(every.filter((y) => y.d === x.id))) + (x.n < 20 ? ", few so far" : "") + (x.hard ? ", nearly all hard spots, where lower is normal" : ""))),
            ring(x.score / 100, String(x.score), null, `Score ${x.score} out of 100`)];
          return h("li", playable(x.id) ? h("button.pg-drill", { type: "button", onclick: () => go("practice", { drill: x.id }) }, inside) : h("div.pg-drill", inside));
        })),
        a.byDrill.length > max && h("button.btn", { type: "button", onclick: () => ((allDrills = true), draw()) }, `Show all ${a.byDrill.length}`));
    };
    draw();
    return box;
  }

  function map() {
    const p = a.preflop;
    const keys = Object.keys(p);
    if (!keys.length) return false;
    const acts = [{ t: "f" }, { t: "c" }, { t: "r", to: 1 }, { t: "r", to: 2 }];
    const wrongs = (e) => e.wrong.fold + e.wrong.call + e.wrong.raise;
    const words = (e) => ["fold", "call", "raise"].filter((k) => e.wrong[k]).map((k) => `${{ fold: "folded", call: "called or checked", raise: "raised" }[k]} ${e.wrong[k]} time${e.wrong[k] > 1 ? "s" : ""}`).join(", ");
    const say = (k) => {
      const e = p[k];
      if (!e) return `${className(k)}: not played yet.`;
      return wrongs(e) ? `${className(k)}: ${wrongs(e)} of ${count(e.n, "spot")} played wrong. You ${words(e)} when the solver would not.` : `${className(k)}: ${count(e.n, "spot")}, all fine.`;
    };
    const worst = keys.filter((k) => wrongs(p[k])).sort((x, y) => p[y].lost - p[x].lost).slice(0, 5);
    const line = h("p.pg-cell", { role: "status" });
    const grid = h("div");
    const paint = () => fill(grid, rangeGrid({
      label: "Starting hands you misplay", picked, onPick: pickHand,
      cells(k) {
        const e = p[k];
        if (!e) return null;
        const w = wrongs(e);
        if (!w) return { fill: "none", weight: 0.01, // pale, so that the mistakes stand out
          title: `${count(e.n, "spot")}, all fine` };
        return { fill: mixFill([e.wrong.fold / w, e.wrong.call / w, 0, e.wrong.raise / w], acts), weight: Math.max(0.15, w / e.n), loud: true, title: `${w} of ${e.n} wrong: ${words(e)}` };
      },
    }));
    const write = () => fill(line, picked !== null ? say(picked) : worst.length ? "Tap a hand to see how you played it." : "Every hand you have played so far was fine. Tap a hand for details.");
    const pickHand = (k) => ((picked = k), write());
    write();
    paint();
    return h("section", h("h2", "Starting hands you misplay"), h("div.pg-map", grid, h("div",
      h("p.soft", "Colour shows what you did when it was wrong. A fuller cell means it was wrong more often."),
      h("div.keys", [["var(--fold)", "Folded"], ["var(--call)", "Called or checked"], ["var(--bet2)", "Raised"], ["var(--pg-fine)", "Played right"]].map(([c, t]) => h("span", h("i", { style: { background: c } }), t))),
      line,
      worst.length > 0 && h("div.pg-worst", h("h3", "Costliest so far"), worst.map((k) => h("button", { type: "button", onclick: () => (pickHand(+k), paint()) }, h("b", className(+k)), h("span", `${wrongs(p[k])} of ${p[k].n} wrong`)))))));
  }

  const review = { order: "cost" };
  let reviewEl = null;
  function mistakes() {
    const kept = () => (Array.isArray(store.get("meta", "review")?.done) ? store.get("meta", "review").done : []);
    if (!all.some((x) => x.lost > 0)) return (reviewEl = false);
    return (reviewEl = reviewView(all, {
      done: new Set(kept()), ask: askAbout, again: (m) => go("practice", { spot: m }),
      finish(m) {
        this.done.add(keyOf(m));
        store.put("meta", "review", { kind: "review", done: [...kept().filter((k) => k !== keyOf(m)), keyOf(m)].slice(-400) });
      },
    }, review));
  }
  const showHands = (c) => {
    Object.assign(review, { street: undefined, act: undefined, pot: undefined, days: undefined, star: undefined, more: 0, situation: c });
    seen.tab = "hands";
    drawNumbers();
    const now = reviewEl;
    now?.scrollIntoView?.({ behavior: matchMedia("(prefers-reduced-motion:reduce)").matches ? "auto" : "smooth", block: "start" });
  };

  /* all the numbers: one table at a time */

  const numbers = h("div.pg-nums", { id: "pg-nums" });
  const deep = h("div.pg-two.uneven", { id: "pg-coach" }, coach, makes);
  const fold = (k, box, title, words) => {
    const b = h("button.morerow", { type: "button", "aria-expanded": String(!!seen[k]), "aria-controls": box.id, onclick: () => flip(b.getAttribute("aria-expanded") === "false") }, h("span", h("b", title), words !== null && h("small", words)), icon("next"));
    const flip = (on) => {
      seen[k] = on;
      b.setAttribute("aria-expanded", String(on));
      box.hidden = !on;
      if (on && k === "nums") drawNumbers();
    };
    box.hidden = !seen[k];
    return b;
  };
  function drawNumbers() {
    const tabs = [
      ["time", "Over time", () => h("section.pg-lead", !ROOM() && over(), easier(), cost(), habit(activity(store.all("sessions"), day, undefined, rangeTimes())))],
      ["map", "By situation", () => skillMapView(skills, { practise: practiseSkill, goal: setGoal, hands: showHands, lesson: lessonLink, goalId: () => goalDoc()?.id })],
      ["players", "By players", () => crowdView(a.crowd, { name: (id) => (playable(id) ? known(id).name : null), play: (id) => go("practice", { drill: id }), lesson: (id) => lessonNamed([id]) })],
      ["habits", "Your habits", () => habitsView(habits(all, every))],
      ["hands", "Missed hands", mistakes],
      ["start", "Starting hands", map],
      ["drills", "By drill", results],
    ];
    const at = tabs.find((t) => t[0] === seen.tab) || tabs[0];
    const pickTab = (id) => {
      seen.tab = id;
      drawNumbers();
      numbers.querySelector("[aria-pressed=true]")?.focus({ preventScroll: true });
    };
    fill(numbers, h("div.wrap.pg-tabs", { role: "group", "aria-label": "Which numbers" }, tabs.map(([id, name]) => h("button.chip-btn", { type: "button", "aria-pressed": String(id === at[0]), onclick: () => pickTab(id) }, name))),
      at[2]() || h("p.soft", "Nothing to show here yet. Play a few more spots first."));
  }

  /* the coach */

  let view = null;
  let viewOf = null;
  /** The part being written, repainted in place while it grows. */
  function writing(kind) {
    if (job?.kind !== kind || !job.live) return null;
    if (viewOf !== job.live) (view = liveView(job)), (viewOf = job.live);
    view.update();
    return h("div.stackv", view.el, h("div.wrap", h("button.btn.small", { type: "button", onclick: () => job?.control.abort() }, "Stop")));
  }
  const trouble = (kind) => {
    const e = job?.kind === kind && !job.live && job.error;
    return e && h("div.stackv", job.text && markdown(job.text), h("div.terr", h("p.soft", { role: "status" }, e.message), e.retry && h("button.btn.small", { type: "button", onclick: () => work(kind, a) }, "Try again")));
  };
  /** The report as a page. The plan's days are numbered from the day it was written, so today can be marked. */
  function page(r, now) {
    const el = markdown(r.text);
    const plan = [...el.querySelectorAll("h4")].find((x) => /\b(7|seven) days/i.test(x.textContent));
    const list = plan?.nextElementSibling;
    if (list && /^[ou]l$/.test(list.localName)) {
      list.classList.add("pg-week");
      const at = Math.round((new Date(day()) - new Date(day(r.start))) / 864e5);
      [...list.children].forEach((li, i) => {
        // Some plans say "Day 1:" themselves.
        const t = li.firstChild;
        const n = li.textContent.match(/^\s*Day \d+\s*[:.]?\s*/i)?.[0];
        if (n && t?.nodeType === 3 && t.data.length >= n.length) t.data = t.data.slice(n.length);
        else if (n && t?.localName === "strong" && t.textContent.trim().length <= n.trim().length + 1) t.remove();
        li.prepend(h("b", now && i === at ? "Today" : `Day ${i + 1}`));
        if (now && i === at) li.classList.add("now");
      });
    }
    return el;
  }

  let coachSig = "";
  function drawCoach() {
    if (gone || !a?.hands) return;
    const list = reports();
    const r = list[0];
    const busy = !!job?.live;
    if (busy && viewOf === job.live) return view.update(); // only the words have grown
    const now = JSON.stringify([busy, job?.kind, job?.error, r?.id, list.length, a.hands, why, fresh?.specs, !!drills]);
    if (now === coachSig) return;
    coachSig = now;
    const since = r ? a.hands - r.hands : 0;
    const w = writing("report");
    const start = (label, main) => h(main ? "button.btn.main" : "button.btn", { type: "button", disabled: busy, onclick: () => work("report", a) }, label);
    const need = ENOUGH - a.hands;
    fill(coach, h("div.pg-sheet", h("div.pg-sheettop", h("div", h("h2", "Coach report"),
      !w && r && h("p.soft", `Written ${ago(r.start)}, after ${count(r.hands, "spot")}.${since > 0 ? ` You have played ${since} more since.` : ""}`)), !w && r && since >= AGAIN && !why && start("Write a new report")),
      w || trouble("report"),
      !w && r && page(r, true), !w && r?.other && h("p.soft", h("small", "Another Claude model wrote this one, not Opus 5.6.")),
      !w && !r && !job?.error && h("p.pg-ask", need > 0 ? `Play ${count(need, "more spot")} and Claude can write your first report: what costs you most, and a plan for the next seven days.` : "Claude reads all your results and writes what costs you most, how to fix it, and a plan for the next seven days with drills made for you."),
      !w && !r && need <= 0 && !why && !job?.error?.retry && h("div.wrap", start("Write my report", true)),
      why && h("p.soft", why)),
    !w && r?.drills?.length > 0 && h("div.cardset", r.drills.map((s) => drillCard(s, "coach"))),
    list.length > 1 && h("details", h("summary", "Earlier reports"), list.slice(1, 11).map((x) => h("details.old", h("summary", `${date(x.start)}, after ${count(x.hands, "spot")}`), page(x)))));

    const d = writing("drills");
    fill(makes, h("h2", "Drills made for you"),
      d || trouble("drills"),
      !d && fresh && h("div.stackv", fresh.text && markdown(fresh.text), fresh.own && h("p.soft", fresh.specs.length ? "Picked from your results by the app, without Claude." : "No drill fits your results yet. Play more hands first."),
        fresh.other && h("p.soft", h("small", "Another Claude model answered this one, not Opus 5.6.")),
        h("div.cardset", fresh.specs.map((s) => drillCard(s, fresh.own ? "app" : "tutor")))),
      !d && !fresh && !job?.error && h("p.soft", drills ? "New practice aimed at the spots you get wrong. Try one, and save the ones you like." : "Custom drills are not available right now."),
      !d && drills && h("div.wrap", h("button.btn", {
        type: "button", disabled: busy,
        onclick: async () => {
          if (!why) return work("drills", a);
          fresh = { specs: await checked(suggestDrills(a, sureOf), true), own: true };
          drawCoach();
        },
      }, fresh ? "Make me more" : "Make me new drills")));
  }

  /** Nothing played yet: what will be here, and three ways to begin. */
  function empty() {
    const begin = (s, name, text) => {
      const id = drills?.DRILLS?.find((d) => d.street === s && d.available !== false && !d.multi)?.id;
      return id && h("li", h("button.pg-drill", { type: "button", onclick: () => go("practice", { drill: id }) }, motif({ street: s }), h("span", h("b", name), h("small", text)), icon("M9 5l7 7-7 7")));
    };
    const will = (d, t, x) => h("li", icon(d), h("div", h("b", t), h("p.soft", x)));
    return h("div.empty",
      h("div.pg-hello", h("span.cards.mine", { "aria-hidden": "true" }, card(46), card(37)),
        every.length ? h("div", h("h2", "Nothing graded yet"), h("p", `You have answered ${count(every.length, "spot")}. None has a grade: too close, too uncertain, or a guess. They are kept, but they say nothing about your play.`),
          h("button.btn.main", { type: "button", onclick: () => go("practice") }, "Play on")) : h("div", h("h2", "Your results start with the first hand"), h("p", "What you practise is held against the solver and kept here."),
          h("button.btn.main", { type: "button", onclick: () => go("practice") }, "Play your first hands"))),
      h("section", h("h2", "What this page will tell you"), h("ul.pg-will",
        will("progress", "If you are getting better", "Hard and easy spots apart, so an easy week does not pass for progress."),
        will("leak", "Where your big blinds go", "Every situation with its cost, and how sure that number is."),
        will("learn", "What to do next", "One thing at a time: a drill, a lesson, and the hands to look at again."))),
      h("section", h("h2", "Or start with one street"), h("ul.pg-drills", begin(0, "Before the flop", "Raise, call or fold your first two cards."), begin(1, "Flop", "Bet, check or defend after three cards."), begin(2, "Turn", "Go on or give up when the pot grows."), begin(3, "River", "Value, bluffs and the price of a call."))));
  }

  /** That answers count otherwise than before is said in one line; why is a tap away. */
  const note = (head, why) => h("details.notice.pg-regraded", h("summary", h("span", { role: "status" }, head)), h("p", why));
  /** Said on one visit only: older answers that were called wrong and do not count any more (tooFine in model.js). */
  let changed = 0;
  function regraded(sessions) {
    if (!changed && !store.get("meta", "regraded")) {
      changed = sum(sessions.map((s) => (s.hands || []).filter(tooFine).length));
      if (changed) store.put("meta", "regraded", { kind: "regraded", n: changed, start: Date.now() });
    }
    return changed > 0 && note(`${count(changed, "older answer")} no longer ${changed === 1 ? "counts" : "count"} as wrong.`, `What ${changed === 1 ? "it" : "they"} cost is less than the solver could be off by then, so ${changed === 1 ? "it is" : "they are"} left out of your results now. Nothing was deleted.`);
  }

  /** The same for answers left out since then: turns and rivers from an estimate, and turn or river plays too close to call (guessed-answers.js). */
  let fewer = 0;
  function doubted(sessions) {
    const told = store.get("meta", "doubted")?.n || 0; // there may be more of them since: the line for turns came later, and those for sizes and rivers after it
    if (!fewer && !(told && store.get("meta", "doubted").turns > 2)) {
      const [before, then] = [guessedIn(sessions, 1), guessedIn(sessions, 5)]; // those of January 2027 are told by recount.js
      fewer = sum(sessions.map((s) => (s.hands || []).filter((x) => GRADES[x?.g]?.score < 100 && x.s > 0 && then(x) && !before(x)).length)) - told;
      if (fewer > 0) store.put("meta", "doubted", { kind: "regraded", n: told + fewer, turns: 3, start: Date.now() });
    }
    return fewer > 0 && note(`${count(fewer, "older answer")} from after the flop no longer ${fewer === 1 ? "counts" : "count"} as wrong.`, `Either the flop is not in our library, so who held what was only an estimate, or we are no longer sure enough that it was a mistake: the loss is too small, it was only the size of the bet, or the hands on that river are not known well enough. Nothing was deleted.`);
  }

  /** And for the big blind's answers to raises that were graded by the answers to 2.5 bb (otherRaise() in guessed-answers.js). Told once the lists for each size are there. */
  let other = 0;
  let listed = false;
  function resized(sessions) {
    if (listed && !other && !store.get("meta", "resized")) {
      other = sum(sessions.map((s) => (s.hands || []).filter((x) => GRADES[x?.g] && x.g !== "unsure" && otherRaise(x)).length));
      if (other > 0) store.put("meta", "resized", { kind: "regraded", n: other, start: Date.now() });
    }
    return other > 0 && note(`${count(other, "older big blind answer")} no longer ${other === 1 ? "counts" : "count"}, right or wrong.`, `The raise was smaller or bigger than 2.5 bb, but it was graded like one to 2.5 bb, and our later check of each size does not bear the grade out. That was our mistake, not yours. Nothing was deleted.`);
  }

  function draw() {
    if (gone) return;
    const sessions = store.all("sessions");
    const chats = store.all("chats");
    const starting = store.status.state === "starting";
    const now = `${sessions.length}|${sum(sessions.map((s) => s.hands?.length || 0))}|${Math.max(0, ...chats.map((c) => c.at || 0))}|${chats.length}|${settings().dailyGoal}|${!!drills}|${starting}|${reports().length > 0}|${settings().weekDays}|${goalDoc()?.start}|${day()}`;
    if (now === sig) return drawCoach();
    sig = now;
    a = analyse(sessions);
    all = flatten(sessions);
    every = flatten(sessions, { all: true });
    skills = skillMap(all);
    thought = reasoning(all);
    sized = sizing(all);
    if (job?.live) seen.coach = true; // something is being written there
    if (!a.hands) {
      fill(body, starting ? h("div.load", { role: "status" }, h("p", "Opening your results.")) : [rangeRow(), ownRow, tests().done.length > 0 && skillRow(), empty()]);
      own();
      return;
    }
    coachSig = "";
    viewOf = null;
    const act = activity(sessions, day, undefined, rangeTimes());
    workRow = fold("work", workBox, "Is the work paying off?", "");
    piecesRow = fold("pieces", piecesBox, "This week", "");
    fill(week, thisWeek(act));
    fill(moodBox, moods());
    const test = skillRow();
    if (!tests().done.length) test?.querySelector("small")?.remove(); // nothing found yet: the name says what it is
    // First how it goes, the biggest leak with one hand, and one button. Everything else is a row, and a row says more than its name only where something was found.
    fill(body, !starting && (recountNote(() => ((sig = ""), draw())) || [regraded(sessions), doubted(sessions), resized(sessions)]),
      h("section.find", lead(), next()),
      h("div.pg-more",
        piecesRow, piecesBox,
        workRow, workBox,
        fold("week", week, "Days played", weekSay(act)), week,
        a.moods.length > 0 && [fold("moods", moodBox, "When you play worse", a.moods.map((x) => x.title).join(", ")), moodBox],
        a.hands >= ENOUGH && crowdRow(),
        fold("why", whyBox, "Your reasons", thought.lead ? reasoningSay(thought) : null), whyBox,
        (sized.of > 0 || lateOwn("turn")) && [fold("sizes", sizesBox, "Your bet sizes", sized.of ? sizesSay(sized) : null), sizesBox], // it is about sizes on the turn, and while those have no verdict it would promise one
        rangeRow(), ownRow,
        test,
        fold("nums", numbers, "All the numbers", null), numbers,
        fold("coach", deep, "Coach report", latest() ? `Written ${ago(latest().start)}` : null), deep));
    paintWork();
    paintPieces();
    fill(sizesBox, sizesView(sized, { example, sizeless: sizeless(), drill: known("how-much")?.available ? () => go("practice", { drill: "how-much" }) : null }));
    fill(whyBox, reasoningView(thought, { example, on: !!settings().thinkFirst, start: () => (setSetting("thinkFirst", true), go("practice")) }));
    own();
    if (seen.nums) drawNumbers();
    look();
    drawCoach();
  }

  const stop = store.watch(draw);
  watchers.add(drawCoach);
  draw();
  riversKept(store).then((n) => n && ((sig = ""), draw())); // old river answers count once the file of today was asked
  closeOpens().then(() => ((listed = true), (sig = ""), draw()));
  drillsReady().then((m) => ((drills = m), draw()));
  aiReady().then((r) => ((why = r.ok ? null : r.why), drawCoach()));
  return () => {
    gone = true;
    stop();
    watchers.delete(drawCoach);
  };
}
