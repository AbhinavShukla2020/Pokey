// "Play the whole range": one decision on a stored flop, or on a turn after one, and the player says what every hand does: by kinds of hand with no sizes
// (the quick way: bet, check or both), by kinds with sizes, or square by square. Judged by the value given up
// (range-score.js) and told in words what was misunderstood (range-words.js). Only stored flops with two players: range-spots.js.
import { fill, h, pct } from "./util.js";
import { go, icon } from "./app.js";
import { COMBOS, className, prettyAll } from "./cards.js";
import { SHUT_SAY, actColor, isAggro, seatsOf } from "./model.js";
import { shutPot } from "./menu.js";
import { markOf, mixFill, rangeGrid } from "./grid.js";
import { cardRow } from "./table.js";
import { libraryIndex } from "./tree.js";
import { actLabel, evs, members, mixLine, seg, stack, tutorLink } from "./study-kit.js";
import { unit } from "./setup.js";
import { waitShape } from "./waiting.js";
import { roughness } from "./tutor-facts.js";
import { KINDS, MIX, manyOf, beside, blind, judge, levelOf, lineup, plain, telling } from "./range-score.js";
import { keep, kept as past } from "./range-progress.js";
import { sureEntry } from "./drills.js";
import { onlySure, lateOwn } from "./trust.js";
import { deal, jobs, keyOf, potsOf, similarTo, spotAt, turnsOf, usable } from "./range-spots.js";
import { explain } from "./range-words.js";
import { styles } from "./range-style.js";

const BLANK = -1;
/** A turn is not asked about where so much of the range has no sure answer. */
const UNSURE = 0.35;
const DID = { f: "folded", x: "checked", c: "called", b: "bet", r: "raised" };
/** "bet 33%", "raise to 8.65": an action in the middle of a sentence. */
const inText = (a, pot) => actLabel(a, { pot }).replace(/^./, (c) => c.toLowerCase());
const did = (a, pot) => (a.any ? DID[a.t] : a.allin ? "went all-in" : a.t === "b" ? `bet ${actLabel(a, { pot }).slice(4)}` : DID[a.t]);

const ING = (a, pot) => (a.any ? (a.t === "b" ? "Betting" : "Raising") : a.allin ? "Going all-in" : a.t === "b" ? `Betting ${actLabel(a, { pot }).slice(4)}` : { f: "Folding", x: "Checking", c: "Calling", r: "Raising" }[a.t]);


/** The way to the decision in a sentence or two, for `names` [out of position, in position]. */
export function storyOf(e, s, names) {
  const [me, foe] = [names[s.side], names[1 - s.side]];
  const now = s.pot ?? e.pot;
  const pot = `${unit().chips(now)} in the pot`;
  const facing = s.facing && (s.facing.allin ? "goes all-in" : `bets ${actLabel(s.facing, { pot: now }).slice(4)}`);
  if (s.card) {
    const size = s.before && actLabel(s.before, { pot: e.pot }).slice(4);
    const flop = !s.before ? "The flop was checked through." : s.side ? `You bet ${size} on the flop and ${foe} called.` : `${foe} bet ${size} on the flop and you called.`;
    return `You are ${me}, ${pot}. ${flop} Now ${s.facing ? `you check and ${foe} ${facing}` : s.side ? `${foe} checks to you` : "you act first"}.`;
  }
  return s.facing ? `You are ${me}, ${pot}. ${s.side ? `${foe} ${facing}` : `You check and ${foe} ${facing}`}.` : `You are ${me}, ${pot}. ${s.side ? `${foe} checks to you` : `You act first, before ${foe}`}.`;
}

export async function show(el, opt = {}) {
  fill(el, waitShape("Play the whole range", "Opening the solved flops"));
  const [list] = await Promise.all([libraryIndex(), styles()]);
  let run = 0;
  let pot = opt.match || "";
  const named = opt.id && list.find((e) => e.id === opt.id);
  // A flop asked for by name is dealt whatever Practice keeps to by itself.
  const pool = usable(list);
  const mine = () => (pot ? usable(list, true).filter((e) => e.match === pot) : pool);
  const back = h("button.btn.quiet.back", { type: "button", "aria-label": "Back", onclick: () => (opt.from ? history.back() : go("practice")) }, icon("M14.5 5.5L8 12l6.5 6.5"));
  const pots = potsOf(pool);
  const body = h("div.rp-body");
  const turns = lateOwn("turn"); // no turns unless every hand on them can have a grade
  let street = opt.street === 2 && turns ? 2 : 1;
  const streets = turns && seg([[1, "Flop"], [2, "Turn"]], street, (v) => ((street = v), next()), "Which street");
  const picker = h("select.rp-pot", { "aria-label": "Which pot" });
  const drawPicker = () => {
    const all = pot && !pots.some((p) => p.match === pot) ? [...pots, ...potsOf(mine())] : pots;
    fill(picker, h("option", { value: "" }, "Any pot"), all.map((p) => h("option", { value: p.match, selected: p.match === pot }, `${p.who}, ${p.pot_type}${p.note ? `, ${p.note}` : ""}`)));
  };
  picker.addEventListener("change", () => ((pot = picker.value), next()));
  drawPicker();
  fill(el, h("div.rp", h("div.rp-top", back, h("h1", "Play the whole range"), pots.length > 0 && h("div.rp-pick", streets, picker)), body));

  const nothing = (title, text, again) => fill(body, h("div.load", h("h2", title), h("p", text), h("div.wrap", again && h("button.btn.main", { type: "button", onclick: again }, "Try again"), h("button.btn", { type: "button", onclick: () => go("practice") }, "Other practice"))));
  /** Deals until there is something to decide: where one action with every hand is as good as any, nothing would be learned. */
  async function next() {
    const id = ++run;
    const from = mine();
    if (!jobs(from).length) {
      const name = pot && potsOf(list.filter((e) => e.match === pot))[0];
      return nothing("No solved flop to play here", `${name ? `There is no solved flop for ${name.who}, ${name.pot_type}, that this can be played on.` : "No flop is stored that this can be played on yet."} Ranges are only judged by fully solved flops with two players, never by a rough solve.`);
    }
    const keys = past().map((x) => x.k);
    const tried = [];
    if (street === 2) return nextTurn(from, id, keys);
    let last = null;
    for (let n = 0; n < 8; n++) {
      const x = deal(from, { past: [...keys, ...tried] });
      last = await open(x, id, n < 7);
      if (last !== "dull") return;
      tried.push(keyOf(x));
    }
  }
  /**
   * Turns are solved on this device, a few seconds each, so everything that can be asked about one is looked at before another card is. `at`: {e, s} of a turn before:
   * another card of the same way.
   */
  async function nextTurn(from, id, keys, at) {
    fill(body, h("div.load", h("p", { role: "status" }, "Solving a turn on this device. It takes a few seconds.")));
    try {
      for (let n = 0; n < 4; n++) {
        const e = at?.e || deal(from, { past: keys }).e;
        const list = await turnsOf(e, { like: at?.s, avoid: at ? [at.s.card] : [] });
        if (id !== run) return;
        const job = (x) => [x.s.side, !!x.s.facing].join();
        const l = list.map((x) => [(at && job(x) !== job(at)) + keys.includes(keyOf(x)) + Math.random(), x]).sort((a, b) => a[0] - b[0]);
        for (const [, x] of l) if ((await open(x, id, true)) !== "dull") return;
        if (id !== run) return;
      }
      nothing("No turn with a real decision came up", "On the ones tried, the whole range could do the same thing.", next);
    } catch (e) {
      if (id === run) nothing("That turn was not solved", `${e.message} No rougher answer is used in its place.`, () => nextTurn(from, ++run, keys, at));
    }
  }
  /** Shows a decision. `choosy`: "dull" instead where nothing can go wrong. */
  async function open(x, id = ++run, choosy = false) {
    if (id !== run) return;
    if (!body.querySelector(".load")) fill(body, h("div.load", h("p", { role: "status" }, "Opening a solved flop")));
    let l;
    try {
      l = lineup(await spotAt(x.e, x.s.steps));
    } catch (e) {
      if (id === run) nothing("That flop did not arrive", `${e.message} No rougher answer is used in its place.`, () => open(x));
      return;
    }
    if (id !== run) return;
    if (choosy && (!telling(plain(l)) || l.hands.reduce((t, y) => t + (y.marks.every((m) => m.open) ? y.w : 0), 0) > UNSURE)) return "dull";
    ask(x, l, blankPaint());
    document.getElementById("main")?.scrollTo?.(0, 0);
    scrollTo(0, 0);
  }

  const blankPaint = () => new Int8Array(COMBOS.length).fill(BLANK);

  /* ---------- the question ---------- */

  function ask(x, full, paint) {
    const quick = view === "quick";
    const l = quick ? plain(full) : full;
    const began = Date.now();
    const names = x.e.seats.map((s) => seatsOf(x.e)[s]);
    const { acts } = l;
    const one = acts.filter(isAggro).length === 1;
    /** Short enough for a button in a row. */
    const label = (a) => (a.allin ? "All-in" : a.t === "r" && one ? "Raise" : actLabel(a, { pot: l.pot }).replace("Raise to", "Raise"));
    const kinds = KINDS.map(([id, name]) => ({ id, name, hands: l.hands.filter((y) => y.kind === id) })).filter((k) => k.hands.length).map((k) => ({ ...k, w: k.hands.reduce((t, y) => t + y.w, 0) }));
    const there = new Map(l.hands.map((y) => [y.c, y]));
    let brush = acts.findIndex(isAggro) < 0 ? 0 : acts.findIndex(isAggro);
    let undo = [];
    const saveStep = () => (undo.push(paint.slice()), undo.length > 40 && undo.shift());

    const share = (hands) => {
      const f = acts.map(() => 0);
      let [all, blank] = [0, 0];
      for (const y of hands) {
        all += y.w;
        if (paint[y.c] === MIX && l.mix) l.mix.forEach((i) => (f[i] += y.w / 2));
        else paint[y.c] < 0 ? (blank += y.w) : (f[paint[y.c]] += y.w);
      }
      return { f: f.map((v) => v / (all || 1)), blank: blank / (all || 1) };
    };
    const reach = l.d.view.reach[l.d.view.player];
    const top = reach.reduce((a, b) => Math.max(a, b), 0);
    const live = (k) => members(k).filter((c) => there.has(c));
    const cells = (k) => {
      const cs = live(k);
      if (!cs.length) return null;
      const s = share(cs.map((c) => there.get(c)));
      const said = [...acts.map((a, i) => s.f[i] > 0.004 && `${label(a)} ${pct(s.f[i])}`), s.blank > 0.004 && (s.blank > 0.99 ? "left blank" : `blank ${pct(s.blank)}`)].filter(Boolean).join(", ");
      return { fill: mixFill(s.f, acts), weight: Math.max(0.35, Math.min(1, cs.reduce((t, c) => t + reach[c], 0) / cs.length / top)), title: said, loud: true };
    };
    const grid = rangeGrid({ cells, tips: false, label: "Your range. Paint it with the chosen action" });
    grid.classList.add("rp-paint");
    let stroke = null; // {to, done}
    const dab = (k) => {
      const cs = live(k);
      if (!stroke || stroke.done.has(k) || !cs.length) return;
      stroke.done.add(k);
      if (stroke.to === null) stroke.to = cs.every((c) => paint[c] === brush) ? BLANK : brush;
      cs.forEach((c) => (paint[c] = stroke.to));
      draw();
    };
    const cellAt = (e) => { const b = document.elementFromPoint(e.clientX, e.clientY)?.closest?.("button[data-k]"); return b && grid.contains(b) ? +b.dataset.k : null; };
    grid.addEventListener("pointerdown", (e) => {
      if (e.button) return;
      const k = cellAt(e);
      if (k === null) return;
      saveStep();
      stroke = { to: null, done: new Set() };
      try { grid.setPointerCapture(e.pointerId); } catch { /* the pointer may be gone already */ }
      dab(k);
    });
    grid.addEventListener("pointermove", (e) => { const k = stroke && cellAt(e); if (k !== null && stroke) dab(k); });
    ["pointerup", "pointercancel"].forEach((t) => grid.addEventListener(t, () => (stroke = null)));
    grid.addEventListener("click", (e) => { // from the keyboard: a pointer has painted already
      const b = !e.detail && e.target.closest("button");
      if (b) saveStep(), (stroke = { to: null, done: new Set() }), dab(+b.dataset.k), (stroke = null);
    });

    const brushes = h("div.rp-brush", { role: "group", "aria-label": "Paint with" }, acts.map((a, i) => h("button", { type: "button", style: { "--c": actColor(a, acts) }, onclick: () => ((brush = i), draw()) }, h("i", { "data-m": markOf(a) }), h("span", label(a)))));
    const rows = kinds.map((k) => {
      const bar = h("span.rp-mix");
      const name = h("div.rp-name", h("b", k.name), h("small.num", k.w < 0.005 ? "<1%" : pct(k.w)), bar);
      const all = (i) => k.hands.every((y) => paint[y.c] === i);
      const btn = (i, text, more) => h("button", { type: "button", "aria-label": `${k.name}: ${text}`, ...more, onclick: () => {
        saveStep();
        const off = all(i);
        k.hands.forEach((y) => (paint[y.c] = off ? BLANK : i));
        draw();
      } }, text);
      const bs = acts.map((a, i) => btn(i, label(a), { "data-m": markOf(a), style: { "--c": actColor(a, acts) } }));
      const both = l.mix && btn(MIX, "Mixed", { class: "rp-both", style: { "--c": actColor(acts[l.mix[1]], acts), "--c2": actColor(acts[l.mix[0]], acts) } });
      return { k, bar, bs, both, all, el: h("li", { "data-kind": k.id }, name, h("div.rp-acts", { role: "group", "aria-label": k.name }, bs, both)) };
    });
    const back = h("button.btn.small", { type: "button", onclick: () => { if (undo.length) paint.set(undo.pop()); draw(); } }, "Undo");
    const clear = h("button.btn.small", { type: "button", onclick: () => { saveStep(); paint.fill(BLANK); draw(); } }, "Clear");
    const line = h("div.rp-line");
    const rest = label(acts[l.rest]).toLowerCase();
    const note = h("p.rp-note.soft");
    const done = h("button.btn.main.rp-done", { type: "button", onclick: () => result(x, full, l, paint, Date.now() - began) }, "Check my range");
    function draw() {
      grid.paint();
      [...brushes.children].forEach((b, i) => b.setAttribute("aria-pressed", String(i === brush)));
      for (const r of rows) {
        const s = share(r.k.hands);
        const both = !!r.both && r.all(MIX);
        r.both?.setAttribute("aria-pressed", String(both));
        r.bs.forEach((b, i) => b.setAttribute("aria-pressed", both ? "false" : s.f[i] > 0.995 ? "true" : s.f[i] > 0.004 ? "mixed" : "false"));
        r.el.classList.toggle("blank", s.blank > 0.995);
        fill(r.bar, !both && s.blank < 0.995 && Math.max(...s.f) < 0.995 && stack(s.f, acts));
      }
      const s = share(l.hands);
      fill(line, mixLine(s.f.map((f, i) => f + (i === l.rest ? s.blank : 0)), acts, l.pot));
      note.textContent = s.blank > 0.995 ? `Hands you leave blank ${rest === "fold" ? "fold" : "check"}.` : s.blank > 0.004 ? `${pct(s.blank)} still blank: ${rest === "fold" ? "those fold" : "those check"}.` : "Every hand has a play.";
      back.disabled = !undo.length;
      clear.disabled = s.blank > 0.995;
    }
    const views = h("div.rp-views", { "data-view": view }, h("div.rp-kinds", h("ul", rows.map((r) => r.el))), h("div.rp-chart", grid, brushes, h("p.rp-key.soft", notIn())));
    fill(body, situation(x, l, names, l.mix ? "Bet, check, or some of both?" : "What does each hand do?"),
      h("div.rp-tools", h("div.rp-tab", seg([["quick", "Quick"], ["kinds", "Sizes"], ["chart", "By hand"]], view, (v) => {
        const other = quick !== (v === "quick"); // without sizes it is another question
        view = v;
        other ? ask(x, full, blankPaint()) : (views.dataset.view = v);
      }, "How to answer")), h("div.wrap", back, clear)),
      views, h("div.rp-foot", line, note, done));
    draw();
  }
  let view = "quick";
  /** What a gray square is, beside every chart of this page. */
  const notIn = () => h("span.rp-not", { title: "Folded or played another way earlier, or a card of it is on the board" }, h("i"), h("span", "Not in range here"));

  function situation(x, l, names, question) {
    return h("header.rp-spot", cardRow(l.board), h("div", h("p.rp-title.soft", `${names[0]} vs ${names[1]}, ${x.e.pot_type}${x.e.note ? `, ${x.e.note}` : ""}`), h("p.rp-story", storyOf(x.e, x.s, names)), question && h("h2", question)));
  }

  /* ---------- the answer ---------- */

  function result(x, full, l, paint, ms) {
    const id = ++run;
    const names = x.e.seats.map((s) => seatsOf(x.e)[s]);
    const foe = names[1 - x.s.side];
    const { acts } = l;
    const r = judge(l, paint);
    const k = keyOf(x);
    const before = past().filter((y) => y.k === k).at(-1);
    // The levels were measured on flops only. On a turn there are the marks of the hands and the cost, and no word for the whole until it is measured too.
    const how = x.s.card ? null : levelOf(l, r.lost);
    const kinds = beside(l, r);
    // In a pot the solver is not sure enough of (trust.js) the two ranges are only shown next to each other: no mark, no cost, and nothing is kept.
    const judged = sureEntry(x.e) || !onlySure();
    if (judged) keep({ k, l: Math.round(r.lost * 1e5) / 1e5, r: Math.round(r.right * 1000) / 1000, ...(how && { v: how.n }), s: x.s.card ? 2 : 1, o: kinds.filter((y) => y.say === "off").map((y) => y.id), ms });
    const flat = blind(l);
    const u = unit();
    const per = r.lost * l.pot * 100;
    const dearest = [...kinds].filter((y) => y.say === "off").sort((a, b) => b.lost - a.lost)[0];
    const off = [...kinds].filter((y) => y.w >= 0.02).map((y) => ({ y, d: Math.abs(y.mine[l.rest] - y.solver[l.rest]) })).sort((a, b) => b.d - a.d)[0];
    const inBb = (n) => (u.money ? u.say(n) : `${n < 10 ? n.toFixed(1) : n.toFixed(0)} bb`);
    const cost = inBb(per);
    const lines = [
      !how ? per >= 0.05 && "That is what these choices give up against the solver's." : how.n === 0 ? "Next to nothing given up." : `It costs you about ${cost} for every 100 hands you play here.`,
      dearest && dearest.lost * l.pot * 100 >= 0.05 && `The most expensive part: ${dearest.name.toLowerCase()}, about ${inBb(dearest.lost * l.pot * 100)} of it.`,
      how?.n > 1 && r.lost > flat.lost * 1.05 && `${ING(acts[flat.i], l.pot)} with every single hand would have lost you less.`,
      before && `Last time on this flop: ${before.l > r.lost + 1e-5 ? "worse than this" : before.l < r.lost - 1e-5 ? "better than this" : "the same"}.`,
    ];
    const count = `${pct(r.right)} of your hands played right, ${pct(r.wrong)} wrong${r.open > 0.005 ? `, ${pct(r.open)} not judged because the solution cannot tell` : ""}. Where two plays are worth the same, either is right.`;
    // Far from the solver's shares and yet not wrong: that has to be said, or the two charts look like an error.
    const agg = (m) => m.reduce((t, f, i) => t + (isAggro(acts[i]) ? f : 0), 0);
    const [mineUp, theirUp] = [agg(r.mix), agg(r.solver)];
    const word = acts.some((a) => a.t === "b") ? "bet" : "raise";
    const loose = how?.n < 2 && Math.abs(mineUp - theirUp) > 0.15 && `You ${word} ${mineUp > theirUp ? "far more" : "far less"} often than the solver, and that is fine here: most of those hands earn about the same either way.`;

    const rough = roughness({ key: `${x.e.id}|`, entry: x.e, title: x.e.pot_type, street: x.s.card ? 2 : 1 });
    const cellBox = h("div.rp-cell", { "aria-live": "polite" });
    let look = judged && r.wrong > 0.004 ? "cost" : "solver";
    let only = null; // the hands of one misunderstanding
    let picked = null;
    const by = new Map(); // a hand that was to do both stands twice, as two halves
    r.hands.forEach((y) => by.set(y.c, [...(by.get(y.c) || []), y]));
    const reach = l.d.view.reach[l.d.view.player];
    const top = reach.reduce((a, b) => Math.max(a, b), 0);
    const inCell = (c) => members(c).flatMap((y) => by.get(y) || []);
    const lostIn = (hs) => hs.reduce((t, y) => t + y.w * y.loss, 0) / (hs.reduce((t, y) => t + y.w, 0) || 1);
    const most = Math.max(...Array.from({ length: 169 }, (_, c) => lostIn(inCell(c))), 1e-9);
    const cells = (c) => {
      const hs = inCell(c);
      if (!hs.length) return null;
      const f = acts.map(() => 0);
      let all = 0;
      for (const y of hs) {
        all += y.w;
        look === "solver" ? y.freq.forEach((q, i) => (f[i] += q * y.w)) : (f[y.i] += y.w);
      }
      const weight = Math.max(0.35, Math.min(1, hs.reduce((t, y) => t + reach[y.c], 0) / hs.length / top));
      const dim = !!only && !hs.some((y) => only.has(y.c));
      const loss = lostIn(hs);
      if (look === "cost") return { weight: 1, dim, fill: loss > 0 ? `linear-gradient(color-mix(in oklab,var(--rp-cost) ${Math.round(25 + 75 * Math.sqrt(loss / most))}%,var(--panel)) 0 100%)` : "var(--rp-fine)", title: loss > 0 ? `costs ${evs(loss)} a hand` : "no loss" };
      return { weight, dim, fill: mixFill(f.map((q) => q / all), acts), title: acts.map((a, i) => f[i] / all > 0.004 && `${actLabel(a, { pot: l.pot })} ${pct(f[i] / all)}`).filter(Boolean).join(", ") };
    };
    const grid = rangeGrid({ cells, tips: true, label: "Your range against the solver's", onPick: (c) => ((picked = c), hand()) });
    const key = h("p.rp-key.soft");
    const sides = h("dl.rp-sides", [["You", r.mix], ["Solver", r.solver]].map(([t, m]) => h("div", h("dt", t), h("dd", mixLine(m, acts, l.pot)))));
    function chart() {
      grid.paint();
      fill(key, h("span", only ? "Only the hands of that mistake are lit." : look === "cost" ? "The redder, the more the hand gave up. Tap one for its numbers." : look === "you" ? "What you chose." : "How often the solver does each. Tap a hand for its numbers."), " ", notIn());
    }
    const tabs = seg([judged && ["cost", "What it cost"], ["you", "You"], ["solver", "Solver"]].filter(Boolean), look, (v) => ((look = v), chart()), "Chart");
    /** One square: every suit of it with what was done and what it is worth. Suits that are played alike stand together. */
    function hand() {
      const hs = picked === null ? [] : inCell(picked);
      if (!hs.length) return fill(cellBox, picked !== null && h("p.soft", `${className(picked)} is not in your range here.`));
      const rows = new Map();
      for (const y of hs) {
        const key2 = [y.i, y.wrong, y.open, y.freq.map((f) => Math.round(f * 20)), Math.round(y.loss * 20)].join();
        rows.set(key2, [...(rows.get(key2) || []), y]);
      }
      const l2 = [...rows.values()].sort((a, b) => b[0].loss - a[0].loss);
      const more = l2.length > 4;
      fill(cellBox, h("h3", className(picked)), h("ul", l2.slice(0, 4).map((ys) => {
        const y = ys[0];
        const says = !judged ? "" : y.open ? "The solution cannot tell." : !y.wrong ? "Right." : `Costs ${evs(ys.reduce((t, z) => t + z.loss, 0) / ys.length)}.`;
        return h("li", h("span.rp-cards", ys.slice(0, 3).map((z) => cardRow([...COMBOS[z.c]].reverse(), { small: true })), ys.length > 3 && h("small.soft", `+${ys.length - 3}`)), h("span", h("b", { class: y.open ? "soft" : y.wrong ? "bad" : "ok" }, says), ` You ${did(acts[y.i], l.pot)}${y.half ? " half of the time" : ""}.`), mixLine(y.freq, acts, l.pot));
      })), more && h("p.soft.small", "Its other suits are played in other ways still."), h("p.soft.small", "The bar is what the solver does."));
    }

    const lessons = h("div.rp-lessons", judged && r.wrong > 0.004 ? h("div.load", h("p", "Looking for what went wrong")) : null);
    const facts = (more = []) => [
      `${names[0]} vs ${names[1]}, ${x.e.pot_type}, board ${prettyAll(l.board)}, pot ${l.pot} bb. ${storyOf(x.e, x.s, names)} The player said what the whole range does, and was judged by the value given up, not by how often.`,
      `Given up on average: ${(100 * r.lost).toFixed(2)}% of the pot for each hand. ${count}`,
      `The player's range: ${acts.map((a, i) => `${inText(a, l.pot)} ${pct(r.mix[i])}`).join(", ")}. The solver's: ${acts.map((a, i) => `${inText(a, l.pot)} ${pct(r.solver[i])}`).join(", ")}.`, ...more];
    const place = { flop: x.e.id, steps: x.s.steps };
    const turn = (at) => nextTurn(mine(), ++run, past().map((y) => y.k), at);
    const again = h("div.rp-next", x.s.card ? h("button.btn.main", { type: "button", onclick: () => turn(x) }, "Another turn card") : h("button.btn.main", { type: "button", onclick: alikeOne }, "Try a similar flop"),
      turns && !x.s.card && h("button.btn", { type: "button", onclick: () => turn({ e: x.e, s: { card: "", steps: [], side: x.s.side } }) }, "Go on to a turn"),
      h("button.btn", { type: "button", onclick: () => ask(x, full, paint.slice()) }, "Fix my range"), h("button.btn", { type: "button", onclick: next }, "Another spot"), h("button.btn", { type: "button", onclick: () => go("study", { mode: "flops", id: x.e.id, steps: x.s.steps }) }, "Open in Study"));
    async function alikeOne() {
      const s = similarTo(usable(list, true), x, past().map((y) => y.k));
      if (!s) return nothing("This is the only one", "No other solved flop has this decision in this pot. Nothing rougher is dealt instead.", null);
      await open(s);
    }
    const SAY = { right: ["ok", "Right"], either: ["ok", "Either is fine"], close: ["", "Close"], off: ["bad", "Off"], open: ["", "Not judged"] };
    const table = h("section.rp-beside", h("h3", "You and the solver"), h("ul", kinds.map((y) => h("li", { "data-kind": y.id, "data-say": y.say },
      h("b", y.name), judged && h("span.rp-tag", { class: SAY[y.say][0] }, SAY[y.say][1], y.say === "off" && y.lost * l.pot * 100 >= 0.05 && h("small.num", ` ${inBb(y.lost * l.pot * 100)}`)),
      h("small", "You"), stack(y.mine, acts), h("small", "Solver"), stack(y.solver, acts)))),
      h("p.rp-legend.soft", acts.map((a) => h("span", h("i", { style: { background: actColor(a, acts) } }), actLabel(a, { pot: l.pot })))));
    fill(body, situation(x, l, names),
      !judged ? h("section.rp-verdict", { "aria-live": "polite" }, h("h2", off?.d >= 0.3 ? `You differ most with ${manyOf(off.y.id)}` : "No clear difference"), h("p", off?.d >= 0.3 ? `You ${acts[l.rest].t === "f" ? "fold" : "check"} ${pct(off.y.mine[l.rest])} of them, the solver about ${Math.round(off.y.solver[l.rest] * 20) * 5}%.` : "You and the solver do much the same with every common kind of hand."), h("p.soft.small", "The solver is not exact enough in this pot to call a play right or wrong. So you see where you differ, and nothing is counted."), rough && h("p.soft.small", rough))
      : h("section.rp-verdict", { "data-tone": how?.tone, "aria-live": "polite" }, h("h2", how ? how.say : per < 0.05 ? "It costs you next to nothing" : `It costs about ${cost} for every 100 hands`), h("p", lines.filter(Boolean).join(" ")), h("p.soft.small", count), rough && h("p.soft.small", rough), loose && h("p.small", loose)),
      h("div.rp-two", h("div", lessons, table, again), h("div.rp-side", sides, tabs, grid, key, cellBox)));
    chart();
    document.getElementById("main")?.scrollTo?.(0, 0);
    scrollTo(0, 0);
    if (!judged) return;
    if (r.wrong > 0.004) explain(l, r, foe).then((all) => {
      if (id !== run) return;
      if (!all.length) return fill(lessons, h("p.soft", "Your errors are small and spread out. There is no single thing to fix."));
      const lit = [];
      fill(lessons, h("h3", !how ? "What cost the most" : how.n < 2 ? (all.length > 1 ? "What is left to fix" : "One thing left to fix") : all.length > 1 ? "What you got wrong" : "The thing you got wrong"), h("ol", all.map((f, n) => {
        const y = f.x;
        const top2 = y.freq.indexOf(Math.max(...y.freq));
        const b = h("button.btn.small", { type: "button", "aria-pressed": "false", onclick: () => {
          const on = b.getAttribute("aria-pressed") !== "true";
          lit.forEach((z) => z.setAttribute("aria-pressed", "false"));
          b.setAttribute("aria-pressed", String(on));
          only = on ? new Set(f.hands.map((z) => z.c)) : null;
          chart();
          if (on && innerWidth < 981) grid.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion:reduce)").matches ? "auto" : "smooth" });
        } }, "Show the hands");
        lit.push(b);
        return h("li.panel", h("h4", f.title), h("p", f.why),
          h("div.rp-eg", cardRow([...COMBOS[f.x.c]].reverse(), { small: true }), h("p.small", `You ${did(acts[y.i], l.pot)}${y.half ? " half of the time" : ""}. The solver ${mostly(y.freq[top2])} ${does(acts[top2], l.pot)}. ${partSay(f.part, all.length)}${f.part * per >= 0.05 ? ` That is about ${inBb(f.part * per)} for every 100 hands.` : ""}`)),
          h("div.wrap", b, tutorLink(() => ({ kind: "topic", title: f.title, place, opener: "Why is that wrong, and how do I tell at the table?", facts: facts([
            `This part of the mistake: ${f.title} ${f.why} It is ${pct(f.part)} of all that was given up.`,
            `Hands that went wrong there: ${f.hands.slice(0, 12).map((z) => `${prettyAll([...COMBOS[z.c]].reverse())} (${inText(acts[z.i], l.pot)}, ${z.ev.map((e, i) => `${inText(acts[i], l.pot)} is worth ${e.toFixed(2)} bb`).join(", ")})`).join("; ")}.`]) }))));
      })));
    }).catch((e) => {
      console.error(e);
      if (id === run) fill(lessons, h("p.soft", "The reasons could not be worked out. The chart still shows where it went wrong."));
    });
    else if (!how || how.n === 0) fill(lessons, h("p", how ? "Nothing to fix here. Try another flop." : "No hand here lost anything worth fixing."));
  }

  if (opt.id && !named) nothing("That flop is not stored", "Only fully solved flops can be played this way.");
  else if (named && !usable([named], true).length) nothing("This flop is not graded", shutPot(named.match) ? SHUT_SAY : "It was solved with a single bet size on the river, so it is there to look at in Study only.");
  else if (named) {
    const s = jobs([named]).find((y) => y.s.steps.join() === (opt.steps || []).join()) || null;
    if (s) await open(s);
    else nothing("Nothing to decide there", "The whole range does the same thing at this place, or the solver hardly ever gets there.");
  } else await next();
  return () => void run++;
}

const does = (a, pot) => (a.any ? (a.t === "b" ? "bets" : "raises") : a.allin ? "goes all-in" : a.t === "b" ? `bets ${actLabel(a, { pot }).slice(4)}` : { f: "folds", x: "checks", c: "calls", r: "raises" }[a.t]);
const mostly = (f) => (f > 0.9 ? "always" : f > 0.6 ? "mostly" : "most often").replace("always", "nearly always");
const partSay = (p, n) => (p > 0.85 ? "Nearly all you gave up went here." : p > 0.6 ? "Most of what you gave up went here." : p > 0.4 ? "About half of what you gave up went here." : p > 0.25 ? "About a third of what you gave up went here." : n > 1 ? "A smaller part of what you gave up." : "");
