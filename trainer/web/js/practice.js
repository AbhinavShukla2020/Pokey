// Practice: pick a drill, then answer spot after spot with the solver's view of each choice.
import { h, fill, bb, day, pct, signed, sum, toast, uid } from "./util.js";
import { CLASS, classOf, className } from "./cards.js";
import { GRADES, SEATS, STREETS, actColor, actLabel, actSay, attempt, grade, isAggro } from "./model.js";
import { card, pokerTable, tableTop, toldActs } from "./table.js";
import { motif, ring } from "./motif.js";
import { mixFill, preflopCells, rangeGrid } from "./grid.js";
import { SCREENS, go, icon } from "./app.js";
import * as store from "./store.js";
import { setSetting, settings } from "./settings.js";
import { activity, analyse, flatten } from "./leaks.js";
import { DRILLS, cardId, choose, customDrill, customDrills, drill, flops, fullHand, profile, rangeSummary, replay, similar, tuned, validateSpec } from "./drills.js";
import { coachPanel, sessionPanel } from "./coach.js";
import { hint } from "./why.js";

const DAY = 864e5;
/** Days until a missed idea comes back, one step further after each right answer. */
const STEPS = [1, 3, 7, 16, 35];
const RUN_MAX = 100; // answers per stored session document
const AHEAD = 3; // decisions kept ready
const GEAR = "M4 7h10M18 7h2M4 17h2M10 17h10M16 4.5v5M8 14.5v5";
const SEAT = "M12 6.5c5 0 9 2.4 9 5.5s-4 5.5-9 5.5-9-2.4-9-5.5 4-5.5 9-5.5zM7.5 4.9a1.6 1.6 0 100-3.2 1.6 1.6 0 000 3.2zM16.5 4.9a1.6 1.6 0 100-3.2 1.6 1.6 0 000 3.2zM12 22.5a1.6 1.6 0 100-3.2 1.6 1.6 0 000 3.2z";
const STAR = "M12 3.6l2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8L3.6 9.7l5.8-.8z";

let coaching = null; // the tutor under the answer on screen
const hush = () => (coaching?.stop(), (coaching = null));
const btn = (cls, text, onclick, extra = {}) => h("button.btn" + cls, { type: "button", onclick, ...extra }, text);
const tile = (mark, text, onclick) => h("button.btn.pr-tile", { type: "button", onclick }, icon(mark), h("span", text));
const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
const lower = (s) => s[0].toLowerCase() + s.slice(1);
const potOf = (d) => (d.street ? d.pot : undefined);
const nameOf = (id) => (id === "full-hand" ? "Full hands" : drill(id)?.name || "Other hands");

/** One-of-many buttons. */
function seg(opts, value, onPick, label) {
  const el = h("div.seg", { role: "group", "aria-label": label }, opts.map(([v, t]) => h("button", { type: "button", "aria-pressed": String(v === value), onclick: (e) => {
    [...el.children].forEach((b) => b.setAttribute("aria-pressed", String(b === e.currentTarget)));
    onPick(v);
  } }, t)));
  return el;
}

/* ---------- missed spots ---------- */

const cards = () => store.all("cards").filter((c) => c.attempt?.k);
const dueCards = () => cards().filter((c) => (c.due || 0) <= Date.now()).sort((a, b) => a.due - b.due);
/** Keep a missed idea for later, or move a known one along. */
function remember(d, a, score) {
  const id = d.card || cardId(a);
  const was = store.get("cards", id);
  const next = (box) => Date.now() + STEPS[box] * DAY - DAY / 6; // a little early, so the same hour next day counts
  if (score < 60 || (score < 100 && (was || a.conf === "sure"))) {
    store.put("cards", id, { attempt: was?.attempt || a, box: 0, due: next(0), seen: (was?.seen || 0) + 1 });
    return "missed";
  }
  if (!was || was.due > Date.now()) return null;
  const box = (was.box || 0) + (a.conf === "unsure" ? 0 : 1);
  if (box >= STEPS.length) store.remove("cards", id);
  else store.put("cards", id, { attempt: was.attempt, box, due: next(box), seen: (was.seen || 0) + 1 });
  return box >= STEPS.length ? "learned" : "kept";
}

/* ---------- keeping spots ready ---------- */

/** Makes decisions ahead of time. `source(opt, {hurry})` returns a promise of one, or null when there are no more. */
class Feed {
  constructor(source, rescue) {
    Object.assign(this, { source, rescue, ready: [], waiting: [], busy: false, fails: 0, done: false, error: null, abort: new AbortController() });
    this.avoid = [];
    this.flops = [];
    this.pump();
  }
  opt(hurry) {
    return { avoid: new Set(this.avoid), flops: this.flops.slice(-Math.min(8, Math.floor(flops().length / 3))), signal: this.abort.signal, fast: hurry };
  }
  take(d) {
    this.avoid.push(d.sig);
    if (this.avoid.length > 60) this.avoid.shift();
    if (d.flop) this.flops.push(d.flop);
    this.fails = 0;
    this.error = null;
    const w = this.waiting.shift();
    w ? w.res(d) : this.ready.push(d);
  }
  async pump() {
    if (this.busy || this.done || this.abort.signal.aborted || this.ready.length >= AHEAD) return;
    this.busy = true;
    try {
      const d = await this.source(this.opt(this.ready.length < 2), { hurry: !this.ready.length });
      if (d) this.take(d);
      else this.done = true;
    } catch (e) {
      this.error = e;
      this.fails++;
    }
    this.busy = false;
    if (this.fails >= 3 || this.done) return this.waiting.splice(0).forEach((w) => (this.done ? w.res(null) : w.rej(this.error)));
    if (this.fails) await new Promise((r) => setTimeout(r, 200));
    this.pump();
  }
  next() {
    const d = this.ready.shift();
    if (d) {
      this.pump();
      return Promise.resolve(d);
    }
    if (this.done) return Promise.resolve(null);
    const p = new Promise((res, rej) => this.waiting.push({ res, rej }));
    this.fails = 0;
    this.pump();
    // Something is still being solved: deal a spot that needs no solving in the meantime.
    this.rescue?.(this.opt(true)).then((x) => this.waiting.length && !this.abort.signal.aborted && this.take(x), () => {});
    return p;
  }
  stop() {
    this.abort.abort();
  }
}

/** The endless adaptive mix. */
function mixFeed() {
  let pr = null;
  let n = 0;
  const recent = [];
  const used = new Set();
  const look = () => {
    const s = store.all("sessions");
    pr = profile(s, analyse(s));
  };
  const from = (list) => {
    const d = choose(pr, recent, list);
    recent.push(d.id);
    return d;
  };
  const feed = new Feed(async (opt, { hurry }) => {
    if (n % 12 === 0) look();
    n++;
    // About one spot in six is an idea that was missed before and is due again.
    if (n % 6 === 4) {
      const c = dueCards().find((x) => !used.has(x.id));
      if (c) {
        used.add(c.id);
        const d = await similar(c.attempt, opt).catch(() => null);
        if (d) return Object.assign(d, { card: c.id, again: true });
      }
    }
    const d = from(hurry ? DRILLS.filter((x) => x.quick) : DRILLS);
    return d.make({ ...opt, ...tuned(pr, d) });
  }, (opt) => {
    const d = from(DRILLS.filter((x) => x.quick));
    return d.make({ ...opt, ...tuned(pr, d) });
  });
  feed.reason = () => pr;
  return feed;
}
function drillFeed(d) {
  let pr = profile(store.all("sessions"));
  let n = 0;
  return new Feed((opt) => {
    if (++n % 12 === 0) pr = profile(store.all("sessions"));
    return d.make({ ...opt, ...tuned(pr, d), pos: undefined });
  });
}
function reviewFeed() {
  const list = dueCards();
  const todo = list.length ? list : cards().sort((a, b) => b.attempt.t - a.attempt.t).slice(0, 20);
  let i = 0;
  return new Feed(async (opt) => {
    while (i < todo.length) {
      const c = todo[i++];
      // Mostly the same idea in new clothes, now and then the very hand.
      const d = await (Math.random() < 0.8 ? similar(c.attempt, opt) : replay(c.attempt, { background: true, signal: opt.signal })).catch(() => null);
      if (opt.signal.aborted) return null;
      if (d) return Object.assign(d, { card: c.id });
    }
    return null;
  });
}

/* ---------- a stored run of answers ---------- */

class Run {
  constructor(drillId, mode) {
    Object.assign(this, { drill: drillId, mode, id: uid(), start: Date.now(), hands: [], all: [], streak: 0 });
  }
  save() {
    store.put("sessions", this.id, { start: this.start, drill: this.drill, mode: this.mode, hands: this.hands });
  }
  add(d, i, extra) {
    const a = attempt(d, i, extra);
    const g = grade(d, i);
    const e = { d, i, a, g };
    this.all.push(e);
    this.streak = g.score === 100 ? this.streak + 1 : 0;
    // Where the solver itself is unsure, the answer says nothing about the player's habits.
    if (d.proxy || d.rough) return e;
    if (this.hands.length >= RUN_MAX) Object.assign(this, { id: uid(), start: Date.now(), hands: [] });
    this.hands.push(a);
    e.run = this.id;
    e.memory = remember(d, a, g.score);
    this.save();
    return e;
  }
  /** Star an answer, in whichever document it went to. */
  star(e) {
    e.a.star = !e.a.star || undefined;
    const s = store.get("sessions", e.run);
    if (s) store.put("sessions", e.run, { ...s, hands: s.hands.map((x) => (x.t === e.a.t && x.k === e.a.k ? { ...x, star: e.a.star } : x)) });
    return !!e.a.star;
  }
  get score() {
    return this.all.length ? Math.round(sum(this.all.map((e) => e.g.score)) / this.all.length) : null;
  }
  get lost() {
    return sum(this.all.map((e) => e.g.loss || 0));
  }
}

/* ---------- pieces of the trainer ---------- */

const tone = (g) => (g.score === 100 ? "ok" : g.score >= 60 ? "warn" : "bad");

/** The short story above the table: what happened on this street, or who raised before the flop. */
function story(d) {
  let from = d.history.length;
  while (from > 0 && !/^(Flop|Turn|River) /.test(d.history[from - 1])) from--;
  const now = d.history.slice(from).filter((x) => !/ folds$/.test(x));
  if (now.length) return now.slice(-3).join(", ");
  if (d.street) return `${STREETS[d.street]}, you act first`;
  return d.history.length ? "Folded to you" : "You act first";
}

function rangeView(d) {
  if (d.multi) return d.multi.panel();
  const v = d.view;
  const k = classOf(...d.hero.cards);
  const info = h("p.pr-cell.num", { "aria-live": "polite" });
  let cells;
  if (v.grid) cells = preflopCells(v);
  else {
    // Average the exact hands of each class; the bar's height is how much of the class is still in range.
    const by = new Map();
    const n = new Map();
    CLASS.forEach((c) => n.set(c, (n.get(c) || 0) + 1));
    for (const [c, x] of v.hands) {
      const w = v.reach[v.player][c];
      const e = by.get(CLASS[c]) || { w: 0, q: v.acts.map(() => 0) };
      e.w += w;
      x.freq.forEach((y, i) => (e.q[i] += w * y));
      by.set(CLASS[c], e);
    }
    const top = Math.max(...[...by].map(([c, e]) => e.w / n.get(c)), 1e-9);
    cells = (c) => {
      const e = by.get(c);
      if (!e || e.w < 0.002) return null;
      const q = e.q.map((x) => x / e.w);
      return { fill: mixFill(q, v.acts), weight: Math.min(1, e.w / n.get(c) / top), title: v.acts.map((a, i) => `${actLabel(a, { pot: v.pot })} ${pct(q[i])}`).join(", ") };
    };
  }
  const say = (c) => {
    const x = c === null || c === undefined ? null : cells(c);
    info.textContent = c === null || c === undefined ? "" : `${className(c)}: ${x && x.weight ? x.title : "not in range here"}`;
  };
  const grid = rangeGrid({ cells, picked: k, onPick: say, onHover: (c) => say(c ?? k), label: "Your range here" });
  say(k);
  return h("div.stackv", grid, info, h("div.pr-key", v.acts.map((a) => h("span", h("i", { style: { background: actColor(a, v.acts) } }), actLabel(a, { pot: potOf(d) })))));
}

/** How well a drill goes: the average score of its latest answers. A few spots are luck, so those stay grey. */
const mastery = (scores) => Math.round(sum(scores.slice(-150)) / Math.min(150, scores.length));
const skillTone = (x, n) => (n < 10 ? "soft" : x >= 85 ? "ok" : x >= 65 ? "warn" : "bad");

/** The action buttons with the solver's shares on them, for the dock under the table. */
const told = (e) => toldActs(e.d.acts, e.d.freq, { ev: settings().showEv && e.d.ev, pot: potOf(e.d), chosen: e.i });

/** One line of a hand's story as {who, t, to, jam}, or null for a line that is not an action. */
function step(t) {
  const m = /^(\S+) (folds|checks|calls|bets|raises to)(?: (\S+?))?(, all-in)?$/.exec(t);
  return m && { who: m[1], t: { folds: "f", checks: "x", calls: "c", bets: "b", "raises to": "r" }[m[2]], to: m[3], jam: !!m[4] };
}
/** A street's actions in words: [{who, says, up}], neighbouring folds as one, the player as "You". */
function inWords(xs, me, pre) {
  const out = [];
  let raises = pre ? 1 : 0;
  for (const x of xs) {
    const you = x.who === me;
    const v = (a) => (you ? a : a + "s");
    if (x.t === "f") {
      const last = out.at(-1);
      if (last?.folds) last.folds.push(x.who);
      else out.push({ folds: [x.who] });
      continue;
    }
    let says;
    if (x.t === "x") says = v("check");
    else if (x.t === "c") says = pre && raises === 1 ? v("limp") : v("call");
    else {
      raises++;
      const how = x.t === "b" ? v("bet") : pre && raises > 2 ? `${raises}-${v("bet")} to` : pre && !out.some((y) => y.limp) ? `${v("open")} to` : `${v("raise")} to`;
      says = `${how} ${x.to} bb`;
    }
    if (x.jam) says += ", all-in";
    out.push({ who: you ? "You" : x.who, says, up: x.t === "b" || x.t === "r", limp: x.t === "c" && pre && raises === 1 });
  }
  for (const x of out) if (x.folds) Object.assign(x, { who: x.folds.length > 1 ? `${x.folds.slice(0, -1).join(", ")} and ${x.folds.at(-1)}` : x.folds[0], says: x.folds.length > 1 ? "fold" : "folds" });
  return out;
}
/** How the hand got here, in words: before the flop, then street by street. */
function way(d) {
  const me = d.seats[d.hero.seat].name;
  const line = (x) => h("li", { class: x.folds ? "fold" : x.up ? "up" : "" }, h("b", x.who), " ", h("span", x.says));
  const turn = () => h("li.you", h("b", "Your turn"));
  if (!d.street) return h("ol.pr-seats", inWords(d.history.map(step).filter(Boolean), me, true).map(line), turn());
  const streets = [{ name: "Preflop", cards: "", xs: [] }];
  for (const t of d.history) {
    const m = /^(Flop|Turn|River) (.*)$/.exec(t);
    if (m) streets.push({ name: m[1], cards: m[2], xs: [] });
    else {
      const x = step(t);
      if (x) streets.at(-1).xs.push(x);
    }
  }
  return h("ol.pr-streets", streets.map((x, i) => h("li", h("h4", x.name), x.cards && h("span.pr-dealt", x.cards), i > 0 && h("span.cards.pr-wide", { "aria-hidden": "true" }, (i === 1 ? d.board.slice(0, 3) : d.board.slice(i + 1, i + 2)).map((c) => card(c, { small: true }))),
    h("ol", inWords(x.xs, me, i === 0).filter((y) => !y.folds).map(line), i === streets.length - 1 && turn()))));
}

/** Everything about one answer. The solver's shares are on the action tiles (`told`); under the verdict is room for words. `more` holds the buttons that only make sense while practising. */
function feedback(e, { onSimilar, onStar, brief } = {}) {
  const { d, i, g } = e;
  const opt = settings();
  const top = d.freq.indexOf(Math.max(...d.freq));
  const cost = g.loss !== null ? (g.loss < 0.005 ? "No EV lost" : g.close ? `Too close to call: ${g.loss.toFixed(2)} bb, less than this solution can tell apart` : g.score === 100 ? (g.share < 0.005 ? `Too close to matter: ${g.loss.toFixed(2)} bb` : `The solver does this ${pct(d.freq[i])} of the time, worth ${g.loss.toFixed(2)} bb less`) : `Costs ${g.loss.toFixed(2)} bb, ${pct(g.loss / d.pot, g.loss / d.pot < 0.1 ? 1 : 0)} of the pot`) : `The solver does this ${d.freq[i] < 0.005 ? "almost never" : pct(d.freq[i]) + " of the time"}`;
  hush();
  const coach = (coaching = coachPanel({ kind: "decision", decision: d, chosen: i }, { score: g.score, auto: !brief }));
  const tools = h("div.wrap.pr-tools");
  if (onSimilar) tools.append(btn(".small", "Similar spot", onSimilar));
  if (onStar) {
    const s = h("button.btn.small.quiet.pr-star", { type: "button", "aria-pressed": String(!!e.a.star), "aria-label": "Star this hand", title: "Star this hand", onclick: () => s.setAttribute("aria-pressed", String(onStar())) }, icon(STAR));
    tools.append(s);
  }
  const body = h("div");
  const tabs = { range: () => rangeView(d), facts: () => h("ul.pr-facts", rangeSummary(d).map((t) => h("li", t))), hand: () => h("ol.pr-facts", d.history.filter((x) => !/ folds$/.test(x)).map((t) => h("li", t))) };
  return h("div.pr-fb.land",
    h("div.pr-grade", { role: "status" },
      h("span.pr-mark", { class: tone(g) }, icon(g.score === 100 ? "check" : g.score >= 60 ? "near" : "cross")),
      h("h3", { class: tone(g) }, GRADES[g.grade].label),
      h("span.num", cost)),
    g.score < 100 && h("p.pr-better", "Better: ", h("b", lower(actLabel(d.acts[top], { pot: potOf(d) }))), ". You chose ", lower(actLabel(d.acts[i], { pot: potOf(d) })), "."),
    d.proxy && h("p.soft", "The solver never plays your hand this way, so these numbers belong to the closest hand that gets here: ", h("span.cards", d.proxy.map((c) => card(c, { small: true })))),
    d.rough && !d.proxy && h("p.soft", "The solver almost never takes the line that led here, so these numbers are rough. This answer does not count towards your progress."),
    coach.el, tools,
    seg([["range", "Range"], ["facts", d.multi ? "In words" : "Both ranges"], ["hand", "Hand"]], null, (t) => fill(body, tabs[t]()), "More about this spot"),
    body);
}

/* ---------- the trainer ---------- */

/**
 * mode: "drill" | "endless" | "review" | "hand". Returns {stop()}.
 * One screen: status line, table, feedback, and a dock with the buttons at the bottom.
 */
function trainer(el, { mode, d: chosen, title, exit }) {
  const run = new Run(mode === "hand" ? "full-hand" : mode === "endless" ? "endless" : mode === "review" ? "review" : chosen.id, mode);
  const length = mode === "review" || mode === "hand" ? 0 : settings().setLength || 0;
  let feed = mode === "hand" ? null : mode === "endless" ? mixFeed() : mode === "review" ? reviewFeed() : drillFeed(chosen);
  const before = store.all("sessions");
  const today = activity(before, day).today;
  const known = new Map(); // earlier answers by drill
  for (const a of flatten(before)) known.set(a.d, [...(known.get(a.d) || []), a.score]);
  let hand = null;
  let now = null; // {d, at} while waiting for an answer, {d, e} after it
  let gone = false;
  let clock = null;
  let auto = null;
  let ticket = 0;

  const bar = h("div.pr-bar");
  const stage = h("div.pr-stage");
  const fb = h("div.pr-side.split-side");
  const dock = h("div.pr-dock");
  const menu = h("div.panel.pr-menu", { hidden: true });
  const root = h("div.pr.split", bar, menu, stage, fb, dock);
  fill(el, root);

  const paintBar = () => {
    const s = run.score;
    fill(bar,
      h("button.btn.small.quiet.pr-end", { type: "button", onclick: finish }, run.all.length ? "Finish" : "Back"),
      h("b.pr-name", title),
      h("span.pr-stats.num",
        h("span", { title: "Hands" }, length ? `${run.all.length} of ${length}` : plural(run.all.length, "spot")),
        s !== null && h("span", { title: "Average score" }, h("b", s), h("small", " / 100")),
        run.streak > 2 && h("span", { title: "Right answers in a row" }, `${run.streak} in a row`),
        run.lost > 0.004 && settings().showEv && h("span.pr-lost", { title: "EV lost after the flop" }, `${signed(-run.lost)} bb`)),
      h("button.btn.small.quiet", { type: "button", "aria-label": "Practice settings", title: "Practice settings", "aria-expanded": String(!menu.hidden), onclick: (ev) => toggleMenu(ev.detail === 0) }, icon(GEAR)));
  };
  const toggleMenu = (focus) => {
    menu.hidden = !menu.hidden;
    paintMenu();
    paintBar();
    if (focus) bar.lastChild.focus(); // the bar was drawn again
  };
  const paintMenu = () => {
    if (menu.hidden) return;
    const o = settings();
    const row = (t, c) => h("div.pr-set", h("span", t), c);
    const flag = (k, t) => row(t, seg([[false, "Off"], [true, "On"]], !!o[k], (v) => setSetting(k, v), t));
    fill(menu, flag("autoNext", "Next hand by itself"), flag("askConfidence", "Ask how sure you are"), flag("showEv", "Show values (EV)"), flag("socratic", "Question first"),
      row("Tutor speaks up", seg([["all", "Always"], ["mistakes", "Mistakes"], ["ask", "When asked"]], o.coach, (v) => setSetting("coach", v), "When the tutor speaks up")),
      row("Time to decide", seg([[0, "None"], [10, "10 s"], [20, "20 s"], [30, "30 s"]], o.timer || 0, (v) => setSetting("timer", v), "Time to decide")));
  };

  let lookBack = null; // the look back at the end of a run
  const calm = () => {
    hush();
    clearInterval(clock);
    clearTimeout(auto);
  };
  const wait = (text) => {
    root.classList.remove("done");
    now = null;
    const i = h("i", { style: { width: "4%" } });
    const p = h("p", text);
    const box = h("div.load", { role: "status" }, p, h("div.bar", i));
    // Quick spots should not flash a loading message.
    const t = setTimeout(() => fill(stage, box), 250);
    fill(dock);
    return { stop: () => clearTimeout(t), progress: (x) => x.exploit && (i.style.width = pct(Math.min(1, Math.max(0.04, 1 - Math.log(Math.max(x.exploit, x.target) / x.target) / Math.log(1 / x.target))))) };
  };
  const trouble = (e) => {
    if (gone) return;
    const say = String(e?.message || "");
    const text = /fetch|import|network/i.test(say) ? "Check your connection and try again. Your answers so far are safe." : /^[A-Z]/.test(say) && !/Error/.test(say) ? say : "The solver could not make this one. Try again.";
    fill(stage, h("div.load", { role: "alert" }, h("h2", "No spot this time"), h("p", text)));
    fill(fb);
    fill(dock, btn(".main", "Try again", () => (feed ? next() : newHand())), btn("", "Choose another drill", finish));
  };

  function ask(d) {
    if (gone) return;
    calm();
    root.classList.remove("done");
    fill(stage, h("div.pr-spot", h("b", d.title), h("span.soft", story(d))), pokerTable(d, { deal: !(hand && run.all.length > hand.from) }));
    fill(fb, wideHint(d));
    now = { d, at: (changed = performance.now()) };
    fill(dock, h("div.acts", d.acts.map((a, i) => h("button.act", { type: "button", class: i > 0 && actColor(a, d.acts) === "var(--bet1)" ? "pale" : "", style: { "--c": actColor(a, d.acts) }, onclick: (ev) => !quick(ev) && pickAct(i) },
      actLabel(a, { pot: potOf(d) }), sub(d, a, i)))));
    const secs = settings().timer;
    if (secs) {
      const i = h("i", { style: { width: "100%" } });
      dock.prepend(h("div.bar.pr-clock", { "aria-hidden": "true" }, i));
      const t0 = Date.now();
      clock = setInterval(() => {
        const left = 1 - (Date.now() - t0) / (secs * 1000);
        i.style.width = pct(Math.max(0, left));
        // Out of time means what it means at a real table: check, or else fold.
        if (left <= 0) answer(Math.max(0, d.acts.findIndex((a) => a.t === "x" || a.t === "f")), { late: true });
      }, 100);
    }
    scrollTo(0, 0);
  }
  const sub = (d, a, i) => {
    const t = a.t === "c" ? `${bb(d.toCall)} bb` : a.t === "b" && !a.allin ? `${bb(a.to)} bb` : "";
    return h("small", t, h("kbd", String(i + 1)));
  };
  /** While the player thinks: the figures that matter, how it came to this, and how the day is going. */
  const wideHint = (d) => {
    const me = d.seats[d.hero.seat];
    const deep = Math.min(me.stack, Math.max(0, ...d.seats.filter((x) => x !== me && !x.folded).map((x) => x.stack)));
    const figures = d.toCall > 0 ? [["To call", bb(d.toCall)], ["Equity you need", pct(d.toCall / (d.pot + d.toCall))], ["Your stack", bb(me.stack)]]
      : [["Pot", bb(d.pot)], ["Your stack", bb(me.stack)], d.street ? ["Stack to pot", (deep / d.pot).toFixed(1)] : ["Players in", String(d.seats.filter((x) => !x.folded).length)]];
    const done = today + run.all.length;
    const mark = [...(known.get(d.drill) || []), ...run.all.filter((e) => e.d.drill === d.drill).map((e) => e.g.score)];
    const skill = mark.length ? mastery(mark) : null;
    const goal = settings().dailyGoal || 30;
    const clue = h("div.pr-clue", btn(".small.quiet", "Give me a hint", () => fill(clue, h("p", { role: "status" }, hint(d)))));
    return h("div.pr-wait",
      h("dl.bignums.pr-figs", figures.map(([t, v]) => h("div", h("dt", t), h("dd", v)))),
      h("section.pr-how", h("h3", "How you got here"), way(d)),
      clue,
      h("div.pr-run.pr-wide", skill === null ? ring(null, "") : ring(skill / 100, String(skill), { cls: skillTone(skill, mark.length), label: `Score ${skill} out of 100` }),
        h("div", h("h3", nameOf(d.drill)), h("p.soft", mark.length ? `Your score over ${plural(mark.length, "spot")}` : "Your first spot of this kind")),
        ring(done / goal, String(done), { label: `${done} of ${goal} hands today`, cls: "goal" }),
        h("div", h("h3", done >= goal ? "Goal reached today" : `${goal - done} to go today`),
          run.all.length > 0 ? h("div.pr-marks", { role: "img", "aria-label": `${run.all.filter((e) => e.g.score === 100).length} right of ${run.all.length}` }, run.all.slice(-20).map((e) => h("i", { class: tone(e.g) }))) : h("p.soft", "This run starts now."))),
      h("p.pr-wide.pr-keys.soft", "Keys: ", h("kbd", "1"), " to ", h("kbd", String(d.acts.length)), " for an action, or ", h("kbd", "f"), " ", h("kbd", "c"), " ", h("kbd", "r")));
  };

  // The answers and Next share one place on a phone, so the second half of a double tap must do nothing.
  let changed = 0;
  const quick = (ev) => ev?.detail > 0 && performance.now() - changed < 300;
  function pickAct(i) {
    if (!now || now.e || !now.d.acts[i]) return;
    if (!settings().askConfidence) return answer(i);
    clearInterval(clock);
    now.pick = i;
    fill(dock, h("p.pr-ask", `${actLabel(now.d.acts[i], { pot: potOf(now.d) })}. How sure are you?`),
      h("div.acts", btn("", "Not sure", () => answer(i, { conf: "unsure" })), btn(".main", "Sure", () => answer(i, { conf: "sure" }))));
  }

  function answer(i, extra = {}) {
    if (!now || now.e) return;
    calm();
    const { d, at } = now;
    const e = run.add(d, i, { ...extra, ms: Math.round(performance.now() - at) });
    now = { d, e };
    changed = performance.now();
    const good = e.g.score === 100;
    root.classList.add("done");
    paintBar();
    fill(fb, extra.late && h("p.warn", "Time ran out."), feedback(e, {
      onSimilar: !good && mode !== "hand" ? () => like(e) : null,
      onStar: d.proxy || d.rough ? null : () => run.star(e),
    }), e.memory === "missed" && h("p.soft", "Saved to your review list. The idea comes back tomorrow."), e.memory === "learned" && h("p.soft", "Learned. This one leaves your review list."));
    if (mode === "hand") {
      // Play on at once in the background, so the next street is often ready when asked for.
      const p = hand.act(i, (x) => hand.show?.(x));
      p.catch(() => {});
      now.then = p;
    }
    const last = length && run.all.length >= length;
    fill(dock, told(e), btn(".main.pr-next", [last ? "See the summary" : mode === "hand" ? "Continue" : "Next", h("kbd", "space")], onward));
    if (settings().autoNext && good && !last) auto = setTimeout(onward, 1100);
  }
  // Reading the feedback stops the automatic step.
  fb.addEventListener("pointerdown", () => clearTimeout(auto));

  function onward(ev) {
    if (quick(ev)) return;
    calm();
    if (mode === "hand") return goOnHand();
    if (length && run.all.length >= length) return finish();
    next();
  }

  async function next(given) {
    const me = ++ticket;
    calm();
    const w = wait("Finding a spot");
    try {
      const d = await (given || feed.next());
      if (gone || me !== ticket) return;
      w.stop();
      d ? ask(d) : finish();
    } catch (e) {
      w.stop();
      if (me === ticket) trouble(e);
    }
  }
  const like = (e) => next(similar(e.a, { now: true, avoid: new Set([e.d.sig]), signal: feed.abort.signal }));

  /* full hands */
  const past = [];
  async function newHand() {
    const me = ++ticket;
    const w = wait("Dealing a hand");
    try {
      hand?.stop();
      const x = await fullHand({ flops: past.slice(-Math.floor(flops().length / 3)), onProgress: w.progress });
      if (gone) return x.stop();
      if (me !== ticket) return;
      w.stop();
      hand = x;
      hand.from = run.all.length;
      past.push(x.entry.id);
      show(x.state);
    } catch (e) {
      w.stop();
      trouble(e);
    }
  }
  async function goOnHand() {
    if (hand.state.over && !now?.then) return newHand();
    const p = now?.then;
    if (!p) return;
    const me = ++ticket;
    const w = wait("The solver is thinking");
    hand.show = w.progress;
    try {
      const s = await p;
      w.stop();
      if (!gone && me === ticket) show(s);
    } catch {
      w.stop();
      if (!gone) trouble(new Error("The solver could not follow this line any further, so the hand stops here."));
    }
  }
  const show = (s) => (s.over ? recap(s) : ask(s.decision));
  function recap(s) {
    now = null;
    root.classList.add("done");
    const { entry } = hand;
    const mine = run.all.slice(hand.from);
    const base = mine[mine.length - 1]?.d;
    const names = SEATS[6];
    const final = base && { ...base, board: s.board, pot: s.pot, street: s.board.length - 2, toCall: 0, seats: base.seats.map((q, i) => ({ ...q, bet: 0, stack: entry.seats.includes(i) ? s.stacks[entry.seats.indexOf(i)] : q.stack })) };
    const who = names[s.seat];
    const line = s.over === "fold" ? (s.won ? `${who} folds. You win ${bb(s.pot)} bb.` : `You fold. ${who} had this:`) : s.won === 1 ? `You win ${bb(s.pot)} bb at showdown.` : s.won === 0 ? `${who} wins ${bb(s.pot)} bb at showdown.` : `Split pot, ${bb(s.pot / 2)} bb each.`;
    fill(stage, h("div.pr-spot", h("b", line), h("span.soft.num", `${signed(s.net, 1)} bb for the hand`)), final && pokerTable(final, { reveal: { [s.seat]: s.villain } }));
    const lost = sum(mine.map((e) => e.g.loss || 0));
    fill(fb, h("div.stackv", h("h3", lost < 0.005 ? "No EV lost" : `You gave up ${lost.toFixed(2)} bb`),
      h("p.soft", "The result is luck, this is the part you control. Tap a decision to look at it again."),
      list(mine, (e) => STREETS[e.d.street]),
      h("details", h("summary", "The whole hand"), h("ol.pr-facts", [...(base?.history.slice(0, base.history.findIndex((x) => x.startsWith("Flop"))) || []).filter((x) => !/ folds$/.test(x)), ...s.trail.map((t) => (t.a ? `${STREETS[t.street]}: ${actSay(names[entry.seats[t.p]], t.a)}` : null)).filter(Boolean)].map((t) => h("li", t))))));
    fill(dock, btn(".main.pr-next", ["Next hand", h("kbd", "space")], newHand));
    scrollTo(0, 0);
  }

  /** Rows of answers that open again on tap. */
  const list = (es, lead) => h("div.pr-list", es.map((e) => h("button", { type: "button", onclick: () => reopen(e) },
    h("span.cards", e.d.hero.cards.map((c) => card(c, { small: true }))),
    h("span", h("b", lead ? lead(e) : e.d.title), h("small", lower(actLabel(e.d.acts[e.i], { pot: potOf(e.d) })))),
    h("span.num", { class: tone(e.g) }, GRADES[e.g.grade].label, h("small", e.g.loss > 0.004 ? `${signed(-e.g.loss)} bb` : "")))));
  function reopen(e) {
    const keep = [...root.children].map((x) => [x, [...x.childNodes]]);
    const was = [root.className, now];
    const at = scrollY;
    now = null;
    root.className = "pr split done";
    fill(stage, h("div.pr-spot", h("b", e.d.title), h("span.soft", story(e.d))), pokerTable(e.d));
    fill(fb, feedback(e, { onStar: e.d.proxy || e.d.rough ? null : () => run.star(e) }));
    fill(dock, told(e), btn(".main.pr-next", ["Back", h("kbd", "space")], (onSpace = () => {
      onSpace = null;
      keep.forEach(([x, kids]) => x.replaceChildren(...kids));
      [root.className, now] = was;
      hush();
      scrollTo(0, at);
    })));
    scrollTo(0, 0);
  }
  let onSpace = null;

  function finish() {
    calm();
    ticket++;
    feed?.stop();
    hand?.stop();
    if (!run.all.length) return exit();
    now = null;
    root.className = "pr split over";
    menu.hidden = true;
    const wrong = run.all.filter((e) => e.g.score < 100).sort((a, b) => a.g.score - b.g.score || (b.g.loss || 0) - (a.g.loss || 0));
    const by = new Map();
    run.all.forEach((e) => by.set(e.d.drill, [...(by.get(e.d.drill) || []), e]));
    fill(bar, h("h1", "Summary"));
    fill(stage, h("div.pr-sum",
      h("div", h("b.num", String(run.score)), h("span", "score out of 100")),
      h("div", h("b.num", String(run.all.length)), h("span", run.all.length === 1 ? "spot" : "spots")),
      h("div", h("b.num", String(run.all.length - wrong.length)), h("span", "right")),
      run.all.some((e) => e.g.loss !== null) && h("div", h("b.num", run.lost.toFixed(2)), h("span", "bb lost after the flop"))),
      by.size > 1 && h("div.stackv", h("h2", "By drill"), h("div.pr-table", [...by].map(([id, es]) => [id, es, sum(es.map((e) => e.g.score)) / es.length]).sort((a, b) => a[2] - b[2])
        .map(([id, es, s]) => h("div", h("span", nameOf(id)), h("span.num.soft", plural(es.length, "spot")), h("b.num", String(Math.round(s))))))));
    lookBack = sessionPanel(run.all, { nameOf, onDrill: (id) => drill(id) && (exit(), go("practice", { drill: id })) });
    fill(fb, lookBack.el, h("div.stackv", h("h2", wrong.length ? "Worth another look" : "Nothing to fix"),
      wrong.length ? list(wrong.slice(0, 30)) : h("p.soft", "Every answer was one the solver plays. Try a harder drill or the endless mix.")));
    fill(dock, btn(".main", "Go again", () => (gone = true, start(el, { mode, d: chosen, title, exit }))), btn("", "All drills", exit));
    scrollTo(0, 0);
  }

  const onKey = (ev) => {
    if (ev.metaKey || ev.ctrlKey || ev.altKey || ev.repeat || ev.target.closest?.("input,textarea,select,[role=dialog],dialog")) return;
    if (ev.key === "Escape" && !menu.hidden) return ev.preventDefault(), toggleMenu(true);
    const onButton = ev.target.closest?.("button,a,summary");
    if (ev.key === " " || ev.key === "Enter") {
      // Inside the table or feedback, a focused button keeps its own meaning.
      if (onButton && !dock.contains(onButton)) return;
      const b = dock.querySelector(".pr-next") || (now?.pick !== undefined && dock.querySelector(".btn.main"));
      if (b) ev.preventDefault(), b.click();
      return;
    }
    if (!now || now.e || now.pick !== undefined) return;
    const k = ev.key.toLowerCase();
    let i = /^[1-9]$/.test(k) ? +k - 1 : -1;
    const a = now.d.acts;
    if (k === "f") i = a.findIndex((x) => x.t === "f");
    if (k === "c" || k === "x") i = a.findIndex((x) => x.t === "c" || x.t === "x");
    if (k === "r" || k === "b") i = a.findIndex(isAggro);
    if (a[i]) ev.preventDefault(), pickAct(i);
  };
  document.addEventListener("keydown", onKey);
  // After a tap or click the space bar goes back to meaning "next".
  root.addEventListener("click", (ev) => ev.detail > 0 && !document.activeElement?.matches("input,textarea") && document.activeElement?.blur?.());

  paintBar();
  mode === "hand" ? newHand() : next();
  return {
    stop() {
      gone = true;
      ticket++;
      calm();
      lookBack?.stop();
      feed?.stop();
      hand?.stop();
      document.removeEventListener("keydown", onKey);
    },
  };
}

/* ---------- choosing what to practise ---------- */

let current = null;
function start(el, o) {
  current?.stop();
  current = trainer(el, o);
}

function picker(el) {
  const home = () => {
    current?.stop();
    current = null;
    picker(el);
  };
  const play = (d) => (d.available === false ? toast(d.error || "This drill is not available yet.") : start(el, { mode: "drill", d, title: d.name, exit: home }));
  const sessions = store.all("sessions");
  const all = flatten(sessions);
  const found = analyse(sessions);
  const by = new Map();
  for (const a of all) by.set(a.d, [...(by.get(a.d) || []), a]);
  const due = dueCards().length;
  const kept = cards().length;
  const today = all.filter((a) => day(a.t) === day()).length;
  const goal = settings().dailyGoal;

  const row = (d, extra) => {
    const l = by.get(d.id) || [];
    const n = l.length;
    const s = n ? mastery(l.map((a) => a.score)) : null;
    return h("div.pr-row", h("button", { type: "button", onclick: () => play(d) },
      motif(d), h("span", h("b", d.name), h("small", d.error || d.blurb)),
      h("span.pr-score.num", ring(s === null ? null : s / 100, s === null ? "" : String(s), { cls: s === null ? "" : skillTone(s, n), label: s === null ? "Not played yet" : `Score ${s} out of 100` }), h("small", s === null ? "New" : plural(n, "spot")))), extra);
  };
  const weak = found.leaks.filter((l) => l.drill && l.drill !== "full-hand" && drill(l.drill)?.available !== false && drill(l.drill)).slice(0, 3);
  const mine = customDrills();
  const form = h("div");
  const build = btn(".small", "Build a drill", () => (form.firstChild ? fill(form) : (fill(form, builder((spec) => {
    const id = saveSpec(spec, "me");
    play(drill("custom-" + id));
  }, () => (fill(form), build.focus()))), form.scrollIntoView({ block: "start" }))));
  // After the flop first: that is where most of the money goes in. Before the flop comes last.
  const groups = [...new Set(DRILLS.map((d) => d.group))].sort((a, b) => (a === "Preflop") - (b === "Preflop"));
  const played = (l) => l.filter((d) => by.has(d.id)).length;

  fill(el,
    h("div.head", h("h1", "Practice"), h("span.pr-today.num", h("span.soft", goal > today ? `${today} of ${goal} hands today` : plural(today, "hand") + " today"), ring(today / Math.max(1, goal), today >= goal ? icon("check") : String(today), { cls: "goal" }))),
    h("div.pr-start",
      h("button.pr-big", { type: "button", onclick: () => start(el, { mode: "endless", title: "Endless", exit: home }) }, h("span.pr-art", { "aria-hidden": "true" }, tableTop(), h("span.cards.mine", card(51), card(46))), h("b", "Endless"), h("span", all.length < 20 ? "Every kind of spot, one after another. It adapts as you play." : weak.length ? `Leans on what you miss most: ${lower(weak[0].title)}.` : "Every kind of spot, weighted to where you lose the most.")),
      h("div.pr-two",
        tile("review", kept ? (due ? `Review mistakes, ${due} due` : "Review mistakes") : "Review mistakes", () => (kept ? start(el, { mode: "review", title: "Review", exit: home }) : toast("Nothing to review yet. Missed spots collect here."))),
        flops().length > 0 && tile("play", "Play a full hand", () => start(el, { mode: "hand", title: "Full hand", exit: home })),
        SCREENS.play && tile(SEAT, "Play against bots", () => go("play")),
        SCREENS.quickfire && tile("bolt", "Quickfire skill games", () => go("quickfire"))),
      h("div.pr-len", h("span.soft", "Spots per run"), seg([[0, "No limit"], [10, "10"], [25, "25"], [50, "50"]], settings().setLength || 0, (v) => setSetting("setLength", v), "Spots per run"))),
    weak.length > 0 && h("section", h("h2", "Your weak spots"), h("div.pr-rows", weak.map((l) => h("div.pr-row", h("button", { type: "button", onclick: () => play(drill(l.drill)) },
      motif(drill(l.drill)), h("span", h("b", l.title), h("small", l.detail)), h("span.pr-go", h("span.sr", "Drill it"), icon("next"))))))),
    h("div.pr-groups", groups.map((g) => [g, DRILLS.filter((d) => d.group === g)]).map(([g, l]) => h("section", h("div.pr-group", h("h2", g), h("span.soft.num", `${played(l)} of ${l.length} tried`)), h("div.pr-rows", l.map((d) => row(d)))))),
    h("section", h("div.head", h("h2", "Your drills"), build), form,
      mine.length ? h("div.pr-rows", mine.map((d) => row(d, remover(d, () => picker(el))))) : h("p.soft", "Build one here, or ask the tutor to make one for you.")));
}

/** Delete in two taps, since there is no way back. */
function remover(d, done) {
  let armed = false;
  const b = h("button.btn.small.quiet", { type: "button", "aria-label": `Delete ${d.name}`, onclick: () => {
    if (!armed) {
      armed = true;
      b.textContent = "Delete?";
      setTimeout(() => ((armed = false), (b.textContent = "Delete")), 3000);
      return;
    }
    store.remove("meta", "drill-" + d.uid);
    done();
  } }, "Delete");
  return b;
}

/** Store a spec and return its uid; the same drill is not stored twice. */
function saveSpec(spec, by) {
  const same = store.all("meta").find((m) => m.kind === "drill" && JSON.stringify(m.spec) === JSON.stringify(spec));
  if (same) return same.id.slice(6);
  const id = uid();
  store.put("meta", "drill-" + id, { kind: "drill", spec, created: Date.now(), by });
  return id;
}

function builder(onDone, onCancel) {
  const s = { name: "", street: "preflop" };
  const err = h("p.bad", { role: "alert" });
  const parts = h("div.stackv");
  const seats = ["UTG", "HJ", "CO", "BTN", "SB", "BB"].map((x) => [x, x]);
  const many = (label, key, opts) => h("div.pr-field", h("span", label), h("div.wrap", opts.map(([v, t]) => {
    const b = h("button.chip-btn", { type: "button", "aria-pressed": String(!!s[key]?.includes(v)), onclick: () => {
      const l = new Set(s[key] || []);
      l.has(v) ? l.delete(v) : l.add(v);
      s[key] = [...l];
      b.setAttribute("aria-pressed", String(l.has(v)));
      check();
    } }, t);
    return b;
  })));
  const spec = () => {
    const pre = s.street === "preflop";
    const o = { name: s.name, street: s.street, hero: s.hero, villain: s.villain, hands: s.hands, difficulty: s.difficulty, ...(pre ? { spots: s.spots, stacks: s.stacks } : { pot: s.pot, texture: s.texture, facing: s.facing }) };
    return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== "" && v.length !== 0));
  };
  const check = () => {
    const v = validateSpec({ ...spec(), name: s.name || "Drill" });
    err.textContent = v.ok ? "" : v.error;
    return v;
  };
  const input = (label, key, place, tidy = (x) => x) => h("label.pr-field", h("span", label), h("input", { value: s[key] || "", placeholder: place, oninput: (e) => ((s[key] = tidy(e.target.value)), check()) }));
  const paint = () => {
    fill(parts,
      many("You sit in", "hero", seats), many("Against", "villain", seats),
      s.street === "preflop" ? [
        many("Situation", "spots", [["rfi", "First in"], ["vs_open", "Facing an open"], ["vs_3bet", "Facing a 3-bet"], ["vs_4bet", "Facing a 4-bet"], ["squeeze", "Squeeze"], ["vs_limp", "Against limpers"], ["bvb", "Blind vs blind"]]),
        many("Stacks", "stacks", [[100, "100 bb"], [150, "150 bb"], [60, "60 bb"], [40, "40 bb"], [20, "20 bb"]]),
      ] : [
        many("Pot", "pot", [["raised", "Raised"], ["3bet", "3-bet"], ["4bet", "4-bet"], ["limped", "Limped"]]),
        many("Flop", "texture", [["ace_high", "Ace-high"], ["low", "Low"], ["paired", "Paired"], ["connected", "Connected"], ["monotone", "One suit"], ["two_tone", "Two suits"], ["rainbow", "Three suits"]]),
        h("div.pr-field", h("span", "You face"), seg([["any", "Anything"], ["check", "No bet"], ["bet", "A bet"], ["raise", "A raise"]], s.facing || "any", (v) => ((s.facing = v), check()), "You face")),
      ],
      input("Hands, if only some", "hands", s.street === "preflop" ? "77-22, A5s-A2s, suited connectors" : "draws, top pairs, QQ+", (x) => x.split(",").map((y) => y.trim()).filter(Boolean)),
      h("div.pr-field", h("span", "Difficulty"), seg([[0, "Adapts"], [1, "Easy"], [2, "Normal"], [3, "Hard"]], s.difficulty || 0, (v) => (s.difficulty = v || undefined), "Difficulty")));
    check();
  };
  paint();
  return h("form.panel.stackv.pr-form", { onsubmit: (e) => {
    e.preventDefault();
    const v = validateSpec(spec());
    if (!v.ok) return void (err.textContent = v.error);
    onDone(v.spec);
  } },
    h("label.pr-field", h("span", "Name"), h("input", { maxlength: "60", placeholder: "BB against late opens", oninput: (e) => (s.name = e.target.value) })),
    h("div.pr-field", h("span", "Street"), seg([["preflop", "Preflop"], ["flop", "Flop"], ["turn", "Turn"], ["river", "River"]], s.street, (v) => ((s.street = v), paint()), "Street")),
    h("p.soft", "Choose what matters to you. A row left empty allows everything."), parts, err, h("div.wrap", h("button.btn.main", { type: "submit" }, "Save and play"), btn("", "Cancel", onCancel)));
}

/** One stored answer, opened from another screen. */
async function review(el, a, exit) {
  fill(el, h("div.load", { role: "status" }, h("p", "Opening the hand"), h("div.bar", h("i", { style: { width: "30%" } }))));
  try {
    const d = await replay(a);
    if (!el.isConnected) return;
    const e = { d, i: Math.min(a.a, d.acts.length - 1), a, g: grade(d, Math.min(a.a, d.acts.length - 1)) };
    fill(el, h("div.pr.split.done", h("div.pr-bar", h("b.pr-name", "Hand from your history")), h("div.pr-stage", h("div.pr-spot", h("b", d.title), h("span.soft", story(d))), pokerTable(d)), h("div.pr-side.split-side", feedback(e)), h("div.pr-dock", told(e), btn(".main", "Back to practice", exit))));
  } catch (e) {
    fill(el, h("div.load", h("h2", "This hand cannot be opened"), h("p", e.message), btn("", "Back to practice", exit)));
  }
}

/**
 * opts: {drill: id} | {spec, by} | {spot: a stored answer without its choice, to be played and then followed by others like it} | {mode: "endless" | "review" | "hand"} | {attempt} | {} for the list.
 */
export async function show(el, opts = {}) {
  const exit = () => {
    current?.stop();
    current = null;
    picker(el);
  };
  if (opts.attempt) review(el, opts.attempt, exit);
  else if (opts.spot) {
    let dealt = false;
    const make = async (opt) => {
      const d = await (dealt ? similar(opts.spot, opt) : replay(opts.spot, { signal: opt.signal }));
      dealt = true;
      return d;
    };
    start(el, { mode: "drill", d: { id: opts.spot.d || "example", street: opts.spot.s, make }, title: "From the tutor", exit });
  }
  else if (opts.mode === "review" && !cards().length) {
    picker(el);
    toast("Nothing to review yet. Missed spots collect here.");
  } else if (["endless", "review", "hand"].includes(opts.mode)) start(el, { mode: opts.mode, title: { endless: "Endless", review: "Review", hand: "Full hand" }[opts.mode], exit });
  else if (opts.drill || opts.spec) {
    let d;
    let why = "That drill is not there any more.";
    if (opts.spec) {
      const v = validateSpec(opts.spec);
      if (v.ok) d = customDrill(v.spec, saveSpec(v.spec, opts.by || "me"));
      else why = v.error;
    } else d = drill(opts.drill);
    if (d && d.available !== false) start(el, { mode: "drill", d, title: d.name, exit });
    else {
      picker(el);
      toast(d ? d.error || "The solved flops for this drill are not available yet." : why);
    }
  } else picker(el);
  return () => {
    current?.stop();
    current = null;
  };
}
