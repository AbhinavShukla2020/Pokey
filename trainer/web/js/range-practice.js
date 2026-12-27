// "Play the whole range": one flop decision, and the player says what every hand does, by kinds of hand or square by square. Judged by the value given up
// (range-score.js) and told in words what was misunderstood (range-words.js). Only stored flops with two players: range-spots.js.
import { fill, h, pct } from "./util.js";
import * as store from "./store.js";
import { go, icon } from "./app.js";
import { COMBOS, className, prettyAll } from "./cards.js";
import { actColor, isAggro, seatsOf } from "./model.js";
import { markOf, mixFill, rangeGrid } from "./grid.js";
import { cardRow } from "./table.js";
import { libraryIndex } from "./tree.js";
import { actLabel, evs, members, mixLine, seg, stack, tutorLink } from "./study-kit.js";
import { unit } from "./setup.js";
import { waitShape } from "./waiting.js";
import { roughness } from "./tutor-facts.js";
import { KINDS, blind, judge, levelOf, lineup, telling } from "./range-score.js";
import { deal, jobs, keyOf, potsOf, similarTo, spotAt, usable } from "./range-spots.js";
import { explain } from "./range-words.js";
import { styles } from "./range-style.js";

const BLANK = -1;
const DID = { f: "folded", x: "checked", c: "called", b: "bet", r: "raised" };
/** "bet 33%", "raise to 8.65": an action in the middle of a sentence. */
const inText = (a, pot) => actLabel(a, { pot }).replace(/^./, (c) => c.toLowerCase());
const did = (a, pot) => (a.allin ? "went all-in" : a.t === "b" ? `bet ${actLabel(a, { pot }).slice(4)}` : DID[a.t]);

const ING = (a, pot) => (a.allin ? "Going all-in" : a.t === "b" ? `Betting ${actLabel(a, { pot }).slice(4)}` : { f: "Folding", x: "Checking", c: "Calling", r: "Raising" }[a.t]);

const KEPT = 60;
const past = () => store.get("meta", "range-paint")?.list || [];
/** One line a range: {t, k: flop and place, l: share of the pot given up, r: share of hands right}. */
const keep = (k, r) => store.put("meta", "range-paint", { kind: "range-paint", list: [...past(), { t: Date.now(), k, l: Math.round(r.lost * 1e5) / 1e5, r: Math.round(r.right * 1000) / 1000 }].slice(-KEPT) });

/** The way to the decision in a sentence or two, for `names` [out of position, in position]. */
export function storyOf(e, s, names) {
  const [me, foe] = [names[s.side], names[1 - s.side]];
  const pot = `${unit().chips(e.pot)} in the pot`;
  const facing = s.facing && (s.facing.allin ? "goes all-in" : `bets ${actLabel(s.facing, { pot: e.pot }).slice(4)}`);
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
  const picker = h("select.rp-pot", { "aria-label": "Which pot" });
  const drawPicker = () => {
    const all = pot && !pots.some((p) => p.match === pot) ? [...pots, ...potsOf(mine())] : pots;
    fill(picker, h("option", { value: "" }, "Any pot"), all.map((p) => h("option", { value: p.match, selected: p.match === pot }, `${p.who}, ${p.pot_type}${p.note ? `, ${p.note}` : ""}`)));
  };
  picker.addEventListener("change", () => ((pot = picker.value), next()));
  drawPicker();
  fill(el, h("div.rp", h("div.rp-top", back, h("h1", "Play the whole range"), pots.length > 0 && picker), body));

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
    let last = null;
    for (let n = 0; n < 8; n++) {
      const x = deal(from, { past: [...keys, ...tried] });
      last = await open(x, id, n < 7);
      if (last !== "dull") return;
      tried.push(keyOf(x));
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
    if (choosy && !telling(l)) return "dull";
    ask(x, l, blankPaint());
    document.getElementById("main")?.scrollTo?.(0, 0);
    scrollTo(0, 0);
  }

  const blankPaint = () => new Int8Array(COMBOS.length).fill(BLANK);

  /* ---------- the question ---------- */

  function ask(x, l, paint) {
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
        paint[y.c] < 0 ? (blank += y.w) : (f[paint[y.c]] += y.w);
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
      const bs = acts.map((a, i) => h("button", { type: "button", "data-m": markOf(a), "aria-label": `${k.name}: ${label(a)}`, style: { "--c": actColor(a, acts) }, onclick: () => {
        saveStep();
        const off = k.hands.every((y) => paint[y.c] === i);
        k.hands.forEach((y) => (paint[y.c] = off ? BLANK : i));
        draw();
      } }, label(a)));
      return { k, bar, bs, el: h("li", { "data-kind": k.id }, name, h("div.rp-acts", { role: "group", "aria-label": k.name }, bs)) };
    });
    const back = h("button.btn.small", { type: "button", onclick: () => { if (undo.length) paint.set(undo.pop()); draw(); } }, "Undo");
    const clear = h("button.btn.small", { type: "button", onclick: () => { saveStep(); paint.fill(BLANK); draw(); } }, "Clear");
    const line = h("div.rp-line");
    const rest = label(acts[l.rest]).toLowerCase();
    const note = h("p.rp-note.soft");
    const done = h("button.btn.main.rp-done", { type: "button", onclick: () => result(x, l, paint) }, "Check my range");
    function draw() {
      grid.paint();
      [...brushes.children].forEach((b, i) => b.setAttribute("aria-pressed", String(i === brush)));
      for (const r of rows) {
        const s = share(r.k.hands);
        r.bs.forEach((b, i) => b.setAttribute("aria-pressed", s.f[i] > 0.995 ? "true" : s.f[i] > 0.004 ? "mixed" : "false"));
        r.el.classList.toggle("blank", s.blank > 0.995);
        fill(r.bar, s.blank < 0.995 && Math.max(...s.f) < 0.995 && stack(s.f, acts));
      }
      const s = share(l.hands);
      fill(line, mixLine(s.f.map((f, i) => f + (i === l.rest ? s.blank : 0)), acts, l.pot));
      note.textContent = s.blank > 0.995 ? `Hands you leave blank ${rest === "fold" ? "fold" : "check"}.` : s.blank > 0.004 ? `${pct(s.blank)} still blank: ${rest === "fold" ? "those fold" : "those check"}.` : "Every hand has a play.";
      back.disabled = !undo.length;
      clear.disabled = s.blank > 0.995;
    }
    const views = h("div.rp-views", { "data-view": view }, h("div.rp-kinds", h("ul", rows.map((r) => r.el))), h("div.rp-chart", grid, brushes));
    fill(body, situation(x, l, names, "What does each hand do?"),
      h("div.rp-tools", h("div.rp-tab", seg([["kinds", "By kind"], ["chart", "By hand"]], view, (v) => (views.dataset.view = view = v), "How to paint")), h("div.wrap", back, clear)),
      views, h("div.rp-foot", line, note, done));
    draw();
  }
  let view = "kinds";

  function situation(x, l, names, question) {
    return h("header.rp-spot", cardRow(l.board), h("div", h("p.rp-title.soft", `${names[0]} vs ${names[1]}, ${x.e.pot_type}${x.e.note ? `, ${x.e.note}` : ""}`), h("p.rp-story", storyOf(x.e, x.s, names)), question && h("h2", question)));
  }

  /* ---------- the answer ---------- */

  function result(x, l, paint) {
    const id = ++run;
    const names = x.e.seats.map((s) => seatsOf(x.e)[s]);
    const foe = names[1 - x.s.side];
    const { acts } = l;
    const r = judge(l, paint);
    const k = keyOf(x);
    const before = past().filter((y) => y.k === k).at(-1);
    keep(k, r);
    const how = levelOf(l, r.lost);
    const flat = blind(l);
    const u = unit();
    const per = r.lost * l.pot * 100;
    const cost = u.money ? u.say(per) : `${per < 10 ? per.toFixed(1) : per.toFixed(0)} bb`;
    const lines = [
      how.n === 0 ? "Next to nothing given up." : `It costs you about ${cost} for every 100 hands you play here.`,
      how.n > 1 && r.lost > flat.lost * 1.05 && `${ING(acts[flat.i], l.pot)} with every single hand would have lost you less.`,
      before && `Last time on this flop: ${before.l > r.lost + 1e-5 ? "worse than this" : before.l < r.lost - 1e-5 ? "better than this" : "the same"}.`,
    ];
    const count = `${pct(r.right)} of your hands played right, ${pct(r.wrong)} wrong${r.open > 0.005 ? `, ${pct(r.open)} not judged because the solution cannot tell` : ""}. Where two plays are worth the same, either is right.`;
    // Far from the solver's shares and yet not wrong: that has to be said, or the two charts look like an error.
    const agg = (m) => m.reduce((t, f, i) => t + (isAggro(acts[i]) ? f : 0), 0);
    const [mineUp, theirUp] = [agg(r.mix), agg(r.solver)];
    const word = acts.some((a) => a.t === "b") ? "bet" : "raise";
    const loose = how.n < 2 && Math.abs(mineUp - theirUp) > 0.15 && `You ${word} ${mineUp > theirUp ? "far more" : "far less"} often than the solver, and that is fine here: most of those hands earn about the same either way.`;

    const rough = roughness({ key: `${x.e.id}|`, entry: x.e, title: x.e.pot_type, street: 1 });
    const cellBox = h("div.rp-cell", { "aria-live": "polite" });
    let look = r.wrong > 0.004 ? "cost" : "solver";
    let only = null; // the hands of one misunderstanding
    let picked = null;
    const by = new Map(r.hands.map((y) => [y.c, y]));
    const reach = l.d.view.reach[l.d.view.player];
    const top = reach.reduce((a, b) => Math.max(a, b), 0);
    const inCell = (c) => members(c).map((y) => by.get(y)).filter(Boolean);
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
      key.textContent = only ? "Only the hands of that mistake are lit." : look === "cost" ? "The redder, the more the hand gave up. Tap one for its numbers." : look === "you" ? "What you chose." : "How often the solver does each. Tap a hand for its numbers.";
    }
    const tabs = seg([["cost", "What it cost"], ["you", "You"], ["solver", "Solver"]], look, (v) => ((look = v), chart()), "Chart");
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
        const says = y.open ? "The solution cannot tell." : !y.wrong ? "Right." : `Costs ${evs(ys.reduce((t, z) => t + z.loss, 0) / ys.length)}.`;
        return h("li", h("span.rp-cards", ys.slice(0, 3).map((z) => cardRow([...COMBOS[z.c]].reverse(), { small: true })), ys.length > 3 && h("small.soft", `+${ys.length - 3}`)), h("span", h("b", { class: y.open ? "soft" : y.wrong ? "bad" : "ok" }, says), ` You ${did(acts[y.i], l.pot)}.`), mixLine(y.freq, acts, l.pot));
      })), more && h("p.soft.small", "Its other suits are played in other ways still."), h("p.soft.small", "The bar is what the solver does."));
    }

    const lessons = h("div.rp-lessons", r.wrong > 0.004 ? h("div.load", h("p", "Looking for what went wrong")) : null);
    const facts = (more = []) => [
      `${names[0]} vs ${names[1]}, ${x.e.pot_type}, flop ${prettyAll(l.board)}, pot ${l.pot} bb. ${storyOf(x.e, x.s, names)} The player said what the whole range does, and was judged by the value given up, not by how often.`,
      `Given up on average: ${(100 * r.lost).toFixed(2)}% of the pot for each hand. ${count}`,
      `The player's range: ${acts.map((a, i) => `${inText(a, l.pot)} ${pct(r.mix[i])}`).join(", ")}. The solver's: ${acts.map((a, i) => `${inText(a, l.pot)} ${pct(r.solver[i])}`).join(", ")}.`, ...more];
    const place = { flop: x.e.id, steps: x.s.steps };
    const again = h("div.rp-next", h("button.btn.main", { type: "button", onclick: alikeOne }, "Try a similar flop"), h("button.btn", { type: "button", onclick: () => ask(x, l, blankPaint()) }, "Same flop again"),
      h("button.btn", { type: "button", onclick: () => ask(x, l, paint.slice()) }, "Fix my range"), h("button.btn", { type: "button", onclick: next }, "Another spot"), h("button.btn", { type: "button", onclick: () => go("study", { mode: "flops", id: x.e.id, steps: x.s.steps }) }, "Open in Study"));
    async function alikeOne() {
      const s = similarTo(usable(list, true), x, past().map((y) => y.k));
      if (!s) return nothing("This is the only one", "No other solved flop has this decision in this pot. Nothing rougher is dealt instead.", null);
      await open(s);
    }
    fill(body, situation(x, l, names),
      h("section.rp-verdict", { "data-tone": how.tone, "aria-live": "polite" }, h("h2", how.say), h("p", lines.filter(Boolean).join(" ")), h("p.soft.small", count), rough && h("p.soft.small", rough), loose && h("p.small", loose)),
      h("div.rp-two", h("div", lessons, again), h("div.rp-side", sides, tabs, grid, key, cellBox)));
    chart();
    document.getElementById("main")?.scrollTo?.(0, 0);
    scrollTo(0, 0);
    if (r.wrong > 0.004) explain(l, r, foe).then((all) => {
      if (id !== run) return;
      if (!all.length) return fill(lessons, h("p.soft", "Your errors are small and spread out. There is no single thing to fix."));
      const lit = [];
      fill(lessons, h("h3", how.n < 2 ? (all.length > 1 ? "What is left to fix" : "One thing left to fix") : all.length > 1 ? "What you got wrong" : "The thing you got wrong"), h("ol", all.map((f, n) => {
        const y = by.get(f.x.c);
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
          h("div.rp-eg", cardRow([...COMBOS[f.x.c]].reverse(), { small: true }), h("p.small", `You ${did(acts[y.i], l.pot)}. The solver ${mostly(y.freq[top2])} ${does(acts[top2], l.pot)}. ${partSay(f.part, all.length)}`)),
          h("div.wrap", b, tutorLink(() => ({ kind: "topic", title: f.title, place, opener: "Why is that wrong, and how do I tell at the table?", facts: facts([
            `This part of the mistake: ${f.title} ${f.why} It is ${pct(f.part)} of all that was given up.`,
            `Hands that went wrong there: ${f.hands.slice(0, 12).map((z) => `${prettyAll([...COMBOS[z.c]].reverse())} (${inText(acts[z.i], l.pot)}, ${z.ev.map((e, i) => `${inText(acts[i], l.pot)} is worth ${e.toFixed(2)} bb`).join(", ")})`).join("; ")}.`]) }))));
      })));
    }).catch((e) => {
      console.error(e);
      if (id === run) fill(lessons, h("p.soft", "The reasons could not be worked out. The chart still shows where it went wrong."));
    });
    else if (how.n === 0) fill(lessons, h("p", "Nothing to fix here. Try another flop."));
  }

  if (opt.id && !named) nothing("That flop is not stored", "Only fully solved flops can be played this way.");
  else if (named && !usable([named], true).length) nothing("This flop is not graded", "It was solved with a single bet size on the river, so it is there to look at in Study only.");
  else if (named) {
    const s = jobs([named]).find((y) => y.s.steps.join() === (opt.steps || []).join()) || null;
    if (s) await open(s);
    else nothing("Nothing to decide there", "The whole range does the same thing at this place, or the solver hardly ever gets there.");
  } else await next();
  return () => void run++;
}

const does = (a, pot) => (a.allin ? "goes all-in" : a.t === "b" ? `bets ${actLabel(a, { pot }).slice(4)}` : { f: "folds", x: "checks", c: "calls", r: "raises" }[a.t]);
const mostly = (f) => (f > 0.9 ? "always" : f > 0.6 ? "mostly" : "most often").replace("always", "nearly always");
const partSay = (p, n) => (p > 0.85 ? "Nearly all you gave up went here." : p > 0.6 ? "Most of what you gave up went here." : p > 0.4 ? "About half of what you gave up went here." : p > 0.25 ? "About a third of what you gave up went here." : n > 1 ? "A smaller part of what you gave up." : "");
