// Counts what size-late.mjs wrote. Plan, rule and limits: SIZE-LATE.md
//   node bot/eval/size-late-count.mjs today FILE...        today's size marks against the finer solves
//   node bot/eval/size-late-count.mjs choose FILE...       the family of rules, on the choosing half only
//   node bot/eval/size-late-count.mjs rehearse FILE...     the same as judge, on the choosing half
//   WEB=... node bot/eval/size-late-count.mjs river FILE...   marks for the PLAY on rivers as grade() gives them, on all spots of the files (RIVER-RIGHT.md)
//   node bot/eval/size-late-count.mjs judge FILE...        the rule in the app (trainer/web/js/size-mark.js), on the judging half only
import fs from "node:fs";
const web = new URL(process.env.WEB || "../../trainer/web/js/", import.meta.url); // WEB=file:///.../trainer/web/js/ : the rules of another version of the app
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
const M = await import(new URL("model.js", web));
const { COMBOS, parse } = await import(new URL("cards.js", web));

const sum = (l) => l.reduce((a, b) => a + b, 0);
const EVEN = 0.005; // the loss up to which a size is right in the finer solve
const LARGE = 0.025;
const pct = (x, n = 2) => (Number.isFinite(x) ? `${(100 * x).toFixed(n)}%` : "-");

/** The decision of one hand as grade() wants it. */
export function decisionOf(r, row, [c, , freq, ev]) {
  const t = sum(freq) || 1;
  return { street: r.street, board: parse(r.board), pot: row.pot, toCall: Math.min(row.call, row.stacks[row.p]), acts: row.a, freq: freq.map((x) => x / t), ev, exploit: row.exploit,
    ...(r.turnActs && { trail: r.turnActs.map((a, k) => ({ street: 2, p: k % 2, a })) }),
    view: { exploit: row.exploit, rare: row.rare, player: row.p, street: r.street, source: "live" }, seats: [0, 1].map((p) => ({ stack: row.stacks[p], bet: row.bets[p] })), hero: { seat: row.p, cards: COMBOS[c] } };
}
/** Sizes of the same play that count: an all-in too, but for one deeper than DEEP on a river, which is no best size. */
export const sizesOf = (d, i) => { const deep = M.deepOnes(d); return d.acts.map((_, j) => j).filter((j) => d.acts[j].t === d.acts[i].t && !deep.includes(j)); };
/** What today's grade says of the size. */
function today(d, i) {
  const [kind, full] = [M.grade(d, i, { simple: true }), M.grade(d, i)];
  if (!M.counts(kind) || kind.score < 100 || !M.counts(full)) return "unsure";
  return full.score < 100 ? "wrong" : "fine";
}
const near = (a, b) => a.t === b.t && ((!a.to && !b.to) || !!a.allin && !!b.allin || (!!b.to && Math.abs(b.to / a.to - 1) < 0.02));

/** Every size a player could choose where the play is right: [{...}]. `rule(d, i, x)` gives the mark. */
export function plays(recs, ref, { all = false } = {}) {
  const out = [];
  for (const r of recs) for (const row of r.rows) {
    if (!all && !row.dealt) continue;
    const f = row[ref];
    if (!f) { if (r.done?.[ref]) out.push({ r, row, lost: true, w: 1 }); continue; } // not solved yet: not counted
    const at = row.a.map((a) => f.a.findIndex((b) => near(a, b)));
    const by = new Map(f.hands.map((h) => [h[0], h]));
    const held = sum(row.app.map((h) => h[1]));
    for (const h of row.app) {
      const d = decisionOf(r, row, h);
      const g = by.get(h[0]);
      const base = Math.max(d.toCall > 0 ? M.price(d).win : d.pot, 1);
      const mine = d.acts.map((_, i) => i).filter((i) => M.isAggro(d.acts[i]) && d.acts.filter((a) => a.t === d.acts[i].t).length > 1);
      for (const i of mine) {
        const own = sizesOf(d, i);
        const kind = M.grade(d, i, { simple: true });
        const x = { r, row, d, i, w: h[1] / held / mine.length, own, kindOk: M.counts(kind) && kind.score === 100, today: today(d, i) };
        const best = own.length ? Math.max(...own.map((j) => d.ev[j])) : -Infinity;
        x.top = own.find((j) => d.ev[j] === best);
        x.loss = Math.max(0, best - d.ev[i]) / base;
        x.share = d.freq[i] / (sum(d.acts.map((a, j) => (a.t === d.acts[i].t ? d.freq[j] : 0))) || 1);
        x.freq = d.freq[i];
        if (!g || at[i] < 0 || own.some((j) => at[j] < 0) || !own.length || f.rare < 0.01) x.unknown = true;
        else {
          const theirs = own.map((j) => g[3][at[j]]);
          x.ref = Math.max(0, Math.max(...theirs) - g[3][at[i]]) / base;
          x.refAll = Math.max(0, Math.max(...f.a.map((a, j) => (a.t === d.acts[i].t ? g[3][j] : -Infinity))) - g[3][at[i]]) / base;
          const fav = Math.max(...own.map((j) => g[2][at[j]]));
          x.right = x.ref < EVEN || g[2][at[i]] >= 0.15 || (fav > 0.02 && g[2][at[i]] >= fav - 1e-6);
        }
        out.push(x);
      }
    }
  }
  return out;
}
/** The same for today's marks of the kind of play (`whole` false) or of the whole answer, size and all: every choice of every hand. Any size of the finer solve speaks for its kind. */
export function marks(recs, ref, whole) {
  const out = [];
  for (const r of recs) for (const row of r.rows) {
    const f = row[ref];
    if (!row.dealt || !f) continue;
    const by = new Map(f.hands.map((h) => [h[0], h]));
    const held = sum(row.app.map((h) => h[1]));
    for (const h of row.app) {
      const [d, g] = [decisionOf(r, row, h), by.get(h[0])];
      if (!g) continue;
      const base = Math.max(d.toCall > 0 ? M.price(d).win : d.pot, 1);
      const groups = whole ? d.acts.map((a, i) => ({ i, a: [f.a.findIndex((b) => near(a, b))] })) : M.byKind(d).map((k) => ({ i: k.i, a: f.a.map((_, j) => j).filter((j) => M.kindOf(f.a[j]) === k.kind) }));
      if (groups.some((k) => !k.a.length || k.a[0] < 0)) continue;
      const [ev, fr] = [groups.map((k) => Math.max(...k.a.map((j) => g[3][j]))), groups.map((k) => sum(k.a.map((j) => g[2][j])))];
      const all = Math.max(...g[3]);
      const mine = M.byKind(d);
      groups.forEach((k, n) => {
        const m = M.grade(d, k.i, { simple: !whole });
        const lost = (Math.max(...d.ev) - (whole ? d.ev[k.i] : Math.max(...mine[n].all.map((j) => d.ev[j])))) / base;
        const ref = Math.max(0, all - ev[n]) / base;
        out.push({ r, row, d, i: k.i, w: h[1] / held / groups.length, kindOk: true, own: [], top: 0, freq: whole ? d.freq[k.i] : sum(mine[n].all.map((j) => d.freq[j])), loss: Math.max(0, lost), unknown: f.rare < 0.01, ref, refAll: ref, right: ref < EVEN || fr[n] >= 0.15 || (Math.max(...fr) > 0.02 && fr[n] >= Math.max(...fr) - 1e-6), today: !M.counts(m) ? "unsure" : m.score < 100 ? "wrong" : "fine" });
      });
    }
  }
  return out;
}
/** {given, false, large, wrongFalse, unknown, share} of some marks, and the error of `false` by flops. `mark(x)`. */
export function count(xs, mark, part = () => true) {
  const flops = {};
  for (const x of xs) {
    const k = (flops[x.r.flop + x.r.pot] ??= { all: 0, open: 0, given: 0, bad: 0, large: 0, wrong: 0, wrongBad: 0, wrongLarge: 0, unknown: 0, badAll: 0, slight: 0 });
    if (x.lost) { k.unknown += x.w, k.given += x.w; continue; }
    if (!part(x)) continue;
    k.all += x.w;
    if (x.kindOk) k.open += x.w;
    const m = x.kindOk ? mark(x) : "unsure";
    if (m === "unsure") continue;
    k.given += x.w;
    if (x.unknown) { k.unknown += x.w; continue; }
    const bad = (m === "wrong") === x.right;
    if (m === "wrong") k.wrong += x.w;
    if (m === "fine" && x.refAll >= EVEN) k.badAll += x.w;
    if (!bad) continue;
    k.bad += x.w;
    if (m === "wrong") k.wrongBad += x.w;
    if (m === "fine" && x.ref < 0.01) k.slight += x.w;
    if ((m === "fine" ? x.ref : x.loss) >= LARGE) (k.large += x.w), m === "wrong" && (k.wrongLarge += x.w);
  }
  const l = Object.values(flops);
  const tot = (key, skip = -1) => sum(l.map((k, i) => (i === skip ? 0 : k[key])));
  const rate = (a, b) => { const at = (s) => tot(a, s) / tot(b, s); const m = at(-1); const j = l.map((_, i) => at(i)).filter(Number.isFinite); return [m, Math.sqrt(((j.length - 1) / j.length) * sum(j.map((y) => (y - m) ** 2)))]; };
  return { flops: l.length, all: tot("all"), marked: tot("given") / tot("all"), ofOpen: tot("given") / tot("open"), wrong: tot("wrong") / tot("given"), bad: rate("bad", "given"), large: rate("large", "given"), wrongBad: rate("wrongBad", "wrong"), unknown: tot("unknown") / tot("given"), badAll: tot("badAll") / tot("given"), slight: tot("slight") / tot("given") };
}
export const passes = (c, k = 1) => c.bad[0] + c.bad[1] <= 0.015 * k && c.large[0] <= 0.003 * k && !(c.wrongBad[0] > 0.05 * k) && !(c.unknown > 0.05);
export const line = (c) => `${String(c.flops).padStart(4)} flops | marked ${pct(c.marked, 0)} of answers with sizes, ${pct(c.ofOpen, 0)} of those where the play is right; ${pct(c.wrong, 1)} of them "wrong" | false ${pct(c.bad[0])} +- ${pct(c.bad[1])} | large ${pct(c.large[0])} +- ${pct(c.large[1])} | "wrong" that are false ${pct(c.wrongBad[0], 1)} +- ${pct(c.wrongBad[1], 1)} | unknown ${pct(c.unknown, 1)} | "fine" false by all sizes ${pct(c.badAll)}, "fine" losing only .5 to 1% ${pct(c.slight)}`;

export const GROUPS = {
  "too small": (x) => x.d.acts[x.i].to < x.d.acts[x.top]?.to, "too big": (x) => x.d.acts[x.i].to > x.d.acts[x.top]?.to, "the best": (x) => x.i === x.top,
  "all-in": (x) => !!x.d.acts[x.i].allin, "not all-in": (x) => !x.d.acts[x.i].allin, bet: (x) => x.d.acts[x.i].t === "b", raise: (x) => x.d.acts[x.i].t === "r",
  "used < 2%": (x) => x.freq < 0.02, "2 to 15%": (x) => x.freq >= 0.02 && x.freq < 0.15, "15% and more": (x) => x.freq >= 0.15,
  "loss < .5%": (x) => x.loss < 0.005, ".5 to 1.5%": (x) => x.loss >= 0.005 && x.loss < 0.015, "1.5 to 2.5%": (x) => x.loss >= 0.015 && x.loss < 0.025, "2.5 to 5%": (x) => x.loss >= 0.025 && x.loss < 0.05, "5% and more": (x) => x.loss >= 0.05,
};
/** The deals of these files, with their finer solves (FILE.A.jsonl, FILE.B.jsonl, or in parts) put beside each decision. */
export function read(files, half) {
  const rows = (f) => fs.readFileSync(f, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l));
  const out = [];
  for (const f of files) {
    const [dir, stem] = [f.slice(0, f.lastIndexOf("/") + 1) || "./", f.slice(f.lastIndexOf("/") + 1).replace(/\.jsonl$/, "")];
    const by = new Map(rows(f).map((r) => [[r.seed, r.half, r.street, r.i].join("|"), r]));
    for (const g of fs.readdirSync(dir).filter((x) => x.startsWith(stem + ".") && /\.[AB](\.\d+)?\.jsonl$/.test(x))) for (const x of rows(dir + g)) {
      const r = by.get(x.key);
      if (r) (r.done ??= {})[x.ref] = true, r.rows.forEach((row, k) => (row[x.ref] = x.rows[k] || null));
    }
    out.push(...by.values());
  }
  return out.filter((r) => r.half !== "dry" && (!half || r.half === half));
}
/** The candidate of the family with these three numbers. */
export const ruleOf = ([W, F, Q]) => (x) => {
  if (!x.own.includes(x.i)) return x.freq < 0.15 && x.loss >= Math.max(W, M.margin(x.d)) ? "wrong" : "unsure";
  if (x.freq < 0.15 && x.loss >= Math.max(W, M.margin(x.d))) return "wrong";
  return x.loss <= F || x.freq >= Q ? "fine" : "unsure";
};

const [, me, job, ...files] = process.argv;
if (process.argv[1]?.endsWith("size-late-count.mjs") && job === "river") {
  const recs = read(files).filter((r) => r.street === 3);
  const way = (r) => r.turnActs.map((a) => a.t).join("");
  const led = (r) => !["xx", "xbc"].includes(way(r));
  console.log(recs.length, "rivers;", recs.filter(led).length, "after a turn bet of the first player or a raise");
  for (const ref of ["A", "B"]) {
    const xs = marks(recs, ref, false);
    const say = (n, l) => { const c = count(l, (x) => x.today); console.log(ref, n.padEnd(24), line(c), c.bad[0] + c.bad[1] <= 0.015 && c.large[0] <= 0.003 ? "within the limits" : "OVER"); };
    say("ALL MARKS GIVEN", xs);
    const c = count(xs, (x) => (x.today !== "unsure" && ((M.kindOf(x.d.acts[x.i]) === "raise" && x.d.toCall > 0) || (x.today === "fine" && x.freq < 0.4)) ? "unsure" : x.today));
    console.log(ref, "THE FALLBACK".padEnd(24), line(c), c.bad[0] + c.bad[1] <= 0.015 && c.large[0] <= 0.003 ? "within the limits" : "OVER");
    say("  after such a turn", xs.filter((x) => led(x.r)));
    say("  after other turns", xs.filter((x) => !led(x.r)));
    for (const [n, f] of [["no bet yet", (x) => !(x.d.toCall > 0)], ["facing a bet", (x) => x.d.toCall > 0]]) say("  " + n, xs.filter((x) => !led(x.r) && f(x)));
    for (const k of ["fold", "check", "call", "raise"]) say("  " + k, xs.filter((x) => !led(x.r) && M.kindOf(x.d.acts[x.i]) === k));
    if (ref === "B") {
      const hands = new Map();
      for (const x of xs) if (!led(x.r)) { const h = hands.get(x.row.dealt && x.d) || { w: 0, top: 0, is: "" }; h.w += x.w; if (x.freq >= h.top) (h.top = x.freq), (h.is = x.today); hands.set(x.d, h); }
      const l = [...hands.values()];
      console.log("the solver's favourite play has a mark for", pct(sum(l.filter((h) => h.is !== "unsure").map((h) => h.w)) / sum(l.map((h) => h.w)), 1), "of the hands");
    }
  }
  process.exit(0);
}
if (process.argv[1]?.endsWith("size-late-count.mjs")) {
  const recs = read(files, { choose: "choose", judge: "judge", rehearse: "choose", today: process.env.HALF || "choose" }[job]);
  for (const [street, ref] of [[2, "A"], [3, "A"], [3, "B"]]) {
    const mine = recs.filter((r) => r.street === street);
    if (!mine.length) continue;
    console.log(`\n== ${street === 2 ? "Turn" : "River"}, ${ref}: ${mine.length} deals`);
    const xs = plays(mine, ref);
    if (job === "today") {
      for (const [n, m] of [["today", (x) => x.today]]) {
        const c = count(xs, m);
        console.log(n.padEnd(14), line(c), passes(c) ? "PASS" : "FAIL");
        for (const [g, f] of Object.entries(GROUPS)) console.log("  " + g.padEnd(12), line(count(xs, m, (x) => !x.lost && f(x))));
        console.log("  every decision of the street", line(count(plays(mine, ref, { all: true }), m)));
      }
      for (const [n, whole] of [["KIND of play", false], ["WHOLE answer", true]]) {
        const ys = marks(mine, ref, whole);
        const c = count(ys, (x) => x.today);
        console.log(n.padEnd(14), line(c), c.bad[0] + c.bad[1] <= 0.015 && c.large[0] <= 0.003 ? "within 1.5 / 0.3" : "OVER 1.5 / 0.3");
        for (const g of ["used < 2%", "2 to 15%", "15% and more", "loss < .5%", ".5 to 1.5%", "1.5 to 2.5%", "2.5 to 5%", "5% and more"]) console.log("  " + g.padEnd(12), line(count(ys, (x) => x.today, GROUPS[g])));
      }
      const hero = xs.filter((x) => !x.lost && COMBOS[x.r.hero].every((c) => x.d.hero.cards.includes(c)));
      console.log("  only the hand dealt", line(count(hero, (x) => x.today)));
    } else if (job === "judge" || job === "rehearse") {
      const { sizeMark } = await import(process.env.MARK || new URL("size-mark.js", web));
      const m = (x) => sizeMark(x.d, x.i).mark;
      const c = count(xs, m);
      console.log("the rule", line(c), passes(c) ? "PASS" : "FAIL");
      for (const [g, f] of Object.entries(GROUPS)) console.log("  " + g.padEnd(12), line(count(xs, m, (x) => !x.lost && f(x))));
      console.log("  every decision of the street", line(count(plays(mine, ref, { all: true }), m)));
      // The play itself, by the lines that are live, and by the fallback named in the plan.
      const ys = marks(mine, ref, false);
      const from = (W) => (x) => (x.today === "wrong" && x.loss < W ? "unsure" : x.today);
      for (const W of street === 2 ? [M.TURN_WRONG, 0.05] : [M.RIVER_WRONG, 0.08]) { const k = count(ys, from(W)); console.log(`the PLAY, wrong from ${pct(W, 0)}`, line(k), k.bad[0] + k.bad[1] <= 0.015 && k.large[0] <= 0.003 ? "PASS" : "FAIL"); }
    }
  }
  if (job === "choose") for (const street of [2, 3]) {
    const mine = recs.filter((r) => r.street === street);
    const refs = (street === 2 ? ["A"] : ["A", "B"]).map((k) => plays(mine, k));
    const good = [];
    for (const W of [0.005, 0.01, 0.015, 0.02, 0.025, 0.03, 0.04, 0.05, 0.06, 0.08]) for (const F of [0, 0.0005, 0.001, 0.002, 0.003, 0.005, 0.0075, 0.01]) for (const Q of [0.15, 0.25, 0.4, 0.6, 1.01]) {
      const cs = refs.map((xs) => count(xs, ruleOf([W, F, Q])));
      good.push({ k: [W, F, Q], cs, ok: cs.every((c) => passes(c, 2 / 3)), m: cs[0].marked });
    }
    console.log(`\n== ${street === 2 ? "Turn" : "River"}: ${good.filter((x) => x.ok).length} of ${good.length} meet the limits with a third to spare`);
    for (const x of good.filter((y) => y.ok).sort((a, b) => b.m - a.m).slice(0, 8)) console.log(JSON.stringify(x.k), x.cs.map(line).join("\n    "));
    if (!good.some((x) => x.ok)) for (const x of good.sort((a, b) => a.cs[0].bad[0] - b.cs[0].bad[0]).slice(0, 5)) console.log("no:", JSON.stringify(x.k), x.cs.map(line).join("\n    "));
  }
}
