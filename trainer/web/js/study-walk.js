// Postflop explorer: walk a tree (library or live) with both ranges in view at every decision.
import { h, fill, bb, pct, pick, sum } from "./util.js";
import { CLASS, COMBOS, RANKS, SUITS, className, combo as comboOf, name, parse, pretty, prettyAll, rank, suit, symbol, texture } from "./cards.js";
import { STREETS, actLabel, actSay } from "./model.js";
import { equity, stopSolve } from "./engine.js";
import { mixBars, mixFill, rangeGrid } from "./grid.js";
import { card, cardRow, chips, tableTop } from "./table.js";
import { classes, combosIn, count, drillLink, equities, ev2, families, members, mixLine, plain, progressPanel, seg, shade, share, stack, strip, svgEl, tiles, tutorLink } from "./study-kit.js";
import { rangeText } from "./rangepicker.js";

const isCard = (x) => typeof x === "string";

/**
 * All 52 cards as buttons, laid out on the cloth. on: chosen cards, off: cards that cannot be taken, stored: cards
 * with a dot. .note(card, text, tint -1..1, title) writes a figure on a card and tints it towards one player or the other.
 */
export function deckPicker({ on = [], off = [], stored = [], onPick }) {
  const at = new Map();
  const el = h("div.deck", { role: "group", "aria-label": "Pick a card" }, [3, 2, 1, 0].map((s) => h("div.suit", Array.from({ length: 13 }, (_, i) => {
    const c = (12 - i) * 4 + s;
    const label = pretty(c) + (stored.includes(c) ? ", ready" : "");
    const b = h("button", { type: "button", class: `c-${SUITS[s]}${stored.includes(c) ? " stored" : ""}`, disabled: off.includes(c), "aria-pressed": String(on.includes(c)), "aria-label": label, onclick: () => onPick(c) },
      h("b", RANKS[rank(c)] === "T" ? "10" : RANKS[rank(c)], h("span", symbol(c))), h("small.num"));
    at.set(c, b);
    return b;
  }))));
  el.note = (c, text, tint, title) => {
    const b = at.get(c);
    b.lastChild.textContent = text;
    b.style.setProperty("--tint", `color-mix(in srgb, var(--t${tint < 0 ? 0 : 1}) ${Math.round(Math.min(1, Math.abs(tint)) * 62)}%, var(--face))`);
    b.setAttribute("aria-label", title);
    b.title = title;
  };
  return el;
}

/** The table seen from above the board: both players, what they have in front of them, the board and the pot.
 *  Tapping a player shows that player's hands. view: 0, 1 or null; toAct likewise. */
function tableau({ names, stacks, bets, board, slot, pot, toAct, view, onView }) {
  const plate = (p) => h("button.wk-seat", { type: "button", class: p ? "right" : "left", "aria-pressed": String(view === p), "aria-label": `Show ${names[p]}'s hands${toAct === p ? ", to act" : ""}`, disabled: !onView, onclick: () => onView?.(p) },
    h("b", names[p]), h("span.num", stacks[p] < 0.01 ? "all-in" : `${bb(stacks[p])} bb`), toAct === p && h("em", "to act"));
  return [tableTop(), plate(0), h("div.wk-mid", { style: { "--n": board.length + (slot ? 1 : 0) } }, h("div.board", board.map((c) => card(c)), slot && h("span.slot")), h("div.pot", "Pot ", h("b", bb(pot)))),
    plate(1), [0, 1].map((p) => bets[p] > 0 && h("div.wk-bet", { class: p ? "right" : "left" }, chips(bets[p]), h("b.num", bb(bets[p]))))];
}

const cardsText = (c) => h("span.cc", [...COMBOS[c]].reverse().map((x) => h("span", { class: "c-" + SUITS[suit(x)] }, pretty(x))));

/** Two-part bar: which range is ahead. */
function equityBar(names, avg) {
  return h("div.stackv", { style: { gap: "6px" } },
    h("div.eqkey.num", [0, 1].map((p) => h("span", h("i.key-dot", { class: "p" + p }), `${names[p]} ${pct(avg[p], 1)}`))),
    h("div.eqbar", { role: "img", "aria-label": `Equity: ${names[0]} ${pct(avg[0], 1)}, ${names[1]} ${pct(avg[1], 1)}` }, [0, 1].map((p) => h("i", { class: "p" + p, style: { width: pct(avg[p], 1) } }))));
}

/** Equity at every point of a range, from its worst hand to its best: 101 values. */
export function quantiles(reach, by) {
  const l = [...by].map(([c, e]) => [e, reach[c]]).filter((x) => x[1] > 0).sort((a, b) => a[0] - b[0]);
  const tot = sum(l.map((x) => x[1]));
  const out = [];
  let i = 0;
  let acc = l[0]?.[1] || 0;
  for (let q = 0; q <= 100; q++) {
    while (i < l.length - 1 && acc < (q / 100) * tot - 1e-9) acc += l[++i][1];
    out.push(l[i]?.[0] ?? 0);
  }
  return out;
}

/** How equity is spread over both ranges: a curve per player, with a crosshair. */
function equityCurve(names, reach, eq) {
  const q = [0, 1].map((p) => quantiles(reach[p], eq.by[p]));
  const [W, H, L, T, B] = [420, 210, 36, 8, 24];
  const X = (i) => L + (i / 100) * (W - L - 6);
  const Y = (v) => T + (1 - v) * (H - T - B);
  const s = svgEl;
  const svg = s("svg", { viewBox: `0 0 ${W} ${H}`, class: "curve", role: "img", "aria-label": `Equity by hand strength. Median hand: ${names[0]} ${pct(q[0][50])}, ${names[1]} ${pct(q[1][50])}. Best tenth starts at: ${names[0]} ${pct(q[0][90])}, ${names[1]} ${pct(q[1][90])}.` });
  for (const v of [0, 0.25, 0.5, 0.75, 1]) svg.append(s("line", { class: "gl", x1: L, x2: W - 6, y1: Y(v), y2: Y(v) }), s("text", { x: L - 6, y: Y(v) + 4, "text-anchor": "end" }, pct(v)));
  svg.append(s("text", { x: L, y: H - 5 }, "Weakest hands"), s("text", { x: W - 6, y: H - 5, "text-anchor": "end" }, "Strongest hands"));
  q.forEach((l, p) => svg.append(s("polyline", { class: "ln", points: l.map((v, i) => `${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join(" "), style: `stroke:var(--p${p})` })));
  const cross = s("line", { class: "cross", y1: T, y2: H - B, x1: 0, x2: 0, visibility: "hidden" });
  const dots = [0, 1].map((p) => s("circle", { r: 4.5, visibility: "hidden", style: `fill:var(--p${p});stroke:var(--panel);stroke-width:2` }));
  svg.append(cross, ...dots);
  const read = h("p.curve-read.soft");
  const rest = () => {
    read.textContent = "Touch or hover the chart to compare hands of the same rank in each range.";
    [cross, ...dots].forEach((e) => e.setAttribute("visibility", "hidden"));
  };
  const move = (e) => {
    const r = svg.getBoundingClientRect();
    const i = Math.round(Math.min(100, Math.max(0, (((e.clientX - r.left) / r.width) * W - L) / (W - L - 6) * 100)));
    cross.setAttribute("x1", X(i));
    cross.setAttribute("x2", X(i));
    dots.forEach((d, p) => (d.setAttribute("cx", X(i)), d.setAttribute("cy", Y(q[p][i]))));
    [cross, ...dots].forEach((x) => x.setAttribute("visibility", "visible"));
    read.textContent = `Better than ${i}% of its range: ${names[0]} ${pct(q[0][i])}, ${names[1]} ${pct(q[1][i])} equity`;
  };
  svg.addEventListener("pointermove", move);
  svg.addEventListener("pointerdown", move);
  svg.addEventListener("pointerleave", rest);
  rest();
  // Each curve is named where the two are furthest apart.
  const far = q[0].reduce((b, v, i) => (i > 8 && i < 85 && Math.abs(v - q[1][i]) > Math.abs(q[0][b] - q[1][b]) ? i : b), 45);
  q.forEach((l, p) => {
    const over = l[far] === q[1 - p][far] ? p === 0 : l[far] > q[1 - p][far];
    svg.append(s("text", { class: "who", x: X(far) + (over ? -6 : 8), y: Y(l[far]) + (over ? -8 : 18), "text-anchor": over ? "end" : "start", style: `fill:var(--p${p}t)` }, names[p]));
  });
  return h("div.stackv", { style: { gap: "6px" } }, svg, read);
}

const shifts = new WeakMap();
/**
 * Equity of the player out of position on every card that can come, one question at a time so that nothing else waits.
 * each(card, equity, average so far known) returns false to stop. Resolves to {avg, list: [[card, equity]]}, or null when stopped.
 */
async function cardShifts(reach, board, each) {
  const { avg } = await equities(reach, board);
  if (!shifts.has(reach)) shifts.set(reach, new Map());
  const known = shifts.get(reach);
  for (let c = 51; c >= 0; c--) {
    if (board.includes(c)) continue;
    if (!known.has(c)) {
      const next = [...board, c];
      const [a, b] = reach.map((r) => {
        const l = [];
        r.forEach((x, i) => x > 0.002 && !COMBOS[i].some((y) => next.includes(y)) && l.push([i, x]));
        return l;
      });
      if (!a.length || !b.length) continue;
      known.set(c, (await equity({ a, b, board: next.map(name).join("") })).equity);
    }
    if (each(c, known.get(c), avg[0]) === false) return null;
  }
  return { avg: avg[0], list: [...known] };
}

const after = new WeakMap();
/** Both ranges after an action, the same arrays each time so that what is worked out about them is kept. */
function reachAfter(v, i) {
  if (!after.has(v)) after.set(v, []);
  return (after.get(v)[i] ??= v.reachAfter(i));
}

/** Per-action averages over some combos, every combo counted by how much of it is in range. */
export function average(node, reach, combos) {
  const freq = node.acts.map(() => 0);
  const ev = node.acts.map(() => 0);
  let n = 0;
  for (const c of combos) {
    const q = node.at(c);
    const w = reach[c];
    if (!q || !w) continue;
    n += w;
    q.freq.forEach((f, i) => ((freq[i] += w * f), (ev[i] += w * q.ev[i])));
  }
  return n ? { n, freq: freq.map((x) => x / n), ev: ev.map((x) => x / n) } : null;
}

export const readCombo = (x) => {
  if (typeof x === "number") return x >= 0 && x < COMBOS.length ? x : null;
  const c = isCard(x) ? parse(x) : x;
  return Array.isArray(c) && c.length === 2 ? comboOf(c[0], c[1]) : null;
};

/**
 * walk(el, {tree, names: [oop, ip], title, pos, drill, extra})
 *   pos    {steps, at, k, combo, lens, who}: where we are; kept up to date in place
 *   drill  (node) -> description of a drill for "Practise this", or null
 *   extra(node, steps, names) -> element shown under the hand detail, or null
 * Returns {stop(), swap(tree), redraw()}.
 */
export function walk(el, o) {
  const { names, pos } = o;
  pos.steps ??= [];
  pos.at = Math.min(pos.at ?? pos.steps.length, pos.steps.length);
  pos.combo = readCombo(pos.combo);
  if (pos.combo !== null) pos.k ??= CLASS[pos.combo];
  pos.k ??= null;
  pos.lens ??= "mix";
  pos.tab ??= pos.k === null ? "kinds" : "hand";
  let focus = null; // one action singled out
  let group = null; // one kind of hand singled out
  let run = 0;
  let busy = null; // names the point being solved
  let under = null; // the solve under way, or null
  let halted = null; // one that was told to stop and is winding down
  let keys = () => {};
  const halt = () => {
    halted = under;
    stopSolve();
  };
  const felt = h("div.wk-felt");
  const line = h("div.wk-line");
  const main = h("div.wk-main");
  const acts = h("div.wk-acts");
  const more = h("div.wk-more");
  fill(el, h("div.wk", line, felt, main, acts, more));
  const lay = (m, a, x) => (fill(main, m), fill(acts, a), fill(more, x));

  const set = (x) => {
    Object.assign(pos, x);
    focus = group = null;
    render();
  };
  const toLine = (steps) => set({ steps, at: steps.length, who: null });

  /** What stands at a point in the line: a decision, a card to come, or the end of the hand. */
  async function place(steps, onProgress) {
    const last = steps[steps.length - 1];
    if (typeof last === "number") {
      const prev = await place(steps.slice(0, -1), onProgress);
      if (!prev.node?.acts[last]) throw new Error("That line does not exist in this tree.");
      const kind = prev.node.next(last);
      if (kind !== "node") return { kind, prev: prev.node, i: last };
    }
    return { kind: "node", node: await o.tree.node(steps, onProgress) };
  }

  async function drawStrip(id) {
    const items = [...(o.before || []), { board: cardRow(o.tree.board, { small: true }), title: STREETS[o.tree.board.length - 2], onView: () => set({ at: 0, who: null }) }];
    let missing = false;
    for (let j = 0; j <= pos.steps.length; j++) {
      const st = pos.steps.slice(0, j);
      const now = pos.at === j;
      const goTo = () => set({ at: j, who: null });
      let p;
      try {
        // Only what is known already: the strip never starts a solve of its own.
        if (typeof st[j - 1] !== "number" && !o.tree.has(st)) throw 0;
        if (typeof st[j - 1] === "number" && !o.tree.has(st)) {
          const prev = o.tree.has(st.slice(0, -1)) && (await o.tree.node(st.slice(0, -1)));
          if (!prev || prev.next(st[j - 1]) === "node") throw 0;
        }
        p = await place(st);
      } catch {
        missing = true;
        items.push({ end: "Next", sub: busy ? "solving" : "not solved", now, onView: goTo });
        break;
      }
      if (id !== run) return;
      if (p.kind === "node") {
        const v = p.node;
        items.push({
          who: names[v.player], acts: v.acts, pot: v.pot, chosen: pos.steps[j] ?? -1, share: v.mix[pos.steps[j]], now, onView: goTo,
        });
      } else if (p.kind === "card") {
        const c = pos.steps[j];
        items.push({ board: c ? [card(parse(c)[0], { small: true })] : h("span", "to come"), title: STREETS[p.prev.street + 1], now, onView: goTo });
      } else items.push({ end: p.kind === "fold" ? "Fold" : p.prev.board.length === 5 ? "Showdown" : "All-in", sub: `Pot ${bb(finalPot(p))}`, now, onView: goTo });
    }
    if (id === run) fill(line, strip(items, line.firstChild?.scrollLeft ?? 0));
    return !missing;
  }

  async function render() {
    const id = ++run;
    const st = pos.steps.slice(0, pos.at);
    const spot = `${o.tree.id} ${st}`;
    if (busy && busy !== spot) halt(); // asked for again, it just carries on
    busy = null;
    keys = () => {};
    let panel;
    const onProgress = (p) => {
      if (id !== run) return;
      if (!panel) {
        busy = spot;
        const n = st.filter(isCard).length + o.tree.board.length;
        panel = progressPanel(`Solving the ${STREETS[n - 2].toLowerCase()}`, null, back);
        lay(panel, null, h("p.soft", ["A flop takes up to a minute, because every turn and river is worked out with it.", "A turn takes up to 20 seconds.", "A river takes a few seconds."][n - 3]));
        drawStrip(id);
      }
      panel.update(p);
    };
    const back = st.length ? () => toLine(st.slice(0, -1)) : () => {
      run++;
      halt();
      busy = null;
      lay(h("div.load", h("h3", "Stopped"), h("p", "Nothing was kept from this solve."), h("button.btn.main", { type: "button", onclick: render }, "Solve again")));
    };
    await drawStrip(id);
    if (id !== run) return;
    await setTable(st, id);
    if (id !== run) return;
    if (typeof st[st.length - 1] === "string" && !o.tree.has(st) || (!st.length && !o.tree.has(st))) onProgress({ exploit: 1, target: 0.01, ms: 0 });
    try {
      if (halted && panel) {
        await halted;
        halted = null;
        if (id !== run) return;
      }
      const job = place(st, onProgress);
      if (panel) under = job.catch(() => {});
      const p = await job;
      if (id !== run) return;
      busy = null;
      if (panel) await drawStrip(id);
      if (id !== run) return;
      p.kind === "node" ? decision(p.node, st) : p.kind === "card" ? dealing(p, st) : ending(p, st);
    } catch (e) {
      if (id !== run) return;
      busy = null;
      const why = String(e?.message || e);
      if (why !== "stopped" && !/rare|would need|empty|exist/.test(why)) console.error(e);
      lay(h("div.load", h("h3", why === "stopped" ? "The solver was needed elsewhere" : "Nothing to show here"), h("p", why === "stopped" ? "Another part of the app started a different spot." : plain(e)),
        h("div.wrap", why === "stopped" && h("button.btn.main", { type: "button", onclick: render }, "Solve again"), st.length > 0 && h("button.btn", { type: "button", onclick: () => toLine(st.slice(0, -1)) }, "Back one step"))));
      drawStrip(id);
    }
  }

  /** What lies on the table at a point that is not a decision yet: the last known one, moved on by its action. */
  async function setTable(st, id) {
    const at = { names, stacks: o.tree.start.stacks, bets: [0, 0], board: o.tree.board, pot: o.tree.start.pot, toAct: null, view: null };
    const card = typeof st[st.length - 1] === "string";
    const from = card ? st.slice(0, -1) : st;
    if (typeof from[from.length - 1] === "number") {
      const prev = o.tree.has(from.slice(0, -1)) && (await o.tree.node(from.slice(0, -1)));
      if (!prev || id !== run) return;
      const m = prev.after(from[from.length - 1]);
      Object.assign(at, { stacks: m.stacks, bets: card ? [0, 0] : m.bets, pot: m.pot, board: card ? [...prev.board, ...parse(st[st.length - 1])] : prev.board });
    }
    fill(felt, tableau(at));
  }

  function decision(v, st) {
    const me = v.player;
    const p = pos.who === 1 - me ? 1 - me : me;
    const acting = p === me;
    const lens = acting || pos.lens === "eq" ? pos.lens : "weight";
    let eq = null;
    let cls;
    let span;
    let top;
    const compute = () => {
      cls = classes({ reach: v.reach[p], board: v.board, node: acting ? v : null, eq: eq?.by[p] });
      const evs = cls.filter((x) => x && x.ev !== null).map((x) => x.ev);
      span = [Math.min(...evs), Math.max(...evs)];
      top = Math.max(...cls.map((x) => x?.weight || 0));
    };
    compute();
    fill(felt, tableau({ names, stacks: v.stacks, bets: v.bets, board: v.board, pot: v.pot, toAct: me, view: p, onView: (x) => { pos.who = x; focus = group = null; render(); } }));
    const cells = (k) => {
      const x = cls[k];
      if (!x || x.weight / top < 0.01) return null;
      const weight = Math.min(1, x.weight / top);
      const out = { weight, title: `${pct(x.weight)} in range` };
      if (group) out.dim = !members(k).some((c) => group.combos.has(c) && v.reach[p][c] > 0);
      if (lens === "mix" && x.freq) {
        const f = focus === null ? x.freq : x.freq.map((y, i) => (i === focus ? y : 0));
        out.fill = mixFill(f, v.acts);
        out.title = v.acts.map((a, i) => `${actLabel(a, { pot: v.pot })} ${share(x.freq[i])}`).join(", ");
        if (focus !== null && x.freq[focus] < 0.005) out.dim = true;
      } else if (lens === "ev" && x.ev !== null) {
        out.fill = shade((x.ev - span[0]) / (span[1] - span[0] || 1));
        out.note = x.ev.toFixed(Math.abs(x.ev) < 9.95 ? 1 : 0);
        out.title = `EV ${x.ev.toFixed(2)} bb`;
      } else if (lens === "eq" && x.eq !== null) {
        out.fill = shade(x.eq);
        out.note = Math.round(x.eq * 100);
        out.title = `Equity ${pct(x.eq, 1)}`;
      } else if (lens === "weight") out.fill = shade(0.75);
      else out.fill = shade(0.1);
      return out;
    };

    // The tiles speak for the whole range, or for the hand picked or pointed at.
    const play = h("div.wk-play");
    let shown;
    const drawPlay = (k) => {
      if (shown === (shown = k)) return;
      const hand = k !== null && acting;
      const a = hand ? average(v, v.reach[me], members(k)) : null;
      fill(play,
        h("div.wk-say", h("h3", hand ? `${names[me]} with ${className(k)}` : `${names[me]}, whole range`),
          hand && k === pos.k ? h("button.btn.quiet.small", { type: "button", onclick: () => choose(null) }, "Whole range")
            : h("span.soft.num", hand ? "" : `EV ${ev2(v.ev)} bb of a ${bb(v.pot)} pot`)),
        tiles(v.acts, hand ? a?.freq : v.mix, { ev: a?.ev, pot: v.pot, chosen: pos.steps[st.length], onPick: (i) => (pos.steps[st.length] === i ? set({ at: st.length + 1, who: null }) : toLine([...st, i])) }),
        h("p.soft.small", hand && !a ? (cls[k] ? "Too rare here to have been solved." : `${className(k)} is not in ${names[me]}'s range here.`) : "Tap an action to follow it. EV counts from here on, so folding is 0."));
    };
    const choose = (k) => {
      if (pos.k !== k) pos.combo = null;
      pos.k = k;
      if (k !== null) pos.tab = "hand";
      else if (pos.tab === "hand") pos.tab = "kinds";
      grid.mark(k);
      drawPlay(k);
      drawTab();
    };
    const grid = rangeGrid({
      cells, picked: pos.k ?? undefined, label: `${names[p]}'s hands`,
      onPick: (k) => choose(pos.k === k ? null : k),
      onHover: (k) => drawPlay(k ?? pos.k),
    });
    if (lens === "ev" || lens === "eq") grid.classList.add("noted");
    drawPlay(pos.k);

    const only = h("select", { "aria-label": "Show one action only" }, h("option", { value: "" }, "All actions"), v.acts.map((a, i) => h("option", { value: String(i) }, `Only ${actLabel(a, { pot: v.pot }).toLowerCase()}`)));
    only.addEventListener("change", () => {
      focus = only.value === "" ? null : +only.value;
      group = null;
      grid.paint();
      if (pos.tab === "kinds") drawTab();
    });
    const lenses = h("div.lens", seg(acting ? [["mix", "Strategy"], ["ev", "EV"], ["eq", "Equity"], ["weight", "Range"]] : [["weight", "Range"], ["eq", "Equity"]], lens, (x) => { pos.lens = x; focus = null; render(); }, "What the colours show"), acting && lens === "mix" && only);

    const tab = h("div.wk-tab");
    const tabs = [["kinds", "Hand types"], ["hand", "Combos"], ["eq", "Equity"], v.street < 3 && ["next", `Next card`]].filter(Boolean);
    if (!tabs.some(([t]) => t === pos.tab)) pos.tab = "kinds";
    const pickTab = seg(tabs, pos.tab, (t) => { pos.tab = t; drawTab(); }, "What to look at");
    const drawTab = () => {
      pickTab.set(pos.tab);
      fill(tab, { kinds, hand: () => detail(v, st, p, pos.k, eq, (c) => { pos.combo = pos.combo === c ? null : c; drawTab(); }), eq: against, next: () => coming(v, v.reach, p, passive(v, st)) }[pos.tab]());
    };
    const kinds = () => {
      const l = families({ reach: v.reach[p], board: v.board, node: acting ? v : null, eq: eq?.by[p] });
      const single = (x) => { group = group?.id === x.id ? null : x; focus = null; only.value = ""; grid.paint(); drawTab(); };
      const figures = (x) => [x.ev !== null && `EV ${ev2(x.ev)}`, x.eq !== null && `equity ${pct(x.eq)}`].filter(Boolean).join(", ");
      const row = (x, sub) => h("button.kind", { type: "button", class: sub ? "sub" : "", "aria-pressed": String(group?.id === x.id), onclick: () => single(x) },
        h("span.kind-top", h("b", x.name), x.about && h("span.soft", x.about), h("b.num", share(x.share))),
        x.freq ? mixLine(x.freq, v.acts, v.pot) : h("span.mixline.part", h("i", { style: { width: pct(x.share, 1), background: "var(--shade)" } })), h("small.soft.num", figures(x)));
      return h("div.kinds", l.map((x) => [row(x), group && (group.id === x.id || group.id.startsWith(x.id + ".")) && x.kinds.length > 1 && h("div.kind-subs", x.kinds.map((y) => row(y, true)))]),
        h("p.soft.small", group ? "The chart shows only these hands. Tap again for all." : `Share of ${names[p]}'s range on the right. Tap a type to find it in the chart.`));
    };
    const n = [0, 1].map((x) => combosIn(v.reach[x], v.board));
    const against = () => h("div.stackv", eq ? [equityBar(names, eq.avg), h("p.soft.small.num", `${names[0]} has ${count(n[0])} here, ${names[1]} ${count(n[1])}.`), h("h3", "How the equity is spread"), equityCurve(names, v.reach, eq)] : h("p.soft", failed || "Working out equity"));
    let failed = null;
    drawTab();
    equities(v.reach, v.board).then((e) => {
      eq = e;
      compute();
      grid.paint();
      if (pos.tab !== "next") drawTab();
    }, (e) => {
      failed = plain(e);
      if (pos.tab === "eq") drawTab();
    });

    keys = (e) => {
      if (e.key === "Backspace" && pos.at) set({ at: pos.at - 1, who: null });
      else if (/^[1-9]$/.test(e.key) && v.acts[+e.key - 1]) toLine([...st, +e.key - 1]);
      else if (e.key === "Escape" && pos.k !== null) choose(null);
      else return;
      e.preventDefault();
    };
    const about = ({ mix: "", ev: `Brighter is worth more, from ${bb(span[0])} to ${bb(span[1])} bb.`, eq: "Equity in percent against the other range.", weight: acting ? "How much of each hand is still in range." : `${names[p]}'s hands at this point. ${names[me]} is to act.` }[lens]
      + (top < 0.5 ? ` Drawn relative to the most common hand, which is here ${share(top)} of the time.` : "")).trim();
    lay([grid, lenses, about && h("p.soft.small", about)],
    [h("div.spot-head.hush", h("h2", `${names[me]} to act on the ${STREETS[v.street].toLowerCase()}`)), play, h("div.wrap.wk-links", tutorLink(() => topic(v, st)), o.drill && drillLink(o.drill(v))), h("p.soft.small", source(v))],
    [o.extra?.(v, st, toLine), pickTab, tab]);
  }

  /** The way from here to the next card when nobody raises: a check or call, and a check behind if that is still to come. */
  function passive(v, st) {
    const i = v.acts.findIndex((a) => a.t === "x" || a.t === "c");
    if (i < 0 || v.next(i) === "show") return null;
    if (v.next(i) === "card") return { steps: [...st, i], say: `${names[v.player]} ${v.acts[i].t === "x" ? "checks" : "calls"}` };
    const next = o.tree.has([...st, i]) ? 0 : -1; // a check is always the first option of the player behind
    return next < 0 ? null : { steps: [...st, i, next], say: "both check" };
  }

  /** How each card that can come moves the equity of player p, with both ranges as they are. */
  function coming(v, reach, p, way, onPick) {
    const street = STREETS[v.board.length - 1].toLowerCase();
    const stored = way ? o.tree.deck(v.board).filter((c) => o.tree.has([...way.steps, name(c)])) : [];
    const now = way && pos.steps.length > way.steps.length && way.steps.every((x, i) => x === pos.steps[i]) ? pos.steps[way.steps.length] : null;
    const take = onPick || (way && ((c) => toLine([...way.steps, name(c)])));
    const deck = deckPicker({ on: now ? parse(now) : [], off: v.board, stored, onPick: (c) => take?.(c) });
    const best = h("div.stackv.best", h("p.soft", `Working out every ${street} card`));
    cardShifts(reach, v.board, (c, e, avg) => {
      if (!deck.isConnected && c !== undefined) return false;
      const d = e - avg;
      const x = p ? -d : d;
      const text = Math.abs(x) < 0.005 ? "0" : `${x > 0 ? "+" : "\u2212"}${Math.abs(x * 100).toFixed(0)}`;
      deck.note(c, text, d < 0 ? Math.min(1, -d / 0.12) : -Math.min(1, d / 0.12), `${pretty(c)}: ${names[p]} ${pct(p ? 1 - e : e)} equity, ${text} points${stored.includes(c) ? ", ready" : ""}`);
      return true;
    }).then((l) => {
      if (!l) return;
      const mine = l.list.map(([c, e]) => [c, (e - l.avg) * (p ? -1 : 1)]).sort((a, b) => b[1] - a[1]);
      const few = (t, x) => h("div", h("p.small", t), h("span.cards", x.map(([c]) => card(c, { small: true }))));
      fill(best, h("div.best-two", few(`Best for ${names[p]}`, mine.slice(0, 6)), few(`Worst for ${names[p]}`, mine.slice(-6).reverse())));
    }, () => fill(best, h("p.soft", "Equity could not be worked out here.")));
    return h("div.stackv", deck, h("p.soft.small", `Change in ${names[p]}'s equity in points, if the ${street} came with both ranges as they are now.${take && !onPick ? ` Tap a card to see it after ${way.say}.` : ""}${stored.length ? " Cards with a dot open at once, others are solved here." : ""}`), best);
  }

  const source = (v) => (v.source === "library" ? `Solved in advance, to within ${pct(v.exploit, 2)} of the pot of perfect play.`
    : o.tree.lean ? `Solved here to within ${pct(v.exploit, 2)} of the pot, then adjusted to this opponent.` : `Solved here just now, to within ${pct(v.exploit, 2)} of the pot of perfect play.`)
    + (v.source === "live" && v.exploit > 0.02 ? " Time ran out, so this is rough: tighter ranges or fewer bet sizes give a better answer." : "") + " Only the bet sizes shown were considered.";

  function detail(v, st, p, k, eq, onCombo) {
    if (k === null) return h("p.soft", "Tap a hand in the chart to see every combo of it.");
    const reach = v.reach[p];
    const live = members(k).filter((c) => !COMBOS[c].some((x) => v.board.includes(x)));
    const mine = live.filter((c) => reach[c] > 0);
    const n = sum(mine.map((c) => reach[c]));
    const head = h("div.spot-head", h("h3", className(k)), h("p.soft.num", mine.length ? `${bb(n)} of ${live.length} possible combos in range` : live.length ? "not in range here" : "blocked by the board"));
    if (!mine.length) return head;
    const acting = p === v.player;
    const a = acting ? average(v, reach, mine) : null;
    const topW = Math.max(...mine.map((c) => reach[c]));
    const row = (c) => {
      const q = acting ? v.at(c) : null;
      const open = pos.combo === c && q;
      const e = eq?.by[p].get(c);
      const kids = [cardsText(c), h("span", share(reach[c])), q ? stack(q.freq, v.acts) : h("span.stackbar", { style: { background: `linear-gradient(90deg,var(--shade) ${pct(reach[c] / topW)},transparent 0)` } }),
        h("span", q ? ev2(sum(q.freq.map((f, i) => f * q.ev[i]))) : ""), h("span", e === undefined ? "" : pct(e))];
      return [q ? h("button.combo", { type: "button", "aria-expanded": String(!!open), onclick: () => onCombo(c) }, kids) : h("div.combo", kids),
        open && mixBars(v.acts, q.freq, { pot: v.pot, ev: q.ev })];
    };
    return h("div.stackv.detail", head,
      acting && !a && h("p.soft", "Too rare here to have been solved."),
      h("div.combos", h("div.ghead", h("span", "Combo"), h("span", "Range"), h("span"), h("span", acting ? "EV" : ""), h("span", "Equity")), mine.sort((x, y) => reach[y] - reach[x]).map(row)),
      a && h("div.wrap", tutorLink(() => topic(v, st, k), `Ask about ${className(k)}`)));
  }

  function dealing(p, st) {
    const v = p.prev;
    const after = v.after(p.i);
    const street = STREETS[v.street + 1];
    const stored = o.tree.deck(v.board).filter((c) => o.tree.has([...st, name(c)]));
    const now = pos.steps[st.length];
    const take = (c) => (name(c) === now ? set({ at: st.length + 1, who: null }) : toLine([...st, name(c)]));
    keys = (e) => {
      if (e.key !== "Backspace") return;
      set({ at: pos.at - 1, who: null });
      e.preventDefault();
    };
    const reach = reachAfter(v, p.i);
    const who = pos.who ?? 1;
    fill(felt, tableau({ names, stacks: after.stacks, bets: after.bets, board: v.board, slot: true, pot: after.pot, toAct: null, view: who, onView: (x) => { pos.who = x; render(); } }));
    lay([h("div.wk-say", h("h2", `Pick the ${street.toLowerCase()} card`), h("button.btn.small", { type: "button", onclick: () => take(pick(o.tree.deck(v.board))) }, "Random card")),
      coming(v, reach, who, { steps: st }, take)], null,
    [h("h3", `Both ranges going to the ${street.toLowerCase()}`), meeting(v, reach),
      h("p.soft.small", stored.length ? "" : street === "Turn" ? "The turn is solved here, which takes up to 20 seconds." : "The river is solved here in a few seconds.")]);
  }

  const meeting = (v, reach) => {
    const box = h("div.stackv", h("p.soft", "Working out equity"));
    equities(reach, v.board).then((e) => fill(box, equityBar(names, e.avg), equityCurve(names, reach, e)), (e) => fill(box, h("p.soft", plain(e))));
    return box;
  };

  const finalPot = (p) => {
    const m = p.prev.after(p.i);
    return m.pot - Math.abs(m.bets[0] - m.bets[1]);
  };

  function ending(p, st) {
    const v = p.prev;
    keys = (e) => {
      if (e.key !== "Backspace") return;
      set({ at: pos.at - 1, who: null });
      e.preventDefault();
    };
    const m = v.after(p.i);
    const folded = p.kind === "fold";
    const who = folded ? 1 - v.player : pos.who ?? 0;
    const reach = reachAfter(v, p.i);
    fill(felt, tableau({ names, stacks: m.stacks, bets: m.bets, board: v.board, pot: finalPot(p), toAct: null, view: who, onView: folded ? null : (x) => { pos.who = x; render(); } }));
    const cls = classes({ reach: reach[who], board: v.board });
    const top = Math.max(...cls.map((x) => x?.weight || 0));
    lay([rangeGrid({ cells: (k) => (cls[k] && cls[k].weight / top >= 0.01 ? { fill: shade(0.75), weight: cls[k].weight / top, title: `${pct(cls[k].weight)} in range` } : null), label: `${names[who]}'s hands` }),
      h("p.soft.small", folded ? `What ${names[who]} wins the pot with.` : `${names[who]}'s hands at the end. Tap a player on the table to switch.`)],
    h("div.stackv.wk-end", h("h2", folded ? `${names[v.player]} folds, ${names[who]} wins ${bb(finalPot(p))} bb` : v.street === 3 ? `Showdown for ${bb(finalPot(p))} bb` : `All-in for ${bb(finalPot(p))} bb`),
      h("p.soft", folded ? "Tap any step of the line to change it." : v.street === 3 ? "Both ranges as they arrive at showdown." : "Both ranges as the money goes in, with cards still to come."),
      h("div.wrap", h("button.btn", { type: "button", onclick: () => set({ at: pos.at - 1, who: null }) }, "Back one step"))),
    folded ? null : meeting(v, reach));
  }

  /** What the tutor needs to talk about this point. */
  async function topic(v, st, k) {
    const facts = [`No-limit hold'em cash, two players after the flop: ${names[0]} out of position, ${names[1]} in position. ${o.title}.`, ...(o.facts || [])];
    const said = [];
    for (let j = 0; j < st.length; j++) {
      if (isCard(st[j])) said.push(`${STREETS[o.tree.board.length - 1 + st.slice(0, j).filter(isCard).length]} ${prettyAll(parse(st[j]))}`);
      else {
        const x = await o.tree.node(st.slice(0, j));
        said.push(actSay(names[x.player], x.acts[st[j]]));
      }
    }
    facts.push(`Board ${prettyAll(v.board)} (${texture(v.board).join(", ")}).`, said.length ? `Action since ${prettyAll(o.tree.board)}: ${said.join(", ")}.` : "No action yet on this street.",
      `${names[v.player]} to act. Pot ${bb(v.pot)} bb, ${bb(v.toCall)} bb to call, stacks ${names[0]} ${bb(v.stacks[0])}, ${names[1]} ${bb(v.stacks[1])}.`,
      `Solver, whole range: ${v.acts.map((a, i) => `${actLabel(a, { pot: v.pot })} ${pct(v.mix[i], 1)}`).join(", ")}. Average EV ${v.ev.toFixed(2)} bb.`);
    if (o.tree.lean) facts.push(`This is not equilibrium play: ${names[o.tree.lean.foe]} is modelled as straying from it and ${names[1 - o.tree.lean.foe]} plays the best answer.`);
    const e = await equities(v.reach, v.board).catch(() => null);
    if (e) facts.push(`Equity: ${names[0]} ${pct(e.avg[0], 1)}, ${names[1]} ${pct(e.avg[1], 1)}.`);
    const g = families({ reach: v.reach[v.player], board: v.board, node: v, eq: e?.by[v.player] });
    for (const x of g.flatMap((f) => [{ ...f, name: `${f.name} (${f.about})` }, ...(f.kinds.length > 1 ? f.kinds : [])])) if (x.freq) facts.push(`${x.name}: ${pct(x.share, 1)} of the range; ${v.acts.map((a, i) => `${actLabel(a, { pot: v.pot })} ${pct(x.freq[i])}`).join(", ")}; EV ${x.ev.toFixed(2)}${x.eq === null ? "" : `, equity ${pct(x.eq)}`}.`);
    [0, 1].forEach((p) => {
      const c = classes({ reach: v.reach[p], board: v.board });
      const top = Math.max(...c.map((x) => x?.weight || 0));
      facts.push(`${names[p]}'s main hands here: ${rangeText(c.map((x) => (x && x.weight > top * 0.5 ? 1 : 0)))}.`);
    });
    if (k !== undefined) {
      const mine = members(k).filter((c) => v.reach[v.player][c] > 0 && v.at(c));
      const a = average(v, v.reach[v.player], mine);
      if (a) facts.push(`The hand in question is ${className(k)}: ${v.acts.map((x, i) => `${actLabel(x, { pot: v.pot })} ${pct(a.freq[i])} (EV ${a.ev[i].toFixed(2)})`).join(", ")}.`);
      if (mine.length > 1) facts.push("By combo: " + mine.map((c) => `${prettyAll([...COMBOS[c]].reverse())} ${v.acts.map((x, i) => `${actLabel(x, { pot: v.pot })} ${pct(v.at(c).freq[i])}`).join("/")}`).join("; ") + ".");
    }
    facts.push("EVs count from this decision on, so folding is 0. Only the listed bet sizes were allowed.");
    const where = `${o.title}, ${prettyAll(v.board)}`;
    return { kind: "topic", place: { ...(o.tree.stored.size && { flop: o.tree.id }), tree: o.tree, steps: st, names, title: o.title }, title: k === undefined ? where : `${className(k)}: ${where}`, facts, opener: k === undefined ? `What is ${names[v.player]} trying to do here?` : `Why is ${className(k)} played this way here?` };
  }

  const onKey = (e) => {
    if (e.target.closest?.("input,select,textarea,dialog") || e.metaKey || e.ctrlKey || e.altKey) return;
    keys(e);
  };
  addEventListener("keydown", onKey);
  render();
  return {
    stop() {
      run++;
      if (busy) stopSolve();
      removeEventListener("keydown", onKey);
    },
    swap(tree) {
      o.tree = tree;
      render();
    },
    redraw: render,
  };
}
