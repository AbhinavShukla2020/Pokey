// Postflop explorer: walk a tree (library or live) with both ranges in view at every decision.
import { h, fill, bb, pct, pick, sum } from "./util.js";
import { CLASS, COMBOS, RANKS, SUITS, className, combo as comboOf, name, parse, pretty, prettyAll, rank, suit, symbol, texture } from "./cards.js";
import { STREETS, actLabel, actSay } from "./model.js";
import { stopSolve } from "./engine.js";
import { mixBars, mixFill, rangeGrid } from "./grid.js";
import { card, cardRow } from "./table.js";
import { classes, combosIn, count, drillLink, equities, ev2, groups, members, plain, progressPanel, seg, shade, share, stack, strip, tutorLink } from "./study-kit.js";
import { rangeText } from "./rangepicker.js";

const isCard = (x) => typeof x === "string";

/** All 52 cards as buttons. on: cards marked as chosen, off: cards that cannot be taken, stored: cards with a dot. */
export function deckPicker({ on = [], off = [], stored = [], onPick }) {
  return h("div.deck", { role: "group", "aria-label": "Pick a card" }, [3, 2, 1, 0].map((s) => Array.from({ length: 13 }, (_, i) => {
    const c = (12 - i) * 4 + s;
    return h("button", { type: "button", class: `s-${SUITS[s]}${stored.includes(c) ? " stored" : ""}`, disabled: off.includes(c), "aria-pressed": String(on.includes(c)), "aria-label": pretty(c) + (stored.includes(c) ? ", stored" : ""), onclick: () => onPick(c) },
      RANKS[rank(c)] === "T" ? "10" : RANKS[rank(c)], h("span", symbol(c)));
  })));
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
  const ns = "http://www.w3.org/2000/svg";
  const s = (tag, at, text) => {
    const e = document.createElementNS(ns, tag);
    for (const k in at) e.setAttribute(k, at[k]);
    if (text) e.textContent = text;
    return e;
  };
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
  return h("div.stackv", { style: { gap: "6px" } },
    h("div.wrap.small", [0, 1].map((p) => h("span.eqkey", h("span", h("i.key-dot", { class: "p" + p }), names[p])))), svg, read);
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
  const line = h("div");
  const body = h("div");
  fill(el, line, body);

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
    const items = [{ board: cardRow(o.tree.board, { small: true }), title: STREETS[o.tree.board.length - 2], onView: () => set({ at: 0, who: null }) }];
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
          who: names[v.player], sub: `${bb(v.stacks[v.player])} bb`, acts: v.acts, freq: v.mix, pot: v.pot, chosen: pos.steps[j] ?? -1, now,
          onView: goTo, onPick: (i) => (pos.steps[j] === i ? set({ at: j + 1, who: null }) : toLine([...st, i])),
        });
      } else if (p.kind === "card") {
        const c = pos.steps[j];
        items.push({ board: c ? [card(parse(c)[0], { small: true })] : h("span", "pick a card"), title: STREETS[p.prev.street + 1], now, onView: goTo });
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
        fill(body, panel);
        drawStrip(id);
      }
      panel.update(p);
    };
    const back = st.length ? () => toLine(st.slice(0, -1)) : () => {
      run++;
      halt();
      busy = null;
      fill(body, h("div.load", h("p", "Stopped."), h("button.btn", { type: "button", onclick: render }, "Solve again")));
    };
    await drawStrip(id);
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
      fill(body, p.kind === "node" ? decision(p.node, st) : p.kind === "card" ? dealing(p, st) : ending(p, st));
    } catch (e) {
      if (id !== run) return;
      busy = null;
      const why = String(e?.message || e);
      if (why !== "stopped" && !/rare|would need|empty|exist/.test(why)) console.error(e);
      fill(body, h("div.load", h("h3", why === "stopped" ? "The solver was needed elsewhere" : "Nothing to show here"), h("p", why === "stopped" ? "Another part of the app started a different spot." : plain(e)),
        h("div.wrap", why === "stopped" && h("button.btn.main", { type: "button", onclick: render }, "Solve again"), st.length > 0 && h("button.btn", { type: "button", onclick: () => toLine(st.slice(0, -1)) }, "Back one step"))));
      drawStrip(id);
    }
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
        out.note = x.ev.toFixed(Math.abs(x.ev) < 10 ? 1 : 0);
        out.title = `EV ${x.ev.toFixed(2)} bb`;
      } else if (lens === "eq" && x.eq !== null) {
        out.fill = shade(x.eq);
        out.note = Math.round(x.eq * 100);
        out.title = `Equity ${pct(x.eq, 1)}`;
      } else if (lens === "weight") out.fill = shade(0.75);
      else out.fill = shade(0.1);
      return out;
    };
    const info = h("div.panel.detail.stackv");
    const drawInfo = (k) => fill(info, detail(v, st, p, k, eq, (c) => { pos.combo = pos.combo === c ? null : c; drawInfo(k); }));
    const grid = rangeGrid({
      cells, picked: pos.k ?? undefined, label: `${names[p]}'s hands`,
      onPick: (k) => { if (pos.k !== k) pos.combo = null; pos.k = k; drawInfo(k); },
      onHover: (k) => drawInfo(k ?? pos.k),
    });
    drawInfo(pos.k);

    const mix = h("div.stackv");
    const drawMix = () => fill(mix, mixBars(v.acts, v.mix, { pot: v.pot, chosen: focus ?? undefined, onPick: (i) => { focus = focus === i ? null : i; group = null; grid.paint(); drawMix(); drawGroups(); } }),
      h("p.soft.small", focus === null ? "Tap an action to see only the hands that take it." : "Showing one action. Tap it again for all."));
    drawMix();

    const made = h("div.stackv");
    const drawGroups = () => {
      const g = groups({ reach: v.reach[p], board: v.board, node: acting ? v : null, eq: eq?.by[p] });
      const row = (x) => h("button.combo.made", { type: "button", "aria-expanded": String(group?.id === x.id), onclick: () => { group = group?.id === x.id ? null : x; focus = null; grid.paint(); drawMix(); drawGroups(); } },
        h("span", x.name), h("span", share(x.share)), x.freq ? stack(x.freq, v.acts) : h("span.stackbar", { style: { background: `linear-gradient(90deg,var(--p${p}) ${pct(x.share, 1)},transparent 0)` } }),
        h("span", x.ev === null ? "" : ev2(x.ev)), h("span", x.eq === null ? "" : pct(x.eq)));
      fill(made, h("h3", "By kind of hand"),
        h("div.combos", h("div.ghead.made", h("span", "Hand"), h("span", "Share"), h("span"), h("span", acting ? "EV" : ""), h("span", "Equity")), g.made.map(row)),
        g.draws.length ? h("div.combos", h("div.ghead.made", h("span.all", "Draws, also counted above")), g.draws.map(row)) : null);
    };
    drawGroups();

    const ahead = h("div.stackv", h("p.soft.small", "Working out equity"));
    equities(v.reach, v.board).then((e) => {
      eq = e;
      compute();
      grid.paint();
      drawInfo(pos.k);
      drawGroups();
      fill(ahead, equityBar(names, e.avg), h("h3", "How the equity is spread"), equityCurve(names, v.reach, e));
    }, (e) => fill(ahead, h("p.soft", plain(e))));

    keys = (e) => {
      if (e.key === "Backspace" && pos.at) set({ at: pos.at - 1, who: null });
      else if (/^[1-9]$/.test(e.key) && v.acts[+e.key - 1]) toLine([...st, +e.key - 1]);
      else return;
      e.preventDefault();
    };
    const n = [0, 1].map((x) => combosIn(v.reach[x], v.board));
    const extra = o.extra?.(v, st, toLine);
    return h("div.cols.study-cols.three",
      h("section.stackv",
        h("div.spot-head", h("h2", `${names[me]} to act on the ${STREETS[v.street].toLowerCase()}`), h("p.soft.num", `Pot ${bb(v.pot)}, ${v.toCall > 0 ? bb(v.toCall) + " to call" : "nothing to call"}`)),
        h("div.wrap", cardRow(v.board, { small: true }), texture(v.board).map((t) => h("span.tag", t))),
        h("div.lens", seg([me, 1 - me].map((x) => [x, x === me ? `${names[x]}, to act` : `${names[x]}'s range`]), p, (x) => { pos.who = x; focus = group = null; render(); }, "Whose range"),
          seg(acting ? [["mix", "Strategy"], ["ev", "EV"], ["eq", "Equity"], ["weight", "Range"]] : [["weight", "Range"], ["eq", "Equity"]], lens, (x) => { pos.lens = x; render(); }, "What the colours show")),
        grid,
        h("p.soft.small", { mix: "Colour is the action, height is how much of the hand is still in range.", ev: `Darker is worth more, from ${bb(span[0])} to ${bb(span[1])} bb.`, eq: "Stronger colour is more equity against the other range.", weight: "Height is how much of the hand is still in range." }[lens]
          + (top < 0.5 ? ` Drawn relative to the most common hand, which is here ${share(top)} of the time.` : ""))),
      h("section.stackv.side",
        info, extra,
        acting ? h("div.stackv", h("h3", `What ${names[me]} does overall`), mix,
          h("p.soft.num", `Average EV ${ev2(v.ev)} bb of a ${bb(v.pot)} bb pot. EV counts from this decision on, so folding is 0. The average allows for blockers.`)) : null,
        h("div.wrap", tutorLink(() => topic(v, st)), o.drill && drillLink(o.drill(v))),
        made),
      h("section.stackv.more", h("h3", "Range against range"), h("p.soft.num", `${names[0]} has ${count(n[0])} here, ${names[1]} ${count(n[1])}.`), ahead,
        h("p.soft.small", source(v))));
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
    const head = h("div.spot-head", h("h3.big", className(k)), h("p.soft.num", mine.length ? `${bb(n)} of ${live.length} possible combos in range` : live.length ? "not in range here" : "blocked by the board"));
    if (!mine.length) return head;
    const acting = p === v.player;
    const a = acting ? average(v, reach, mine) : null;
    const topW = Math.max(...mine.map((c) => reach[c]));
    const row = (c) => {
      const q = acting ? v.at(c) : null;
      const open = pos.combo === c && q;
      const e = eq?.by[p].get(c);
      const kids = [cardsText(c), h("span", share(reach[c])), q ? stack(q.freq, v.acts) : h("span.stackbar", { style: { background: `linear-gradient(90deg,var(--p${p}) ${pct(reach[c] / topW)},transparent 0)` } }),
        h("span", q ? ev2(sum(q.freq.map((f, i) => f * q.ev[i]))) : ""), h("span", e === undefined ? "" : pct(e))];
      return [q ? h("button.combo", { type: "button", "aria-expanded": String(!!open), onclick: () => onCombo(c) }, kids) : h("div.combo", kids),
        open && mixBars(v.acts, q.freq, { pot: v.pot, ev: q.ev })];
    };
    return [head,
      a && mixBars(v.acts, a.freq, { pot: v.pot, ev: a.ev }),
      acting && !a && h("p.soft", "Too rare here to have been solved."),
      h("div.combos", h("div.ghead", h("span", "Combo"), h("span", "Range"), h("span"), h("span", acting ? "EV" : ""), h("span", "Equity")), mine.sort((x, y) => reach[y] - reach[x]).map(row)),
      a && h("div.wrap", tutorLink(() => topic(v, st, k), `Ask about ${className(k)}`))];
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
    return h("div.panel.stackv", h("div.spot-head", h("h2", `Pick the ${street.toLowerCase()} card`), h("p.soft.num", `Pot ${bb(after.pot)}, ${bb(Math.min(...after.stacks))} behind`)),
      deckPicker({ on: now ? parse(now) : [], off: v.board, stored, onPick: take }),
      h("p.soft.small", stored.length ? "Cards with a dot are ready at once. Others are solved here, which takes up to 20 seconds." : street === "Turn" ? "The turn is solved here, which takes up to 20 seconds." : "The river is solved here in a few seconds."),
      h("div.wrap", h("button.btn", { type: "button", onclick: () => take(pick(o.tree.deck(v.board))) }, "Random card")));
  }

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
    if (p.kind === "fold") return h("div.panel.stackv", h("h2", `${names[v.player]} folds, ${names[1 - v.player]} wins ${bb(finalPot(p))} bb`), h("p.soft", "Pick another action above to go on."));
    const reach = v.reachAfter(p.i);
    const box = h("div.stackv", h("p.soft", "Working out equity"));
    equities(reach, v.board).then((e) => fill(box, equityBar(names, e.avg), h("h3", "How the equity is spread"), equityCurve(names, reach, e)), (e) => fill(box, h("p.soft", plain(e))));
    return h("div.panel.stackv", h("h2", v.street === 3 ? `Showdown for ${bb(finalPot(p))} bb` : `All-in for ${bb(finalPot(p))} bb`),
      h("p.soft", v.street === 3 ? "Both ranges as they arrive at showdown." : "Both ranges as the money goes in, with cards still to come."), box);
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
    const g = groups({ reach: v.reach[v.player], board: v.board, node: v, eq: e?.by[v.player] });
    for (const x of [...g.made, ...g.draws]) if (x.freq) facts.push(`${x.name}: ${pct(x.share, 1)} of the range; ${v.acts.map((a, i) => `${actLabel(a, { pot: v.pot })} ${pct(x.freq[i])}`).join(", ")}; EV ${x.ev.toFixed(2)}${x.eq === null ? "" : `, equity ${pct(x.eq)}`}.`);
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
