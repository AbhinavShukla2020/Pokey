// What the stored answers say about the player. Pure functions, no page and no storage.
//
// Preflop answers carry no EV, so everything is compared in points: a hand is worth 100 when the
// solver would play it that way and less for a mistake (see GRADES). `weight`, which ranks the
// leaks, is the points lost beyond what a strong player also loses, shrunk for small samples.
import { sum } from "./util.js";
import { className, classOf, prettyAll, read } from "./cards.js";
import { GRADES, STREETS, counts, readAct, readPreKey } from "./model.js";

/** Loss per hand that is normal even for a good player, so it never counts as a leak. */
const PAR = 0.08;
/** Only the latest answers in each group count, so a leak that has been fixed goes away. */
const RECENT = 150;
/** Drill id to its name, filled in by drills.js when it loads. Without it a drill goes by the title its spots carry most. */
export const drillNames = new Map();
export const MIN_GROUP = 8;
export const MIN_TENDENCY = 25;

const kindOf = (t) => (t === "f" ? "fold" : t === "x" ? "check" : t === "c" ? "call" : "raise");
const pc = (x) => Math.round(x * 100) + "%";
const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;

/** Every answer from all sessions in the order given, with a few derived fields. Those the app itself was not sure of stay out, unless `all`. */
export function flatten(sessions, { all = false } = {}) {
  const out = [];
  for (const s of sessions || []) for (const a of s.hands || []) {
    if (!GRADES[a.g] || !Array.isArray(a.acts) || !a.acts[a.a] || !Array.isArray(a.f)) continue;
    if (!all && !counts(a.g)) continue;
    const acts = a.acts.map(readAct);
    out.push({ ...a, s: a.s || 0, t: a.t || s.start || 0, d: a.d || s.drill || "other", x: acts, kind: kindOf(acts[a.a].t), score: GRADES[a.g].score, lost: 1 - GRADES[a.g].score / 100 });
  }
  return out.sort((p, q) => p.t - q.t);
}

const mean = (l, f) => (l.length ? sum(l.map(f)) / l.length : 0);
const common = (l) => {
  const n = new Map();
  l.forEach((x) => (x || x === 0) && n.set(x, (n.get(x) || 0) + 1));
  return [...n].sort((a, b) => b[1] - a[1])[0]?.[0];
};
function groupBy(l, f) {
  const m = new Map();
  for (const x of l) {
    const k = f(x);
    if (k !== null && k !== undefined) m.has(k) ? m.get(k).push(x) : m.set(k, [x]);
  }
  return m;
}
const evOf = (l) => {
  // Preflop answers may carry a value too, but every text built on this says "after the flop".
  const e = l.filter((h) => h.s > 0 && typeof h.l === "number");
  return { evLost: sum(e.map((h) => h.l)), evHands: e.length };
};
const stat = (l) => ({ n: l.length, score: Math.round(mean(l, (h) => h.score)), ...evOf(l) });
const weigh = (l) => Math.max(0, sum(l.map((h) => h.lost)) - PAR * l.length) * (l.length / (l.length + 10));

/** Kinds of hands worth telling apart: starting hands before the flop, made hands after it. */
export function handKind(h) {
  if (h.s > 0) {
    const r = read(h.c, h.b || []);
    if (r.group >= 5) return "strong made hands";
    if (r.cat === "overpair" || r.cat === "top pair") return "top pairs and overpairs";
    if (r.draws.some((x) => x.k !== "backdoor")) return "draws";
    return r.group >= 2 ? "middle and small pairs" : "hands that missed";
  }
  const k = classOf(...h.c);
  const [r, c] = [Math.floor(k / 13), k % 13];
  const [hi, lo] = [Math.max(r, c), Math.min(r, c)];
  if (r === c) return hi >= 9 ? "big pairs" : hi >= 5 ? "middle pairs" : "small pairs";
  const s = r > c;
  if (hi === 12) return s ? "suited aces" : "offsuit aces";
  if (lo >= 8) return s ? "suited broadways" : "offsuit broadways";
  if (hi - lo <= 2) return s ? "suited connectors" : "offsuit connectors";
  if (hi === 11) return s ? "suited kings" : "offsuit kings";
  return s ? "other suited hands" : "other offsuit hands";
}

/* ---------- tendencies ---------- */

const PLACES = [
  { id: "pre", label: "Before the flop", where: "before the flop", street: 0, has: (h) => h.s === 0, kinds: ["fold", "check", "call", "raise"] },
  { id: "facing", label: "Facing a bet after the flop", where: "facing a bet after the flop", street: 1, has: (h) => h.s > 0 && h.x.some((a) => a.t === "f"), kinds: ["fold", "call", "raise"] },
  { id: "first", label: "No bet yet after the flop", where: "after the flop with no bet yet", street: 1, has: (h) => h.s > 0 && !h.x.some((a) => a.t === "f"), kinds: ["check", "raise"] },
];
const TOO = {
  pre: { fold: "Folding too much before the flop", check: "Checking your option too often", call: "Calling too much before the flop", raise: "Raising too much before the flop" },
  facing: { fold: "Folding too much to bets", call: "Calling bets too often", raise: "Raising bets too often" },
  first: { check: "Checking when you should bet", raise: "Betting when you should check" },
};

/** Share of each action, chosen against expected, for one group of answers. */
export function compare(hands, kinds) {
  return kinds.map((k) => {
    const want = hands.map((h) => sum(h.x.map((a, i) => (kindOf(a.t) === k ? h.f[i] || 0 : 0))) / 100);
    const you = hands.filter((h) => h.kind === k).length;
    const solver = sum(want);
    // How far chance alone moves the count for someone who mixes exactly as the solver does.
    const sd = Math.sqrt(sum(want.map((p) => p * (1 - p))) + 1);
    return { kind: k, you: you / (hands.length || 1), solver: solver / (hands.length || 1), z: (you - solver) / sd };
  });
}

function tendencies(hands) {
  return PLACES.map((p) => {
    const l = hands.filter(p.has).slice(-RECENT * 2);
    const rows = compare(l, p.kinds).filter((r) => r.you > 0 || r.solver > 0.002);
    const top = [...rows].sort((a, b) => b.you - b.solver - (a.you - a.solver))[0];
    const clear = l.length >= MIN_TENDENCY && top && top.you - top.solver >= 0.05 && top.z >= 2;
    return { id: p.id, label: p.label, where: p.where, n: l.length, rows, over: clear ? top.kind : null, hands: l };
  });
}

/* ---------- leaks ---------- */

const cost = (l) => {
  const { evLost, evHands } = evOf(l);
  return evHands >= 5 && evLost / evHands >= 0.005 ? ` It costs about ${(evLost / evHands).toFixed(2)} bb per hand after the flop.` : "";
};
const each = (l) => {
  const { evLost, evHands } = evOf(l);
  return evHands >= 5 && evLost / evHands >= 0.005 ? ` Doing so cost you about ${(evLost / evHands).toFixed(2)} bb each time on average.` : "";
};
const caution = (n, small = 30) => (n < small ? ` Only ${plural(n, "spot")} so far, so treat it as an early sign.` : "");
const cap = (s) => s[0].toUpperCase() + s.slice(1);
/** The drill in which these answers lost the most. */
function drillOf(l) {
  const g = [...groupBy(l, (h) => h.d)].map(([d, x]) => [d, sum(x.map((h) => h.lost)) + x.length / 1000]);
  return g.sort((a, b) => b[1] - a[1])[0]?.[0] || null;
}

function findLeaks(all, tend) {
  const found = [];
  const put = (id, title, detail, l, extra = {}) => {
    const wrong = l.filter((h) => h.lost > 0);
    const weight = extra.weight ?? weigh(l);
    if (weight < 0.4 || !wrong.length) return;
    found.push({
      id, title, detail, drill: drillOf(wrong), weight: Math.round(weight * 100) / 100, n: extra.n ?? l.length,
      focus: { street: common(l.map((h) => h.s)), pos: common(wrong.map((h) => h.p)), act: extra.act || null, hands: extra.hands || null, key: common(wrong.map((h) => h.k)), place: extra.place || null },
      wrong,
    });
  };

  for (const [d, x] of groupBy(all, (h) => h.d)) {
    const l = x.slice(-RECENT);
    const s = stat(l);
    if (l.length >= MIN_GROUP && s.score < 85) put("drill-" + d, drillNames.get(d) || common(l.map((h) => h.n)) || d, `You score ${s.score} out of 100 over ${plural(l.length, "spot")}.${cost(l)}${caution(l.length)}`, l);
  }
  const spread = (x) => new Set(x.map((h) => h.d)).size > 1;
  for (const [k, x] of groupBy(all, (h) => (h.p ? `${h.s ? "post" : "pre"}-${h.p}` : null))) {
    const l = x.slice(-RECENT);
    const s = stat(l);
    const [when, pos] = k.split("-");
    if (l.length >= 12 && spread(l) && s.score < 85) put("seat-" + k, `Playing ${pos} ${when === "pre" ? "before the flop" : "after the flop"}`, `Across different drills you score ${s.score} out of 100 from this seat over ${plural(l.length, "spot")}.${cost(l)}${caution(l.length)}`, l);
  }
  for (const [k, x] of groupBy(all, (h) => (h.s ? "post:" : "pre:") + handKind(h))) {
    const l = x.slice(-RECENT);
    const s = stat(l);
    const [when, kind] = k.split(":");
    if (l.length >= MIN_GROUP && s.score < 80) put(`hands-${when}-${kind.replace(/ /g, "-")}`, `${cap(kind)} ${when === "pre" ? "before the flop" : "after the flop"}`, `You score ${s.score} out of 100 with them over ${plural(l.length, "spot")}.${cost(l)}${caution(l.length)}`, l, { hands: kind });
  }
  for (const t of tend) {
    if (!t.over) continue;
    const row = t.rows.find((r) => r.kind === t.over);
    const l = t.hands.filter((h) => h.kind === t.over);
    // Being off the solver's rate costs only where the choice was actually wrong.
    put(`${t.id}-${t.over}`, TOO[t.id][t.over], `You ${t.over === "raise" && t.id === "first" ? "bet" : t.over} ${pc(row.you)} of the time ${t.where}, the solver ${pc(row.solver)}, over ${plural(t.n, "spot")}.${each(l)}${caution(t.n, 50)}`, l.filter((h) => h.lost > 0), { weight: sum(l.map((h) => h.lost)) * (t.n / (t.n + 10)), n: t.n, act: t.over, place: t.id });
  }

  // Right idea, wrong size: the solver mostly bets or raises, and so did the player.
  const sized = all.filter((h) => {
    const agg = h.x.map((a, i) => (kindOf(a.t) === "raise" ? i : -1)).filter((i) => i >= 0);
    return h.kind === "raise" && agg.length > 1 && sum(agg.map((i) => h.f[i])) >= 50;
  }).slice(-RECENT);
  const off = sized.filter((h) => h.f[h.a] < 15 && h.lost > 0).map((h) => {
    const best = h.x.map((a, i) => (kindOf(a.t) === "raise" ? i : -1)).filter((i) => i >= 0).sort((i, j) => h.f[j] - h.f[i])[0];
    return { h, big: (h.x[h.a].to || 0) > (h.x[best].to || 0) };
  });
  if (sized.length >= MIN_GROUP && off.length >= 3) {
    const big = off.filter((o) => o.big).length;
    const way = big > off.length * 0.65 ? "too big" : big < off.length * 0.35 ? "too small" : "in both directions";
    put("sizing", "Picking the wrong bet size", `In ${off.length} of ${plural(sized.length, "spot")} where betting was right you chose a size the solver rarely uses, ${way === "in both directions" ? "sometimes too big and sometimes too small" : "mostly " + way}.${caution(sized.length)}`, off.map((o) => o.h), { weight: sum(off.map((o) => o.h.lost)) * (sized.length / (sized.length + 10)), n: sized.length, act: "raise" });
  }

  const c = confidence(all);
  if (c && c.sure.n >= 15 && c.sure.score < 75) {
    const l = all.filter((h) => sureness(h) === "sure").slice(-RECENT);
    put("confidence", "Feeling sure when it is wrong", `When you say you are sure you score ${c.sure.score} out of 100, over ${plural(c.sure.n, "spot")}. These are the habits worth questioning first.${caution(c.sure.n)}`, l);
  }

  // Leave out a finding that is mostly the same mistakes as a bigger one.
  found.sort((a, b) => b.weight - a.weight);
  const kept = [];
  for (const f of found) {
    const mine = new Set(f.wrong);
    const same = kept.some((k) => {
      const both = k.wrong.filter((h) => mine.has(h)).length;
      return both / (mine.size + k.wrong.length - both) > 0.6;
    });
    if (!same) kept.push(f);
  }
  return kept.slice(0, 8).map(({ wrong, ...f }) => f);
}

/* ---------- confidence ---------- */

/** "sure", "unsure" or null, from however an answer recorded it. */
export function sureness(h) {
  const v = h.conf ?? h.confidence ?? null;
  if (v === null) return null;
  if (typeof v === "string") return /^(sure|high|certain)$/i.test(v) ? "sure" : "unsure";
  if (typeof v === "boolean") return v ? "sure" : "unsure";
  return v >= (v <= 1 ? 0.8 : 3) ? "sure" : "unsure";
}
function confidence(all) {
  const l = all.filter((h) => sureness(h)).slice(-RECENT * 2);
  if (l.length < 10) return null;
  return { sure: stat(l.filter((h) => sureness(h) === "sure")), unsure: stat(l.filter((h) => sureness(h) === "unsure")) };
}

/* ---------- the whole picture ---------- */

function trendOf(all) {
  const size = Math.max(10, Math.ceil(all.length / 20));
  const out = [];
  for (let i = 0; i < all.length; i += size) {
    const l = all.slice(i, i + size);
    if (l.length < size / 2 && out.length) {
      // A short tail joins the point before it instead of jumping around on its own.
      const merged = all.slice(i - size);
      out[out.length - 1] = { from: merged[0].t, t: merged[merged.length - 1].t, end: all.length, ...stat(merged) };
    } else out.push({ from: l[0].t, t: l[l.length - 1].t, end: i + l.length, ...stat(l) });
  }
  return out;
}

/** Preflop answers by starting hand: how often each was wrong and what was done instead. */
function preflopMap(all) {
  const m = {};
  for (const h of all.filter((x) => x.s === 0 && x.c?.length === 2).slice(-1500)) {
    const e = (m[classOf(...h.c)] ??= { n: 0, wrong: { fold: 0, call: 0, raise: 0 }, lost: 0 });
    e.n++;
    if (h.score >= 100) continue;
    e.wrong[h.kind === "check" ? "call" : h.kind]++;
    e.lost += h.lost;
  }
  return m;
}

function worst(all) {
  const seen = new Set();
  return all.slice(-300).filter((h) => h.lost > 0)
    .sort((a, b) => b.lost - a.lost || (b.l || 0) - (a.l || 0) || b.t - a.t)
    .filter((h) => {
      const k = h.k + (h.c?.length === 2 ? classOf(...h.c) : "");
      return seen.has(k) ? false : seen.add(k);
    }).slice(0, 10);
}

/**
 * sessions: the stored `sessions` documents.
 *   hands, score (0-100), evLost (bb, postflop only), evHands
 *   recent {n, score, before}: the last 50 answers against everything earlier, or null
 *   byDrill, byPosition, byStreet: [{id, name, n, score, evLost, evHands, last}], weakest first
 *   tendencies: [{id, label, n, rows: [{kind, you, solver}], over}]
 *   leaks: [{id, title, detail, drill, weight, n, focus}], most costly first
 *   trend: [{from, t, end, n, score, evLost}]  equal steps of hands
 *   preflop: {class: {n, wrong: {fold, call, raise}}}, mistakes: [attempt...], confidence
 */
export function analyse(sessions) {
  const all = flatten(sessions);
  const table = (f, name = (k) => k) => [...groupBy(all, f)].map(([id, l]) => ({ id, name: name(id, l), last: l[l.length - 1].t, ...stat(l) })).sort((a, b) => a.score - b.score || b.n - a.n);
  const tend = tendencies(all);
  const last = all.slice(-50);
  const before = all.slice(0, -50);
  return {
    hands: all.length, ...(({ score, evLost, evHands }) => ({ score, evLost, evHands }))(stat(all)),
    recent: before.length >= 30 ? { n: last.length, score: stat(last).score, before: stat(before).score } : null,
    byDrill: table((h) => h.d, (id, l) => drillNames.get(id) || common(l.map((h) => h.n)) || id),
    byPosition: table((h) => h.p || null),
    byStreet: table((h) => h.s, (s) => STREETS[s]).sort((a, b) => a.id - b.id),
    tendencies: tend.map(({ hands, ...t }) => t),
    leaks: findLeaks(all, tend),
    trend: trendOf(all),
    preflop: preflopMap(all),
    mistakes: worst(all),
    confidence: confidence(all),
  };
}

/** Answers per calendar day and the run of days up to today. `dayOf` maps a time to YYYY-MM-DD. */
export function activity(sessions, dayOf, now = Date.now()) {
  const days = {};
  for (const h of flatten(sessions, { all: true })) days[dayOf(h.t)] = (days[dayOf(h.t)] || 0) + 1;
  const back = (i) => {
    const d = new Date(now);
    d.setDate(d.getDate() - i);
    return dayOf(d.getTime());
  };
  let streak = 0;
  // Today not played yet does not break the run.
  for (let i = days[back(0)] ? 0 : 1; days[back(i)]; i++) streak++;
  return { days, streak, today: days[back(0)] || 0, back };
}

/* ---------- words for the coach ---------- */

const DO = { fold: "fold", check: "check", call: "call", raise: "raise" };
const doing = (p, k) => (p.id === "first" && k === "raise" ? "bet" : DO[k]);

/** The analysis as short exact lines, for Claude to read. Small samples say that they are small. */
export function analysisFacts(a) {
  const ev = (x) => (x.evHands >= 5 ? `, ${(x.evLost / x.evHands).toFixed(2)} bb lost per spot after the flop (${x.evHands} spots)` : "");
  const small = (n) => (n < 30 ? " (small sample)" : "");
  const row = (x) => `${x.name}: ${x.score} out of 100 over ${plural(x.n, "spot")}${ev(x)}${small(x.n)}`;
  const out = [`${plural(a.hands, "answered spot")} in total. Average score ${a.score} out of 100${ev(a)}. 100 means the solver would play it that way; big blinds lost are counted after the flop only.`];
  if (a.recent) out.push(`The last ${a.recent.n} spots score ${a.recent.score}, everything before them ${a.recent.before}.`);
  a.leaks.forEach((l, i) => out.push(`Leak ${i + 1}, by points lost: ${l.title}. ${l.detail}`));
  if (!a.leaks.length) out.push("No leak stands out from this many spots.");
  for (const t of a.tendencies) if (t.n) out.push(`${t.label}, over ${plural(t.n, "spot")}: ${t.rows.map((r) => `${doing(t, r.kind)} ${pc(r.you)} (solver ${pc(r.solver)})`).join(", ")}.${t.n < MIN_TENDENCY ? " Too few hands to draw conclusions." : t.over ? "" : " Close enough to the solver for this many hands."}`);
  if (a.byStreet.length) out.push(`By street: ${a.byStreet.map(row).join("; ")}.`);
  if (a.byPosition.length) out.push(`By position: ${a.byPosition.map(row).join("; ")}.`);
  if (a.byDrill.length) out.push(`By drill, weakest first: ${a.byDrill.slice(0, 12).map(row).join("; ")}.`);
  if (a.confidence?.sure.n) out.push(`When the player said they were sure they scored ${a.confidence.sure.score} (${plural(a.confidence.sure.n, "spot")})${a.confidence.unsure.n ? `, when unsure ${a.confidence.unsure.score} (${plural(a.confidence.unsure.n, "spot")})` : ""}.`);
  if (a.mistakes.length) out.push(`Costliest recent mistakes: ${a.mistakes.slice(0, 6).map(mistakeText).join("; ")}.`);
  return out;
}
/** "A5s in BTN, BTN vs BB: chose fold, solver raise 92%" */
export function mistakeText(h) {
  const best = h.f.indexOf(Math.max(...h.f));
  const say = (i) => (h.x[i].t === "b" ? "bet" : DO[kindOf(h.x[i].t)]) + (h.x[i].to ? " " + h.x[i].to : "");
  return `${h.c?.length === 2 ? className(classOf(...h.c)) : "A hand"}${h.p ? " in " + h.p : ""}, ${h.n || h.d}${h.b?.length ? " on " + prettyAll(h.b) : ""}: chose ${say(h.a)}, solver ${say(best)} ${h.f[best]}%${h.l ? `, ${h.l.toFixed(2)} bb lost` : ""}`;
}

/* ---------- drills made from the results, without Claude ---------- */

/** The preflop situation behind an answer's key, by how many raises came before. */
function spotOf(key) {
  const [id, line = ""] = String(key || "").split("|");
  if (id !== "pf") return null;
  const acts = line.split(" ").filter(Boolean);
  const raises = acts.filter((t) => t[0] === "r" || t === "a").length;
  if (!raises) return acts.includes("c") ? "vs_limp" : "rfi";
  const at = acts.findIndex((t) => t[0] === "r" || t === "a");
  if (raises === 1) return acts.slice(at).includes("c") ? "squeeze" : "vs_open";
  return raises === 2 ? "vs_3bet" : "vs_4bet";
}
const PLAN = {
  "pre-fold": ["Fold less before the flop", "Spots where folding is often too tight"], "pre-call": ["Raise or fold", "Spots where calling is often the weaker choice"],
  "pre-raise": ["Raise with a reason", "Spots where raising too often gets punished"], "pre-check": ["Use your option", "Big blind spots where checking misses value"],
  "facing-fold": ["Stop overfolding", "Facing bets after the flop: which hands have to continue"], "facing-call": ["Call with a plan", "Facing bets after the flop: which calls to give up"],
  "facing-raise": ["Raise with purpose", "Facing bets after the flop: when a raise beats a call"], "first-check": ["Find the bet", "Nobody has bet yet: spot the hands that should"],
  "first-raise": ["Find the check", "Nobody has bet yet: spot the hands that should wait"],
};

/** The table a drill needs when it is not one of six: that of the spot it comes from, or one that has such a seat. */
const seatsOf = (key, pos) => (key && readPreKey(key)?.players > 6 ? readPreKey(key).players : ["UTG1", "LJ"].includes(pos) ? 8 : null);

/**
 * Up to four drills for the biggest leaks, as specs for drills.js, most useful first. They are
 * proposals: check them with `validateSpec` before starting one.
 */
export function suggestDrills(a) {
  const out = [];
  const add = (spec) => {
    const clean = Object.fromEntries(Object.entries(spec).filter(([, v]) => v !== null && v !== undefined && v !== ""));
    const same = (x) => JSON.stringify([x.street, x.hero, x.hands, x.facing, x.spots]) === JSON.stringify([clean.street, clean.hero, clean.hands, clean.facing, clean.spots]);
    if (!out.some(same)) out.push(clean);
  };
  for (const l of a.leaks) {
    const f = l.focus;
    const street = STREETS[f.street ?? 0].toLowerCase();
    const plan = f.act && PLAN[`${f.place}-${f.act}`];
    add({
      name: plan?.[0] || (l.id === "sizing" ? "Pick the right size" : l.title.slice(0, 40)),
      blurb: plan ? plan[1] + "." : "Made from your results: " + l.title[0].toLowerCase() + l.title.slice(1) + ".",
      street, seats: seatsOf(f.street === 0 && f.key, f.pos), hero: f.pos && [f.pos], hands: f.hands && [f.hands], spots: f.street === 0 && f.act && spotOf(f.key) ? [spotOf(f.key)] : null,
      facing: f.place === "facing" ? "bet" : f.place === "first" ? "check" : null,
    });
  }
  // Fill up with the weakest streets and seats, once there is something to go on.
  for (const s of a.byStreet.filter((x) => x.n >= MIN_GROUP).sort((x, y) => x.score - y.score)) add({ name: `More ${s.name.toLowerCase()} practice`, blurb: `You score ${s.score} out of 100 on this street.`, street: STREETS[s.id].toLowerCase() });
  for (const p of a.byPosition.filter((x) => x.n >= MIN_GROUP)) add({ name: `Playing from ${p.name}`, blurb: `You score ${p.score} out of 100 from this seat.`, street: "preflop", seats: seatsOf(null, p.name), hero: [p.name] });
  return out.slice(0, 4);
}
