// Postflop explorer: walk a tree (library or live) with both ranges in view at every decision.
import { h, fill, bb, pct, pick, sum } from "./util.js";
import { CLASS, COMBOS, className, name, parse, pretty, prettyAll, texture } from "./cards.js";
import { STREETS, actColor, actLabel as bareLabel, actSay as bareSay } from "./model.js";
import { stopSolve } from "./engine.js";
import { rangeGrid } from "./grid.js";
import { card, cardRow } from "./table.js";
import { actLabel, amount, classes, combosIn, count, drillLink, equities, ev2, evs, families, members, mixLine, num, plain, progressPanel, seg, shade, share, strip, tiles, trail, tutorLink } from "./study-kit.js";
import { cardsText, equityBar, equityCurve, isCard, reachAfter, readCombo, tableau, versus } from "./study-parts.js";
import { runouts } from "./study-runouts.js";
import { canSimplify, simplePanel, spotOf } from "./study-simple.js";
import { whyPanel } from "./study-why.js";
import { comboOf, postDealer, quizPanel } from "./study-quiz.js";
import { chart, everyCombo, filterChips, filterPanel, filtered, handSays, hoverCard, noFilter, totals, viewSays, viewsFor } from "./study-view.js";
import { toolbar, visited } from "./study-saved.js";
import { SetTree, canSet, compareWith, editStrategy } from "./study-lock.js";
import { icon } from "./app.js";
import { rangeText } from "./rangepicker.js";
export { deckPicker } from "./study-parts.js";

/**
 * walk(el, {tree, names: [oop, ip], title, pos, before, opts, open, drill, extra, onBoard, tools})
 *   pos     {steps, at, k, combo, lens, who, tab, filter, both}: where we are; kept up to date in place
 *   before  columns of the strip for what came before this tree
 *   opts()  -> what go("study", ...) needs to come back to this tree, without the position
 *   open(opts), drill(node) -> description of a drill for "Practise this", or null
 *   extra(node, steps, toLine) -> element shown under the overview, or null
 *   shown() is told whenever a point has been reached and drawn
 *   quizId  the library's name for this flop, when answers in the quiz can be dealt again by Practice
 *   onBoard() what tapping the first board does; tools(toolbar) puts the buttons for the spot somewhere
 * Returns {stop(), swap(tree), redraw(), tree}.
 */
export function walk(el, o) {
  const { names, pos } = o;
  pos.steps ??= [];
  pos.at = Math.min(pos.at ?? pos.steps.length, pos.steps.length);
  pos.combo = readCombo(pos.combo);
  if (pos.combo !== null) pos.k ??= CLASS[pos.combo];
  pos.k ??= null;
  pos.lens ??= "mix";
  pos.tab ??= pos.k === null ? "over" : "hands";
  pos.filter ??= noFilter();
  const past = trail(pos.steps);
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
  const more = h("div.wk-more");
  const frame = h("div.wk", line, main, felt, more);
  fill(el, frame);
  const lay = (m, x, both = false) => (frame.classList.toggle("both", both), fill(main, m), fill(more, x));
  const jump = (steps) => steps && set({ steps, at: steps.length, who: null, filter: loose() });
  const bar = toolbar({
    spot: () => ({ name: `${o.title.split(", ").slice(0, 2).join(", ")}, ${prettyAll(o.tree.board)}`, sub: said || "First decision", base: `${o.title} ${o.tree.board}`, opts: { ...o.opts(), steps: pos.steps, at: pos.at, k: pos.k } }),
    text: () => spotText(), undo: () => jump(past.undo()), redo: () => jump(past.redo()), can: () => [past.back, past.on], open: o.open,
  });
  o.tools?.(bar);
  let said = ""; // the line so far in words

  /** The parts of the filter that make sense at another decision. */
  const loose = () => ({ ...pos.filter, act: null, ev: null });
  const set = (x) => {
    Object.assign(pos, x);
    past.push(pos.steps);
    bar.update();
    render();
  };
  const toLine = (steps) => set({ steps, at: steps.length, who: null, filter: loose() });
  const goTo = (at) => set({ at, who: null, filter: loose() });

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
    const items = [...(o.before || []), { board: cardRow(o.tree.board, { small: true }), title: STREETS[o.tree.board.length - 2], sub: num(o.tree.start.pot), hint: o.onBoard ? "Choose another board" : "Pot at the start", onView: o.onBoard || (() => goTo(0)) }];
    let missing = false;
    for (let j = 0; j <= pos.steps.length; j++) {
      const st = pos.steps.slice(0, j);
      const now = pos.at === j;
      const view = () => goTo(j);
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
        items.push({ end: "Next", sub: busy ? "solving" : "not solved", now, onView: view });
        break;
      }
      if (id !== run) return;
      if (p.kind === "node") {
        const v = p.node;
        items.push({
          who: names[v.player], stack: num(v.stacks[v.player]), acts: v.acts, freq: v.mix, pot: v.pot, chosen: pos.steps[j] ?? -1, now, onView: view,
          onPick: (i) => (pos.steps[j] === i ? goTo(j + 1) : toLine([...st, i])),
        });
      } else if (p.kind === "card") {
        const c = pos.steps[j];
        items.push({ board: c ? [card(parse(c)[0], { small: true })] : h("span.slot", "?"), title: STREETS[p.prev.street + 1], sub: num(finalPot(p)), hint: "Pick the card", now, onView: view });
      } else items.push({ end: p.kind === "fold" ? "Fold" : p.prev.board.length === 5 ? "Showdown" : "All-in", sub: `Pot ${num(finalPot(p))}`, now, onView: view });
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
    frame.classList.remove("asking", "quizzing");
    let panel;
    const onProgress = (p) => {
      if (id !== run) return;
      if (!panel) {
        busy = spot;
        const n = st.filter(isCard).length + o.tree.board.length;
        panel = progressPanel(`Solving the ${STREETS[n - 2].toLowerCase()}`, null, back);
        lay(panel, h("p.soft", ["A flop takes up to a minute, because every turn and river is worked out with it.", "A turn takes up to 20 seconds.", "A river takes a few seconds."][n - 3]));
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
    const whole = await drawStrip(id);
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
      if (panel || !whole) await drawStrip(id);
      said = (await words(st)).join(", ");
      if (id !== run) return;
      visited(bar.spot());
      o.shown?.();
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
    let eq = null;
    let failed = null;
    const p = pos.who === 1 - me ? 1 - me : me;
    const acting = p === me;
    const look = (x) => { pos.who = x; render(); };
    fill(felt, tableau({ names, stacks: v.stacks, bets: v.bets, board: v.board, pot: v.pot, toAct: me, view: p, onView: look }));

    // One chart per player shown. Each keeps what it was drawn from, so that a new filter or view only repaints it.
    const side = (q) => {
      const mine = q === me;
      const views = viewsFor(v, mine);
      const lens = views.some(([k]) => k === pos.lens) ? pos.lens : views[0][0] === "mix" && pos.lens !== "weight" ? "mix" : "weight";
      const s = { q, mine, lens, views };
      s.work = () => (s.c = chart(v, q, { lens: s.lens, filter: mine ? pos.filter : loose(), eq }));
      s.work();
      s.grid = rangeGrid({
        cells: (k) => s.c.cells(k), picked: pos.k ?? undefined, tips: false, label: `${names[q]}'s hands`,
        onPick: (k) => choose(pos.k === k ? null : k),
        onHover: (k) => (k === null || k === pos.k ? s.tip.hide() : s.tip.show(k, s.grid.querySelector(`[data-k="${k}"]`))),
      });
      s.grid.classList.toggle("noted", !["mix", "weight"].includes(s.lens));
      s.box = h("div.board13", s.grid);
      s.tip = hoverCard(s.box, (k) => handSays(v, s.c, k, mine));
      return s;
    };
    const shown = pos.both ? [side(0), side(1)] : [side(p)];
    const own = shown.find((s) => s.q === p);

    const choose = (k) => {
      if (pos.k !== k) pos.combo = null;
      pos.k = k;
      if (k !== null) pos.tab = "hands";
      else if (pos.tab === "hands") pos.tab = "over";
      shown.forEach((s) => (s.grid.mark(k), s.tip.hide()));
      drawTab();
    };
    const refilter = (f) => {
      pos.filter = f;
      shown.forEach((s) => (s.work(), s.grid.paint()));
      drawTools();
      drawTab();
    };

    const tools = h("div.lens");
    const drawTools = () => {
      const n = filtered(pos.filter);
      const view = h("select.view", { "aria-label": "What the chart shows" }, own.views.map(([k, t]) => h("option", { value: k, selected: k === own.lens }, t)));
      view.addEventListener("change", () => { pos.lens = view.value; render(); });
      const mode = (on, label, path, f, text = label) => h("button.btn.mode", { type: "button", "aria-pressed": String(!!on), "aria-label": label, title: label, onclick: f }, icon(path), h("span", text));
      fill(tools, seg([0, 1].map((x) => [x, names[x]]), p, look, "Whose range"), view,
        mode(pos.tab === "filter", n ? `Filter, ${n} in use` : "Filter", "M4 6h16M7 12h10M10 18h4", () => { pos.tab = pos.tab === "filter" ? "over" : "filter"; drawTools(); drawTab(); if (innerWidth <= 760 && pos.tab === "filter") tab.scrollIntoView({ block: "start" }); }, n ? `Filter ${n}` : "Filter"),
        mode(pos.both, "Both ranges", "M4 5h6.5v14H4zM13.5 5H20v14h-6.5z", () => { pos.both = !pos.both; render(); }));
    };
    drawTools();

    const against = h("div");
    const chips = h("div");
    const tab = h("div.wk-tab");
    const tabs = [["over", "Overview"], ["hands", "Hands"], ["kinds", "Breakdown"], v.street < 3 && ["next", "Runouts"], ["eq", "Equity"], canSimplify(o.tree, v) && ["simple", "Simplify"], !v.unpriced && !o.tree.lean && ["quiz", "Quiz"]].filter(Boolean);
    if (pos.tab !== "filter" && !tabs.some(([t]) => t === pos.tab)) pos.tab = "over";
    const pickTab = seg(tabs, pos.tab, (t) => { pos.tab = t; drawTools(); drawTab(); }, "What to look at", "tabs");
    // Under the chart: the hand picked, or what the colours mean.
    const readout = h("p.soft.small.readout.num");
    const drawTab = () => {
      pickTab.set(pos.tab);
      frame.classList.toggle("quizzing", pos.tab === "quiz");
      if (pos.tab !== "quiz") frame.classList.remove("asking");
      const x = pos.k === null ? null : own.c.all[pos.k];
      fill(readout, pos.k === null ? viewSays(own.lens, own.c, names[p]) : [h("b", className(pos.k)), " ", !x ? `is not in ${names[p]}'s range` : [x.freq && v.acts.map((a, i) => [x.freq[i], a]).filter(([f]) => f >= 0.005).map(([f, a]) => `${actLabel(a, { pot: v.pot })} ${share(f)}`).join(", "), x.ev !== null && !v.unpriced && `EV ${ev2(x.ev)}`, x.eq !== null && `equity ${pct(x.eq)}`].filter(Boolean).join(", ")]);
      fill(chips, filterChips(pos.filter, v, refilter));
      fill(tab, { over, hands: () => hands(v, st, own, eq, choose, drawTab), kinds, eq: spreadOut, next: () => cards(v, v.reach, p, passive(v, st)), simple: () => simplePanel({ tree: o.tree, v, st, names, open: (row) => o.open({ mode: "solver", solve: true, tree: row.tree, spot: spotOf(row, o.title, names) }) }), quiz, filter: () => filterPanel(pos.filter, { v, acting, span: own.c.span, change: refilter }) }[pos.tab]());
    };

    const follow = (i) => (pos.steps[st.length] === i ? goTo(st.length + 1) : toLine([...st, i]));
    /** The options, for the whole range, for what the filter leaves of it, or for the hand picked. */
    const over = () => {
      const sorted = own.mine ? own.c.reach : v.reach[me];
      const hand = pos.k !== null && acting;
      const t = totals(v, sorted, hand ? members(pos.k) : everyCombo);
      const what = hand ? className(pos.k) : own.mine && own.c.on ? "filtered hands" : "whole range";
      return h("div.stackv.over",
        h("div.wk-say", h("h3", `${names[me]}, ${what}`), hand ? h("button.btn.quiet.small", { type: "button", onclick: () => choose(null) }, "Whole range") : h("span.soft.num", t ? `${count(t.n)}${v.unpriced ? "" : `, EV ${evs(own.c.on ? t.ev : v.ev)}`}` : "")),
        tiles(v.acts, t ? t.freq : null, { ev: v.unpriced || !t ? null : hand ? t.evs : t.taken, combos: t?.n ?? 0, pot: v.pot, chosen: pos.steps[st.length], onPick: follow }),
        !t && h("p.notice", hand ? `${className(pos.k)} is not in ${names[me]}'s range here, or the filter leaves none of it.` : "No hand fits the filter."),
        h("p.soft.small", v.unpriced ? "This strategy was set by you, so it has no EV of its own. Follow an action to see the best answer to it." : hand ? "EV of each action with this hand, counted from here on, so folding is 0." : "EV is the average of the hands that take the action, counted from here on, so folding is 0."),
        !o.tree.lock ? o.extra?.(v, st, toLine, o.tree) : v.unpriced ? null : compareWith(o.tree.origin, o.tree, v, st, { title: "What changes", labels: ["GTO", "Now"], note: "GTO's EV is against perfect play, so part of the change is the other player's own mistakes." }),
        h("div.wrap.wk-links", tutorLink(() => topic(v, st, hand ? pos.k : undefined), hand ? `Ask about ${className(pos.k)}` : "Ask the tutor"), o.drill && drillLink(o.drill(v)), canSet(o.tree) && !o.tree.lock && h("button.btn.small", { type: "button", onclick: () => setPlay(v, st) }, "Set this strategy")), h("p.soft.small", source(v)));
    };

    /** Questions about this decision. The chart is covered until each is answered. */
    let asked = null;
    const quiz = () => (asked = quizPanel({
      deal: postDealer(v, names, o.title, o.quizId ? `${o.quizId}|${st.join(".")}` : ""), keep: !!o.quizId,
      onAsk: () => (frame.classList.add("asking"), shown.forEach((s) => s.grid.mark(null))),
      onTold: (d) => (frame.classList.remove("asking"), shown.forEach((s) => s.mine && s.grid.mark(CLASS[comboOf(d)]))),
      why: (d) => { const c = comboOf(d); choose(CLASS[c]); pos.combo = c; drawTab(); },
    }));

    const kinds = () => {
      const l = families({ reach: v.reach[p], board: v.board, node: acting ? v : null, eq: eq?.by[p] });
      const on = pos.filter.kinds;
      const flip = (id) => refilter({ ...pos.filter, kinds: on.includes(id) ? on.filter((x) => x !== id) : [...on.filter((x) => !x.startsWith(id + ".") && !id.startsWith(x + ".")), id] });
      const figures = (x) => [x.ev !== null && !v.unpriced && `EV ${ev2(x.ev)}`, x.eq !== null && `equity ${pct(x.eq)}`, count(x.n)].filter(Boolean).join(", ");
      const row = (x, sub) => h("button.kind", { type: "button", class: sub ? "sub" : "", "aria-pressed": String(on.includes(x.id)), onclick: () => flip(x.id) },
        h("span.kind-top", h("b", x.name), x.about && h("span.soft", x.about), h("b.num", share(x.share))),
        x.freq ? mixLine(x.freq, v.acts, v.pot) : h("span.mixline.part", h("i", { style: { width: pct(x.share, 1), background: "var(--shade)" } })), h("small.soft.num", figures(x)));
      const inside = (x) => x.kinds.length > 1 && on.some((y) => y === x.id || y.startsWith(x.id + "."));
      const drawn = v.street < 3 && [["flush draw", "Flush draw"], ["straight draw", "Open-ended draw"], ["gutshot", "Gutshot"]].map(([k, t]) => {
        const c = chart(v, p, { lens: "weight", filter: { ...noFilter(), draws: [k] }, eq });
        const n = sum(Array.from(c.reach));
        if (n < 0.05) return null;
        const all = sum(l.map((x) => x.n));
        const t2 = acting ? totals(v, c.reach, everyCombo) : null;
        return h("button.kind.sub", { type: "button", "aria-pressed": String(pos.filter.draws.includes(k)), onclick: () => refilter({ ...pos.filter, draws: pos.filter.draws.includes(k) ? pos.filter.draws.filter((x) => x !== k) : [...pos.filter.draws, k] }) },
          h("span.kind-top", h("b", t), h("b.num", share(n / all))), t2 && mixLine(t2.freq, v.acts, v.pot), h("small.soft.num", [t2 && !v.unpriced && `EV ${ev2(t2.ev)}`, count(n)].filter(Boolean).join(", ")));
      }).filter(Boolean);
      return h("div.kinds", h("p.soft.small", `Share of ${names[p]}'s range on the right. Tap to filter the chart, more than one if you like.`),
        l.map((x) => [row(x), inside(x) && h("div.kind-subs", x.kinds.map((y) => row(y, true)))]),
        drawn?.length > 0 && [h("h3", "All draws, pairs with a draw included"), drawn]);
    };
    const n = [0, 1].map((x) => combosIn(v.reach[x], v.board));
    const spreadOut = () => h("div.stackv", eq ? [h("p.soft.num", `${names[0]} has ${count(n[0])} here, ${names[1]} ${count(n[1])}.`), equityCurve(names, v.reach, eq)] : h("p.soft", failed || "Working out equity"));

    drawTab();
    fill(against, versus(names, v, null));
    equities(v.reach, v.board).then((e) => {
      eq = e;
      shown.forEach((s) => (s.work(), s.grid.paint()));
      fill(against, versus(names, v, eq));
      if (["over", "hands", "kinds", "eq"].includes(pos.tab)) drawTab();
    }, (e) => {
      failed = plain(e);
      fill(against, h("p.soft.small", failed));
      if (pos.tab === "eq") drawTab();
    });

    keys = (e) => {
      const k = e.key.toLowerCase();
      if (pos.tab === "quiz" && asked?.key(e)) return e.preventDefault();
      const lens = { s: "mix", e: "ev", q: "eq", r: "weight" }[k];
      if (e.key === "Backspace" && pos.at) goTo(pos.at - 1);
      else if (/^[1-9]$/.test(k) && v.acts[+k - 1]) toLine([...st, +k - 1]);
      else if (e.key === "Escape" && pos.k !== null) choose(null);
      else if (lens) (pos.lens = lens), render();
      else if (k === "p") look(1 - p);
      else if (k === "b") (pos.both = !pos.both), render();
      else if (k === "f") (pos.tab = pos.tab === "filter" ? "over" : "filter"), drawTools(), drawTab();
      else return;
      e.preventDefault();
    };
    lay([pos.both ? h("div.pair", shown.map((s) => h("section", h("h3", `${names[s.q]}${s.mine ? ", to act" : ""}`), s.box))) : own.box, tools, readout],
      [h("div.spot-head.hush", h("h2", `${names[me]} to act on the ${STREETS[v.street].toLowerCase()}`)), locked(), against, pickTab, chips, tab], !!pos.both);
  }

  /** Let the player decide how this decision is played, and answer it. */
  async function setPlay(v, st, first) {
    const hands = await editStrategy(v, names[v.player], first);
    if (!hands) return;
    o.tree = new SetTree(o.tree.origin || o.tree, st, hands);
    toLine(st);
  }
  const locked = () => {
    const l = o.tree.lock;
    if (!l) return null;
    const { origin: base, set: mine } = o.tree;
    return h("div.notice.locked", h("p", `${names[mine.player]}'s play on the ${STREETS[mine.street].toLowerCase()} is set by you. What follows is the best answer to it; what came before stays GTO.`),
      h("div.wrap", h("button.btn.small", { type: "button", onclick: () => setPlay(base.cache.get(l.join(".")), l, mine) }, "Change"), h("button.btn.small", { type: "button", onclick: () => { o.tree = base; render(); } }, "Remove")));
  };

  /** The way from here to the next card when nobody raises: a check or call, and a check behind if that is still to come. */
  function passive(v, st) {
    const i = v.acts.findIndex((a) => a.t === "x" || a.t === "c");
    if (i < 0 || v.next(i) === "show") return null;
    if (v.next(i) === "card") return { steps: [...st, i], say: `${names[v.player]} ${v.acts[i].t === "x" ? "checks" : "calls"}` };
    const next = o.tree.has([...st, i]) ? 0 : -1; // a check is always the first option of the player behind
    return next < 0 ? null : { steps: [...st, i, next], say: "both check" };
  }

  /** The board of next cards: equity, and how the next street is played where it is solved. way: the steps to the card, or null. */
  function cards(v, reach, p, way, take) {
    const now = way && pos.steps.length > way.steps.length && way.steps.every((x, i) => x === pos.steps[i]) ? parse(pos.steps[way.steps.length])[0] : null;
    const board = runouts({ tree: o.tree, board: v.board, reach, names, p, way, now, look: pos.runs, onLook: (x) => (pos.runs = x), take: take || (way && ((c) => toLine([...way.steps, name(c)]))) });
    return board;
  }

  const source = (v) => v.source === "set" ? "" : (v.source === "library" ? `Solved in advance, to within ${pct(v.exploit, 2)} of the pot of perfect play.`
    : o.tree.lean ? `Solved here to within ${pct(v.exploit, 2)} of the pot, then adjusted to this opponent.` : `Solved here just now, to within ${v.street === 1 ? "about " : ""}${pct(v.exploit, 2)} of the pot of perfect play.`)
    + (v.source === "live" && v.exploit > 0.02 ? " Time ran out, so this is rough: tighter ranges or fewer bet sizes give a better answer." : "") + " Only the bet sizes shown were considered.";

  /** Every suit combination of the hand picked, or of what the filter leaves, as small tiles. */
  function hands(v, st, s, eq, choose, again) {
    const { q: p, mine: acting, c } = s;
    const k = pos.k;
    const alone = k !== null;
    if (!alone && !c.on) return h("p.soft.empty", "Tap a hand in the chart to see each of its suit combinations, or set a filter to list the hands it leaves.");
    const reach = v.reach[p];
    const pool = (alone ? members(k) : everyCombo).filter((x) => (alone ? true : c.reach[x] > 0));
    const list = pool.sort((x, y) => (alone ? 0 : c.reach[y] - c.reach[x])).slice(0, alone ? 12 : 48);
    const t = acting ? totals(v, reach, alone ? members(k) : everyCombo.filter((x) => c.reach[x] > 0)) : null;
    const has = sum(pool.map((x) => c.reach[x]));
    const only = alone && pos.combo !== null && CLASS[pos.combo] === k && reach[pos.combo] > 0 ? pos.combo : null;
    const tile = (x) => {
      const dead = COMBOS[x].some((y) => v.board.includes(y));
      const w = reach[x];
      const f = acting ? v.at(x) : null;
      const e = eq?.by[p].get(x);
      if (dead || !w) return h("div.combo.none", cardsText(x), h("small", dead ? "on the board" : "not in range"));
      const ev = f && sum(f.freq.map((y, i) => y * f.ev[i]));
      return h("button.combo", { class: c.reach[x] ? "" : "dim", type: "button", "aria-pressed": alone && acting ? String(only === x) : undefined, onclick: () => (alone ? acting && ((pos.combo = only === x ? null : x), again()) : choose(CLASS[x])), style: f ? { "--fill": mixDown(f.freq, v.acts) } : {} },
        h("span.cb-top", cardsText(x), h("small.num", w < 0.995 ? pct(w) : "")),
        f && v.acts.map((a, i) => f.freq[i] >= 0.005 && h("span.cb-act.num", h("span", actLabel(a, { pot: v.pot })), h("b", share(f.freq[i])), alone && !v.unpriced && h("small", ev2(f.ev[i])))),
        h("span.cb-foot.num", f && !v.unpriced && h("span", "EV ", h("b", ev2(ev))), e !== undefined && h("span", "Eq ", h("b", pct(e)))));
    };
    return h("div.stackv", h("div.wk-say", h("h3", alone ? className(k) : "Hands in the filter"), alone ? h("button.btn.quiet.small", { type: "button", onclick: () => choose(null) }, "Let go") : h("span.soft.num", count(has))),
      t && !v.unpriced && h("p.soft.num", `${count(has)}. On average EV ${evs(t.ev)}.`),
      h("div.combo-tiles", list.map(tile)),
      pool.length > list.length && h("p.soft.small", `The ${list.length} most common of ${pool.length}.`),
      acting && alone && t && !v.unpriced && whyPanel({ tree: o.tree, v, st, names, mine: (only !== null ? [only] : members(k)).filter((x) => reach[x] > 0 && v.at(x)).map((x) => [x, reach[x]]), label: only !== null ? prettyAll([...COMBOS[only]].reverse()) : className(k) }),
      acting && alone && h("div.wrap", tutorLink(() => topic(v, st, k), `Ask about ${className(k)}`)));
  }
  const mixDown = (freq, acts) => {
    let at = 0;
    return `linear-gradient(90deg, ${acts.map((a, i) => [a, freq[i]]).reverse().filter(([, f]) => f >= 0.004).map(([a, f]) => `${actColor(a, acts)} ${(at * 100).toFixed(1)}% ${((at += f) * 100).toFixed(1)}%`).join(", ")})`;
  };

  function dealing(p, st) {
    const v = p.prev;
    const after = v.after(p.i);
    const street = STREETS[v.street + 1];
    const now = pos.steps[st.length];
    const take = (c) => (name(c) === now ? set({ at: st.length + 1, who: null }) : toLine([...st, name(c)]));
    keys = (e) => {
      if (e.key !== "Backspace") return;
      goTo(pos.at - 1);
      e.preventDefault();
    };
    const reach = reachAfter(v, p.i);
    const who = pos.who ?? 1;
    fill(felt, tableau({ names, stacks: after.stacks, bets: after.bets, board: v.board, slot: true, pot: after.pot, toAct: null, view: who, onView: (x) => { pos.who = x; render(); } }));
    lay([h("div.wk-say", h("h2", `Pick the ${street.toLowerCase()} card`), h("button.btn.small", { type: "button", onclick: () => take(pick(o.tree.deck(v.board))) }, "Random card")),
      h("div.lens.phone", seg([0, 1].map((x) => [x, names[x]]), who, (x) => { pos.who = x; render(); }, "Whose figures")), cards(v, reach, who, { steps: st, say: `${names[v.player]} ${v.acts[p.i].t === "x" ? "checks" : "calls"}` }, take)],
    [h("h3", `Both ranges going to the ${street.toLowerCase()}`), meeting(v, reach),
      h("p.soft.small", street === "Turn" ? "The turn is solved here, which takes up to 20 seconds." : "The river is solved here in a few seconds.")]);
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
      goTo(pos.at - 1);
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
      !folded && h("div.lens", seg([0, 1].map((x) => [x, names[x]]), who, (x) => { pos.who = x; render(); }, "Whose range")),
      h("p.soft.small", folded ? `What ${names[who]} wins the pot with.` : `${names[who]}'s hands at the end.`)],
    [h("div.stackv.wk-end", h("h2", folded ? `${names[v.player]} folds, ${names[who]} wins ${amount(finalPot(p))}` : v.street === 3 ? `Showdown for ${amount(finalPot(p))}` : `All-in for ${amount(finalPot(p))}`),
      h("p.soft", folded ? "Tap any step of the line to change it." : v.street === 3 ? "Both ranges as they arrive at showdown." : "Both ranges as the money goes in, with cards still to come."),
      h("div.wrap", h("button.btn", { type: "button", onclick: () => goTo(pos.at - 1) }, "Back one step"))),
    folded ? null : meeting(v, reach)]);
  }

  /** The line in words: ["BB checks", "BTN bets 12", "Turn T♠"]. */
  async function words(st) {
    const out = [];
    for (let j = 0; j < st.length; j++) {
      if (isCard(st[j])) out.push(`${STREETS[o.tree.board.length - 1 + st.slice(0, j).filter(isCard).length]} ${prettyAll(parse(st[j]))}`);
      else {
        const x = await o.tree.node(st.slice(0, j));
        out.push(bareSay(names[x.player], x.acts[st[j]]));
      }
    }
    return out;
  }

  /** The spot as plain text, for a message or notes. */
  async function spotText() {
    const st = pos.steps.slice(0, pos.at);
    const t = [o.title, `Board: ${prettyAll(o.tree.board)}`, `Pot ${bb(o.tree.start.pot)} bb, stacks ${names[0]} ${bb(o.tree.start.stacks[0])}, ${names[1]} ${bb(o.tree.start.stacks[1])}`, st.length ? `Action: ${(await words(st)).join(", ")}` : "No action yet"];
    const p = await place(st);
    if (p.kind === "node") {
      const v = p.node;
      t.push(`${names[v.player]} to act, pot ${bb(v.pot)} bb${v.toCall ? `, ${bb(v.toCall)} to call` : ""}`, `${v.unpriced ? "Set by hand" : "Solver"}: ${v.acts.map((a, i) => `${bareLabel(a, { pot: v.pot })} ${share(v.mix[i])}`).join(", ")}`);
      if (pos.k !== null) {
        const a = totals(v, v.reach[v.player], members(pos.k));
        if (a) t.push(`${className(pos.k)}: ${v.acts.map((x, i) => `${bareLabel(x, { pot: v.pot })} ${share(a.freq[i])}`).join(", ")}`);
      }
      [0, 1].forEach((x) => t.push(`${names[x]} range: ${rangeText(classes({ reach: v.reach[x], board: v.board }).map((y) => y?.weight || 0))}`));
    }
    return t.join("\n");
  }

  /** What the tutor needs to talk about this point. */
  async function topic(v, st, k) {
    const facts = [`No-limit hold'em cash, two players after the flop: ${names[0]} out of position, ${names[1]} in position. ${o.title}.`, ...(o.facts || [])];
    const said = await words(st);
    facts.push(`Board ${prettyAll(v.board)} (${texture(v.board).join(", ")}).`, said.length ? `Action since ${prettyAll(o.tree.board)}: ${said.join(", ")}.` : "No action yet on this street.",
      `${names[v.player]} to act. Pot ${bb(v.pot)} bb, ${bb(v.toCall)} bb to call, stacks ${names[0]} ${bb(v.stacks[0])}, ${names[1]} ${bb(v.stacks[1])}.`,
      `Solver, whole range: ${v.acts.map((a, i) => `${bareLabel(a, { pot: v.pot })} ${pct(v.mix[i], 1)}`).join(", ")}. Average EV ${v.ev.toFixed(2)} bb.`);
    if (o.tree.lean) facts.push(`This is not equilibrium play: ${names[o.tree.lean.foe]} is modelled as straying from it and ${names[1 - o.tree.lean.foe]} plays the best answer.`);
    const e = await equities(v.reach, v.board).catch(() => null);
    if (e) facts.push(`Equity: ${names[0]} ${pct(e.avg[0], 1)}, ${names[1]} ${pct(e.avg[1], 1)}.`);
    const g = families({ reach: v.reach[v.player], board: v.board, node: v, eq: e?.by[v.player] });
    for (const x of g.flatMap((f) => [{ ...f, name: `${f.name} (${f.about})` }, ...(f.kinds.length > 1 ? f.kinds : [])])) if (x.freq) facts.push(`${x.name}: ${pct(x.share, 1)} of the range; ${v.acts.map((a, i) => `${bareLabel(a, { pot: v.pot })} ${pct(x.freq[i])}`).join(", ")}; EV ${x.ev.toFixed(2)}${x.eq === null ? "" : `, equity ${pct(x.eq)}`}.`);
    [0, 1].forEach((p) => {
      const c = classes({ reach: v.reach[p], board: v.board });
      const top = Math.max(...c.map((x) => x?.weight || 0));
      facts.push(`${names[p]}'s main hands here: ${rangeText(c.map((x) => (x && x.weight > top * 0.5 ? 1 : 0)))}.`);
    });
    if (k !== undefined) {
      const mine = members(k).filter((c) => v.reach[v.player][c] > 0 && v.at(c));
      const a = totals(v, v.reach[v.player], mine);
      if (a) facts.push(`The hand in question is ${className(k)}: ${v.acts.map((x, i) => `${bareLabel(x, { pot: v.pot })} ${pct(a.freq[i])} (EV ${a.evs[i].toFixed(2)})`).join(", ")}.`);
      if (mine.length > 1) facts.push("By combo: " + mine.map((c) => `${prettyAll([...COMBOS[c]].reverse())} ${v.acts.map((x, i) => `${bareLabel(x, { pot: v.pot })} ${pct(v.at(c).freq[i])}`).join("/")}`).join("; ") + ".");
    }
    facts.push("EVs count from this decision on, so folding is 0. Only the listed bet sizes were allowed.");
    const where = `${o.title}, ${prettyAll(v.board)}`;
    return { kind: "topic", place: { ...(o.tree.stored.size && { flop: o.tree.id }), tree: o.tree, steps: st, names, title: o.title }, title: k === undefined ? where : `${className(k)}: ${where}`, facts, opener: k === undefined ? `What is ${names[v.player]} trying to do here?` : `Why is ${className(k)} played this way here?` };
  }

  const onKey = (e) => {
    if (e.target.closest?.("input,select,textarea,dialog") || e.metaKey || e.ctrlKey || e.altKey) return;
    if (bar.key(e)) return e.preventDefault();
    keys(e);
  };
  addEventListener("keydown", onKey);
  render();
  return {
    stop() {
      run++;
      stopSolve();
      removeEventListener("keydown", onKey);
    },
    swap(tree) {
      o.tree = tree;
      render();
    },
    redraw: render,
    get tree() { return o.tree; },
  };
}
