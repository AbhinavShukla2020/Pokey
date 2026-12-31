// Home: where to start today, with one main action, and a quick hand to play on the side. Who has never played sees home-land.js instead.
import { h, fill, day, pct, sum } from "./util.js";
import { go, icon } from "./app.js";
import { challengeNews } from "./challenge-card.js";
import * as store from "./store.js";
import { noLonger } from "./guessed-answers.js";
import { asking, setupCard, unit } from "./setup.js";
import { card, cardRow, tableTop } from "./table.js";
import { settings } from "./settings.js";
import { motif, ring } from "./motif.js";
import { common, going, nextUp, session } from "./next.js";
import { skipCheck } from "./check.js";
import { onlySure } from "./trust.js";
import { rangeTimes } from "./range-progress.js";
import { waitShape } from "./waiting.js";
import { toDo } from "./model.js";
import { flatten } from "./leaks.js";
import { keyOf, reviewList } from "./skills.js";
import { liveHand } from "./home-hand.js";
import { landing } from "./home-land.js";
import { PEN, quickNote } from "./quick-note.js";
import { lookUpNow } from "./playbook-link.js";
import { covered } from "./sheet.js";
import { current, hours, lasted, notes, sessions, toFinish } from "./notes.js";

/** Something to do next: a drawing or a mark, what it is, and where it leads. The whole row is the button. */
const row = ({ art, title, text, go: onclick }) => h("li", h("button.hm-row", { type: "button", onclick },
  art instanceof Node ? art : h("span.hm-mark", icon(art)), h("span", h("b", title), h("span.soft", text)), icon("next")));

/** The one thing to start with: large, with its own picture and the page's only main button. */
const lead = ({ art, scene, title, text, label, go: onclick, skip }) => h("section.hm-lead", { "aria-label": "Start here" },
  h("div", h("h2", title), h("p.soft", text), h("div.hm-go", h("button.btn.main", { type: "button", onclick }, label), skip && h("button.btn.quiet", { type: "button", onclick: skip }, "Skip"))),
  h("div.hm-art", { "aria-hidden": "true" }, scene || art));

/** The player's end of a table with two cards on it. */
const ownTable = (cards) => h("span.pr-art", tableTop(), h("span.cards.mine", cards.map((c) => card(c))));
/** Today's session as cells of the chart, one for each spot: the ones played are lit. */
const cellsOf = (s) => h("span.hm-cells", { style: { "--n": Math.ceil(Math.sqrt(s.size)) } }, Array.from({ length: s.size }, (_, i) => h("i", { class: i < s.done ? "on" : i === s.done ? "now" : "", style: { "--w": i } })));
/** Hands as they lie: a sample of what is asked. */
const waiting = (cards) => h("span.hm-due", cards.map((c) => cardRow(c)));

/** Hands per day over two weeks, today last. */
function fortnight(act) {
  const n = Array.from({ length: 14 }, (_, i) => act.days[act.back(13 - i)] || 0);
  const top = Math.max(...n, 1);
  return h("section.hm-chart", h("h2", "Last 14 days"), h("div.hm-days", { role: "img", "aria-label": `Spots per day in the last 14 days: ${n.join(", ")}` }, n.map((x, i) => h("i", { style: { height: pct(x / top), "--i": i } }))),
    h("p.soft.num", `${sum(n)} spot${sum(n) === 1 ? "" : "s"}${act.streak > 1 ? `, ${act.streak} days in a row` : ""}`));
}

/** The newest hand that went wrong and has not been marked as understood, one tap from being played again. */
function lastMiss() {
  const done = store.get("meta", "review")?.done;
  const [m] = reviewList(flatten(store.all("sessions")), { order: "new", hide: new Set(Array.isArray(done) ? done : []) }).filter((x) => x.c?.length === 2 && !/^play/.test(x.k));
  if (!m) return null;
  const low = (i) => toDo(unit().act(m.x[i], { pot: m.s ? m.pot : undefined }));
  return h("button.hm-miss", { type: "button", onclick: () => go("practice", { spot: m }) }, cardRow(m.c), h("span", h("b", "Your last miss"), h("span.soft", `${m.n || "A hand"}. You chose to ${low(m.a)}, the solver would ${low(m.f.indexOf(Math.max(...m.f)))}.`)), h("span.hm-again", "Try again"));
}

const DATE = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long" });
/** The ring is today's session, the one thing a day asks for. Hands beyond it are told in words. */
function head(s, hands) {
  const done = s.state === "done";
  const played = `${hands} spot${hands === 1 ? "" : "s"} today`;
  return h("header.hm-head", h("div", h("h1", "Today"), h("p.soft", DATE.format(new Date()))),
    // Before the session has begun the card below says all there is to say about it.
    s.state === "waiting" ? hands > 0 && h("div.hm-goal", h("span", h("span.soft", played))) : h("div.hm-goal", { role: "progressbar", "aria-valuemin": "0", "aria-valuemax": String(s.size), "aria-valuenow": String(s.done), "aria-label": "Today's session" },
      h("span.num", h("b", done ? "Session done" : `${s.done} of ${s.size} spots`), h("span.soft", hands ? played : "Today's session")), ring(s.done / Math.max(1, s.size), done ? icon("check") : String(s.done), { cls: "goal" })));
}

const BOOK = "M6.5 3.5H18a1 1 0 011 1v15a1 1 0 01-1 1H6.5A1.5 1.5 0 015 19V5a1.5 1.5 0 011.5-1.5zM5 17.5h14M9 8h6M9 11.5h4";
/** Between two hands at a real table: a note in one tap, and what else tonight needs. `after()` draws the page again. */
function tonight(after) {
  const now = current();
  const left = toFinish().length;
  const to = (page) => () => go("more", { page });
  return h("div.hm-note", h("button.hm-jot", { type: "button", onclick: () => quickNote(null, after) }, icon(PEN), h("span", h("b", "Quick note"), h("span.soft", "A hand you just played"))),
    left > 0 && h("button.hm-side", { type: "button", onclick: to("hands") }, h("b", String(left)), h("span", "to finish")),
    now && h("button.hm-side", { type: "button", "aria-label": `Session running, ${lasted(hours(now))}`, onclick: to("live") }, h("b", lasted(hours(now))), h("span", "session")),
    h("button.hm-book", { type: "button", "aria-label": "Look up my playbook", onclick: () => lookUpNow() }, icon(BOOK), h("span", "Playbook")));
}

/** What each entry of next.js looks like here. */
const MARK = { check: "goal", session: "practice", retest: "progress", plan: "goal", recall: "review", lesson: "learn", endless: "practice" };
const STEP_MARK = { range: "practice", study: "study", quiz: "tutor", review: "review" };
function dress(x, find) {
  const d = x.id === "plan" && find(x.drill);
  const art = d ? motif(d) : x.id === "plan" ? STEP_MARK[x.step?.kind] || "goal" : MARK[x.id];
  const scene = x.id === "session" ? cellsOf(x.session) : x.id === "check" ? waiting([[50, 45], [34, 33], [23, 18]]) : art instanceof Node ? null : ownTable([51, 47]);
  return { ...x, art, scene, go: x.open, ...(x.id === "check" && { skip: skipCheck }) };
}

/** The week in one card: what to work on, why, and how much of it is done. The same plan as in Progress, where it leads. */
function week({ plan: w, p, focus: f }) {
  if (!w || !p || !f) return false;
  const c = w.cost;
  const title = w.leakTitle && !w.early && !w.wish ? w.leakTitle : f.title;
  return h("button.hm-week", { type: "button", onclick: () => go("progress") }, h("span", h("small.soft", "What to work on this week"), h("b", title),
    h("span.soft", p.done === p.of ? p.verdict.text : c?.per100 >= 0.05 ? `At a table it costs you about ${unit().say(c.per100)} in every 100 hands.` : w.wish ? "The goal you chose." : w.early ? "An early sign. This week shows whether it is real." : w.leak ? "From your own mistakes." : "Until your hands show one thing that costs you most.")),
    h("span.hm-pips", { role: "img", "aria-label": `${p.done} of ${p.of} pieces done` }, p.steps.map((s) => h("i", { style: { "--n": `${s.done ? 100 : (100 * s.n) / s.goal}%` } }))), icon("next"));
}

/** Draws the day. `quick`: what is known at once, before the week's plan has been looked up. */
async function plan(el, alive, quick, setup, after) {
  const up = await nextUp({ make: !quick });
  const [leaks, drills] = quick ? [] : await Promise.all([import("./leaks.js").catch(() => null), import("./drills.js").catch(() => null)]);
  if (!alive()) return;
  const act = leaks?.activity(store.all("sessions"), day, undefined, rangeTimes());
  const [first, ...rest] = up.list.filter((x) => !quick || x.id !== "lesson").map((x) => dress(x, (id) => id && drills?.DRILLS?.find((d) => d.id === id)));
  if (first.id === "session" && first.session.state === "waiting" && up.focus && !common(first.session)) first.text += " Some are for this week's focus.";
  const own = !quick && !act?.today && !Object.keys(act?.days || {}).length && { art: "paste", title: "A hand you played", text: "Tap it in from memory and compare it with the solver.", go: () => go("more", { page: "hands" }) };
  const sign = going();
  const seat = /^live/.test(settings().stakes) && !current() && { art: "practice", title: "Playing live tonight?", text: "Ten hands to warm up, then a log for the table.", go: () => go("more", { page: "live" }) };
  fill(el, head(up.session, act?.today ?? 0), tonight(after), asking() && setup(), challengeNews(), lead(first), week(up), lastMiss(), h("h2.hm-also", "Also today"), h("ul.hm-list", rest.slice(0, 3).map(row), seat && row(seat), own && row(own)),
    sign && h("button.hm-going", { type: "button", onclick: () => go("progress") }, icon("progress"), h("span", { class: sign.tone }, sign.text), icon("next")),
    act && Object.keys(act.days).length > 0 && fortnight(act));
}

const played = () => store.all("sessions").some((x) => x.hands?.length);
/** Somebody the app knows: they have played, noted a hand of their own, or said how they play. Everybody else gets the landing page. */
const known = () => played() || !asking() || notes().length > 0 || sessions().length > 0;

export function show(el, opt = {}) {
  if (opt.check) return check(el);
  let stop = null;
  let page = null;
  const day = () => (stop?.(), (page = "day"), (stop = today(el)));
  const land = () => {
    stop?.();
    page = "land";
    let playing = false;
    const l = landing(el, { onPlay: () => (playing = true), onSet: () => (day(), scrollTo(0, 0)) });
    el.prepend(challengeNews()); // somebody may have joined just for this
    // An account that opens late may still bring a history along; a hand that has been begun is left alone.
    const off = store.watch(() => (played() && !playing ? day() : l.again()));
    stop = () => (off(), l.stop());
  };
  if (known()) day();
  else if (store.status.state !== "starting") land();
  else {
    // Whether there is a history is only a moment away as a rule. Nobody waits longer than that for the first page.
    const go = () => {
      if (page || (store.status.state === "starting" && !known() && !late)) return;
      known() ? day() : land();
    };
    let late = false;
    fill(el, waitShape("Pokey", "Opening your trainer"));
    const off = store.watch(go);
    const timer = setTimeout(() => ((late = true), go()), 700);
    stop = () => (off(), clearTimeout(timer));
  }
  return () => stop?.();
}

/** The page for every day. */
function today(el) {
  let on = true;
  const today = h("div.hm-plan");
  let timer;
  let turn = 0;
  let card = null; // kept between drawings, so the answer stays where it was read
  const setup = () => (card ??= setupCard({ alone: false, done: () => ((card = null), draw().then(() => scrollTo(0, 0))) }));
  const draw = (quick) => {
    const mine = ++turn;
    return plan(today, () => on && mine === turn, quick, setup, refresh).catch((e) => console.error(e)).then(() => {
      if (mine === turn || !today.querySelector(".waiting")) hand.el.style.display = "";
    });
  };
  const refresh = () => {
    clearTimeout(timer);
    timer = setTimeout(draw, 60);
  };
  const hand = liveHand(refresh);
  // The day comes first on the page. Until it is known its shape stands there, and the hand below waits, so that nothing is pushed down.
  fill(today, waitShape("Today", "Opening your day"));
  hand.el.style.display = "none";
  fill(el, h("div.hm.split", today, hand.el));
  // The session leads whatever the plan says, so it can stand there while the plan is being read.
  if (store.status.state !== "starting" && session().state !== "done") draw(true).then(() => on && draw());
  else draw();
  // Under a note nothing is drawn: every tap of it is kept at once, and the page would do its sums each time. Closing it draws the page.
  const off = store.watch(() => covered() || (refresh(), hand.again()));
  return () => {
    on = false;
    clearTimeout(timer);
    off();
    hand.stop();
  };
}

/** The starting check takes the whole screen, then hands over to Home. */
function check(el) {
  let stop = null;
  let gone = false;
  import("./check.js").then((m) => !gone && (stop = m.startCheck(el, () => go("home"))));
  return () => ((gone = true), stop?.());
}
