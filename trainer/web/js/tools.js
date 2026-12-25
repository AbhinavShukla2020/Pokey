// Calculators, and the small inputs they share with the lessons: choices, sliders, cards, ranges.
import { h, fill, bb, pct, sum, clamp } from "./util.js";
import { RANKS, SUITS, CLASS, COMBOS, groupName, read, parse, names, pretty, prettyAll, className, classSize, combo } from "./cards.js";
import { preflop, equity } from "./engine.js";
import { rangeGrid } from "./grid.js";
import { card } from "./table.js";
import { icon } from "./app.js";
import { PRESETS, parseRange, rangeText, rangeCombos, needToCall, mdf, bluffWorks, bluffShare, valuePerBluff, evCall, evSemi, foldsNeeded } from "./theory.js";

/** A row of choices, one of them on. opts: [[value, label]]. */
export function seg(opts, value, onPick, label) {
  const el = h("div.seg", { role: "group", "aria-label": label });
  el.set = (v) => [...el.children].forEach((b, i) => b.setAttribute("aria-pressed", String(opts[i][0] === v)));
  opts.forEach(([v, t]) => el.append(h("button", { type: "button", class: String(t).length > 7 ? "long" : "", onclick: () => (el.set(v), onPick(v)) }, t)));
  el.set(value);
  return el;
}

/** A labelled slider whose value is always spelled out. `say(v)` words it. */
export function slider({ label, min, max, step = 1, value, say, onInput }) {
  const out = h("output", say(value));
  const input = h("input", { type: "range", min: String(min), max: String(max), step: String(step), "aria-label": label });
  input.value = String(value);
  const run = () => {
    const v = +input.value;
    out.textContent = say(v);
    input.setAttribute("aria-valuetext", say(v));
    onInput(v);
  };
  input.addEventListener("input", run);
  const el = h("label.slide", h("span", label, out), input);
  el.set = (v) => ((input.value = String(v)), (out.textContent = say(v)));
  return el;
}

/** The answer figures: [[big, words]]. Kept as one list so they read as sentences, not as tiles. */
export const figures = (rows) => h("dl.figs", rows.map(([big, words]) => h("div", h("dt", big), h("dd", words))));

/** Two shares of the same thing, side by side. */
export function versus(a, x, b, y) {
  return h("div.versus",
    h("div.vs-n", h("span", h("b", pct(x, 1)), " ", a), h("span", h("b", pct(y, 1)), " ", b)),
    h("div.vs-bar", { role: "img", "aria-label": `${a} ${pct(x, 1)}, ${b} ${pct(y, 1)}` }, h("i", { style: { width: pct(x, 2) } })));
}

/**
 * One bar cut to scale. list: [[size, kind, text]], where kind is pk (pot), bt (bet), mine or rest.
 * A part too narrow for its text goes without; the words beside the bar always say it too.
 */
export function parts(list) {
  const tot = sum(list.map((x) => x[0])) || 1;
  return h("div.pc-bar", { role: "img", "aria-label": list.map(([, , t]) => t).join(", ") },
    list.filter((x) => x[0] > 0).map(([n, kind, text]) => h("i", { class: kind, style: { "flex-grow": n / tot } }, n / tot > 0.0235 * String(text).length && h("span", text))));
}
/** A bar with what it says: a big figure, words, and the drawing to scale. */
const drawn = (big, words, list) => h("div.pc-fig", h("div", h("b.num", big), h("span", words)), parts(list));

const SUIT_NAME = { s: "spades", h: "hearts", d: "diamonds", c: "clubs" };
/**
 * Pick up to n cards: rank first, then suit, both big enough for a thumb.
 * `used()` returns cards taken elsewhere. Call .refresh() when those change, .set(cards) to load.
 */
/** `guess(rank, taken)`: a card for somebody who forgot the suit; `knows(card)` is told when a suit was picked after all. */
export function cardPicker({ n, cards = [], used = () => [], onChange, label, guess, knows }) {
  let mine = [...cards];
  let open = false;
  let r = null;
  const slots = h("div.slots");
  const pad = h("div.pad");
  const el = h("div.picker", { role: "group", "aria-label": label }, slots, pad);
  const change = (next) => {
    mine = next;
    r = null;
    if (mine.length >= n) open = false;
    draw();
    onChange(mine);
  };
  const taken = (c) => mine.includes(c) || used().includes(c);
  function draw() {
    fill(slots, Array.from({ length: n }, (_, i) => mine[i] !== undefined
      ? h("button.slot", { type: "button", "aria-label": `Remove ${pretty(mine[i])}`, onclick: () => ((open = true), change(mine.filter((_, k) => k !== i))) }, card(mine[i]))
      : h("button.slot.empty", { type: "button", "aria-label": `${label}: add a card`, "aria-expanded": String(open), class: open && i === mine.length ? "next" : "", onclick: () => ((open = !open || i !== mine.length ? !open : false), (r = null), draw()) }, "+")),
      mine.length > 1 && h("button.btn.quiet.small", { type: "button", onclick: () => ((open = false), change([])) }, "Clear"));
    fill(pad, open && [
      h("div.ranks", { role: "group", "aria-label": "Rank" }, [...RANKS].reverse().map((x) => {
        const k = RANKS.indexOf(x);
        const gone = [0, 1, 2, 3].every((s) => taken(k * 4 + s));
        return h("button", { type: "button", disabled: gone, "aria-pressed": String(r === k), onclick: () => ((r = k), draw()) }, x === "T" ? "10" : x);
      })),
      h("div.suits", { role: "group", "aria-label": "Suit" }, ["s", "h", "d", "c"].map((s) => {
        const c = r === null ? null : r * 4 + SUITS.indexOf(s);
        return h("button", { type: "button", class: "s-" + s, disabled: c === null || taken(c), "aria-label": SUIT_NAME[s], onclick: () => (knows?.(c), change([...mine, c])) }, { s: "\u2660", h: "\u2665", d: "\u2666", c: "\u2663" }[s]);
      })),
      guess && h("button.pad-any", { type: "button", disabled: r === null, onclick: () => ((c) => c !== null && change([...mine, c]))(guess(r, taken, mine)) }, "I don't remember the suit"),
    ]);
  }
  el.refresh = draw;
  el.set = (c) => ((mine = [...c]), (r = null), (open = false), draw());
  draw();
  return el;
}

const paintFill = "linear-gradient(var(--range),var(--range))";
/** Edit 169 weights: solver ranges to start from, a grid to paint on, and the usual text. */
export function rangeField({ value, name: start, onChange, label }) {
  let w = [...value];
  const count = h("span.soft.num");
  const err = h("p.bad", { role: "alert", hidden: true });
  const text = h("input", { type: "text", "aria-label": `${label} as text`, placeholder: "77+, ATs+, KQo", autocapitalize: "off", autocomplete: "off", spellcheck: "false" });
  const pick = h("select", { "aria-label": `${label}: start from a solver range` },
    h("option", { value: "" }, "Your own range"), h("optgroup", { label: "From the solver, 100 bb" }, PRESETS.map(([t], i) => h("option", { value: String(i) }, t))));
  if (start !== undefined) pick.value = String(PRESETS.findIndex((p) => p[0] === start));
  const grid = rangeGrid({ label, cells: (k) => (w[k] ? { fill: paintFill, weight: w[k], title: pct(w[k]) } : null) });
  const show = (keepText) => {
    grid.paint();
    if (!keepText) text.value = rangeText(w);
    count.textContent = `${Math.round(rangeCombos(w))} combos, ${pct(rangeCombos(w) / 1326, 1)} of hands`;
    err.hidden = true;
  };
  // Drag to paint; the first cell decides between adding and removing.
  let mode = null;
  const touch = (b) => {
    if (!b || w[+b.dataset.k] === mode) return;
    w[+b.dataset.k] = mode;
    pick.value = "";
    show();
  };
  grid.classList.add("paint");
  grid.addEventListener("pointerdown", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    grid.setPointerCapture(e.pointerId);
    mode = w[+b.dataset.k] > 0 ? 0 : 1;
    touch(b);
  });
  grid.addEventListener("pointermove", (e) => mode !== null && touch(document.elementFromPoint(e.clientX, e.clientY)?.closest?.("[data-k]")));
  const done = () => mode !== null && ((mode = null), onChange(w));
  grid.addEventListener("pointerup", done);
  grid.addEventListener("pointercancel", done);
  grid.addEventListener("keydown", (e) => {
    const b = e.target.closest("button");
    if (!b || (e.key !== "Enter" && e.key !== " ")) return;
    e.preventDefault();
    mode = w[+b.dataset.k] > 0 ? 0 : 1;
    touch(b);
    done();
  });
  text.addEventListener("change", () => {
    try {
      w = parseRange(text.value);
      pick.value = "";
      show();
      onChange(w);
    } catch (e) {
      err.textContent = e.message;
      err.hidden = false;
    }
  });
  const load = async (i) => {
    const [, line, seat] = PRESETS[i];
    const pf = await preflop(line.split(" "));
    w = pf.seats[seat].reach.map((x) => (x < 0.02 ? 0 : x));
    show();
    onChange(w);
  };
  pick.addEventListener("change", () => pick.value !== "" && load(+pick.value).catch((e) => ((err.textContent = String(e.message)), (err.hidden = false))));
  show();
  const el = h("div.rangefield", pick, grid, text, err, h("div.wrap", count, h("button.btn.quiet.small", { type: "button", onclick: () => ((w = Array(169).fill(0)), (pick.value = ""), show(), onChange(w)) }, "Clear")));
  if (start !== undefined) load(+pick.value).catch(() => {});
  return el;
}

const NONE = Array(169).fill(0);
/** Combos still possible: [[combo, weight]] without the cards already seen. */
export const live = (w, dead) => {
  const d = new Set(dead);
  const out = [];
  COMBOS.forEach(([a, b], c) => w[CLASS[c]] > 0 && !d.has(a) && !d.has(b) && out.push([c, w[CLASS[c]]]));
  return out;
};

/* Equity: a hand or a range against a hand or a range. */
export function equityTool() {
  const side = [
    { kind: "hand", cards: parse("AhKh"), w: NONE, start: "BTN opens" },
    { kind: "range", cards: [], w: NONE, start: "BB calls BTN" },
  ];
  let board = [];
  const out = h("div.eq-out", { "aria-live": "polite" });
  const everyone = [];
  const used = (me) => () => [...board, ...side.flatMap((s, i) => (i !== me && s.kind === "hand" ? s.cards : []))];
  let run = 0;
  let timer;
  const calc = () => {
    clearTimeout(timer);
    timer = setTimeout(solve, 120);
  };
  async function solve() {
    const me = ++run;
    const dead = [...board, ...side.flatMap((s) => (s.kind === "hand" ? s.cards : []))];
    const get = (s, i) => (s.kind === "hand" ? (s.cards.length === 2 ? [[combo(...s.cards), 1]] : null) : live(s.w, [...board, ...(side[1 - i].kind === "hand" ? side[1 - i].cards : [])]));
    const [a, b] = side.map(get);
    const missing = !a || !b ? "Pick two cards for each hand." : !a.length || !b.length ? "Add hands to the empty range." : board.length === 1 || board.length === 2 ? "Finish the flop: the board needs three, four or five cards, or none." : "";
    if (missing) return fill(out, h("p.soft", missing));
    try {
      const r = await equity({ a, b, board: names(board) });
      if (me !== run) return;
      const total = (l) => Math.round(sum(l.map((x) => x[1])));
      const runs = 5 - board.length;
      const exact = runs < 2 || (runs === 2 && ((52 - board.length) ** 2 / 2) * (a.length + b.length) < 2e6);
      fill(out, versus(word(0), r.equity, word(1), 1 - r.equity),
        h("p.soft", side.some((s) => s.kind === "range") ? `${total(a)} against ${total(b)} combos. ` : "", exact ? "Every remaining board counted." : "Estimated from random boards, good to about half a percent.", " Ties count half."));
    } catch (e) {
      if (me === run) fill(out, h("p.soft", String(e.message)));
    }
    void dead;
  }
  const word = (i) => (side[i].kind === "hand" ? prettyAll(side[i].cards) : i ? "second range" : "first range");
  const half = (i) => {
    const s = side[i];
    const body = h("div");
    const label = i ? "Second" : "First";
    const draw = () => {
      if (s.kind === "hand") {
        const p = cardPicker({ n: 2, cards: s.cards, used: used(i), label: `${label} hand`, onChange: (c) => ((s.cards = c), refresh(), calc()) });
        everyone[i] = p;
        fill(body, p);
      } else {
        everyone[i] = null;
        fill(body, rangeField({ value: s.w, name: s.w === NONE ? s.start : undefined, label: `${label} range`, onChange: (w) => ((s.w = w), calc()) }));
      }
    };
    draw();
    return h("section.eq-side", h("div.wrap", h("h3.grow", label), seg([["hand", "Hand"], ["range", "Range"]], s.kind, (k) => ((s.kind = k), draw(), refresh(), calc()), `${label} side`)), body);
  };
  const refresh = () => everyone.forEach((p) => p?.refresh());
  const bd = cardPicker({ n: 5, used: used(-1), label: "Board", onChange: (c) => ((board = c), refresh(), calc()) });
  everyone[2] = bd;
  calc();
  return h("div.eq", h("div.eq-felt", out, h("div.eq-board", h("h3", "Board"), bd)), half(0), half(1));
}

const SIZES = [33, 50, 75, 100, 150, 200];
/** Pot odds, defence and bluffing for one bet. With `lesson`, only the parts a lesson talks about. */
export function oddsTool({ lesson = false, pot = 10, size = 75, rows } = {}) {
  let eq = 35;
  let share = size;
  const out = h("div.pc-figs");
  const chips = h("div.wrap", { role: "group", "aria-label": "Bet size" });
  const bet = () => (pot * share) / 100;
  const s = slider({ label: "Bet", min: 10, max: 250, step: 1, value: share, say: (v) => `${v}% of the pot, ${bb((pot * v) / 100)} bb`, onInput: (v) => ((share = v), draw()) });
  const calling = h("p.verdict", { "aria-live": "polite" });
  const e = slider({ label: "Your equity when you call", min: 0, max: 100, value: eq, say: (v) => v + "%", onInput: (v) => ((eq = v), draw()) });
  function draw() {
    const b = bet();
    fill(chips, SIZES.map((x) => h("button.chip-btn", { type: "button", "aria-pressed": String(share === x), onclick: () => ((share = x), s.set(x), draw()) }, `${x}%`)));
    const [need, keep, works, bluffs] = [needToCall(pot, b), mdf(pot, b), bluffWorks(pot, b), bluffShare(pot, b)];
    const all = {
      call: () => drawn(pct(need, 1), "equity needed to call: your share of the final pot, if no more betting follows", [[pot, "pk", `pot ${bb(pot)}`], [b, "bt", `bet ${bb(b)}`], [b, "mine", `call ${bb(b)}`]]),
      mdf: () => drawn(pct(keep, 1), "is the minimum defence: continue less often and a bluff with no equity profits", [[keep, "mine", `continue ${pct(keep)}`], [1 - keep, "rest", `fold ${pct(1 - keep)}`]]),
      works: () => drawn(pct(works, 1), "of the time a bluff with no equity has to work", [[b, "mine", `risk ${bb(b)}`], [pot, "pk", `win ${bb(pot)}`]]),
      river: () => drawn(pct(bluffs, 1), `of a balanced river bet can be bluffs, ${valuePerBluff(pot, b).toFixed(1)} value hands for each`, [[1 - bluffs, "pk", `value ${pct(1 - bluffs)}`], [bluffs, "mine", `bluffs ${pct(bluffs)}`]]),
    };
    fill(out, (rows || ["call", "mdf", "works", "river"]).map((k) => all[k]()));
    const v = evCall(pot, b, eq / 100);
    fill(calling, "Calling ", h("b", { class: v >= 0 ? "ok" : "bad" }, `${v >= 0 ? "wins" : "loses"} ${bb(Math.abs(v))} bb`), " on average.");
  }
  draw();
  const potIn = h("input", { type: "number", min: "1", step: "0.5", inputmode: "decimal", "aria-label": "Pot in big blinds" });
  potIn.value = String(pot);
  potIn.addEventListener("input", () => {
    if (!(+potIn.value > 0)) return;
    pot = +potIn.value;
    s.set(share);
    draw();
  });
  return h("div.stackv", !lesson && h("label.field", "Pot before the bet, in bb", potIn), s, chips, out, !rows && [e, calling]);
}

/** A bet or raise that can win at once or by improving. */
export function semiTool({ pot = 10, put = 9, more = 6, eq = 30, folds = 40, fixed = false } = {}) {
  const v = { pot, put, more, eq, folds };
  const out = h("p.verdict", { "aria-live": "polite" });
  const need = h("div");
  const draw = () => {
    const x = { pot: v.pot, put: v.put, more: v.more, eq: v.eq / 100, folds: v.folds / 100 };
    const ev = evSemi(x);
    const even = foldsNeeded(x);
    fill(need, h("div.pc-line", { role: "img", "aria-label": `They fold ${v.folds}%, break-even at ${pct(even)}` }, h("i", { style: { width: v.folds + "%" } }), h("b", { class: even > 0.7 ? "end" : "", style: { left: pct(even, 1) } }, h("span", `break-even ${pct(even)}`))), figures([[pct(foldsNeeded(x)), "folds needed to break even with this much equity"], [pct(foldsNeeded({ ...x, eq: 0 })), "folds needed if the hand could never win when called"]]));
    fill(out, "This play ", h("b", { class: ev >= 0 ? "ok" : "bad" }, `${ev >= 0 ? "wins" : "loses"} ${bb(Math.abs(ev))} bb`), " on average.");
  };
  const field = (k, label) => {
    const i = h("input", { type: "number", min: "0", step: "0.5", inputmode: "decimal" });
    i.value = String(v[k]);
    i.addEventListener("input", () => +i.value >= 0 && i.value !== "" && ((v[k] = +i.value), draw()));
    return h("label.field", label, i);
  };
  draw();
  return h("div.stackv",
    !fixed && h("div.fields", field("pot", "Pot now, their bet included"), field("put", "What you put in"), field("more", "What they add to call")),
    slider({ label: "They fold", min: 0, max: 100, value: folds, say: (x) => x + "% of the time", onInput: (x) => ((v.folds = x), draw()) }),
    slider({ label: "Your equity when called", min: 0, max: 60, value: eq, say: (x) => x + "%", onInput: (x) => ((v.eq = x), draw()) }),
    out, need, h("p.soft", "Counts no betting after the call."));
}

/* Combinations of a range on a board, and what the cards in your hand take away. */
export function combosTool() {
  let w = NONE;
  let board = parse("Ks8d5h3cJs");
  let mine = parse("AsKd");
  const out = h("div.stackv.wide", { "aria-live": "polite" });
  let run = 0;
  const group = (c) => (board.length >= 3 ? read(COMBOS[c], board).group : null);
  async function draw() {
    const me = ++run;
    if (board.length === 1 || board.length === 2) return fill(out, h("p.soft", "Finish the flop: the board needs at least three cards, or none."));
    const all = live(w, board);
    const left = live(w, [...board, ...mine]);
    const n = (l) => sum(l.map((x) => x[1]));
    if (!all.length) return fill(out, h("p.soft", "Add hands to the range to count them."));
    const top = [[`${bb(n(left))}`, mine.length === 2 ? `combos left once you hold ${prettyAll(mine)}, from ${bb(n(all))}` : "combos in this range"]];
    let face = null;
    if (mine.length === 2 && board.length === 5 && left.length) {
      const r = await equity({ a: left, b: [[combo(...mine), 1]], board: names(board), combos: true });
      if (me !== run) return;
      const by = new Map(left);
      const t = { win: 0, tie: 0, lose: 0 };
      r.combos.forEach(([c, e]) => (t[e > 0.99 ? "lose" : e < 0.01 ? "win" : "tie"] += by.get(c)));
      const good = (t.win + t.tie / 2) / (t.win + t.tie + t.lose);
      const n1 = (x) => bb(Math.round(x));
      face = [drawn(pct(good), `is your equity: ${n1(t.win)} combos lose to you${t.tie ? `, ${n1(t.tie)} tie` : ""} and ${n1(t.lose)} beat you`, [[t.win, "pk", `you win ${n1(t.win)}`], [t.tie, "rest", `tie ${n1(t.tie)}`], [t.lose, "mine", `they win ${n1(t.lose)}`]]), h("p.soft", good > 0 && good < 0.5 ? `Against this whole range a call is fine up to a bet of ${pct(good / (1 - 2 * good))} of the pot. For a real answer, first remove the hands that would check.` : "Count only the hands that would really bet: take the others out of the range.")];
    }
    const rows = [];
    if (board.length >= 3) for (let g = 8; g >= 0; g--) {
      const a = n(all.filter((x) => group(x[0]) === g));
      const b = n(left.filter((x) => group(x[0]) === g));
      if (a) rows.push([groupName(g, board), a, b]);
    } else {
      const kinds = [["Pairs", (k) => k % 14 === 0], ["Suited", (k) => k % 14 && Math.floor(k / 13) > k % 13], ["Offsuit", (k) => k % 14 && Math.floor(k / 13) < k % 13]];
      for (const [t, f] of kinds) rows.push([t, n(all.filter((x) => f(CLASS[x[0]]))), n(left.filter((x) => f(CLASS[x[0]])))]);
    }
    const max = Math.max(...rows.map((r) => r[1]));
    fill(out, face, figures(top),
      h("table.counts", h("thead", h("tr", h("th", board.length >= 3 ? "Made hand" : "Kind"), h("th", { "aria-hidden": "true" }), h("th", "Combos"), mine.length === 2 && h("th", "Blocked"))),
        h("tbody", rows.map(([t, a, b]) => h("tr", h("td", t), h("td.bar-cell", h("i", { style: { width: pct(b / max) } })), h("td", b.toFixed(1)), mine.length === 2 && h("td", a - b > 0.005 ? pct((a - b) / a) : "none"))))));
  }
  const hp = cardPicker({ n: 2, cards: mine, used: () => board, label: "Your hand", onChange: (c) => ((mine = c), bp.refresh(), draw()) });
  const bp = cardPicker({ n: 5, cards: board, used: () => mine, label: "Board", onChange: (c) => ((board = c), hp.refresh(), draw()) });
  return h("div.cols.flip", h("div.stackv.wide", h("div.eq-top.pair", h("div", h("h3", "Your hand"), hp), h("div", h("h3", "Board"), bp)), out),
    h("section", h("h3", "Their range"), rangeField({ value: w, name: "BTN opens", label: "Their range", onChange: (x) => ((w = x), draw()) })));
}

export const TOOLS = [
  { id: "equity", name: "Equity calculator", blurb: "Hand or range against hand or range, on any board", icon: "M12 3v18M5 7h14M5 7l-3 7h6zM19 7l-3 7h6z", make: equityTool },
  { id: "odds", name: "Pot odds and bluffs", blurb: "Price of a call, how much to defend, when a bluff pays", icon: "M19 5L5 19M7.5 5a2.5 2.5 0 100 5 2.5 2.5 0 000-5zM16.5 14a2.5 2.5 0 100 5 2.5 2.5 0 000-5z", make: () => h("div.cols", h("section", h("h2", "Facing or making a bet"), oddsTool()), h("section", h("h2", "Bluffs that can improve"), semiTool())) },
  { id: "combos", name: "Combination counter", blurb: "What is in a range, and what your cards block", icon: "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM16.5 13v7M13 16.5h7", make: combosTool },
];
export { icon, clamp, className, classSize };
