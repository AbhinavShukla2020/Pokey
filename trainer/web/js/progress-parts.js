// The parts of Progress that draw what skills.js finds: the trend, the map of situations, habits against the
// solver, the hands to look at again, and the week. Each returns an element; what a tap does comes in from progress.js.
import { h, fill, pct, clamp, ago } from "./util.js";
import { STREETS, labelOf, toDo } from "./model.js";
import { storedAs, wrongSize } from "./size-mark.js";
import { mixBars } from "./grid.js";
import { cardRow } from "./table.js";
import { icon } from "./app.js";
import { unit } from "./setup.js";
import { MIN_CROWD, crowdSay, streetSay } from "./crowd.js";
import { MIN_SKILL, SURE_SAY, keyOf, lossOf, reviewList, rowName, situation, week } from "./skills.js";
import { inWords } from "./close-opens.js";

const count = (n, w) => `${n.toLocaleString("en")} ${w}${n === 1 ? "" : "s"}`;
export const date = (t, o = { day: "numeric", month: "short" }) => new Date(t).toLocaleDateString("en-GB", o);
/** 41, 6.4: whole numbers once they are large enough to be read that way. */
const per = (x) => (x >= 9.95 ? String(Math.round(x)) : x < 0.05 ? "0" : x.toFixed(1));
/** "35 bb per 100 spots" or "8 of 100 off the solver's play" */
export const costSay = (c) => (c.unit === "hands" ? `${Math.round(c.per100)} of 100 spots off the solver's play` : `${per(c.per100)} bb lost per 100 spots`);
export const rangeSay = (c) => `likely between ${per(c.lo)} and ${per(Math.min(c.hi, c.unit === "hands" ? 100 : Infinity))}`;

const S = (tag, a = {}, ...kids) => {
  const e = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [k, v] of Object.entries(a)) e.setAttribute(k, v);
  e.append(...kids);
  return e;
};
export const numbers = (heads, rows) => h("details.nums", h("summary", "Show the numbers"), h("div.scroll", { tabindex: 0 }, h("table", h("tr", heads.map((t) => h("th", { scope: "col" }, t))), rows.map((r) => h("tr", r.map((c) => h("td", c)))))));

/* ---------- the trend ---------- */

/** Two lines on one scale, hard and easy spots, named at their ends. steps: skills.trends(). */
export function trendChart(steps, high = 210) {
  const tip = h("div.ctip", { hidden: true });
  const LINES = [["easy", "Easy spots"], ["hard", "Hard spots"]];
  const last = (k) => steps.findLast((s) => s[k] !== null)?.[k];
  const box = h("div.chart", { tabindex: 0, role: "img", style: { height: high + "px" }, "aria-label": `Score out of 100 over time. ${LINES.map(([k, t]) => last(k) !== undefined && `${t}: ${steps.find((s) => s[k] !== null)[k]} at first, ${last(k)} lately.`).filter(Boolean).join(" ")} Use the arrow keys to read each point.` });
  const all = steps.flatMap((s) => [s.hard, s.easy]).filter((v) => v !== null);
  const min = clamp(Math.floor((Math.min(...all) - 4) / 20) * 20, 0, 60);
  const P = { l: 30, r: 92, t: 10, b: 26 };
  const n = steps.length;
  let W = 0;
  let at = -1;
  let hair;
  const x = (i) => P.l + ((W - P.l - P.r) * i) / Math.max(1, n - 1);
  const y = (v) => high - P.b - ((high - P.t - P.b) * (v - min)) / (100 - min);
  const text = (t, a) => {
    const e = S("text", a);
    e.textContent = t;
    return e;
  };
  function draw() {
    const svg = S("svg", { width: W, height: high, "aria-hidden": "true" });
    for (let t = min; t <= 100; t += 20) svg.append(S("line", { x1: P.l, x2: W - P.r, y1: y(t), y2: y(t), class: "gridline" }), text(t, { x: P.l - 8, y: y(t) + 4, "text-anchor": "end" }));
    svg.append(text(date(steps[0].from), { x: P.l, y: high - 6 }), text("Now", { x: W - P.r, y: high - 6, "text-anchor": "end" }));
    hair = S("line", { y1: P.t, y2: high - P.b, class: "hair", visibility: "hidden" });
    svg.append(hair);
    const ends = [];
    for (const [k, name] of LINES) {
      const pts = steps.map((s, i) => [i, s[k]]).filter((p) => p[1] !== null);
      if (!pts.length) continue;
      svg.append(S("path", { class: "line " + k, d: pts.map(([i, v], j) => `${j ? "L" : "M"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join("") }), ...pts.map(([i, v], j) => S("circle", { class: `dot ${k}`, r: j === pts.length - 1 ? 5 : 4, cx: x(i), cy: y(v) })));
      ends.push([y(pts.at(-1)[1]), name, pts.at(-1)[1], k]);
    }
    // Names stand beside the ends of their lines, a line of text apart when the lines meet.
    if (ends.length > 1 && Math.abs(ends[0][0] - ends[1][0]) < 34) {
      const mid = clamp((ends[0][0] + ends[1][0]) / 2, P.t + 24, high - P.b - 18);
      const up = ends[0][0] <= ends[1][0] ? 0 : 1;
      ends[up][0] = mid - 17;
      ends[1 - up][0] = mid + 17;
    }
    for (const [v, name, score] of ends) svg.append(text(String(score), { x: W - P.r + 14, y: v + 2, class: "endlabel" }), text(name, { x: W - P.r + 14, y: v + 17 }));
    fill(box, svg, tip);
    if (at >= 0) point(at);
  }
  function point(i) {
    at = i;
    tip.hidden = i < 0;
    hair.setAttribute("visibility", i < 0 ? "hidden" : "visible");
    if (i < 0) return;
    const s = steps[i];
    hair.setAttribute("x1", x(i));
    hair.setAttribute("x2", x(i));
    fill(tip, h("b", `${date(s.from)} to ${date(s.t)}`), LINES.map(([k, t]) => h("span", `${t}: ${s[k] === null ? "too few spots" : s[k]} `, h("small", count(s[k === "hard" ? "nHard" : "nEasy"], "hand")))));
    tip.style.left = clamp(x(i) - tip.offsetWidth / 2, 0, Math.max(0, W - tip.offsetWidth)) + "px";
    tip.style.top = "0px";
  }
  const near = (e) => point(clamp(Math.round(((e.clientX - box.getBoundingClientRect().left - P.l) / (W - P.l - P.r)) * (n - 1)), 0, n - 1));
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
  return h("div", box, numbers(["Until", "Hard spots", "Easy spots", "Hands"], [...steps].reverse().map((s) => [date(s.t), s.hard ?? "too few", s.easy ?? "too few", s.n])));
}

/* ---------- the map of situations ---------- */

const ticks = (sure) => h("span.sk-sure", { "aria-hidden": "true" }, [0, 1, 2].map((i) => h("i", { class: i < { none: 0, early: 1, fair: 2, sure: 3 }[sure] ? "on" : "" })));

/** A number with its likely range on a line from zero, and the player's own average marked. */
export function rangeLine(c, top, avg) {
  const at = (v) => pct(clamp(v / top, 0, 1), 1);
  return h("div.sk-line", { "aria-hidden": "true" }, h("i.band", { style: { left: at(c.lo), right: pct(1 - clamp(c.hi / top, 0, 1), 1) } }), avg > 0 && h("u", { style: { left: at(avg) } }), h("b", { style: { left: at(c.per100) } }));
}

/**
 * The map. m: skills.skillMap(); act: {practise(skill), goal(skill), hands(skill), lesson(skill) -> Element | null, goalId()}
 */
export function skillMapView(m, act, chosen) {
  const post = Object.values(m.cells).filter((c) => c.street && c.sure !== "none");
  const top = Math.max(10, ...post.filter((c) => !c.hard).map((c) => c.per100));
  // Hard spots cost more whoever plays them, so their square is as full as they are worse than the player's other hard spots.
  const fullness = (c) => clamp(c.hard ? (c.above * Math.max(m.overall.per100, top / 4)) / top : c.per100 / top, 0, 1);
  let on = chosen && m.cells[chosen] ? chosen : m.worst[0]?.id || post[0]?.id || Object.keys(m.cells)[0];
  const detail = h("div.sk-detail", { "aria-live": "polite" });
  const buttons = new Map();
  const COLS = [1, 2, 3].flatMap((s) => [[s, "bet"], [s, "face"]]);
  const cell = (id, where) => {
    const c = m.cells[id];
    if (!c) return h("span.sk-cell.empty", { title: `${where}: not played yet` }, h("span.sr-only", `${where}: not played yet`), h("span", { "aria-hidden": "true" }, "\u2013"));
    const none = c.sure === "none";
    const b = h("button.sk-cell", {
      type: "button", class: `${c.sure} ${c.unit}`, "aria-label": `${where}: ${none ? `not enough spots yet, ${c.n} of ${MIN_SKILL}` : `${costSay(c)}, ${SURE_SAY[c.sure].toLowerCase()}, ${count(c.n, c.hard ? "hard spot" : "spot")}`}`,
      style: { "--f": none ? 0 : fullness(c).toFixed(3) }, onclick: () => pick(id),
    }, none ? h("span.sk-few", `${c.n} of ${MIN_SKILL}`) : [h("b", c.unit === "hands" ? Math.round(c.per100) + "%" : per(c.per100)), c.hard ? h("small.sk-hard", "hard only") : ticks(c.sure)]);
    buttons.set(id, b);
    return b;
  };
  const apart = (c) => c.left && ` ${count(c.left.n, "hard spot")} here ${c.left.n === 1 ? "is" : "are"} not in this number: you got ${c.left.right} right.`;
  function pick(id) {
    on = id;
    buttons.forEach((b, k) => b.setAttribute("aria-pressed", String(k === on)));
    const c = m.cells[id];
    if (!c) return fill(detail);
    const none = c.sure === "none";
    const avg = c.unit === "bb" && !c.hard ? m.overall.per100 : 0;
    fill(detail, h("div.sk-say", h("h3", c.name),
      none ? h("p", h("b", "Not enough spots yet. "), `${c.n} of the ${MIN_SKILL} it takes before a number means anything.`, apart(c))
        : [h("p", h("b", cap(costSay(c)) + ". "), `${SURE_SAY[c.sure]}: ${rangeSay(c)}, from ${count(c.n, c.hard ? "hard spot" : "spot")}.`, c.hard ? " Simple rules get these wrong, so losing more here is normal." : apart(c)),
          c.street > 0 && !c.hard && [rangeLine(c, Math.max(top, c.hi), avg), h("p.soft", h("small", `The dot is your result, the band where the true number probably lies. The mark is your average after the flop, ${per(avg)} bb.`))]]),
    h("div.sk-do", h("button.btn.main", { type: "button", onclick: () => act.practise(c) }, "Practise this"),
      c.missed > 0 && h("button.btn", { type: "button", onclick: () => act.hands(c) }, `See ${count(c.missed, "miss").replace("misss", "misses")}`),
      !none && act.goalId() !== c.id && h("button.btn.quiet", { type: "button", onclick: () => act.goal(c) }, "Make it my goal"), act.lesson(c)));
  }
  // A row where no square is half way to a number yet says nothing, so those are named in one line.
  const all = (r) => COLS.map(([s, a]) => m.cells[[r.pot, r.side || "any", s, a].join("-")]).filter(Boolean);
  const full = m.rows.filter((r) => all(r).some((c) => c.n >= MIN_SKILL / 2));
  const thin = new Map();
  for (const r of m.rows) if (!full.includes(r)) thin.set(rowName(r.pot, r.side)[0], (thin.get(rowName(r.pot, r.side)[0]) || 0) + all(r).reduce((n, c) => n + c.n, 0));
  const rest = thin.size > 0 && h("p.soft.sk-thin", `Not enough spots yet: ${[...thin].map(([name, n]) => `${name.toLowerCase()} (${count(n, "spot")})`).join(", ")}.`);
  const grid = h("div.sk-grid",
    h("div.sk-head", { "aria-hidden": "true" }, h("span"), [1, 2, 3].map((s) => h("b", STREETS[s])), h("span"), COLS.map(([, a]) => h("small", a === "bet" ? "To bet" : "Facing"))),
    full.map(({ pot, side }) => {
      const [name, seat] = rowName(pot, side);
      return h("div.sk-row", { role: "group", "aria-label": `${name}${seat ? ", " + seat : ""}` }, h("p", h("b", name), seat && h("span", seat)),
        COLS.map(([s, a]) => cell([pot, side || "any", s, a].join("-"), `${STREETS[s]}, ${a === "bet" ? "no bet yet" : "facing a bet"}`)));
    }));
  const pre = m.pre.length > 0 && h("div.sk-pre", h("h3", "Before the flop"), h("p.soft", m.pre.some((c) => c.unit === "bb") ? "In bb lost per 100 spots where the solver's prices are known, otherwise the share of answers off its play." : "The share of your answers that were off the solver's play. A price in big blinds is not known here yet."),
    h("div.sk-chips", m.pre.map((c) => h("div", h("span", c.name), cell(c.id, c.name)))));
  const key = h("p.soft.sk-key", h("span", "Big blinds lost per 100 spots, fuller is worse."), h("span", ticks("early"), "early sign"), h("span", ticks("fair"), "fairly sure"), h("span", ticks("sure"), "sure"));
  if (on) pick(on);
  return h("section.sk", { id: "skills" }, h("h2", "Where your big blinds go"), key,
    h("div.sk-body", h("div", full.length ? [grid, rest] : m.rows.length ? rest : h("p.sk-none", "Nothing played after the flop yet. That is where the big pots are, so start there."), pre), detail));
}
const cap = (t) => t[0].toUpperCase() + t.slice(1);

/* ---------- by number of players ---------- */

/** c: analyse().crowd; act: {name(id) of a drill that can be played or null, play(id), lesson(id) -> Element} */
export function crowdView(c, act) {
  const play = (id, main) => act.name(id) && h("button.btn.small", { class: main ? "main" : "", type: "button", "aria-label": `Practise: ${act.name(id)}`, onclick: () => act.play(id) }, main ? `Practise: ${act.name(id)}` : "Practise");
  const finds = c.finds.slice(0, 2);
  const sure = finds.some((f) => f.sure === "sure");
  const cell = (x, where) => x.none ? h("td", { class: "few" }, h("b", "\u2013"), h("small", { "aria-label": `${where}: not graded` }, "not graded")) : h("td", { class: x.enough ? "" : "few" }, h("b", x.enough ? String(x.score) : "\u2013"), h("small", { "aria-label": `${where}: ${count(x.n, "spot")}` }, x.enough ? count(x.n, "spot") : `${x.n} of ${MIN_CROWD}`));
  return h("section.cw", h("h2", "By number of players"), !sure && h("p.soft", crowdSay(c)),
    h("div.cw-body",
      h("div", h("table.cw-grid", h("thead", h("tr", h("td"), [1, 2, 3].map((s) => h("th", { scope: "col" }, STREETS[s])))),
        h("tbody", c.rows.map((r) => h("tr", h("th", { scope: "row" }, r.name), r.cells.map((x, i) => cell(x, `${r.name}, ${STREETS[i + 1].toLowerCase()}`)))))),
      h("p.soft", h("small", `Your score out of 100, by how many saw the flop, or are still in for hands from Play. Spots the solver cannot judge are left out${c.open ? `: ${c.open} of your ${c.n} with three or more players` : ""}.`))),
      h("div.cw-side",
        finds.map((f) => h("div.cw-find", h("h3", f.title), h("p", f.detail), h("p", h("b", "What to do: "), f.fix), h("div.wrap", play(f.drill, true), act.lesson(f.lesson || "multi-value")))),
        h("div", h("h3", "Three or more players against heads-up"), h("ul.cw-streets", c.streets.map((x) => h("li", h("div", h("b", STREETS[x.street]), h("span", streetSay(x))), play(x.drill, false))))),
        !sure && c.judged >= MIN_CROWD && h("p.soft", h("small", "A weakness is only named here when you make a mistake clearly more often than on the same decisions heads-up.")))));
}

/* ---------- habits against the solver ---------- */

const WORD = { fold: "Fold", check: "Check", call: "Call", raise: "Raise" };
const COLOR = { fold: "var(--fold)", check: "var(--call)", call: "var(--call)", raise: "var(--bet2)" };
const FIX = {
  "face-fold1": "Before folding, work out the price. To call a third of the pot you need to win only one time in five.", "face-fold-1": "You hold on longer than the solver. Look for the weakest calls to drop.",
  "face-call1": "Name the bluffs you beat before calling.", "face-call-1": "Some folds or raises here should be calls.",
  "face-raise1": "A raise needs worse hands that stay in, or good ones that fold.", "face-raise-1": "Your strongest hands and good draws can raise more.",
  "first-check1": "You let hands go by that want a bet.", "first-check-1": "Checking more keeps your checks from being weak.",
  "first-raise1": "Before a bet, name a worse hand that calls or a better one that folds.", "first-raise-1": "Look for value bets and draws you are checking.",
};
/** How often each action was taken, as bars, with a mark where the solver is. rows: of compare() in leaks.js */
export const actBars = (rows, word) => rows.map((r) => h("div.tendrow", h("span", word(r.kind)),
  h("span.track", { "aria-hidden": "true" }, h("i", { style: { width: pct(r.you, 1), background: COLOR[r.kind] } }), h("u", { style: { left: pct(r.solver, 1) } })),
  h("span.num", h("b", pct(r.you)), h("small.soft", ` solver ${pct(r.solver)}`))));
/** list: skills.habits() */
export function habitsView(list, start) {
  if (!list.length) return false;
  let s = list.some((x) => x.street === start) ? start : (list.find((x) => x.street && (x.facing?.off || x.first?.off)) || list.find((x) => x.street) || list[0]).street;
  const out = h("div.habits");
  const half = (x, title, place) => {
    if (!x) return false;
    const word = (k) => (place === "first" && k === "raise" && s ? "Bet" : WORD[k]);
    const row = x.rows.find((r) => r.kind === x.off);
    const more = x.dir > 0;
    const verb = x.off && word(x.off).toLowerCase();
    return h("div.tend", h("h3", title),
      !x.enough ? h("p", h("b", "Not enough spots yet. "), `${x.n} of the 25 it takes to compare.`)
        : [h("p", x.off ? [h("b", `You ${verb} ${more ? "more" : "less"} than the solver: ${Math.round(row.you * 100)} times in 100, and it does ${Math.round(row.solver * 100)}. `), FIX[`${place}-${x.off}${x.dir}`]] : [h("b", "Close to the solver. "), "What is left is within chance."]),
          actBars(x.rows, word),
          h("p.soft", h("small", `${count(x.n, "spot")}, the solver measured on the very same ones.`))]);
  };
  const draw = () => {
    const x = list.find((y) => y.street === s);
    fill(out, half(x.facing, s ? "Facing a bet" : "Facing the blind or a raise", "face"), half(x.first, s ? "When nobody has bet" : "With the option to check", "first"));
  };
  const tabs = h("div.seg", { role: "group", "aria-label": "Street" }, [1, 2, 3, 0].filter((k) => list.some((x) => x.street === k)).map((k) => h("button", { type: "button", "aria-pressed": String(k === s), onclick: (e) => {
    s = k;
    [...tabs.children].forEach((b) => b.setAttribute("aria-pressed", String(b === e.currentTarget)));
    draw();
  } }, STREETS[k])));
  draw();
  return h("section", h("h2", "You and the solver"), h("p.soft", "The bar is how often you do it. The line is how often the solver does with the same hands."), tabs, out);
}

/* ---------- hands to look at again ---------- */

const PLACE = [["", "All streets"], [1, "Flop"], [2, "Turn"], [3, "River"], [0, "Preflop"]];
/**
 * all: flattened answers; act: {ask(m), again(m), done: Set, finish(m)}; state is kept by the caller so a redraw does not lose it.
 */
export function reviewView(all, act, state) {
  const box = h("section.pg-miss", { id: "review" });
  const pick = (key, label, opts) => {
    const el = h("select", { "aria-label": label, onchange: () => ((state[key] = el.value === "" ? undefined : /^\d+$/.test(el.value) ? +el.value : el.value), (state.more = 0), draw()) }, opts.map(([v, t]) => h("option", { value: String(v), ...(String(state[key] ?? "") === String(v) && { selected: "selected" }) }, t)));
    return el;
  };
  function draw(focus) {
    const { open, more = 0, situation: only, ...f } = state;
    let list = reviewList(all, { ...f, hide: act.done });
    if (only) list = list.filter((m) => situation(m).id === only.id);
    const max = (innerWidth > 760 ? 8 : 5) + more;
    const mixed = Object.keys(f).some((k) => f[k] !== undefined && k !== "order") || only;
    fill(box, h("h2", "Hands worth another look"), h("p.soft", state.star ? "The ones you starred." : "Costliest first. Close decisions are not here: they were not mistakes."),
      h("div.pg-filters", pick("street", "Street", PLACE.filter(([v]) => v === "" || v === state.street || all.some((m) => m.s === v))), pick("act", "What you did", [["", "Any choice"], ["fold", "You folded"], ["call", "You called"], ["raise", "You bet or raised"], ["check", "You checked"]]),
        pick("pot", "Kind of pot", [["", "Any pot"], ["raised", "Raised pots"], ["3bet", "3-bet pots"], ["4bet", "4-bet pots"], ["limped", "Limped pots"], ["multi", "Three or more"]]),
        pick("days", "When", [["", "Any time"], [7, "Last 7 days"], [30, "Last 30 days"]]), pick("order", "Order", [["cost", "Costliest first"], ["new", "Newest first"]]),
        all.some((x) => x.star) && h("button.chip-btn", { type: "button", "aria-pressed": String(!!state.star), onclick: () => ((state.star = state.star ? undefined : true), draw()) }, "Starred")),
      only && h("p.pg-only", `Only ${only.name[0].toLowerCase() + only.name.slice(1)}. `, h("button.btn.small.quiet", { type: "button", onclick: () => ((state.situation = null), draw()) }, "Show all")),
      list.length ? h("ul.miss", list.slice(0, max).map(row)) : h("p.pg-none", mixed ? "No missed hands match. Try fewer filters." : "Nothing to review. New mistakes will show up here."),
      list.length > max && h("button.btn", { type: "button", onclick: () => ((state.more = more + 12), draw()) }, `Show more of ${list.length}`));
    if (focus) box.querySelector(focus)?.focus({ preventScroll: true });
  }
  function row(m) {
    const id = keyOf(m) + m.k;
    const best = m.f.indexOf(Math.max(...m.f));
    const pot = m.s ? m.pot : undefined;
    const low = (i) => toDo(unit().act(m.x[i], { pot }));
    const on = state.open === id;
    const loss = lossOf(m);
    return h("li", { class: on ? "open" : "" }, h("button.missrow", { type: "button", "aria-expanded": String(on), onclick: () => ((state.open = on ? null : id), draw(on ? ".missrow" : ".open .missrow")) },
      m.c?.length === 2 && cardRow(m.c, { small: true }),
      h("span.grow", h("b", m.n || "A hand"), h("small.soft", `${wrongSize(storedAs(m)) ? "Wrong size. " : ""}You chose to ${low(m.a)}, the solver would ${low(best)}`)),
      h("span.misscost", h("b", { class: m.score < 100 ? "bad" : "" }, loss ? unit().say(loss) : labelOf(storedAs(m))), h("small.soft", ago(m.t)))),
    on && h("div.missmore",
      m.b?.length > 0 && h("div.wrap", h("span.soft", "Board"), cardRow(m.b, { small: true })),
      mixBars(m.x, inWords(m, m.f.map((x) => x / 100)), { ev: m.e, pot, chosen: m.a, own: unit() }),
      h("p.soft", h("small", `${m.p ? `You were in ${m.p}. ` : ""}Your choice is highlighted.`)),
      h("div.wrap", !/^play/.test(m.k) && h("button.btn.small.main", { type: "button", onclick: () => act.again(m) }, "Play it again"), // hands of the Play table cannot be dealt again
        h("button.btn.small", { type: "button", onclick: (e) => { const b = e.currentTarget; b.disabled = true; act.ask(m).finally(() => (b.disabled = false)); } }, "Ask about this hand"),
        h("button.btn.small.quiet", { type: "button", onclick: () => (act.finish(m), (state.open = null), draw()) }, icon("check"), "Done with it"))));
  }
  draw();
  return box;
}

/* ---------- the week and the goal ---------- */

// Kept while the page redraws itself.
let planOpen = false;
let pressed = null;

const DAY = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
/**
 * days: activity().days; plan {days, hands}; goal null or {name, p: focusProgress(), now: is it this week's plan, shut: has practice no such spots for now}; act: {plan(k, v), practise(), clear()}
 * Counts what was done and never what was missed.
 */
export function weekView(days, dayOf, plan, goal, act) {
  const w = week(days, dayOf);
  const el = h("div.wk");
  const step = (label, v, lo, hi, by, set) => h("div.wk-step", h("span", label), h("button.btn", { type: "button", "aria-label": `Fewer ${label.toLowerCase()}`, disabled: v <= lo, onclick: (e) => (pressed = e.currentTarget.ariaLabel, set(Math.max(lo, v - by))) }, "\u2212"), h("b.num", String(v)), h("button.btn", { type: "button", "aria-label": `More ${label.toLowerCase()}`, disabled: v >= hi, onclick: (e) => (pressed = e.currentTarget.ariaLabel, set(Math.min(hi, v + by))) }, "+"));
  const draw = () => {
    const met = w.played >= plan.days;
    const p = goal?.p;
    fill(el, h("div.wk-top", h("h3", "Days played"), h("button.btn.small.quiet", { type: "button", "aria-expanded": String(planOpen), onclick: () => ((planOpen = !planOpen), draw()) }, planOpen ? "Done" : "Change")),
      h("ol.wk-days", w.days.map((d, i) => h("li", { class: `${d.n ? "on" : ""} ${d.today ? "today" : ""} ${d.ahead ? "ahead" : ""}`, "aria-label": `${DAY[i]}: ${count(d.n, "spot")}${d.today ? ", today" : ""}` }, h("i", { "aria-hidden": "true" }, d.n ? String(d.n) : ""), h("small", { "aria-hidden": "true" }, DAY[i])))),
      h("p", met ? `${count(w.played, "day")} played, your aim for this week is met. Rest counts too.` : w.played ? `${count(w.played, "day")} played of the ${plan.days} you aim for.` : `Your aim is ${count(plan.days, "day")} a week, about ${plan.hands} spots each. Any day is fine.`),
      planOpen && h("div.wk-plan", step("Days a week", plan.days, 1, 7, 1, (v) => act.plan("weekDays", v)), step("Spots a day", plan.hands, 5, 300, 5, (v) => act.plan("dailyGoal", v))),
      goal && h("div.wk-goal", h("b", `${goal.now === false ? "Your goal, for another week" : "Your goal, and this week's work"}: ${goal.name[0].toLowerCase() + goal.name.slice(1)}`),
        h("p.soft", goal.shut ? "We deal none of these spots for now, since our grades there did not pass our check. Your goal can wait here, or you drop it." : p.n < MIN_SKILL ? `${count(p.n, "spot")} since you chose it. After ${MIN_SKILL} you will see how it is going.`
          : `${per(p.per100)} ${p.unit === "hands" ? "of 100 off the solver's play" : "bb per 100"} over ${count(p.n, "spot")} since you chose it, ${per(p.before)} before.${p.better ? " Good enough to pick the next one." : p.sure === "early" ? " Still an early sign." : ""}`),
        h("div.wrap", !goal.shut && h("button.btn.small", { type: "button", onclick: act.practise }, "Practise it"), h("button.btn.small.quiet", { type: "button", onclick: act.clear }, p.better ? "Finish this goal" : "Drop it"))));
  };
  draw();
  // The page is drawn anew when a setting changes, so the finger stays on the button it was on.
  if (pressed) setTimeout(() => (el.querySelector(`[aria-label="${pressed}"]`)?.focus(), (pressed = null)));
  return el;
}
