// Every verdict on a tapped reason, held against facts that are worked out here from the solver's data without reasons.js, because.js
// or plain.js: truth() in claims.mjs (after the flop), pre-claims.mjs (before it) and multi-claims.mjs (several players).
//   node test/tutor/reason-verdicts.mjs [hands per drill] [seed] [drill,drill]    the numbers, and a few verdicts as they read
import { load, model, stop } from "./app.mjs";
import { truth } from "./claims.mjs";
import { preTruth } from "./pre-claims.mjs";
import { truth as multiTruth } from "./multi-claims.mjs";
import { met } from "./plain-multi-claims.mjs";
import { deal, say } from "./reasons.mjs";
const C = await load("cards.js");
const { strength } = await load("dealer.js");
export const R = await load("reasons.js");
const kind = model.kindOf;
const W = (l) => l.reduce((a, x) => a + x[1], 0);
const E = 0.012; // the two sides count ties and rare hands a little differently

/** How many next cards make a straight or a flush that is the player's and not the board's. */
function outs(d) {
  if (d.street === 3) return 0;
  const seen = [...d.hero.cards, ...d.board];
  const big = (l) => {
    const suits = [0, 0, 0, 0];
    const ranks = new Set(l.map((c) => (suits[c & 3]++, c >> 2)));
    if (ranks.has(12)) ranks.add(-1);
    return suits.some((n) => n >= 5) || [...ranks].some((r) => [1, 2, 3, 4].every((k) => ranks.has(r + k)));
  };
  let n = 0;
  if (big(seen)) return 0;
  for (let c = 0; c < 52; c++) if (!seen.includes(c)) n += +(big([...seen, c]) && !big([...d.board, c]));
  return n;
}

const FACTS = {
  /** id -> true, false, or null for "cannot say". Plain halves, no margins: a verdict has to be on the right side of them. */
  async post(d, i) {
    const t = await truth(d);
    if (!t) return null;
    const bets = Object.entries(t.bets).map(([j, b]) => ({ j: +j, ...b }));
    const real = bets.filter((b) => b.eqStay !== null);
    const own = t.bets[i];
    const over = t.theirs.filter(([c]) => t.ahead(c) < 0);
    const gone = own && over.length ? W(own.folds.filter(([c]) => t.ahead(c) < 0)) / W(over) : 0;
    const last = d.seats.map((s, j) => j).filter((j) => !d.seats[j].folded).at(-1) === d.hero.seat;
    const all = (f) => (real.length ? (real.every(f) ? true : real.every((b) => !f(b)) ? false : null) : null);
    const later = !!t.call?.later;
    const kept = t.call?.kept;
    return {
      ahead: t.beats > 0.5, behind: t.beats < 0.5, range: t.range.equity > 0.5, "their-range": t.range.equity < 0.5,
      "worse-call": own && (own.fold > 0.96 ? false : own.beatsStay > 0.5 - E), "better-fold": own && gone >= 0.2 && own.foldsBetter > 0.15,
      "folds-pay": own && own.fold > own.need, protect: own && !t.river && t.beats > 0.45 && own.fold >= 0.05 && own.foldsEq >= 0.1,
      "better-call": all((b) => b.beatsStay < 0.5 + E), "raise-better": all((b) => b.beatsStay < 0.5 + E), "no-folds": all((b) => b.fold < b.need),
      chase: all((b) => b.worseFold > 0.42), "raise-worse": all((b) => b.worseFold > 0.42), raised: all((b) => b.raise >= 0.08 && b.eqRaise < 0.42),
      showdown: t.beats > 0.22, trap: last ? false : t.check ? t.check.bets > 0.2 && t.check.beats > 0.45 : null, free: last && !t.river,
      price: t.need === null ? null : t.equity > t.need, "price-bad": t.need === null ? null : t.equity < t.need,
      "worse-bets": t.need === null ? null : t.beats > t.need, "few-worse": t.need === null ? null : t.beats < t.need,
      "win-later": t.need === null ? null : later && kept > t.equity - 0.01, "more-bets": t.need === null ? null : later && kept < t.equity,
      draw: outs(d) >= 3, nothing: t.made.group < 2 && outs(d) < 3,
    };
  },
  async pre(d, i) {
    const t = await preTruth(d);
    const eq = t.equity ?? t.priced ?? null; // the small blind first in calls against the big blind alone
    const r = t.raise;
    const inn = [...t.inn, ...t.behind];
    const last = inn.every((j) => j < d.hero.seat) ? true : t.seat > d.hero.seat ? false : null;
    const call = t.ev?.call ?? null;
    const has = r && r.eq !== null;
    return {
      ahead: t.equity === null ? null : t.equity > 0.5, behind: t.equity === null ? null : t.equity < 0.5,
      price: t.need === null || eq === null ? null : eq > t.need, "price-bad": t.need === null || eq === null ? null : eq < t.need,
      "folds-pay": has ? r.fold > r.need : null, "no-folds": has ? r.fold < r.need : null, "ahead-called": has ? r.eq > 0.475 : null, "better-call": has ? r.eq < 0.475 : null, "raise-better": has ? r.eq < 0.475 : null,
      "two-ways": has ? r.full > 0 : null, "few-behind": t.behind.length <= 3, "many-behind": t.behind.length >= 2, position: last, "act-first": last === null ? null : !last, closing: !t.behind.length, free: d.toCall <= 0,
      playable: call === null || t.equity === null ? null : t.equity < t.need && call > 0, "plays-badly": call === null || t.equity === null ? null : t.equity > t.need && call < 0,
    };
  },
  async multi(d, i) {
    const t = multiTruth(d);
    const v = t.v;
    const seen = [...d.hero.cards, ...d.board];
    const aggro = d.acts.map((_, j) => j).filter((j) => model.isAggro(d.acts[j])).sort((x, y) => d.ev[y] - d.ev[x])[0];
    const j = model.isAggro(d.acts[i]) ? i : aggro;
    const b = j === undefined ? null : met(d, j);
    const risk = j === undefined ? 0 : d.acts[j].to - v.bets[v.p];
    // Nobody has a better hand: every opponent's cards drawn at random from what they hold, without a card twice.
    const now = best(d, t.foes);
    let after = null;
    const x = d.acts.findIndex((a) => a.t === "x");
    if (x >= 0) {
      let left = 1;
      for (let p = [...v.path, x]; ; ) {
        const n = v.from.node(v.k, p);
        const c = n?.acts.findIndex((a) => a.t === "x");
        if (!n || n.p === v.p || !(c >= 0) || n.board.length !== v.board.length) break;
        let [all, bet] = [0, 0];
        for (const [q, h] of n.hands) if (!C.COMBOS[q].some((y) => seen.includes(y))) (all += n.reach[n.p][q]), (bet += n.reach[n.p][q] * n.acts.reduce((s, a, k) => s + (model.isAggro(a) ? h.freq[k] : 0), 0));
        left *= 1 - bet / all;
        p = [...p, c];
      }
      after = 1 - left;
    }
    const river = d.street === 3;
    return {
      ahead: now > 0.5, behind: now < 0.5, "worse-call": b && b.less > 0.5 && b.less > b.more, "better-call": b && b.more > 0.5 && b.more > b.less, "better-fold": b && b.gone > 0.25,
      "folds-pay": b?.all == null ? null : b.all > risk / (risk + d.pot), "no-folds": b?.all == null ? null : b.all < risk / (risk + d.pot),
      protect: river || now < 0.5 ? false : null, price: t.need === null ? null : t.eq[0] > t.need, "price-bad": t.need === null ? null : t.eq[0] < t.need,
      "many-behind": t.behind.length >= 1, closing: !t.behind.length, free: !t.behind.length && !river, called: t.called > 0, crowd: t.foes.length >= 2, draw: outs(d) >= 3, nothing: C.read(d.hero.cards, d.board).group < 2 && outs(d) < 3, trap: !t.behind.length ? false : after === null ? null : after > 0.3 && now > 0.5,
    };
  },
};
function best(d, foes, n = 4000) {
  const v = d.multi.node;
  const seen = new Set([...d.hero.cards, ...d.board]);
  const me = strength([...seen]);
  const from = foes.map((q) => {
    let t = 0;
    const l = [];
    v.reach[q].forEach((w, c) => w > 0 && !C.COMBOS[c].some((x) => seen.has(x)) && l.push([c, (t += w), strength([...C.COMBOS[c], ...d.board]) > me]));
    return { l, t };
  });
  let [a, ok, s] = [0, 0, 7];
  const rnd = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0), s / 2 ** 32);
  for (let k = 0; k < 20 * n && a < n; k++) {
    const used = new Set();
    let [fine, lost] = [true, false];
    for (const { l, t } of from) {
      const x = rnd() * t;
      const h = l.find((y) => y[1] >= x);
      if (C.COMBOS[h[0]].some((y) => used.has(y))) { fine = false; break; }
      C.COMBOS[h[0]].forEach((y) => used.add(y));
      lost ||= h[2];
    }
    if (fine) a++, (ok += +!lost);
  }
  return ok / a;
}

/** All verdicts on one decision, with what is wrong with them. */
export async function check(d) {
  const mode = d.multi ? "multi" : d.street ? "post" : "pre";
  const out = [];
  const faults = [];
  for (let i = 0; i < d.acts.length; i++) {
    const g = model.grade(d, i);
    const offered = R.offered(d, i);
    const l = offered.map((o, at) => ({ ...R.judge(d, i, o.id), text: o.text, at }));
    const bad = (why, x) => faults.push(`${why}: ${say(d).replace(/\n\s*/g, " / ")} -> ${model.actLabel(d.acts[i])} (${g.grade}) ${x ? `${x.id} = ${x.v}: ${x.say}` : ""}`);
    if (l.length < 4 || l.length > 6 || new Set(l.map((x) => x.id)).size !== l.length) bad(`${l.length} reasons`);
    const same = kind(d.acts[i]) === kind(d.acts[model.mainOf(d)]);
    // A tie has no grade, but its reasons are true or not all the same (reasons.js). Where only the size is open the play is right, and the reasons for it are judged: against the facts here, too.
    const sure = (model.counts(g) || !!g.tied || !!g.anySize) && !d.rough && !d.proxy;
    const facts = sure ? await FACTS[mode](d, i) : null;
    for (const x of l) {
      if (!x.say || /undefined|NaN|null|—|\d\.\d{3}/.test(x.say)) bad("words", x);
      if (!sure) { if (x.v !== "unknown") bad("verdict on an uncertain answer", x); continue; }
      if (x.v === "main" && g.score !== 100 && !same) bad("main reason for a wrong play", x);
      if (x.v === "unknown" || !facts) continue;
      const f = facts[x.id];
      if (typeof f !== "boolean") { if (f === null) bad("nothing to hold it against", x); continue; }
      if (f !== (x.v !== "wrong")) bad("not so", x);
    }
    out.push({ i, g, l, sure, right: g.score === 100, fit: g.score === 100 || same, kind: `${mode} ${kind(d.acts[i])}`, matters: R.matters(d, i) });
  }
  return { out, faults };
}
export async function survey(per, seed, ids) {
  const s = { hands: 0, answers: 0, uncertain: 0, v: { main: 0, minor: 0, wrong: 0, unknown: 0 }, right: { n: 0, main: 0, wrong: 0 }, kinds: {}, place: {}, long: 0, mains: 0, faults: [], shown: [] };
  for await (const { d } of deal(per, seed, ids)) {
    const { out, faults } = await check(d);
    s.hands++;
    s.faults.push(...faults);
    for (const o of out) {
      if (!o.sure) { s.uncertain++; continue; }
      s.answers++;
      for (const x of o.l) s.v[x.v]++;
      if (o.right) {
        const k = (s.kinds[o.kind] ??= { n: 0, main: 0 });
        const main = o.l.filter((x) => x.v === "main");
        s.right.n++, k.n++;
        if (main.length) s.right.main++, k.main++;
        if (o.l.some((x) => x.v === "wrong")) s.right.wrong++;
        for (const x of main) {
          s.mains++, (s.place[`${x.at + 1} of ${o.l.length}`] = (s.place[`${x.at + 1} of ${o.l.length}`] || 0) + 1);
          if (o.l.every((y) => y.text.length <= x.text.length)) s.long++;
        }
      }
      s.shown.push({ d, o });
    }
  }
  return s;
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  const s = await survey(+process.argv[2] || 6, +process.argv[3] || 1, process.argv[4]?.split(","));
  const { shown, faults, ...rest } = s;
  console.log(JSON.stringify(rest, null, 1), `\n${faults.length} faults\n${faults.slice(0, 40).join("\n")}`);
  // Not picked: at even steps through the answers, the first reason offered.
  for (let k = 0; k < 5; k++) { const { d, o } = shown[Math.floor(((k + 0.5) * shown.length) / 5)]; const x = o.l[0]; console.log(`\n${say(d)}\n  ${model.actLabel(d.acts[o.i])} (${o.g.grade}), "${x.text}" -> ${x.v}: ${x.say}${o.matters ? ` What matters: ${o.matters}.` : ""}`); }
  await stop();
  process.exit(0);
}
