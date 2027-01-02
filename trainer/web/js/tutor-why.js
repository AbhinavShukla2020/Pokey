// Why the solver plays a hand the way it does, worked out from the solution so that nobody has to guess.
//
//   reasons(d, chosen)      -> {lines: [string], data} for a solved decision
//   openFacts(d, table)     -> [string] for a spot without a solution, three or more players above all
//
// `lines` go to the tutor as facts. `data` holds the same numbers for tests. No page elements here.
import { foldsAnyway, notAllWon } from "./realise.js";
import { bb, pct, sum } from "./util.js";
import { CLASS, COMBOS, RANKS, className, classOf, combo, listed, name, prettyAll, pretty, rank, read, suit, symbol } from "./cards.js";
import { levelOf } from "./bb-exact.js";
import { byChart, onChart } from "./tsolver.js";
import { openOf } from "./close-opens.js";
import { grade, kindOff, unagreed, deepOnes, isHint, SEATS, STREETS, actLabel, isAggro, preflopMix, price, readPreKey, byRanges, margin, slight, wrongLine, rangesSay } from "./model.js";
import { strength } from "./dealer.js";
import { WORTH, aimOf, seen } from "./because.js";
import { chartFamily, outOfOrder, opponent, optionNames, rangeText } from "./tutor-facts.js";

const ask = async (q) => (await import("./engine.js")).equity(q);
const kind = (a) => (a.t === "f" ? "fold" : a.t === "x" ? "check" : a.t === "c" ? "call" : a.t === "r" ? "raise" : "bet");
const top = (q) => q.indexOf(Math.max(...q));
const share = (x) => (x > 0 && x < 0.01 ? "<1%" : pct(x));
const and = (a) => (a.length < 2 ? a.join("") : a.slice(0, -1).join(", ") + " and " + a[a.length - 1]);
const two = (x) => (Math.abs(x) < 0.005 ? "0" : x.toFixed(2));
const has = (c, cards) => COMBOS[c].some((x) => cards.includes(x));
const list = listed;

/* ---------- words for groups of hands ---------- */

/** "second pair (A8s, 87s), gutshots (QJs)": what a weighted set of combos mostly is. */
function kinds(items, board, most = 3) {
  const by = new Map();
  let all = 0;
  for (const [c, w] of items) {
    const r = read(COMBOS[c], board);
    const dr = r.group < 3 && r.draws.find((x) => x.k !== "backdoor");
    const k = dr ? dr.k : { "no pair": "nothing", "two overcards": "overcards" }[r.cat] || r.cat;
    const x = by.get(k) || by.set(k, { w: 0, eg: new Map() }).get(k);
    x.w += w;
    x.eg.set(CLASS[c], (x.eg.get(CLASS[c]) || 0) + w);
    all += w;
  }
  if (!all) return "none";
  return [...by].sort((a, b) => b[1].w - a[1].w).filter(([, x], i) => i < most && x.w > all * 0.06)
    .map(([k, x]) => `${k} ${pct(x.w / all)} (${[...x.eg].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([q]) => className(q)).join(", ")})`).join(", ");
}

/** A set of cards said briefly: "any heart, any ten, 9♠". */
function cardWords(set, deck) {
  const left = new Set(set);
  const out = [];
  for (let s = 0; s < 4; s++) {
    const all = deck.filter((c) => suit(c) === s);
    const mine = all.filter((c) => left.has(c));
    // A suit is worth naming only when it matters more than the ranks do.
    if (mine.length >= 6 && mine.length >= all.length * 0.8 && mine.length > left.size * 0.34) (out.push("any " + symbol(all[0])), mine.forEach((c) => left.delete(c)));
  }
  for (let r = 12; r >= 0; r--) {
    const all = deck.filter((c) => rank(c) === r);
    const mine = all.filter((c) => left.has(c));
    if (!mine.length) continue;
    const rest = all.filter((c) => set.includes(c));
    if (rest.length === all.length) out.push("any " + (RANKS[r] === "T" ? "10" : RANKS[r]));
    else out.push(...mine.map(pretty));
  }
  return out.length > 9 ? out.slice(0, 9).join(", ") + " and a few more" : out.join(", ");
}

/* ---------- after the flop ---------- */

const STRONG = 0.8;

async function postflop(d, chosen) {
  const v = d.view;
  const me = v.player;
  const cards = d.hero.cards;
  const hc = combo(...cards);
  const board = v.board;
  const text = board.map(name).join("");
  const opp = opponent(d).name;
  const names = optionNames(d);
  const foe = v.reach[1 - me];
  const open = list(foe); // before our own two cards are taken out
  const theirs = open.filter(([c]) => !has(c, cards));
  const lines = [];
  const data = { options: [] };
  if (!theirs.length) return { lines, data };

  // Each of their hands against ours: equity to the river, and who is ahead right now.
  const vs = new Map((await ask({ a: theirs, b: [[hc, 1]], board: text, combos: true })).combos);
  const mine = strength([...cards, ...board]);
  const ahead = new Map(theirs.map(([c]) => [c, Math.sign(mine - strength([...COMBOS[c], ...board]))]));
  const w = (items) => sum(items.map((x) => x[1]));
  const eqOf = (items) => sum(items.map(([c, x]) => x * (1 - (vs.get(c) ?? 0.5)))) / (w(items) || 1);
  const beat = (items) => sum(items.map(([c, x]) => (x * (1 + ahead.get(c))) / 2)) / (w(items) || 1); // a tie counts half
  data.equity = eqOf(theirs);
  data.beats = beat(theirs);

  // The two ranges.
  const own = list(v.reach[me]);
  const [a, b] = await Promise.all([ask({ a: own, b: open, board: text, combos: true }), ask({ a: open, b: own, board: text, combos: true })]);
  const strong = (items, r) => {
    const e = new Map(r.combos);
    return w(items.filter(([c]) => e.get(c) >= STRONG)) / (w(items) || 1);
  };
  data.range = { equity: a.equity, strong: strong(own, a), theirs: strong(open, b) };
  const gap = a.equity - 0.5;
  const nut = data.range.strong - data.range.theirs;
  lines.push(`Range against range: the player's whole range averages ${pct(a.equity)} equity (${Math.abs(gap) < 0.02 ? "about even" : gap > 0 ? "a range advantage" : `the range advantage is ${opp}'s`}). Very strong hands, with 80% equity or more, are ${pct(data.range.strong)} of the player's range and ${pct(data.range.theirs)} of ${opp}'s (${Math.abs(nut) < 0.03 ? "about equal" : `the nut advantage is ${nut > 0 ? "the player's" : opp + "'s"}`}).`);
  if (!(d.toCall > 0)) lines.push(`${opp}'s range, with the player's own cards taken out, is mostly ${kinds(theirs, board, 6)}.`);
  const level = w(theirs.filter(([c]) => !ahead.get(c))) / w(theirs); // hands that tie, which count half in `beats`
  lines.push(`This hand has ${pct(data.equity)} equity against ${opp}'s range and is ahead of ${level > 0.03 ? `${pct(data.beats - level / 2)} of it right now; ${pct(level)} ties with it` : `${pct(data.beats)} of it right now`}.`);

  const t = d.ev ? top(d.ev) : top(d.freq);
  if (d.proxy) {
    const them = combo(...d.proxy);
    const left = open.filter(([c]) => !has(c, d.proxy));
    data.proxy = left.length ? (await ask({ a: [[them, 1]], b: left, board: text })).equity : null;
    if (data.proxy !== null) lines.push(`${prettyAll(d.proxy)}, whose numbers are shown above, has ${pct(data.proxy)} equity here${Math.abs(data.proxy - data.equity) > 0.08 ? `, so it is a ${data.proxy < data.equity ? "weaker" : "stronger"} hand than the player's and its EVs say little about this one` : ", about as much as the player's hand"}.`);
  }
  let second = null;
  if (d.ev && !d.proxy) {
    const rest = d.ev.map((e, i) => [e, i]).filter(([, i]) => kind(d.acts[i]) !== kind(d.acts[t])).sort((x, y) => y[0] - x[0])[0];
    if (rest) {
      const g = d.ev[t] - rest[0];
      data.margin = g;
      const s = g / d.pot;
      second = rest[1];
      if (deepOnes(d).some((k) => k === t || k === rest[1])) lines.push("One of the two is an all-in for more than two and a half pots. Whether that is right is not settled, whatever the margin says.");
      const open = kindOff(d) || (d.street === 1 && !d.multi && [t, rest[1]].some((k) => unagreed(d, k))); // no grade for reasons that the size of the gap does not touch
      lines.push(open && !isHint(d) ? `With the starting hands we assume, ${names[t]} comes out ahead of ${names[rest[1]]}. Other starting hands could turn that round. So name no gap, and call neither of the two right or wrong.` : isHint(d) ? `Margin, by an estimate only: ${names[t]} comes out ${two(g)} bb ahead of ${names[rest[1]]}. Call neither of the two right or wrong.` : s < slight(d, rest[1]) ? `Margin: ${names[t]} and ${names[rest[1]]} are worth nearly the same (${two(g)} bb apart, ${pct(s, 1)} of the pot), so either is fine.` : `Margin: ${names[t]} is worth ${two(g)} bb more than ${names[rest[1]]}, ${pct(s, 1)} of the pot: ${s < margin(d) || (s < wrongLine(d, rest[1]) && !byRanges(d, s, rest[1])) ? "less than this solution can be off, so call it a lean and neither of the two right or wrong" : s < wrongLine(d, rest[1]) ? `a real edge with these ranges, but one that ${rangesSay(d)}, so do not call ${names[rest[1]]} wrong` : s < 0.03 ? "a small but real edge" : "a clear difference"}.${d.acts[chosen] && chosen !== t && chosen !== rest[1] && d.ev[t] - d.ev[chosen] > g + 0.005 ? ` The player's ${names[chosen]} is further behind, by ${two(d.ev[t] - d.ev[chosen])} bb.` : ""}`);
    }
  }

  // What a bet does: the solver's favourite size, or the best one it passed up, and the player's own.
  const from = d.tree && Array.isArray(d.steps) ? async (i) => (d.tree.has([...d.steps, i]) ? seen(d.tree, [...d.steps, i]) : null) : async () => null;
  const bets = d.acts.map((_, i) => i).filter((i) => isAggro(d.acts[i]));
  const show = [];
  const lead = [...bets].sort((x, y) => (Math.abs(d.freq[y] - d.freq[x]) > 0.02 ? d.freq[y] - d.freq[x] : (d.ev?.[y] || 0) - (d.ev?.[x] || 0)))[0];
  if (lead !== undefined && (!(d.toCall > 0) || d.freq[lead] >= 0.1 || lead === second)) show.push(lead);
  if (bets.includes(chosen) && !show.includes(chosen)) show.push(chosen);
  for (const i of show) {
    const n = await from(i).catch(() => null);
    if (!n || n.player === me) continue;
    const fi = n.acts.findIndex((x) => x.t === "f");
    if (fi < 0) continue;
    const part = (items, f) => items.map(([c, x]) => [c, x * f(n.at(c)?.freq || [])]).filter((x) => x[1] > 0.001);
    const folds = part(theirs, (q) => q[fi] || 0);
    const stay = part(theirs, (q) => 1 - (q[fi] ?? 1));
    const up = part(theirs, (q) => sum(n.acts.map((x, j) => (isAggro(x) ? q[j] || 0 : 0))));
    const known = w(folds) + w(stay);
    if (!known) continue;
    const F = w(folds) / known;
    const free = part(open, (q) => q[fi] || 0);
    const F0 = w(free) / (w(free) + w(part(open, (q) => 1 - (q[fi] ?? 1))) || 1);
    const risk = d.acts[i].to - v.bets[me];
    const worse = stay.filter(([c]) => ahead.get(c) > 0);
    const o = {
      i, fold: F, foldAny: F0, raise: w(up) / known, need: risk / (risk + d.pot), foldsAhead: folds.length ? 1 - beat(folds) : 0, foldsEquity: folds.length ? 1 - eqOf(folds) : 0,
      equity: stay.length ? eqOf(stay) : null, beatsCallers: beat(stay),
    };
    data.options.push(o);
    const say = names[i];
    lines.push(`${say}: ${opp} folds ${share(F)} (a bluff with no equity needs ${pct(o.need)})${o.raise > 0.04 ? ` and raises ${pct(o.raise)} (this hand has ${pct(eqOf(up))} equity against the raises)` : ""}. What folds: ${kinds(folds, board)}.${stay.length ? ` What continues: ${kinds(stay, board, 4)}. Against that this hand has ${pct(o.equity)} equity and is ahead of ${pct(o.beatsCallers)}${worse.length && o.beatsCallers > 0.1 && o.beatsCallers < 0.85 ? `, mostly ${kinds(worse, board, 2)}` : ""}.` : ""}`);
    if (o.equity === null) continue;
    const E = pct(o.equity);
    const G = pct(o.foldsEquity);
    const late = d.street === 3;
    // Exact, later betting included; without a value for this very hand, as if nobody bet again.
    const called = d.ev && !d.proxy && F < 0.99 ? (d.ev[i] - F * d.pot) / (1 - F) : null;
    const aim = (o.aim = aimOf({ fold: F, pot: d.pot, risk, river: late, beats: o.beatsCallers, eq: o.equity, better: o.foldsAhead, foldEq: o.foldsEquity, called }));
    const bluff = aim === "bluff";
    const worst = `${pct(o.beatsCallers)} of what continues is worse now`;
    let what;
    if (aim === "folds") what = `a bet that almost everything folds to, so it wins the pot at once`;
    else if (bluff) what = `${late || o.equity < 0.3 ? "a bluff" : "a semi-bluff"}: it wins mostly by folds, and ${pct(o.foldsAhead)} of the folds are better hands${late ? "" : `, and it still has ${E} when it is not folded to`}. ${F >= o.need + 0.03 ? "It gets more folds than a pure bluff needs" : F <= o.need - 0.03 ? "It gets fewer folds than a pure bluff needs" : "It gets about the folds a pure bluff needs, no more"}`;
    else if (aim === "value") what = `a value bet: ${worst}${late ? "" : `, and it has ${E} equity against that${o.foldsEquity >= 0.25 ? `. It also denies equity: the hands that fold had ${G}` : `. Protection is not the reason: the hands that fold had only ${G} equity`}`}`;
    else if (aim === "deny") what = `mainly protection: it wins mostly by ending the hand now, and the hands that fold had ${G} equity. Against what continues it has ${E}`;
    else if (aim === "wanted") what = `a bet that does not mind a call: with later betting counted it is worth ${two(called)} bb when it is not folded to, more than the ${bb(d.pot)} bb a fold wins. ${worst}`;
    else what = `hard to name: ${worst}, and ${pct(o.foldsAhead)} of what folds is better, so it is neither clear value nor a clear bluff. Give no single purpose for it`;
    o.what = what;
    // What is left to play for afterwards, so that nobody has to work it out.
    const behind = Math.min(...d.seats.map((x, q) => (x.folded ? Infinity : q === d.hero.seat ? x.stack - (d.acts[i].to - v.bets[me]) : x.stack - (d.acts[i].to - v.bets[1 - me]))));
    if (!late && behind > 0.01) lines.push(`If ${say} is called, the pot is ${bb(d.pot + risk + d.acts[i].to - v.bets[1 - me])} bb with ${bb(behind)} bb behind.`);
    lines.push(`For this hand, ${say} is ${what}.${!isAggro(d.acts[t]) && !(d.toCall > 0) && !bluff && !late && o.foldsEquity < 0.25 ? " Checking keeps those weak hands in the pot." : ""}`);
    o.blockers = Math.abs(F - F0) >= WORTH;
    if (bluff && o.blockers) lines.push(`Blockers: holding ${prettyAll(cards)} moves the folds from ${pct(F0)} to ${pct(F)}, which ${F > F0 ? "helps" : "hurts"} the bluff.`);
    else if (bluff) lines.push(`Blockers are not a reason here: the player's cards change the folds by less than 2 points.`);
  }

  // Checking out of position hands the choice over.
  const xi = d.acts.findIndex((x) => x.t === "x");
  if (xi >= 0 && me === 0) {
    const n = await from(xi).catch(() => null);
    if (n && n.player !== me) {
      const bet = theirs.map(([c, x]) => [c, x * sum(n.acts.map((y, j) => (isAggro(y) ? n.at(c)?.freq[j] || 0 : 0)))]).filter((x) => x[1] > 0.001);
      data.checkBet = { bets: w(bet) / w(theirs), beats: beat(bet), equity: eqOf(bet) };
      lines.push(`Check: ${opp} then bets ${pct(data.checkBet.bets)} of the time, and this hand has ${pct(data.checkBet.equity)} equity against those bets${d.street === 3 ? "" : ` (ahead of ${pct(data.checkBet.beats)} of them now)`}.`);
    }
  } else if (xi >= 0 && d.street === 3) lines.push(`Check: showdown, which this hand wins ${pct(data.equity)} of the time.`);

  // Facing a bet: the price, and how much of the equity the hand gets to keep.
  const ci = d.acts.findIndex((x) => x.t === "c");
  if (ci >= 0 && d.toCall > 0) {
    const { need } = price(d);
    const past = theirs.filter(([c]) => ahead.get(c) < 0);
    const under = theirs.filter(([c]) => ahead.get(c) > 0);
    data.call = { need, equity: data.equity, kept: d.ev && !d.proxy ? (d.ev[ci] + d.toCall) / (price(d).win + d.toCall) : null };
    lines.push(`${opp}'s betting range: ${pct(w(past) / w(theirs))} is ahead of this hand now, mostly ${kinds(past, board, 4)}${w(under) > 0.03 * w(theirs) ? `; ${pct(w(under) / w(theirs))} is behind it, mostly ${kinds(under, board, 3)}` : "; almost nothing is behind it"}${w(theirs) - w(past) - w(under) > 0.03 * w(theirs) ? `. ${pct(1 - (w(past) + w(under)) / w(theirs))} ties with it` : ""}.`);
    if (d.street === 3) {
      const base = sum(open.map(([c, x]) => (x * (1 + Math.sign(mine - strength([...COMBOS[c], ...board])))) / 2)) / w(open);
      data.call.beatsAny = base;
      lines.push(`Calling wins ${pct(data.equity)} of the time, half a win for a tie, and needs ${pct(need)}. ${Math.abs(base - data.beats) < WORTH ? "Blockers are not a reason here: the player's cards change the share of worse hands by less than 2 points." : `Blockers: holding ${prettyAll(cards)} moves how often it wins from ${pct(base)} to ${pct(data.beats)}, which ${data.beats > base ? "helps" : "hurts"} a call.`}`);
    } else if (data.call.kept !== null) {
      const diff = data.call.kept - data.equity;
      // With somebody all-in after the call there is no later betting to speak of.
      const over = Math.min(...d.seats.map((x, q) => (x.folded ? Infinity : q === d.hero.seat ? x.stack - d.toCall : x.stack))) <= 0.01;
      lines.push(over ? `Calling wins ${pct(data.equity)} of the time and needs ${pct(need)}. No more bets can follow, only cards.` : `The hand has ${pct(data.equity)} raw equity, but once later betting is counted a call is worth about ${pct(Math.max(0, data.call.kept))} of the pot, against ${pct(need)} needed. ${Math.abs(diff) < 0.03 ? "It gets its fair share" : diff < 0 ? "It ends up with less than its share (it realises less than its equity): it often has to fold later, or pays off better hands" : "It ends up with more than its share (it realises more than its equity): it wins extra on later streets"}.`);
    }
  }

  // The next card.
  if (d.street < 3) {
    const deck = Array.from({ length: 52 }, (_, c) => c).filter((c) => !board.includes(c) && !cards.includes(c));
    const each = await Promise.all(deck.map(async (c) => {
      const q = theirs.filter(([x]) => !COMBOS[x].includes(c));
      return q.length ? (await ask({ a: [[hc, 1]], b: q, board: text + name(c) })).equity : null;
    }));
    const ok = deck.map((c, i) => [c, each[i]]).filter((x) => x[1] !== null);
    const mid = sum(ok.map((x) => x[1])) / (ok.length || 1);
    const step = Math.max(0.06, 0.8 * Math.sqrt(sum(ok.map((x) => (x[1] - mid) ** 2)) / (ok.length || 1)));
    const few = (l) => (l.length > 2 ? l : []);
    const good = few(ok.filter((x) => x[1] >= mid + step));
    const bad = few(ok.filter((x) => x[1] <= mid - step));
    // Cards that do very different things for the hand are not averaged together: split at the widest gap.
    const say = (l) => {
      const by = [...l].sort((x, y) => y[1] - x[1]);
      let at = 0;
      if (by.length && by[0][1] - by.at(-1)[1] > 0.1) for (let i = 1; i < by.length; i++) if (!at || by[i - 1][1] - by[i][1] > by[at - 1][1] - by[at][1]) at = i;
      return (at ? [by.slice(0, at), by.slice(at)] : [by]).map((g) => `${cardWords(g.map((x) => x[0]), deck)} (${pct(sum(g.map((x) => x[1])) / g.length)} equity then)`).join(" and ");
    };
    data.next = { good: good.map((x) => x[0]), bad: bad.map((x) => x[0]), each: ok };
    const st = STREETS[d.street + 1].toLowerCase();
    if (good.length || bad.length) lines.push(`Next card: ${[good.length && `best ${st}s are ${say(good)}, ${good.length} of ${deck.length} cards`, bad.length && `worst are ${say(bad)}, ${bad.length} cards`].filter(Boolean).join("; ")}.`);
  }

  // The same kind of hand elsewhere in the range: what it mostly does, and who breaks the pattern.
  const real = (r) => r.draws.find((x) => x.k !== "backdoor")?.k || "";
  const back = (r) => (r.draws.some((x) => x.k === "backdoor") ? ", backdoor flush draw" : "");
  const self = read(cards, board);
  const act = top(d.freq);
  const cls = classOf(...cards);
  const far = (k) => Math.abs(Math.floor(k / 13) - Math.floor(cls / 13)) + Math.abs((k % 13) - (cls % 13));
  const like = [];
  const mix = d.acts.map(() => 0);
  let tot = 0;
  const most = Math.max(...v.reach[me]);
  for (const [c, h] of v.hands) {
    const x = v.reach[me][c] / most; // late in a hand even the commonest one gets here rarely
    if (x < 0.002) continue;
    const r = read(COMBOS[c], board);
    if (r.cat !== self.cat) continue;
    if (real(r) === real(self)) {
      h.freq.forEach((f, i) => (mix[i] += x * f));
      tot += x;
    }
    const j = top(h.freq);
    if (x >= 0.05 && c !== hc && CLASS[c] !== cls && kind(d.acts[j]) !== kind(d.acts[act]) && h.freq[j] > 0.65) like.push({ c, j, f: h.freq[j], r, far: far(CLASS[c]) + (real(r) === real(self) ? 0 : 0.5) });
  }
  if (tot && !d.proxy) {
    const seen = new Set();
    const odd = d.freq[act] > 0.6 ? like.sort((x, y) => x.far - y.far || y.f - x.f).filter((x) => !seen.has(CLASS[x.c]) && seen.add(CLASS[x.c])).slice(0, 2) : [];
    data.like = odd.map((x) => x.c);
    const eqs = new Map(a.combos);
    const label = { "no pair": "nothing yet", "two overcards": "two overcards" }[self.cat] || self.cat;
    lines.push(`Pattern: the player's hands of this kind (${real(self) ? `${label} with a ${real(self)}` : d.street === 3 && self.cat === "no pair" ? "no pair" : label}) go ${mix.map((x, i) => `${names[i]} ${share(x / tot)}`).join(", ")}.${odd.length ? ` Exceptions nearby: ${odd.map((x) => `${prettyAll([...COMBOS[x.c]].reverse())} (${x.r.label}${back(x.r)}, ${pct(eqs.get(x.c) ?? 0)} equity) goes ${names[x.j]} ${pct(x.f)}`).join("; ")}.` : ""}`);
  }
  return { lines, data };
}

/* ---------- before the flop ---------- */

const token = (a) => (a.allin && isAggro(a) ? "a" : isAggro(a) ? "r" + a.to : a.t);

/** Before the flop with several players in: what the others besides the raiser hold, and how often the hand beats all of them. */
function crowd(d, raiser) {
  const v = d.view;
  const inn = [...new Set(v.log.filter((l) => l.a.t !== "f").map((l) => l.seat))].filter((s) => s !== v.seat && !v.seats[s].folded);
  const names = d.seats.map((s) => s.name);
  const ranges = inn.map((s) => COMBOS.map((_, c) => [c, v.seats[s].reach[CLASS[c]]]).filter((x) => x[1] > 0.001));
  const equity = manyway(d.hero.cards, ranges, [], 12000, dice(d.hero.cards)); // the same hand gets the same figure every time
  if (equity === null) return null;
  const share = (s) => sum(COMBOS.map((_, c) => v.seats[s].reach[CLASS[c]])) / 1326;
  return { equity, lines: [
    ...inn.filter((s) => s !== raiser).map((s) => `${names[s]} is in as well, with ${pct(share(s))} of hands: ${rangeText(v.seats[s].reach) || "a mix, none more than half the time"}.`),
    `Dealt out against ${inn.length === 2 ? "both" : `all ${inn.length}`} at once, the hand wins ${pct(equity)} of the time (an equal share would be ${pct(1 / (inn.length + 1))}). Hold that figure against the price, not the one against ${names[raiser]} alone.`,
  ] };
}

async function preflopWhy(d, chosen) {
  const { preflop } = await import("./engine.js");
  const v = d.view;
  const cards = d.hero.cards;
  const hc = combo(...cards);
  const cls = classOf(...cards);
  const names = SEATS[d.seats.length];
  const opts = optionNames(d);
  const lines = [];
  const data = {};
  const { stack, stacks } = readPreKey(d.key) || {};
  const opt = stacks ? { stacks } : { ...(stack && stack !== 100 && { stack }), ...(names.length !== 6 && { players: names.length }) };
  const opp = opponent(d);
  const main = top(d.freq);
  const me = v.seat;

  // The family this hand belongs to on the chart: where the line runs is the thing to remember.
  const fam = chartFamily(d);
  const runs = [];
  for (const { k, q, act: t } of fam.list) {
    const word = q[t] < 0.65 ? "mix" : opts[t].toLowerCase();
    if (runs.at(-1)?.word === word) runs.at(-1).to = k;
    else runs.push({ word, from: k, to: k });
  }
  if (runs.length) lines.push(`The cut-off for ${fam.family} here: ${runs.map((x) => `${className(x.from)}${x.to === x.from ? "" : " to " + className(x.to)} ${x.word}`).join("; ")}.`);

  if (opp?.classes) {
    const seat = names.indexOf(opp.name);
    const range = Array.from(opp.classes);
    const e = await ask({ a: range, b: [[hc, 1]], combos: true });
    data.equity = 1 - e.equity;
    const part = (ok) => sum(e.combos.map(([x, q]) => (ok(1 - q) ? range[CLASS[x]] : 0))) / sum(e.combos.map(([x]) => range[CLASS[x]]));
    data.behind = part((q) => q < 0.37);
    data.ahead = part((q) => q > 0.6);
    lines.push(`${className(cls)} has ${pct(data.equity)} equity against ${opp.name}'s range here. It is far behind (under 37%, dominated or against a bigger pair) ${pct(data.behind)} of it and well ahead (over 60%) of ${pct(data.ahead)}.`);
    if (d.toCall > 0) data.need = price(d).need;
    // With others in the pot the hand has to beat them all, so that is the figure to hold against the price.
    const all = v.log.some((l) => l.seat !== seat && l.seat !== me && l.a.t !== "f" && !v.seats[l.seat].folded) ? crowd(d, seat) : null;
    if (all) {
      data.crowd = all.equity;
      lines.push(...all.lines);
    }
    const eq = { ...d, eq: { ...d.eq, hand: all?.equity ?? data.equity } };
    const open = foldsAnyway(eq);
    const odd = outOfOrder(v, cls) !== null;
    if (all && !open && foldsAnyway({ ...d, eq: { ...d.eq, hand: data.equity } })) lines.push(`That is ${all.equity < price(d).need ? "less" : "hardly more"} than the ${pct(price(d).need)} a call needs, and equity is not all won while more bets can follow. Never say that the price makes it a call.`);
    if (open && (odd || kindOff(d))) lines.push(`That is above the ${pct(open.need)} a call needs. Never say that the price makes it a call, or that the fold is right: neither is shown. ${notAllWon(eq, true).replace(/^.*?settle it: e/, "E")}`);
    else if (open) lines.push(`That is well above the ${pct(open.need)} a call needs, and the solver still folds this hand ${pct(open.fold)} of the time. Never say that the price makes it a call. ${notAllWon(eq)} How much of its equity the hand keeps is not known here, so give no figure for it.`);
    const spot = me > seat; // seats are listed in the order they act after the flop, heads-up too
    lines.push(`After the flop the player would ${spot ? "act last against" : "act first against"} ${opp.name}, ${spot ? "which in general helps a hand win its share of the pot" : "which in general makes it harder to win its share of the pot"}.`);
  }
  const behind = v.seats.map((s, i) => i).filter((i) => !v.seats[i].folded && i !== me && !v.seats[i].allin && !(opp && names[i] === opp.name) && !v.log.some((l) => l.seat === i && l.a.t !== "f"));
  if (behind.length) lines.push(`Still to act behind the player: ${behind.map((i) => names[i]).join(", ")}.`);

  // What a raise runs into.
  const up = d.acts.map((_, i) => i).filter((i) => isAggro(d.acts[i])).sort((x, y) => d.freq[y] - d.freq[x])[0];
  if (up !== undefined && Array.isArray(d.line) && (d.freq[up] >= 0.05 || (chosen !== undefined && chosen !== null && isAggro(d.acts[chosen] || {})))) {
    let line = [...d.line, token(d.acts[up])];
    let all = 1;
    let n = await preflop(line, opt);
    let raised = "";
    let more = 0; // others besides the opponent who have money in
    for (let guard = 0; guard < 10 && !n.over && n.grid; guard++) {
      const target = opp && names[n.seat] === opp.name;
      const { mix } = preflopMix(n);
      const f = n.acts.findIndex((x) => x.t === "f");
      if (f < 0 || n.seat === me) break;
      if (!n.grid.some(Boolean)) break; // never trained: silence, not "folds 0%"
      if (target) {
        const reach = n.seats[n.seat].reach;
        const go = Array.from(reach, (x, k) => (n.grid[k] ? x * (1 - n.grid[k][f]) : 0));
        const fold = (skip) => {
          let [x, y] = [0, 0];
          COMBOS.forEach((_, q) => {
            const k = CLASS[q];
            if (!n.grid[k] || (skip && has(q, cards))) return;
            y += reach[k];
            x += reach[k] * n.grid[k][f];
          });
          return x / (y || 1);
        };
        const risk = d.acts[up].to - d.seats[d.hero.seat].bet;
        data.raise = { fold: fold(true), foldAny: fold(false), need: risk / (risk + d.pot), equity: sum(go) > 0 ? (await ask({ a: [[hc, 1]], b: go })).equity : null };
        raised = `${v.log.some((l) => l.seat !== n.seat && l.seat !== me && l.a.t !== "f") || behind.length ? `${opp.name} folds ${pct(data.raise.fold)} of the time and` : opp.name} continues with ${rangeText(go.map((x, k) => (reach[k] > 0.02 ? x / reach[k] : 0))) || "a mix of hands"}${data.raise.equity === null ? "" : `, against which ${className(cls)} has ${pct(data.raise.equity)} equity`}.${Math.abs(data.raise.fold - data.raise.foldAny) >= 0.02 ? ` Holding these cards moves that fold share from ${pct(data.raise.foldAny)}, a blocker effect.` : ""}`;
      } else if (v.log.some((l) => l.seat === n.seat && l.a.t !== "f")) more++;
      all *= target ? data.raise.fold : mix[f];
      line = [...line, "f"];
      n = await preflop(line, opt);
    }
    // The pot is won at once only when nobody is left, so the price of a bluff is held against all of them together.
    if (n.over) {
      // The words on screen count the player's own cards out of every hand, so theirs is the figure to repeat.
      const met = await import("./preflop-why.js").then((m) => m.meetPre(d)).catch(() => null);
      const r = met?.raise?.i === up ? met.raise : null;
      if (r) all = r.fold;
      data.steal = all;
      const risk = d.acts[up].to - d.seats[d.hero.seat].bet;
      lines.push(`If the player goes ${opts[up]}, everyone folds ${pct(all)} of the time. A raise that never wins when called needs ${pct(risk / (risk + d.pot))}, so ${all < risk / (risk + d.pot) ? "the hand also has to win some pots after a call" : "folds alone already pay for it"}.${raised ? ` ${raised}` : ""}${more ? ` Those figures are for ${opp.name} alone.` : ""}${r?.eq > 0 && all < 0.99 ? ` Against all the hands that go on, whoever holds them, ${className(cls)} has ${pct(r.eq)} equity.` : ""}`);
    }
  }
  const mixes = d.freq.filter((x) => x >= 0.15).length > 1;
  if (d.ev) return { lines, data };
  lines.push(outOfOrder(v, cls) !== null ? "This hand is an odd one on the chart, so there is no pattern to explain in it." : openOf(d)?.from ? "The recommended play is not the chart's: the chart mostly 3-bets, but by our own check that falls behind. No share is known for the better play. Do not call the 3-bet a mistake." : d.freq.words ? "The recommended play comes from a more exact check of this hand and not from the chart: no share is known for it." : openOf(d)?.three ? "What a call is worth against a fold was measured for this hand, see above. The 4-bet was not checked: call it neither right nor wrong." : openOf(d)?.bb ? "What a call is worth against a fold was measured for this hand, see above. For the 3-bet go by the figures of the solved pots there, and do not rank it by its share." : levelOf(d) ? `${levelOf(d)} Say so, and do not rank the two.` : mixes && byChart(d) ? "The chart mixes this hand. That does not show that the plays are close, so do not say so." : mixes && kindOff(d) ? (onChart(d) ? "The chart" : "Our chart") + " mixes this hand. That does not show that the plays are close, so do not say so." : mixes ? "The chart mixes this hand. Such choices are often close, but the charts hold no values here to show it, so do not say what the difference is worth." : kindOff(d) ? `${onChart(d) ? "The chart" : "Our chart"} does one thing ${pct(d.freq[main])} of the time with this hand. ${onChart(d) ? "We do not grade this spot, so that does not show that the play is right." : "That says how our training came out, not that the play is right."}` : byChart(d) ? `The chart does one thing ${pct(d.freq[main])} of the time with this hand${d.acts.some((_, i) => grade(d, i).gap) ? ". Not every other play is graded a mistake, so do not call it settled" : ": a settled choice"}.` : `The solver does one thing ${pct(d.freq[main])} of the time with this hand: a settled choice.`);
  return { lines, data };
}

/** Why, for a solved decision with known cards. Empty when there is nothing to go on. */
export async function reasons(d, chosen) {
  const v = d?.view;
  if (!v || d.hero?.cards?.length !== 2 || !d.freq?.length) return { lines: [], data: {} };
  if (typeof v.at !== "function") return v.grid ? preflopWhy(d, chosen) : { lines: [], data: {} };
  return postflop(d, chosen);
}

/* ---------- spots without a solution ---------- */

/** Random numbers that depend only on the cards. */
function dice(cards) {
  let a = cards.reduce((x, c) => (x * 53 + c + 1) >>> 0, 7);
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t = (t + Math.imul(t ^ (t >>> 7), t | 61)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Chance to win against several ranges at once, by dealing. Ties count as a share. */
export function manyway(cards, ranges, board, runs = 12000, random = Math.random) {
  const pools = ranges.map((r) => {
    const l = r.filter(([c]) => !has(c, cards) && !has(c, board));
    let t = 0;
    return { l, cum: l.map(([, w]) => (t += w)), get t() { return t; } };
  });
  if (pools.some((p) => !p.l.length)) return null;
  let won = 0;
  let n = 0;
  for (let go = 0; go < runs * 3 && n < runs; go++) {
    const used = new Set([...cards, ...board]);
    const hands = [];
    for (const p of pools) {
      const x = random() * p.t;
      let lo = 0;
      let hi = p.cum.length - 1;
      while (lo < hi) {
        const m = (lo + hi) >> 1;
        if (p.cum[m] > x) hi = m;
        else lo = m + 1;
      }
      const [a, b] = COMBOS[p.l[lo][0]];
      if (used.has(a) || used.has(b)) break;
      used.add(a).add(b);
      hands.push([a, b]);
    }
    if (hands.length < pools.length) continue;
    const full = [...board];
    while (full.length < 5) {
      const c = Math.floor(random() * 52);
      if (!used.has(c)) (used.add(c), full.push(c));
    }
    const me = strength([...cards, ...full]);
    const them = hands.map((h) => strength([...h, ...full]));
    const m = Math.max(...them);
    if (me > m) won++;
    else if (me === m) won += 1 / (1 + them.filter((x) => x === m).length);
    n++;
  }
  return n < runs / 10 ? null : won / n;
}

/**
 * What can be said without a solution. `table` is the hand as the engine's table wants it: {stacks, log}.
 * With it come every player's likely range and the estimate the bots play by.
 */
export async function openFacts(d, table) {
  const out = [];
  const cards = d.hero.cards;
  const foes = d.seats.map((s, i) => ({ ...s, i })).filter((s) => !s.folded && s.i !== d.hero.seat);
  const mine = d.seats[d.hero.seat];
  const many = foes.length > 1;
  if (d.board.length) {
    const r = read(cards, d.board);
    const back = r.draws.some((x) => x.k === "backdoor") ? ", with a backdoor flush draw" : "";
    out.push(`The hand is ${r.label}${back}.`);
  }
  const left = Math.min(mine.stack, Math.max(0, ...foes.map((s) => s.stack)));
  out.push(`${foes.length + 1} players are in. ${d.board.length ? `Stack-to-pot ratio ${(left / d.pot).toFixed(1)}.` : ""}${d.toCall > 0 ? ` A call needs ${pct(price(d).need)} equity to break even before later streets are counted.` : ""}`.trim());
  if (d.board.length) {
    const last = Math.max(...foes.map((s) => s.i)) < d.hero.seat;
    const first = Math.min(...foes.map((s) => s.i)) > d.hero.seat;
    out.push(`The player ${last ? "acts last on every street" : first ? "acts first on every street" : "acts between the others"} (${foes.map((s) => s.name).join(", ")} still in).`);
  }
  let equity = 0;
  try {
    const { engine } = await import("./engine.js");
    const req = { op: "table", hand: "tutor", seed: 1, stacks: table.stacks, log: table.log };
    const { ranges } = await engine().call({ ...req, do: "ranges" });
    const rs = foes.map((s) => ranges[s.i].filter(([c]) => !has(c, [...cards, ...d.board])));
    if (d.board.length) {
      const text = d.board.map(name).join("");
      const mineNow = strength([...cards, ...d.board]);
      for (let i = 0; i < foes.length; i++) {
        const e = (await ask({ a: [[combo(...cards), 1]], b: rs[i], board: text })).equity;
        const t = sum(rs[i].map((x) => x[1]));
        const lead = sum(rs[i].filter(([c]) => strength([...COMBOS[c], ...d.board]) > mineNow).map((x) => x[1])) / t;
        equity = e;
        out.push(`Estimated range of ${foes[i].name}, read from the betting: ${kinds(rs[i], d.board, 5)}. ${pct(lead)} of it is ahead of this hand now; the hand has ${pct(e)} equity against it alone.`);
      }
      if (many) {
        const all = manyway(cards, rs, d.board, 12000, dice(cards.concat(d.board))); // the same hand gets the same figure every time
        equity = all ?? 0;
        if (all !== null) out.push(`Against ${foes.length === 2 ? "both" : `all ${foes.length}`} opponents at once the hand has about ${pct(all)} equity. An equal share would be ${pct(1 / (foes.length + 1))}.`);
      }
    }
    // Two separate runs have to agree. A fold with clearly more equity than the price needs is passed on as a doubt,
    // not as advice: the sampling solver plays later streets coarsely and seems to undervalue draws.
    const words = [];
    let whole = null;
    for (const seed of [1, 2]) {
      const r = await engine().call({ ...req, hand: "tutor" + seed, seed, do: "decide", seat: d.hero.seat, cards: cards.map(name).join(""), kind: "balanced", ms: 2000 });
      if (r.from !== "sampled" && r.from !== "solver") break;
      words.push(r.mix.reduce((x, y) => (y[1] > x[1] ? y : x)));
    }
    if (words.length === 2) {
      const [x, y] = words;
      const { need } = price(d);
      const agree = x[0][0] === y[0][0] && Math.min(x[1], y[1]) >= 0.6;
      const doubt = agree && x[0] === "f" && equity > need + 0.05;
      whole = agree && !doubt;
      const [k, to] = [x[0][0], parseFloat(x[0].slice(1))];
      if (whole) out.push(`Rough estimate from the app's multiway solver: mostly ${k === "f" ? "fold" : k === "x" ? "check" : k === "c" ? "call" : `${d.toCall > 0 ? "raise to" : "bet"} about ${bb(to)} bb`}. It has not been proven accurate and gives no EV, so present it as an estimate and grade nobody by it.`);
      else if (doubt) out.push(`The app's rough multiway solver leans to a fold, although ${pct(equity)} equity is more than the ${pct(need)} the price needs. ${d.street < 3 ? "That can be right, because more bets can follow and equity is not all won, or it can be an error: the solver seems to undervalue draws. " : "It seems to undervalue such hands, "}${d.street < 3 ? "S" : "s"}o call this decision close, and do not say that either choice is clearly right.`);
      else out.push("The app's multiway solver gave no dependable estimate for this decision.");
    }
  } catch { /* the plain facts above still stand */ }
  return out;
}
