// The pages of "My playbook" (playbook.js): the look-up, one plan with its check, and the form. The look-up and the form also open as a page over
// the page, from Home and from Practice, so that nothing is left behind: openBook(), openForm().
import { h, fill, ago, toast } from "./util.js";
import { SCREENS, go, icon } from "./app.js";
import * as store from "./store.js";
import { SEATS, isAggro, order } from "./model.js";
import { cardRow } from "./table.js";
import { parse } from "./cards.js";
import { covered, sheet } from "./sheet.js";
import { pages } from "./pages.js";
import { settings } from "./settings.js";
import { unit } from "./setup.js";
import { MEANS } from "./seat-names.js";
import { DOES, FLOP, POTS, TURN, blank, checkOf, doing, dropPlan, dropRule, handsOn, keepCheck, lookUp, planOf, planSay, plans, rules, savePlan, seatNo, uidOf, whereSay } from "./playbook.js";

export const BOOK = "M6.5 3.5H18a1 1 0 011 1v15a1 1 0 01-1 1H6.5A1.5 1.5 0 015 19V5a1.5 1.5 0 011.5-1.5zM5 17.5h14M9 8h6M9 11.5h4";
const BACK = "M15 5l-7 7 7 7";
/** The page may not list these styles yet. */
export function styles() {
  if (document.querySelector('link[href$="css/playbook.css"]')) return null;
  return new Promise((done) => document.head.append(h("link", { rel: "stylesheet", href: new URL("../css/playbook.css", import.meta.url).href, onload: done, onerror: done })));
}
const checker = () => import("./playbook-check.js");
const seatsNow = () => Math.max(6, settings().seats || 6);
const btn = (cls, text, onclick, more = {}) => h("button.btn" + cls, { type: "button", onclick, ...more }, text);

/** Buttons of which one or none is pressed. */
function choice(label, opts, value, onPick, { must, cls = "" } = {}) {
  const el = h("div.pb-chips" + cls, { role: "group", "aria-label": label });
  opts.forEach(([v, t, , say]) => el.append(h("button.chip-btn", { type: "button", "aria-pressed": String(v === value), "aria-label": say, onclick: (e) => {
    const on = e.currentTarget.getAttribute("aria-pressed") === "true";
    if (on && must) return;
    [...el.children].forEach((b) => b.setAttribute("aria-pressed", String(!on && b === e.currentTarget)));
    onPick(on ? undefined : v);
  } }, t)));
  return el;
}
const seatOpts = (n) => order(n).map((i) => [SEATS[n][i], SEATS[n][i], , `${SEATS[n][i]}, ${MEANS[SEATS[n][i]]}`]);

/** One short word on what is known about a plan. */
function mark(p) {
  const c = checkOf(p);
  if (!c) return p.players > 2 || p.pot !== "raised" ? ["soft", "Can't be checked"] : ["soft", "Not checked"];
  return { holds: ["ok", "Holds"], cheap: ["ok", "Cheap shortcut"], mostly: ["warn", "Mostly right"], loses: ["bad", "Loses money"], few: ["soft", "Too little to say"], unsure: ["soft", "Not sure yet"] }[c.how] || ["soft", "Not checked"];
}
const card = (p, open) => {
  const [tone, word] = mark(p);
  return h("li", h("button.pb-card", { type: "button", onclick: () => open(p) }, h("span.pb-where", p.name ? `${p.name}: ${whereSay(p).join(", ")}` : whereSay(p).join(", ")), h("b", planSay(p)), h("span.pb-mark", { class: tone }, word), p.note && h("span.pb-note", h("i", "Your note: "), p.note)));
};

/* ---------- looking one up ---------- */

let last = { flop: {} }; // what was looked up before, for this visit
/** Seat and flop in a tap each, and the plans for them underneath, in full: nothing has to be opened to be read. o: {open(plan), make(start), seat} */
export function lookup(o) {
  const n = seatsNow();
  if (last.n !== n) last = { n, flop: {} };
  if (o.at) last = { n, seat: SEATS[n].find((s) => seatNo(s, n) === seatNo(o.at.hero, o.at.seats)), flop: { high: o.at.flop?.high, shape: o.at.flop?.shape } };
  const list = h("div.pb-found");
  const draw = () => {
    const every = plans();
    const hits = lookUp({ seat: last.seat, n, flop: last.flop }, every);
    const asked = last.seat || Object.values(last.flop).some(Boolean);
    const start = () => o.make({ ...blank(n), ...(last.seat && { hero: last.seat }), ...(asked && { flop: { ...last.flop } }) });
    fill(list, hits.length ? h("ul.pb-list", hits.map((p) => card(p, o.open)))
      : h("div.pb-none", h("p", every.length ? "No plan for that yet." : "Nothing in here yet. A plan is one sentence for one kind of spot, such as: bet small on dry ace-high flops.")),
      btn(hits.length ? "" : ".main", asked && !hits.length ? "Make a plan for this" : "Make a plan", start));
  };
  // What the tutor's questions left behind.
  const kept = h("div");
  const drawRules = () => {
    const l = rules();
    fill(kept, l.length > 0 && h("section.pb-rules", h("h3", "To remember"), h("ul", l.map((r) => h("li", h("div", h("p", r.text), r.from && h("small.soft", `From a question of the tutor's: ${r.from}`)), h("button.btn.small.quiet", { type: "button", "aria-label": `Delete: ${r.text}`, onclick: () => (dropRule(r.id), drawRules()) }, "Delete"))))));
  };
  drawRules();
  draw();
  const el = h("div.pb-look",
    h("div", h("h3", "Your seat"), choice("Your seat", seatOpts(n), last.seat, (v) => ((last.seat = v), draw()), { cls: ".four" })),
    h("div", h("h3", "The flop"), choice("Highest card", FLOP.high, last.flop.high, (v) => ((last.flop.high = v), draw()), { cls: ".three" }), choice("Kind of flop", FLOP.shape, last.flop.shape, (v) => ((last.flop.shape = v), draw()), { cls: ".three" })),
    h("section", { "aria-label": "Your plans", "aria-live": "polite" }, list), kept);
  el.again = () => (draw(), drawRules());
  return el;
}
/** The look-up over the page. `at`: a spot to begin with. */
export async function openBook({ at, note } = {}) {
  await styles();
  if (covered()) return;
  const box = sheet("My playbook", h("div.hb-body.pb", lookup({ at, open: (p) => (box.close(true), go("playbook", { plan: uidOf(p) })), make: (s) => (box.close(), openForm(s)) }), h("p.soft.pb-fine", note || "For studying and between sessions. Card rooms have their own rules about phones at the table.")));
  box.el.firstChild.classList.add("pb-sheet");
}
/** The form over the page. done(uid) after it was kept. */
export async function openForm(start, done) {
  await styles();
  if (covered()) return;
  const f = form(start, (u) => (box.close(), done ? done(u) : toast("Kept in your playbook")), () => box.close());
  const box = sheet(start.id ? "Change the plan" : "New plan", [f.said, h("div.hb-body.pb", f.el), f.foot]);
  box.el.firstChild.classList.add("pb-sheet");
}

/* ---------- making one ---------- */

/** {said, el, foot}: the plan as a sentence, which stands still over the rest, the form, and its buttons. The spot is folded away when it was filled in from a hand. */
export function form(start, onDone, onCancel) {
  const p = { ...structuredClone(start), does: { ...start.does }, flop: { ...start.flop } };
  const n = p.seats;
  const filled = !!start.hero && !!start.role;
  const said = h("div.pb-said", { "aria-live": "polite" });
  const what = h("div.pb-does");
  const where = h("div.pb-spot");
  const err = h("p.bad", { role: "alert" });
  const say = () => {
    err.textContent = "";
    fill(said, h("span.pb-where", whereSay(p).join(", ")), h("b", planSay(p)));
  };
  const row = (t, el, words) => h("div.pb-row", h("h3", t, words && h("small", words)), el);
  /** Every hand at once, or one kind at a time. */
  function drawWhat() {
    for (const k of Object.keys(p.does)) if (!DOES[p.facing].some((x) => x[0] === p.does[k]) || !handsOn(p.street).some((x) => x[0] === k)) delete p.does[k];
    const kinds = handsOn(p.street);
    const l = [...new Set(kinds.map(([k]) => p.does[k]))];
    const set = (list, v) => {
      for (const [k] of list) v ? (p.does[k] = v) : delete p.does[k];
      drawWhat();
    };
    // Drawn again after each tap, and the focus stays where it was.
    const at = [...what.querySelectorAll("button")].indexOf(document.activeElement);
    fill(what, row("With every hand", choice("With every hand", DOES[p.facing], l.length === 1 ? l[0] : undefined, (v) => set(kinds, v))),
      h("p.soft.pb-or", "Or change it for one kind of hand. A row left empty means the plan says nothing about it."),
      kinds.map((k) => row(k[1], choice(k[1], DOES[p.facing], p.does[k[0]], (v) => set([k], v)), k[4])));
    if (at >= 0) what.querySelectorAll("button")[at]?.focus({ preventScroll: true });
    say();
  }
  const set = (k, again) => (v) => {
    v === undefined ? delete p[k] : (p[k] = v);
    if (p.players > 2) delete p.foe;
    if (p.street === "flop") delete p.turn;
    if (p.street === "flop" || p.facing !== "check") delete p.before;
    again ? (drawWhere(), drawWhat()) : say();
  };
  const flop = (k) => (v) => ((p.flop[k] = v), say());
  function drawWhere() {
    const at = [...where.querySelectorAll("button")].indexOf(document.activeElement);
    fill(where,
      row("Street", choice("Street", [["flop", "Flop"], ["turn", "Turn"], ["river", "River"]], p.street, set("street", true), { must: true })),
      row("You face", choice("You face", [["check", "No bet yet"], ["bet", "A bet"], ["raise", "A raise"]], p.facing, set("facing", true), { must: true })),
      row("Your seat", choice("Your seat", seatOpts(n), p.hero, set("hero"), { cls: ".four" }), "Leave a row empty for any"),
      row("Players", choice("Players", [[2, "Two"], [3, "Three or more"]], p.players, set("players", true), { must: true })),
      p.players < 3 && row("Against", choice("Against", seatOpts(n), p.foe, set("foe"), { cls: ".four" })),
      row("Before the flop", choice("Before the flop", [["raiser", "You raised"], ["caller", "You called"]], p.role, set("role"))),
      row("Position", choice("Position", [["ip", "You act last"], ["oop", "You act first"]], p.side, set("side"))),
      row("Pot", choice("Pot", POTS, p.pot, set("pot"), { must: true })),
      row("Flop", Object.entries(FLOP).map(([k, l]) => choice({ high: "Highest card", suits: "Suits", shape: "Kind of flop" }[k], l, p.flop[k], flop(k), { cls: ".three" }))),
      p.street !== "flop" && row("Turn card", choice("Turn card", TURN, p.turn, set("turn"))),
      p.street !== "flop" && p.facing === "check" && row("The street before", choice("The street before", [["bet", "You bet"], ["checked", "Nobody bet"]], p.before, set("before"))));
    if (at >= 0) where.querySelectorAll("button")[at]?.focus({ preventScroll: true });
  }
  drawWhere();
  drawWhat();
  const note = h("textarea", { rows: "2", maxlength: "400", placeholder: "Weak players call too much here, so I bet bigger with good hands." });
  note.value = p.note || "";
  const keep = () => {
    if (!Object.keys(p.does).length) return void ((err.textContent = "Say what you do: pick at least one play."), what.scrollIntoView({ block: "center" }));
    if (p.hero && p.hero === p.foe) return void (err.textContent = "You and your opponent cannot sit in the same seat.");
    onDone(savePlan({ ...p, note: note.value }));
  };
  return {
    said,
    el: h("div.pb-form",
      filled ? [h("section", h("h2", "What you do"), what), h("details.pb-more", h("summary", h("b", "Change the spot"), h("small", "Any row can be left empty, so that the plan covers more")), where)] : [h("section", h("h2", "The spot"), where), h("section", h("h2", "What you do"), what)],
      h("section", h("h2", "Your own note"), h("label.pb-own", h("span.soft", "For what you think of the players you meet. The solver does not check it."), note))),
    foot: h("div.hb-foot.pb-foot", err, btn(".quiet", "Cancel", onCancel), btn(".main", "Keep it", keep)),
  };
}

/* ---------- one plan ---------- */

const word = (acts, i, pot) => unit().act(acts[i], { pot }).toLowerCase();
/** Draws a plan, returns what stops its check. */
function onePlan(el, u, { back, edit, close }) {
  let stop = null;
  let gone = false;
  const out = h("section.pb-check", { "aria-live": "polite" });
  const p = planOf(u);
  if (!p) return fill(el, back, h("div.load", h("h2", "This plan is not there any more"))), () => {};
  const money = (x) => (unit().money && x >= 0.005 ? unit().say(x) : `${x < 0.095 ? x.toFixed(2) : x.toFixed(1)} bb`);
  let pool = null; // how many stored flops fit, once that is known
  const run = (m, flops) => btn(checkOf(planOf(u)) ? "" : ".main", flops > m.FLOPS ? `Check on ${flops} flops` : checkOf(planOf(u)) ? "Check again" : "Check my plan", () => check(m, flops));
  async function draw() {
    const m = await checker();
    if (gone) return;
    const now = planOf(u);
    if (!now) return;
    const c = checkOf(now);
    const no = m.cannot(now);
    if (no) return void fill(out, h("h2", "Does it hold?"), h("p", no), h("p.soft", "It stays in your playbook as your own rule. Nobody has shown that it is right."));
    if (!pool && !c) fill(out, h("h2", "Does it hold?"), h("p.soft", { role: "status" }, "Looking for solved flops that fit"));
    pool ||= (await m.flopsFor(now)).n;
    if (gone) return;
    const few = m.tooFew(pool);
    if (few && !c) return void fill(out, h("h2", "Does it hold?"), h("p", few), h("p.soft", "It stays in your playbook as your own rule. Nobody has shown that it is right."), h("p.soft", "A plan for more kinds of flop, say with any suits, fits more of them."));
    const v = m.verdict(now, c, money);
    const plain = (acts, i, pot) => (c.coarse && isAggro(acts[i]) ? (now.facing === "check" ? "bet" : "raise") : word(acts, i, pot));
    fill(out, h("h2", "Does it hold?"), h("p.pb-head", { class: v.tone }, v.head), v.lines.map((t, i) => h("p", { class: i ? "soft" : "" }, t)),
      c?.by.length > 1 && h("table.pb-by", h("caption.sr", "How the plan does with each kind of hand"), h("thead", h("tr", h("th", { scope: "col" }, "With"), h("th", { scope: "col" }, "You"), h("th", { scope: "col" }, "Right"))),
        h("tbody", c.by.map((x) => h("tr", { class: c.how === "unsure" || x.unsure > 0.65 ? "" : x.better || x.right < 0.7 ? "off" : "" }, h("th", { scope: "row" }, handsOn(now.street).find((k) => k[0] === x.h)?.[1]), h("td", doing(now, x.act)), h("td.num", x.unsure > 0.65 ? "can't say" : m.outOf(x.right), c.how !== "unsure" && x.better && h("small", `better: ${doing(now, x.better)}`)))))),
      c?.show.length > 0 && c.how !== "few" && [h("h3", "Where it cost most"), h("ul.pb-show", c.show.map((x) => h("li", h("button", { type: "button", "aria-label": "Play this hand", onclick: () => go("practice", { spot: m.asSpot(now, x) }) }, h("span.pb-cards", cardRow(x.c, { small: true }), h("i", "on"), cardRow(x.b, { small: true })), h("span.soft", `Your plan: ${plain(m.actsOf(x), x.a, x.pot)}. Solver: ${plain(m.actsOf(x), x.to, x.pot)}.`)))))],
      !few && h("div.wrap", run(m, m.FLOPS), c && c.flops.length < Math.min(pool, m.MOST) && run(m, Math.min(pool, m.MOST))),
      h("p.soft.pb-fine", c ? `Checked ${ago(c.t)} on ${c.flops.length} flops, picked at random among the solved ones that fit. Two good players, 100 bb each.` : `${pool} solved flops fit this plan. The app takes ${pool > m.FLOPS ? m.FLOPS : "all"} of them, plays every hand your way, and grades each.${now.street === "flop" ? "" : " Later streets are solved on this device, which can take many minutes on a phone. You can stop at any time and keep what it has found."}`));
  }
  async function check(m, flops) {
    const mine = planOf(u);
    stop = new AbortController();
    const line = h("p", { role: "status" }, "Dealing the first flop");
    const bar = h("i");
    fill(out, h("h2", "Checking your plan"), line, h("div.bar.pb-bar", bar), h("div.wrap", btn("", "Stop here", () => stop.abort())));
    try {
      const c = await m.checkPlan(mine, { flops, signal: stop.signal, onStep: ({ done, of, sum }) => {
        bar.style.width = `${Math.round(100 * (done + 0.15) / of)}%`;
        line.textContent = sum && sum.how !== "few" ? `Flop ${done + 1} of ${of}. So far right in ${m.outOf(sum.right)} hands.` : `Flop ${done + 1} of ${of}`;
      } });
      if (gone) return;
      keepCheck(u, c);
    } catch (e) {
      if (gone) return;
      if (!stop.signal.aborted) toast(e.message);
    }
    stop = null;
    if (!gone) draw();
  }
  const del = btn(".quiet.small", "Delete this plan", () => {
    if (!del.dataset.sure) return void ((del.dataset.sure = "1"), (del.textContent = "Tap again to delete it"));
    dropPlan(u);
    toast("Plan deleted");
    close();
  });
  const drill = h("div.pb-drill");
  fill(el, back,
    h("header.pb-top", h("p.pb-where", whereSay(p).join(", ")), h("h1", planSay(p)), p.note && h("p.pb-own-note", h("b", "Your own note, not checked by the solver"), p.note)),
    h("div.pb-do", drill, btn("", "Change it", () => edit(p)), btn("", "Ask the tutor", () => Promise.all([import("./tutor.js"), checker()]).then(([m, c]) => m.openTutor({ kind: "topic", title: "My plan", opener: "Is this plan any good?", facts: [`The player asks about a plan of their own. ${c.planFacts(planOf(u) || p)}`] })).catch(() => toast("That could not be loaded. Check the connection.")))),
    out, h("div", del));
  import("./drills.js").then(async (m) => {
    await m.flopsIn;
    if (gone) return;
    const d = m.drill("book-" + u);
    fill(drill, !d?.available ? h("p.soft", "There is nothing to deal for this one.") : btn(".main", "Drill my plan", () => go("practice", { drill: "book-" + u })));
  }).catch(() => {});
  draw().catch(() => fill(out, h("p", "The check could not be loaded. Look at your connection and try again.")));
  return () => ((gone = true), stop?.abort());
}

/* ---------- the screen ---------- */

/** go("playbook", {plan: uid} | {make: a plan to begin with} | {seat, flop} | {}). */
export async function show(el, opt = {}) {
  await styles();
  el.classList.add("pb");
  let leave = null;
  const pg = pages("playbook", (id) => draw(id));
  const back = () => btn(".quiet.small.back", [icon(BACK), "My playbook"], () => pg.close());
  function draw(id) {
    leave?.();
    leave = null;
    if (id) return void (leave = onePlan(el, id, { back: back(), edit: (p) => openForm(p, () => draw(id)), close: () => pg.close() }));
    const look = lookup({ open: (p) => pg.open(uidOf(p)), make: (s) => openForm(s, (u) => pg.open(u)) });
    fill(el, h("div.head", h("div", h("h1", "My playbook"), h("p.soft", "Your own plans, one sentence each. The solver tells you which ones hold."))), look);
    const off = store.watch(() => covered() || look.again());
    leave = off;
  }
  if (opt.plan) pg.open(opt.plan);
  else draw(pg.now());
  if (opt.make) openForm(opt.make, (u) => pg.open(u));
  return () => {
    leave?.();
    pg.stop();
  };
}
