// The pictures the tutor can place in an answer. Each takes a marker's arguments and the chat's context and gives
// {el, say}: the element, and one line of plain facts saying what is on it (for Claude and for stored chats).
// Parts of fixed height keep the place a picture was promised while it loads (see HOLES in tutor-show.js).
import { h, fill, bb, pct, signed } from "./util.js";
import { className, combo, name, parse, prettyAll, pretty, RANKS, rank, suit, symbol, SUITS, classOf } from "./cards.js";
import { STREETS, actColor, actLabel, isAggro, price } from "./model.js";
import { mixFill, rangeGrid } from "./grid.js";
import { card, cardRow } from "./table.js";
import { classes, ev2, shade } from "./study-kit.js";
import { mdf, needToCall } from "./theory.js";
import { pairs, rangeText } from "./tutor-facts.js";
import { and } from "./multiway-lib.js";
import { manyway } from "./tutor-why.js";
import { Gone, actorOf, actsOf, depthSay, equityOf, equitySide, findSpot, groupOf, guessed, handAt, kindPlays, kindShares, mixOf, nextEquities, rangeOf, seatIn, shortAct, sideOf, spotSub, spotTitle, studyLink, toCard } from "./tutor-spot.js";
import { mixSaid, saidShare } from "./close-opens.js";

export const EST = "The tutor's estimate, not the solver";
const no = (t) => { throw new Gone(t); };
const share = (x) => (x > 0 && x < 0.005 ? "<1%" : x < 1 && x > 0.995 ? ">99%" : pct(x));
const many = (n) => `${n < 20 ? bb(Math.round(n * 10) / 10) : n.toFixed(0)} combos`;
const mixSay = (acts, q, pot) => mixSaid(acts.map((a) => actLabel(a, { pot })), q, share);
/** A range as a share of all hands. */
const ofAll = (r) => pct(r.combos / 1326, r.combos > 1313 ? 0 : 1);
const potOf = (s) => (s?.post ? s.view.pot : undefined);

/* ---------- parts ---------- */

/** The frame of every picture. `study` is a function that opens the spot in Study. */
export function frame(kind, { title, sub, estimate, study, label }, ...body) {
  return h("figure.tv", { class: `is-${kind}${estimate ? " tv-est" : ""}`, "aria-label": label || title },
    h("figcaption.tv-head",
      h("div.tv-names", h("b.tv-title", { title }, title), h("span.tv-sub", { title: estimate ? EST : sub }, estimate ? EST : sub || "\u00a0")),
      study && h("button.tv-open", { type: "button", onclick: study, "aria-label": `Open in Study: ${title}` }, "Study")),
    body);
}

/** Actions across, hands down: the table under every chart. Rows keep their height whatever they hold. */
export function actTable(acts, pot, last) {
  const el = h("div.tv-acts.num", { role: "table", style: { "--n": acts.length + (last ? 1 : 0) } },
    h("div.tv-row.tv-key", { role: "row" }, h("span", { role: "columnheader" }), acts.map((a) => h("span", { role: "columnheader", title: actLabel(a, { pot }) }, h("i", { style: { background: actColor(a, acts) } }), shortAct(a, pot))), last && h("span", { role: "columnheader" }, last)));
  /** row(label, frequencies) or row(label, null, words); gives back a function that fills it anew. */
  el.row = (label, q, more = {}) => {
    const r = h("div.tv-row", { role: "row", class: more.cls });
    const put = (label, q, { say, end, vals } = {}) => fill(r, h("span.tv-who", { role: "rowheader", title: typeof label === "string" ? label : undefined }, label),
      vals ? vals.map((x) => h("span", { role: "cell", class: x.top ? "tv-top" : "" }, x.text))
        : q ? q.map((x, i) => h("span", { role: "cell", class: x >= Math.max(...q) - 1e-9 ? "tv-top" : x < 0.005 && !q.words ? "tv-nil" : "" }, saidShare(q, i, share))) : h("span.tv-none", { role: "cell" }, say || ""),
      q && last && h("span", { role: "cell" }, end ?? ""));
    put(label, q, more);
    el.append(r);
    return put;
  };
  return el;
}
const evRow = (t, ev) => {
  const best = Math.max(...ev);
  t.row("EV, bb", null, { vals: ev.map((x) => ({ text: ev2(x).replace("-", "\u2212"), top: x >= best - 0.005 })) });
};

const dot = (p) => h("i.tv-dot", { class: "p" + p });
/** Two sides of one whole. */
const versus = (names, x) => h("div.tv-vs", { role: "img", "aria-label": `${names[0]} ${pct(x)}, ${names[1]} ${pct(1 - x)}` },
  h("div.tv-ends.num", h("span", dot(0), names[0], " ", h("b", pct(x))), h("span", h("b", pct(1 - x)), " ", names[1], dot(1))),
  h("div.tv-split", h("i.p0", { style: { width: pct(x, 1) } }), h("i.p1", { style: { width: pct(1 - x, 1) } })));

export async function studyGo(s, env, c) {
  if (!s) return null;
  const o = await studyLink(s, c).catch(() => null);
  return o && (() => env.go("study", o));
}

/* ---------- one range ---------- */

/** Chart cells for a range: coloured by action when it is that player's turn. */
function chart(s, r, group) {
  const acts = r.acting ? actsOf(s) : null;
  let q = () => null;
  if (acts && s.pre) q = (k) => s.pf.grid[k];
  else if (acts) {
    const cls = classes({ reach: r.reach, board: s.board, node: s.view });
    q = (k) => cls[k]?.freq;
  }
  const most = Math.max(...r.w);
  const scale = most > 0 && (most < 0.25 || s?.post) ? 1 / most : 1;
  const flat = r.estimate ? "linear-gradient(var(--tv-est),var(--tv-est))" : r.act && isAggro(r.act) ? `linear-gradient(${actColor(r.act)},${actColor(r.act)})` : r.act ? "linear-gradient(var(--call),var(--call))" : shade(0.75);
  const cells = (k) => {
    const weight = Math.min(1, r.w[k] * scale);
    if (weight < 0.02) return null;
    const f = q(k);
    return {
      weight, fill: f ? mixFill(f, acts) : acts ? "none" : flat, dim: group?.one === null && !group.on.has(k),
      title: f ? mixSay(acts, f, potOf(s)) : `${share(r.w[k])} in range`,
    };
  };
  return { cells, q, acts };
}

/** The chart and what is under it, as elements; used by `range` and by a solve that has finished. */
export function rangeBody(s, r, { group = null, rows = [] } = {}) {
  const c = chart(s, r, group);
  let tell;
  const pickHand = (k) => tell(k);
  const grid = rangeGrid({ cells: c.cells, picked: group?.one ?? undefined, onPick: pickHand, label: `${r.name}'s hands` });
  let under;
  if (c.acts) {
    const pot = potOf(s);
    under = actTable(c.acts, pot);
    under.row("All hands", mixOf(s));
    rows.forEach((x) => under.row(...x));
    const put = under.row("Tap a hand", null);
    tell = (k) => {
      const f = r.w[k] >= 0.002 && c.q(k);
      put(className(k), f || null, { say: "not in range here" });
    };
    if (group && group.one === null) {
      const x = handAt(s, group.label);
      put(group.label, x.freq, { say: "not in range here" });
    }
  } else {
    const line = h("p", { "aria-live": "polite" }, "Tap a hand to see how much of it is in range.");
    under = h("div.tv-read.num", h("p", `${many(r.combos)}, ${ofAll(r)} of all hands.`), line);
    tell = (k) => (line.textContent = `${className(k)}: ${r.w[k] >= 0.002 ? (r.estimate ? "in this estimate" : `in range ${share(r.w[k])} of the time`) : "not in range"}.`);
  }
  if (group?.one !== null && group) tell(group.one);
  return [grid, under];
}

const groupFor = (text, board) => {
  try {
    return groupOf(text, board);
  } catch {
    return null; // a mark that cannot be read is no reason to lose the chart
  }
};
const heroHand = (s, r, ctx) => {
  const d = ctx.decision;
  return d?.hero.cards?.length === 2 && d.seats[d.hero.seat].name === r.name ? className(classOf(...d.hero.cards)) : "";
};

async function range(a, ctx, env) {
  if (a.range) {
    const r = guessed(a.range, a.label);
    const board = ctx.decision?.board || [];
    return { say: `${r.name}, estimated by you: ${r.text}`, el: frame("range", { title: r.name === "Estimate" ? "A range to picture" : r.name, estimate: true }, rangeBody(null, r, { group: groupFor(a.hand, board) })) };
  }
  const s = await findSpot(ctx, a);
  const i = a.who ? seatIn(s, ctx, a.who) : actorOf(s) ?? 0;
  if (i === null) no(`There is no seat called ${a.who.slice(0, 12)}.`);
  const r = rangeOf(s, i);
  const group = groupFor(a.hand || (r.acting && !a.line && !a.flop && !a.then ? heroHand(s, r, ctx) : ""), s.board || []);
  const say = r.acting ? `${r.name}'s whole range, ${spotTitle(s)}: ${mixSay(actsOf(s), mixOf(s), potOf(s))}` : `${r.name}'s range: ${ofAll(r)} of hands, mainly ${rangeText(r.w, Math.max(...r.w) * 0.5).slice(0, 300)}`;
  const title = r.acting ? spotTitle(s) : s.pre && r.act ? `${r.name} ${{ r: "raised", b: "bet", c: "called", x: "checked", f: "folded" }[r.act.t]} with these` : `${r.name}'s hands here`;
  return { say: `Chart. ${say}.`, el: frame("range", { title, sub: spotSub(s), study: await studyGo(s, env) }, rangeBody(s, r, { group })) };
}

/* ---------- two ranges ---------- */

async function ranges(a, ctx, env) {
  const plain = (t) => t === undefined || /^[a-z_ ]+$/i.test(t);
  const s = plain(a.a) || plain(a.b) ? await findSpot(ctx, a) : null;
  const both = [sideOf(s, ctx, a.a || "me", a.label), sideOf(s, ctx, a.b || "them", a.label)];
  if (both[0].name === both[1].name) no("Two different players are needed for that.");
  const board = s?.board || [];
  const names = both.map((r) => r.name);
  const group = groupFor(a.hand, board);
  // Each range as shares of itself, so a wide one and a narrow one can be laid over each other.
  const tot = both.map((r) => r.combos || 1);
  const dens = (p, k) => both[p].w[k] / tot[p];
  const tint = (p, x) => `linear-gradient(${["", ""].map(() => `color-mix(in oklab,var(--p${p}) ${Math.round(x * 100)}%,var(--panel))`).join(",")})`;
  const line = h("p.tv-line.num", { "aria-live": "polite" });
  const grids = [];
  const pickHand = (k) => {
    grids.forEach((g) => g.mark(k));
    line.textContent = `${className(k)}: ${names.map((n, p) => `${n} ${both[p].w[k] < 0.002 ? "never" : share(both[p].w[k])}`).join(", ")}`;
  };
  const one = (p) => {
    const most = Math.max(...both[p].w);
    return rangeGrid({ picked: group?.one ?? undefined, onPick: pickHand, label: `${names[p]}'s hands`, cells: (k) => (both[p].w[k] / most < 0.02 ? null : { weight: both[p].w[k] / most, fill: tint(p, 0.85), dim: group?.one === null && !group.on.has(k), title: `${share(both[p].w[k])} in range` }) });
  };
  const most = Math.max(...both[0].w.map((_, k) => Math.max(dens(0, k), dens(1, k))));
  const diff = rangeGrid({
    picked: group?.one ?? undefined, onPick: pickHand, label: "Difference", cells: (k) => {
      const [x, y] = [dens(0, k), dens(1, k)];
      const m = Math.max(x, y);
      if (m / most < 0.02) return null;
      const d = (x - y) / m;
      return { weight: 1, fill: Math.abs(d) < 0.12 ? tint(0, 0) : tint(d > 0 ? 0 : 1, 0.2 + 0.8 * Math.abs(d)), dim: group?.one === null && !group.on.has(k), title: Math.abs(d) < 0.12 ? "about as common in both" : `more common for ${names[d > 0 ? 0 : 1]}` };
    },
  });
  grids.push(one(0), one(1), diff);
  if (group?.one !== null && group) pickHand(group.one);
  else line.textContent = "Tap a hand to compare it.";
  let eq = null;
  try {
    const [x, y] = both.map((r, p) => equitySide(s, ctx, [a.a || (ctx.decision ? "my range" : "me"), a.b || "them"][p], "", board));
    if (board.length || s?.pre || !s) eq = await equityOf(x, y, board);
  } catch { /* the charts say enough without it */ }
  const views = h("div.tv-pair", { "data-view": "a" }, grids.map((g, p) => h("div.tv-side", { class: ["a", "b", "diff"][p] },
    h("p.tv-cap.num", p < 2 ? [dot(p), h("b", names[p]), h("span", `${both[p].estimate ? "estimate, " : ""}${ofAll(both[p])} of hands`)] : [dot(0), `more ${names[0]}`, dot(1), `more ${names[1]}`]), g)));
  const tabs = h("div.seg.tv-tabs", { role: "group", "aria-label": "Which range" }, [["a", h("span", h("span.tv-slim", names[0]), h("span.tv-wide", "Both"))], ["b", names[1]], ["diff", "Difference"]].map(([v, t]) => h("button", {
    type: "button", "aria-pressed": String(v === "a"), "data-v": v,
    onclick(e) {
      views.dataset.view = v;
      [...tabs.children].forEach((b) => b.setAttribute("aria-pressed", String(b === e.currentTarget)));
    },
  }, t)));
  return {
    say: `Both ranges side by side: ${both.map((r) => `${r.name}${r.estimate ? " (your estimate)" : ""} ${ofAll(r)} of hands`).join(", ")}${eq === null ? "" : `; equity ${names[0]} ${pct(eq)}, ${names[1]} ${pct(1 - eq)}`}.`,
    el: frame("ranges", { title: `${names[0]} and ${names[1]}`, sub: both.some((r) => r.estimate) ? EST : board.length ? prettyAll(board) : spotSub(s), study: await studyGo(s, env) }, tabs, views, line, eq !== null ? versus(names, eq) : h("div.tv-vs")),
  };
}

/* ---------- kinds of hands ---------- */

/** Height of one kind of hand with a bar for each of `n` players. */
export const crowdRow = (n) => 18 * n + 8;
const rowTap = (rows, f) => rows.forEach((r) => r.addEventListener("click", () => {
  const on = r.getAttribute("aria-pressed") !== "true";
  rows.forEach((x) => x.setAttribute("aria-pressed", String(on && x === r)));
  f(on ? rows.indexOf(r) : -1);
}));

async function makeup(a, ctx, env) {
  const s = await findSpot(ctx, a);
  const board = s.board || [];
  const everyone = !a.who || /^(both|all)$/i.test(a.who);
  const who = everyone && s.crowd ? [...s.live].sort((x, y) => (y === seatIn(s, ctx, "me")) - (x === seatIn(s, ctx, "me"))) : !everyone ? [seatIn(s, ctx, a.who) ?? no("There is no such seat.")] : [seatIn(s, ctx, "me"), seatIn(s, ctx, "them")];
  const l = who.map((i) => rangeOf(s, i));
  const tone = (p) => (l.length > 1 ? p : +(who[0] !== seatIn(s, ctx, "me")));
  const kinds = l.map((r) => kindShares(r, board));
  const most = Math.max(...kinds.flat().map((x) => x.share));
  const line = h("p.tv-line", { "aria-live": "polite" }, "Tap a kind to see examples.");
  const rows = kinds[0].map((x, j) => h("button.tv-kind", { type: "button", "aria-pressed": "false" },
    h("span.tv-kname", x.label),
    h("span.tv-bars", l.map((_, p) => h("span.tv-meter", h("i", { class: "p" + tone(p), style: { width: pct((kinds[p][j].share / most) * 0.8, 1) } }), h("span.num", share(kinds[p][j].share)))))));
  rowTap(rows, (j) => (line.textContent = j < 0 ? "Tap a kind to see examples." : l.map((r, p) => `${r.name}: ${kinds[p][j].eg || "none"}`).join(". ")));
  return {
    say: `Ranges by kind of hand. ${l.map((r, p) => `${r.name}: ${kinds[p].map((x) => `${x.label.toLowerCase()} ${share(x.share)}`).join(", ")}`).join(". ")}.`,
    el: frame("makeup", { title: l.length > 2 ? `What all ${["", "", "", "three", "four", "five", "six", "seven", "eight"][l.length]} players hold` : l.length > 1 ? `What ${l[0].name} and ${l[1].name} hold` : `What ${l[0].name} holds`, sub: board.length ? `${prettyAll(board)}. ${spotSub(s)}` : spotSub(s), study: await studyGo(s, env) },
      h("p.tv-cap", l.map((r, p) => [dot(tone(p)), h("span", r.name)])), h("div.tv-kinds", { class: `k${kinds[0].length} w${l.length}`, ...(l.length > 2 && { style: { height: `${kinds[0].length * crowdRow(l.length)}px` } }) }, rows), line),
  };
}

async function plays(a, ctx, env) {
  const s = await findSpot(ctx, a);
  const acts = actsOf(s) || no("Nobody has a decision there.");
  const l = kindPlays(s);
  const pot = potOf(s);
  const table = actTable(acts, pot);
  table.row("All hands", mixOf(s));
  const put = table.row("Tap a kind", null);
  const rows = l.map((x) => h("button.tv-kind", { type: "button", "aria-pressed": "false" },
    h("span.tv-kname", x.label, h("small.num", ` ${share(x.share)}`)),
    h("span.tv-stack", { style: { background: x.freq ? mixFill(x.freq, acts) : "none" }, role: "img", "aria-label": x.freq ? mixSay(acts, x.freq, pot) : "none in range" })));
  rowTap(rows, (j) => (j < 0 ? put("Tap a kind", null) : put(l[j].label, l[j].freq, { say: "none in range" })));
  return {
    say: `Which kinds of hands take each action, ${spotTitle(s)}. ${l.filter((x) => x.freq).map((x) => `${x.label} (${share(x.share)} of range): ${mixSay(acts, x.freq, pot)}`).join(". ")}.`,
    el: frame("plays", { title: spotTitle(s), sub: `${s.post ? prettyAll(s.board) + ". " : ""}${spotSub(s)}`, study: await studyGo(s, env) }, h("div.tv-kinds", { class: `k${l.length} w1` }, rows), table),
  };
}

/* ---------- hands ---------- */

export const handList = (a, ctx) => {
  const own = ctx.decision?.hero.cards?.length === 2 ? ctx.decision.hero.cards.map(name).join("") : "";
  return (a.hand || own).split(/[,;/]+/).map((x) => x.trim()).filter(Boolean).slice(0, 5);
};
async function hand(a, ctx, env) {
  const s = await findSpot(ctx, a);
  const list = handList(a, ctx);
  if (!list.length) no("No hand was named.");
  const l = list.map((x) => handAt(s, x));
  const pot = potOf(s);
  const acts = l[0].acts;
  const said = (x) => `${x.label}${x.made ? ` (${x.made})` : ""}: ${x.freq ? mixSay(acts, x.freq, pot) + (x.ev ? `; EV ${x.ev.map((e) => ev2(e)).join(" / ")}` : "") : "not in range"}`;
  const say = `${spotTitle(s)}. ${l.map(said).join(". ")}.`;
  if (l.length === 1) {
    const [x] = l;
    const t = actTable(acts, pot);
    t.row(x.freq?.words ? "Better play" : "How often", x.freq, { say: "The solver does not get here with it." });
    x.freq && x.ev ? evRow(t, x.ev) : t.row("EV", null, { say: x.freq ? "not known for this spot" : "" });
    return { say, el: frame("hand", { title: x.cards ? `${prettyAll(x.cards)}${x.made ? ", " + x.made : ""}` : x.label, sub: `${spotTitle(s)}${s.pre ? `, ${depthSay(s)}` : ""}`, study: await studyGo(s, env) }, !x.freq?.words && h("div.tv-stack", { style: { background: x.freq ? mixFill(x.freq, acts) : "none" } }), t) };
  }
  const worth = l.some((x) => x.ev) && acts.length < 5;
  const t = actTable(acts, pot, worth ? "EV" : null);
  for (const x of l) {
    t.row(x.label, x.freq, { say: "not in range here", end: x.ev && x.freq ? ev2(x.freq.reduce((e, f, i) => e + f * x.ev[i], 0)).replace("-", "\u2212") : "" });
    if (!x.freq?.words) t.append(h("div.tv-stack.thin", { style: { background: x.freq ? mixFill(x.freq, acts) : "none" } }));
  }
  return { say, el: frame("hand", { title: `${l.length} hands compared`, sub: `${spotTitle(s)}${s.pre ? `, ${depthSay(s)}` : ""}`, study: await studyGo(s, env) }, t) };
}

/* ---------- the next card ---------- */

export function cardGrid(dead, onPick) {
  const by = new Map();
  const el = h("div.tv-deck", { role: "group", "aria-label": "Next card" }, [3, 2, 1, 0].map((u) => Array.from({ length: 13 }, (_, i) => {
    const c = (12 - i) * 4 + u;
    const b = h("button", { type: "button", disabled: dead.includes(c), class: "u-" + SUITS[u], "aria-label": pretty(c), onclick: () => (by.forEach((x) => x.classList.toggle("on", x === b)), onPick(c)) }, h("b", RANKS[rank(c)]), h("span", symbol(c)));
    by.set(c, b);
    return b;
  })));
  return { el, at: by };
}

async function nextcard(a, ctx, env) {
  let s = await findSpot(ctx, a);
  if (s.pre) no("The next card can be looked at once there is a flop.");
  if (s.board.length > 4) no("There is no card to come.");
  if (/strat|play|bet|act/i.test(a.what || "")) return nextPlays(s, env);
  const mine = ctx.decision && !a.a && !a.who;
  if (s.crowd && !a.b) return nextCrowd(s, a, ctx, env);
  const one = equitySide(s, ctx, a.a || a.who || (mine ? "me" : s.names[actorOf(s) ?? 0]), a.label, s.board);
  const two = equitySide(s, ctx, a.b || (a.a || a.who ? s.names[1 - (seatIn(s, ctx, a.a || a.who) ?? seatIn(s, ctx, "me"))] : "them"), a.label, s.board);
  const now = await equityOf(one, two, s.board);
  const eq = new Map();
  const line = h("p.tv-line.num", { "aria-live": "polite" }, "Working it out");
  const deck = cardGrid([...s.board, ...(one.cards || []), ...(two.cards || [])], (c) => {
    const x = eq.get(c);
    line.textContent = x === undefined ? pretty(c) : `${pretty(c)}: ${one.name} ${pct(x)}, ${signed((x - now) * 100, 0)} points`;
  });
  const words = [one.name, two.name];
  const paint = (c, x) => {
    eq.set(c, x);
    const d = x - now;
    deck.at.get(c).style.background = `color-mix(in oklab,var(--p${d > 0 ? 0 : 1}) ${Math.round(Math.min(1, Math.abs(d) / 0.3) * 80)}%,var(--panel))`;
  };
  // Shown at once, coloured as the answers come in.
  const work = nextEquities(one, two, s.board, paint, env.alive).then(() => {
    const l = [...eq].sort((x, y) => y[1] - x[1]);
    if (!l.length) return "";
    line.textContent = `Best: ${l.slice(0, 3).map(([c]) => pretty(c)).join(" ")}. Worst: ${l.slice(-3).reverse().map(([c]) => pretty(c)).join(" ")}.`;
    return ` Best cards for ${one.name}: ${l.slice(0, 5).map(([c, x]) => `${pretty(c)} ${pct(x)}`).join(", ")}. Worst: ${l.slice(-5).reverse().map(([c, x]) => `${pretty(c)} ${pct(x)}`).join(", ")}.`;
  });
  const say = `Equity of ${one.name}${one.cards && ctx.decision ? ` (${prettyAll(one.cards)})` : ""} against ${two.name}'s range by next card, now ${pct(now)}.`;
  return {
    say, more: work.then((t) => say + t),
    el: frame("nextcard", { title: `Which ${STREETS[s.board.length - 1].toLowerCase()} cards help ${one.name === "You" ? "you" : one.name}`, estimate: one.estimate || two.estimate, sub: `On ${prettyAll(s.board)}. ${pct(now)} equity now` },
      deck.el, h("p.tv-cap", dot(0), h("span", `better for ${words[0] === "You" ? "you" : words[0]}`), dot(1), h("span", `better for ${words[1]}`)), line),
  };
}

/** The same against everybody at once. The hands are dealt out, since no exact count is quick enough for this many ranges. */
async function nextCrowd(s, a, ctx, env) {
  const one = equitySide(s, ctx, a.a || a.who || "me", a.label, s.board);
  if (!one.cards) no("With three or more players the next card is shown for one hand, not for a whole range.");
  const foes = foesOf(s, ctx);
  const lists = foes.map((q) => pairs(s.reach[q]));
  const now = shareOf(s, one.cards, foes, 12000);
  if (now === null) no("These hands cannot all be dealt at once.");
  const par = 1 / (foes.length + 1);
  const eq = new Map();
  const line = h("p.tv-line.num", { "aria-live": "polite" }, "Working it out");
  const deck = cardGrid([...s.board, ...one.cards], (c) => {
    const x = eq.get(c);
    line.textContent = x === undefined ? pretty(c) : `${pretty(c)}: about ${pct(x)}, ${signed((x - now) * 100, 0)} points`;
  });
  const work = (async () => {
    for (const c of deck.at.keys()) {
      if (s.board.includes(c) || one.cards.includes(c)) continue;
      if (!env.alive()) return "";
      const x = manyway(one.cards, lists, [...s.board, c], 2500);
      if (x === null) continue;
      eq.set(c, x);
      const d = x - now;
      deck.at.get(c).style.background = `color-mix(in oklab,var(--p${d > 0 ? 0 : 1}) ${Math.round(Math.min(1, Math.abs(d) / 0.3) * 80)}%,var(--panel))`;
      await new Promise((r) => setTimeout(r));
    }
    const l = [...eq].sort((x, y) => y[1] - x[1]);
    if (!l.length) return "";
    line.textContent = `Best: ${l.slice(0, 3).map(([c]) => pretty(c)).join(" ")}. Worst: ${l.slice(-3).reverse().map(([c]) => pretty(c)).join(" ")}.`;
    return ` Best cards: ${l.slice(0, 5).map(([c, x]) => `${pretty(c)} ${pct(x)}`).join(", ")}. Worst: ${l.slice(-5).reverse().map(([c, x]) => `${pretty(c)} ${pct(x)}`).join(", ")}.`;
  })();
  const names = and(foes.map((q) => s.names[q]));
  const say = `Share of the pot ${prettyAll(one.cards)} wins against ${names} at once by next card, dealt at random and right to about two points, now ${pct(now)}; an equal share is ${pct(par)}.`;
  return {
    say, more: work.then((t) => say + t),
    el: frame("nextcard", { title: `Which ${STREETS[s.board.length - 1].toLowerCase()} cards help ${one.name === "You" ? "you" : one.name}`, sub: `Against ${names}: about ${pct(now)} now` },
      deck.el, h("p.tv-cap", dot(0), h("span", "better"), dot(1), h("span", "worse"), h("span", { style: { marginInlineStart: "12px" } }, `equal share ${pct(par)}`)), line),
  };
}
const foesOf = (s, ctx) => s.live.filter((q) => q !== seatIn(s, ctx, "me"));
/** What a hand wins against these seats at once: the stored figure where there is one, otherwise dealt out. */
function shareOf(s, cs, foes, runs) {
  const own = s.node && s.view && s.live.length === foes.length + 1 && !foes.includes(s.node.p) ? s.node.at(combo(...cs))?.eq : null;
  return own ?? manyway(cs, foes.map((q) => pairs(s.reach[q])), s.board, runs);
}

/** How the next street is opened, for every card that is already solved. */
async function nextPlays(s, env) {
  s = await toCard(s);
  if (s.crowd) return crowdPlays(s, env);
  const tree = await s.tree();
  const at = (c) => [...s.steps, s.wait.i, name(c)];
  const ready = tree.deck(s.board).filter((c) => tree.has(at(c)));
  if (!ready.length) no("No next card is solved yet for this line.");
  const views = new Map(await Promise.all(ready.map(async (c) => [c, await tree.node(at(c))])));
  return playsGrid(s, env, ready, views);
}
function crowdPlays(s, env) {
  const { from } = s.node;
  const views = new Map(s.wait.cards.map((k) => [from.streets[k].cards.at(-1), from.node(k)]).filter(([, v]) => v));
  if (!views.size) no("No next card is stored for this line.");
  return playsGrid(s, env, [...views.keys()], new Map([...views].map(([c, v]) => [c, { acts: v.acts, mix: v.mix, pot: v.pot, player: v.p }])));
}
async function playsGrid(s, env, ready, views) {
  const v0 = views.get(ready[0]);
  const who = s.names[v0.player];
  const line = h("p.tv-line.num", { "aria-live": "polite" }, `${ready.length === 1 ? "One card is" : `${ready.length} cards are`} solved for this line. Tap a coloured one.`);
  const deck = cardGrid(s.board, (c) => {
    const v = views.get(c);
    line.textContent = v ? `${pretty(c)}: ${mixSay(v.acts, v.mix, v.pot)}` : `${pretty(c)} is not solved yet.`;
  });
  deck.at.forEach((b, c) => views.has(c) ? (b.style.background = mixFill(views.get(c).mix, views.get(c).acts), b.classList.add("lit")) : b.classList.add("unlit"));
  return {
    say: `How ${who} plays each stored ${STREETS[s.board.length - 1].toLowerCase()} card: ${[...views].map(([c, v]) => `${pretty(c)}: ${mixSay(v.acts, v.mix, v.pot)}`).join("; ")}.`,
    el: frame("nextcard", { title: `What ${who} does on each ${STREETS[s.board.length - 1].toLowerCase()}`, sub: s.path.slice(-3).join(", ") || prettyAll(s.board), study: await studyGo(s, env) }, deck.el, h("p.tv-cap", v0.acts.map((x) => [h("i.tv-dot", { style: { background: actColor(x, v0.acts) } }), h("span", shortAct(x, v0.pot))])), line),
  };
}

/* ---------- equity, price, line ---------- */

async function equityBar(a, ctx, env) {
  if (ctx.decision?.multi && !a.a && !a.b && !a.board && !a.line && !a.flop) return equityCrowd(a, ctx);
  const own = (t) => t === undefined || /^[a-z_ ]+$/i.test(t);
  const s = own(a.a) || own(a.b) || a.then || a.line || a.flop ? await findSpot(ctx, a) : null;
  const board = a.board !== undefined ? parse(a.board) : s?.board || (s ? [] : ctx.decision?.board || []);
  if (!board || ![0, 3, 4, 5].includes(board.length)) no("That board could not be read.");
  const [x, y] = [equitySide(s, ctx, a.a || "me", a.label, board), equitySide(s, ctx, a.b || "them", a.label, board)];
  // Two written ranges are told apart by what is in them, since only one can carry the label.
  const names = [x, y].map((q, i) => (x.estimate && y.estimate ? (([a.a, a.b][i] || "").slice(0, 16)) : q.name === "Estimate" ? "That range" : q.name));
  if (names[0] === names[1]) names[1] += " (b)";
  const e = await equityOf(x, y, board);
  const shown = [x, y].find((q) => q.cards);
  return {
    say: `Equity${board.length ? " on " + prettyAll(board) : " before the flop"}: ${names[0]}${x.cards ? ` (${prettyAll(x.cards)})` : ""} ${pct(e, 1)}, ${names[1]}${y.cards ? ` (${prettyAll(y.cards)})` : ""} ${pct(1 - e, 1)}.`,
    el: frame("equity", { title: "Who wins how often", estimate: x.estimate || y.estimate, sub: "If all cards came with no more betting" },
      h("div.tv-cards", shown ? cardRow(shown.cards, { small: true }) : null, shown && board.length ? h("span.tv-on", "on") : null, board.length ? cardRow(board, { small: true }) : h("span.tv-on", shown ? "before the flop" : "Before the flop")), versus(names, e)),
  };
}

/** Against everybody at once, beside what an equal share would be, and against each one alone. */
async function equityCrowd(a, ctx) {
  const s = await findSpot(ctx, a);
  const cs = ctx.decision.hero.cards;
  const foes = foesOf(s, ctx);
  const all = shareOf(s, cs, foes, 40000);
  if (all === null) no("These hands cannot all be dealt at once.");
  const par = 1 / (foes.length + 1);
  const alone = await Promise.all(foes.map((q) => equityOf({ combos: [[combo(...cs), 1]] }, equitySide(s, ctx, s.names[q], "", s.board), s.board)));
  const row = (t, x, cls = "") => h("div.tv-many", h("span", t), h("span.tv-meter", h("i.p0", { class: cls, style: { width: pct(x * 0.8, 1) } }), h("b.num", pct(x))));
  const names = foes.map((q) => s.names[q]);
  return {
    say: `Equity on ${prettyAll(s.board)}: ${prettyAll(cs)} wins ${pct(all)} against ${and(names)} at once; an equal share would be ${pct(par)}. Alone: ${names.map((t, i) => `against ${t} ${pct(alone[i])}`).join(", ")}.`,
    el: frame("equity", { title: "Who wins how often", sub: "If all cards came with no more betting" },
      h("div.tv-cards", cardRow(cs, { small: true }), h("span.tv-on", "on"), cardRow(s.board, { small: true })),
      h("div.tv-manys", foes.length > 1 && row(foes.length === 2 ? "Against both" : `Against all ${foes.length}`, all), foes.length > 1 && row("Equal share", par, "tv-par"), names.map((t, i) => row(foes.length > 1 ? `${t} alone` : `Against ${t}`, alone[i])))),
  };
}

async function odds(a, ctx) {
  const typed = a.pot !== undefined || a.bet !== undefined;
  const d = ctx.decision;
  let before;
  let bet;
  let first = true;
  let made = false;
  if (typed) {
    before = a.pot !== undefined ? parseFloat(a.pot) : d ? d.pot - (d.toCall || 0) : 100;
    bet = /%/.test(a.bet || "") ? (parseFloat(a.bet) / 100) * before : parseFloat(a.bet);
    made = true;
  } else {
    if (!(d?.toCall > 0)) no("There is no bet to call here.");
    bet = d.toCall;
    before = price(d).win - d.toCall; // without the part of a bet above the player's stack
    // Only a plain first bet has a simple minimum defence.
    first = d.street > 0 && d.seats[d.hero.seat].bet < 0.01;
  }
  if (!(before > 0 && bet > 0 && before <= 1000 && bet <= 5000)) no("That pot and bet make no sum.");
  const need = needToCall(before, bet);
  const hold = first ? mdf(before, bet) : null;
  const total = before + 2 * bet;
  const part = (cls, x, t) => h("i", { class: cls, style: { flex: `${x} 1 0` } }, h("span", t));
  return {
    say: `The price: calling ${bb(bet)} to win ${bb(before + bet)} needs ${pct(need, 1)} equity${hold === null ? "" : `; continuing with ${pct(hold)} of the range stops a bet with nothing from profiting by itself`}${made ? " (invented example)" : ""}.`,
    el: frame("odds", { title: "The price of a call", sub: made ? "An example, all in big blinds" : "This spot, all in big blinds" },
      h("div.tv-sum.num", { role: "img", "aria-label": `Pot ${bb(before)}, bet ${bb(bet)}, call ${bb(bet)}` }, part("in-pot", before, `Pot ${bb(before)}`), part("in-bet", bet, `Bet ${bb(bet)}`), part("in-call", bet, `Call ${bb(bet)}`)),
      h("div.tv-eqn.num", h("span", `${bb(bet)} of ${bb(total)}`), h("b", pct(need)), h("span", "equity needed to call")),
      h("div.tv-eqn.num", hold === null ? h("span.tv-none", "Blinds and earlier money are in the pot, so there is no simple minimum defence.") : [h("span", `${bb(before)} of ${bb(before + bet)}`), h("b", pct(hold)), h("span", "of the range defends")])),
  };
}

async function line(a, ctx, env) {
  const d = ctx.decision;
  if (!d?.history?.length) no("There is no hand here to go through.");
  const st = [{ name: "Preflop", cards: [], acts: [] }];
  for (const x of d.history) {
    const m = /^(Flop|Turn|River) (.*)$/.exec(x);
    if (m) st.push({ name: m[1], cards: parse(m[2]) || [], acts: [] });
    else st.at(-1).acts.push(x);
  }
  // Folds before anyone comes in say nothing.
  st[0].acts = st[0].acts.filter((x) => !/ folds$/.test(x));
  const cs = d.hero.cards?.length === 2 ? d.hero.cards : null;
  const s = await findSpot(ctx, {}).catch(() => null);
  return {
    say: `The hand street by street: ${st.map((x) => `${x.name} ${prettyAll(x.cards)} ${x.acts.join(", ") || "no action yet"}`).join("; ")}.`,
    el: frame("line", { title: d.title || "The hand", sub: cs ? `You hold ${prettyAll(cs)} in ${d.seats[d.hero.seat].name}` : "", study: await studyGo(s, env) },
      h("ol.tv-streets", st.map((x) => h("li", h("b", x.name), x.cards.length > 0 && h("span.cards", x.cards.map((c) => card(c, { small: true }))), h("span", x.acts.join(", ") || (x.name === "Preflop" ? "Everyone folds to you" : "You act first")))))),
  };
}

export const PICTURES = { range, ranges, makeup, plays, hand, nextcard, equity: equityBar, odds, line };
