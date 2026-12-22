// Preflop explorer: walk any action line and see what every seat does with every hand.
import { h, fill, bb, pct, clamp } from "./util.js";
import { className, classSize, parse, pretty } from "./cards.js";
import { actLabel, actSay, preflopDecision, preflopMix, SEATS } from "./model.js";
import { equity, preflop } from "./engine.js";
import { libraryIndex } from "./tree.js";
import { mixFill, rangeGrid } from "./grid.js";
import { cardRow, pokerTable } from "./table.js";
import { drillLink, handsIn, readLine, resolve, sameLine, seg, shade, strip, tiles, TOKEN, tutorLink } from "./study-kit.js";
import { icon } from "./app.js";
import { rangeText } from "./rangepicker.js";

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
const TABLES = [[6, "6-max"], [2, "Heads-up"]];
const tableName = (n) => TABLES.find(([k]) => k === n)[1];

const BET = ["", "open", "3-bet", "4-bet", "5-bet"];
export function spotName(line, n) {
  const { last, raises, queue } = readLine(line, n);
  const names = SEATS[n];
  const who = names[queue[0]];
  if (queue[0] === undefined) return "End of the preflop round";
  if (raises) return `${who} vs ${names[last]} ${BET[raises] || "raise"}`;
  return line.some((t) => t === "c") ? `${who} vs a limp` : n === 2 ? `${who} first in` : who === "BB" ? "BB" : `${who} first in`;
}

let state = { players: 6, stack: 100, line: ["f", "f", "f"], at: 3, k: null, seat: null, focus: null };

export async function show(el, opt, ctx) {
  if (opt.line || opt.players || opt.stack) {
    const players = SPOTS[opt.players] ? opt.players : 6;
    const line = [...(opt.line || [])];
    state = { players, stack: STACKS.reduce((a, b) => (Math.abs(b - (opt.stack || 100)) < Math.abs(a - (opt.stack || 100)) ? b : a)), line, at: line.length, k: opt.k ?? null, seat: null, focus: null };
  }
  let run = 0;
  let keys = () => {};
  const conf = () => ({ players: state.players, stack: state.stack });
  const set = (x) => {
    Object.assign(state, x);
    render();
  };
  const toLine = (line, more = {}) => set({ line, at: line.length, seat: null, focus: null, ...more });

  const spots = h("select", { "aria-label": "Popular spots" });
  const drawSpots = () => fill(spots, h("option", { value: "" }, "Popular spots"), SPOTS[state.players].map(([g, l]) => h("optgroup", { label: g }, l.map(([t, v]) => h("option", { value: v + " " }, t)))));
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
  const players = seg(TABLES, state.players, setTable, "Table size");
  const stacks = seg(STACKS.map((s) => [s, String(s)]), state.stack, setStack, "Stack in big blinds");
  // The same two choices in one menu, for a phone.
  const both = h("select.pf-both", { "aria-label": "Table size and stack" }, TABLES.map(([n, t]) => h("optgroup", { label: t }, STACKS.map((x) => h("option", { value: `${n} ${x}` }, `${t}, ${x} bb`)))));
  both.addEventListener("change", () => {
    const [n, x] = both.value.split(" ").map(Number);
    if (n !== state.players) {
      state.stack = x;
      setTable(n);
    } else setStack(x);
  });
  const top = h("div.study-bar", players, h("div.inline", stacks, h("span", "bb")), both, spots, h("button.btn.again", { type: "button", "aria-label": "Start over", title: "Start over", onclick: () => toLine([]) }, icon("M4.5 12a7.5 7.5 0 102.3-5.4L4.5 8.8M4.5 4.5v4.3h4.3")));
  const steps = h("div.wk-line");
  const felt = h("div.wk-felt.whole");
  const main = h("div.wk-main");
  const acts = h("div.wk-acts");
  const more = h("div.wk-more");
  fill(el, top, h("div.wk.pf", steps, felt, main, acts, more));
  const lay = (m, a, x) => (fill(main, m), fill(acts, a), fill(more, x));
  drawSpots();

  async function render() {
    const id = ++run;
    let pfs;
    try {
      pfs = await Promise.all(Array.from({ length: state.line.length + 1 }, (_, i) => preflop(state.line.slice(0, i), conf())));
    } catch (e) {
      if (id !== run) return;
      if (state.line.length) return toLine(state.line.slice(0, -1));
      throw e;
    }
    if (id !== run) return;
    const names = SEATS[state.players];
    const pick = (i, tok) => {
      if (state.line[i] === tok) return set({ at: i + 1, seat: null, focus: null });
      toLine([...state.line.slice(0, i), tok]);
    };
    const items = pfs.map((pf, i) => {
      if (pf.over) {
        const left = pf.seats.filter((s) => !s.folded).length;
        return { end: left < 2 ? "Hand over" : pf.seats.filter((s) => !s.folded && !s.allin).length < 2 ? "All-in" : "Flop", sub: `Pot ${bb(pf.pot)}`, now: state.at === i, onView: () => set({ at: i, seat: null, focus: null }) };
      }
      const tok = state.line[i];
      const chosen = tok === undefined ? -1 : pf.acts.findIndex((a) => TOKEN(a) === tok || ("cx".includes(tok[0]) && "cx".includes(a.t)) || (tok[0] === "r" && Math.abs(parseFloat(tok.slice(1)) - a.to) < 0.011));
      const did = pfs[i + 1]?.log[i]?.a;
      return {
        who: names[pf.seat], acts: pf.acts, share: chosen >= 0 && trained(pf) ? preflopMix(pf).mix[chosen] : undefined, chosen, now: state.at === i,
        custom: tok !== undefined && chosen < 0 && did ? (did.t === "c" ? "Limp" : actLabel(did)) : null,
        onView: () => set({ at: i, seat: null, focus: null }),
      };
    });
    const end = pfs[pfs.length - 1];
    if (!end.over) readLine(state.line, state.players).queue.slice(1).forEach((q) => items.push({
      wait: names[q], hint: `${end.toCall > 0 ? "Fold" : "Check"} to ${names[q]}`,
      onView: async () => {
        const line = [...state.line];
        for (let i = 0; i < 8; i++) {
          const pf = await preflop(line, conf());
          if (pf.over || pf.seat === q) break;
          line.push(pf.toCall > 0 ? "f" : "x");
        }
        // Everybody folding ends the hand, which is not what was asked for.
        const pf = await preflop(line, conf());
        toLine(pf.over ? line.slice(0, -1) : line);
      },
    }));
    fill(steps, strip(items, steps.firstChild?.scrollLeft ?? 0));
    players.set(state.players);
    stacks.set(state.stack);
    both.value = `${state.players} ${state.stack}`;
    const pf = pfs[Math.min(state.at, pfs.length - 1)];
    keys = (e) => {
      if (e.key === "Backspace" && state.line.length) toLine(state.line.slice(0, -1));
      else if (/^[1-9]$/.test(e.key) && !pf.over && pf.acts[+e.key - 1]) pick(state.at, TOKEN(pf.acts[+e.key - 1]));
      else return;
      e.preventDefault();
    };
    if (pf.over) finish(pf);
    else decision(pf, state.line.slice(0, state.at), (i) => pick(state.at, TOKEN(pf.acts[i])), pfs[state.at + 1] && TOKEN(pfs[state.at + 1].log[state.at].a));
  }

  /** The table as it stands, seen by the seat to act, who has no cards of their own here. */
  const seen = (pf, line, seat) => {
    const d = preflopDecision({ grid: [], ...pf, seat }, line, [0, 1]);
    return pokerTable({ ...d, hero: { seat, cards: [] } });
  };

  function decision(pf, line, follow, done) {
    const names = SEATS[state.players];
    const me = pf.seat;
    const ok = trained(pf);
    const total = ok ? preflopMix(pf) : null;
    const acted = [...new Set(pf.log.map((l) => l.seat))].filter((s) => s !== me && !pf.seats[s].folded);
    const seat = state.seat !== null && acted.includes(state.seat) ? state.seat : me;
    const reach = pf.seats[seat].reach;
    const top = Math.max(...reach);
    const scale = top > 0 && top < 0.25 ? 1 / top : 1;
    const cells = (k) => {
      const w = Math.min(1, reach[k] * scale);
      const q = seat === me ? pf.grid[k] : null;
      if (seat === me && !q) return null;
      const weight = w < 0.02 ? 0 : w;
      if (!q) return { fill: shade(0.75), weight, title: `${pct(reach[k])} in range` };
      const f = state.focus;
      if (f !== null && pf.acts[f]) {
        const only = q.map((x, i) => (i === f ? x : 0));
        return { fill: mixFill(only, pf.acts), weight, title: `${actLabel(pf.acts[f])} ${pct(q[f])}`, dim: q[f] < 0.005 };
      }
      return { fill: mixFill(q, pf.acts), weight, title: pf.acts.map((a, i) => `${actLabel(a)} ${pct(q[i])}`).join(", ") };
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
        h("div.wk-say", h("h3", hand ? `${names[me]} with ${className(k)}` : `${names[me]}, whole range`),
          hand && k === state.k ? h("button.btn.quiet.small", { type: "button", onclick: () => choose(null) }, "Whole range") : h("span.soft.num", total && !hand ? `${total.combos.toFixed(0)} combos, ${pct(total.combos / 1326)} of hands` : "")),
        tiles(pf.acts, hand ? q : total?.mix, { ev: q && pf.worth ? pf.worth.map((a) => a[k] / 100) : null, chosen: done === undefined ? -1 : pf.acts.findIndex((a) => TOKEN(a) === done), onPick: follow }),
        h("p.soft.small", !hand ? "Tap an action to follow it, or a hand to see how it is played."
          : !q ? "Not trained in this line." : w < 0.02 ? "This hand does not normally get here, so its strategy is a guess at best."
            : `${pct(w, w < 0.1 ? 1 : 0)} of it is in range.${pf.worth ? " EV in bb from here on, estimated by playing the hand out many times." : ""}`));
    };
    const ask = h("div.wrap.wk-links");
    const drawAsk = () => fill(ask, tutorLink(() => topic(pf, line, state.k ?? undefined), state.k === null ? "Ask the tutor" : `Ask about ${className(state.k)}`), drillLink(drillFor(line, state)));
    const choose = (k) => {
      state.k = k;
      grid.mark(k);
      drawPlay(k);
      drawAsk();
    };
    const grid = rangeGrid({
      cells, picked: state.k ?? undefined, label: `${names[seat]}'s hands`,
      onPick: (k) => choose(state.k === k ? null : k),
      onHover: (k) => drawPlay(k ?? state.k),
    });
    drawPlay(state.k);
    drawAsk();
    const only = h("select", { "aria-label": "Show one action only" }, h("option", { value: "" }, "All actions"), pf.acts.map((a, i) => h("option", { value: String(i) }, `Only ${actLabel(a).toLowerCase()}`)));
    only.value = state.focus === null ? "" : String(state.focus);
    only.addEventListener("change", () => {
      state.focus = only.value === "" ? null : +only.value;
      grid.paint();
    });
    const notes = [
      !ok && seat === me ? h("p.notice", "This rare line was not trained, so there is no strategy to show for it. You can still go on from here, or pick a more common size.") : null,
      !pf.known ? h("p.notice", "An earlier step in this line was not trained, so the ranges from here on are rough.") : null];
    lay([
      h("div.wk-say", h("h2", spotName(line, state.players)), h("span.soft.num", `Pot ${bb(pf.pot)}, ${pf.toCall > 0 ? bb(pf.toCall) + " to call" : "nothing to call"}`)),
      notes, grid,
      h("div.lens", acted.length ? seg([[me, `${names[me]}, to act`], ...acted.map((s) => [s, `${names[s]}'s range`])], seat, (v) => set({ seat: v, focus: null }), "Whose range") : null, seat === me && ok && only),
      scale > 1 ? h("p.soft.small", `${names[seat]} almost never gets here, so the bars are drawn ${Math.round(scale)} times taller.`) : null],
    [play, ask],
    [seat !== me && h("div.stackv", h("h3", `${names[seat]}'s range so far`),
      h("p.soft.num", `${handsIn(reach).toFixed(0)} combos, ${pct(handsIn(reach) / 1326, 1)} of all hands.`),
      h("p.range-text", rangeText(reach) || "Nothing left.")), other(pf, line)]);
  }

  /** Limping where the solver never does, and raise sizes of one's own. */
  function other(pf, line) {
    const limp = !pf.acts.some((a) => a.t === "c" || a.t === "x");
    const raise = pf.acts.some((a) => a.t === "r");
    if (!limp && !raise) return null;
    const input = h("input", { type: "number", inputmode: "decimal", step: "0.5", min: pf.minTo, max: pf.maxTo, placeholder: bb(pf.minTo), "aria-label": "Raise to, in big blinds" });
    const send = (e) => {
      e.preventDefault();
      const v = parseFloat(input.value);
      if (!(v > 0)) return input.focus();
      const to = clamp(v, pf.minTo, pf.maxTo);
      toLine([...line, to >= pf.maxTo - 0.001 ? "a" : "r" + Math.round(to * 100) / 100]);
    };
    return h("details.other", h("summary", raise ? "Use another raise size" : "Limp instead"),
      h("form.wrap", { onsubmit: send }, raise && [h("span", "Raise to"), input, h("span", "bb"), h("button.btn.small", { type: "submit" }, "Use")],
        limp && h("button.btn.small", { type: "button", onclick: () => toLine([...line, "c"]) }, "Limp")),
      h("p.soft.small", `From ${bb(pf.minTo)} to ${bb(pf.maxTo)}. Later seats read it as the closest size the solver was trained on.`));
  }

  function topic(pf, line, k) {
    const names = SEATS[state.players];
    const title = `${spotName(line, state.players)}, ${state.players === 2 ? "heads-up" : "6-max"}, ${state.stack} bb`;
    const facts = [`No-limit hold'em cash, ${state.players === 2 ? "heads-up" : "6-max"}, ${state.stack} bb stacks, preflop.`,
      pf.log.length ? "Action so far: " + pf.log.map((l) => actSay(names[l.seat], l.a)).join(", ") + "." : "No action yet.",
      `${names[pf.seat]} to act. Pot ${bb(pf.pot)} bb, ${bb(pf.toCall)} bb to call.`];
    if (trained(pf)) {
      const m = preflopMix(pf);
      facts.push(`Solver, whole range (${m.combos.toFixed(0)} combos): ` + pf.acts.map((a, i) => `${actLabel(a)} ${pct(m.mix[i], 1)}`).join(", ") + ".");
      pf.acts.forEach((a, i) => {
        const r = rangeText(pf.grid.map((q, c) => (q && q[i] >= 0.6 && pf.seats[pf.seat].reach[c] > 0.05 ? 1 : 0)));
        if (r && a.t !== "f") facts.push(`Hands that ${actLabel(a).toLowerCase()} at least 60% of the time: ${r}.`);
      });
    } else facts.push("This rare line was not trained; the solver has no strategy for it.");
    pf.seats.forEach((s, i) => i !== pf.seat && !s.folded && pf.log.some((l) => l.seat === i) && facts.push(`${names[i]}'s range so far: ${pct(handsIn(s.reach) / 1326, 1)} of hands: ${rangeText(s.reach.map((x) => (x > 0.3 ? 1 : 0)))}.`));
    if (k !== undefined && pf.grid[k]) facts.push(`The hand in question is ${className(k)}: ` + pf.acts.map((a, i) => `${actLabel(a)} ${pct(pf.grid[k][i])}`).join(", ") + ".");
    facts.push("Preflop frequencies come from self-play training; small differences are noise.");
    return { kind: "topic", place: { line, stack: state.stack, players: state.players }, title: k === undefined ? title : `${className(k)}: ${title}`, facts, opener: k === undefined ? "What is the idea behind this range?" : `Why is ${className(k)} played this way here?` };
  }

  function finish(pf) {
    const names = SEATS[state.players];
    const live = pf.seats.map((s, i) => i).filter((i) => !pf.seats[i].folded);
    const seatNow = live.includes(state.seat) ? state.seat : live[0];
    fill(felt, seen(pf, state.line, seatNow));
    if (live.length < 2) return lay(h("div.stackv.wk-end", h("h2", `Everyone folds, ${names[live[0]]} wins the pot`), h("p.soft", "Tap any step above to change it, or start over."), h("div.wrap", h("button.btn", { type: "button", onclick: () => toLine(state.line.slice(0, -1)) }, "Back one step"))));
    const deep = live.filter((i) => pf.seats[i].stack > 0.01);
    const seat = seatNow;
    const reach = pf.seats[seat].reach;
    const top = Math.max(...reach);
    const { raises } = readLine(state.line, state.players);
    const kind = ["limped pot", "raised pot", "3-bet pot", "4-bet pot"][raises] || "5-bet pot";
    const title = `${live.map((i) => names[i]).join(" and ")} ${deep.length > 1 ? "see a flop" : "are all-in"}`;
    const next = h("div.stackv");
    if (live.length > 2) fill(next, h("p", "Three or more players see this flop. Solved flops and the custom solver cover two players so far."));
    else if (deep.length < 2) {
      fill(next, h("p.soft", "Working out equity"));
      equity({ a: pf.seats[live[0]].reach, b: pf.seats[live[1]].reach, board: "" }).then((r) => fill(next, h("h3", "Equity when the money goes in"), h("p.num", `${names[live[0]]} ${pct(r.equity, 1)}, ${names[live[1]]} ${pct(1 - r.equity, 1)}`)), () => fill(next, h("p.soft", "No equity to show: one of the ranges is empty.")));
    } else {
      const stacks = live.map((i) => pf.seats[i].stack);
      const lib = h("div.stackv");
      fill(next, lib,
        h("div.stackv", h("h3", "Any other board"), h("p.soft", "Take these two ranges to a board of your choice and solve it here."),
          h("button.btn.main", { type: "button", onclick: () => ctx.open("solver", { pot: pf.pot, stacks, ranges: live.map((i) => pf.seats[i].reach), names: live.map((i) => names[i]), title: `${names[live[0]]} vs ${names[live[1]]}, ${kind}` }) }, "Open in the custom solver")));
      libraryIndex().then((ix) => {
        const hits = state.players === 6 && state.stack === 100 ? ix.map((x) => [x, sameLine(state.line, x.line)]).filter((x) => x[1] !== null) : [];
        if (!hits.length) return fill(lib, h("h3", "Solved flops"), h("p.soft", "No solved flop follows this line yet. The library covers common 6-max lines at 100 bb."));
        fill(lib, h("h3", "Solved flops for this line"),
          h("div.flops.few", hits.map(([x]) => h("button.flop-btn", { type: "button", "aria-label": parse(x.board).map(pretty).join(" "), onclick: () => ctx.open("flops", { id: x.id }) }, h("span.baize", cardRow(parse(x.board)))))),
          hits[0][1] > 0.001 && h("p.soft.small", `Solved with slightly different raise sizes: pot ${bb(hits[0][0].pot)} instead of ${bb(pf.pot)}.`));
      }, () => fill(lib, h("p.soft", "The library could not be loaded.")));
    }
    lay([h("div.wk-say", h("h2", title), h("span.soft.num", `Pot ${bb(pf.pot)}, ${kind}`)),
      !pf.known ? h("p.notice", "Part of this line was not trained, so these ranges are rough.") : null,
      rangeGrid({ cells: (k) => ({ fill: shade(0.75), weight: reach[k] / top < 0.02 ? 0 : reach[k] / (top < 0.25 ? top : 1), title: `${pct(reach[k])} in range` }), label: `${names[seat]}'s range` }),
      h("div.lens", seg(live.map((i) => [i, `${names[i]}'s range`]), seat, (v) => set({ seat: v }), "Whose range"), h("span.soft.num", `${handsIn(reach).toFixed(0)} combos, ${pct(handsIn(reach) / 1326, 1)} of hands`))],
    h("div.stackv.wide", next));
  }

  const onKey = (e) => {
    if (e.target.closest?.("input,select,textarea,dialog") || e.metaKey || e.ctrlKey || e.altKey) return;
    keys(e);
  };
  addEventListener("keydown", onKey);
  await render();
  return () => removeEventListener("keydown", onKey);
}

/** Whether the solver has a real answer here: a strategy that is not blank nor untouched. */
function trained(pf) {
  let known = 0;
  let flat = 0;
  pf.grid.forEach((q, k) => {
    if (!q || pf.seats[pf.seat].reach[k] < 1e-3) return;
    known++;
    if (Math.max(...q) - Math.min(...q) < 0.005) flat++;
  });
  return known > 0 && flat < known * 0.6;
}

/** The practice drill for the kind of decision at the end of a line, or null. */
function drillFor(line, s) {
  const names = SEATS[s.players];
  const { queue, last, raises } = readLine(line, s.players);
  if (s.players !== 6 || queue[0] === undefined) return null;
  const hero = queue[0];
  const calls = line.filter((t) => t === "c").length;
  const acted = line.length >= 6 || line.some((t, i) => t !== "f" && [2, 3, 4, 5, 0, 1][i] === hero);
  const spot = raises === 0 ? (calls ? "vs_limp" : hero === 1 ? null : "rfi")
    : raises === 1 ? (acted ? null : calls ? "squeeze" : "vs_open")
    : acted && !calls ? { 2: "vs_3bet", 3: "vs_4bet" }[raises] : null;
  if (!spot) return null;
  const spec = { name: `${spotName(line, 6)}${s.stack === 100 ? "" : `, ${s.stack} bb`}`, street: "preflop", hero: [names[hero]], spots: [spot], stacks: [s.stack] };
  if (last !== null && spot !== "squeeze") spec.villain = [names[last]];
  return spec;
}
