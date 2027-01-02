// The list on My hands: finding hands again, in an order of choice, with the player's own tags. What fits is decided in hand-filter.js.
// Until somebody asks for it, answers from practice are left out: this page is about the hands the player brought.
import { dealsAgain } from "./guessed-answers.js";
import { h, fill, add, ago, day, signed, toast } from "./util.js";
import { go, icon } from "./app.js";
import * as store from "./store.js";
import { STREETS, toDo } from "./model.js";
import { cardRow } from "./table.js";
import { mixBars } from "./grid.js";
import { inWords } from "./close-opens.js";
import { settings } from "./settings.js";
import { sheet } from "./sheet.js";
import { fromHistory } from "./hand.js";
import { flatten } from "./leaks.js";
import { noTurn, shutTurn } from "./multiway-lib.js";
import { drillFor } from "./learn.js";
import { spotName } from "./hhparse.js";
import { unit } from "./setup.js";
import { held } from "./notes.js";
import { grades, later, mine, rankOf, solvable } from "./own-hands.js";
import { openPlayed } from "./tutor-played.js";
import { PARTS, SORTS, SUGGESTED, TAGS_MOST, TAG_MOST, TIMES, WRONG, drillsFor, drillsOf, entryOf, find, fits, flip, handsIn, isEmpty, judged as judgedOne, needsGrades, practisedOf, said, sameTag, tidyTag, verdictOf, without } from "./hand-filter.js";
import { allTags, setTags, tagsOf, usedTags } from "./hand-tags.js";

const PAGE = () => (innerWidth < 760 ? 15 : 40); // how many are shown at once: a phone has other things below them
const FUNNEL = "M4 6h16M7 12h10M10 18h4";
const DOTS = "M6 12h.01M12 12h.01M18 12h.01";
const CLOSE = "M7 7l10 10M17 7L7 17";
const has = (l) => l?.length > 0;
const hands = (n) => `${n.toLocaleString("en")} ${n === 1 ? "hand" : "hands"}`;
const ORDERED = { new: "newest first", old: "oldest first", cost: "costliest mistake first", pot: "biggest pot first", lost: "most money lost first" };
/** What was asked for last. It stays while the app is open, so that the way back from a hand leads to the same list. */
const view = { f: {}, sort: "new", shown: PAGE() };
export const resetList = () => Object.assign(view, { f: {}, sort: "new", shown: PAGE() });

/* ---------- tags ---------- */

/** The tags of one hand, to tap on and off, and a field for one's own. changed(tags) after each. */
export function tagEditor(key, changed = () => {}) {
  let on = tagsOf(key);
  const chips = h("div.wrap", { role: "group", "aria-label": "Tags" });
  const box = h("input", { type: "text", maxlength: String(TAG_MOST), placeholder: "Your own tag", "aria-label": "Your own tag", autocomplete: "off", enterkeyhint: "done" });
  let offer = null; // stays in its order while tapped
  const keep = (l) => {
    if (l.length > TAGS_MOST) return void toast(`Up to ${TAGS_MOST} tags on a hand.`);
    on = setTags(key, l);
    draw();
    changed(on);
  };
  function draw(focus = chips.contains(document.activeElement) ? [...chips.children].indexOf(document.activeElement) : -1) {
    offer ??= [...usedTags(), ...SUGGESTED].filter((t, i, l) => l.findIndex((y) => sameTag(y, t)) === i).slice(0, 10);
    offer.push(...on.filter((t) => !offer.some((y) => sameTag(y, t))));
    fill(chips, offer.map((t) => {
      const has = on.some((y) => sameTag(y, t));
      return h("button.chip-btn", { type: "button", "aria-pressed": String(has), onclick: () => keep(has ? on.filter((y) => !sameTag(y, t)) : [...on, t]) }, t);
    }));
    chips.children[focus]?.focus({ preventScroll: true });
  }
  draw(-1);
  const form = h("form.hf-own", { onsubmit: (e) => {
    e.preventDefault();
    const t = tidyTag(box.value);
    if (!t) return;
    box.value = "";
    if (!on.some((y) => sameTag(y, t))) keep([...on, t]);
  } }, box, h("button.btn", { type: "submit" }, "Add"));
  return h("div.hf-tags", chips, form);
}

/* ---------- the filter, a page over the page ---------- */

/** f: the filter to start with; count(f) how many hands fit, or null while nobody knows; done(f) with the new one. */
function openFilter(f, count, done) {
  const body = h("div.hb-body.hf-body");
  const show = h("button.btn.main", { type: "button", onclick: () => page.close() });
  const clear = h("button.btn.quiet", { type: "button", onclick: () => ((f = {}), draw(), tell()) }, "Clear all");
  const tell = () => {
    const n = count(f);
    clear.disabled = isEmpty(f);
    show.textContent = n === null ? "Show the hands" : n ? `Show ${hands(n)}` : "No hand fits";
  };
  const chips = (k, options) => h("div.wrap", { role: "group", "aria-label": k.name }, options.map(([v, t]) => h("button.chip-btn", { type: "button", "aria-pressed": String(!!f[k.k]?.includes(v)), onclick: (e) => {
    f = flip(f, k.k, v);
    e.currentTarget.setAttribute("aria-pressed", String(!!f[k.k]?.includes(v)));
    tell();
  } }, t)));
  const part = (name, ...kids) => h("section.hf-part", h("h3", name), kids);
  const of = (id) => ((p) => part(p.name, chips(p, p.options)))(PARTS.find((p) => p.k === id));
  function draw() {
    const tags = usedTags();
    for (const t of f.tags || []) if (!tags.some((y) => sameTag(y, t))) tags.push(t);
    const wrong = h("p.bad.hf-err", { role: "status" });
    const typed = h("input", { type: "text", value: f.hands || "", placeholder: "AK, TT+, A5s-A2s", "aria-label": "Starting hand", autocomplete: "off", autocapitalize: "off", spellcheck: "false", oninput: () => {
      const t = typed.value.trim();
      const ok = !t || handsIn(t);
      wrong.textContent = ok ? "" : "Write hands like AK, AKs, 77 or TT+.";
      const { hands: old, ...rest } = f;
      f = t && ok ? { ...rest, hands: t } : rest;
      tell();
    } });
    const dates = ["after", "before"].map((k) => h("label.hb-field", h("span", k === "after" ? "From" : "Until"), h("input", { type: "date", value: f[k] || "", onchange: (e) => {
      const { [k]: old, days, ...rest } = f;
      f = e.target.value ? { ...rest, [k]: e.target.value } : rest;
      time.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", "false"));
      tell();
    } })));
    const time = h("div.wrap", { role: "group", "aria-label": "When" }, TIMES.map(([d, t]) => h("button.chip-btn", { type: "button", "aria-pressed": String(f.days === d), onclick: () => {
      const { days, after, before, ...rest } = f;
      f = days === d ? rest : { ...rest, days: d };
      dates.forEach((x) => (x.lastChild.value = ""));
      [...time.children].forEach((b, i) => b.setAttribute("aria-pressed", String(f.days === TIMES[i][0])));
      tell();
    } }, t)));
    fill(body, of("grade"), of("wrong"), of("seat"), of("did"), of("pot"), of("saw"), of("reached"), of("flop"),
      part("Starting hand", typed, wrong, chips(PARTS.find((p) => p.k === "kind"), PARTS.find((p) => p.k === "kind").options)),
      tags.length > 0 && part("Your tags", chips({ k: "tags", name: "Your tags" }, tags.map((t) => [t, t]))),
      part("When", time, h("div.hf-dates", dates)), of("from"), of("table"));
  }
  draw();
  const page = sheet("Find hands", [body, h("div.hb-foot.hf-foot", clear, show)], () => done(f));
  tell();
}

/* ---------- the list ---------- */

/**
 * kit: {open(key), badge, tiny, money, stakes, unitOf} from handhistory.js. changed(found, narrow) after every change of what is shown:
 * the hands ([x], those of the player's own) and whether that is a part of them. work(list): work out these hands after the flop.
 */
export function handList(all, { kit, changed = () => {}, work, back = null }) {
  const bar = h("section.hf", { "aria-label": "Find hands" });
  const sum = h("div.hh-sum", { role: "status" });
  const rows = h("ul.hands");
  const more = h("div");
  const here = () => rows.isConnected;
  let tags = allTags();
  const own = all.map((x) => entryOf(x, tags.get(x.site + x.id)));
  let graded = 0; // hands whose grades are here
  let ready = !all.length;
  let picked = null; // a pattern whose hands are shown: {name, hands}
  let acts = null; // the row whose actions are open
  let turn = 0;
  let trained = null;
  const practised = () => (trained ??= flatten(store.all("sessions"), { all: true }).filter((m) => m.c?.length === 2).map((m) => ((e) => ({ ...e, tags: tags.get(e.key) || [] }))(practisedOf(m))));
  const entries = (f) => (f.from?.includes("practised") ? [...own, ...practised()] : own);
  const look = (f, sort) => (needsGrades(f, sort) && !ready ? null : find(entries(f), f, sort));

  const set = (more) => { Object.assign(view, more, { shown: PAGE() }); picked = null; acts = null; draw(); };
  const narrow = () => !!picked || !isEmpty(view.f) || view.sort !== "new";
  const filters = h("button.btn.hf-open", { type: "button", onclick: () => openFilter(view.f, (f) => look(f, view.sort)?.length ?? null, (f) => {
    if (JSON.stringify(f) === JSON.stringify(view.f)) return;
    set({ f });
    if (rows.getBoundingClientRect().top > innerHeight / 2) bar.scrollIntoView({ block: "start" }); // what was asked for is what is seen next
  }) });
  const quick = h("button.chip-btn", { type: "button", onclick: () => {
    const { grade, ...rest } = view.f;
    set({ f: quick.getAttribute("aria-pressed") === "true" ? rest : { ...rest, grade: WRONG } });
  } }, "Mistakes");
  const sort = h("select", { "aria-label": "Order", onchange: () => set({ sort: sort.value }) }, SORTS.map(([k, t]) => h("option", { value: k }, t)));
  const parts = h("div.wrap.hf-on");
  const line = h("p.hf-said", { role: "status" });
  const drill = h("span.link-slot");
  const note = h("div.hf-note", { hidden: true });
  fill(bar, h("div.hf-bar", filters, quick, sort), parts, h("div.hf-line", line, drill), note);

  function head(found) {
    const on = picked ? [] : said(view.f);
    fill(filters, icon(FUNNEL), "Filter", on.length > 0 && h("span.hf-n", { "aria-label": `, ${on.length} set` }, String(on.length)));
    quick.setAttribute("aria-pressed", String(!picked && WRONG.every((g) => view.f.grade?.includes(g))));
    sort.value = view.sort;
    parts.hidden = !on.length && !picked;
    fill(parts, picked && h("button.hf-part-on", { type: "button", "aria-label": `Remove: ${picked.name}`, onclick: () => set({}) }, picked.name, icon(CLOSE)),
      on.map((x) => h("button.hf-part-on", { type: "button", "aria-label": `Remove: ${x.text}`, onclick: () => (set({ f: without(view.f, x) }), filters.focus({ preventScroll: true })) }, x.text, icon(CLOSE))),
      (on.length > 1 || picked) && h("button.btn.quiet.small", { type: "button", onclick: () => (set({ f: {} }), filters.focus({ preventScroll: true })) }, "Clear"));
    const of = entries(view.f).length;
    line.hidden = !narrow();
    line.textContent = !found ? `Comparing with the solver: ${graded.toLocaleString("en")} of ${hands(all.length)}.` : `${found.length === of ? `All ${hands(of)}` : `${found.length.toLocaleString("en")} of ${hands(of)}`}, ${ORDERED[view.sort]}.${view.sort === "cost" && found.some((x) => x.hit && rankOf[x.hit.grade] > 0 && !(x.hit.loss > 0)) ? " Mistakes nobody has a price for come after those with one." : ""}${view.sort === "lost" ? " Money lost says little about how you played." : ""}`;
    fill(drill);
    const me = turn;
    if (narrow() && found?.length) drillFor(drillsFor(found).slice(0, 4)).then((k) => k && me === turn && fill(drill, h("button.btn", { type: "button", onclick: () => go("practice", { drill: k.id }) }, `Practise: ${k.name}`)));
    // A mistake after the flop is only known once the hand was worked out.
    const { grade, wrong, ...rest } = view.f;
    const asks = !picked && (wrong ? wrong.some((s) => s > 0) : grade?.some((g) => g !== "none"));
    const late = found && asks ? own.filter((e) => fits(e, rest) && solvable(e.x) && !later(e.x)?.over) : [];
    note.hidden = !late.length;
    fill(note, late.length > 0 && [h("p", `${late.length === 1 ? "One more hand" : `${hands(late.length)[0].toUpperCase() + hands(late.length).slice(1)} more`} could belong here, but ${late.length === 1 ? "has" : "have"} no answer after the flop yet.`), h("button.btn.small", { type: "button", onclick: () => (work(late.map((e) => ({ hand: fromHistory(e.x).hand, key: e.key }))), toast("Working in the background")) }, late.length === 1 ? "Work it out" : "Work them out")]);
  }

  function totals(found) {
    const real = found.filter((r) => r.e.from !== "bots"); // of those only the hands with a mistake are kept, so a sum of them would mislead
    const judged = real.filter((r) => r.e.list?.some(judgedOne));
    const off = judged.filter((r) => WRONG.includes(verdictOf(r.e.list)));
    const told = real.filter((r) => r.e.net !== null); // nobody can say who won when the other cards were not remembered
    const net = told.reduce((t, r) => t + r.e.net, 0);
    const big = (v, t, c = "") => h("div", h("dt", t), h("dd", { class: c }, v));
    fill(sum, !ready ? h("p.soft", "Comparing with the solver.") : found.length > 0 && h("dl.bignums", !narrow() && big(found.length.toLocaleString("en"), found.length === 1 ? "hand" : "hands"), told.length > 0 && big(signed(net, 1), told.length < real.length ? "bb where the result is known" : "bb overall", net > 0 ? "ok" : net < 0 ? "bad" : ""),
      !has(view.f.grade) && !has(view.f.wrong) && !picked && real.length > 0 && big(`${judged.length - off.length} of ${judged.length}`, judged.length === 1 ? "graded hand like the solver" : "graded hands like the solver")));
  }

  function draw() {
    turn++;
    const found = picked ? (ready ? picked.hands.flatMap((y) => own.filter((e) => e.key === y.key).map((e) => ({ e, hit: y.grade ? y : undefined }))) : null) : look(view.f, view.sort);
    head(found);
    totals(found || []);
    let last = null;
    const byDay = !picked && (view.sort === "new" || view.sort === "old");
    fill(rows, (found || []).slice(0, view.shown).map((r) => {
      const d = r.e.when ? day(r.e.when) : "No date";
      const top = byDay && d !== last && h("li.hh-day", h("h3", r.e.when ? new Date(r.e.when).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", ...(new Date(r.e.when).getFullYear() !== new Date().getFullYear() && { year: "numeric" }) }) : "No date"));
      last = d;
      return [top, row(r)];
    }), found && !found.length && h("li.hh-none", h("p", h("b", "No hand fits.")), h("p.soft", picked || isEmpty(view.f) ? "" : view.f.grade === WRONG || (said(view.f).length === 1 && view.f.grade) ? "No graded hand went that way." : "Take one of the filters away, or clear them.")));
    fill(more, found?.length > view.shown && h("button.btn", { type: "button", onclick: () => ((view.shown += PAGE()), draw()) }, `Show more of ${hands(found.length)}`));
    changed(found ? found.filter((r) => r.e.x).map((r) => r.e.x) : [], narrow());
  }

  const pills = (e) => e.tags.map((t) => h("span.hf-tag", t));
  /** One hand: a tap opens it; the dots beside it have the tutor, a drill and the tags. */
  function row(r) {
    const { e, hit } = r;
    const li = h("li.hf-row", { "data-key": e.key });
    const under = h("div.hf-under", { hidden: true });
    const sub = h("span.hh-sub");
    const w = unitFor(e);
    const words = () => fill(sub, (e.x ? e.x.board : e.m.b)?.length > 0 && kit.tiny(e.x ? e.x.board : e.m.b), h("span", e.x ? `${e.x.n === 2 ? "Heads-up" : e.x.n + " players"}, ${kit.stakes(e.x)}` : `${/^play/.test(e.m.k) ? "Play" : "Practice"}, ${ago(e.when)}`), pills(e));
    words();
    const wrong = hit && rankOf[hit.grade] > 0;
    const price = wrong && hit.loss >= 0.005 && h("span.soft.hf-cost", `costs ${w(hit.loss)}`);
    const at = e.x && mine(e.x)[0];
    const title = e.m ? e.m.n || "A hand" : at === undefined ? "No decision" : spotName(e.x, hit && !hit.street ? hit.at : at);
    const street = hit && (e.m || wrong || (e.x && solvable(e.x) && !later(e.x)?.over)) ? `${STREETS[hit.street]}: ` : "";
    const toggle = () => {
      const on = under.hidden;
      if (acts && acts !== close) acts();
      acts = on ? close : null;
      under.hidden = !on;
      dots.setAttribute("aria-expanded", String(on));
      if (e.m) front.setAttribute("aria-expanded", String(on));
      li.classList.toggle("open", on);
      if (on) fill(under, actions(r, () => ((e.tags = tagsOf(e.key)), words())));
    };
    const close = () => under.hidden || toggle();
    const front = h("button.hand-row", { type: "button", ...(e.m && { "aria-expanded": "false" }), onclick: () => (e.m ? toggle() : kit.open(e.key)) }, cardRow(e.x ? e.x.cards : e.m.c, { small: true }), h("span.grow", h("b", title), sub),
      h("span.hand-end", e.x && kit.money(e.x), hit ? kit.badge(hit, street) : e.list && (e.list.length || e.m || at !== undefined) ? h("span.soft", e.x && held(e.x) ? "After the session" : "Not graded") : null, price));
    const dots = h("button.hf-dots", { type: "button", "aria-expanded": "false", "aria-label": "Tutor, drill and tags", onclick: toggle }, icon(DOTS));
    add(li, [front, dots, under]);
    return li;
  }
  const unitFor = (e) => { const u = e.x ? kit.unitOf(e.x) : unit(); return (x) => (u.money ? u.say(x) : `${x.toFixed(2)} bb`); };

  function actions({ e, hit }, changedTags) {
    const slot = h("span.link-slot");
    drillFor(drillsOf(e, hit)).then((k) => k && fill(slot, h("button.btn", { type: "button", title: k.name, onclick: () => go("practice", { drill: k.id }) }, "Practise spots like it")));
    const told = e.x && fromHistory(e.x).hand;
    const { m } = e;
    const best = m && m.f.indexOf(Math.max(...m.f));
    const pot = m?.s ? m.pot : undefined;
    return [
      m && shutTurn(m) ? h("div.hf-was", h("p", `You chose to ${toDo(unit().act(m.x[m.a], { pot }))}. ${noTurn()}`)) : m && h("div.hf-was", h("p", `You chose to ${toDo(unit().act(m.x[m.a], { pot }))}${best === m.a ? ", as the solver does most" : `. The solver would ${toDo(unit().act(m.x[best], { pot }))}`}.`), mixBars(m.x, inWords(m, m.f.map((x) => x / 100)), { ev: settings().showEv ? m.e : undefined, pot, chosen: m.a, own: unit() })),
      h("div.wrap", e.x && h("button.btn.main", { type: "button", onclick: () => kit.open(e.key) }, "Open the hand"),
        m && !/^play/.test(m.k) && dealsAgain(m) && h("button.btn.main", { type: "button", onclick: () => go("practice", { spot: m }) }, "Play it again"),
        told && h("button.btn", { type: "button", onclick: () => openPlayed(told) }, "Talk it through"),
        m && h("button.btn", { type: "button", onclick: (ev) => { const b = ev.currentTarget; b.disabled = true; import("./progress.js").then((p) => p.askAbout(m)).catch(() => toast("The tutor could not be opened.")).finally(() => (b.disabled = false)); } }, "Ask the tutor"), slot),
      h("div.hf-tagging", h("h4", "Tags"), tagEditor(e.key, changedTags)),
    ];
  }

  /** The grades come one hand after the other; the list stands before that, and again when all are here. */
  async function load() {
    const me = (load.turn = (load.turn || 0) + 1);
    let told = Date.now();
    graded = 0;
    for (const e of own) {
      const list = await grades(e.x);
      if (!here() || me !== load.turn) return false;
      e.list = list;
      graded++;
      if (Date.now() - told > 120) {
        told = Date.now();
        if (!ready && !line.hidden && needsGrades(view.f, view.sort)) line.textContent = `Comparing with the solver: ${graded.toLocaleString("en")} of ${hands(all.length)}.`;
        await new Promise((r) => setTimeout(r));
      }
    }
    ready = true;
    const open = rows.querySelector(".hf-row.open");
    if (!open) draw(); // nothing moves under somebody who writes a tag; the next change brings the news
    return true;
  }
  return {
    bar, sum, rows, more, narrow,
    /** Draws the list and resolves when every grade is here: false if the page was left before. */
    async start() {
      draw();
      const ok = await load();
      const el = ok && back && [...rows.querySelectorAll(".hf-row")].find((x) => x.dataset.key === back);
      if (el) {
        el.scrollIntoView({ block: "center" });
        el.querySelector(".hand-row").focus({ preventScroll: true });
      }
      return ok;
    },
    again: load,
    pick(name, list) {
      Object.assign(view, { shown: PAGE() });
      picked = { name, hands: list };
      draw();
    },
  };
}
