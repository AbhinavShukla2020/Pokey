// Study, "Multiway": stored pots with three to eight players. A list by kind of pot, and one pot at a time:
// everybody's range by seat, what everybody does along the line, each player's equity, and how exact it all is.
import { h, fill, pct, bb, toast, draw as pickBy } from "./util.js";
import { CLASS, COMBOS, className, deckWithout, parse, pretty, prettyAll } from "./cards.js";
import { rangeGrid } from "./grid.js";
import { icon } from "./app.js";
import { STREETS } from "./model.js";
import { cardRow, card } from "./table.js";
import { actLabel, amount, count, covered, ev2, evs, members, mixLine, num, onlyRow, plain, progressPanel, seg, share, tiles, trail, tutorLink } from "./study-kit.js";
import { bucketsPanel, chart, comboTile, filterChips, filterPanel, filtered, handSays, hoverCard, kindsPanel, madeKey, noFilter, viewSays, viewsFor } from "./study-view.js";
import { deckPicker } from "./study-parts.js";
import { toolbar, visited } from "./study-saved.js";
import { CROWD_OFF, DEALS, crowdHands, inPieces } from "./study-multi-equity.js";
import { cardJob, crowdRunouts, quietWay, stopCards } from "./study-multi-runouts.js";
import { FURTHER, canGoOn, goOn, hidden, keptStreets, readKey, solveStreet } from "./multiway-solve.js";
import { FROM_TURN, TURNS, and, betShare, checkedTo, exactness, gradedStreets, label, margin, multiIndex, noTurn, notGraded, openPot, turnSay } from "./multiway-lib.js";
import { TRY } from "./menu.js";
import { NO_MARK, howExact, rareLine, ungraded } from "./how-exact.js";
import { explains } from "./study-explain.js";
import { crowdSays } from "./study-tutor.js";

/** "bets 33%", "folds": what somebody did. */
const did = (n, i) => label(n, n.acts[i]).toLowerCase().replace(/^[a-z]+/, "$&s");
const cap = (t) => t[0].toUpperCase() + t.slice(1);
const main = (q) => q.indexOf(Math.max(...q));
const ORDER = ["raised pot", "3-bet pot", "limped pot", "heads-up"];
const NAMES = { "heads-up": "One opponent, to compare with" };

export async function show(el, opt, ctx) {
  fill(el, h("div.load", h("p", "Opening the multiway pots")));
  let ix;
  try { ix = await multiIndex(); } catch (e) {
    fill(el, h("div.load", h("h2", "The multiway pots did not arrive"), h("p", { role: "alert" }, e.away ? e.message : TRY), h("button.btn", { type: "button", onclick: () => show(el, opt, ctx) }, "Try again")));
    return null;
  }
  if (!ix.length) {
    fill(el, h("div.load", h("h2", "No multiway pot is stored yet"), h("p", "They are solved on a computer beforehand, because a phone would need too long.")));
    return null;
  }
  const x = opt.id && ix.find((y) => y.id === opt.id);
  if (x) return view(el, opt, ctx, x, ix);
  list(el, ctx, ix);
  return null;
}

/* ---------- the list ---------- */

/** How far to trust the pots of the list, street by street, and what is not graded there. */
function trustSay() {
  const closed = !TURNS.shown; // no turn is shown at all then, so it is neither a rough guide nor a good one
  const shut = (s) => [3, 4].some((n) => !gradedStreets({ street: [s] }, { saw: [n] }).length);
  const none = notGraded().filter((t) => !closed || !t.startsWith("turns"));
  // "flops", and by themselves those of a street on which only some are graded: "rivers with four or more players".
  const [whole, part] = [[...new Set(["flops", ...none.filter((t) => !/ with /.test(t))])], none.filter((t) => / with /.test(t))];
  const [good, near] = [2, 3].map((s) => (!shut(s) ? "" : part.some((t) => t.startsWith(["", "", "turns", "rivers"][s])) ? "other " : null));
  const rest = [good !== null && !closed && `${good}turns are a good guide`, near !== null && `${near}rivers are nearly exact`].filter(Boolean);
  // The same at a glance, a word for each street, and for whom it is worse.
  const brief = ["flops", "turns", "rivers"].map((t, i) => {
    const all = whole.includes(t);
    const but = part.find((x) => x.startsWith(t));
    return [cap(t), i === 1 && closed ? "Not shown" : all ? "Rough guide" : i === 2 ? "Nearly exact" : "Good guide", !all && but ? `rough${but.slice(t.length)}` : ""];
  });
  const text = `the ${and(whole)} are a rough guide${part.length ? `, and so are ${and(part)}` : ""}, because no solver can promise a perfect answer with this many players. Trust what most hands do, not small differences.${rest.length ? ` ${cap(rest.join(", and "))}.` : ""}${none.length ? ` Single plays are not graded on these ${and(none.filter((t) => whole.includes(t)))}${part.length ? `, nor on ${and(part)}` : ""}.` : ""}`;
  return { brief, text };
}

function list(el, ctx, ix) {
  const marked = ix.filter((x) => x.marks);
  const kinds = [...new Set(ix.map((x) => x.kind))].sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b));
  const { brief, text } = trustSay();
  const pots = (k) => {
    const mine = ix.filter((x) => x.kind === k);
    return [...new Set(mine.map((x) => x.match))].map((m) => {
      const l = mine.filter((x) => x.match === m);
      return h("div.mw-match", h("div.mw-what", h("b", l[0].title), h("span.soft", `${l[0].live} players, ${amount(l[0].pot)} in the pot, ${num(l[0].stack)} behind`)),
        h("div.mw-pots", l.map((x) => h("button.mw-pot", { type: "button", "aria-label": `${x.title}, flop ${x.board}${x.marks ? ", big mistakes are marked" : ""}`, onclick: () => ctx.open("multi", { id: x.id }) },
          cardRow(parse(x.board), { small: true }), x.marks && h("small", "Marks")))));
    });
  };
  const alone = kinds.filter((k) => k === "heads-up");
  fill(el, h("div.mw-list",
    h("p.mw-lead", "How everybody should play when three or more see the flop. Tap a flop to open it, then follow the hand street by street."),
    h("details.other.mw-far", h("summary", h("b", "How far to trust them"), h("span.mw-brief", brief.map(([t, w, but]) => h("span", h("span.soft", t), h("b", w), but && h("small.soft", but))))),
      h("p", cap(text), marked.length > 0 && ` Only on the ${marked.length} flops that say "Marks" are big mistakes marked. ${NO_MARK}`), h("p", "Rivers that are not stored are solved on this device when you get there, and you see how good the answer is. Turns are not exact enough yet, so none is shown. Through the stored ones you can still go on to the river.")),
    marked.length > 0 && h("p.soft.mw-lead", 'On flops that say "Marks", big mistakes are marked, but not all of them.'),
    kinds.filter((k) => !alone.includes(k)).map((k) => h("section", h("h2", cap(k) + "s"), pots(k))),
    alone.map((k) => h("details.other", h("summary", h("b", NAMES[k]), h("span.soft", "The same flops with only two players in, to see what more players change")), h("section", pots(k))))));
}

/* ---------- one pot ---------- */

/** As far along a key as the streets at hand go, with those kept on the device: {v, left: whether something is missing}. Solves nothing. */
async function walkTo(pot, text) {
  const [first, ...rest] = readKey(text);
  let { k, path } = first;
  for (const x of rest) {
    const find = () => pot.after(k, path).find((n) => pot.streets[n].cards.at(-1) === x.card);
    if (find() === undefined) await keptStreets(pot, k, path, x.card);
    const n = find();
    if (n === undefined) return { v: pot.node(k, path.slice(0, -1)) || pot.node(k), left: true };
    [k, path] = [n, x.path];
  }
  return { v: pot.node(k, path) || pot.node(k) || pot.node(0), left: false };
}

/** opt: {id, k, path} or {id, at: the key of a place}, and hand: the hand looked at */
async function view(el, opt, ctx, x, ix) {
  const pot = await openPot(x.id);
  const slot = h("div.tool-slot");
  ctx.head({ title: x.title, back: "All multiway pots", onBack: () => ctx.open("multi"), tools: [slot] });
  const from = opt.at ? await walkTo(pot, opt.at) : { v: pot.node(opt.k || 0, opt.path || []) || pot.node(0), left: false };
  let v = from.v;
  let lost = from.left ? opt.at : null; // a place behind a street that was solved here once and is not kept any more
  let who = null; // whose chart is open; null follows whoever acts
  let cards = null; // {k, path, i, list} once an action has ended the street
  let work = null; // the solve under way, to give it up
  let picked = members(opt.hand) ? opt.hand : null; // the hand looked at, kept from one decision to the next
  let lens = "mix";
  let only = null; // the one action the chart shows
  let tab = "over";
  let runs = "eq"; // what the board of next cards shows
  let filter = noFilter();
  const past = trail(v.key);
  const jump = (key) => {
    const n = key && pot.place(key);
    if (n) go(n);
  };
  const words = () => pot.trail(v.k, v.path).map((t) => (t.card !== undefined ? `${STREETS[pot.streets[t.k].cards.length - 2]} ${pretty(t.card)}` : `${t.node.name} ${did(t.node, t.i)}`));
  const bar = toolbar({
    spot: () => ({ name: `${x.title}, ${prettyAll(pot.cards)}`, sub: words().join(", ") || "First decision", opts: { mode: "multi", id: x.id, at: v.key, hand: picked } }),
    text: () => spotText(), undo: () => jump(past.undo()), redo: () => jump(past.redo()), can: () => [past.back, past.on], open: (y) => ctx.open(y.mode, y), restart: () => go(pot.node(0)),
  });
  fill(slot, bar);
  const go = (n, w = null) => {
    work?.abort();
    lost = null;
    only = null;
    filter = { ...filter, act: null, ev: null };
    past.push(n.key);
    v = n;
    who = w;
    cards = null;
    Object.assign(opt, { at: v.key, k: undefined, path: undefined }); // the browser's Back returns to this place
    bar.update();
    draw();
  };
  const pick = (i) => {
    const to = v.next(i);
    if (to?.node) return go(pot.node(v.k, to.node));
    work?.abort();
    cards = { i, end: pot.ending(v.k, [...v.path, i]) };
    draw();
    // On a phone what comes next lies under the tiles.
    if (innerWidth <= 760) side.querySelector(".mw-next,.mw-end")?.scrollIntoView({ block: "nearest", behavior: matchMedia("(prefers-reduced-motion:reduce)").matches ? "auto" : "smooth" });
  };
  /** Solve the next street here, or solve on when it was left too rough. */
  async function solve(k, path, c, more = false) {
    work?.abort();
    const mine = (work = new AbortController());
    const enough = new AbortController();
    const street = STREETS[pot.streets[k].cards.length - 1];
    const box = progressPanel(more ? `Solving the ${street.toLowerCase()} further` : `Solving the ${street.toLowerCase()} on your device`, "Starting the solver", () => (mine.abort(), more ? go(v) : (cards.busy = null, draw())));
    box.append(h("button.btn.quiet", { type: "button", onclick: (e) => (enough.abort(), (e.currentTarget.disabled = true)) }, "Show it as it is now"));
    if (more) fill(mainEl, covered(box));
    else (cards.busy = box), draw(), el.getBoundingClientRect().top < 0 && scrollTo(0, 0);
    try {
      const to = await solveStreet(pot, k, path, c, { signal: mine.signal, enough: enough.signal, patient: true, more, onProgress: (p) => box.update({ exploit: p.gain, target: p.limit, ms: p.ms, patient: p.patient }) });
      if (work === mine && el.isConnected) go(more ? pot.node(to, v.path) || pot.node(to) : pot.node(to));
    } catch (e) {
      if (work !== mine || e.stopped) return;
      if (more) return go(v);
      Object.assign(cards, { busy: null, error: plain(e) });
      draw();
    }
  }

  /** A turn that is good enough to look at gets better while it is looked at. Stops as soon as another street is opened. */
  let further = null; // {k, stop}
  const pace = h("p.soft", { hidden: true });
  function improve() {
    const { k } = v;
    if (further?.k === k && !cards) return;
    further?.stop.abort();
    further = null;
    const done = () => {
      pace.textContent = "Your device went on solving, and what you see is the better result.";
      pace.hidden = !(pot.streets[k].times > 1);
    };
    done();
    if (cards || (work && !work.signal.aborted) || !canGoOn(pot, k)) return;
    const me = (further = { k, stop: new AbortController() });
    pace.hidden = false;
    const tell = (x) => (pace.textContent = `Your device goes on solving this turn while you look at it: ${Math.max(1, x).toFixed(1)} of ${FURTHER} times the work of the first answer.`);
    tell(1);
    goOn(pot, k, {
      signal: me.stop.signal,
      draft: true,
      onProgress: (x) => me === further && tell(x),
      onBetter: () => {
        const to = me === further && el.isConnected && !cards && pot.node(k, v.path);
        if (!to) return;
        const show = () => {
          if (me.k !== v.k || cards || !el.isConnected) return;
          v = pot.node(v.k, v.path) || v;
          // Everything is drawn anew: whoever moves by keyboard stays where they were.
          const all = () => [...el.querySelectorAll("button,select,summary")];
          const [was, i] = [all().length, all().indexOf(document.activeElement)];
          draw();
          if (i >= 0 && all().length === was) all()[i].focus({ preventScroll: true });
        };
        const open = el.querySelector("select:focus");
        open ? open.addEventListener("blur", show, { once: true }) : show();
      },
    }).catch(() => {}).then(() => {
      if (further !== me) return;
      further = null;
      done();
    });
  }

  /** Solve again what a saved spot went through, street after street, and go there. */
  async function resolve() {
    const text = lost;
    work?.abort();
    const mine = (work = new AbortController());
    const enough = new AbortController();
    const box = progressPanel("Solving this spot again on your device", "Starting the solver", () => (mine.abort(), go(v)));
    box.append(h("button.btn.quiet", { type: "button", onclick: (e) => (enough.abort(), (e.currentTarget.disabled = true)) }, "Show it as it is now"));
    fill(mainEl, covered(box));
    try {
      const [first, ...rest] = readKey(text);
      let { k, path } = first;
      for (const y of rest) {
        const stored = pot.after(k, path).find((n) => pot.streets[n].cards.at(-1) === y.card);
        k = stored ?? (await solveStreet(pot, k, path, y.card, { signal: mine.signal, enough: enough.signal, patient: true, ms: 120000, onProgress: (p) => box.update({ exploit: p.gain, target: p.limit, ms: p.ms, patient: p.patient }) }));
        path = y.path;
      }
      if (work === mine && el.isConnected) go(pot.node(k, path) || pot.node(k));
    } catch (e) {
      if (work !== mine || e.stopped) return;
      draw();
      toast(plain(e));
    }
  }

  /** The spot in words, to be pasted somewhere. */
  function spotText() {
    if (v.veiled) return [`${x.title}, ${x.players} at the table, ${bb(pot.full)} bb`, `Before the flop: ${pot.before().join(", ")}`, `Board: ${prettyAll(pot.cards)}`, `Action: ${words().join(", ") || "none yet"}`, `${v.name} to act, pot ${bb(v.pot)} bb`, turnSay(v)].join("\n");
    const a = picked === null ? null : average(v.reach[v.p], members(picked));
    const said = (f) => v.acts.map((y, i) => `${label(v, y)} ${share(f[i])}`).join(", ");
    return [`${x.title}, ${x.players} at the table, ${bb(pot.full)} bb`, `Before the flop: ${pot.before().join(", ")}`, `Board: ${prettyAll(pot.cards)}`, `Action: ${words().join(", ") || "none yet"}`,
      `${v.name} to act, pot ${bb(v.pot)} bb${v.toCall ? `, ${bb(v.toCall)} to call` : ""}`, `Equity: ${v.live.map((q) => `${pot.names[q]} ${pct(v.eq[q])}`).join(", ")}`, `Solver: ${said(v.mix)}`,
      a && `${className(picked)}: ${said(a.freq)}`, exactness(v)].filter(Boolean).join("\n");
  }

  /* Equity by hand for those who are not to act: the stored pots know it for the player to act alone, so it is worked out here. */
  const dealt = new WeakMap(); // by decision: {by: {player: Map}, job: how to give it up, for: the players}
  let hearing = null;
  function askEquity(list) {
    const d = dealt.get(v) || { by: {}, sure: new Set(), stop: null, want: "" };
    dealt.set(v, d);
    const want = list.filter((q) => q !== v.p && !d.sure.has(q));
    if (d.stop && want.join() === d.want) return;
    stopEquity();
    if (!want.length) return;
    const [mine, f] = [v, facts()];
    d.want = want.join();
    d.stop = inPieces(crowdHands(v.reach, v.live, v.board, want), (r, done) => {
      Object.assign(f.eq.by, r.by);
      if (done) want.forEach((q) => d.sure.add(q)), (d.stop = null);
      if (v === mine) hearing?.(done);
    });
    stopEquity.of = d;
  }
  function stopEquity() {
    stopEquity.of?.stop?.();
    if (stopEquity.of) stopEquity.of.stop = null;
    stopEquity.of = null;
  }

  const trailBar = h("nav.mw-trail", { "aria-label": "The hand so far" });
  const seats = h("div.mw-seats", { class: pot.names.length > 5 ? "full" : "", role: "group", "aria-label": "Players" });
  const mainEl = h("div.mw-main");
  const side = h("div.mw-side");
  const says = explains();
  /** The reasons under the options, and a talk that goes on from them. */
  const explain = (acting) => (acting ? says.show({ multi: v }, picked, null, null, tutorLink(async () => says.told(says.hand
    ? { kind: "decision", decision: says.hand, opener: `Why is ${className(picked)} played this way here?` }
    : { kind: "topic", title: `${x.title}, ${prettyAll(v.board)}`, facts: await crowdSays(v), opener: `What is ${v.name} trying to do here?` }), picked === null ? "Ask the tutor" : `Ask about ${className(picked)}`)) : says.hide());

  /** The decision in the form that the heads-up charts and panels read (study-view.js). Equity by hand is there for the player to act, and for the others once askEquity has worked it out. */
  const seen = new WeakMap();
  function facts() {
    if (!seen.has(v)) seen.set(v, { of: v, multi: true, player: v.p, reach: v.reach, board: v.board, acts: v.acts, pot: v.pot, toCall: v.toCall, street: v.street, unpriced: v.marked, at: (c) => v.at(c), eq: { by: { [v.p]: new Map([...v.hands].filter(([, y]) => y.eq !== null).map(([c, y]) => [c, y.eq])) } } });
    return seen.get(v);
  }
  /** Averages over some hands of the player to act: {n, freq, evs, ev}, or null. */
  function average(reach, combos) {
    let n = 0;
    const [freq, evs] = [v.acts.map(() => 0), v.acts.map(() => 0)];
    let ev = 0;
    for (const c of combos) {
      const y = reach[c] && v.at(c);
      if (!y) continue;
      n += reach[c];
      y.freq.forEach((f, i) => ((freq[i] += reach[c] * f), (evs[i] += reach[c] * y.ev[i]), (ev += reach[c] * f * y.ev[i])));
    }
    return n ? { n, freq: freq.map((y) => y / n), evs: evs.map((y) => y / n), ev: ev / n } : null;
  }
  const every = COMBOS.map((_, c) => c);
  /** Where big mistakes are marked: for each action, whether it has a mark with all of these combos the player can hold (2), with some (1) or with none (0). */
  function marksOf(combos) {
    const l = combos.filter((c) => v.reach[v.p][c] > 0).map((c) => v.at(c)?.marks).filter(Boolean);
    return v.acts.map((_, i) => ((n) => (!n ? 0 : n === l.length ? 2 : 1))(l.filter((m) => m.includes(i)).length));
  }
  /** The same in words: "Big mistakes with this hand: fold. With some suits: call." */
  function markedSay() {
    const m = marksOf(members(picked));
    const of = (x) => v.acts.map((a, i) => (m[i] === x ? label(v, a).toLowerCase() : "")).filter(Boolean).join(", ");
    return [of(2) && `Big mistake with ${className(picked)}: ${of(2)}.`, of(1) && `Only with some suits: ${of(1)}.`].filter(Boolean).join(" ") || `No play is marked with ${className(picked)}.`;
  }

  let keys = () => {};
  let endCards = () => {};
  const back = (steps) => {
    if (cards) return go(v);
    const t = steps.at(-1);
    if (t) go(t.card === undefined ? t.node : pot.node(...pot.streets[t.k].from.map((y, i) => (i ? y.slice(0, -1) : y))));
  };
  /** A turn that is not exact enough: what can be done, by name alone, on the way to the river. */
  function nameOnly(steps) {
    endCards();
    stopEquity();
    improve();
    says.hide();
    fill(mainEl, h("div.mw-now.own", h("h2", `${v.name} to act`), h("p.soft.num", `${STREETS[v.street]}, ${amount(v.pot)} in the pot${v.toCall ? `, ${num(v.toCall)} to call` : ""}`)),
      cards?.busy && covered(cards.busy), h("div.mw-rough.mw-veiled", cardRow(v.board), h("p", turnSay(v))));
    fill(side, seats, h("div.mw-play", h("h3", "The plays here"), tiles(v.acts, null, { pot: v.pot, chosen: cards?.i, combos: null, onPick: pick })), cards && next());
    visited(bar.spot());
    keys = (e) => {
      if (bar.key(e)) return e.preventDefault();
      if (/^[1-9]$/.test(e.key) && v.acts[+e.key - 1]) pick(+e.key - 1);
      else if (e.key === "Backspace" && (cards || steps.length)) back(steps);
      else return;
      e.preventDefault();
    };
  }
  function draw() {
    if (v.street === 3 && tab === "cards") tab = "over";
    const q = who ?? v.p;
    // The way here, every step a way back.
    const steps = pot.trail(v.k, v.path);
    const crumb = (kids, on, now) => h("button.mw-step", { type: "button", "aria-current": now ? "step" : undefined, onclick: on }, kids);
    fill(trailBar, h("button.mw-pre", { type: "button", onclick: () => ctx.open("preflop", { line: x.line, players: x.players, stack: pot.full }) }, "Preflop"), crumb([cardRow(pot.cards, { small: true })], () => go(pot.node(0)), !steps.length),
      steps.map((t) => (t.card !== undefined ? crumb([card(t.card, { small: true })], () => go(pot.node(t.k)), false)
        : crumb([h("b", t.node.name), " ", did(t.node, t.i)], () => go(t.node), false))),
      crumb([h("b", v.name), cards ? ` ${did(v, cards.i)}` : " to act"], () => go(v), true));
    trailBar.scrollLeft = trailBar.scrollWidth;

    const look = (i) => ((who = i), draw());
    // What each player has done on this street, so that one glance tells who has acted.
    const said = {};
    for (const t of steps) if (t.card === undefined && t.k === v.k) said[t.node.p] = did(t.node, t.i);
    if (cards) said[v.p] = did(v, cards.i);
    fill(seats, pot.names.map((nm, i) => h("button.mw-seat", { type: "button", class: `${v.in[i] ? "" : "out"} ${i === v.p ? "acts" : ""}`, disabled: !v.in[i] || v.veiled, "aria-pressed": String(i === q), onclick: () => look(i) },
      h("b", nm), h("span.mw-eq.num", v.in[i] && !v.veiled ? pct(v.eq[i]) : ""), !v.veiled && h("span.mw-eqbar", { "aria-hidden": "true" }, h("i", { style: { width: v.in[i] ? pct(v.eq[i]) : 0 } })),
      h("small.mw-did", said[i] || (!v.in[i] ? "folded" : i === v.p ? "to act" : "waits")), h("small.num", v.bets[i] > 0 ? `${amount(v.bets[i])} in front` : amount(v.stacks[i])))));

    if (v.veiled) return nameOnly(steps);
    const acting = q === v.p;
    const f = facts();
    const views = viewsFor(f, acting).filter(([k]) => k !== "eqr" && (acting || k === "weight" || k === "eq"));
    const view = views.some(([k]) => k === lens) ? lens : views[0][0];
    let peek = null;
    let c;
    const redo = () => (c = chart(f, q, { lens: view, filter: acting ? filter : { ...filter, act: null, ev: null, eq: null }, eq: f.eq, only: acting ? peek ?? only : null }));
    redo();
    const grid = rangeGrid({ cells: (k) => c.cells(k), picked: picked ?? undefined, tips: false, label: `${pot.names[q]}'s hands`, onPick: (k) => choose(picked === k ? null : k),
      onHover: (k) => (k === null || k === picked ? tip.hide() : tip.show(k, grid.querySelector(`[data-k="${k}"]`))) });
    grid.classList.toggle("noted", !["mix", "weight"].includes(view));
    const box = h("div.board13", grid);
    const tip = hoverCard(box, (k) => handSays(f, c, k, acting));
    const choose = (k) => {
      picked = k;
      if (k !== null) tab = "hands";
      else if (tab === "hands") tab = "over";
      tip.hide();
      grid.mark(k);
      drawTab();
    };
    const eqOf = (y) => f.eq.by[q]?.get(y) ?? null;
    hearing = (done) => {
      if (q !== v.p) redo(), grid.paint();
      if (done && tab !== "filter" && tab !== "cards") drawTab();
      else sayReadout();
    };
    const refilter = (x) => ((filter = x), redo(), grid.paint(), drawTools(), drawTab());

    const tools = h("div.lens");
    const drawTools = () => {
      const n = filtered(filter);
      const sel = h("select.view", { "aria-label": "What the chart shows" }, views.map(([k, t]) => h("option", { value: k, selected: k === view }, t)));
      sel.addEventListener("change", () => {
        only = null;
        lens = sel.value;
        draw();
      });
      fill(tools, sel, h("button.btn.mode", { type: "button", "aria-pressed": String(tab === "filter"), "aria-label": n ? `Filter, ${n} in use` : "Filter", onclick: () => ((tab = tab === "filter" ? "over" : "filter"), drawTools(), drawTab()) }, icon("M4 6h16M7 12h10M10 18h4"), h("span", n ? `Filter ${n}` : "Filter")));
    };
    // What the figures can be trusted to: the solve's own error, before the noise of a single hand.
    const dealtSay = ` Worked out here from ${DEALS.toLocaleString("en-US")} deals, to about ${(CROWD_OFF.hand * 100).toFixed(1)} points.`;
    const off = margin(v.held * v.start, 0);
    const readout = h("p.soft.small.readout.num");
    const tabs = h("div.wk-tab");
    const picker = seg([["over", "Overview"], ["hands", "Hands"], ["kinds", "Breakdown"], v.street < 3 && ["cards", v.street === 1 ? "Turns" : "Rivers"]].filter(Boolean), tab, (t) => ((tab = t), drawTools(), drawTab()), "What to look at", "tabs");
    const chips = h("div");
    let onCards = null;
    /** The board of next cards: after the action taken, or as if nobody bet any more. */
    const nextCards = () => {
      if (onCards) return onCards;
      const way = cards ? cards.end && v.mix[cards.i] >= 0.01 && { path: [...v.path, cards.i], end: cards.end, says: [[v, cards.i]] } : quietWay(pot, v);
      if (cards && !way) return (onCards = h("p.soft.empty", "No card follows this action."));
      const says = way && (way.says.length > 1 && way.says.every(([n, i]) => n.acts[i].t === "x") ? "everybody checks" : way.says.map(([n, i]) => `${n.name} ${did(n, i)}`).join(", "));
      const shut = hidden(pot, v.k); // the equity of each card is counted, not solved, so it stays
      const job = way && cardJob(pot, v.k, way.path, way.end);
      onCards = crowdRunouts({ pot, v, q, job, say: says, look: runs, onLook: (y) => (runs = y), take: way && ((c) => take(c, way.path)), shut: shut && noTurn(pot.names.length) });
      endCards();
      endCards = onCards.begin();
      return onCards;
    };
    const sayReadout = () => {
      const y = picked === null ? null : c.all[picked];
      fill(readout, picked === null ? [view === "eq" ? (f.eq.by[q] ? "Equity in percent against all the others together." : "Working out the equity of every hand.") : viewSays(view, c, pot.names[q]), view === "eq" && !acting && f.eq.by[q] && dealtSay, view === "weight" && madeKey([q, ...v.live.filter((i) => i !== q)].map((i) => [pot.names[i], v.reach[i]]), v.board), /ev/.test(view) && (v.doubt === null ? ` ${ungraded(v)}` : ` Values can be off by about ${evs(off)}.`)]
        : [h("b", className(picked)), " ", !y ? `is not in ${pot.names[q]}'s range` : [acting && y.freq && v.acts.map((a, i) => [y.freq[i], a]).filter(([z]) => z >= 0.005).map(([z, a]) => `${actLabel(a, { pot: v.pot })} ${share(z)}`).join(", "), acting && y.ev !== null && !v.marked && `EV ${ev2(y.ev)}`, y.eq !== null && `equity ${pct(y.eq)}`, !acting && `${pct(y.weight)} in range`].filter(Boolean).join(", ")]);
    };
    const drawTab = () => {
      picker.set(tab);
      if (tab !== "cards") endCards(), (endCards = () => {}), (onCards = null);
      sayReadout();
      fill(chips, filterChips(filter, f, refilter));
      askEquity(tab === "kinds" ? v.live : [q]);
      const known = v.live.every((i) => f.eq.by[i]);
      fill(tabs, { over: () => [everybody(), compare()], hands, cards: nextCards,
        kinds: () => h("div.stackv", kindsPanel({ v: f, p: q, names: pot.names, others: v.live.filter((i) => i !== q), eq: f.eq, filter, refilter }), known ? bucketsPanel({ v: f, p: q, names: pot.names, eq: f.eq, filter, refilter, who: v.live }) : h("p.soft", "Working out everybody's equity by hand")),
        filter: () => filterPanel(filter, { v: f, acting, span: c.span, change: refilter, p: q }) }[tab]());
      fill(play, playing(), says.el);
      explain(acting);
    };
    /** The options for the whole range, for what the filter leaves, or for the hand picked. */
    const play = h("div.mw-play");
    // How far to trust it, beside the answer itself; a tap goes to what the figure means.
    const trust = h("button.btn.quiet.small.mw-trust", { type: "button", onclick: () => side.querySelector(".mw-exactly")?.scrollIntoView({ block: "center" }) }, howExact(v).tag);
    const playing = () => {
      if (!acting) return h("p.soft", `${v.name} is the one to act.`);
      const hand = picked !== null;
      const t = hand || c.on ? average(c.reach, hand ? members(picked) : every) : null;
      const none = (hand || c.on) && !t;
      return [h("div.wk-say", h("h3", hand ? `${v.name} with ${className(picked)}` : c.on ? `${v.name}, filtered hands` : `${v.name}, whole range`), hand ? h("button.btn.quiet.small", { type: "button", onclick: () => choose(null) }, "Whole range") : [t && h("span.soft.num", count(t.n)), trust]),
        tiles(v.acts, none ? null : t ? t.freq : v.mix, { pot: v.pot, chosen: cards?.i, onPick: pick, ...(hand && t && (v.marked ? { notes: marksOf(members(picked)).map((x) => ["", "Some suits", "Mistake"][x]) } : { ev: t.evs })), onPeek: (i) => { peek = i; redo(); grid.paint(); } }),
        none && h("p.soft.small", hand ? `${className(picked)} is not in ${v.name}'s range here, or the filter leaves none of it.` : "No hand fits the filter."),
        v.marked && h("p.small.mw-nomark", hand && t && h("b", markedSay(), " "), h("span.soft", NO_MARK)),
        rareLine(v, (a) => label(v, a)) && h("p.soft.small.mw-rare", rareLine(v, (a) => label(v, a))),
        hand && t && !v.marked && h("p.soft.small", `EV with this hand is counted from here on, so folding is 0. ${v.doubt === null ? ungraded(v) : `Values can be off by about ${evs(off)}, so smaller gaps say nothing.`}`)];
    };
    /** Every suit combination of the hand picked, or the hands that the filter leaves. */
    const hands = () => {
      const alone = picked !== null;
      if (!alone && !c.on) return h("p.soft.empty", "Tap a hand in the chart to see each of its suit combinations, or set a filter to list the hands it leaves.");
      const list = (alone ? members(picked) : every).filter((y) => alone || c.reach[y] > 0).sort((a, b) => (alone ? (v.reach[q][b] > 0) - (v.reach[q][a] > 0) : c.reach[b] - c.reach[a]));
      const few = list.slice(0, alone ? 12 : 48);
      return h("div.stackv", h("div.wk-say", h("h3", alone ? `${className(picked)} by suits` : "Hands in the filter")),
        h("div.combo-tiles", few.map((y) => comboTile({ combo: y, board: v.board, w: v.reach[q][y], f: acting ? v.at(y) : null, acts: v.acts, pot: v.pot, eq: eqOf(y), each: alone, ev: !v.marked, marks: v.marked && acting ? v.at(y)?.marks : undefined, dim: !c.reach[y], onPick: () => !alone && choose(CLASS[y]) }))),
        list.length > few.length && h("p.soft.small", `The ${few.length} most common of ${list.length}.`));
    };

    fill(mainEl, h("div.mw-now", { class: acting ? "own" : "" }, h("h2", acting ? `${v.name} to act` : `${pot.names[q]}'s range`), h("p.soft.num", `${STREETS[v.street]}, ${amount(v.pot)} in the pot${v.toCall ? `, ${num(v.toCall)} to call` : ""}`)), cards?.busy ? covered(cards.busy) : box, !cards?.busy && view === "mix" && acting && onlyRow(v.acts, { pot: v.pot, value: only, onPick: (i) => ((only = i), redo(), grid.paint()) }), tools, readout);
    fill(side, seats, h("p.soft.small", "Percentages are equity: how often each player would win if the rest were dealt out now.", h("span.mw-behind", ` Chips behind: ${v.live.map((i) => `${pot.names[i]} ${num(v.stacks[i])}`).join(", ")}.`)), play,
      cards && next(),
      lost && (hidden(pot, v.k) ? h("div.mw-rough", h("p", noTurn(pot.names.length))) : h("div.mw-rough", h("p", "This spot goes on with a card that was solved on a device and is not kept on this one. Solving it again can take a minute or two for a turn, a few seconds for a river."), h("button.btn.small", { type: "button", onclick: resolve }, "Solve it again"))),
      v.solvedHere && !v.settled && !cards && h("div.mw-rough", h("p", "Not settled yet. Treat this as a first impression: answers are not graded on it."), h("button.btn.small", { type: "button", onclick: () => {
        const s = pot.streets[v.k];
        solve(s.from[0], s.from[1], s.cards.at(-1), true);
      } }, "Keep solving")),
      picker, chips, tabs, h("section.mw-exactly", h("h3", "How exact this is"), h("p", howExact(v).say), h("p.soft.small", exactness(v)), v.street === 3 && pot.streets[v.k].from && h("p.soft.small", FROM_TURN), pace,
        h("p.soft", `Solved with a few bet sizes and rake of ${pct(x.rake[0])}, at most ${amount(x.rake[1])}. ${x.kind === "limped pot" ? "The limpers are modelled as loose players; the blinds play our own strategy." : "The ranges before the flop are our own strategy's."} Equity by hand is the solver's for the player to act; for the others it is worked out on this device from ${DEALS.toLocaleString("en-US")} deals, to about ${(CROWD_OFF.hand * 100).toFixed(1)} points.${x.old ? " These ranges come from an earlier version of the strategy." : ""}`)));
    drawTools();
    drawTab();
    visited(bar.spot());

    keys = (e) => {
      const k = e.key.toLowerCase();
      const to = { s: "mix", e: "ev", q: "eq", r: "weight" }[k];
      if (bar.key(e)) return e.preventDefault();
      if (/^[1-9]$/.test(k) && acting && v.acts[+k - 1]) pick(+k - 1);
      else if (k === "backspace") {
        if (!cards && !steps.length) return;
        back(steps);
      } else if (k === "escape" && picked !== null) choose(null);
      else if (to) (lens = to), (only = null), draw();
      else if (k === "p") look(v.live[(v.live.indexOf(q) + 1) % v.live.length]);
      else if (k === "f") (tab = tab === "filter" ? "over" : "filter"), drawTools(), drawTab();
      else return;
      e.preventDefault();
    };
    improve();
  }

  /** The street is over, or nobody is left: solved next cards, or where the store ends. */
  function next() {
    const a = v.acts[cards.i];
    if (cards.busy) return null; // it stands over the chart
    const here = cards.end && v.mix[cards.i] >= 0.01;
    const ready = pot.after(v.k, [...v.path, cards.i]).map((k) => [pot.streets[k].cards.at(-1), k]);
    if (here && hidden(pot, v.k)) return h("div.mw-deal",
      ready.length > 0 && h("div.mw-next", h("span", "Go on with this turn"), ready.map(([c, k]) => h("button.mw-card", { type: "button", "aria-label": `${pretty(c)}, solved`, onclick: () => go(pot.node(k)) }, card(c)))),
      h("p.soft", { role: "status" }, noTurn(pot.names.length)));
    if (here || ready.length) return h("div.mw-deal",
      h("div.mw-next", h("span", v.street === 1 ? "Turn card" : "River card"), ready.map(([c, k]) => h("button.mw-card", { type: "button", "aria-label": `${pretty(c)}, solved`, onclick: () => go(pot.node(k)) }, card(c))),
        here && h("button.btn.small", { type: "button", onclick: () => take(anyCard()) }, "Random card"),
        here && h("button.btn.small.quiet", { type: "button", "aria-expanded": String(!!cards.deck), onclick: () => ((cards.deck = !cards.deck), draw()) }, "Choose a card"),
        here && !v.veiled && h("button.btn.small.quiet", { type: "button", onclick: () => ((tab = "cards"), draw(), side.querySelector(".tabs")?.scrollIntoView({ block: "nearest" })) }, v.street === 1 ? "Every turn" : "Every river")),
      here && h("p.soft", ready.length ? "The cards shown are solved already. Any other card is solved on your device" : "Any card is solved on your device", `, ${v.street === 1 ? "which can take a minute or two for a turn" : "in a few seconds for a river"}.`),
      cards.error && h("p", { role: "alert" }, cards.error),
      cards.deck && deckPicker({ off: v.board, stored: ready.map(([c]) => c), onPick: take }));
    const left = v.live.length - (a.t === "f" ? 1 : 0);
    return h("p.mw-end", { role: "status" }, left < 2 ? "That ends the hand." : v.mix[cards.i] < 0.01 && !v.veiled ? "The solver almost never does this, so what follows is not stored." : v.street === 3 && a.t !== "b" && a.t !== "r" ? "That ends the betting." : "What follows is not stored for this line.");
  }

  const take = (c, path = [...v.path, cards.i]) => {
    const k = pot.after(v.k, path).find((n) => pot.streets[n].cards.at(-1) === c);
    if (k !== undefined) return go(pot.node(k));
    if (hidden(pot, v.k)) return;
    stopCards(pot); // the player waits for this one now
    if (cards) return solve(v.k, path, c);
    // Asked for from further up: the panel with the progress stands at the last decision of the street.
    const [here, line] = [v.k, path.slice(0, -1)];
    go(pot.node(here, line));
    pick(path.at(-1));
    solve(here, path, c);
  };
  /** A card as the deck would deal it: those that the ranges hold come less often. */
  function anyCard() {
    const deck = deckWithout(v.board);
    const held = deck.map(() => 0);
    cards.end.reach.forEach((r) => {
      const t = r.reduce((a, b) => a + b, 0) || 1;
      r.forEach((w, c) => w && COMBOS[c].forEach((x) => (held[deck.indexOf(x)] += w / t)));
    });
    return deck[pickBy(held.map((x) => Math.max(0.05, 1 - x)))];
  }

  /** Everybody's strategy: this street so far, now, and what most often comes next. */
  function everybody() {
    const row = (n, i, cls) => h("button.mw-row", { type: "button", class: cls, onclick: () => go(n) }, h("b", n.name), mixLine(n.mix, n.acts, n.pot), h("small", i === null ? "now" : `${cls === "past" ? "" : "mostly "}${did(n, i)}`));
    const rows = v.path.map((i, j) => row(pot.node(v.k, v.path.slice(0, j)), i, "past"));
    rows.push(row(v, null, "now"));
    let n = v;
    for (let j = 0; j < 7; j++) {
      const to = n.next(main(n.mix));
      if (!to?.node) break;
      n = pot.node(v.k, to.node);
      rows.push(row(n, main(n.mix), "then"));
    }
    return h("section", h("h3", "Everybody's play on this street"), h("div.mw-rows", rows), rows.length > v.path.length + 1 && h("p.soft", "Below the current decision: what follows if everyone takes their most common action."));
  }

  /** The same story with one opponent, when that has been solved too. */
  function compare() {
    const box = h("section", { hidden: true });
    const solo = x.solo && ix.find((y) => y.id === x.solo);
    const first = v.k === 0 && v.path.every((i, j) => pot.node(0, v.path.slice(0, j)).acts[i].t === "x");
    if (!solo || !first || !solo.names.includes(v.name)) return box;
    openPot(solo.id).then((p) => {
      const n = checkedTo(p, v.name);
      if (!n) return;
      box.hidden = false;
      fill(box, h("h3", "With only one opponent"), h("div.mw-rows", [[`${v.live.length} players`, v], [`${solo.names.join(" and ")}`, n]].map(([t, y]) => h("div.mw-row", h("b", t), mixLine(y.mix, y.acts, y.pot), h("small.num", `bets ${pct(betShare(y))}`)))),
        h("button.btn.small", { type: "button", onclick: () => ctx.open("multi", { id: solo.id, k: 0, path: n.path }) }, "Open that pot"));
    }).catch(() => {});
    return box;
  }

  const onKey = (e) => {
    if (!e.target.closest?.("input,select,textarea,dialog") && !e.metaKey && !e.ctrlKey && !e.altKey) keys(e);
  };
  addEventListener("keydown", onKey);
  fill(el, h("div.mw.mw-study", trailBar, mainEl, side));
  draw();
  return () => {
    says.stop();
    work?.abort();
    further?.stop.abort();
    endCards();
    stopEquity();
    stopCards(pot);
    removeEventListener("keydown", onKey);
  };
}
