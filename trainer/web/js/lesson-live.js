// The live parts of the lessons. Every number shown here is asked of the engine at that moment, so
// it stays right when the strategy or the flop library changes. Nothing is typed in.
import { h, fill, bb, pct, sum, pick, signed } from "./util.js";
import { CLASS, COMBOS, GROUPS, RANKS, classFrom, classSize, className, combo, deckWithout, groupName, name, names, parse, pretty, prettyAll, rank, read, suit, texture } from "./cards.js";
import { SEATS, actColor, actLabel, isAggro, order, preflopDecision, preflopMix, seatsOf } from "./model.js";
import { preflop, equity } from "./engine.js";
import { libraryIndex, openFlop, Tree } from "./tree.js";
import { mixBars, mixFill, preflopCells, rangeGrid } from "./grid.js";
import { card, cardRow, pokerTable, tableTop } from "./table.js";
import { icon } from "./app.js";
import { evenSize, mdf } from "./theory.js";
import { countOuts, runouts } from "./quickfire-games.js";
import { figures, oddsTool, parts, seg, semiTool, slider, versus } from "./tools.js";
import { spread } from "./hhparse.js";
import { askKind, lessonNode } from "./lesson-spots.js";
import { TASKS } from "./lesson-tasks.js";
import { TASTE } from "./lessons.js";
import { MULTI_LIVE, multiQuestion } from "./multiway-live.js";
import { LATE_LIVE } from "./late-live.js";
import { mixSaid, saidShare, turnedSay } from "./close-opens.js";

const token = (a) => (a.t === "r" ? (a.allin ? "a" : "r" + a.to) : a.t);
/** "f f R f R" to a real line: each R is the size the solver itself would use there, L its larger one, near what live tables open to. */
export async function lineOf(pattern, opt = {}) {
  const line = [];
  for (const t of pattern.split(" ").filter(Boolean)) {
    if (t !== "R" && t !== "L") {
      line.push(t);
      continue;
    }
    const pf = await preflop([...line], { ...opt, ...(t === "L" && { big: true }) });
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
  if (q.words) return `${className(k)}: ${mixSaid(pf.acts.map((a) => actLabel(a).toLowerCase()), q)}. ${turnedSay(pf.measured?.[k])}`;
  return `${className(k)}: ${pf.acts.map((a, i) => [actLabel(a).toLowerCase(), q[i]]).filter((x) => x[1] >= 0.005).sort((a, b) => b[1] - a[1]).map(([t, x]) => `${t} (${pct(x)})`).join(", ")}.`;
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
    } , "aria-label": "Another flop", title: "Another flop" }, icon("M4 7h3.5c5 0 5 10 10 10H20M17 14l3 3-3 3M4 17h3.5c1.6 0 2.7-1 3.6-2.4M14 8.6C15 7.6 16 7 17.5 7H20M17 4l3 3-3 3")));
  draw(value);
  return el;
};

/** Both ranges sorted from best hand to worst: the higher line is ahead at that depth. sides: [[name, equity answer, [combo, weight]...]] */
function curves(sides) {
  const N = 48;
  const lines = sides.map(([, e, l]) => {
    const w = new Map(l);
    const all = e.combos.map(([c, x]) => [x, w.get(c) || 0]).sort((a, b) => b[0] - a[0]);
    const tot = sum(all.map((x) => x[1]));
    const out = [];
    let i = 0;
    let seen = 0;
    for (let k = 0; k <= N; k++) {
      while (i < all.length - 1 && seen + all[i][1] < (k / N) * tot) seen += all[i++][1];
      out.push(all[i][0]);
    }
    return out;
  });
  // Each name stands where the lines are furthest apart, on its own side of them.
  let at = 8;
  for (let k = 8; k <= N - 14; k++) if (Math.abs(lines[0][k] - lines[1][k]) > Math.abs(lines[0][at] - lines[1][at])) at = k;
  const W = 480;
  const H = 210;
  const d = (l) => "M" + l.map((y, k) => `${((k / N) * W).toFixed(1)} ${(H - y * H).toFixed(1)}`).join("L");
  const label = (i) => {
    const up = lines[i][at] >= lines[1 - i][at] && (lines[i][at] > lines[1 - i][at] || i === 0);
    return h("b", { class: "k" + i, style: { left: (at / N) * 100 + "%", top: (1 - lines[i][at]) * 100 + "%", translate: up ? "8px -120%" : "-108% 25%" } }, sides[i][0]);
  };
  return h("figure.pc-curve", h("div", { role: "img", "aria-label": `Equity of each hand, best to worst. A quarter of the way down: ${sides.map(([n], i) => `${n} ${pct(lines[i][N / 4])}`).join(", ")}. Halfway: ${sides.map(([n], i) => `${n} ${pct(lines[i][N / 2])}`).join(", ")}.` },
    svg("svg", { viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: "none" }, svg("path", { d: `M0 ${H / 2}H${W}`, class: "mid" }), svg("path", { d: d(lines[1]), class: "k1" }), svg("path", { d: d(lines[0]), class: "k0" })), label(0), label(1), h("small.y1", "100% equity"), h("small.y2", "50%")),
    h("figcaption", h("span", "Best hands"), h("span", "Worst hands")));
}

/** Overall equity and share of very strong hands for both ranges, flop by flop. */
/** `part` shows one half of the question: "avg" the whole ranges, "top" only the best hands. */
export function advantage({ line, flops, intro, part }) {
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
    if (part === "top") {
      const top = Math.max(...strong, 0.1);
      return [h("div.pc-figs", [1, 0].map((i) => h("div.pc-top", h("b", r.names[i]), h("span.pc-track", h("i", { style: { width: pct(strong[i] / top, 1) } })), h("strong.num", pct(strong[i], 1))))), h("p.pc-say", `of each range has 80% equity or more here. ${Math.abs(strong[0] - strong[1]) < 0.01 ? "Both hold very strong hands about equally often." : `${strong[0] > strong[1] ? oop : ip} holds more of them.`}`)];
    }
    if (part === "avg") return [curves([[ip, y, l[1]], [oop, x, l[0]]]), versus(ip, y.equity, oop, 1 - y.equity), h("p.pc-say", `${cap(texture(board).join(", "))}. ${lead}.`)];
    return [curves([[ip, y, l[1]], [oop, x, l[0]]]), versus(ip, y.equity, oop, 1 - y.equity), figures([[pct(strong[1], 1), `of ${ip}'s hands have 80% equity or more here`], [pct(strong[0], 1), `of ${oop}'s hands do`]]),
      h("p", `${cap(texture(board).join(", "))}. ${lead}, ${nuts}.`)];
  });
  show(flops[0]);
  return h("div.stackv", intro && h("p", intro), boardChips(flops, flops[0], show, flops.length), out, h("p.soft", "Equity is estimated from random turns and rivers, good to about one percent. On an ace-high board one good pair can already have 80%."));
}
const cap = (s) => s[0].toUpperCase() + s.slice(1);

/* ---------- a solved decision after the flop ---------- */

/** How each kind of hand plays at a node. */
function byGroup(v) {
  const rows = GROUPS.map((_, g) => ({ g: groupName(g, v.board), n: 0, f: v.acts.map(() => 0) }));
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
      return stage({ list, views, names: list[0].who.split(" vs "), seats: list[0].seats.map((s) => seatsOf(list[0])[s]), title: `${list[0].who}, ${list[0].pot_type}`, only });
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
  const say = seats || who;
  const show = job(out, async (go) => {
    const t = tree || (await openFlop(open.id));
    const progress = h("p.soft.num", { role: "status" }, "Starting the solver");
    const plan = await (t.stored.size || t.cache.size ? follow(t, view, null, true) : { live: true, steps: [] });
    if (plan.live && !go && !t.lessonSolved) {
      return [h("p", "This decision is worked out on your device. It takes a few seconds, longer on an older phone."), h("div", h("button.btn", { type: "button", onclick: () => show(true) }, "Solve it now"))];
    }
    if (plan.live) fill(out, progress);
    const tell = (p) => (progress.textContent = `Solving, ${(p.ms / 1000).toFixed(0)} s. Still off by ${pct(p.exploit, 1)} of the pot.`);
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

/** Stack-to-pot ratio by kind of pot, read off the engine's own lines and drawn to scale. */
export function sprs({ lines }) {
  const out = h("div");
  job(out, async () => {
    const all = await Promise.all(lines.map(([, l]) => flopRanges(l)));
    const top = Math.max(...all.map((r) => r.pot + Math.min(...r.stacks)));
    return h("div.stackv.wide", all.map((r, i) => {
      const left = Math.min(...r.stacks);
      return h("div.pc-spr", h("b", `${lines[i][0]} pot`), h("strong.num", (left / r.pot).toFixed(1)),
        h("div", { style: { width: pct((r.pot + left) / top) } }, parts([[r.pot, "pk", bb(r.pot)], [left, "rest", `${bb(left)} behind`]])));
    }), h("p.soft", "The big number is the stack divided by the pot on the flop. Bars are to scale, in big blinds."));
  })();
  return out;
}

/** One size that gets all the money in by the river. */
export function geometry({ spr = 4 } = {}) {
  let n = 3;
  const out = h("div");
  const draw = () => {
    const f = evenSize(spr, n);
    let pot = 1;
    let left = spr;
    const streets = Array.from({ length: n }, () => {
      const b = Math.min(left, f * pot);
      const was = pot;
      left -= b;
      pot += 2 * b;
      return [was, b];
    });
    fill(out, figures([[pct(f), `of the pot on ${n === 1 ? "the river" : `each of ${n} streets`} puts the whole stack in`]]),
      h("div.pc-grow", streets.map(([was, b], i) => h("div", h("span", ["Flop", "Turn", "River"][3 - n + i]), h("span.pc-track", h("span.pc-bar", { style: { width: pct((was + 2 * b) / pot, 1) }, role: "img", "aria-label": `Pot ${bb(Math.round(was * 100) / 10)}, bet ${bb(Math.round(b * 100) / 10)}` }, h("i.pk", { style: { "flex-grow": was } }), h("i.mine", { style: { "flex-grow": 2 * b } })))
        , h("b.num", `${bb(Math.round(b * 100) / 10)} into ${bb(Math.round(was * 100) / 10)}`)))),
      h("p.soft", `Starts with a pot of 10 bb and ${bb(spr * 10)} bb behind. The second part of each bar is the bet and the call.`));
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
    fill(out, h("div.pc-chain", Array.from({ length: n }, (_, i) => h("div", h("span", `After ${i + 1}`), h("span.pc-track", h("i", { style: { width: pct((each / 100) ** (i + 1), 1) } })), h("b.num", pct((each / 100) ** (i + 1)))))),
      figures([[pct(all), n === 1 ? "of the time your bet wins the pot at once" : `of the time all ${n} fold`], [all > 0.999 ? "any size" : pct(most), "of the pot is the most you can bet with no equity and still break even"]]));
  };
  draw();
  return h("div.stackv", slider({ label: "Each player folds", min: 20, max: 80, value: each, say: (v) => v + "% of the time", onInput: (v) => ((each = v), draw()) }),
    h("div.pc-q", h("span", "Opponents"), seg([[1, "1"], [2, "2"], [3, "3"], [4, "4"]], n, (v) => ((n = v), draw()), "Opponents")), out, h("p.soft", "Assumes each player decides on their own."));
}

/** Defending as a group: what each player owes when they share the job evenly. */
export function shared() {
  const v = { bet: 50, n: 2 };
  const out = h("div.pc-figs");
  const draw = () => {
    const need = mdf(100, v.bet);
    const each = 1 - (1 - need) ** (1 / v.n);
    fill(out, h("div.pc-fig", h("div", h("b.num", pct(each)), h("span", v.n === 1 ? "of the time you have to continue on your own" : `of the time each of the ${v.n} has to continue. Together that is still ${pct(need)}.`)),
      parts([[each, "mine", `continue ${pct(each)}`], [1 - each, "rest", `fold ${pct(1 - each)}`]])));
  };
  draw();
  return h("div.stackv", slider({ label: "The bet", min: 25, max: 150, step: 5, value: v.bet, say: (x) => `${x}% of the pot`, onInput: (x) => ((v.bet = x), draw()) }), h("div.pc-q", h("span", "Players facing it"), seg([[1, "1"], [2, "2"], [3, "3"], [4, "4"]], v.n, (x) => ((v.n = x), draw()), "Players facing the bet")), out,
    h("p.soft", "MDF, shared evenly, if each decides on their own. In a real hand the last to act can defend more than the first."));
}

/** Which way to move away from the balanced answer. moves: [[what, -2..2, words]]. */
export function dials({ moves }) {
  return h("div.pc-dials", moves.map(([what, to, words]) => h("div", h("b", what), h("span.pc-dial", { "aria-hidden": "true" }, h("i.zero"), h("i.arm", { style: { left: `${50 + Math.min(0, to) * 22}%`, width: `${Math.abs(to) * 22}%` } }), h("i.knob", { style: { left: `${50 + to * 22}%` } })), h("span", words))),
    h("p.soft", "The middle mark is the balanced answer. Left is less, right is more. A direction, not a measured amount."));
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

/* ---------- pictures ---------- */

function svg(tag, attrs, ...kids) {
  const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  el.append(...kids);
  return el;
}
/** Two suited or offsuit cards for a hand class such as "A7o". */
export function cardsOf(hand, dead = []) {
  const k = classFrom(hand);
  const all = COMBOS.filter(([a, b], c) => CLASS[c] === k && !dead.includes(a) && !dead.includes(b));
  return [...all[Math.floor(all.length / 2)]].sort((a, b) => b - a);
}
const ORD = ["1st", "2nd", "3rd", "4th", "5th", "6th"];

/** Six seats: tap one to see who still acts behind it, before the flop and after it. */
export function seats({ start = 2, after = false }) {
  let me = start;
  let late = after;
  const felt = h("div.felt.pc-seats");
  const say = h("p.pc-say", { "aria-live": "polite" });
  const PLACE = { 2: [27, 17], 3: [73, 17], 4: [88, 50], 5: [73, 83], 0: [27, 83], 1: [12, 50] };
  const draw = () => {
    const turn = late ? [0, 1, 2, 3, 4, 5] : order(6);
    const at = turn.indexOf(me);
    const behind = turn.slice(at + 1);
    const keep = document.activeElement?.closest?.(".pc-seat") && felt.contains(document.activeElement);
    fill(felt, tableTop(), Object.entries(PLACE).map(([s, [x, y]]) => {
      s = +s;
      return h("button.pc-seat", { type: "button", "aria-pressed": String(s === me), class: s === me ? "me" : behind.includes(s) ? "behind" : "", style: { left: x + "%", top: y + "%" }, onclick: () => ((me = s), draw()) },
        h("b", SEATS[6][s]), h("small", `acts ${ORD[turn.indexOf(s)]}`));
    }), h("p.pc-mid", h("b.num", behind.length), h("span", behind.length === 1 ? "player acts after you" : "players act after you")));
    if (keep) felt.querySelector(".me").focus();
    const list = behind.map((s) => SEATS[6][s]);
    const names = list.length > 1 ? `${list.slice(0, -1).join(", ")} and ${list.at(-1)}` : list[0];
    fill(say, h("b", SEATS[6][me]), behind.length ? `: ${names} still ${behind.length === 1 ? "acts" : "act"} after you${late ? " on every street." : " before the flop."}` : late ? " acts last on every street. That is the best seat." : " acts last before the flop, but near the front after it.");
  };
  draw();
  return h("div.stackv.fill", seg([[false, "Before the flop"], [true, "After the flop"]], late, (v) => ((late = v), draw()), "Street"), felt, say);
}

/** Action tiles that show the solver's percentages once one is picked. */
export function actTiles(acts, freq, onPick, good = (i) => freq[i] >= 0.15 || freq[i] >= Math.max(...freq) - 1e-6) {
  let done = false;
  const el = h("div.acts", { role: "group", "aria-label": "Your choice" }, acts.map((a, i) => h("button.act", { type: "button", style: { "--c": actColor(a, acts) }, onclick: () => {
    if (done) return;
    done = true;
    [...el.children].forEach((b, k) => {
      b.append(h("small.land", saidShare(freq, k)));
      b.setAttribute("aria-disabled", "true");
      if (!good(k)) b.classList.add("rest");
      if (k === i) b.classList.add("mine");
    });
    onPick(i, good(i));
  } }, actLabel(a))));
  return el;
}

/** One hand at the table, to decide before reading on. */
export function spot({ line, hand }) {
  const out = h("div.stackv.fill");
  const deal = job(out, async (at = hand) => {
    const l = await lineOf(line);
    const pf = await preflop(l);
    const d = preflopDecision(pf, l, cardsOf(at));
    const say = h("p.pc-say", { role: "status" }, `${SEATS[6][pf.seat]} with ${at}. What would you do?`);
    const near = () => {
      const l = pf.grid.map((q, k) => k).filter((k) => pf.grid[k] && pf.seats[pf.seat].reach[k] > 0.5 && k !== classFrom(at) && Math.max(...pf.grid[k]) < 0.97);
      return className(pick(l.length ? l : [classFrom(hand)]));
    };
    return [pokerTable(d), actTiles(d.acts, d.freq, (i, ok) => fill(say, h("b", { class: ok ? "ok" : "bad" }, ok ? "Right. " : "Not the solver's play. "), handSay(pf, classFrom(at)), " ", h("button.btn.small", { type: "button", onclick: () => deal(near()) }, "Another hand"))), say];
  });
  deal();
  return out;
}

/** A flop at the table with nothing to decide: the board and one hand of the player who acts. */
export function spotFlop({ line, board, hand }) {
  const out = h("div.stackv.fill");
  job(out, async () => {
    const r = await flopRanges(line);
    const at = r.seats.at(-1);
    const d = { street: 1, board: parse(board), pot: r.pot, hero: { seat: at, cards: parse(hand) }, seats: r.pf.seats.map((s, i) => ({ name: SEATS[6][i], stack: s.stack, bet: 0, folded: s.folded, button: i === 5 })) };
    return [pokerTable(d), h("p.pc-say", `${r.names[1]} raised, ${r.names[0]} called and now checks. You have ${read(d.hero.cards, d.board).label}. Before reading on: bet or check?`)];
  })();
  return out;
}

/** How often two hands are played, seat by seat: first in, or in the big blind against each opener. */
export function bySeat({ hands, seat }) {
  const out = h("div.pc-seatwise");
  job(out, async () => {
    const rows = seat ? [["UTG", "R f f f f"], ["HJ", "f R f f f"], ["CO", "f f R f f"], ["BTN", "f f f R f"], ["SB", "f f f f R"]] : FIRST;
    const all = await Promise.all(rows.map(([, p]) => at(p)));
    return [hands.map((x) => h("section", h("h3", cardRow(cardsOf(x), { small: true }), x),
      all.map((pf, i) => {
        const q = (pf.chart || pf.grid)[classFrom(x)]; // seat beside seat: the chart's own shares
        const fold = pf.acts.findIndex((a) => a.t === "f");
        const share = 1 - q[fold];
        return h("div.pc-row", h("span", seat ? `vs ${rows[i][0]}` : rows[i][0]), h("span.pc-track", { style: { background: `${mixFill(q.map((v, k) => (k === fold ? 0 : v)), pf.acts)}, var(--trk)` } }), h("b.num", pct(share)));
      }))), h("p.soft", seat ? "How often the big blind continues instead of folding. Green is a call, red a raise." : "How often the solver plays each hand when everyone before has folded. Green is a call, red a raise.")];
  })();
  return out;
}

/** What is risked and what is won, to scale. */
export function risk({ pot, put, min, max }) {
  const out = h("div.pc-figs");
  const draw = (x) => fill(out, h("div.pc-fig", h("div", h("b.num", pct(x / (x + pot))), h("span", "of the time everyone has to fold, for a hand that never wins when called")), parts([[x, "mine", `risk ${bb(x)}`], [pot, "pk", `win ${bb(pot)}`]])));
  draw(put);
  return h("div.stackv", slider({ label: "You add", min, max, step: 0.5, value: put, say: (v) => `${bb(v)} bb to win ${bb(pot)}`, onInput: draw }), out);
}

/** The price a 3-bet from the small blind gives the button. */
export function reraise() {
  const open = 2.5;
  const out = h("div.pc-figs");
  const draw = (to) => {
    const call = to - open;
    const pot = to + open + 1;
    fill(out, h("div.pc-fig", h("div", h("b.num", pct(call / (pot + call))), h("span", `equity the button needs to call ${bb(call)} more, before any later betting`)), parts([[pot, "pk", `pot ${bb(pot)}`], [call, "mine", `call ${bb(call)}`]])));
  };
  draw(10);
  return h("div.stackv", h("p", "The button opened to 2.5 bb. You raise from the small blind:"), slider({ label: "3-bet to", min: 6, max: 14, step: 0.5, value: 10, say: (v) => `${bb(v)} bb, ${bb(Math.round((v / open) * 10) / 10)} times the open`, onInput: draw }), out);
}

/** The chart with only the hands the solver really mixes left bright. */
export function close({ line }) {
  const out = h("div.stackv");
  job(out, async () => {
    const pf = await at(line);
    const cells = preflopCells(pf);
    const mixed = (k) => pf.grid[k] && Math.max(...pf.grid[k]) < 0.85;
    const all = pf.grid.map((_, k) => k);
    const n = sum(all.filter(mixed).map(classSize)) / 1326;
    const say = h("p.soft", { "aria-live": "polite" }, "Tap a hand to see its mix.");
    return [h("p.pc-say", `${SEATS[6][pf.seat]} against an open. Only the bright hands are mixed. They are ${pct(n)} of all hands dealt.`), rangeGrid({ label: "Hands the solver mixes", cells: (k) => (cells(k) ? { ...cells(k), dim: !mixed(k) } : null), onPick: (k) => fill(say, handSay(pf, k)) }), say];
  })();
  return out;
}

/** One guess against the whole range it belongs to. */
export function among() {
  const out = h("div.stackv", { "aria-live": "polite" });
  const show = job(out, async (p) => {
    const pf = await at(p);
    const w = (pf.chart || pf.grid).map((q) => (q ? sum(q.filter((_, i) => isAggro(pf.acts[i]))) : 0));
    const n = sum(w.map((x, k) => x * classSize(k)));
    return [h("div.pc-fig", h("div", h("b.num", String(Math.round(n))), h("span", `combinations make up this raising range. AA is 6 of them, about 1 in ${Math.round(n / 6)}.`))),
      rangeGrid({ label: "Hands in the range", picked: classFrom("AA"), cells: (k) => (w[k] > 0.02 ? { fill: "linear-gradient(var(--lit),var(--lit))", weight: w[k], title: pct(w[k]) } : { weight: 0 }) }), h("p.soft", "A square filled halfway is raised about half the time.")];
  });
  show("");
  return h("div.stackv", seg([["", "UTG raises"], ["f f f", "Button raises"]], "", show, "Who raises"), out);
}

/** The three kinds of starting hand on the chart, and how many ways each is dealt. */
export function kinds() {
  const KIND = { pair: [(k) => k % 14 === 0, 6, "A pair", "88", 13], suited: [(k) => k % 14 && Math.floor(k / 13) > k % 13, 4, "A suited hand", "KJs", 78], offsuit: [(k) => k % 14 && Math.floor(k / 13) < k % 13, 12, "An offsuit hand", "KJo", 78] };
  let on = "pair";
  const out = h("div.pc-ways", { "aria-live": "polite" });
  const grid = rangeGrid({ label: "Kinds of starting hand", cells: (k) => (KIND[on][0](k) ? { fill: "linear-gradient(var(--lit),var(--lit))", weight: 1 } : { weight: 0 }) });
  const draw = () => {
    const [, n, word, ex, squares] = KIND[on];
    grid.paint();
    const list = COMBOS.filter((_, c) => CLASS[c] === classFrom(ex));
    fill(out, h("p.pc-say", `${word} comes in `, h("b", `${n} ways`), `. ${squares} squares x ${n} = ${squares * n} of 1326.`),
      h("div.pc-pairs", { role: "img", "aria-label": `${n} ways to hold ${ex}` }, list.map(([a, b]) => h("span", card(b, { small: true }), card(a, { small: true })))));
  };
  draw();
  return h("div.stackv", seg([["pair", "Pairs"], ["suited", "Suited"], ["offsuit", "Offsuit"]], on, (v) => ((on = v), draw()), "Kind of hand"), out, grid);
}

/** AA and AK laid out way by way, with what your own cards take out. */
export function ways() {
  const out = h("div.stackv", { "aria-live": "polite" });
  const draw = (hold) => {
    const mine = parse(hold);
    const row = (cls) => {
      const list = COMBOS.filter((_, c) => classFrom(cls + (cls === "AK" ? "s" : "")) === CLASS[c] || (cls === "AK" && CLASS[c] === classFrom("AKo")));
      const dead = list.map((x) => x.some((c) => mine.includes(c)));
      const n = dead.filter((x) => !x).length;
      return h("section.pc-block", h("h3", cls, h("span.num", `${n} of ${list.length} left`)),
        h("div.pc-pairs", { role: "img", "aria-label": `${n} of ${list.length} ways to hold ${cls} are left` }, list.map(([a, b], i) => h("span", { class: dead[i] ? "gone" : "" }, card(b, { small: true }), card(a, { small: true })))));
    };
    fill(out, row("AA"), row("AK"));
  };
  draw("As");
  return h("div.stackv", h("p", "You hold:"), seg([["", "Neither"], ["As", "An ace"], ["Ks", "A king"], ["AsKs", "Both"]], "As", draw, "Your cards"), out);
}

const HIT = [["Two pair or better", (g) => g >= 5], ["Top pair or overpair", (g) => g === 4], ["Smaller pair", (g) => g === 2 || g === 3], ["No pair", (g) => g < 2]];
/** A range laid over a flop: how much of it has made something, on the chart and in bars. */
export function meets({ line, flops, who }) {
  let at = who ?? 0;
  let b = flops[0];
  const out = h("div.stackv");
  const show = job(out, async () => {
    const r = await flopRanges(line);
    const board = parse(b);
    const l = pairsOf(r.reach[at], board);
    const tot = sum(l.map((x) => x[1]));
    const n = HIT.map(() => 0);
    const by = Array.from({ length: 169 }, () => [0, 0, 0, 0]);
    for (const [c, w] of l) {
      const g = read(COMBOS[c], board).group;
      const i = HIT.findIndex((x) => x[1](g));
      n[i] += w;
      by[CLASS[c]][i] += w;
    }
    let only = null;
    const grid = rangeGrid({ label: `${r.names[at]}'s hands on ${prettyAll(board)}`, cells: (k) => {
      const t = sum(by[k]);
      if (!t) return { weight: 0 };
      // A square can hold more than one kind, for instance a flopped pair and a flush.
      let x = 0;
      const stops = by[k].map((v, i) => [`var(--h${i})`, (x / t) * 100, ((x += v) / t) * 100]).filter((s) => s[2] - s[1] > 0.5);
      return { fill: `linear-gradient(90deg,${stops.map(([c, p, q]) => `${c} ${p.toFixed(1)}% ${q.toFixed(1)}%`).join(",")})`, weight: Math.min(1, r.reach[at][k]), dim: only !== null && !by[k][only], title: HIT.map(([t2], i) => by[k][i] && `${t2} ${pct(by[k][i] / t)}`).filter(Boolean).join(", ") };
    } });
    const rows = h("div.pc-hits", HIT.map(([t], i) => h("button", { type: "button", "aria-pressed": "false", onclick: () => {
      only = only === i ? null : i;
      [...rows.children].forEach((x, k) => x.setAttribute("aria-pressed", String(k === only)));
      grid.paint();
    } }, h("i", { style: { background: `var(--h${i})` } }), h("span", t), h("span.pc-track", h("i", { style: { width: pct(n[i] / tot, 1), background: `var(--h${i})` } })), h("b.num", pct(n[i] / tot)))));
    return [h("p.pc-say", `${r.names[at]}'s range on ${prettyAll(board)}: ${pct((tot && (tot - n[3])) / tot)} has a pair or better.`), h("div.pc-meet", rows, grid)];
  });
  show();
  const names = who === undefined && seg([[0, "Big blind"], [1, "The raiser"]], at, (v) => ((at = v), show()), "Whose range");
  return h("div.stackv", names, boardChips(flops, b, (v) => ((b = v), show()), flops.length), out);
}

const DUELS = [["Pair vs overcards", "QhQs", "AdKc"], ["Same ace", "AhKs", "AdQc"], ["Two live cards", "Ts9s", "AdKh"], ["Pair vs pair", "JhJc", "8s8d"]];
/** Two hands face up: deal the board street by street and watch the equity move. */
export function duel() {
  let k = 0;
  let board = [];
  const felt = h("div.felt.pc-duel");
  const act = h("button.btn.main", { type: "button", onclick: () => deal() });
  const say = h("p.pc-say", { "aria-live": "polite" });
  let run = 0;
  const hand = (i) => parse(DUELS[k][1 + i]);
  const deal = () => {
    const dead = [...hand(0), ...hand(1), ...board];
    const from = deckWithout(dead);
    const n = board.length === 5 ? 0 : board.length ? 1 : 3;
    if (!n) board = [];
    else for (let i = 0; i < n; i++) board.push(from.splice(Math.floor(Math.random() * from.length), 1)[0]);
    draw(n);
  };
  async function draw(fresh = 0) {
    const me = ++run;
    const [a, b] = [hand(0), hand(1)];
    const e = board.length ? runouts(a, b, board).equity : (await equity({ a: [[combo(...a), 1]], b: [[combo(...b), 1]], board: "" })).equity;
    if (me !== run) return;
    const eq = [e, 1 - e];
    const side = (c, i) => h("div.pc-hand", h("span", i ? "Them" : "You"), cardRow(c), h("b.num", pct(eq[i])));
    fill(felt, tableTop(), side(b, 1), h("div.pc-board", Array.from({ length: 5 }, (_, i) => (board[i] === undefined ? h("span.pc-gap") : h("span.deal", { class: i < board.length - fresh ? "still" : "", style: { "--i": i - board.length + fresh } }, card(board[i]))))), side(a, 0));
    fill(act, ["Deal the flop", "", "", "Deal the turn", "Deal the river", "Start over"][board.length]);
    fill(say, board.length === 5 ? (e > 0.99 ? "You win. No cards left, so equity is all or nothing." : e < 0.01 ? "They win. No cards left, so equity is all or nothing." : "A split pot, half each.") : board.length ? `${pct(Math.max(...eq))} for ${e > 0.5 ? "you" : e < 0.5 ? "them" : "each"} over every card that can still come.` : "Before the flop, all five cards to come.");
  }
  draw();
  return h("div.stackv.fill", seg(DUELS.map(([t], i) => [i, t]), 0, (i) => ((k = i), (board = []), draw()), "Matchup"), felt, say, act);
}

const DRAWS = {
  flop: [["Flush draw", "Jh8h", "KsQd", "Kh9h4c"], ["Open-ended", "9c8c", "AdKs", "Kh7s6d"], ["Gutshot", "JcTc", "AdKs", "Ah8d7s"], ["Flush draw and ace", "Ah5h", "KsQd", "Kh9h4c"]],
  turn: [["Flush draw", "Jh8h", "KsQd", "Kh9h4c2s"], ["Open-ended", "9c8c", "AdKs", "Kh7s6d2c"], ["Gutshot", "JcTc", "AdKs", "Ah8d7s2h"]],
};
/** The whole deck, with the cards that put you ahead lit. */
export function outs({ street = "flop" }) {
  const list = DRAWS[street];
  const out = h("div.stackv", { "aria-live": "polite" });
  const draw = (i) => {
    const [me, foe, board] = list[i].slice(1).map(parse);
    const x = countOuts(me, foe, board);
    const seen = [...me, ...foe, ...board];
    const n = x.outs.length;
    fill(out, h("div.pc-trio", [["You", me], ["Them", foe], [street === "turn" ? "Turn" : "Flop", board]].map(([t, c]) => h("div", h("span", t), cardRow(c, { small: true })))),
      h("div.pc-fig", h("div", h("b.num", String(n)), h("span", `outs. ${n} of ${x.left} unseen cards is ${pct(n / x.left, 1)} for the next one${street === "flop" ? `, and your equity over both cards is ${pct(runouts(me, foe, board).equity)}` : ""}.`))),
      h("div.pc-deck", { role: "img", "aria-label": `Outs: ${prettyAll([...x.outs].reverse())}` }, [3, 2, 1, 0].map((s) => Array.from({ length: 13 }, (_, r) => {
        const c = (12 - r) * 4 + s;
        return h("span", { class: `s-${"cdhs"[s]}${x.outs.includes(c) ? " out" : seen.includes(c) ? " seen" : ""}` }, RANKS[rank(c)] === "T" ? "10" : RANKS[rank(c)]);
      }))), h("p.soft", `Bright cards put you ahead. Crossed ones are already on the table.${street === "turn" ? " Both hands are face up here, so 44 cards are unseen instead of 46." : ""}`));
  };
  draw(0);
  return h("div.stackv", seg(list.map(([t], i) => [i, t]), 0, draw, "Your draw"), out);
}

/** Outs to a percentage: the shortcut next to the exact chance. */
export function rule() {
  const out = h("div.pc-figs");
  const draw = (n) => {
    const row = (t, quick, exact) => h("section.pc-rule", h("h3", t), [["Shortcut", quick], ["Exact", exact]].map(([w, x], i) => h("div.pc-row", h("span", w), h("span.pc-track", h("i", { class: i ? "" : "quick", style: { width: pct(Math.min(1, x), 1) } })), h("b.num", pct(x, i)))));
    fill(out, row(`One card to come: ${n} x 2`, (n * 2) / 100, n / 46), row(`Two cards to come: ${n} x 4`, (n * 4) / 100, 1 - ((47 - n) * (46 - n)) / (47 * 46)));
  };
  draw(9);
  return h("div.stackv", slider({ label: "Your outs", min: 1, max: 17, value: 9, say: (v) => `${v}${{ 4: ", a gutshot", 8: ", an open-ended draw", 9: ", a flush draw", 12: ", flush draw and gutshot", 15: ", flush draw and open-ended" }[v] || ""}`, onInput: draw }), out);
}

/** One hand against a range, flop by flop. */
export function against({ hand, line, seat, flops }) {
  const me = parse(hand);
  const out = h("div.stackv");
  const show = job(out, async (b) => {
    const r = await flopRanges(line);
    const board = parse(b);
    const l = pairsOf(r.reach[seat], [...board, ...me]);
    const e = await equity({ a: l, b: [[combo(...me), 1]], board: b, combos: true });
    const w = new Map(l);
    const tot = sum(l.map((x) => x[1]));
    // Their hands in ten bins, by how well yours does against each.
    const bins = Array(10).fill(0);
    e.combos.forEach(([c, x]) => (bins[Math.min(9, Math.floor((1 - x) * 10))] += w.get(c) || 0));
    const top = Math.max(...bins);
    return [h("div.pc-fig", h("div", h("b.num", pct(1 - e.equity)), h("span", `equity for ${prettyAll(me)} against ${r.names[seat]}'s calling range. You have ${read(me, board).label}.`))),
      h("div.pc-bins", { role: "img", "aria-label": bins.map((x, i) => `${pct(x / tot)} of their hands leave you ${i * 10} to ${i * 10 + 10}%`).join("; ") }, bins.map((x) => h("i", { style: { height: pct(x / top, 1) } }))),
      h("div.pc-ends", h("span", "Hands that beat you"), h("span", "Hands you beat"))];
  });
  show(flops[0]);
  return h("div.stackv", boardChips(flops, flops[0], show, flops.length), out);
}

/** What a call of 5 into 10 needs to win later when the draw is too thin for the price. */
export function implied() {
  const v = { outs: 8, bet: 5 };
  const pot = 10;
  const out = h("div.pc-figs");
  const draw = () => {
    const e = v.outs / 46;
    const need = v.bet / (pot + 2 * v.bet);
    const later = (v.bet * (1 - e)) / e - pot - v.bet;
    fill(out, h("div.pc-fig", h("div", h("b.num", later > 0 ? `${bb(Math.round(later * 10) / 10)} bb` : "Nothing"), h("span", later > 0 ? "more has to come from them, on average, each time you get there" : "more is needed: the pot already pays for this call")),
      h("div.pc-rows", [["You have", e], ["The price asks", need]].map(([t, x], i) => h("div.pc-row", h("span", t), h("span.pc-track", h("i", { class: i ? "quick" : "", style: { width: pct(Math.min(1, x * 2), 1) } })), h("b.num", pct(x, 1)))))));
  };
  draw();
  return h("div.stackv", h("p", "The pot is 10 bb and one card is to come."), slider({ label: "They bet", min: 2, max: 15, step: 0.5, value: v.bet, say: (x) => `${bb(x)} bb`, onInput: (x) => ((v.bet = x), draw()) }), slider({ label: "Your outs", min: 2, max: 15, value: v.outs, say: String, onInput: (x) => ((v.outs = x), draw()) }), out);
}

/** The price of a big blind or small blind call, for any open size. */
export function blindPrice({ small = false }) {
  const v = { open: 2.5, sb: false };
  const out = h("div.pc-figs");
  const draw = () => {
    const mine = v.sb ? 0.5 : 1;
    const call = v.open - mine;
    const pot = v.open + 1.5;
    fill(out, h("div.pc-fig", h("div", h("b.num", pct(call / (pot + call))), h("span", `equity needed to call ${bb(call)} into ${bb(pot)}`)), parts([[pot, "pk", `pot ${bb(pot)}`], [call, "mine", `call ${bb(call)}`]])));
  };
  draw();
  return h("div.stackv", small && seg([[false, "Big blind"], [true, "Small blind"]], false, (x) => ((v.sb = x), draw()), "Your seat"), slider({ label: "The open", min: 2, max: 5, step: 0.5, value: 2.5, say: (x) => `${bb(x)} bb`, onInput: (x) => ((v.open = x), draw()) }), out);
}

/** Two questions, four plans. */
export function plan() {
  const v = { avg: true, top: true };
  const PLAN = { "11": ["Bet often", "You are ahead on both counts."], "10": ["Bet often and small", "A big bet mostly gets action from hands that beat you."], "01": ["Bet less often and larger", "Your best hands want a big pot. The rest do not."], "00": ["Check a lot", "Good hands included, so that your checks are not always weak."] };
  const out = h("div.pc-plan", { "aria-live": "polite" });
  const draw = () => {
    const [a, b] = PLAN[`${+v.avg}${+v.top}`];
    const size = v.avg && !v.top ? 0.33 : 0.75;
    const often = v.avg ? 0.8 : v.top ? 0.4 : 0.12;
    fill(out, h("b", a), h("p", b), h("div.pc-dots", { "aria-hidden": "true" }, Array.from({ length: 10 }, (_, i) => h("i", { class: i < often * 10 ? "on" : "", style: { "--s": size } }))), h("p.soft", "A sketch, not a measurement: filled chips stand for bets, their size for the bet size."));
  };
  draw();
  const q = (k, t) => h("div.pc-q", h("span", t), seg([[true, "Yes"], [false, "No"]], true, (x) => ((v[k] = x), draw()), t));
  return h("div.stackv", q("avg", "Is my range ahead on average?"), q("top", "Do I hold more of the very best hands?"), out);
}

/** How every turn card changes the raiser's equity: one bar per rank. */
export function turns({ line, flop }) {
  const out = h("div.stackv");
  job(out, async () => {
    const r = await flopRanges(line);
    const b = parse(flop);
    const share = async (board) => (await equity({ a: pairsOf(r.reach[1], board), b: pairsOf(r.reach[0], board), board: names(board) })).equity;
    const now = await share(b);
    // The suit the flop lacks, so that only the rank matters.
    const s = [0, 1, 2, 3].find((x) => b.every((c) => suit(c) !== x));
    const all = [];
    for (let k = 12; k >= 0; k--) all.push([k, (await share([...b, k * 4 + s])) - now]);
    const top = Math.max(...all.map((x) => Math.abs(x[1])), 0.01);
    const say = h("p.pc-say", { "aria-live": "polite" });
    const bars = h("div.pc-turns", { role: "group", "aria-label": "Turn cards" }, all.map(([k, d]) => h("button", { type: "button", "aria-label": `${RANKS[k]}: ${signed(d * 100, 0)} points`, onclick: (e) => tell(k, d, e.currentTarget) },
      h("span.up", d > 0 && h("i", { style: { height: pct(d / top) } })), h("b", RANKS[k] === "T" ? "10" : RANKS[k]), h("span.down", d < 0 && h("i", { style: { height: pct(-d / top) } })))));
    const tell = (k, d, el) => {
      [...bars.children].forEach((x) => x.setAttribute("aria-pressed", String(x === el)));
      fill(say, h("b", `${pretty(k * 4 + s)} on the turn`), Math.abs(d) < 0.005 ? ` changes almost nothing: ${pct(now + d)} for ${r.names[1]}.` : ` ${d > 0 ? "helps" : "hurts"} ${r.names[1]}: ${pct(now)} to ${pct(now + d)}.`);
    };
    tell(...all[1], bars.children[1]);
    return [h("div.pc-trio", h("div", h("span", "Flop"), cardRow(b, { small: true })), h("div", h("span", `${r.names[1]}'s equity now`), h("strong.num", pct(now)))), h("div.pc-ends.up", h("span", `Better for ${r.names[1]}, the raiser`)), bars, h("div.pc-ends", h("span", `Better for ${r.names[0]}, the caller`)), say,
      h("p.soft", "Whole ranges from before the flop, as if both checked it. After a bet and a call the caller's range is stronger. Good to about one point.")];
  })();
  return out;
}

const BACK = [["Two hearts", "JhTh", "Kh7c2d"], ["No heart", "JcTd", "Kh7c2d"], ["Gutshot", "JcTd", "Kh9c2d"]];
/** Turn cards that give a flop hand something to go on with. */
export function backdoor() {
  const out = h("div.stackv", { "aria-live": "polite" });
  const draw = (i) => {
    const [me, board] = BACK[i].slice(1).map(parse);
    const seen = [...me, ...board];
    const kind = (c) => {
      const now = [...me, ...board, c];
      if (me.some((x) => rank(x) === rank(c))) return "pair";
      if ([0, 1, 2, 3].some((s) => now.filter((x) => suit(x) === s).length === 4)) return "flush draw";
      // The most ranks any one straight already has.
      const has = (cs) => {
        const m = new Set(cs.map(rank));
        if (m.has(12)) m.add(-1);
        return Math.max(...Array.from({ length: 10 }, (_, t) => [0, 1, 2, 3, 4].filter((x) => m.has(t - 1 + x)).length));
      };
      const s = has(now);
      return s === 5 ? "straight" : s === 4 && has(seen) < 4 ? "straight draw" : "";
    };
    const deck = deckWithout(seen);
    const hit = deck.map((c) => [c, kind(c)]).filter((x) => x[1]);
    const count = [...hit.reduce((m, [, t]) => m.set(t, (m.get(t) || 0) + 1), new Map())];
    fill(out, h("div.pc-trio", h("div", h("span", "You"), cardRow(me, { small: true })), h("div", h("span", "Flop"), cardRow(board, { small: true }))),
      h("div.pc-fig", h("div", h("b.num", pct(hit.length / deck.length)), h("span", `of turn cards help: ${count.map(([t, n]) => `${n} give a ${t}`).join(", ")}.`))),
      h("div.pc-deck", { role: "img", "aria-label": `Helpful turn cards: ${prettyAll(hit.map((x) => x[0]))}` }, [3, 2, 1, 0].map((s) => Array.from({ length: 13 }, (_, r) => {
        const c = (12 - r) * 4 + s;
        return h("span", { class: `s-${"cdhs"[s]}${hit.some((x) => x[0] === c) ? " out" : seen.includes(c) ? " seen" : ""}` }, RANKS[rank(c)] === "T" ? "10" : RANKS[rank(c)]);
      }))));
  };
  draw(0);
  return h("div.stackv", seg(BACK.map(([t], i) => [i, t]), 0, draw, "Your hand"), out);
}

/** A pure bluff-catcher: how often they bluff against the price. */
export function catcher() {
  const v = { bet: 100, bluffs: 25 };
  const out = h("div.stackv");
  const draw = () => {
    const b = v.bet / 100;
    const need = b / (1 + 2 * b);
    const ev = (v.bluffs / 100) * (1 + 2 * b) - b;
    const flat = Math.abs(ev) < 0.005;
    fill(out, h("div.pc-line", { role: "img", "aria-label": `${v.bluffs}% bluffs, ${pct(need)} needed` }, h("i", { style: { width: v.bluffs + "%" } }), h("b", { style: { left: pct(need, 1) } }, h("span", `needed ${pct(need)}`))),
      h("p.verdict", { "aria-live": "polite" }, h("b", { class: flat ? "" : ev > 0 ? "ok" : "bad" }, flat ? "Break even" : ev > 0 ? "Call" : "Fold"), flat ? ": calling and folding are worth the same." : `: calling ${ev > 0 ? "wins" : "loses"} ${pct(Math.abs(ev))} of the pot on average.`));
  };
  draw();
  return h("div.stackv", slider({ label: "They bet", min: 25, max: 200, step: 25, value: v.bet, say: (x) => `${x}% of the pot`, onInput: (x) => ((v.bet = x), draw()) }), slider({ label: "Bets that are bluffs", min: 0, max: 60, value: v.bluffs, say: (x) => x + "%", onInput: (x) => ((v.bluffs = x), draw()) }), out);
}

/** The river example from the text: what one card in your hand takes out of theirs. */
export function blockers() {
  const board = parse("Kh9h4c2s7h");
  const HOLD = [["", "Neither"], ["Ah", "A\u2665"], ["Jc", "J\u2663"], ["Th", "10\u2665"]];
  const out = h("div.stackv", { "aria-live": "polite" });
  const all = COMBOS.filter((c) => c.every((x) => !board.includes(x)));
  const flush = all.filter((c) => c.every((x) => suit(x) === 2));
  const missed = all.filter((c) => c.map(rank).sort((a, b) => a - b).join() === "8,9" && !c.every((x) => suit(x) === 2));
  const draw = (x) => {
    const mine = parse(x);
    const row = (t, l) => {
      const n = l.filter((c) => !c.some((y) => mine.includes(y))).length;
      return h("div.pc-row", h("span", t), h("span.pc-track", h("i.ghost", { style: { width: pct(l.length / flush.length) } }), h("i", { style: { width: pct(n / flush.length) } })), h("b.num", `${n} of ${l.length}`));
    };
    fill(out, row("Flushes", flush), row("Missed J 10", missed), h("p.pc-say", { "": "A card in your hand decides which side shrinks.", Ah: "Fewer value hands, no fewer missed draws: a good card to call with.", Jc: "Only their bluffs get rarer: a bad card to call with.", Th: "It takes some of both. Look at the price instead." }[x]));
  };
  draw("Ah");
  return h("div.stackv", h("div.pc-big", cardRow(board)), h("p", "One of your cards is:"), seg(HOLD, "Ah", draw, "Your card"), out, h("p.soft", "Counts every way to hold two hearts, and every J 10 that missed. Whether they would really bet all of them is a separate question."));
}

export const LIVE = {
  ...MULTI_LIVE,
  ...LATE_LIVE,
  ...TASKS,
  charts, opens, advantage, solved, sprs, geometry, crowd, opponents, seats, spot, spotFlop, bySeat, risk, reraise, close, among, shared, dials, kinds, ways, meets, duel, outs, rule, against, implied, blindPrice, plan, turns, backdoor, catcher, blockers,
  odds: (o) => oddsTool({ lesson: true, ...o }), semi: (o) => semiTool({ fixed: true, ...o }),
};

/** A question whose answer is the solver's own: {options, good: [bool], why}. */
export async function liveQuestion({ line, hand, multi, spot, board, node, kind }) {
  if (multi) return multiQuestion({ multi, hand });
  if (spot) return askKind(await lessonNode(spot, board, node), kind);
  const pf = await at(line);
  const k = classFrom(hand);
  const q = pf.grid[k];
  // A hand that never gets here has no trained answer, so there is nothing to ask.
  if (!q || !pf.known || pf.seats[pf.seat].reach[k] < 0.05) throw new Error("rare line");
  const top = Math.max(...q);
  return { acts: pf.acts, freq: q, options: pf.acts.map((a) => actLabel(a)), good: q.map((x) => x >= top - 1e-6 || x >= 0.15), why: `The solver's play with ${handSay(pf, k)}` + (q.filter((x) => x >= 0.15).length > 1 ? " It mixes, so every choice it makes at least 15% of the time counts as right." : "") };
}
