// Preflop explorer: walk any action line and see what every seat does with every hand.
import { h, fill, bb, pct, clamp } from "./util.js";
import { CLASS, className, classSize, parse, pretty } from "./cards.js";
import { potName, preflopDecision, preflopMix, SEATS, actLabel as bareLabel, actSay as bareSay, isAggro, seatedAt } from "./model.js";
import { equity, guessed, preflop, sizeNote } from "./engine.js";
import { columns, states, trained } from "./study-columns.js";
import { hoverCard } from "./study-view.js";
import { handFinder, toolbar, visited } from "./study-saved.js";
import { notebook } from "./spot-note.js";
import { comboOf, preDealer, quizPanel } from "./study-quiz.js";
import { libraryIndex } from "./tree.js";
import { deviceFlops } from "./menu.js";
import { mixFill, rangeGrid } from "./grid.js";
import { cardRow, pokerTable } from "./table.js";
import { actLabel, actSay, amount, bringUp, count, drillLink, ev2, evIn, evs, evShort, handsIn, num, onlyRow, readLine, resolve, sameLine, seg, shade, share, spotName, strip, tiles, TOKEN, trail, tutorLink } from "./study-kit.js";
import { go, icon } from "./app.js";
import { CHECKED_RAISES, aloneIn, severalIn, tsolverPre, usualRaise } from "./trust.js";
import { unit } from "./setup.js";
import { BORROWED, beforeLojack, borrowed, tighter } from "./seats.js";
import { NINE_TALK, NO_CHART, inPlace, nineSay, nineWhy } from "./nine.js";
import { CHART_FACT, FLOP_SAY, chartSay } from "./tsolver.js";
import { eitherWay, mixSaid, openSay, saidShare, turnedSay } from "./close-opens.js";
import { againstSmallBlind, recordsFor, sayUp } from "./bb-exact.js";
import { settings } from "./settings.js";
import { explains } from "./study-explain.js";
import { chartShape, notHere } from "./waiting.js";
import { rangeText } from "./rangepicker.js";
import { ROUGH, ROUGH_CALLS, disorder, openFact, roughCalls, roughness } from "./tutor-facts.js";

// "R" stands for the raise size the solver was trained with at that point.
const SPOTS = {
  6: [
    ["First in", [["UTG open", ""], ["HJ open", "f"], ["CO open", "f f"], ["BTN open", "f f f"], ["SB open", "f f f f"]]],
    ["Facing an open", [["BB vs BTN open", "f f f R f"], ["BB vs CO open", "f f R f f"], ["BB vs UTG open", "R f f f f"], ["BB vs SB open", "f f f f R"], ["SB vs BTN open", "f f f R"], ["BTN vs CO open", "f f R"], ["BTN vs UTG open", "R f f"], ["CO vs HJ open", "f R"]]],
    ["Facing a 3-bet", [["BTN vs BB 3-bet", "f f f R f R"], ["BTN vs SB 3-bet", "f f f R R f"], ["CO vs BTN 3-bet", "f f R R f f"], ["CO vs BB 3-bet", "f f R f f R"], ["UTG vs BB 3-bet", "R f f f f R"], ["SB vs BB 3-bet", "f f f f R R"]]],
    ["Facing a 4-bet", [["BB vs BTN 4-bet", "f f f R f R R"], ["SB vs BTN 4-bet", "f f f R R f R"], ["BTN vs CO 4-bet", "f f R R f f R"]]],
    ["Limps and callers", [["BB vs SB limp", "f f f f c"], ["BB vs BTN open, SB call", "f f f R c"], ["BTN vs CO limp", "f f c"]]],
  ],
  2: [
    ["Heads-up", [["BTN first in", ""], ["BB vs BTN open", "R"], ["BB vs BTN limp", "c"], ["BTN vs BB 3-bet", "R R"], ["BB vs BTN 4-bet", "R R R"], ["BTN limp vs BB raise", "c R"]]],
  ],
};
const STACKS = [20, 40, 100, 200];
const TABLES = [[8, "8 seats"], [7, "7 seats"], [6, "6-max"], [2, "Heads-up"]].filter(([n]) => SEATS[n]);
// At a bigger table the first seats fold to the same spots; the seat called UTG at six is the lojack there.
for (const [n] of TABLES) SPOTS[n] ??= SPOTS[6].map(([g, l], i) => [g, [
  ...(i ? [] : SEATS[n].slice(2, n - 4).map((s, j) => [`${s} open`, Array(j).fill("f").join(" ")])),
  ...(i === 1 ? [["BB vs UTG open", ["R", ...Array(n - 2).fill("f")].join(" ")]] : []),
  ...l.map(([t, v]) => [t.replace("UTG", "LJ"), ("f ".repeat(n - 6) + v).trim()])]]);
const tableName = (n) => TABLES.find(([k]) => k === n)[1];


let own = 0; // the table size chosen in "How you play", once taken over
let state = { players: 6, stack: 100, line: ["f", "f", "f"], at: 3, k: null, seat: null, focus: null };

/** Can any hand have a grade at this decision? Against the button's 3-bet only the cutoff's measured hands have one. */
const gradedAt = (line, { players, stack }) => {
  if (severalIn(line, players) || againstSmallBlind(line, players, stack)) return false;
  const kind = aloneIn(line, players, stack);
  return !kind || (kind === "three" && !!recordsFor(line, players, [stack]));
};

export async function show(el, opt, ctx) {
  if (opt.mine) return (await import("./pre-own.js")).show(el, opt, ctx);
  if (opt.seats) return (await import("./pre-seats.js")).show(el, opt, ctx);
  if (opt.line || opt.players || opt.stack) {
    const players = SPOTS[opt.players] ? opt.players : 6;
    // Three to five players are a table of six whose first seats have folded: the solver has the same answers for both.
    const off = opt.players > 2 && opt.players < players ? players - opt.players : 0;
    const line = [...Array(off).fill("f"), ...(opt.line || [])];
    state = { players, stack: Math.round(clamp(opt.stack || 100, 10, 200) * 10) / 10, line, at: Math.min(off + (opt.at ?? line.length), line.length), k: opt.k ?? null, seat: null, focus: null, lens: state.lens };
  }
  else if (own !== settings().seats && SPOTS[settings().seats]) {
    own = settings().seats;
    if (state.players !== 2) state = { ...state, players: own, line: Array(own - 3).fill("f"), at: own - 3, seat: null, focus: null };
  }
  let run = 0;
  let odd = ""; // a raise size the solver does not know
  let lent = false; // answers borrowed from a smaller table
  let keys = () => {};
  const conf = () => ({ players: state.players, stack: state.stack });
  const set = (x) => {
    Object.assign(state, x);
    render();
  };
  const where = () => ({ line: state.line, players: state.players, stack: state.stack });
  const past = trail(where());
  const jump = (x) => x && set({ ...x, at: x.line.length, seat: null, focus: null });
  let now = null; // the decision shown
  const bar = toolbar({
    spot: () => ({ name: `${spotName(state.line.slice(0, state.at), state.players)}, ${tableName(state.players)}, ${state.stack} bb`, sub: now?.log.filter((l) => l.a.t !== "f").map((l) => actSay(SEATS[state.players][l.seat], l.a)).join(", ") || "Nobody in yet", opts: { mode: "preflop", ...where(), at: state.at, k: state.k } }),
    text: () => topic(now, state.line.slice(0, state.at)).facts.join("\n"), undo: () => jump(past.undo()), redo: () => jump(past.redo()), can: () => [past.back, past.on], open: (x) => ctx.open(x.mode, x), restart: () => toLine([]),
  });
  const book = notebook();
  const toLine = (line, more = {}) => set({ line, at: line.length, seat: null, focus: null, ...more });

  // A phone has no room for a heading over the chart, so there the list names the spot that is open.
  const here = () => {
    const line = state.line.slice(0, state.at);
    return innerWidth <= 760 && readLine(line, state.players).queue[0] !== undefined ? spotName(line, state.players) : "Popular spots";
  };
  const spots = h("select", { "aria-label": "Popular spots" });
  const drawSpots = () => fill(spots, h("option", { value: "" }, here()), SPOTS[state.players].map(([g, l]) => h("optgroup", { label: g }, l.map(([t, v]) => h("option", { value: v + " " }, t)))));
  spots.addEventListener("change", async () => {
    const v = spots.value.trim();
    spots.value = "";
    toLine(await resolve(v ? v.split(" ") : [], conf()));
  });
  const setTable = (v) => {
    state.players = v;
    drawSpots();
    toLine(v === 2 ? [] : Array(v - 3).fill("f"), { k: state.k });
  };
  const setStack = async (v) => {
    state.stack = v;
    // Same actions, with the raise sizes that go with the new depth.
    const at = state.at;
    const line = await resolve(state.line.map((t) => (t[0] === "r" ? "R" : t)), conf());
    set({ line, at: Math.min(at, line.length), focus: null });
  };
  // A hand from Practice or from the player's own table may be of another depth than those on offer.
  const depths = [...new Set([...STACKS, state.stack])].sort((a, b) => a - b);
  const players = seg(TABLES, state.players, setTable, "Table size");
  const stacks = seg(depths.map((s) => [s, String(s)]), state.stack, setStack, "Stack in big blinds");
  // The same two choices in one menu, for a phone.
  const both = h("select.pf-both", { "aria-label": "Table size and stack" }, TABLES.map(([n, t]) => h("optgroup", { label: t }, depths.map((x) => h("option", { value: `${n} ${x}` }, `${t}, ${x} bb`)))));
  both.addEventListener("change", () => {
    const [n, x] = both.value.split(" ").map(Number);
    if (n !== state.players) {
      state.stack = x;
      setTable(n);
    } else setStack(x);
  });
  const top = h("div.study-bar", players, h("div.inline", stacks, h("span", "bb")), both, spots, h("button.btn.desk", { type: "button", onclick: () => handFinder((x) => ctx.open(x.mode, x)) }, "Open a hand"), h("button.btn.again", { type: "button", "aria-label": "Start over", title: "Start over", onclick: () => toLine([]) }, icon("M4.5 12a7.5 7.5 0 102.3-5.4L4.5 8.8M4.5 4.5v4.3h4.3")), bar);
  const steps = h("div.wk-line");
  const felt = h("div.wk-felt.whole");
  const main = h("div.wk-main");
  const acts = h("div.wk-acts");
  const more = h("div.wk-more");
  const frame = h("div.wk.pf", steps, felt, main, acts, more);
  fill(el, top, frame);
  const says = explains();
  const lay = (m, a, x) => (a?.includes?.(says.el) || says.hide(), fill(main, m), fill(acts, a), fill(more, x));
  drawSpots();

  /** Until the first chart is here, and for as long as other stacks take on a slow connection, the page says what is coming. */
  const arriving = () => fill(main, chartShape("Opening the chart"));
  arriving();
  async function render() {
    const id = ++run;
    let pfs;
    try {
      const at = conf();
      const l = state.line;
      pfs = await Promise.all((await states(l, at)).map((pf, i) => inPlace(pf, l.slice(0, i), at))); // the first seats of a big table: TSolver's chart, and none after their open
    } catch (e) {
      if (id !== run) return;
      // A line that cannot be played is shortened. Charts that did not arrive are another matter.
      if (state.line.length && !/fetch/i.test(e.message)) return toLine(state.line.slice(0, -1));
      both.value = `${state.players} ${state.stack}`;
      return fill(frame, notHere("The charts did not arrive", "Check your connection. Your history is safe.", () => (fill(frame, steps, felt, main, acts, more), arriving(), render())));
    }
    lent = await borrowed(state.players, state.stack);
    odd = await sizeNote(state.line.slice(0, state.at), conf()).catch(() => "");
    if (id !== run) return;
    past.push(where());
    bar.update();
    const pick = (i, tok) => {
      if (state.line[i] === tok) return set({ at: i + 1, seat: null, focus: null });
      toLine([...state.line.slice(0, i), tok]);
    };
    const items = columns(pfs, state.line, state.players, {
      at: state.at, pick, view: (i) => set({ at: i, seat: null, focus: null }),
      wait: async (q) => {
        const line = [...state.line];
        for (let i = 0; i < 10; i++) {
          const pf = await preflop(line, conf());
          if (pf.over || pf.seat === q) break;
          line.push(pf.toCall > 0 ? "f" : "x");
        }
        // Everybody folding ends the hand, which is not what was asked for.
        const pf = await preflop(line, conf());
        toLine(pf.over ? line.slice(0, -1) : line);
      },
    });
    fill(steps, strip(items, steps.firstChild?.scrollLeft ?? 0));
    players.set(state.players);
    stacks.set(state.stack);
    spots.options[0].textContent = here();
    both.value = `${state.players} ${state.stack}`;
    const pf = (now = pfs[Math.min(state.at, pfs.length - 1)]);
    if (state.line.length) visited(bar.spot());
    let asked = null;
    frame.classList.remove("asking", "quizzing");
    keys = (e) => {
      if (asked?.isConnected && asked.key(e)) return e.preventDefault();
      if (e.key === "Backspace" && state.line.length) toLine(state.line.slice(0, -1));
      else if (/^[1-9]$/.test(e.key) && !pf.over && pf.acts[+e.key - 1]) pick(state.at, TOKEN(pf.acts[+e.key - 1]));
      else if (e.key === "Escape" && state.k !== null) set({ k: null });
      else if ({ s: 1, e: 1, r: 1 }[e.key.toLowerCase()]) set({ lens: { s: "mix", e: "ev", r: "weight" }[e.key.toLowerCase()] });
      else return;
      e.preventDefault();
    };
    if (pf.over) finish(pf);
    else decision(pf, state.line.slice(0, state.at), (i) => pick(state.at, TOKEN(pf.acts[i])), pfs[state.at + 1] && TOKEN(pfs[state.at + 1].log[state.at].a), (el) => (asked = el));
  }

  /** The table as it stands, seen by the seat to act, who has no cards of their own here. */
  const seen = (pf, line, seat) => {
    const d = preflopDecision({ grid: [], ...pf, seat }, line, [0, 1]);
    return pokerTable({ ...d, hero: { seat, cards: [] } }, { num });
  };

  /** Why an answer is rougher than others, in the words of the tutor and the walks; "" for the usual lines. */
  const loose = (line) => roughness({ k: "hand", s: 0, entry: { line, players: state.players, stack: state.stack } });

  /** What has to be read before the chart, and so stands over it: {lent, rough}, each a sentence or "". */
  function over(pf) {
    const line = state.line.slice(0, state.at);
    const ok = pf && !pf.over && trained(pf);
    return { lent: pf?.nine ? nineSay(pf.nine) : pf?.standard ? "" : ok && lent && beforeLojack(line, state.players) ? tighter(line, SEATS[state.players], pf.seat, readLine(line, state.players).last) : "", rough: ok && !pf.standard && disorder(pf) <= ROUGH && roughCalls(pf, line) ? ROUGH_CALLS : "" };
  }
  /** What these answers do not cover, said next to them. */
  const owned = () => !now?.nine && !now?.noChart && !now?.standard && [now && !now.over && trained(now) && !over(now).rough && (disorder(now) > ROUGH ? h("p.notice.rough", "Training seldom got here, so parts of this chart contradict each other. Read it as a rough guide.") : loose(state.line.slice(0, state.at)) && h("p.notice.rougher", loose(state.line.slice(0, state.at)))), odd && (now.over || trained(now)) && h("p.notice.odd-size", odd)];

  function decision(pf, line, follow, done, onQuiz) {
    const names = SEATS[state.players];
    const me = pf.seat;
    const ok = trained(pf);
    const total = ok ? preflopMix(pf) : null;
    const acted = pf.noChart ? [] : [...new Set(pf.log.map((l) => l.seat))].filter((s) => s !== me && !pf.seats[s].folded);
    const seat = state.seat !== null && acted.includes(state.seat) ? state.seat : me;
    const reach = pf.seats[seat].reach;
    const top = Math.max(...reach);
    const scale = top > 0 && top < 0.25 ? 1 / top : 1;
    const priced = seat === me && !!pf.worth;
    const evOf = (k) => (priced && pf.grid[k] ? pf.grid[k].reduce((t, x, i) => t + x * pf.worth[i][k], 0) / 100 : 0);
    const best = priced ? Math.max(0.1, ...reach.map((w, k) => (w > 0.02 ? evOf(k) : 0))) : 1;
    const views = [["mix", "Strategy"], priced && ["mixev", "Strategy + EV"], priced && ["ev", "EV"], ["weight", "Range"]].filter(Boolean);
    const lens = views.some(([v]) => v === state.lens) ? state.lens : "mix";
    const rival = facing(pf, seat);
    let eq = null; // equity of every hand against the rival, once worked out
    const held = (k, weight) => ({ ...strengthCell(eq, k), weight, title: `${pct(reach[k])} in range${eq ? `, equity ${pct(eq.by[k])}` : ""}` });
    let peek = null; // the action a mouse rests on
    const open = (k) => pf.measured?.[k]; // what was measured of this hand; only a tie is grey
    const some3 = (k) => open(k).bb && pf.acts.some((a, i) => isAggro(a) && pf.grid[k][i] >= 0.1); // grey would hide those 3-bets: such a hand gets the dot
    const grey = (k) => { const o = open(k); return !!o && eitherWay(o) && !some3(k); };
    const near = (k) => { const o = open(k); return !!o && o.how !== "clear" && !grey(k); }; // the dot of the page with the opening hands
    const told = (k) => { const [o, up] = [open(k), pf.ups?.[k]]; return [o && openSay(o), o && turnedSay(o), up && !o?.from && sayUp(up)].filter(Boolean).join(" "); };
    const cells = (k) => {
      const w = Math.min(1, reach[k] * scale);
      const q = seat === me ? pf.grid[k] : null;
      if (seat === me && !q) return null;
      const weight = w < 0.02 ? 0 : w;
      if (!q) return held(k, weight);
      const e = evOf(k);
      if (lens === "weight") return held(k, weight);
      if (lens === "ev") return { fill: shade(e / best), weight, note: evShort(e), title: `EV ${evs(e)}` };
      const f = peek ?? state.focus;
      if (f !== null && pf.acts[f]) {
        const only = q.map((x, i) => (i === f ? x : 0));
        return { fill: mixFill(only, pf.acts), weight, title: mixSaid([actLabel(pf.acts[f])], q.words ? { words: [q.words[f]] } : [q[f]]), near: near(k), dim: q[f] < 0.005 };
      }
      if (grey(k)) return { fill: "var(--even)", weight, note: lens === "mixev" ? evShort(e) : "", title: "either way is fine" };
      return { fill: mixFill(q, pf.acts), weight, note: lens === "mixev" ? evShort(e) : "", near: near(k), title: mixSaid(pf.acts.map((a) => actLabel(a)), q) + (near(k) && !q.words ? ", close" : "") };
    };
    fill(felt, seen(pf, line, me));
    const play = h("div.wk-play");
    let shown;
    const drawPlay = (k) => {
      if (shown === (shown = k)) return;
      const q = k === null || seat !== me ? null : pf.grid[k];
      const w = k === null ? 0 : reach[k];
      const hand = k !== null && seat === me;
      fill(play,
        h("div.wk-say", { class: hand || seat !== me || !ok ? "" : "whole" }, h("h3", hand ? `${names[me]} with ${className(k)}` : `${names[me]}, whole range`),
          hand && k === state.k ? h("button.btn.quiet.small", { type: "button", onclick: () => choose(null) }, "Whole range") : h("span.soft.num", total && !hand ? `${total.combos.toFixed(0)} combos, ${pct(total.combos / 1326)} of hands` : "")),
        tiles(pf.acts, hand ? q : total?.mix, { combos: total && !hand ? total.combos : undefined, ev: q && pf.worth ? pf.worth.map((a) => a[k] / 100) : null, chosen: done === undefined ? -1 : pf.acts.findIndex((a) => TOKEN(a) === done), onPick: follow, onPeek: seat === me && ok && ((i) => { peek = i; grid.paint(); }) }),
        hand && told(k) && h("p.pf-even", told(k)),
        h("p.soft.small", !hand ? (ok || seat !== me ? "Tap an action to follow it, or a hand to see how it is played." : "Tap an action to follow it.")
          : !q ? "Not trained in this line." : w < 0.02 ? "This hand does not normally get here, so its strategy is a guess at best."
            : `${w > 0.995 ? `Every ${className(k)} gets here.` : `${pct(w, w < 0.1 ? 1 : 0)} of ${names[me]}'s ${className(k)} gets here, the rest was played another way.`}${pf.worth ? ` EV in ${evIn()} from here on, estimated by playing the hand out many times.` : ""}`));
    };
    const ask = h("div.wrap.wk-links");
    const drawAsk = () => fill(ask, tutorLink(async () => (seat === me ? says.told : (x) => x)(await topic(pf, line, state.k ?? undefined)), state.k === null ? "Ask the tutor" : `Ask about ${className(state.k)}`), ok && gradedAt(line, state) && h("button.btn.small.quiz-start", { type: "button", onclick: quiz }, "Quiz me here"), drillLink(!lent && drillFor(line, state)),
      onSheet(line) >= 0 && h("button.btn.small", { type: "button", onclick: () => go("opening", { seat: onSheet(line), from: "study" }) }, "Opening hands on one page"), bySeat(line) && h("button.btn.small", { type: "button", onclick: () => ctx.open("preflop", { seats: bySeat(line), to: usualRaise(line, state.players, state.stack) || undefined, k: state.k ?? undefined }) }, "Every seat on one chart"));
    /** The part of pre-seats.js this decision stands in, if any. */
    function bySeat(l) { return onSheet(l) >= 0 ? "open" : (tsolverPre() ? [2.5] : CHECKED_RAISES).includes(usualRaise(l, state.players, state.stack)) ? "bb" : null; }
    /** Which of the four seats of opening-page.js is to act here, or -1. */
    function onSheet(l) { return state.players >= 6 && state.stack === 100 && l.length >= state.players - 6 && l.length < state.players - 2 && l.every((t) => t === "f") ? l.length - (state.players - 6) : -1; }
    /** Hands from this range as questions, with the chart covered until each is answered. */
    const quiz = () => {
      // Only what Practice can deal again counts: the solver's own sizes, at a table it was trained for.
      const keep = state.players >= 6 && !lent && !odd;
      if (seat !== me) return (state.seat = null), render().then(() => frame.querySelector(".quiz-start")?.click());
      choose(null);
      frame.classList.add("quizzing");
      const el = quizPanel({
        deal: preDealer(pf, line, conf(), `${spotName(line, state.players)}, ${tableName(state.players)}, ${state.stack} bb`), keep,
        onAsk: () => (frame.classList.add("asking"), grid.mark(null)), onTold: (d) => (frame.classList.remove("asking"), grid.mark(CLASS[comboOf(d)])), why: (d) => { state.k = CLASS[comboOf(d)]; render(); },
      });
      onQuiz(el);
      says.hide();
      fill(acts, el, h("div.wrap", h("button.btn.small", { type: "button", onclick: render }, "End the quiz")));
      if (innerWidth <= 760) scrollTo({ top: 0 });
    };
    /** The reasons, without asking. Not for a chart of another seat's hands so far. */
    const explain = () => (seat === me && ok && !pf.nine ? says.show({ pf, line, stack: state.stack, players: state.players, title: `${spotName(line, state.players)}, ${tableName(state.players).toLowerCase()}, ${state.stack} bb`, doubt: pf.standard ? "" : lent ? BORROWED : odd || "" }, state.k, null, () => topic(pf, line, state.k ?? undefined)) : says.hide());
    const why = pf.nine && h("section.sx.nine-why", h("h4.sx-title", "Why so few hands"), h("p.sx-text"));
    const drawWhy = () => why && (why.lastChild.textContent = nineWhy(pf.nine, state.k === null ? null : className(state.k), state.k === null ? 0 : pf.grid[state.k][1]));
    drawWhy();
    const choose = (k) => {
      state.k = k;
      tip.hide();
      grid.mark(k);
      drawPlay(k);
      drawWhy();
      explain();
      drawAsk();
      if (k !== null) bringUp(play);
    };
    const grid = rangeGrid({
      cells, picked: state.k ?? undefined, tips: false, label: `${names[seat]}'s hands`,
      onPick: (k) => choose(state.k === k ? null : k),
      onHover: (k) => (k === null || k === state.k ? tip.hide() : tip.show(k, grid.querySelector(`[data-k="${k}"]`))),
    });
    const ranged = seat !== me || lens === "weight";
    grid.classList.toggle("noted", ranged || lens === "ev" || lens === "mixev");
    const meaning = h("p.soft.small.readout.num");
    if (ranged) strengths(pf, seat, rival).then((x) => {
      eq = x;
      grid.paint();
      fill(meaning, x ? `The figure is equity in percent against ${rival.words}: ${names[seat]} has ${pct(x.avg, 1)} on average. The fuller a square, the more of that hand ${names[seat]} still has.` : `The fuller a square, the more of that hand ${names[seat]} still has.`);
    });
    const blank = !ok && seat === me; // nothing to draw: an empty chart would look like a range without hands
    const box = blank ? h("div.load.pf-none", h("h2", pf.noChart ? "No chart here" : "No answer for this line"), h("p", pf.noChart ? NO_CHART : "It is too rare: the solver was not trained here, so there is no strategy to show. You can still go on from here, or pick a more common size."), line.length > 0 && h("button.btn", { type: "button", onclick: () => toLine(line.slice(0, -1)) }, "One step back")) : h("div.board13", grid);
    const tip = hoverCard(box, (k) => {
      const q = seat === me ? pf.grid[k] : null;
      if (reach[k] < 0.0005 && !q) return null;
      return [h("div.hv-top", h("b", className(k)), h("span.num", count(reach[k] * classSize(k)))),
        q && grey(k) && h("div.hv-row", "Either way is fine"),
        q && pf.acts.map((a, i) => h("div.hv-row.num", { class: q[i] < 0.005 && !q.words ? "soft" : "" }, h("span", actLabel(a)), h("b", saidShare(q, i, share)))),
        (eq || (priced && q)) && h("div.hv-facts.num", priced && q && h("span", "EV ", h("b", ev2(evOf(k)))), eq && h("span", "Equity ", h("b", pct(eq.by[k]))))];
    });
    drawPlay(state.k);
    drawAsk();
    const key = h("p.pf-key");
    if (seat === me && lens.startsWith("mix") && pf.grid?.some((q, k) => q && grey(k))) key.append(h("span", h("i"), `Either way is fine: ${line.length > 4 && line.some((t) => t !== "f") ? "call" : "open"} or fold is about the same.`));
    if (seat === me && lens.startsWith("mix") && pf.grid?.some((q, k) => q && near(k))) key.append(h("span", h("i.dot"), "A dot: close. We can't call the other play wrong."));
    const only = seat === me && ok && lens.startsWith("mix") && onlyRow(pf.acts, { value: state.focus, onPick: (i) => ((state.focus = i), grid.paint()) });
    const view = h("select.view", { "aria-label": "What the chart shows" }, views.map(([v, t]) => h("option", { value: v, selected: v === lens }, t)));
    view.addEventListener("change", () => set({ lens: view.value, focus: null }));
    const first = over(pf);
    const notes = [
      ok && chartSay(pf) && h("p.notice.whose", chartSay(pf)), first.lent && h("p.notice.lent", first.lent), first.rough && h("p.notice.rough-calls", first.rough),
      !pf.known && !first.lent && !pf.noChart && !pf.standard ? h("p.notice", "An earlier step in this line was not trained, so the ranges from here on are rough.") : null];
    lay([
      h("div.wk-say", h("h2", spotName(line, state.players)), h("span.soft.num", pf.toCall > 0 ? (pf.acts?.some((a) => a.t === "c") ? `${amount(pf.toCall)} to call` : "Raise or fold") : "Nothing to call")),
      notes, box, key, only,
      h("div.lens", acted.length ? seg([me, ...acted].map((s) => [s, names[s]]), seat, (v) => set({ seat: v, focus: null }), "Whose range") : null, seat === me && ok && view),
      ranged && meaning,
      scale > 1 ? h("p.soft.small", `${names[seat]} almost never gets here, so the bars are drawn ${Math.round(scale)} times taller.`) : null],
    [owned(), play, why, says.el, lent && !first.lent && !pf.noChart && !pf.standard && h("p.notice.lent", BORROWED), ask],
    [seat !== me && h("div.stackv", h("h3", `${names[seat]}'s range so far`),
      h("p.soft.num", `${handsIn(reach).toFixed(0)} combos, ${pct(handsIn(reach) / 1326, 1)} of all hands.`),
      h("p.range-text", rangeText(reach) || "Nothing left.")), book.at(((s) => ({ key: `pre|${state.players}|${state.stack}|${line.join(" ")}`, name: s.name, sub: s.sub, opts: { ...s.opts, line: [...line], at: line.length, k: null }, open: (x) => ctx.open(x.mode, x) }))(bar.spot())), other(pf, line)]);
    explain();
  }

  /** Whom a seat's hands are measured against: the last raiser, for the raiser whoever is to act or still in, and any two cards before anybody is in. */
  function facing(pf, seat) {
    const names = SEATS[state.players];
    const { last } = readLine(state.line.slice(0, state.at), state.players);
    const rest = pf.seats.map((s, i) => i).filter((i) => i !== seat && !pf.seats[i].folded && pf.log.some((l) => l.seat === i));
    const foe = last !== null && last !== seat && !pf.seats[last].folded ? last : last === seat && !pf.over && pf.seat !== seat ? pf.seat : rest[0];
    return foe === undefined ? { reach: Array(169).fill(1), words: "any two cards" } : { reach: pf.seats[foe].reach, words: `${names[foe]}'s range` };
  }
  /** Equity of each of the 169 hands against a rival's range, on boards dealt at random: {by, avg}, or null where it cannot be worked out. */
  async function strengths(pf, seat, rival) {
    const mine = pf.seats[seat].reach;
    try {
      const [every, whole] = await Promise.all([equity({ a: Array(169).fill(1), b: rival.reach, board: "", combos: true }), equity({ a: mine, b: rival.reach, board: "" })]);
      const by = Array(169).fill(0);
      for (const [c, e] of every.combos) by[CLASS[c]] += e / classSize(CLASS[c]);
      return { by, avg: whole.equity };
    } catch {
      return null;
    }
  }
  const STEPS = [0.6, 0.52, 0.44, 0.36, 0];
  const strengthCell = (eq, k) => {
    if (!eq) return { fill: shade(0.4) };
    const i = STEPS.findIndex((x) => eq.by[k] >= x);
    return { fill: `linear-gradient(var(--e${i}) 0 0)`, note: String(Math.round(eq.by[k] * 100)), pale: i > 1 };
  };

  /** Limping where the solver never does, and raise sizes of one's own. */
  function other(pf, line) {
    if (pf.nine || pf.noChart) return null; // nobody answers another size or a limp from there
    const limp = !pf.acts.some((a) => a.t === "c" || a.t === "x");
    const raise = pf.acts.some((a) => a.t === "r");
    if (!limp && !raise) return null;
    const input = h("input", { type: "number", inputmode: "decimal", step: "any", min: 0, placeholder: num(pf.minTo).replace("$", ""), "aria-label": `Raise to, in ${unit().money ? "dollars" : "big blinds"}` });
    const send = (e) => {
      e.preventDefault();
      const v = parseFloat(input.value) / unit().size;
      if (!(v > 0)) return input.focus();
      const to = clamp(v, pf.minTo, pf.maxTo);
      toLine([...line, to >= pf.maxTo - 0.001 ? "a" : "r" + Math.round(to * 100) / 100]);
    };
    return h("details.other", h("summary", raise ? "Use another raise size" : "Limp instead"),
      h("form.wrap", { onsubmit: send }, raise && [h("span", unit().money ? "Raise to $" : "Raise to"), input, !unit().money && h("span", "bb"), h("button.btn.small", { type: "submit" }, "Use")],
        limp && h("button.btn.small", { type: "button", onclick: () => toLine([...line, "c"]) }, "Limp")),
      h("p.soft.small", `From ${num(pf.minTo)} to ${num(pf.maxTo)}. Later seats read it as the closest size the solver was trained on.`));
  }

  function topic(pf, line, k) {
    const names = SEATS[state.players];
    const title = `${spotName(line, state.players)}, ${tableName(state.players).toLowerCase()}, ${state.stack} bb`;
    const facts = [`No-limit hold'em cash, ${tableName(state.players).toLowerCase()}, ${state.stack} bb stacks, preflop.`,
      pf.log.length ? "Action so far: " + pf.log.map((l) => bareSay(names[l.seat], l.a)).join(", ") + "." : "No action yet.",
      `${names[pf.seat]} to act. Pot ${bb(pf.pot)} bb, ${bb(pf.toCall)} bb to call.`];
    if (pf.nine) facts.push(nineSay(pf.nine), NINE_TALK);
    if (pf.noChart) facts.push(`${NO_CHART} Give no play and no range for this spot as if a chart said it.`);
    else if (trained(pf)) {
      const m = preflopMix(pf);
      if (chartSay(pf)) facts.push(pf.standard?.graded ? CHART_FACT : chartSay(pf));
      facts.push(`${pf.nine || pf.standard ? "TSolver's chart" : "Solver"}, whole range (${m.combos.toFixed(0)} combos): ` + pf.acts.map((a, i) => `${bareLabel(a)} ${pct(m.mix[i], 1)}`).join(", ") + ".");
      pf.acts.forEach((a, i) => {
        const r = rangeText(pf.grid.map((q, c) => (q && q[i] >= 0.6 && pf.seats[pf.seat].reach[c] > 0.05 ? 1 : 0)));
        if (r && a.t !== "f") facts.push(pf.measured ? `Hands whose play is ${bareLabel(a).toLowerCase()}, by the chart or by our more exact check of single hands: ${r}.` : `Hands that ${bareLabel(a).toLowerCase()} at least 60% of the time: ${r}.`);
      });
    } else facts.push("This rare line was not trained; the solver has no strategy for it.");
    if (!pf.noChart) pf.seats.forEach((s, i) => i !== pf.seat && !s.folded && pf.log.some((l) => l.seat === i) && facts.push(`${names[i]}'s range so far: ${pct(handsIn(s.reach) / 1326, 1)} of hands: ${rangeText(s.reach.map((x) => (x > 0.3 ? 1 : 0)))}.`));
    if (k !== undefined && pf.grid?.[k]) facts.push(`The hand in question is ${className(k)}: ` + mixSaid(pf.acts.map((a) => bareLabel(a)), pf.grid[k]) + ".");
    if (k !== undefined && trained(pf)) {
      const o = pf.measured?.[k];
      if (o) facts.push(openFact(o));
    }
    if (pf.nine || pf.noChart) return { kind: "topic", place: { line, stack: state.stack, players: state.players, ...(k !== undefined && { k }) }, title: k === undefined ? title : `${className(k)}: ${title}`, facts, opener: pf.noChart ? "How do I play against a raise from one of the first seats?" : k === undefined ? "Why does TSolver's chart open so few hands here?" : `Why does TSolver's chart play ${className(k)} this way?` };
    const place = { line, stack: state.stack, players: state.players, ...(k !== undefined && { k }) };
    if (pf.standard) return { kind: "topic", place, title: k === undefined ? title : `${className(k)}: ${title}`, facts, opener: k === undefined ? "What is the idea behind this range?" : `Why is ${className(k)} played this way here?` };
    if (lent) facts.push(over(pf).lent || BORROWED);
    if (over(pf).rough) facts.push(ROUGH_CALLS);
    if (trained(pf) && disorder(pf) > ROUGH) facts.push("Training seldom got here, so parts of this chart contradict each other. It is a rough guide only.");
    else if (trained(pf) && loose(line)) facts.push(loose(line));
    if (odd) facts.push(odd);
    facts.push("Preflop frequencies come from self-play training; small differences are noise.");
    return { kind: "topic", place: { line, stack: state.stack, players: state.players, ...(k !== undefined && { k }) }, title: k === undefined ? title : `${className(k)}: ${title}`, facts, opener: k === undefined ? "What is the idea behind this range?" : `Why is ${className(k)} played this way here?` };
  }

  function finish(pf) {
    const names = SEATS[state.players];
    const live = pf.seats.map((s, i) => i).filter((i) => !pf.seats[i].folded);
    const seatNow = live.includes(state.seat) ? state.seat : live[0];
    fill(felt, seen(pf, state.line, seatNow));
    if (live.length < 2) return lay(h("div.stackv.wk-end", h("h2", `Everyone folds, ${names[live[0]]} wins the pot`), h("p.soft", "Tap any step above to change it, or start over."), h("div.wrap", h("button.btn", { type: "button", onclick: () => toLine(state.line.slice(0, -1)) }, "Back one step"))));
    if (pf.noChart) return lay(h("div.stackv.wk-end", h("h2", `${live.map((i) => names[i]).join(", ").replace(/, ([^,]+)$/, " and $1")} are in`), h("p", NO_CHART), h("p.soft", "So there are no ranges here to take to a flop."), h("div.wrap", h("button.btn", { type: "button", onclick: () => toLine(state.line.slice(0, -1)) }, "Back one step"))));
    const deep = live.filter((i) => pf.seats[i].stack > 0.01);
    const seat = seatNow;
    const reach = pf.seats[seat].reach;
    const top = Math.max(...reach);
    const { raises } = readLine(state.line, state.players);
    const up = state.line.findIndex((t) => /^[ra]/i.test(t));
    const kind = potName(raises, up > 0 && state.line.slice(0, up).includes("c"));
    const title = `${live.map((i) => names[i]).join(", ").replace(/, ([^,]+)$/, " and $1")} ${deep.length > 1 ? "see a flop" : "are all-in"}`;
    const next = h("div.stackv");
    if (live.length > 2) {
      const all = h("div", h("button.btn", { type: "button", onclick: () => ctx.open("multi") }, "All multiway pots"));
      fill(next, h("p", "Three or more players see this flop. A small set of such pots is solved beforehand."), all);
      import("./multiway-lib.js").then((m) => m.multiIndex()).then((ix) => {
        const hits = state.stack === 100 ? ix.filter((x) => x.players === state.players && sameLine(state.line, x.line) !== null) : [];
        if (hits.length) fill(next, h("h3", "Solved flops for this line"), h("div.crowd", hits.map((x) => h("button.flop-btn", { type: "button", "aria-label": parse(x.board).map(pretty).join(" "), onclick: () => ctx.open("multi", { id: x.id }) }, h("span.baize", cardRow(parse(x.board))))), all),
          sameLine(state.line, hits[0].line) > 0.001 && h("p.soft.small", `Solved with slightly different raise sizes: pot ${num(hits[0].pot)} instead of ${num(pf.pot)}.`));
      }).catch(() => {});
    }
    else if (deep.length < 2) {
      fill(next, h("p.soft", "Working out equity"));
      equity({ a: pf.seats[live[0]].reach, b: pf.seats[live[1]].reach, board: "" }).then((r) => fill(next, h("h3", "Equity when the money goes in"), h("p.num", `${names[live[0]]} ${pct(r.equity, 1)}, ${names[live[1]]} ${pct(1 - r.equity, 1)}`)), () => fill(next, h("p.soft", "No equity to show: one of the ranges is empty.")));
    } else {
      const stacks = live.map((i) => pf.seats[i].stack);
      const lib = h("div.stackv");
      const solver = (board) => ctx.open("solver", { board, pot: pf.pot, stacks, ranges: live.map((i) => pf.seats[i].reach), line: state.line, conf: conf(), names: live.map((i) => names[i]), title: `${names[live[0]]} vs ${names[live[1]]}, ${kind}` });
      const any = h("button.btn.main", { type: "button", onclick: () => solver("") }, "Open in the custom solver");
      fill(next, lib,
        h("div.stackv", h("h3", "Any other board"), h("p.soft", deviceFlops() ? "Take these two ranges to a board of your choice and solve it here." : "Take these two ranges to a turn or river of your choice and solve it here."),
          any));
      libraryIndex().then((ix) => {
        // With the first seats folded a bigger table plays on as a smaller one.
        const as = (n) => (state.players < 6 ? null : seatedAt(state.line, state.players, n));
        const hits = state.stack === 100 ? ix.map((x) => [x, as(x.players) && sameLine(as(x.players), x.line)]).filter((x) => x[1] !== null) : [];
        any.classList.toggle("main", hits.length > 0);
        if (!hits.length) return fill(lib, h("h3", "Solved flops"), h("p.soft", "None is stored for this line yet. More are being solved."));
        fill(lib, h("h3", hits.length > 8 ? `${hits.length} solved flops for this line` : "Solved flops for this line"),
          h("div.flops.few", { class: hits.length > 8 ? "lots" : "" }, hits.map(([x]) => h("button.flop-btn", { type: "button", "aria-label": parse(x.board).map(pretty).join(" "), onclick: () => ctx.open("flops", { id: x.id }) }, h("span.baize", cardRow(parse(x.board)))))),
          hits[0][1] > 0.001 && h("p.soft.small", `Solved with slightly different raise sizes: pot ${num(hits[0][0].pot)} instead of ${num(pf.pot)}.`));
      }, () => fill(lib, h("p.soft", "The library could not be loaded.")));
    }
    const rival = facing(pf, seat);
    let eq = null;
    const grid = rangeGrid({ cells: (k) => ({ ...strengthCell(eq, k), weight: reach[k] / top < 0.02 ? 0 : reach[k] / (top < 0.25 ? top : 1), title: `${pct(reach[k])} in range${eq ? `, equity ${pct(eq.by[k])}` : ""}` }), label: `${names[seat]}'s range` });
    grid.classList.add("noted");
    const meaning = h("p.soft.small.readout.num");
    strengths(pf, seat, rival).then((x) => {
      if (!x) return;
      eq = x;
      grid.paint();
      fill(meaning, `The figure is equity in percent against ${rival.words}.`);
    });
    const loose = h("div");
    if (pf.known) guessed(state.line, conf()).then((l) => l.size && fill(loose, h("p.notice.rough", `The charts have no good answer for how ${[...l].map((i) => names[i]).join(" and ")} got here, so ${l.size > 1 ? "their ranges are" : "that range is"} a guess.`)), () => {});
    lay([h("div.wk-say.closing", h("h2", title), h("span.soft.num", `Pot ${num(pf.pot)}, ${kind}`)),
      !pf.known ? h("p.notice", "Part of this line was not trained, so these ranges are rough.") : null, tsolverPre() && h("p.notice.whose", FLOP_SAY), loose, owned(), lent && h("p.notice.lent", BORROWED),
      grid,
      h("div.lens.near", seg(live.map((i) => [i, `${names[i]}'s range`]), seat, (v) => set({ seat: v }), "Whose range"), h("span.soft.num", `${handsIn(reach).toFixed(0)} combos, ${pct(handsIn(reach) / 1326, 1)} of hands`)), meaning],
    h("div.stackv.wide", next));
  }

  const onKey = (e) => {
    if (e.target.closest?.("input,select,textarea,dialog") || e.metaKey || e.ctrlKey || e.altKey) return;
    if (bar.key(e)) return e.preventDefault();
    keys(e);
  };
  addEventListener("keydown", onKey);
  await render();
  return () => (says.stop(), removeEventListener("keydown", onKey));
}

/** The practice drill for the kind of decision at the end of a line, or null. */
function drillFor(line, s) {
  const names = SEATS[s.players];
  const { queue, last, raises } = readLine(line, s.players);
  if (s.players < 6 || queue[0] === undefined) return null;
  const hero = queue[0];
  const calls = line.filter((t) => t === "c").length;
  const acted = line.length >= s.players || line.some((t, i) => t !== "f" && (i + 2) % s.players === hero);
  const spot = raises === 0 ? (calls ? "vs_limp" : hero === 1 ? null : "rfi")
    : raises === 1 ? (acted ? null : calls ? "squeeze" : "vs_open")
    : acted && !calls ? { 2: "vs_3bet", 3: "vs_4bet" }[raises] : null;
  if (!spot || !gradedAt(line, s)) return null; // a drill without grades would teach nothing
  const spec = { name: `${spotName(line, s.players)}${s.players === 6 ? "" : `, ${s.players} seats`}${s.stack === 100 ? "" : `, ${s.stack} bb`}`, street: "preflop", hero: [names[hero]], spots: [spot], stacks: [s.stack], ...(s.players !== 6 && { seats: s.players }) };
  if (last !== null && spot !== "squeeze") spec.villain = [names[last]];
  return spec;
}
