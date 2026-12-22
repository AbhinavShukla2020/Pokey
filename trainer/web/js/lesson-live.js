// The live parts of the lessons. Every number shown here is asked of the engine at that moment, so
// it stays right when the strategy or the flop library changes. Nothing is typed in.
import { h, fill, bb, pct, sum } from "./util.js";
import { COMBOS, GROUPS, classFrom, className, deckWithout, name, names, parse, prettyAll, rank, read, suit, texture } from "./cards.js";
import { SEATS, actLabel, isAggro, preflopMix } from "./model.js";
import { preflop, equity } from "./engine.js";
import { libraryIndex, openFlop, Tree } from "./tree.js";
import { mixBars, mixFill, preflopCells, rangeGrid } from "./grid.js";
import { cardRow } from "./table.js";
import { evenSize, mdf } from "./theory.js";
import { figures, oddsTool, seg, semiTool, slider, versus } from "./tools.js";
import { spread } from "./hhparse.js";
import { TASTE } from "./lessons.js";

const token = (a) => (a.t === "r" ? (a.allin ? "a" : "r" + a.to) : a.t);
/** "f f R f R" to a real line: each R is the size the solver itself would use there. */
export async function lineOf(pattern, opt = {}) {
  const line = [];
  for (const t of pattern.split(" ").filter(Boolean)) {
    if (t !== "R") {
      line.push(t);
      continue;
    }
    const pf = await preflop([...line], opt);
    const a = !pf.over && (pf.acts.find((x) => x.t === "r" && !x.allin) || pf.acts.find((x) => x.t === "r"));
    if (!a) throw new Error("The solver has no raise here.");
    line.push(token(a));
  }
  return line;
}
const at = async (pattern) => preflop(await lineOf(pattern));

/** The two ranges that see a flop after this line. */
export async function flopRanges(pattern) {
  const pf = await at(pattern);
  const live = pf.seats.map((s, i) => (s.folded ? -1 : i)).filter((i) => i >= 0);
  if (!pf.over || live.length !== 2) throw new Error("That line does not leave two players.");
  return { pf, seats: live, names: live.map((i) => SEATS[pf.seats.length][i]), reach: live.map((i) => pf.seats[i].reach), pot: pf.pot, stacks: live.map((i) => pf.seats[i].stack) };
}

/** Runs an async drawing job, with words instead of a hole when it fails. */
function job(el, run) {
  let turn = 0;
  return async (...a) => {
    const me = ++turn;
    el.setAttribute("aria-busy", "true");
    try {
      const kids = await run(...a);
      if (me === turn) fill(el, kids);
    } catch (e) {
      if (me === turn) fill(el, h("p.soft", "This example could not be loaded. The rest of the lesson does not depend on it."));
      console.warn("lesson example:", e.message || e);
    }
    if (me === turn) el.removeAttribute("aria-busy");
  };
}

const handSay = (pf, k) => {
  const q = pf.grid[k];
  if (!q) return `${className(k)} does not get here.`;
  return `${className(k)}: ${pf.acts.map((a, i) => [actLabel(a).toLowerCase(), q[i]]).filter((x) => x[1] >= 0.005).sort((a, b) => b[1] - a[1]).map(([t, x]) => `${t} ${pct(x)}`).join(", ")}.`;
};
function chart(pf) {
  const say = h("p.soft", { "aria-live": "polite" }, "Tap a hand to see what the solver does with it.");
  return [mixBars(pf.acts, preflopMix(pf).mix), rangeGrid({ label: "What the solver does with each starting hand", cells: preflopCells(pf), onPick: (k) => fill(say, handSay(pf, k)) }), say];
}

/** Preflop charts to switch between: tabs [[label, pattern]]. */
export function charts({ tabs, intro }) {
  const out = h("div.stackv");
  const show = job(out, async (p) => {
    const pf = await at(p);
    if (!pf.known) throw new Error("rare line");
    return chart(pf);
  });
  show(tabs[0][1]);
  return h("div.stackv", intro && h("p", intro), tabs.length > 1 && seg(tabs.map(([t, p]) => [p, t]), tabs[0][1], show, "Situation"), out);
}

const FIRST = [["UTG", ""], ["HJ", "f"], ["CO", "f f"], ["BTN", "f f f"], ["SB", "f f f f"]];
/** How wide each seat plays when everyone before it has folded; pick one to see its chart. */
export function opens() {
  const out = h("div.stackv");
  const load = job(out, async () => {
    const all = await Promise.all(FIRST.map(([, p]) => at(p)));
    const rows = h("div.mix");
    const detail = h("div.stackv");
    const show = (i) => {
      [...rows.children].forEach((r, k) => (r.classList.toggle("chosen", k === i), r.setAttribute("aria-pressed", String(k === i))));
      fill(detail, chart(all[i]));
    };
    all.forEach((pf, i) => {
      const mix = preflopMix(pf).mix;
      const raise = sum(mix.filter((_, k) => isAggro(pf.acts[k])));
      rows.append(h("button.mixrow", { type: "button", onclick: () => show(i) }, h("span.mixname", FIRST[i][0]),
        h("span.mixbar.tall", { style: { background: `${mixFill(mix.map((x, k) => (pf.acts[k].t === "f" ? 0 : x)), pf.acts)}, var(--line)` } }), h("span.mixpct", pct(raise)), h("span.mixev", "raised")));
    });
    show(3);
    return [rows, detail];
  });
  load();
  return out;
}

/* ---------- ranges on a flop ---------- */

const shuffled = (n) => {
  const d = deckWithout([]);
  return Array.from({ length: n }, () => d.splice(Math.floor(Math.random() * d.length), 1)[0]);
};
const pairsOf = (reach, board) => {
  const w = spread(reach, board);
  const out = [];
  w.forEach((x, c) => x > 0.01 && out.push([c, x]));
  return out;
};
const boardChips = (boards, value, onPick, more) => {
  const el = h("div.wrap.boards", { role: "group", "aria-label": "Board" });
  const draw = (v) => fill(el, boards.map((b) => h("button.board-btn", { type: "button", "aria-pressed": String(b === v), "aria-label": prettyAll(parse(b)), onclick: () => (draw(b), onPick(b)) }, cardRow(parse(b), { small: true }))),
    more && h("button.btn.small", { type: "button", onclick: () => {
      const b = names(shuffled(3).sort((x, y) => y - x));
      boards = [...boards.slice(0, more), b];
      draw(b);
      onPick(b);
    } }, "Another flop"));
  draw(value);
  return el;
};

/** Overall equity and share of very strong hands for both ranges, flop by flop. */
export function advantage({ line, flops, intro }) {
  const out = h("div.stackv");
  const show = job(out, async (b) => {
    const r = await flopRanges(line);
    const board = parse(b);
    const l = r.reach.map((x) => pairsOf(x, board));
    const [x, y] = await Promise.all([equity({ a: l[0], b: l[1], board: b, combos: true }), equity({ a: l[1], b: l[0], board: b, combos: true })]);
    const strong = [x, y].map((e, i) => {
      const w = new Map(l[i]);
      return sum(e.combos.filter((c) => c[1] >= 0.8).map((c) => w.get(c[0]) || 0)) / sum(l[i].map((c) => c[1]));
    });
    const [oop, ip] = r.names;
    const lead = Math.abs(x.equity - 0.5) < 0.01 ? "Neither range is ahead overall" : `${x.equity > 0.5 ? oop : ip}'s range is ahead overall`;
    const nuts = Math.abs(strong[0] - strong[1]) < 0.01 ? "and both hold very strong hands about equally often" : `and ${strong[0] > strong[1] ? oop : ip} holds very strong hands more often`;
    return [versus(ip, y.equity, oop, 1 - y.equity), figures([[pct(strong[1], 1), `of ${ip}'s hands have 80% equity or more here`], [pct(strong[0], 1), `of ${oop}'s hands do`]]),
      h("p", `${cap(texture(board).join(", "))}. ${lead}, ${nuts}.`)];
  });
  show(flops[0]);
  return h("div.stackv", intro && h("p", intro), boardChips(flops, flops[0], show, flops.length), out, h("p.soft", "Equity is estimated from random turns and rivers, good to about one percent. On an ace-high board one good pair can already have 80%."));
}
const cap = (s) => s[0].toUpperCase() + s.slice(1);

/* ---------- a solved decision after the flop ---------- */

/** How each kind of hand plays at a node. */
function byGroup(v) {
  const rows = GROUPS.map((g) => ({ g, n: 0, f: v.acts.map(() => 0) }));
  for (const [c, x] of v.hands) {
    const w = v.reach[v.player][c];
    if (!w) continue;
    const r = rows[read(COMBOS[c], v.board).group];
    r.n += w;
    x.freq.forEach((f, i) => (r.f[i] += w * f));
  }
  const tot = sum(rows.map((r) => r.n)) || 1;
  return h("table.counts.kinds", h("thead", h("tr", h("th", "Hand"), h("th", "Of the range"), h("th", "What it does"))),
    h("tbody", rows.filter((r) => r.n / tot > 0.003).reverse().map((r) => {
      const f = r.f.map((x) => x / r.n);
      return h("tr", h("td", r.g), h("td", pct(r.n / tot)), h("td.bar-cell", h("i", { role: "img", "aria-label": v.acts.map((a, i) => `${actLabel(a, { pot: v.pot })} ${pct(f[i])}`).join(", "), style: { background: mixFill(f, v.acts) } })));
    })));
}

const CARD = {
  // A low card that changes little, a card above the flop, and one that brings the flush in.
  brick: (b, c) => (b.some((x) => rank(x) === rank(c)) ? 9 : 0) + (b.filter((x) => suit(x) === suit(c)).length >= 2 ? 6 : 0) + Math.max(0, rank(c) - Math.min(...b.map(rank))) + rank(c) / 13,
  over: (b, c) => (rank(c) > Math.max(...b.map(rank)) ? 0 : 9) + (b.filter((x) => suit(x) === suit(c)).length >= 2 ? 6 : 0) + rank(c) / 13,
  flush: (b, c) => (b.filter((x) => suit(x) === suit(c)).length >= 2 ? 0 : 9) + rank(c) / 13,
};

/** Follow words like ["x", "b.33", "c", "turn brick"] through a tree. Returns {steps, live}. */
async function follow(tree, path, onProgress, dry) {
  const steps = [];
  for (const w of path) {
    const card = w.match(/^(?:turn|river) (\w+)/);
    if (card) {
      const board = tree.board.concat(steps.filter((s) => typeof s === "string").map((s) => parse(s)[0]));
      const key = steps.join(".") + ".";
      const stored = [...tree.stored.keys()].filter((k) => k.startsWith(key) && /^[2-9TJQKA][cdhs]$/.test(k.slice(key.length))).map((k) => parse(k.slice(key.length))[0]);
      const from = stored.length ? stored : deckWithout(board);
      steps.push(name(from.map((c) => [CARD[card[1]](board, c), c]).sort((a, b) => a[0] - b[0])[0][1]));
      if (dry && !stored.length) return { steps, live: true };
      continue;
    }
    const v = await tree.node(steps, onProgress);
    let i = -1;
    if (w[0] === "b" || w[0] === "r") {
      const want = w.length > 1 ? +w.slice(1) : 0;
      v.acts.forEach((a, k) => {
        if (!isAggro(a) || (a.allin && v.acts.some((x) => isAggro(x) && !x.allin))) return;
        if (i < 0 || Math.abs(a.to / v.pot - want) < Math.abs(v.acts[i].to / v.pot - want)) i = k;
      });
    } else i = v.acts.findIndex((a) => a.t === w);
    if (i < 0) throw new Error("no such action: " + w);
    steps.push(i);
  }
  return { steps, live: dry && steps.length === 0 && !tree.stored.size };
}

const lineSay = (v, who, tree, steps) => {
  const out = [];
  let p = [];
  let street = tree.board.length - 2;
  const NAME = ["", "Flop", "Turn", "River"];
  for (const s of steps) {
    if (typeof s === "string") out.push(`${NAME[++street]} ${prettyAll(parse(s))}`);
    else {
      const n = tree.cache.get(p.join("."));
      if (n) out.push(`${who[n.player]} ${{ f: "folds", x: "checks", c: "calls" }[n.acts[s].t] || actLabel(n.acts[s], { pot: n.pot }).replace(/^Bet /, "bets ").replace(/^Raise /, "raises ").replace(/^All-in/, "goes all-in for")}`);
    }
    p = [...p, s];
  }
  return out.join(", ");
};

/**
 * A solver decision: `match` library lines in order of preference, `boards` a test that says which
 * flop suits the lesson best, `views` [[label, path]]. When no such flop has been solved, `instead`
 * ({line, board, views}) solves a turn from the preflop ranges, or `advantage` compares the ranges.
 */
export function solved({ match, best, views, instead, compare, intro, only, quiet }) {
  const taste = TASTE[best] || (() => 0);
  const say = h("p", intro);
  const el = h("div.stackv", intro && say);
  const body = h("div.stackv");
  el.append(body);
  const start = job(body, async () => {
    const all = await libraryIndex().catch(() => []);
    const id = match.find((m) => all.some((x) => x.match === m));
    if (id) {
      const list = all.filter((x) => x.match === id).map((x) => [taste(parse(x.board)), x]).sort((a, b) => b[0] - a[0]).map((x) => x[1]).slice(0, 8);
      return stage({ list, views, names: list[0].who.split(" vs "), seats: list[0].seats, title: `${list[0].who}, ${list[0].pot_type}`, only });
    }
    if (instead) {
      const r = await flopRanges(instead.line);
      const b = parse(instead.board);
      const tree = new Tree({ ranges: r.reach.map((x) => spread(x, b)), board: b, pot: r.pot, stacks: r.stacks });
      return [h("p.soft", `No flop for this lesson has been solved yet, so this starts on a turn as if the flop had been checked by both. The ranges are ${r.names.join("'s and ")}'s before the flop, which is close but not exact.`), stage({ tree, views: instead.views, who: r.names, title: r.names.join(" vs "), only })];
    }
    if (!instead) say.remove();
    if (quiet) return void (el.closest(".live") || el).remove();
    if (compare) return [h("p.soft", "No flop for this pot has been solved yet. Until then, here is how the two ranges compare, which is what drives the betting."), advantage(compare)];
    return h("p.soft", "No flop for this pot has been solved yet. This example appears once one has.");
  });
  start();
  return el;
}

/** What really continues against a bet, next to the textbook number for that size. */
function defence(v) {
  const before = v.pot - v.toCall - 2 * v.bets[v.player];
  // Against a raise the sum is different: the raiser risked more than the call.
  if (v.bets[v.player] > 0) return null;
  const goes = 1 - v.mix[v.acts.findIndex((a) => a.t === "f")];
  const m = mdf(before, v.toCall);
  return h("p", `The solver continues with ${pct(goes)} here. MDF for this size is ${pct(m)}${Math.abs(goes - m) < 0.02 ? ", about the same" : goes < m ? ", so it folds more than MDF" : ", so it folds less than MDF"}.`);
}

function stage({ list, tree, views, who, seats, title, only }) {
  let open = list?.[0];
  let view = views[0][1];
  const out = h("div.stackv");
  const say = seats ? seats.map((s) => SEATS[6][s]) : who;
  const show = job(out, async (go) => {
    const t = tree || (await openFlop(open.id));
    const progress = h("p.soft.num", { role: "status" }, "Starting the solver");
    const plan = await (t.stored.size || t.cache.size ? follow(t, view, null, true) : { live: true, steps: [] });
    if (plan.live && !go && !t.lessonSolved) {
      return [h("p", "This decision is worked out on your device. It takes a few seconds, longer on an older phone."), h("div", h("button.btn", { type: "button", onclick: () => show(true) }, "Solve it now"))];
    }
    if (plan.live) fill(out, progress);
    const tell = (p) => (progress.textContent = `Within ${pct(p.exploit, 1)} of the pot of perfect play, ${(p.ms / 1000).toFixed(0)} s`);
    const { steps } = await follow(t, view, tell);
    const v = await t.node(steps, tell);
    if (plan.live) t.lessonSolved = true;
    const line = lineSay(v, say, t, steps);
    return [h("div.spot-top", cardRow(v.board, { small: true }), h("div", h("b", `${say[v.player]} to act`), h("p.soft", `${title}. ${line ? line + ". " : ""}Pot ${bb(v.pot)} bb, ${bb(Math.min(...v.stacks))} bb behind.`))),
      mixBars(v.acts, v.mix, { pot: v.toCall ? undefined : v.pot }), only !== "mix" && byGroup(v), v.toCall > 0 && defence(v),
      h("p.soft", `Solved to within ${pct(v.exploit, 1)} of the pot, with ${v.acts.filter(isAggro).length} ${v.toCall ? "raise" : "bet"} size${v.acts.filter(isAggro).length === 1 ? "" : "s"} allowed.`)];
  });
  show();
  return h("div.stackv", list?.length > 1 && boardChips(list.map((x) => x.board), open.board, (b) => ((open = list.find((x) => x.board === b)), show())),
    views.length > 1 && seg(views.map(([t, p], i) => [i, t]), 0, (i) => ((view = views[i][1]), show()), "Moment"), out);
}

/* ---------- small sums ---------- */

/** Stack-to-pot ratio by kind of pot, read off the engine's own lines. */
export function sprs({ lines }) {
  const out = h("div");
  job(out, async () => {
    const all = await Promise.all(lines.map(([, l]) => flopRanges(l)));
    return h("table.counts", h("thead", h("tr", h("th", "Pot"), h("th", "Pot on the flop"), h("th", "Stack left"), h("th", "Ratio"))),
      h("tbody", all.map((r, i) => h("tr", h("td", lines[i][0]), h("td", bb(r.pot)), h("td", bb(Math.min(...r.stacks))), h("td", h("b", (Math.min(...r.stacks) / r.pot).toFixed(1)))))));
  })();
  return out;
}

/** One size that gets all the money in by the river. */
export function geometry() {
  let spr = 4;
  let n = 3;
  const out = h("div");
  const draw = () => {
    const f = evenSize(spr, n);
    let pot = 1;
    let left = spr;
    const parts = Array.from({ length: n }, () => {
      const b = Math.min(left, f * pot);
      left -= b;
      pot += 2 * b;
      return b;
    });
    fill(out, figures([[pct(f), `of the pot on ${n === 1 ? "the river" : `each of ${n} streets`} puts the whole stack in`]]), h("p.soft", `With a pot of 10 bb and ${bb(spr * 10)} bb behind: ${parts.map((x) => bb(Math.round(x * 100) / 10)).join(", then ")} bb.`));
  };
  draw();
  return h("div.stackv", slider({ label: "Stack behind", min: 1, max: 20, step: 0.5, value: spr, say: (v) => `${v} times the pot`, onInput: (v) => ((spr = v), draw()) }),
    seg([[3, "Three streets"], [2, "Two streets"], [1, "River only"]], n, (v) => ((n = v), draw()), "Streets left"), out);
}

/** How often a bet gets through several players. */
export function crowd() {
  let each = 50;
  let n = 2;
  const out = h("div");
  const draw = () => {
    const all = (each / 100) ** n;
    const most = all / (1 - all);
    fill(out, figures([[pct(all), n === 1 ? "of the time your bet wins the pot at once" : `of the time all ${n} fold`], [all > 0.999 ? "any size" : pct(most), "of the pot is the most you can bet with no equity and still break even"]]));
  };
  draw();
  return h("div.stackv", slider({ label: "Each player folds", min: 20, max: 80, value: each, say: (v) => v + "% of the time", onInput: (v) => ((each = v), draw()) }),
    seg([[1, "1 opponent"], [2, "2"], [3, "3"], [4, "4"]], n, (v) => ((n = v), draw()), "Opponents"), out, h("p.soft", "Assumes each player decides on their own."));
}

/** One river against opponents who stray from equilibrium, answered by the solver. */
export function opponents({ line, board, intro }) {
  const KINDS = {
    even: ["Solver", null, ["x"]], station: ["Station", { foe: 0, fold: -2 }, ["x"]], nit: ["Nit", { foe: 0, fold: 1.5, bet: -1 }, ["x"]], maniac: ["Maniac", { foe: 0, bet: 2, raise: 1.5, fold: -0.5 }, ["b.75"]],
  };
  const SAY = {
    station: "calls far more than the solver would", nit: "folds more and bets less than the solver would", maniac: "bets and raises far more than the solver would",
  };
  const trees = {};
  let kind = "station";
  const out = h("div.stackv", { "aria-live": "polite" });
  const share = (v, f) => {
    const s = [0, 0];
    for (const [c, x] of v.hands) {
      const w = v.reach[v.player][c];
      if (read(COMBOS[c], v.board).group > 1) continue;
      s[0] += w;
      s[1] += w * f(x.freq, v.acts);
    }
    return s[0] ? s[1] / s[0] : 0;
  };
  const show = job(out, async () => {
    const r = await flopRanges(line);
    const b = parse(board);
    const progress = h("p.soft.num", { role: "status" }, "Starting the solver");
    const [me, foe] = [r.names[1], r.names[0]];
    const path = KINDS[kind][2];
    const need = ["even", kind].filter((k) => !trees[k]);
    if (need.length) fill(out, progress);
    const nodes = [];
    for (const k of ["even", kind]) {
      const t = (trees[k] ??= new Tree({ ranges: r.reach.map((x) => spread(x, b)), board: b, pot: r.pot, stacks: r.stacks, ...(KINDS[k][1] && { lean: KINDS[k][1] }) }));
      const tell = (p) => (progress.textContent = p.lean ? "Now adjusting to this opponent" : `Solving the river, ${(p.ms / 1000).toFixed(0)} s`);
      const { steps } = await follow(t, path, tell);
      nodes.push(await t.node(steps, tell));
    }
    const [a, z] = nodes;
    const facing = a.toCall > 0;
    const act = (f, acts) => sum(f.filter((_, i) => (facing ? acts[i].t !== "f" : isAggro(acts[i]))));
    const weak = nodes.map((v) => share(v, act));
    return [h("div.spot-top", cardRow(b, { small: true }), h("div", h("b", `${me}, ${facing ? `facing a bet of ${bb(a.toCall)} bb` : "checked to"}`), h("p.soft", `Pot ${bb(a.pot)} bb. ${foe} ${SAY[kind]}.`))),
      h("h4", "Against the solver"), mixBars(a.acts, a.mix, { pot: facing ? undefined : a.pot }), h("h4", `Against this ${KINDS[kind][0].toLowerCase()}`), mixBars(z.acts, z.mix, { pot: facing ? undefined : z.pot }),
      h("p", `With ace high or worse, ${me} ${facing ? "continues" : "bets"} ${pct(weak[0])} of the time against the solver and ${pct(weak[1])} against this opponent.`)];
  });
  fill(out, h("p", "The solver works this out on your device. It takes a few seconds, longer on an older phone."), h("div", h("button.btn", { type: "button", onclick: () => show() }, "Solve it now")));
  let started = false;
  out.addEventListener("click", (e) => e.target.closest(".btn") && (started = true), { once: true });
  return h("div.stackv", intro && h("p", intro), seg(["station", "nit", "maniac"].map((k) => [k, KINDS[k][0]]), kind, (k) => ((kind = k), started && show()), "Opponent"), out,
    h("p.soft", "Both players hold their preflop ranges, as if the flop and turn had been checked. That is close, not exact. How far each opponent strays is our choice for the example, not a measurement of real players."));
}

export const LIVE = { charts, opens, advantage, solved, sprs, geometry, crowd, opponents, odds: (o) => oddsTool({ lesson: true, ...o }), semi: (o) => semiTool({ fixed: true, ...o }) };

/** A question whose answer is the solver's own: {options, good: [bool], why}. */
export async function liveQuestion({ line, hand }) {
  const pf = await at(line);
  const k = classFrom(hand);
  const q = pf.grid[k];
  // A hand that never gets here has no trained answer, so there is nothing to ask.
  if (!q || !pf.known || pf.seats[pf.seat].reach[k] < 0.05) throw new Error("rare line");
  const top = Math.max(...q);
  return { options: pf.acts.map((a) => actLabel(a)), good: q.map((x) => x >= top - 1e-6 || x >= 0.15), why: `The solver's play with ${handSay(pf, k)}` + (q.filter((x) => x >= 0.15).length > 1 ? " It mixes, so every choice it makes at least 15% of the time counts as right." : "") };
}
