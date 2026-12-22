// The preflop part of the action strip, shared by the preflop charts and the explorer after the flop.
import { bb } from "./util.js";
import { actLabel, preflopMix, SEATS } from "./model.js";
import { preflop } from "./engine.js";
import { TOKEN, readLine } from "./study-kit.js";

/** The state before every step of a line, and after the last one. */
export const states = (line, conf) => Promise.all(Array.from({ length: line.length + 1 }, (_, i) => preflop(line.slice(0, i), conf)));

/** Whether the solver has a real answer here: a strategy that is not blank nor untouched. */
export function trained(pf) {
  let known = 0;
  let flat = 0;
  pf.grid.forEach((q, k) => {
    if (!q || pf.seats[pf.seat].reach[k] < 1e-3) return;
    known++;
    if (Math.max(...q) - Math.min(...q) < 0.005) flat++;
  });
  return known > 0 && flat < known * 0.6;
}

/** Strip items for a line. on: {at: the step looked at, view(i), pick(i, token), wait(seat)}; no `wait`, no seats to come and no end. */
export function columns(pfs, line, players, on) {
  const names = SEATS[players];
  const items = pfs.slice(0, on.wait ? undefined : -1).map((pf, i) => {
    const now = on.at === i;
    if (pf.over) {
      const left = pf.seats.filter((s) => !s.folded);
      return { end: left.length < 2 ? "Hand over" : left.filter((s) => !s.allin).length < 2 ? "All-in" : "Flop", sub: `Pot ${bb(pf.pot)}`, now, onView: () => on.view(i) };
    }
    const tok = line[i];
    const chosen = tok === undefined ? -1 : pf.acts.findIndex((a) => TOKEN(a) === tok || ("cx".includes(tok[0]) && "cx".includes(a.t)) || (tok[0] === "r" && Math.abs(parseFloat(tok.slice(1)) - a.to) < 0.011));
    const did = pfs[i + 1]?.log[i]?.a;
    return {
      who: names[pf.seat], stack: bb(pf.seats[pf.seat].stack), acts: pf.acts, freq: trained(pf) ? preflopMix(pf).mix : null, chosen, now,
      custom: tok !== undefined && chosen < 0 && did ? (did.t === "c" ? "Limp" : actLabel(did)) : null,
      onView: () => on.view(i), onPick: (a) => on.pick(i, TOKEN(pf.acts[a])),
    };
  });
  const end = pfs[pfs.length - 1];
  if (on.wait && !end.over) readLine(line, players).queue.slice(1).forEach((q) => items.push({ wait: names[q], stack: bb(end.seats[q].stack), hint: `${end.toCall > 0 ? "Fold" : "Check"} to ${names[q]}`, onView: () => on.wait(q) }));
  return items;
}

/** What came before a flop, as columns that lead back to the preflop charts. */
export async function before(line, conf, open) {
  const pfs = await states(line, conf);
  const go = (l, at) => open("preflop", { line: l, at, ...conf });
  return columns(pfs, line, conf.players, { at: -1, view: (i) => go(line, i), pick: (i, tok) => (line[i] === tok ? go(line, i + 1) : go([...line.slice(0, i), tok], i + 1)) });
}
