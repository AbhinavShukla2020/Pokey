// Progress: what the stored answers say, with the most useful finding first, and the coach's report.
import { h, fill, bb, pct, sum, clamp, markdown, day, uid, ago } from "./util.js";
import { className, prettyAll } from "./cards.js";
import { GRADES, STREETS, actLabel } from "./model.js";
import { rangeGrid, mixBars, mixFill } from "./grid.js";
import { cardRow, card, tableTop } from "./table.js";
import { motif } from "./motif.js";
import { settings } from "./settings.js";
import * as store from "./store.js";
import { go, icon } from "./app.js";
import { activity, analyse, analysisFacts, flatten, mistakeText, suggestDrills, MIN_TENDENCY } from "./leaks.js";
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
 * points: [{v, avg?, name, tip}], ends: words under the first and last point, mark: {v, name} a reference line.
 * With `avg` the line follows the average and each step is a small dot.
 */
function chart({ type, points, min = 0, max, ticks, ends, mark, label, unit, high = 176 }) {
  const tip = h("div.ctip", { hidden: true });
  const box = h("div.chart", { tabindex: 0, role: "img", "aria-label": label, style: { height: high + "px" } });
  const H = high;
  const P = { l: 30, r: mark ? 58 : 40, t: 12, b: 24 };
  let W = 0;
  let at = -1;
  let hair;
  const n = points.length;
  const val = (p) => p.avg ?? p.v;
  const x = (i) => (type === "line" ? P.l + ((W - P.l - P.r) * i) / Math.max(1, n - 1) : P.l + ((W - P.l - P.r) * (i + 0.5)) / n);
  const y = (v) => H - P.b - ((H - P.t - P.b) * (v - min)) / (max - min);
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
      const d = points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(val(p)).toFixed(1)}`).join("");
      svg.append(S("path", { d: `${d}L${x(n - 1)} ${y(min)}L${x(0)} ${y(min)}Z`, class: "wash" }), hair);
      if (points[0].avg !== undefined) points.forEach((p, i) => svg.append(S("circle", { r: 2.5, class: "step", cx: x(i), cy: y(p.v) })));
      svg.append(S("path", { d, class: "line" }), S("circle", { r: 6, class: "dot", cx: x(n - 1), cy: y(val(points[n - 1])) }));
      const e = S("text", { x: x(n - 1) + 12, y: y(val(points[n - 1])) + 5, class: "endlabel" });
      e.textContent = Math.round(val(points[n - 1]));
      svg.append(e);
    } else {
      const w = Math.min(24, (W - P.l - P.r) / n - 2);
      points.forEach((p, i) => {
        if (!p.v) return;
        const [l, t, r] = [x(i) - w / 2, y(p.v), Math.min(4, w / 2, y(0) - y(p.v))];
        svg.append(S("path", { "data-i": i, class: i === n - 1 ? "col last" : "col", d: `M${l} ${y(0)}V${t + r}Q${l} ${t} ${l + r} ${t}H${l + w - r}Q${l + w} ${t} ${l + w} ${t + r}V${y(0)}Z` }));
      });
      if (mark && mark.v <= max) {
        // The words stand in the margin, level with the line and clear of the columns.
        const e = S("text", { x: W - P.r + 6, y: y(mark.v) + 4, class: "marklabel" });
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
    tip.style.top = Math.max(0, y(Math.max(points[i].v, val(points[i]))) - tip.offsetHeight - 12) + "px";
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

/** A ring filled to a share of one, with words in the middle. */
function ring(share, big, small, label) {
  const C = 2 * Math.PI * 42;
  const on = clamp(share, 0, 1) * C;
  return h("span.ring", { role: "img", "aria-label": label },
    S("svg", { viewBox: "0 0 100 100", "aria-hidden": "true" }, S("circle", { cx: 50, cy: 50, r: 42 }), S("circle", { cx: 50, cy: 50, r: 42, class: "on", "stroke-dasharray": `${on} ${C - on}`, transform: "rotate(-90 50 50)", ...(!share && { visibility: "hidden" }) })),
    h("span", h("b", big), small && h("small", small)));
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

const mean = (l) => sum(l) / (l.length || 1);
const WIDE = () => innerWidth > 760;

/**
 * Is the player getting better? The latest hands against everything before them, and whether
 * the gap is more than chance would make between two samples of this size.
 */
function verdict(all, late) {
  const now = all.slice(-late).map((x) => x.score);
  const old = all.slice(0, -late).map((x) => x.score);
  if (old.length < 30) return { say: "Your first hands", more: "Keep going: the line needs more hands before it says anything about direction." };
  const [a, b] = [mean(now), mean(old)];
  const spread = (l, m) => mean(l.map((x) => (x - m) ** 2)) / l.length;
  const luck = 1.64 * Math.sqrt(spread(now, a) + spread(old, b));
  const by = Math.round(Math.abs(a - b));
  const nums = `Your last ${now.length} hands score ${Math.round(a)}, everything before them ${Math.round(b)}.`;
  if (Math.abs(a - b) > luck && by >= 2) return a > b ? { say: "You are improving", more: nums } : { say: "You have slipped lately", more: nums };
  return { say: "Holding steady", more: nums + (by ? " A gap that small can be chance." : "") };
}

export async function show(el) {
  let gone = false;
  let sig = "";
  let openHand = null;
  let allMisses = false;
  let allDrills = false;
  let picked = null;
  let a = null;
  let all = []; // every answer, oldest first
  let why = null; // why Claude cannot be asked, once known
  let drills = null;
  const body = h("div.prog");
  const coach = h("section.coach");
  const makes = h("section.makes");
  fill(el, h("div.head", h("h1", "Progress"), h("button.btn.small", { type: "button", onclick: () => openChats() }, "Past chats")), body);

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
  const practise = (id, name, main) => playable(id) && h(main ? "button.btn.main" : "button.btn.small", { type: "button", "aria-label": "Practise " + name, onclick: () => go("practice", { drill: id }) }, main ? "Practise this" : "Practise");
  /** A small drawing of the spot: the drill's own, or one of the street. */
  const picture = (id, street) => motif(known(id) || { id, street });

  /** The leak did not come from a drill that can be played now, so one is made to fit. */
  const madeFor = (leak, main = true) => drills && h(main ? "button.btn.main" : "button.btn.small", {
    type: "button", ...(!main && { "aria-label": "Practise " + leak.title }),
    onclick: async () => {
      const [spec] = await checked(suggestDrills({ ...a, leaks: [leak], byStreet: [], byPosition: [] }));
      go("practice", spec && { spec });
    },
  }, main ? "Practise this" : "Practise");

  /* am I improving */

  function lead() {
    const t = a.trend;
    const lost = a.evHands >= 5 && h("p.pg-lost", h("b", `${(a.evLost / a.evHands).toFixed(2)} bb`), " lost per hand after the flop");
    if (t.length < 2 || a.hands < ENOUGH) {
      const slots = Math.max(ENOUGH, a.hands);
      return h("div.pg-lead", tableTop(),
        h("div.pg-top", h("div", h("h2", "Your first hands"), h("p", `${a.hands} of ${slots} played. ${a.hands < ENOUGH ? `The line starts after ${ENOUGH}.` : "A few more and the line starts."}`)), h("p.pg-big", h("b", String(a.score)), h("span", "of 100"))),
        h("div.pg-first", { role: "img", "aria-label": `Your ${a.hands} hands so far, taller is better.` }, Array.from({ length: slots }, (_, i) => h("i", { class: all[i] ? "on" : "", style: all[i] && { "--v": pct(Math.max(0.12, all[i].score / 100)) } }))),
        h("p.pg-note", "Each bar is one hand. Full height is how the solver plays it."));
    }
    const span = Math.min(3, Math.ceil(t.length / 2));
    const avg = t.map((_, i) => {
      const l = t.slice(Math.max(0, i - span + 1), i + 1);
      return sum(l.map((p) => p.score * p.n)) / sum(l.map((p) => p.n));
    });
    const late = sum(t.slice(-span).map((p) => p.n));
    const v = verdict(all, late);
    const pts = t.map((p, i) => ({ v: p.score, avg: avg[i], name: `Hands ${p.end - p.n + 1} to ${p.end}`, tip: date(p.t) + (p.evHands ? `, ${(p.evLost / p.evHands).toFixed(2)} bb lost per hand` : "") }));
    const min = clamp(Math.floor((Math.min(...t.map((p) => p.score)) - 6) / 20) * 20, 0, 60);
    return h("div.pg-lead", tableTop(),
      h("div.pg-top", h("div", h("h2", v.say), h("p", v.more)), h("p.pg-big", h("b", String(Math.round(avg.at(-1)))), h("span", "of 100"))),
      chart({ type: "line", points: pts, min, max: 100, ticks: Array.from({ length: (100 - min) / 20 + 1 }, (_, i) => min + i * 20), ends: [date(t[0].from), date(t.at(-1).t)], unit: "of 100", high: WIDE() ? 236 : 190, label: `Score over time, from ${t[0].score} to ${t.at(-1).score} out of 100. Use the arrow keys to read each point.` }),
      h("div.pg-foot", h("p.pg-note", `100 is how the solver plays. Dots are ${t[0].n} hands each, the line is their average over ${count(late, "hand")}.`), lost));
  }

  /* what costs me most, what do I do next */

  function leak() {
    const top = a.leaks[0];
    const title = top ? top.title : a.hands < ENOUGH ? "Too early to tell" : "No clear leak so far";
    const detail = top ? top.detail : a.hands < ENOUGH ? `The first patterns can show up after about ${ENOUGH} hands. ${count(ENOUGH - a.hands, "hand")} to go.` : `Nothing stands out from ${count(a.hands, "hand")}. Keep your weakest drills in rotation and play harder spots.`;
    const talk = () => {
      const ctx = opened.get(top.id + a.hands) || { kind: "topic", title: top.title, facts: [`The app found this leak in the player's practice: ${top.title}. ${top.detail}`, ...analysisFacts(a)], opener: "Why is this costing me, and how do I fix it?" };
      opened.set(top.id + a.hands, ctx);
      openTutor(ctx);
    };
    return h("div.pg-leak",
      h("div.pg-leaktop", top && picture(top.drill, top.focus?.street), h("p.soft", "What costs you most")),
      h("h2", title), h("p", detail),
      h("div.wrap", top ? practise(top.drill, top.title, true) || madeFor(top) : h("button.btn.main", { type: "button", onclick: () => go("practice") }, "Practise"), top && h("button.btn", { type: "button", onclick: talk }, "Talk it through")));
  }

  function today(act) {
    const goal = Math.max(1, +settings().dailyGoal || 30);
    const n = act.today;
    const run = act.streak > 1 ? ` ${act.streak} days in a row.` : "";
    return h("div.pg-today", ring(n / goal, String(n), null, `${n} of ${goal} hands today`),
      h("div", h("h3", n >= goal ? "Goal reached today" : "Today"), h("p.soft", (n >= goal ? `${count(n, "hand")}, your goal is ${goal}.` : `${n} of ${goal} hands, ${goal - n} to go.`) + run)));
  }

  function others() {
    const rest = a.leaks.slice(1, 4);
    return rest.length > 0 && h("section", h("h2", "Also worth fixing"), h("ul.pg-tiles", { class: "k" + rest.length }, rest.map((l) => h("li.pg-tile",
      picture(l.drill, l.focus?.street), h("div", h("b", l.title), h("p.soft", l.detail)), practise(l.drill, l.title) || madeFor(l, false)))));
  }

  /* street by street */

  /** The slip made most often on a street, in words. */
  function slip(s) {
    const n = {};
    const bad = all.filter((x) => x.s === s && x.lost > 0).slice(-150);
    for (const x of bad) {
      const best = x.x[x.f.indexOf(Math.max(...x.f))].t;
      const kind = { f: "fold", x: "check", c: "call", b: "bet", r: "raise" };
      const did = kind[x.x[x.a].t];
      const k = did === kind[best] ? `the wrong ${did === "raise" ? "raise" : "bet"} size` : `a ${did} where the solver would ${kind[best]}`;
      n[k] = (n[k] || 0) + 1;
    }
    const [k, v] = Object.entries(n).sort((x, y) => y[1] - x[1])[0] || [];
    return v >= 5 && v / bad.length >= 0.35 ? `Usual slip: ${k}.` : "";
  }
  /** Something to play on this street: the weakest drill there, or any. */
  function drillOn(s) {
    const mine = a.byDrill.find((x) => known(x.id)?.street === s && playable(x.id));
    return mine?.id || drills?.DRILLS?.find((d) => d.street === s && d.available !== false)?.id || null;
  }
  function streets() {
    const by = new Map(a.byStreet.map((x) => [x.id, x]));
    const enough = a.byStreet.filter((x) => x.n >= 10);
    const low = enough.length > 1 && [...enough].sort((x, y) => x.score - y.score)[0];
    return h("section", h("h2", "Street by street"), h("ul.pg-streets", [1, 2, 3, 0].map((s) => {
      const x = by.get(s);
      const id = drillOn(s);
      return h("li", { class: s ? "" : "pre" },
        ring(x ? x.score / 100 : 0, x ? String(x.score) : "\u2013", null, x ? `${STREETS[s]} score ${x.score} out of 100` : `${STREETS[s]} not played yet`),
        h("div.pg-st", h("h3", STREETS[s], low?.id === s && h("span.tag", "Weakest")),
          x ? h("p.soft", count(x.n, "hand") + (x.evHands >= 5 ? `, ${(x.evLost / x.evHands).toFixed(2)} bb lost in each` : "") + (x.n < 20 ? ", few so far" : "") + ".") : h("p.soft", "Not played yet."),
          x && h("p", slip(s))),
        id && h("button.btn.small", { type: "button", "aria-label": `Practise the ${STREETS[s].toLowerCase()}`, onclick: () => go("practice", { drill: id }) }, x ? "Practise" : "Start"));
    })));
  }

  /* seats: scores where they are earned */

  function seats() {
    const have = new Map(a.byPosition.map((x) => [x.name, x]));
    const order = ["SB", "BB", "UTG", "UTG1", "UTG+1", "LJ", "HJ", "CO", "BTN"].filter((n) => have.has(n) || ["SB", "BB", "UTG", "HJ", "CO", "BTN"].includes(n));
    const low = a.byPosition.filter((x) => x.n >= 12)[0];
    return h("section", h("h2", "Seat by seat"), h("p.soft", low ? `${low.name} is your weakest seat${low.evHands >= 5 ? `, at ${(low.evLost / low.evHands).toFixed(2)} bb lost per hand after the flop` : ""}.` : "Scores appear as you play from each seat."),
      h("div.pg-table", tableTop(), order.map((n, i) => {
        const x = have.get(n);
        const w = ((i + 1.5) / order.length) * 2 * Math.PI + Math.PI / 2; // the blinds sit left of the bottom, the button right of it
        return h("div.pg-seat", { class: `${low?.name === n ? "low" : ""} ${x ? "" : "none"}`, style: { left: 50 + 39 * Math.cos(w) + "%", top: 50 + 36 * Math.sin(w) + "%" } },
          h("span", n, n === "BTN" && h("span.button", { title: "Dealer button" }, "D")), h("b", x ? String(x.score) : "\u2013"), h("small", x ? count(x.n, "hand") : "not yet"));
      }), h("p", "Score out of 100")));
  }

  function habit(act) {
    const goal = settings().dailyGoal;
    const days = Array.from({ length: 28 }, (_, i) => {
      const t = new Date();
      t.setDate(t.getDate() - 27 + i);
      return { v: act.days[act.back(27 - i)] || 0, name: date(t, { weekday: "long", day: "numeric", month: "short" }) };
    });
    const most = Math.max(...days.map((d) => d.v), goal || 0, 10);
    const step = [5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2500].find((s) => s * 2 >= most) || most;
    return h("section", h("h2", "Practice days"),
      h("p.soft", `${count(days.filter((d) => d.v).length, "day")} of the last 28, ${count(sum(days.map((d) => d.v)), "hand")}.`),
      chart({ type: "bars", points: days, max: step * 2, ticks: [0, step, step * 2], ends: [date(Date.now() - 27 * 864e5), "Today"], unit: "hands", high: WIDE() ? 236 : 176, mark: goal ? { v: goal, name: "Goal" } : null, label: `Hands practised on each of the last 28 days, ${sum(days.map((d) => d.v))} in all. Your daily goal is ${goal}. Use the arrow keys to read each day.` }),
      table(["Day", "Hands"], days.filter((d) => d.v).reverse().map((d) => [d.name, d.v])));
  }

  function results() {
    const box = h("section");
    const draw = () => {
      const max = allDrills ? 99 : WIDE() ? 9 : 5;
      fill(box, h("h2", "Every drill you have played"), h("p.soft", "Weakest first. Tap one to play it."),
        h("ul.pg-drills", a.byDrill.slice(0, max).map((x) => {
          const inside = [picture(x.id, all.find((y) => y.d === x.id)?.s), h("span", h("b", x.name), h("small", count(x.n, "hand") + (x.evHands >= 5 ? `, ${(x.evLost / x.evHands).toFixed(2)} bb lost in each` : "") + (x.n < 20 ? ", few so far" : ""))),
            ring(x.score / 100, String(x.score), null, `Score ${x.score} out of 100`)];
          return h("li", playable(x.id) ? h("button.pg-drill", { type: "button", onclick: () => go("practice", { drill: x.id }) }, inside) : h("div.pg-drill", inside));
        })),
        a.byDrill.length > max && h("button.btn", { type: "button", onclick: () => ((allDrills = true), draw()) }, `Show all ${a.byDrill.length}`));
    };
    draw();
    return box;
  }

  function tendencies() {
    const word = (p, k) => ({ fold: "Fold", check: "Check", call: "Call", raise: p === "first" ? "Bet" : "Raise" })[k];
    const color = { fold: "var(--fold)", check: "var(--call)", call: "var(--call)", raise: "var(--bet2)" };
    // After the flop comes first: that is where the big pots are.
    const list = a.tendencies.filter((t) => t.n >= 10).sort((p, q) => (p.id === "pre") - (q.id === "pre"));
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
    const line = h("p.pg-cell", { role: "status" });
    const grid = h("div");
    const paint = () => fill(grid, rangeGrid({
      label: "Starting hands you misplay", picked, onPick: pickHand,
      cells(k) {
        const e = p[k];
        if (!e) return null;
        const w = wrongs(e);
        if (!w) return { fill: "#3a4552", weight: 1, title: `${count(e.n, "hand")}, all fine` };
        return { fill: mixFill([e.wrong.fold / w, e.wrong.call / w, 0, e.wrong.raise / w], acts), weight: Math.max(0.15, w / e.n), title: `${w} of ${e.n} wrong: ${words(e)}` };
      },
    }));
    const write = () => fill(line, picked !== null ? say(picked) : worst.length ? "Tap a hand to see how you played it." : "Every hand you have played so far was fine. Tap a hand for details.");
    const pickHand = (k) => ((picked = k), write());
    write();
    paint();
    return h("section", h("h2", "Starting hands you misplay"), h("div.pg-map", grid, h("div",
      h("p.soft", "Colour shows what you did when it was wrong. A fuller cell means it was wrong more often."),
      h("div.keys", [["var(--fold)", "Folded"], ["var(--call)", "Called or checked"], ["var(--bet2)", "Raised"], ["#3a4552", "Played right"]].map(([c, t]) => h("span", h("i", { style: { background: c } }), t))),
      line,
      worst.length > 0 && h("div.pg-worst", h("h3", "Costliest so far"), worst.map((k) => h("button", { type: "button", onclick: () => (pickHand(+k), paint()) }, h("b", className(+k)), h("span", `${wrongs(p[k])} of ${p[k].n} wrong`)))))));
  }

  function mistakes() {
    if (!a.mistakes.length) return false;
    const box = h("section.pg-miss");
    const draw = () => {
      const max = allMisses ? 10 : WIDE() ? 6 : 4;
      fill(box, h("h2", "Costliest recent mistakes"), h("p.soft", "Tap a hand to see what the solver does with it."), h("ul.miss", a.mistakes.slice(0, max).map((m) => {
        const id = m.t + m.k;
        const best = m.f.indexOf(Math.max(...m.f));
        const pot = m.s ? m.pot : undefined;
        const low = (i) => actLabel(m.x[i], { pot }).toLowerCase();
        const on = openHand === id;
        return h("li", { class: on ? "open" : "" }, h("button.missrow", { type: "button", "aria-expanded": String(on), onclick: () => ((openHand = on ? null : id), draw(), box.querySelector(on ? ".missrow" : ".open .missrow")?.focus({ preventScroll: true })) },
          m.c?.length === 2 && cardRow(m.c, { small: true }),
          h("span.grow", h("b", m.n || "A hand"), h("small.soft", `You chose ${low(m.a)}, the solver ${low(best)}`)),
          h("span.misscost", h("b.bad", m.l ? `${bb(m.l)} bb` : GRADES[m.g].label), h("small.soft", ago(m.t)))),
        on && h("div.missmore",
          m.b?.length > 0 && h("div.wrap", h("span.soft", "Board"), cardRow(m.b, { small: true })),
          mixBars(m.x, m.f.map((x) => x / 100), { ev: m.e, pot, chosen: m.a }),
          h("p.soft", h("small", `${m.p ? `You were in ${m.p}. ` : ""}Your choice is highlighted.`)),
          h("div.wrap", h("button.btn.small.main", { type: "button", onclick: (e) => { const b = e.currentTarget; b.disabled = true; askAbout(m).finally(() => (b.disabled = false)); } }, "Ask about this hand"), practise(m.d, m.n || "this spot"))));
      })), a.mistakes.length > max && h("button.btn", { type: "button", onclick: () => ((allMisses = true), draw()) }, `Show ${a.mistakes.length - max} more`));
    };
    draw();
    return box;
  }

  function chatList() {
    const l = store.all("chats").filter((c) => c.turns?.length).sort((x, y) => y.at - x.at).slice(0, 4);
    return l.length > 0 && h("section", h("h2", "Recent chats"), h("ul.pg-chats", l.map((c) => h("li", h("button", { type: "button", onclick: () => resume(c.id) }, h("span", c.title), h("small.soft", ago(c.at)))))));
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
      !w && r && h("p.soft", `Written ${ago(r.start)}, after ${count(r.hands, "hand")}.${since > 0 ? ` You have played ${since} more since.` : ""}`)), !w && r && since >= AGAIN && !why && start("Write a new report")),
      w || trouble("report"),
      !w && r && page(r, true), !w && r?.other && h("p.soft", h("small", "Another Claude model wrote this one, not Opus 5.6.")),
      !w && !r && !job?.error && h("p.pg-ask", need > 0 ? `Play ${count(need, "more hand")} and Claude can write your first report: what costs you most, and a plan for the next seven days.` : "Claude reads all your results and writes what costs you most, how to fix it, and a plan for the next seven days with drills made for you."),
      !w && !r && need <= 0 && !why && !job?.error?.retry && h("div.wrap", start("Write my report", true)),
      why && h("p.soft", why)),
    !w && r?.drills?.length > 0 && h("div.cardset", r.drills.map((s) => drillCard(s, "coach"))),
    list.length > 1 && h("details", h("summary", "Earlier reports"), list.slice(1, 11).map((x) => h("details.old", h("summary", `${date(x.start)}, after ${count(x.hands, "hand")}`), page(x)))));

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

  /** Nothing played yet: what will be here, and three ways to begin. */
  function empty() {
    const begin = (s, name, text) => {
      const id = drills?.DRILLS?.find((d) => d.street === s && d.available !== false)?.id;
      return h("li", h("button.pg-drill", { type: "button", onclick: () => go("practice", id && { drill: id }) }, motif({ street: s }), h("span", h("b", name), h("small", text)), icon("M9 5l7 7-7 7")));
    };
    const will = (d, t, x) => h("li", icon(d), h("div", h("b", t), h("p.soft", x)));
    return h("div.empty",
      h("div.pg-hello", tableTop(), h("span.cards.mine", { "aria-hidden": "true" }, card(46), card(37)),
        h("div", h("h2", "Your results start with the first hand"), h("p", "Every decision you practise is graded against the solver and kept here."),
          h("button.btn.main", { type: "button", onclick: () => go("practice") }, "Play your first hands"))),
      h("section", h("h2", "What this page will tell you"), h("ul.pg-will",
        will("progress", "If you are improving", `Your score against the solver, as a line, after ${ENOUGH} hands.`),
        will("leak", "What costs you most", "The habit that loses the most, with a drill for it."),
        will("learn", "What to do next", "A report from the coach, with a plan for seven days."))),
      h("section", h("h2", "Or start with one street"), h("ul.pg-drills", begin(1, "Flop", "Bet, check or defend after three cards."), begin(2, "Turn", "Go on or give up when the pot grows."), begin(3, "River", "Value, bluffs and the price of a call."))));
  }

  function draw() {
    if (gone) return;
    const sessions = store.all("sessions");
    const chats = store.all("chats");
    const starting = store.status.state === "starting";
    const now = `${sessions.length}|${sum(sessions.map((s) => s.hands?.length || 0))}|${Math.max(0, ...chats.map((c) => c.at || 0))}|${chats.length}|${settings().dailyGoal}|${!!drills}|${starting}|${reports().length > 0}`;
    if (now === sig) return drawCoach();
    sig = now;
    a = analyse(sessions);
    all = flatten(sessions);
    if (!a.hands) {
      fill(body, starting ? h("div.pg-lead.wait", { role: "status" }, tableTop(), h("p", "Opening your results.")) : empty());
      return;
    }
    coachSig = "";
    viewOf = null;
    const act = activity(sessions, day);
    const written = reports().length > 0;
    fill(body,
      h("section.find", lead(), h("div.pg-next", leak(), today(act))),
      others(), streets(),
      h("div.pg-two.uneven", h("div.pg-col", coach, !written && mistakes()), h("div.pg-col", makes, written && tendencies(), !written && habit(act), chatList())),
      written && mistakes(),
      h("div.pg-two", seats(), written ? habit(act) : tendencies()),
      results(), map());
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
