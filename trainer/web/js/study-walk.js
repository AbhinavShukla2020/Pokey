// Postflop explorer: walk a tree (library or live) with both ranges in view at every decision.
import { seen } from "./because.js";
import { fold } from "./study-fold.js";
import { h, fill, bb, pct, pick, sum, toast } from "./util.js";
import { CLASS, COMBOS, className, name, parse, pretty, prettyAll, texture } from "./cards.js";
import { HINT_SAY, shutFlop, shutSay, RARE_SAYS, STREETS, actLabel as bareLabel, actSay as bareSay, isAggro, kindOf, offLine, roughSizes, sizeless, toDo, laterOff } from "./model.js";
import { stopSolve } from "./engine.js";
import { rangeGrid } from "./grid.js";
import { card, cardRow } from "./table.js";
import { actLabel, amount, bringUp, classes, combosIn, count, covered, drillLink, equities, ev2, evs, families, members, num, onlyRow, plain, progressPanel, seg, share, strip, tiles, tilesToCome, trail, tutorLink } from "./study-kit.js";
import { cardAt, equityBar, equityCurve, isCard, nextCard, reachAfter, readCombo, sameAct, tableau, versus } from "./study-parts.js";
import { runouts } from "./study-runouts.js";
import { canSimplify, simplePanel, spotOf } from "./study-simple.js";
import { whyPanel } from "./study-why.js";
import { onward, storyPanel } from "./hand-river.js";
import { suitsOf } from "./study-say.js";
import { comboOf, postDealer, quizPanel } from "./study-quiz.js";
import { bucketsPanel, chart, comboTile, everyCombo, filterChips, filterPanel, filtered, handSays, hoverCard, kindsPanel, madeKey, madeOf, matcher, noFilter, totals, viewSays, viewsFor } from "./study-view.js";
import { NOT_SURE, STEPS, costGate, costHand, costSay, costs, doing, plays } from "./study-cost.js";
import { CARDS_KEY, groundOf, handSay } from "./study-blockers.js";
import { otherBets } from "./menu.js";
import { toolbar, visited } from "./study-saved.js";
import { SetTree, canSet, compareWith, editStrategy } from "./study-lock.js";
import { askOther, canAsk } from "./study-other.js";
import { icon } from "./app.js";
import { planLink } from "./playbook-link.js";
import { explains } from "./study-explain.js";
import { rangeText } from "./rangepicker.js";
export { deckPicker } from "./study-parts.js";

/** The views of the chart by what they answer. */
const VIEW_GROUPS = [["What to do", ["mix", "mixev", "cost"]], ["Why", ["cards", "eq", "eqr", "ev"]], ["Who has what", ["weight"]]];

/**
 * walk(el, {tree, names: [oop, ip], title, pos, before, opts, open, drill, extra, onBoard, tools})
 *   pos     {steps, at, k, combo, lens, who, tab, filter, both}: where we are; kept up to date in place
 *   before  columns of the strip for what came before this tree
 *   opts()  -> what go("study", ...) needs to come back to this tree, without the position
 *   open(opts), drill(node) -> description of a drill for "Practise this", or null
 *   plan(node, steps) -> the spot for a plan of the player's (playbook.js studySpot()), or a promise of it
 *   extra(node, steps, toLine) -> what the caller adds, by the question it answers, each part an element, a list or null:
 *           {top: said before anything else, range: under all hands, practise: things to do, more}; a list alone is `top`
 *   note(spot, steps) -> the panel for a note of the player's own at a decision, or null; spot as toolbar() has it
 *   sure    may Practice grade this pot? Where given, the chart can also show what a mistake costs (study-cost.js)
 *   shown() is told whenever a point has been reached and drawn
 *   quizId  the library's name for this flop, when answers in the quiz can be dealt again by Practice
 *   onBoard() what tapping the first board does; tools([board, toolbar]) puts the board and the buttons for the spot somewhere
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
  pos.tab ??= pos.k === null ? "kinds" : "hands";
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
  const acts = h("div.wk-acts");
  const more = h("div.wk-more");
  const frame = h("div.wk.post", line, main, felt, acts, more);
  const board = h("span.head-board"); // a phone has no room for the table, so the board stands in the heading there
  const table = (t) => (fill(felt, tableau(t)), fill(board, cardRow(t.board, { small: true })));
  fill(el, frame);
  const says = explains();
  const lay = (m, x, both = false, a = null) => (frame.classList.toggle("both", both), a === says.el || says.hide(), fill(main, m), fill(acts, a), fill(more, x));
  /** The chart comes where the card was picked, also when that was further down the page. */
  const toTop = () => frame.getBoundingClientRect().top < 0 && scrollTo(0, 0);
  const jump = (steps) => steps && set({ steps, at: steps.length, who: null, filter: loose() });
  const bar = toolbar({
    spot: () => ({ name: `${o.title.split(", ").slice(0, 2).join(", ")}, ${prettyAll(o.tree.board)}`, sub: said || "First decision", base: `${o.title} ${o.tree.board}`, opts: { ...o.opts(), steps: pos.steps, at: pos.at, k: pos.k } }),
    text: () => spotText(), undo: () => jump(past.undo()), redo: () => jump(past.redo()), can: () => [past.back, past.on], open: o.open,
  });
  o.tools?.([board, bar]);
  let said = ""; // the line so far in words

  /** The parts of the filter that make sense at another decision. */
  const loose = () => ({ ...pos.filter, act: null, ev: null });
  const set = (x) => {
    dropStep();
    Object.assign(pos, { only: null }, x);
    past.push(pos.steps);
    bar.update();
    render();
  };
  const toLine = (steps) => set({ steps, at: steps.length, who: null, filter: loose() });
  const goTo = (at) => set({ at, who: null, filter: loose() });

  /* One card higher or lower: the line, the hand and the open panel stay, and what is on the screen stays until the other card is worked out. */
  let step = null; // the one being worked out: {c: the card}
  let from = null; // where the last one came from and led to: {tree, was, now: steps, cards: [left, new]}
  const cardStep = h("div.card-says", { role: "status", hidden: true });
  const dropStep = () => {
    if (!step) return;
    step = null;
    halt();
  };
  /** The card that can be stepped and its neighbours, or null: {j: its place in the line, c, to(dir) -> a card or null}. From the card being worked out, if there is one. */
  const stepper = () => {
    const j = cardAt(pos.steps, pos.at);
    if (j < 0 || (o.tree.lock && isCard(o.tree.lock[j]))) return null;
    const c = step?.c ?? parse(pos.steps[j])[0];
    const taken = [...o.tree.board, ...pos.steps.filter((x, i) => isCard(x) && i !== j).flatMap((x) => parse(x)), ...(pos.combo !== null ? COMBOS[pos.combo] : [])];
    return { j, c, to: (dir) => nextCard(c, dir, taken) };
  };
  /** The same line with another card at j. Every street up to where we are is solved on the way. */
  async function carry(j, c, live) {
    const { steps, at } = pos;
    const tree = o.tree;
    const out = [...steps.slice(0, j), name(c)];
    let end = false; // the actions there are not the same, so what comes later is left out
    for (let i = j + 1; i < at; i++) {
      if (isCard(steps[i])) out.push(steps[i]);
      else {
        const [was, now] = [await tree.node(steps.slice(0, i)), await tree.node(out)];
        const k = sameAct(now.acts, was.acts[steps[i]]);
        if (k < 0) throw new Error("The solver does not play this line on that card.");
        end ||= k !== steps[i] || now.acts.length !== was.acts.length;
        out.push(k);
      }
      if (!live()) return null;
    }
    const here = out.length;
    await place(out);
    return { steps: end ? out : [...out, ...steps.slice(at)], at: here };
  }
  async function stepCard(dir) {
    const x = stepper();
    const c = x?.to(dir) ?? null;
    if (c === null) return;
    if (busy) return set({ steps: pos.steps.map((y, i) => (i === x.j ? name(c) : y)) }); // nothing to keep on the screen yet
    dropStep();
    const left = parse(pos.steps[x.j])[0];
    const me = c === left ? null : (step = { c });
    drawStrip(run);
    if (!me) return; // back at the card on the screen
    const was = pos.steps.slice(0, pos.at);
    const live = () => step === me;
    try {
      if (halted) {
        await halted;
        if (!live()) return;
        halted = null;
      }
      const job = carry(x.j, c, live);
      under = job.catch(() => {});
      const to = await job;
      if (!to || !live()) return;
      step = null;
      from = { tree: o.tree, was, now: to.steps.slice(0, to.at), cards: [left, c] };
      set(to);
    } catch (e) {
      if (!live()) return;
      step = null;
      drawStrip(run);
      if (String(e?.message || e) !== "stopped") toast(plain(e));
    }
  }
  /** The hand `c` of player `p` on to its next decision: a street of the line that is not solved yet, or a new card after the usual plays. */
  async function dealOn(p, c, open) {
    dropStep();
    const me = (step = { on: true });
    const live = () => step === me;
    const tree = o.tree;
    const { steps, at } = pos;
    const run = async () => {
      if (open < steps.length) return await tree.node(steps.slice(0, open + 1)), { steps, at };
      const x = await onward(tree, steps, p, c, live);
      if (x.end || !live()) return x;
      const out = [...x.steps];
      if (x.over) return { steps: out, at: out.length };
      let v = await tree.node(out.slice(0, -1));
      out.push(name(pick(tree.deck(v.board).filter((y) => !COMBOS[c].includes(y)))));
      for (v = await tree.node(out); v.player !== p && live(); v = await tree.node(out)) out.push(v.acts.reduce((a, y, i) => (y.t !== "f" && (a < 0 || v.mix[i] > v.mix[a]) ? i : a), -1));
      return { steps: out, at: out.length };
    };
    try {
      if (halted) await halted, (halted = null);
      if (!live()) return;
      const job = run();
      under = job.catch(() => {});
      const x = await job;
      if (!live()) return;
      step = null;
      if (x.end) return toast(x.end), void render();
      set({ ...x, k: CLASS[c], combo: c, who: null, filter: loose() });
    } catch (e) {
      if (!live()) return;
      step = null;
      render();
      if (String(e?.message || e) !== "stopped") toast(plain(e));
    }
  }
  /** What the other card changes, for as long as the decision it led to is on the screen. */
  async function sayStep(v, st, k, one) {
    const f = from;
    const mine = f && f.tree === o.tree && f.now.join(".") === st.join(".") && f.tree.has(f.was) && !v.unpriced ? {} : null;
    cardStep.asked = mine;
    if (!mine) return fill(cardStep), void (cardStep.hidden = true);
    const live = () => cardStep.asked === mine;
    if (!f.pair) cardStep.hidden = true; // what stands there is about the card before
    try {
      const a = await f.tree.node(f.was);
      if (a.player !== v.player || a.unpriced) throw 0;
      f.pair ??= Promise.all([import("./flop-notes.js"), equities(a.reach, a.board), equities(v.reach, v.board)]).then(async ([m, p, q]) => ({ m, p: await m.cardPair(a, v, f.cards, [p, q], names) }));
      const { m, p } = await f.pair;
      if (!live()) return;
      cardStep.hidden = false;
      fill(cardStep, h("h3", `${pretty(f.cards[1])} instead of ${pretty(f.cards[0])}`), m.cardSays(p, k, one).map((x) => h("div", h("p", x.text), x.figures && h("p.soft.small.num", x.figures))));
    } catch {
      if (live()) cardStep.hidden = true;
    }
  }

  /** What stands at a point in the line: a decision, a card to come, or the end of the hand. */
  async function place(steps, onProgress, look) {
    const last = steps[steps.length - 1];
    if (typeof last === "number") {
      const prev = await place(steps.slice(0, -1), onProgress, true);
      if (!prev.node?.acts[last]) throw new Error("That line does not exist in this tree.");
      const kind = prev.node.next(last);
      if (kind !== "node") return { kind, prev: prev.node, i: last };
    }
    return { kind: "node", node: await (look ? seen(o.tree, steps) : o.tree.node(steps, onProgress)) };
  }

  async function drawStrip(id) {
    const items = [...(o.before || []), { board: cardRow(o.tree.board, { small: true }), title: STREETS[o.tree.board.length - 2], sub: num(o.tree.start.pot), hint: o.onBoard ? "Choose another board" : "Pot at the start", onView: o.onBoard || (() => goTo(0)) }];
    const by = stepper();
    const ends = by && [-1, 1].map((dir) => { const c = by.to(dir); return c === null ? null : pretty(c); });
    let missing = false;
    let open = null; // the decision the line ends in
    for (let j = 0; j <= pos.steps.length; j++) {
      const st = pos.steps.slice(0, j);
      const now = pos.at === j;
      const view = () => goTo(j);
      let p;
      try {
        // Only what is known already: the strip never starts a solve of its own.
        if (typeof st[j - 1] !== "number" && !o.tree.has(st)) throw 0;
        if (typeof st[j - 1] === "number" && !o.tree.has(st)) {
          const prev = o.tree.has(st.slice(0, -1)) && (await seen(o.tree, st.slice(0, -1)));
          if (!prev || prev.next(st[j - 1]) === "node") throw 0;
        }
        p = await place(st, undefined, true);
      } catch {
        missing = true;
        items.push({ end: "Next", sub: busy ? "solving" : "not solved", now, onView: view });
        break;
      }
      if (id !== run) return;
      if (p.kind === "node") {
        const v = p.node;
        if (j === pos.steps.length) open = v;
        items.push({
          who: names[v.player], stack: num(v.stacks[v.player]), acts: v.acts, freq: v.mix, pot: v.pot, chosen: pos.steps[j] ?? -1, now, onView: view,
          onPick: (i) => (pos.steps[j] === i ? goTo(j + 1) : toLine([...st, i])),
        });
      } else if (p.kind === "card") {
        const c = pos.steps[j];
        items.push({ board: c ? [card(parse(c)[0], { small: true })] : h("span.slot", "?"), title: STREETS[p.prev.street + 1], sub: num(finalPot(p)), hint: "Pick the card", now, onView: view, ...(c && by?.j === j && { step: { lower: ends[0], higher: ends[1], go: stepCard, busy: step?.c !== undefined ? `${pretty(step.c)}\u2026` : "" } }) });
      } else items.push({ end: p.kind === "fold" ? "Fold" : p.prev.board.length === 5 ? "Showdown" : "All-in", sub: `Pot ${num(finalPot(p))}`, now, onView: view });
    }
    // One tap to the next card when nobody bets any more, as the seats still to act are before the flop.
    const way = open && passive(open, pos.steps);
    if (way) items.push({ wait: STREETS[open.street + 1], hint: `${way.say[0].toUpperCase()}${way.say.slice(1)}, then pick the card`, onView: () => toLine(way.steps) });
    if (id === run) {
      const held = line.contains(document.activeElement) && document.activeElement.dataset.by;
      fill(line, strip(items, line.firstChild?.scrollLeft ?? 0));
      if (held) line.querySelector(`[data-by="${held}"]`)?.focus({ preventScroll: true });
    }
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
        lay(covered(panel), null, false, tilesToCome(["A flop takes some minutes, because every turn and river is worked out with it.", "A turn takes some seconds, up to a minute when both can hold many hands.", "A river takes a few seconds."][n - 3]));
        toTop();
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
      if (pos.was && otherBets(pos.was, said)) toast("The solved bets have other sizes now. This is the same line with today's sizes.");
      delete pos.was;
      visited(bar.spot());
      o.shown?.();
      p.kind === "node" ? decision(p.node, st) : p.kind === "card" ? dealing(p, st) : ending(p, st);
    } catch (e) {
      if (id !== run) return;
      busy = null;
      const why = String(e?.message || e);
      if (why !== "stopped" && !e?.unsolved && !/rare|would need|empty|exist/.test(why)) console.error(e);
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
      const prev = o.tree.has(from.slice(0, -1)) && (await seen(o.tree, from.slice(0, -1)));
      if (!prev || id !== run) return;
      const m = prev.after(from[from.length - 1]);
      Object.assign(at, { stacks: m.stacks, bets: card ? [0, 0] : m.bets, pot: m.pot, board: card ? [...prev.board, ...parse(st[st.length - 1])] : prev.board });
    }
    table(at);
  }

  function decision(v, st) {
    el.style.minHeight = "";
    const me = v.player;
    let eq = null;
    let failed = null;
    const p = pos.who === 1 - me ? 1 - me : me;
    const acting = p === me;
    const look = (x) => { pos.who = x; render(); };
    table({ names, stacks: v.stacks, bets: v.bets, board: v.board, pot: v.pot, toAct: me, view: p, onView: look });

    let peek = null; // the action a mouse rests on: the chart shows it alone for as long
    // What a mistake costs: one play at a time, at first the range's own favourite, which is what somebody does who always does the same.
    const priceable = o.sure !== undefined && !v.unpriced;
    const cost = priceable ? costs(v, { sure: o.sure, tree: o.tree, names }) : null;
    // What the cards one holds take away from the other range, on turns and rivers. The answers to a bet are read out first.
    const countable = v.street > 1 && !v.unpriced;
    let ground = null;
    const choices = priceable ? plays(v) : [];
    const bare = (a) => (isAggro(a) && roughSizes({ street: v.street, view: v }) ? (a.t === "b" ? "Bet" : "Raise") : actLabel(a, { pot: v.pot }));
    const priced = () => (choices.includes(pos.only) ? pos.only : choices.reduce((a, b) => (v.mix[b] > v.mix[a] ? b : a)));
    // One chart per player shown. Each keeps what it was drawn from, so that a new filter or view only repaints it.
    const side = (q) => {
      const mine = q === me;
      const views = [...viewsFor(v, mine), ...(mine && priceable ? [["cost", "Cost of a mistake"]] : []), ...(mine && countable ? [["cards", "Cards that matter"]] : [])];
      const lens = views.some(([k]) => k === pos.lens) ? pos.lens : views[0][0] === "mix" && pos.lens !== "weight" ? "mix" : "weight";
      const s = { q, mine, lens, views };
      s.work = () => (s.c = chart(v, q, { lens: s.lens, filter: mine ? pos.filter : loose(), eq, only: mine ? peek ?? (lens === "cost" ? priced() : pos.only ?? null) : null, cost, ground }));
      s.work();
      s.grid = rangeGrid({
        cells: (k) => s.c.cells(k), picked: pos.k ?? undefined, tips: false, label: `${names[q]}'s hands`,
        onPick: (k) => choose(pos.k === k ? null : k),
        onHover: (k) => (k === null || k === pos.k ? s.tip.hide() : s.tip.show(k, s.grid.querySelector(`[data-k="${k}"]`))),
      });
      s.grid.classList.toggle("noted", !["mix", "weight", "cost", "cards"].includes(s.lens));
      s.grid.classList.toggle("costs", s.lens === "cost");
      s.box = h("div.board13", s.grid);
      s.tip = hoverCard(s.box, (k) => handSays(v, s.c, k, mine));
      return s;
    };
    const shown = pos.both ? [side(0), side(1)] : [side(p)];
    const own = shown.find((s) => s.q === p);

    const choose = (k) => {
      el.style.minHeight = `${innerHeight - el.getBoundingClientRect().top}px`; // a hand with less to say must not pull a page that is scrolled down
      if (pos.k !== k) pos.combo = null;
      pos.k = k;
      if (k !== null) pos.tab = "hands";
      else if (pos.tab === "hands") pos.tab = "kinds";
      shown.forEach((s) => (s.grid.mark(k), s.tip.hide()));
      drawTab();
      drawActs();
      drawCost();
      if (k !== null && !pricing) bringUp(acts);
    };
    const refilter = (f) => {
      pos.filter = f;
      shown.forEach((s) => (s.work(), s.grid.paint()));
      drawTools();
      drawTab();
      drawActs();
    };

    const tools = h("div.lens");
    const drawTools = () => {
      const n = filtered(pos.filter);
      const view = h("select.view", { "aria-label": "What the chart shows" }, VIEW_GROUPS.map(([t, l]) => [t, own.views.filter(([k]) => l.includes(k))]).filter(([, l]) => l.length).map(([t, l]) => h("optgroup", { label: t }, l.map(([k, n]) => h("option", { value: k, selected: k === own.lens }, n)))));
      view.addEventListener("change", () => { pos.only = null; pos.lens = view.value; render(); });
      const mode = (on, label, path, f, text = label) => h("button.btn.mode", { type: "button", "aria-pressed": String(!!on), "aria-label": label, title: label, onclick: f }, icon(path), h("span", text));
      fill(tools, seg([0, 1].map((x) => [x, names[x]]), p, look, "Whose range"), view,
        mode(pos.tab === "filter", n ? `Filter, ${n} in use` : "Filter", "M4 6h16M7 12h10M10 18h4", () => { pos.tab = pos.tab === "filter" ? "kinds" : "filter"; drawTools(); drawTab(); if (innerWidth <= 760 && pos.tab === "filter") tab.scrollIntoView({ block: "start" }); }, n ? `Filter ${n}` : "Filter"),
        mode(pos.both, "Both ranges", "M4 5h6.5v14H4zM13.5 5H20v14h-6.5z", () => { pos.both = !pos.both; render(); }));
    };
    drawTools();
    const pricing = shown.some((s) => s.mine && s.lens === "cost");
    const only = (pricing || shown.some((s) => s.mine && s.lens === "mix")) && onlyRow(pricing ? choices.map((i) => v.acts[i]) : v.acts, { pot: v.pot, ...(pricing && { all: false, label: bare }), value: pricing ? choices.indexOf(priced()) : pos.only ?? null, onPick: (i) => {
      pos.only = pricing ? choices[i] : i;
      shown.forEach((s) => (s.work(), s.grid.paint()));
      if (pricing) return drawCost();
      only.classList.toggle("on", i !== null);
      // On a phone the row stands below the reason (study.css), so the chart it changes is brought back.
      if (innerWidth <= 760 && i !== null) own.box.querySelector(".grid13")?.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion:reduce)").matches ? "auto" : "smooth" });
    } });
    if (only) only.classList.toggle("on", pricing || (pos.only ?? null) !== null);
    /** Under the chart: what the colours mean, the range in a sentence, and of the hand picked the figure. */
    const costBox = pricing && h("section.cost-says", { "aria-label": "What it costs" });
    const drawCost = () => {
      if (!pricing) return;
      const i = priced(), label = actLabel(v.acts[i], { pot: v.pot }), all = costSay(v, i, cost, label), shut = costGate(v, { sure: o.sure, tree: o.tree });
      const l = pos.k === null || shut ? [] : costHand(v, pos.k, i, cost);
      fill(costBox,
        !shut && h("p.cost-key", STEPS.map(([t, says], n) => all.n[n] > 0 && h("span", { title: says }, h("i", { style: { background: `var(--cost-${n})` } }), t)), all.n[4] > 0 && h("span", h("i", { style: { background: "var(--cost-none)" } }), NOT_SURE)),
        pos.k === null || shut ? h("p", all.text) : !l.length ? h("p", `${className(pos.k)} is not in ${names[p]}'s range here.`)
          : l.map((x) => h("p", { "data-step": x.cost.step ?? "none" }, l.length > 1 && h("b", `${x.cards.length > 4 ? `${x.cards.slice(0, 4).join(", ")} and ${x.cards.length - 4} more` : x.cards.join(", ")}: `), x.cost.step === null ? [h("b", `${NOT_SURE}. `), x.cost.why]
            : !x.cost.step ? [h("b", "Costs nothing. "), kindOf(v.acts[x.best]) === kindOf(v.acts[i]) ? `${doing(v, i, label)} is what the solver does most.` : "As good as the best play, as far as we can tell."]
              : [h("b", `${STEPS[x.cost.step][0]} mistake. `), `${doing(v, i, label)} gives up about ${evs(Math.max(0.1, Math.round(x.loss * 10) / 10)).replace(/(\.\d)0(?= bb$)/, "$1")}, ${pct(x.share)} of ${v.toCall > 0 ? "what is at stake" : "the pot"}. Better: ${toDo((v.street === 3 || sizeless(v)) && isAggro(v.acts[x.best]) ? (v.acts[x.best].t === "b" ? "Bet" : "Raise") : bare(v.acts[x.best]))}.`])),
        !shut && pos.k === null && h("p.soft.small", "Tap a hand for the figure. The steps are the marks Practice gives. Striped hands are not good, and not bad: we cannot tell."));
    };

    const cardsKey = shown.some((s) => s.mine && s.lens === "cards") && h("section.cost-says", { "aria-label": "Cards that matter" });
    const cardsBox = h("section.cards-says", { role: "status", hidden: true });
    const drawCards = () => {
      if (cardsKey) fill(cardsKey, !ground ? h("p.soft", "Counting") : ground.shut ? h("p", ground.shut) : [h("p.cost-key", CARDS_KEY(ground).map((t, n) => h("span", h("i", { style: { background: `var(--cards-${["good", "bad", "none"][n]})` } }), t))),
        h("p.soft.small", ground.call ? `What a hand's own cards take out of ${ground.foe}'s range, next to a call.` : `What a hand's own cards take out of ${ground.foe}'s range, if ${ground.me} bets. Good for a bluff when calls go, bad when folds go.`)]);
      const l = pos.k === null || !acting || !ground || ground.shut ? [] : members(pos.k).filter((c) => v.reach[me][c] > 0 && v.at(c) && (pos.combo === null || CLASS[pos.combo] !== pos.k || c === pos.combo));
      const x = l.length ? handSay(ground, l) : null;
      cardsBox.hidden = !x;
      fill(cardsBox, x && [h("h3", "Do your cards matter?"), h("p", x.suits && h("b", `${x.suits}: `), x.text), x.more && h("p.soft.small", x.more)]);
    };
    if (countable) groundOf({ v, tree: o.tree, steps: st, names }).then((g) => { ground = g; if (cardsKey) shown.forEach((s) => (s.work(), s.grid.paint())); drawCards(); }, () => { ground = { shut: "This could not be counted here." }; drawCards(); });

    const against = h("div");
    const chips = h("div");
    const tab = h("div.wk-tab");
    // Below the chart the panels stand by the player's question: this hand, all hands, practise it, and the rest behind "More". The names of the panels are the old ones, as spots kept from before have them.
    const added = !o.tree.lock ? o.extra?.(v, st, toLine, o.tree) : null;
    const extra = Array.isArray(added) ? { top: added } : added || {};
    const quizzes = !v.unpriced && !o.tree.lean;
    const groups = {
      practise: [(extra.practise || priceable || o.plan || o.drill?.(v)) && ["practise", "This spot"], quizzes && ["quiz", "Quiz"]].filter(Boolean),
      over: [["over", "About this spot"], v.street < 3 && ["next", "Runouts"], ["eq", "Equity"], canSimplify(o.tree, v) && ["simple", "Simplify"]].filter(Boolean),
    };
    const groupOf = (t) => Object.keys(groups).find((g) => groups[g].some(([x]) => x === t)) || t;
    if (!["filter", "hands", "kinds"].includes(pos.tab) && !groups[groupOf(pos.tab)]) pos.tab = /^(practise|quiz)$/.test(pos.tab) && groups.practise.length ? groups.practise[0][0] : "over";
    const toTab = (t) => { pos.tab = t; drawTools(); drawTab(); };
    const pickTab = seg([["hands", "This hand"], ["kinds", "All hands"], groups.practise.length > 0 && ["practise", "Practise"], ["over", "More"]].filter(Boolean), groupOf(pos.tab), (g) => toTab(groups[g]?.[0][0] ?? g), "What to look at", "tabs");
    const inner = Object.fromEntries(Object.entries(groups).filter(([, l]) => l.length > 1).map(([g, l]) => [g, seg(l, pos.tab, toTab, g === "over" ? "More" : "Practise", "seg.subs")]));
    const innerBox = h("div.subs-box");
    // Under the chart: the hand picked, or what the colours mean.
    const readout = h("p.soft.small.readout.num");
    const drawTab = () => {
      pickTab.set(groupOf(pos.tab));
      const sub = inner[groupOf(pos.tab)];
      sub?.set(pos.tab);
      if (innerBox.firstChild !== (sub || null)) fill(innerBox, sub);
      frame.classList.toggle("quizzing", pos.tab === "quiz");
      if (pos.tab !== "quiz") frame.classList.remove("asking");
      const x = pos.k === null ? null : own.c.all[pos.k];
      fill(readout, pos.k !== null && acting ? null : pos.k === null ? [viewSays(own.lens, own.c, names[p]), own.lens === "weight" && madeKey([p, 1 - p].map((q) => [names[q], v.reach[q]]), v.board)] : [h("b", className(pos.k)), " ", !x ? `is not in ${names[p]}'s range` : [x.freq && v.acts.map((a, i) => [x.freq[i], a]).filter(([f]) => f >= 0.005).map(([f, a]) => `${actLabel(a, { pot: v.pot })} ${share(f)}`).join(", "), x.ev !== null && !v.unpriced && `EV ${ev2(x.ev)}`, x.eq !== null && `equity ${pct(x.eq)}`].filter(Boolean).join(", ")]);
      fill(chips, filterChips(pos.filter, v, refilter));
      fill(tab, { over, practise, hands: () => hands(v, st, own, eq, choose, () => (drawTab(), drawActs())), kinds, eq: spreadOut, next: () => cards(v, v.reach, p, passive(v, st)), simple: () => simplePanel({ tree: o.tree, v, st, names, open: (row) => o.open({ mode: "solver", solve: true, tree: row.tree, spot: spotOf(row, o.title, names) }) }), quiz, filter: () => filterPanel(pos.filter, { v, acting, span: own.c.span, change: refilter, blockers: true }) }[pos.tab]());
    };

    const follow = (i) => (pos.steps[st.length] === i ? goTo(st.length + 1) : toLine([...st, i]));
    /** The options, for the whole range, for what the filter leaves of it, or for the hand picked. They stay in view whatever is looked at below. */
    const drawActs = () => {
      const sorted = own.mine ? own.c.reach : v.reach[me];
      const picked = pos.k !== null && acting;
      // The hand stays picked from one decision to the next, also where the other player cannot have it.
      const hand = picked && members(pos.k).some((c) => v.reach[me][c] > 0 && v.at(c));
      const one = hand && pos.combo !== null && CLASS[pos.combo] === pos.k && sorted[pos.combo] > 0 ? pos.combo : null;
      const t = totals(v, sorted, one !== null ? [one] : hand ? members(pos.k) : everyCombo);
      const what = hand ? `with ${one !== null ? prettyAll([...COMBOS[one]].reverse()) : className(pos.k)}` : own.mine && own.c.on ? "filtered hands" : "whole range";
      const has = hand && (one !== null ? eq?.by[me].get(one) : own.c.all[pos.k]?.eq);
      const worth = (x) => (v.unpriced || t?.alone ? [] : [`EV ${evs(x)}`]);
      fill(acts, h("div.stackv.over",
        h("div.wk-say", { class: hand || own.c.on ? "" : "whole" }, h("h3", hand ? `${names[me]} ${what}` : `${names[me]}, ${what}`), hand ? h("button.btn.quiet.small", { type: "button", onclick: () => choose(null) }, "Whole range") : h("span.soft.num", t ? [count(t.n), ...worth(own.c.on ? t.ev : v.ev)].join(", ") : "")),
        tiles(v.acts, t ? t.freq : null, { ev: v.unpriced || !t || t.alone || pricing ? null : hand ? t.evs : t.taken, combos: hand ? undefined : t?.n ?? 0, pot: v.pot, chosen: pos.steps[st.length], onPick: follow, onPeek: own.mine && ((i) => { peek = i; own.work(); own.grid.paint(); }) }),
        pricing && costGate(v, { sure: o.sure, tree: o.tree }) ? null : v.hint ? h("p.notice", HINT_SAY) : shutFlop(v) ? h("p.notice", shutSay(v)) : offLine({ street: v.street, view: v }) && h("p.notice", RARE_SAYS),
        !t ? h("p.notice", hand ? `The filter leaves no ${className(pos.k)}.` : "No hand fits the filter.")
          : hand ? h("div.act-foot", h("p.soft.small.num", [has > 0 && `${pct(has)} equity`, ...(v.unpriced || t.alone || pricing ? [] : [`worth ${evs(t.ev)}`])].filter(Boolean).join(", ")), tutorLink(async () => says.told(await topic(v, st, pos.k)), `Ask about ${className(pos.k)}`))
            : picked && h("p.soft.small", `${names[me]} never has ${className(pos.k)} here, so these are the numbers of the whole range.`)), groupBox, cardStep, says.el, cardsBox);
      drawCards();
      sayGroup(hand);
      sayStep(v, st, hand ? pos.k : null, one);
      says.show({ v, names, tree: o.tree, steps: st, title: o.title, ...(o.quizId && { id: `${o.quizId}|${st.join(".")}` }) }, hand ? pos.k : null, one, () => topic(v, st, hand ? pos.k : undefined));
    };
    /** What the filter leaves, in a sentence: how it is played next to the others, and why. */
    const groupBox = h("div.group-says", { role: "status", hidden: true });
    let groupAsk = 0;
    const sayGroup = async (hand) => {
      const id = ++groupAsk;
      const f = pos.filter;
      if (hand || !own.mine || !own.c.on || !eq) return void (groupBox.hidden = true);
      const { groupSays } = await import("./group-say.js");
      if (id !== groupAsk) return;
      const m = eq.by[me];
      const x = groupSays({ v, eq, names, filter: f, fits: matcher(f, v, v, m), base: f.holds?.length ? matcher({ ...f, holds: [] }, v, v, m) : () => true }); // without a card held, everything else in the range is the other side
      fill(groupBox, x && [h("h3", "How these hands are played"), h("p", x.text), x.figures && h("p.soft.small.num", x.figures)]);
      groupBox.hidden = !x;
    };
    /** Said before a panel of the whole decision: what the numbers rest on where that is not much, and what a set strategy or another solve changes. */
    const first = () => [extra.top, o.tree.lock && !v.unpriced && compareWith(o.tree.origin, o.tree, v, st, { title: "What changes", labels: ["Perfect", "Now"], note: "The EV of perfect play is against a perfect opponent, so part of the change is the other player's own mistakes." }),
      v.unpriced && h("p.soft.small", "This strategy was set by you, so it has no EV of its own. Follow an action to see the best answer to it."),
      // That a solve is rough is said without a tap.
      isRough(v) && h("p.soft.small", source(v))];
    const askAll = () => h("div.wrap.wk-links", tutorLink(async () => says.told(await topic(v, st))));
    /** What the whole range does, and what to take from it. A note of the player's own stands here once there is one. */
    const kinds = () => {
      const note = o.note?.(bar.spot(), st);
      return h("div.stackv", first(), kindsPanel({ v, p, names, others: [1 - p], eq, filter: pos.filter, refilter }), extra.range, note?.querySelector(".sn-text,.sn-rest") && note, askAll());
    };
    const practise = () => h("div.stackv",
      h("div.wrap.wk-links", o.drill && drillLink(o.drill(v)), priceable && !pricing && !costGate(v, { sure: o.sure, tree: o.tree }) && h("button.btn.small", { type: "button", onclick: () => { pos.only = null; pos.who = null; pos.lens = "cost"; render(); if (innerWidth <= 760) scrollTo(0, 0); } }, "What a mistake costs"), o.plan && planLink(() => o.plan(v, st))),
      extra.practise);
    /** What can wait. */
    const over = () => h("div.stackv", first(), extra.more, o.note?.(bar.spot(), st),
      h("div.wrap.wk-links", canSet(o.tree, v) && !o.tree.lock && h("button.btn.small", { type: "button", onclick: () => setPlay(v, st) }, "Set this strategy")),
      !isRough(v) && (!v.unpriced || source(v)) && fold("numbers", "About these numbers", h("div.stackv", !v.unpriced && h("p.soft.small", "EV is the average of the hands that take the action, counted from here on, so folding is 0."), source(v) && h("p.soft.small", source(v)))));

    /** Questions about this decision. The chart is covered until each is answered. */
    let asked = null;
    const gradeless = !!v.hint || laterOff(v) || (v.street === 1 && shutFlop(v));
    const quiz = () => (asked = quizPanel({
      // Against a strategy set by the player the answers are not the stored ones, so Practice could not deal or grade them again.
      deal: postDealer(v, names, o.title, o.quizId && !o.tree.lock ? `${o.quizId}|${st.join(".")}` : ""), keep: !!o.quizId && !o.tree.lock && !gradeless, shut: gradeless,
      onAsk: () => (frame.classList.add("asking"), shown.forEach((s) => s.grid.mark(null))),
      onTold: (d) => (frame.classList.remove("asking"), shown.forEach((s) => s.mine && s.grid.mark(CLASS[comboOf(d)]))),
      why: (d) => { const c = comboOf(d); choose(CLASS[c]); pos.combo = c; drawTab(); drawActs(); },
    }));

    const n = [0, 1].map((x) => combosIn(v.reach[x], v.board));
    const spreadOut = () => h("div.stackv", eq ? [h("p.soft.num", `${names[0]} has ${count(n[0])} here, ${names[1]} ${count(n[1])}.`), bucketsPanel({ v, p, names, eq, filter: pos.filter, refilter }), h("h3", "From the weakest hand to the strongest"), equityCurve(names, v.reach, eq)] : h("p.soft", failed || "Working out equity"));

    drawTab();
    drawCost();
    fill(against, versus(names, v, null));
    equities(v.reach, v.board).then((e) => {
      eq = e;
      shown.forEach((s) => (s.work(), s.grid.paint()));
      fill(against, versus(names, v, eq));
      if (["over", "hands", "kinds", "eq"].includes(pos.tab)) drawTab();
      drawActs();
    }, (e) => {
      failed = plain(e);
      fill(against, h("p.soft.small", failed));
      if (pos.tab === "eq") drawTab();
    });

    keys = (e) => {
      const k = e.key.toLowerCase();
      if (pos.tab === "quiz" && asked?.key(e)) return e.preventDefault();
      const lens = { s: "mix", e: "ev", q: "eq", r: "weight", c: priceable && "cost", m: countable && "cards" }[k];
      if (e.key === "Backspace" && pos.at) goTo(pos.at - 1);
      else if (/^[1-9]$/.test(k) && v.acts[+k - 1]) toLine([...st, +k - 1]);
      else if (e.key === "Escape" && pos.k !== null) choose(null);
      else if (lens) (pos.lens = lens), render();
      else if (k === "p") look(1 - p);
      else if (k === "b") (pos.both = !pos.both), render();
      else if (k === "f") (pos.tab = pos.tab === "filter" ? "kinds" : "filter"), drawTools(), drawTab();
      else return;
      e.preventDefault();
    };
    lay([pos.both ? h("div.pair", shown.map((s) => h("section", h("h3", `${names[s.q]}${s.mine ? ", to act" : ""}`), s.box))) : own.box, only, costBox, cardsKey, tools, readout],
      [h("div.spot-head.hush", h("h2", `${names[me]} to act on the ${STREETS[v.street].toLowerCase()}`)), locked(), against, canAsk(o.tree, v) && h("button.btn.small.other-open", { type: "button", onclick: () => askOther({ tree: o.tree, v, steps: st, names }) }, `What if ${names[1 - me]} plays differently?`), pickTab, innerBox, chips, tab], !!pos.both, says.el);
    drawActs();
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
    return h("div.notice.locked", h("p", `${names[mine.player]}'s play on the ${STREETS[mine.street].toLowerCase()} is set by you. What follows is the best answer to it; what came before stays perfect play.`),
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

  const isRough = (v) => v.source === "live" && v.exploit > 0.02;
  const source = (v) => v.source === "set" ? "" : (v.source === "library" ? `Solved in advance, to within ${pct(v.exploit, 2)} of the pot of perfect play.`
    : o.tree.lean ? `Solved here to within ${pct(v.exploit, 2)} of the pot, then adjusted to this opponent.` : `Solved here just now, to within ${v.street === 1 ? "about " : ""}${pct(v.exploit, 2)} of the pot of perfect play.`)
    + (isRough(v) ? " Time ran out, so this is rough: tighter ranges or fewer bet sizes give a better answer." : "") + " Only the bet sizes shown were considered.";

  /** Every suit combination of the hand picked, or of what the filter leaves, as small tiles. */
  function hands(v, st, s, eq, choose, again) {
    const { q: p, mine: acting, c } = s;
    const k = pos.k;
    const alone = k !== null;
    if (!alone && !c.on) return h("p.soft.empty", "Tap a hand in the chart to see each of its suit combinations, or set a filter to list the hands it leaves.");
    const reach = v.reach[p];
    const pool = (alone ? members(k) : everyCombo).filter((x) => (alone ? true : c.reach[x] > 0));
    const gone = (x) => !(reach[x] > 0) || COMBOS[x].some((y) => v.board.includes(y));
    const list = pool.sort((x, y) => (alone ? gone(x) - gone(y) : c.reach[y] - c.reach[x])).slice(0, alone ? 12 : 48);
    const t = acting ? totals(v, reach, alone ? members(k) : everyCombo.filter((x) => c.reach[x] > 0)) : null;
    if (alone && pool.every(gone)) return h("p.soft.empty", `${names[p]} has no ${className(k)} here, in any suits.`);
    const has = sum(pool.map((x) => c.reach[x]));
    const only = alone && pos.combo !== null && CLASS[pos.combo] === k && reach[pos.combo] > 0 ? pos.combo : null;
    const tile = (x) => comboTile({ combo: x, board: v.board, w: reach[x], f: acting ? v.at(x) : null, acts: v.acts, pot: v.pot, eq: eq?.by[p].get(x), each: alone, ev: !v.unpriced, dim: !c.reach[x], pressed: alone && acting ? only === x : undefined,
      onPick: () => (alone ? acting && ((pos.combo = only === x ? null : x), again()) : choose(CLASS[x])) });
    const one = acting && alone && t ? suitsOf(v, reach, k, only)?.c ?? null : null;
    return h("div.stackv", one !== null && storyPanel({ tree: o.tree, steps: pos.steps, names, title: o.title, p, c: one, at: st.length, goTo, on: (c2, open) => dealOn(p, c2, open) }),
      h("div.wk-say", h("h3", alone ? `${className(k)} by suit` : "Hands in the filter"), h("span.soft.num", count(has))),
      !alone && t && !t.alone && !v.unpriced && h("p.soft.num", `On average EV ${evs(t.ev)}.`),
      h("div.combo-tiles", list.map(tile)),
      pool.length > list.length && h("p.soft.small", `The ${list.length} most common of ${pool.length}.`),
      acting && alone && t && !t.alone && !v.unpriced && whyPanel({ tree: o.tree, v, st, names, mine: (only !== null ? [only] : members(k)).filter((x) => reach[x] > 0 && v.at(x)).map((x) => [x, reach[x]]), label: only !== null ? prettyAll([...COMBOS[only]].reverse()) : className(k) }));
  }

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
    table({ names, stacks: after.stacks, bets: after.bets, board: v.board, slot: true, pot: after.pot, toAct: null, view: who, onView: (x) => { pos.who = x; render(); } });
    lay([h("div.wk-say", h("h2", `Pick the ${street.toLowerCase()} card`), h("button.btn.small", { type: "button", onclick: () => take(pick(o.tree.deck(v.board))) }, "Random card")),
      h("div.lens.phone", seg([0, 1].map((x) => [x, names[x]]), who, (x) => { pos.who = x; render(); }, "Whose figures")), cards(v, reach, who, { steps: st, say: `${names[v.player]} ${v.acts[p.i].t === "x" ? "checks" : "calls"}` }, take)],
    [h("h3", `Both ranges going to the ${street.toLowerCase()}`), meeting(v, reach),
      h("p.soft.small", street === "Turn" ? "The turn is solved here, which takes some seconds." : "The river is solved here in a few seconds.")]);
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
    table({ names, stacks: m.stacks, bets: m.bets, board: v.board, pot: finalPot(p), toAct: null, view: who, onView: folded ? null : (x) => { pos.who = x; render(); } });
    const cls = classes({ reach: reach[who], board: v.board });
    const made = madeOf(reach[who], v.board);
    const top = Math.max(...cls.map((x) => x?.weight || 0));
    lay([rangeGrid({ cells: (k) => (cls[k] && cls[k].weight / top >= 0.01 ? { ...made(k), weight: cls[k].weight / top, title: `${pct(cls[k].weight)} in range, ${made(k).says}` } : null), label: `${names[who]}'s hands` }),
      !folded && h("div.lens", seg([0, 1].map((x) => [x, names[x]]), who, (x) => { pos.who = x; render(); }, "Whose range")),
      h("p.soft.small", folded ? `What ${names[who]} wins the pot with.` : `${names[who]}'s hands at the end.`), h("p.soft.small.readout.num", madeKey([[names[who], reach[who]], ...(folded ? [] : [[names[1 - who], reach[1 - who]]])], v.board))],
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
      `${v.unpriced ? "Strategy set by the player, not the solver's" : "Solver"}, whole range: ${v.acts.map((a, i) => `${bareLabel(a, { pot: v.pot })} ${pct(v.mix[i], 1)}`).join(", ")}.${v.unpriced ? " It has no EV." : ` Average EV ${v.ev.toFixed(2)} bb.`}`);
    if (o.tree.lock && !v.unpriced) facts.push(`${names[o.tree.set.player]}'s play on the ${STREETS[o.tree.set.street].toLowerCase()} was set by the player, not by the solver. What follows it is the best answer to that strategy, not equilibrium play.`);
    if (o.tree.lean) facts.push(`This is not equilibrium play: ${names[o.tree.lean.foe]} is modelled as straying from it and ${names[1 - o.tree.lean.foe]} plays the best answer.`);
    if (pos.lens === "cost" && o.sure !== undefined && !v.unpriced && (pos.who ?? v.player) === v.player) {
      const at = costs(v, { sure: o.sure, tree: o.tree, names }), i = v.acts[pos.only] ? pos.only : v.mix.indexOf(Math.max(...v.mix)), label = bareLabel(v.acts[i], { pot: v.pot });
      const l = k === undefined || k === null ? [] : costHand(v, k, i, at);
      facts.push(`The player looks at what a mistake costs, for this play: ${label}. ${costSay(v, i, at, label).text}`, ...l.map((x) => `${x.cards.join(", ")}: ${x.cost.step === null ? `not sure. ${x.cost.why} Name no price for it and do not call it right or wrong.` : !x.cost.step ? "costs nothing." : `${STEPS[x.cost.step][0].toLowerCase()} mistake, gives up about ${x.loss.toFixed(1)} bb; better: ${v.street === 3 && isAggro(v.acts[x.best]) ? (v.acts[x.best].t === "b" ? "bet, the size is not settled" : "raise, the size is not settled") : bareLabel(v.acts[x.best], { pot: v.pot })}.`}`));
    }
    if (k !== undefined && k !== null && v.street > 1 && !v.unpriced) {
      const g = await groundOf({ v, tree: o.tree, steps: st, names }).catch(() => null), l = members(k).filter((c) => v.reach[v.player][c] > 0 && v.at(c));
      const x = g && !g.shut && l.length ? handSay(g, l) : null;
      if (x) facts.push(`Cards held (blockers), counted from the two ranges: ${x.suits ? `${x.suits}: ` : ""}${x.text}${x.more ? ` ${x.more}` : ""} Give blockers no more weight than this.`);
    }
    const e = await equities(v.reach, v.board).catch(() => null);
    if (e) facts.push(`Equity: ${names[0]} ${pct(e.avg[0], 1)}, ${names[1]} ${pct(e.avg[1], 1)}.`);
    const g = families({ reach: v.reach[v.player], board: v.board, node: v, eq: e?.by[v.player] });
    for (const x of g.flatMap((f) => [{ ...f, name: `${f.name} (${f.about})` }, ...(f.kinds.length > 1 ? f.kinds : [])])) if (x.freq) facts.push(`${x.name}: ${pct(x.share, 1)} of the range; ${v.acts.map((a, i) => `${bareLabel(a, { pot: v.pot })} ${pct(x.freq[i])}`).join(", ")}${v.unpriced ? "" : `; EV ${x.ev.toFixed(2)}`}${x.eq === null ? "" : `, equity ${pct(x.eq)}`}.`);
    [0, 1].forEach((p) => {
      const c = classes({ reach: v.reach[p], board: v.board });
      const top = Math.max(...c.map((x) => x?.weight || 0));
      facts.push(`${names[p]}'s main hands here: ${rangeText(c.map((x) => (x && x.weight > top * 0.5 ? 1 : 0)))}.`);
    });
    if (k !== undefined) {
      const mine = members(k).filter((c) => v.reach[v.player][c] > 0 && v.at(c));
      const a = totals(v, v.reach[v.player], mine);
      if (a) facts.push(`The hand in question is ${className(k)}: ${v.acts.map((x, i) => `${bareLabel(x, { pot: v.pot })} ${pct(a.freq[i])}${v.unpriced || a.alone ? "" : ` (EV ${a.evs[i].toFixed(2)})`}`).join(", ")}.`);
      if (mine.length > 1) facts.push("By combo: " + mine.map((c) => `${prettyAll([...COMBOS[c]].reverse())} ${v.acts.map((x, i) => `${bareLabel(x, { pot: v.pot })} ${pct(v.at(c).freq[i])}`).join("/")}`).join("; ") + ".");
    }
    facts.push("EVs count from this decision on, so folding is 0. Only the listed bet sizes were allowed.");
    const where = `${o.title}, ${prettyAll(v.board)}`;
    return { kind: "topic", place: { ...(o.tree.stored.size && { flop: o.tree.id }), tree: o.tree, steps: st, names, title: o.title, ...(k !== undefined && { k }) }, title: k === undefined ? where : `${className(k)}: ${where}`, facts, opener: k === undefined ? `What is ${names[v.player]} trying to do here?` : `Why is ${className(k)} played this way here?` };
  }

  const onKey = (e) => {
    if (e.target.closest?.("input,select,textarea,dialog") || e.metaKey || e.ctrlKey || e.altKey) return;
    if (bar.key(e)) return e.preventDefault();
    if (["-", "+", "="].includes(e.key) && stepper()) return e.preventDefault(), void stepCard(e.key === "-" ? -1 : 1);
    keys(e);
  };
  addEventListener("keydown", onKey);
  render();
  return {
    stop() {
      says.stop();
      step = null;
      run++;
      stopSolve();
      removeEventListener("keydown", onKey);
    },
    swap(tree) {
      dropStep();
      o.tree = tree;
      render();
    },
    redraw: render,
    get tree() { return o.tree; },
  };
}
