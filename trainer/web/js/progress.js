// Progress: what the stored answers say, with the most useful finding first, and the coach's report.
import { h, fill, bb, pct, sum, clamp, markdown, day, uid, ago } from "./util.js";
import { className, prettyAll } from "./cards.js";
import { actLabel } from "./model.js";
import { rangeGrid, mixBars, mixFill } from "./grid.js";
import { cardRow } from "./table.js";
import { settings } from "./settings.js";
import * as store from "./store.js";
import { go } from "./app.js";
import { activity, analyse, analysisFacts, mistakeText, suggestDrills, MIN_TENDENCY } from "./leaks.js";
import { aiReady, ask } from "./ai.js";
import { RULES, decisionFacts, toolSay, toolsFor } from "./tutor-facts.js";
import { drillCard, drillHelp, drillsReady, drillTool, liveView, openChats, openTutor, resume } from "./tutor.js";

/** Hands needed before the coach has something to say, and before a new report is worth writing. */
const ENOUGH = 20;
const AGAIN = 40;
const count = (n, w) => `${n.toLocaleString("en")} ${w}${n === 1 ? "" : "s"}`;
const date = (t, o = { day: "numeric", month: "short" }) => new Date(t).toLocaleDateString("en-GB", o);

/* ---------- charts ---------- */

const S = (tag, a = {}, ...kids) => {
  const e = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [k, v] of Object.entries(a)) e.setAttribute(k, v);
  e.append(...kids);
  return e;
};

/**
 * One series over equal steps, as a line or columns.
 * points: [{v, name, tip}], ends: words under the first and last point, mark: {v, name} a reference line.
 */
function chart({ type, points, max, ticks, ends, mark, label, unit }) {
  const tip = h("div.ctip", { hidden: true });
  const box = h("div.chart", { tabindex: 0, role: "img", "aria-label": label });
  const H = 176;
  const P = { l: 30, r: 34, t: 12, b: 24 };
  let W = 0;
  let at = -1;
  let hair;
  const n = points.length;
  const x = (i) => (type === "line" ? P.l + ((W - P.l - P.r) * i) / Math.max(1, n - 1) : P.l + ((W - P.l - P.r) * (i + 0.5)) / n);
  const y = (v) => H - P.b - ((H - P.t - P.b) * v) / max;
  const draw = () => {
    const svg = S("svg", { width: W, height: H, "aria-hidden": "true" });
    for (const t of ticks) {
      const e = S("text", { x: P.l - 8, y: y(t) + 4, "text-anchor": "end" });
      e.textContent = t;
      svg.append(S("line", { x1: P.l, x2: W - P.r, y1: y(t), y2: y(t), class: "gridline" }), e);
    }
    ends.forEach((w, i) => {
      const e = S("text", { x: i ? W - P.r : P.l, y: H - 6, "text-anchor": i ? "end" : "start" });
      e.textContent = w;
      svg.append(e);
    });
    hair = S("line", { y1: P.t, y2: H - P.b, class: "hair", visibility: "hidden" });
    if (type === "line") {
      const d = points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(p.v).toFixed(1)}`).join("");
      svg.append(S("path", { d: `${d}L${x(n - 1)} ${y(0)}L${x(0)} ${y(0)}Z`, class: "wash" }), hair, S("path", { d, class: "line" }));
      svg.append(S("circle", { r: 5, class: "dot", cx: x(n - 1), cy: y(points[n - 1].v) }));
      const e = S("text", { x: x(n - 1) + 9, y: y(points[n - 1].v) + 4, class: "endlabel" });
      e.textContent = points[n - 1].v;
      svg.append(e);
    } else {
      const w = Math.min(24, (W - P.l - P.r) / n - 2);
      points.forEach((p, i) => {
        if (!p.v) return;
        const [l, t, r] = [x(i) - w / 2, y(p.v), Math.min(4, w / 2, y(0) - y(p.v))];
        svg.append(S("path", { "data-i": i, class: "col", d: `M${l} ${y(0)}V${t + r}Q${l} ${t} ${l + r} ${t}H${l + w - r}Q${l + w} ${t} ${l + w} ${t + r}V${y(0)}Z` }));
      });
      if (mark && mark.v <= max) {
        const e = S("text", { x: W - P.r, y: y(mark.v) - 5, "text-anchor": "end", class: "marklabel" });
        e.textContent = `${mark.name} ${mark.v}`;
        svg.append(S("line", { x1: P.l, x2: W - P.r, y1: y(mark.v), y2: y(mark.v), class: "markline" }), e);
      }
    }
    fill(box, svg, tip);
    if (at >= 0) point(at);
  };
  const point = (i) => {
    at = i;
    box.querySelectorAll(".col").forEach((c) => c.classList.toggle("lit", +c.dataset.i === i));
    tip.hidden = i < 0;
    if (type === "line") hair.setAttribute("visibility", i < 0 ? "hidden" : "visible");
    if (i < 0) return;
    if (type === "line") hair.setAttribute("x1", x(i)), hair.setAttribute("x2", x(i));
    fill(tip, h("b", `${points[i].v} ${unit}`), h("span", points[i].name), points[i].tip && h("span", points[i].tip));
    tip.style.left = clamp(x(i) - tip.offsetWidth / 2, 0, Math.max(0, W - tip.offsetWidth)) + "px";
    tip.style.top = Math.max(0, y(points[i].v) - tip.offsetHeight - 12) + "px";
  };
  const near = (e) => {
    const px = e.clientX - box.getBoundingClientRect().left;
    const i = type === "line" ? Math.round(((px - P.l) / (W - P.l - P.r)) * (n - 1)) : Math.floor(((px - P.l) / (W - P.l - P.r)) * n);
    point(clamp(i, 0, n - 1));
  };
  box.addEventListener("pointermove", near);
  box.addEventListener("pointerdown", near);
  box.addEventListener("pointerleave", () => point(-1));
  box.addEventListener("focus", () => box.matches(":focus-visible") && point(n - 1));
  box.addEventListener("blur", () => point(-1));
  box.addEventListener("keydown", (e) => {
    const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (d) point(clamp((at < 0 ? n : at) + d, 0, n - 1)), e.preventDefault();
  });
  new ResizeObserver(() => {
    const w = Math.round(box.clientWidth);
    if (w && w !== W) (W = w), draw();
  }).observe(box);
  return box;
}

const table = (heads, rows) => h("details.nums", h("summary", "Show the numbers"), h("div.scroll", h("table", h("tr", heads.map((t) => h("th", t))), rows.map((r) => h("tr", r.map((c) => h("td", c)))))));

/* ---------- work Claude does here ---------- */

// Kept outside the screen, so looking at another screen does not lose an answer on its way.
let job = null; // {kind: "report" | "drills", live, error, control}
let fresh = null; // {specs, own} the drills asked for last
const watchers = new Set();
const tell = () => watchers.forEach((f) => f());

const REPORT = (n, before) => `Write the player's coaching report from the facts above. This is a written report, so the length rule for chat answers does not apply: aim for about 350 words.

First call create_drill for ${n} drills that train the biggest leaks, if that tool is available. Then write the whole report in one go, in this order:
- Two or three sentences on where the player stands, starting with the finding that matters most.
- "#### What costs you most": at most three leaks, most costly first. For each: what happens, with the numbers from the facts, why it costs money, and one thing to do instead at the table.
- "#### What you do well": one or two things the numbers support. Leave it out if nothing does.
- "#### Your next 7 days": a list of seven days, one line each, about 15 to 20 minutes a day, naming the drills you made or the ones the player already uses. Include one review day.
Say plainly where the sample is small. Do not describe the drill cards; the player sees them below the report.${before ? "\nCompare with the previous report where the numbers allow it: say what has improved and what has not." : ""}`;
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
    const facts = analysisFacts(a);
    if (m?.DRILLS) facts.push(`Drills in the app: ${m.DRILLS.map((d) => d.name).slice(0, 60).join(", ")}.`);
    if (kind === "report" && before) facts.push(`Previous report, from ${date(before.start)} after ${count(before.hands, "hand")}:\n${String(before.text).slice(0, 3000)}`);
    const r = await ask([{ role: "user", content: `${RULES(settings().stakes)}${drillHelp(drill)}\n\nEverything below comes from the app. It sums up all of the player's practice so far.\n${facts.map((f) => "- " + f).join("\n")}\n\n${kind === "report" ? REPORT("2 to 4", !!before) : DRILLS}` }], {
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
    const specs = live.drills.length ? live.drills : (await checked(suggestDrills(a))).slice(0, 3);
    store.put("meta", "report-" + uid(), { text, start: Date.now(), hands: a.hands, drills: specs, ...(other && { other }) });
    job = null;
  } else if (kind === "drills" && (!failed || live.drills.length)) {
    fresh = live.drills.length ? { specs: live.drills, text, other } : { specs: await checked(suggestDrills(a)), own: true, text: "" };
    job = failed ? { ...mine, error: failed } : null;
  } else Object.assign(mine, { error: failed, text });
  tell();
}

/** Only specs the practice screen can run. */
async function checked(specs) {
  const m = await drillsReady();
  if (!m) return [];
  const out = [];
  for (const s of specs) {
    // A detail the practice screen cannot use is dropped before the whole drill is.
    for (const t of [s, { ...s, hands: undefined }, { ...s, hands: undefined, facing: undefined }, { ...s, hands: undefined, facing: undefined, hero: undefined }]) {
      const v = await Promise.resolve(m.validateSpec(JSON.parse(JSON.stringify(t)))).catch(() => null);
      if (v?.ok) {
        out.push(v.spec || t);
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
async function askAbout(m) {
  const key = m.t + m.k;
  if (!opened.has(key)) {
    let d = null;
    try {
      d = await (await drillsReady())?.replay?.(m);
    } catch { /* the record itself still says a lot */ }
    opened.set(key, d?.acts ? { kind: "decision", decision: d, chosen: m.a }
      : { kind: "topic", title: `${m.c?.length === 2 ? prettyAll(m.c) + ", " : ""}${m.n || "a past hand"}`, facts: factsOf(m), opener: "Why was my choice wrong here?" });
  }
  openTutor(opened.get(key));
}
function factsOf(m) {
  const d = {
    title: m.n, street: m.s, board: m.b || [], pot: m.pot || 1, toCall: 0, acts: m.x, freq: m.f.map((x) => x / 100), ev: m.e || null,
    seats: [{ name: m.p || "the player's seat", stack: 0 }], hero: { seat: 0, cards: m.c }, view: null,
  };
  // The line of play and the stacks are not in the record, so lines about them are left out.
  return decisionFacts(d, m.a).filter((f) => !/^The pot is|^The player sits/.test(f)).concat(mistakeText(m) + ".", "The full action, the stacks and the opponent's range are not known here. Say so if they matter.");
}

/* ---------- the screen ---------- */

export async function show(el) {
  let gone = false;
  let sig = "";
  let tab = "byDrill";
  let openHand = null;
  let picked = null;
  let a = null;
  let why = null; // why Claude cannot be asked, once known
  let drills = null;
  const body = h("div.prog");
  const coach = h("section.coach");
  const makes = h("section.makes");
  fill(el, h("div.head", h("h1", "Progress"), h("button.btn.small", { type: "button", onclick: () => openChats() }, "Past chats")), body);

  const playable = (id) => {
    if (!id || !drills) return false;
    try {
      const d = drills.drill?.(id);
      return !!d && d.available !== false;
    } catch {
      return false;
    }
  };
  const practise = (id, name, main) => playable(id) && h(main ? "button.btn.main" : "button.btn.small", { type: "button", "aria-label": "Practise " + name, onclick: () => go("practice", { drill: id }) }, main ? "Practise this" : "Practise");

  /** The leak did not come from a drill that can be played now, so one is made to fit. */
  const madeFor = (leak) => drills && h("button.btn.main", {
    type: "button",
    onclick: async () => {
      const [spec] = await checked(suggestDrills({ ...a, leaks: [leak], byStreet: [], byPosition: [] }));
      go("practice", spec && { spec });
    },
  }, "Practise this");

  function finding() {
    const top = a.leaks[0];
    const r = a.recent;
    const moved = r && Math.abs(r.score - r.before) >= 4 ? `Your last ${r.n} hands score ${r.score}, ${r.score > r.before ? "up" : "down"} from ${r.before} before that.` : "";
    const title = top ? top.title : a.hands < ENOUGH ? "A first look" : "No clear leak so far";
    const detail = top ? top.detail : a.hands < ENOUGH ? `${count(a.hands, "hand")} played. After about ${ENOUGH} the first patterns can show up here.` : `Nothing stands out from ${count(a.hands, "hand")}. Keep the weakest drills below in rotation and play harder spots.`;
    const talk = () => {
      const ctx = opened.get(top.id + a.hands) || { kind: "topic", title: top.title, facts: [`The app found this leak in the player's practice: ${top.title}. ${top.detail}`, ...analysisFacts(a)], opener: "Why is this costing me, and how do I fix it?" };
      opened.set(top.id + a.hands, ctx);
      openTutor(ctx);
    };
    return h("section.find",
      h("div", top && h("p.soft", "Your biggest leak right now"), h("h2.big", title), h("p", detail), moved && h("p.soft", moved),
        h("div.wrap", top ? practise(top.drill, top.title, true) || madeFor(top) : h("button.btn.main", { type: "button", onclick: () => go("practice") }, "Practise"), top && h("button.btn", { type: "button", onclick: talk }, "Talk it through"))),
      h("dl.figs",
        h("div", h("dt", "Score"), h("dd", String(a.score), h("small", " of 100"))),
        h("div", h("dt", "Hands"), h("dd", a.hands.toLocaleString("en"))),
        a.evHands >= 5 && h("div", h("dt", "Lost per hand after the flop"), h("dd", (a.evLost / a.evHands).toFixed(2), h("small", " bb")))));
  }

  function others() {
    const rest = a.leaks.slice(1, 5);
    return rest.length > 0 && h("section", h("h2", "Also worth fixing"), h("ul.rows", rest.map((l) => h("li", h("div.grow", h("b", l.title), h("p.soft", l.detail)), practise(l.drill, l.title)))));
  }

  function trend() {
    const t = a.trend;
    if (t.length < 2) return h("section", h("h2", "Score over time"), h("p.soft", "The line starts after about 20 hands."));
    const pts = t.map((p, i) => ({ v: p.score, name: `Hands ${p.end - p.n + 1} to ${p.end}`, tip: date(p.t) + (p.evHands ? `, ${(p.evLost / p.evHands).toFixed(2)} bb lost per hand` : ""), i }));
    return h("section", h("h2", "Score over time"), h("p.soft", `Average of each ${t[0].n} hands. 100 is how the solver plays.`),
      chart({ type: "line", points: pts, max: 100, ticks: [0, 50, 100], ends: [date(t[0].from), date(t.at(-1).t)], unit: "of 100", label: `Score over time, from ${t[0].score} to ${t.at(-1).score} out of 100. Use the arrow keys to read each point.` }),
      table(["Hands", "Until", "Score", "bb lost per hand"], t.map((p) => [`${p.end - p.n + 1} to ${p.end}`, date(p.t), p.score, p.evHands ? (p.evLost / p.evHands).toFixed(2) : "none"])));
  }

  function habit() {
    const act = activity(store.all("sessions"), day);
    const goal = settings().dailyGoal;
    const days = Array.from({ length: 28 }, (_, i) => {
      const t = new Date();
      t.setDate(t.getDate() - 27 + i);
      return { v: act.days[act.back(27 - i)] || 0, name: date(t, { weekday: "long", day: "numeric", month: "short" }) };
    });
    const most = Math.max(...days.map((d) => d.v), goal || 0, 10);
    const step = [5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2500].find((s) => s * 2 >= most) || most;
    return h("section", h("h2", act.streak > 1 ? `${act.streak} days in a row` : "Practice days"),
      h("p.soft", act.today ? `${count(act.today, "hand")} today${goal ? act.today >= goal ? ", goal reached" : `, ${goal - act.today} to go` : ""}.` : act.streak ? "Nothing played today yet. One hand keeps the run going." : "Nothing played today yet."),
      chart({ type: "bars", points: days, max: step * 2, ticks: [0, step, step * 2], ends: [date(Date.now() - 27 * 864e5), "Today"], unit: "hands", mark: goal ? { v: goal, name: "Daily goal" } : null, label: `Hands practised on each of the last 28 days, ${sum(days.map((d) => d.v))} in all. Use the arrow keys to read each day.` }),
      table(["Day", "Hands"], days.filter((d) => d.v).reverse().map((d) => [d.name, d.v])));
  }

  function results() {
    const box = h("section");
    const draw = () => {
      const list = a[tab];
      fill(box, h("div.head", h("h2", "Results"), h("div.seg", { role: "group", "aria-label": "Group results by" }, [["byDrill", "Drill"], ["byPosition", "Position"], ["byStreet", "Street"]].map(([k, t]) => h("button", { type: "button", "aria-pressed": String(tab === k), onclick: () => ((tab = k), draw()) }, t)))),
        h("ul.res", list.map((x) => h("li",
          h("b.resname", x.name),
          h("span.meter", { role: "img", "aria-label": `Score ${x.score} out of 100` }, h("i", { style: { width: x.score + "%" } })),
          h("span.num", String(x.score)),
          h("small.soft", count(x.n, "hand") + (x.evHands >= 5 ? `, ${(x.evLost / x.evHands).toFixed(2)} bb lost per hand` : "") + (x.n < 20 ? ", few so far" : "")),
          tab === "byDrill" && practise(x.id, x.name)))));
    };
    draw();
    return box;
  }

  function tendencies() {
    const word = (p, k) => ({ fold: "Fold", check: "Check", call: "Call", raise: p === "first" ? "Bet" : p === "facing" ? "Raise" : "Raise" })[k];
    const color = { fold: "var(--fold)", check: "var(--call)", call: "var(--call)", raise: "var(--bet2)" };
    const list = a.tendencies.filter((t) => t.n >= 10);
    return list.length > 0 && h("section", h("h2", "You and the solver"), h("p.soft", "The bar is how often you do it, the line is how often the solver would with the same hands."),
      list.map((t) => h("div.tend", h("h3", t.label),
        t.rows.map((r) => h("div.tendrow", { title: `You ${pct(r.you)}, solver ${pct(r.solver)}` }, h("span", word(t.id, r.kind)),
          h("span.track", { "aria-hidden": "true" }, h("i", { style: { width: pct(r.you, 1), background: color[r.kind] } }), h("u", { style: { left: pct(r.solver, 1) } })),
          h("span.num", h("b", pct(r.you)), h("small.soft", ` solver ${pct(r.solver)}`)))),
        h("p.soft", h("small", t.n < MIN_TENDENCY ? `Only ${count(t.n, "hand")}, too few to read much into it.` : t.over ? `Over ${count(t.n, "hand")}, more than chance explains: you ${word(t.id, t.over).toLowerCase()} too often.` : `Over ${count(t.n, "hand")}, close to the solver.`)))),
      a.confidence?.sure.n >= 5 && a.confidence.unsure.n >= 5 && h("p.sure", `When you say you are sure you score ${a.confidence.sure.score}, otherwise ${a.confidence.unsure.score}.`));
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
      return wrongs(e) ? `${className(k)}: ${wrongs(e)} of ${count(e.n, "hand")} played wrong. You ${words(e)} when the solver would not.` : `${className(k)}: ${count(e.n, "hand")}, all fine.`;
    };
    const worst = keys.filter((k) => wrongs(p[k])).sort((x, y) => p[y].lost - p[x].lost).slice(0, 5);
    const line = h("p", { role: "status" });
    const write = () => fill(line, picked !== null ? say(picked) : worst.length ? `Costliest so far: ${worst.map((k) => className(+k)).join(", ")}. Tap a hand for details.` : "Every hand you have played so far was fine. Tap a hand for details.");
    write();
    return h("section", h("h2", "Starting hands you misplay"),
      h("div.keys", [["var(--fold)", "Folded"], ["var(--call)", "Called or checked"], ["var(--bet2)", "Raised"], ["var(--tint)", "Played right"]].map(([c, t]) => h("span", h("i", { style: { background: c } }), t))),
      h("p.soft", "Colour shows what you did when it was wrong. A fuller cell means it was wrong more often."),
      rangeGrid({
        label: "Starting hands you misplay", picked,
        onPick: (k) => ((picked = k), write()),
        cells(k) {
          const e = p[k];
          if (!e) return null;
          const w = wrongs(e);
          if (!w) return { fill: "var(--tint)", weight: 1, title: `${count(e.n, "hand")}, all fine` };
          return { fill: mixFill([e.wrong.fold / w, e.wrong.call / w, 0, e.wrong.raise / w], acts), weight: Math.max(0.15, w / e.n), title: `${w} of ${e.n} wrong: ${words(e)}` };
        },
      }), line);
  }

  function mistakes() {
    if (!a.mistakes.length) return false;
    const list = h("ul.miss");
    const draw = () => fill(list, a.mistakes.slice(0, 8).map((m) => {
      const id = m.t + m.k;
      const best = m.f.indexOf(Math.max(...m.f));
      const pot = m.s ? m.pot : undefined;
      const low = (i) => actLabel(m.x[i], { pot }).toLowerCase();
      const on = openHand === id;
      return h("li", h("button.missrow", { type: "button", "aria-expanded": String(on), onclick: () => ((openHand = on ? null : id), draw()) },
        m.c?.length === 2 && cardRow(m.c, { small: true }),
        h("span.grow", h("b", m.n || "A hand"), h("small.soft", `You chose ${low(m.a)}, the solver ${low(best)}`)),
        h("span.num.soft", m.l ? `${bb(m.l)} bb` : ago(m.t))),
      on && h("div.missmore",
        m.b?.length > 0 && h("div.wrap", h("span.soft", "Board"), cardRow(m.b, { small: true })),
        mixBars(m.x, m.f.map((x) => x / 100), { ev: m.e, pot, chosen: m.a }),
        h("p.soft", h("small", `${m.p ? `You were in ${m.p}. ` : ""}Your choice is highlighted. Played ${ago(m.t)}.`)),
        h("div.wrap", h("button.btn.small.main", { type: "button", onclick: (e) => { const b = e.currentTarget; b.disabled = true; askAbout(m).finally(() => (b.disabled = false)); } }, "Ask about this hand"), practise(m.d, m.n || "this spot"))));
    }));
    draw();
    return h("section", h("h2", "Costliest recent mistakes"), h("p.soft", "Tap a hand to see what the solver does with it."), list);
  }

  function chatList() {
    const l = store.all("chats").filter((c) => c.turns?.length).sort((x, y) => y.at - x.at).slice(0, 4);
    return l.length > 0 && h("section", h("h2", "Recent chats"), h("ul.rows", l.map((c) => h("li", h("button.btn.quiet.chatlink", { type: "button", onclick: () => resume(c.id) }, h("span", c.title), h("small.soft", ago(c.at)))))));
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

  let coachSig = "";
  function drawCoach() {
    if (gone || !a?.hands) return;
    const all = reports();
    const r = all[0];
    const busy = !!job?.live;
    if (busy && viewOf === job.live) return view.update(); // only the words have grown
    const now = JSON.stringify([busy, job?.kind, job?.error, r?.id, all.length, a.hands, why, fresh?.specs, !!drills]);
    if (now === coachSig) return;
    coachSig = now;
    const since = r ? a.hands - r.hands : 0;
    const w = writing("report");
    const start = (label, main) => h(main ? "button.btn.main" : "button.btn", { type: "button", disabled: busy, onclick: () => work("report", a) }, label);
    const need = ENOUGH - a.hands;
    fill(coach, h("h2", "Coach report"),
      w || trouble("report"),
      !w && r && h("div", h("p.soft", `Written ${ago(r.start)}, after ${count(r.hands, "hand")}.${since > 0 ? ` You have played ${since} more since.` : ""}`), since >= AGAIN && !why && h("p", start("Write a new report", true)), markdown(r.text), r.other && h("p.soft", h("small", "Another Claude model wrote this one, not Opus 5.6.")),
        r.drills?.length > 0 && h("div.cardset", r.drills.map((s) => drillCard(s, "coach")))),
      !w && !r && !job?.error && h("p", need > 0 ? `Play ${count(need, "more hand")} and Claude can write your first report: what costs you most, and a plan for the next seven days.` : "Claude reads all your results and writes what costs you most, how to fix it, and a plan for the next seven days with drills made for you."),
      !w && !r && need <= 0 && !why && !job?.error?.retry && h("div.wrap", start("Write my report", true)),
      why && h("p.soft", why),
      all.length > 1 && h("details", h("summary", "Earlier reports"), all.slice(1, 11).map((x) => h("details.old", h("summary", `${date(x.start)}, after ${count(x.hands, "hand")}`), markdown(x.text)))));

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
          fresh = { specs: await checked(suggestDrills(a)), own: true };
          drawCoach();
        },
      }, fresh ? "Make me more" : "Make me new drills")));
  }

  function draw() {
    if (gone) return;
    const sessions = store.all("sessions");
    const chats = store.all("chats");
    const now = `${sessions.length}|${sum(sessions.map((s) => s.hands?.length || 0))}|${Math.max(0, ...chats.map((c) => c.at || 0))}|${chats.length}|${settings().dailyGoal}|${!!drills}|${store.status.state === "starting"}`;
    if (now === sig) return drawCoach();
    sig = now;
    a = analyse(sessions);
    if (!a.hands) {
      fill(body, store.status.state === "starting" ? h("div.load", h("p", "Opening your results.")) : h("div.empty", h("h2.big", "Your results start with the first hand"),
        h("p", "Every decision you practise is graded against the solver and kept here. After about 20 hands you can see where you lose the most, and Claude can write you a report with a plan."),
        h("button.btn.main", { type: "button", onclick: () => go("practice") }, "Play your first hands")));
      return;
    }
    coachSig = "";
    viewOf = null;
    fill(body, finding(),
      h("div.pcols", h("div.pcol", coach, makes, mistakes(), map(), chatList()), h("div.pcol", others(), trend(), habit(), results(), tendencies())));
    drawCoach();
  }

  const stop = store.watch(draw);
  watchers.add(drawCoach);
  draw();
  drillsReady().then((m) => ((drills = m), draw()));
  aiReady().then((r) => ((why = r.ok ? null : r.why), drawCoach()));
  return () => {
    gone = true;
    stop();
    watchers.delete(drawCoach);
  };
}
