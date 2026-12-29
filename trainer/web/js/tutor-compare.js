// "Why bet here but check there?": two spots side by side, their ranges, and what differs most between them.
//
//   [[spots]]                                          the hand of this chat and a contrasting spot the app finds
//   [[spots other_then="check; Th"]]                   the same, with the second one named
//   [[spots flop="BTN vs BB, Kd8c5h" other_flop="BTN vs BB, 9s8s6d" hand=AcKh]]
//
// Which spot contrasts and which difference is named are worked out here, from the solver's numbers.
import { h, pct } from "./util.js";
import { className, classOf, combo, name, parse, prettyAll, pretty, read, texture } from "./cards.js";
import { STREETS, actLabel, isAggro } from "./model.js";
import { cardRow } from "./table.js";
import { libraryIndex } from "./tree.js";
import { Gone, actorOf, actsOf, equityOf, equitySide, findSpot, handAt, kindShares, mixOf, rangeOf, spotSub, spotTitle } from "./tutor-spot.js";
import { actTable, frame, rangeBody, studyGo } from "./tutor-pictures.js";
import { mixSaid } from "./close-opens.js";

const no = (t) => { throw new Gone(t); };
const KIND = (a) => (isAggro(a) ? "r" : a.t);
const DOES = { r: "bets or raises", x: "checks", c: "calls", f: "folds" };
const low = (t) => t[0].toLowerCase() + t.slice(1);

/** Share of each kind of action: {r, x, c, f} */
const kinds = (acts, q) => acts.reduce((o, a, i) => ((o[KIND(a)] = (o[KIND(a)] || 0) + q[i]), o), {});
/** How differently two mixes play, 0 to 1. */
export function apart(a, b) {
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].reduce((s, k) => s + Math.abs((a[k] || 0) - (b[k] || 0)), 0) / 2;
}
const mixAt = (s, text) => {
  const acts = actsOf(s);
  if (!acts) return null;
  let q = null;
  if (text) try { q = handAt(s, text).freq; } catch { return null; }
  return q || (text ? null : mixOf(s)) ? kinds(acts, q || mixOf(s)) : null;
};
const handText = (cs) => cs.map(name).join("");
/** The same hand on another board: its exact cards when they are free, otherwise its class. */
const carry = (cs, board) => (cs.some((c) => board.includes(c)) ? className(classOf(...cs)) : handText(cs));

/* ---------- finding the other spot ---------- */

/** Preflop: the same seat with the raise coming from elsewhere, or the same hand opening from another seat. */
export function otherLines(line) {
  const up = line.map((t, i) => (/^[ra]/.test(t) ? i : -1)).filter((i) => i >= 0);
  if (!up.length && line.every((t) => t === "f")) return [0, 1, 2, 3, 4].filter((n) => n !== line.length).map((n) => Array(n).fill("f"));
  if (up.length === 1 && line.every((t, i) => t === "f" || i === up[0])) return line.map((_, p) => p).filter((p) => p !== up[0]).map((p) => line.map((_, i) => (i === p ? line[up[0]] : "f")));
  return [];
}
async function contrast(s, ctx, cs) {
  const found = [];
  const mine = mixAt(s, cs && (s.pre ? className(classOf(...cs)) : handText(cs))) || no("The solver does not get here with this hand, so there is nothing to compare.");
  const tryOne = async (args, key) => {
    const o = await findSpot({}, args).catch(() => null);
    if (!o || !actsOf(o) || (s.post && actorOf(o) !== actorOf(s)) || (s.post && (o.view.toCall > 0) !== (s.view.toCall > 0))) return;
    const m = mixAt(o, cs && (s.pre ? className(classOf(...cs)) : carry(cs, o.board)));
    if (m) found.push({ o, d: apart(mine, m), key });
  };
  if (s.pre) {
    // With the seats before the lojack folded, a bigger table has the same neighbours as one of six.
    const extra = s.players - 6;
    const lead = s.line.slice(0, Math.max(0, extra));
    if (extra < 0 || lead.length < extra || lead.some((t) => t !== "f")) no("There is no spot to compare this with yet.");
    for (const l of otherLines(s.line.slice(extra))) await tryOne({ line: [...lead, ...l].join(" ") || "none", stack: String(s.stack), players: String(s.players) }, l.join());
  } else {
    const [me, foe] = [s.names[s.view.player], s.names[1 - s.view.player]];
    // Another card on the same street first, then the same street on another stored flop.
    if (s.board.length > 3) {
      const tree = await s.tree().catch(() => null);
      const at = s.steps.length - 1 - [...s.steps].reverse().findIndex((x) => typeof x === "string");
      const had = parse(String(s.steps[at] || ""))?.[0];
      if (tree && had !== undefined) for (const c of tree.deck(s.board.slice(0, -1)).filter((c) => c !== had)) {
        const steps = [...s.steps.slice(0, at), name(c), ...s.steps.slice(at + 1)];
        if (!tree.has(steps) || found.length > 11) continue;
        const v = await tree.node(steps).catch(() => null);
        if (v?.acts) {
          const o = { ...s, view: v, board: v.board, pot: v.pot, reach: v.reach, steps, link: s.link && { ...s.link, steps }, path: [`${STREETS[v.board.length - 2]} ${pretty(c)}`] };
          const m = mixAt(o, cs && carry(cs, o.board));
          if (m) found.push({ o, d: apart(mine, m) });
        }
      }
    } else {
      const ix = await libraryIndex().catch(() => []);
      const seats = [me, foe].sort().join();
      const near = ix.filter((x) => x.id !== (s.link?.base || s.link?.id) && x.who.split(/ vs /i).sort().join() === seats);
      const list = [...near, ...ix.filter((x) => x.id !== (s.link?.base || s.link?.id) && !near.includes(x))].slice(0, 12);
      const then = await wordsTo(s);
      for (const x of list) await tryOne({ flop: x.id, ...(then && { then }) }, x.id);
      // One solved flop for these seats says more than a bigger gap between other seats.
      const kind = ix.find((x) => x.id === (s.link?.base || s.link?.id))?.pot_type;
      found.forEach((x) => near.some((y) => y.id === x.key) && (x.d += near.find((y) => y.id === x.key).pot_type === kind ? 0.4 : 0.15));
    }
  }
  return found.sort((x, y) => y.d - x.d)[0]?.o || no("No other solved spot is close enough to compare this with yet.");
}
/** The actions on the flop so far as words findSpot() reads: "check; bet 33%". */
async function wordsTo(s) {
  const tree = await s.tree().catch(() => null);
  const out = [];
  for (let i = 0; tree && i < s.steps.length; i++) {
    if (typeof s.steps[i] !== "number") return "";
    const v = await tree.node(s.steps.slice(0, i)).catch(() => null);
    if (!v) return "";
    out.push(actLabel(v.acts[s.steps[i]], { pot: v.pot }));
  }
  return out.join("; ");
}

/* ---------- what differs ---------- */

/** What can be measured about a spot, each {id, label, x, text, unit}: how much of a difference counts is `unit`. */
async function measure(s) {
  const i = actorOf(s) ?? 0;
  const out = [];
  if (s.post) {
    const j = 1 - i;
    const eq = await equityOf(equitySide(s, {}, s.names[i], "", s.board), equitySide(s, {}, s.names[j], "", s.board), s.board).catch(() => null);
    if (eq !== null) out.push({ id: "equity", label: "Range equity", x: eq, text: pct(eq), unit: 0.05 });
    const strong = [i, j].map((p) => kindShares(rangeOf(s, p), s.board).find((k) => k.id === "strong").share);
    out.push({ id: "strong", label: "Two pair or better", x: strong[0] - strong[1], text: `${pct(strong[0])}, them ${pct(strong[1])}`, unit: 0.04 });
    const spr = Math.min(...s.view.stacks) / s.view.pot;
    out.push({ id: "spr", label: "Stack to pot", x: Math.log2(Math.max(spr, 0.05)), text: spr.toFixed(1), unit: 1 });
    if (s.view.toCall > 0) out.push({ id: "price", label: "Price of a call", x: s.view.toCall / (s.view.pot + s.view.toCall), text: pct(s.view.toCall / (s.view.pot + s.view.toCall)), unit: 0.06 });
  } else {
    const { pf } = s;
    const log = pf.log.filter((l) => isAggro(l.a)).at(-1);
    if (log) {
      const r = rangeOf(s, log.seat);
      out.push({ id: "raiser", label: "Raiser's range", x: r.combos / 1326, text: `${r.name}, ${pct(r.combos / 1326)} of hands`, unit: 0.08 });
    } else {
      const behind = pf.seats.filter((x, k) => !x.folded && k !== pf.seat).length;
      out.push({ id: "behind", label: "Players still to act", x: behind, text: String(behind), unit: 1 });
    }
    out.push({ id: "plays", label: "Hands played", x: 1 - (kinds(pf.acts, mixOf(s)).f || 0), text: pct(1 - (kinds(pf.acts, mixOf(s)).f || 0)), unit: 9 }); // a result, not a reason
  }
  return out;
}
const SAYS = {
  equity: (a, b, n) => `range equity: ${n[0]} has ${a.text} in the first spot and ${n[1]} has ${b.text} in the second`,
  strong: (a, b) => `who holds the strong hands. Two pair or better: ${a.text} in the first, ${b.text} in the second`,
  spr: (a, b) => `the stacks: ${a.text} pots behind in the first, ${b.text} in the second`,
  price: (a, b) => `the price: a call needs ${a.text} in the first and ${b.text} in the second`,
  raiser: (a, b) => `the range you are up against: ${a.text} in the first, ${b.text} in the second`,
  behind: (a, b) => `how many players can still wake up with a hand: ${a.text} in the first, ${b.text} in the second`,
};
/** The measure furthest apart: {id, text, small}. Whether it is the cause is for the player and the tutor to judge. */
export function clearest(a, b, names = ["", ""]) {
  const l = a.map((x) => ({ x, y: b.find((q) => q.id === x.id) })).filter((q) => q.y && SAYS[q.x.id]).map((q) => ({ ...q, d: Math.abs(q.x.x - q.y.x) / q.x.unit })).sort((p, q) => q.d - p.d);
  return l.length ? { id: l[0].x.id, small: l[0].d < 1, text: SAYS[l[0].x.id](l[0].x, l[0].y, names) } : null;
}

/* ---------- the picture ---------- */

export async function compareCard(a, ctx, env) {
  const s = await findSpot(ctx, a);
  if (!actsOf(s)) no("Nobody has a decision there.");
  if (s.crowd) no("Two spots can only be compared in pots with two players.");
  const own = ctx.decision?.hero.cards?.length === 2 && !a.line && !a.flop ? ctx.decision.hero.cards : null;
  const typed = a.hand && a.hand.length === 4 ? parse(a.hand) : null;
  const cs = typed || (a.hand ? null : own);
  const other = Object.fromEntries(["line", "flop", "then", "stack", "players"].filter((k) => a["other_" + k] !== undefined).map((k) => [k, a["other_" + k]]));
  const named = Object.keys(other).length > 0;
  // The spot the app picked stays the same when the chat is drawn again.
  const kept = env.memo()?.other;
  let o;
  if (named) o = await findSpot(ctx, other);
  else if (a.other_hand) o = s;
  else if (kept && typeof kept === "object") o = await findSpot({}, kept).catch(() => null);
  o ||= await contrast(s, ctx, cs);
  if (!actsOf(o)) no("Nobody has a decision in the second spot.");
  if (!named && !a.other_hand) env.note({ other: o.pre ? { line: o.line.join(" ") || "none", stack: String(o.stack), players: String(o.players) } : undefined });
  const two = [s, o];
  const hands = [a.hand || (cs && (s.pre ? className(classOf(...cs)) : handText(cs))) || "", a.other_hand || a.hand || (cs && (o.pre ? className(classOf(...cs)) : carry(cs, o.board))) || ""];
  const at = two.map((x, i) => { try { return hands[i] ? handAt(x, hands[i]) : null; } catch { return null; } });
  const nums = await Promise.all(two.map(measure));
  const who = two.map((x) => x.names[actorOf(x)]);
  const same = s === o;
  const diff = same ? null : clearest(nums[0], nums[1], who);
  const label = (x) => (x.post ? `${who[two.indexOf(x)]} on ${prettyAll(x.board)}` : spotTitle(x));
  const mixSay = (x, q) => mixSaid(actsOf(x).map((y) => actLabel(y, { pot: x.post ? x.view.pot : undefined })), q);
  const heads = same ? hands.map((t) => (parse(t)?.length === 2 && t.length === 4 ? prettyAll(parse(t)) : t)) : two.map(label);
  const side = (x, i) => {
    const pot = x.post ? x.view.pot : undefined;
    const table = actTable(actsOf(x), pot);
    table.row("All", mixOf(x));
    if (hands[i]) table.row("Hand", at[i]?.freq || null, { say: "not in range" });
    const grid = !same && rangeBody(x, rangeOf(x, actorOf(x)), { group: at[i]?.cards ? { one: classOf(...at[i].cards), on: new Set([classOf(...at[i].cards)]) } : null })[0];
    return h("div.tm-side", h("b", heads[i]), h("span.soft", x.post ? [/[^,]+$/.exec(x.title || "")?.[0].trim(), x.board.length > 3 ? spotSub(x) : texture(x.board).slice(0, 2).join(", ")].filter(Boolean).join(", ") : low(spotSub(x))), x.post && !same && cardRow(x.board, { small: true }), grid, table);
  };
  const rows = same ? [] : nums[0].map((x) => [x, nums[1].find((y) => y.id === x.id)]).filter(([, y]) => y);
  const does = (i) => {
    const k = at[i]?.freq && kinds(at[i].acts, at[i].freq);
    return k && Object.entries(k).sort((x, y) => y[1] - x[1])[0];
  };
  const [d0, d1] = [does(0), does(1)];
  const lead = same || !at[0] ? "The solver" : `With ${at[0].label}${at[1] && at[1].label !== at[0].label ? ` or ${at[1].label}` : ""} the solver`;
  const part = (i) => (at[i].freq.words ? "" : pct([d0, d1][i][1]));
  const verdict = d0 && d1 && ([0, 1].some((i) => at[i].freq.words) ? `${lead} ${DOES[d0[0]]} in the first${part(0) && ` (${part(0)})`} and ${DOES[d1[0]]} in the second${part(1) && ` (${part(1)})`}.` : d0[0] === d1[0] ? `${lead} mostly ${DOES[d0[0]]} in both, ${pct(d0[1])} and ${pct(d1[1])}.` : `${lead} mostly ${DOES[d0[0]]} in the first (${pct(d0[1])}) and ${DOES[d1[0]]} in the second (${pct(d1[1])}).`);
  const line = diff ? `${diff.small ? "The measures are close; the largest gap is" : "What differs most is"} ${diff.text}.` : "";
  const made = two.map((x, i) => (at[i]?.cards && x.post ? read(at[i].cards, x.board).label : ""));
  return {
    say: `Two spots side by side. ${two.map((x, i) => `${["First", "Second"][i]}: ${label(x)}${x.post ? `, ${spotSub(x)}` : ""}; ${who[i]}'s whole range ${mixSay(x, mixOf(x))}${at[i]?.freq ? `; ${at[i].label}${made[i] ? ` (${made[i]})` : ""} ${mixSay(x, at[i].freq)}` : ""}${same ? "" : `; ${nums[i].map((n) => `${n.label.toLowerCase()} ${n.text}`).join("; ")}`}`).join(". ")}. ${line} The app only measured these gaps: call one a cause only with "probably".`,
    el: frame("spots", { title: same ? "Two hands, same spot" : "Two spots compared", sub: spotTitle(s), study: await studyGo(o, env, at[1]?.cards && o.post ? combo(...at[1].cards) : undefined) },
      verdict && h("p.tm-line", verdict), h("div.tm-two", two.map(side)),
      rows.length > 0 && h("table.tm-diff.num", h("tbody", rows.map(([x, y]) => h("tr", { class: diff && x.id === diff.id && !diff.small ? "most" : "" }, h("th", { scope: "row" }, x.label), h("td", x.text), h("td", y.text))))),
      line && h("p.tm-line", line)),
  };
}
