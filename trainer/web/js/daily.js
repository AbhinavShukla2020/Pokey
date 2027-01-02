// The daily session: which spots, in which order, and what to take from it. Pure functions, no page and no storage.
import { tooClose } from "./close-opens.js";
import { bb, day, sum } from "./util.js";
import { STREETS, mainOf, readAct } from "./model.js";
import { weightOf } from "./trust.js";

export const SIZE = 16;
/**
 * Drills with few hands to ask: so many of each a day in Endless and today's session together, and so many in the session. Facing a 3-bet there are 31 graded hands: for who often misses them a third of a
 * week there was the very same question again, in a spot that comes up less than once in a hundred decisions (test/practice/week.mjs). 3-bet pots have 38 graded flops, so three a day let each rest for about ten days; without a limit up to a third of them had been there in the week before. 4-bet pots, one hand in a thousand, would have taken what that leaves. Who opens the drill gets as many as they like.
 */
export const MOST = { "vs-3bet": { day: 5, session: 3 }, "3bet-pots": { day: 3, session: 2 }, "4bet-pots": { day: 1, session: 1 } };
/** How many more of a drill the mixes deal today: Infinity where there is no limit. */
export const roomFor = (id, sessions, now = Date.now()) => !MOST[id] ? Infinity : Math.max(0, MOST[id].day - sessions.filter((s) => s.mode === "daily" || s.mode === "endless").flatMap((s) => s.hands || []).filter((a) => a.d === id && day(a.t) === day(now)).length);
const REPEATS = 5;
const ASKS = 2;

/** An answer's drill weighs how often the spot comes up times the size of its pot; `need` is what the player loses in it. */
const worth = (pr, d) => weightOf(d) * (pr.drills[d.id]?.need ?? 0.18) * (1 + 0.6 * (pr.boost?.[d.id] || 0)) * ((pr.drills[d.id]?.n || 0) < 3 ? 1.25 : 1);

/** Put look-alikes next to each other, but never the same thing twice in a row if it can be helped. */
export function arrange(items, alike, random = Math.random) {
  const left = [...items];
  const out = [];
  const group = (id) => alike.findIndex((g) => g.includes(id));
  while (left.length) {
    const last = out[out.length - 1];
    const w = left.map((x) => {
      const same = last && x.id === last.id && x.t !== "ask";
      const near = last && !same && group(x.id) >= 0 && group(x.id) === group(last.id);
      return (same ? 0.001 : near ? 2.2 : 1) * (0.4 + left.filter((y) => y.id === x.id).length) * (x.t === "ask" && (!last || last.t === "ask") ? 0.01 : 1);
    });
    let t = random() * sum(w);
    const i = Math.max(0, w.findIndex((x) => (t -= x) < 0));
    out.push(...left.splice(i, 1));
  }
  return out;
}

/**
 * Today's spots. `asks`: how many questions about whole ranges are among them. `pr` from drills.profile(), with `focus` the drill of the week's focus if there is one and `room` how many more of a drill today may have ({id: n}, roomFor()), `cards` the missed ideas that are due ({id, attempt}), `drills` what can be
 * dealt. Returns {todo: [{t: "drill", id} | {t: "card", id: drill, card} | {t: "ask", id: "ranges"}], why: [{id, text}]}.
 */
export function plan(pr, cards, drills, alike, { random = Math.random, size = SIZE, asks: questions = ASKS } = {}) {
  const repeats = [];
  const limits = drills.some((d) => !MOST[d.id]); // a step of the beginner's way may have nothing else
  const most = (id) => !limits ? Infinity : Math.min(MOST[id]?.session ?? Infinity, pr.room?.[id] ?? Infinity);
  for (const c of cards) {
    if (repeats.filter((x) => x.id === c.attempt.d).length >= most(c.attempt.d)) continue; // it waits for another day
    // Not five times the same lesson in one day.
    if (repeats.length < REPEATS && repeats.filter((x) => x.id === c.attempt.d).length < 2) repeats.push({ t: "card", id: c.attempt.d || "other", card: c.id });
  }
  const asks = Array.from({ length: questions }, () => ({ t: "ask", id: "ranges" }));
  const room = size - repeats.length - asks.length;
  const free = (id) => most(id) - repeats.filter((x) => x.id === id).length;
  const ranked = drills.filter((d) => free(d.id) > 0).map((d) => [d, worth(pr, d)]).sort((a, b) => b[1] - a[1]);
  // Most of the money goes in after the flop, so most new spots are there too.
  const post = ranked.filter(([d]) => d.street > 0).slice(0, 3);
  const pre = ranked.filter(([d]) => !d.street).filter(([d], i, l) => i < 2 || (i === 2 && l.slice(0, 2).some(([x]) => MOST[x.id]))); // one that may have only a few leaves room for a third
  const lead = [...post, ...pre].sort((a, b) => b[1] - a[1])[0];
  const twin = lead && ranked.find(([d]) => ![...post, ...pre].some(([x]) => x === d) && alike.some((g) => g.includes(d.id) && g.includes(lead[0].id)));
  const chosen = [...post, ...pre, ...(twin ? [twin] : [])];
  // The week's focus (next.js) is in every session, with a quarter of the new spots at least.
  const own = pr.focus && ranked.find(([d]) => d.id === pr.focus);
  if (own && !chosen.includes(own)) chosen.splice(chosen.findIndex((x) => x === (own[0].street ? post : pre).at(-1)), 1, own);
  if (own) own[1] = Math.max(own[1], sum(chosen.filter((x) => x !== own).map(([, w]) => w)) / 3);
  // Pots with three or more players are a subject of their own, so no day goes without them, except for who plays online only.
  const many = pr.online ? null : ranked.find(([d]) => d.multi);
  if (many && !chosen.some(([d]) => d.multi)) {
    const out = chosen.findLastIndex((x) => x !== own && x[0].street > 0);
    if (out >= 0) chosen.splice(out, 1, many);
    many[1] = Math.max(many[1], sum(chosen.filter((x) => x !== many).map(([, w]) => w)) / 5); // two or three spots
  }
  // The same goes for rivers against one player (those with several do not stand in for them), and for what the results point to after the flop even when the week is about something else.
  // 3-bet pots come up in one drill only, so a sign there gets a spot or two whatever stands before it.
  const keep = new Set([own, many]);
  for (const [ok, part] of [...(pr.wanted || []).filter((ids, i) => !i || ids[0] === "3bet-pots").map((ids, i) => [(d) => ids.includes(d.id), i ? 7 : 4]), [(d) => d.street === 3 && !d.multi, 5]]) {
    const has = chosen.find(([d]) => ok(d));
    const x = has || ranked.find(([d]) => ok(d));
    if (!x) continue;
    if (!has) {
      const out = chosen.findLastIndex((y) => !keep.has(y) && y[0].street > 0);
      if (out >= 0) chosen.splice(out, 1, x);
      else chosen.push(x);
    }
    x[1] = Math.max(x[1], sum(chosen.filter((y) => y !== x).map(([, w]) => w)) / part);
    keep.add(x);
  }
  const total = sum(chosen.map(([, w]) => w)) || 1;
  const fresh = chosen.map(([d]) => ({ t: "drill", id: d.id }));
  const count = new Map(chosen.map(([d]) => [d.id, 1]));
  while (fresh.length < room && chosen.length) {
    const next = chosen.filter(([d]) => count.get(d.id) < free(d.id)).map(([d, w]) => [d.id, (w / total) * room - count.get(d.id)]).sort((a, b) => b[1] - a[1])[0]?.[0];
    if (!next) break;
    count.set(next, count.get(next) + 1);
    fresh.push({ t: "drill", id: next });
  }
  const why = chosen.sort((a, b) => (b === own) - (a === own) || b[1] - a[1]).slice(0, 3).map(([d]) => {
    const n = Math.round(pr.drills[d.id]?.n || 0);
    const score = pr.scores?.[d.id];
    return { id: d.id, ...(n < 5 && { fresh: true }), text: (own?.[0] === d ? "This week's focus. " : d === many?.[0] ? "Many live pots have three or more players. " : "") + (n < 5 || score === undefined ? "Comes up often, and you have hardly played it here." : n < 20 ? "Comes up often, and you have played too few here to judge." : score < 90 ? `You score ${score} out of 100, and it comes up often.` : "Comes up often in big pots. Keep it sharp.") };
  });
  return { todo: arrange([...repeats, ...asks, ...fresh.slice(0, Math.max(0, room))], alike, random), why };
}

const DO = { f: "folded", x: "checked", c: "called", b: "bet", r: "raised" };
const DOES = { f: "folds", x: "checks", c: "calls", b: "bets", r: "raises" };

/**
 * The one thing to work on from a session: {drill, text, n, wrong} or null when nothing was wrong.
 * `answers` are stored attempts with their `score`; `drills` gives the weight of each spot.
 */
export function oneThing(answers, drills) {
  const by = new Map();
  for (const a of answers) if (a.score < 100) by.set(a.d, [...(by.get(a.d) || []), a]);
  if (!by.size) return null;
  const w = (id) => drills.find((d) => d.id === id)?.weight || 0.5;
  const [drill, wrong] = [...by].map(([id, l]) => [id, l, sum(l.map((a) => 100 - a.score)) * w(id)]).sort((a, b) => b[2] - a[2])[0];
  const said = new Map();
  for (const a of wrong) {
    const acts = a.acts.map(readAct);
    const best = acts[mainOf({ acts, freq: a.f })]; // two sizes of a bet are one kind of play
    const mine = readAct(a.acts[a.a]);
    const k = mine.t === best.t ? "size" : mine.t + best.t;
    said.set(k, (said.get(k) || 0) + 1);
  }
  const [k, n] = [...said].sort((a, b) => b[1] - a[1])[0];
  const all = answers.filter((a) => a.d === drill).length;
  const lost = sum(wrong.filter((a) => a.s > 0).map((a) => a.l || 0));
  const what = k === "size" ? "you picked a size the solver rarely uses" : `you ${DO[k[0]]} where the solver mostly ${DOES[k[1]]}`;
  // Several misses, each of another kind: naming one of them as the reason would be made up.
  const mixed = wrong.length > 1 && n === 1;
  const cap = what[0].toUpperCase() + what.slice(1);
  // Opens that were too close to call are not told as mistakes.
  const near = wrong.filter((a) => tooClose(a, a.a)).length;
  const went = near === wrong.length ? "went against the solver" : "went wrong";
  const open = !near ? "" : near === wrong.length ? ` ${near === 1 ? "That was" : "All of them were"} too close to call wrong.` : ` ${near} of them ${near === 1 ? "was" : "were"} too close to call wrong.`;
  const text = (all === 1 ? `${cap}.${lost >= 0.05 ? ` That cost about ${lost.toFixed(2)} bb.` : ""}` : mixed ? `${wrong.length} of ${all} ${went}, each in a different way.${lost >= 0.05 ? ` Together that cost about ${lost.toFixed(2)} bb.` : ""}` : `${wrong.length} of ${all} ${went}${n === wrong.length && wrong.length > 1 ? ", every time because" : n > 1 ? `, ${n} of them because` : ":"} ${what}.${lost >= 0.05 ? ` Together that cost about ${lost.toFixed(2)} bb.` : ""}`) + open;
  return { drill, text, n: all, wrong: wrong.length, street: STREETS[wrong[0].s] };
}

/**
 * What to say of a hand played to its end: {title, text}. `all`, `graded`: how many decisions, and how many of them have a grade.
 * `worst`: {street, did, best, loss} of the graded decision that cost most, if one was wrong. Without a grade nothing is called good.
 */
export function handSum({ all, graded, lost, worst }, value = (x) => `${x.toFixed(2)} bb`) {
  if (worst) {
    const only = lost - worst.loss < 0.005;
    return { title: worst.street === "preflop" ? "Most lost before the flop" : `Most lost on the ${worst.street}`, text: `You chose to ${worst.did}, the solver mostly chooses to ${worst.best}. That cost about ${value(worst.loss)}${only ? ". Nothing else in this hand cost anything" : ` of the ${value(lost)} given up in this hand`}.` };
  }
  if (!graded) return { title: "Nothing was graded", text: "Every decision was too close or too uncertain to grade." };
  if (lost < 0.005) return { title: "Nothing lost", text: `Every ${graded < all ? "graded " : ""}decision was as good as the solver's.` };
  return { title: "Nothing worth fixing", text: `Only small change: ${value(lost)} over the whole hand, in decisions too close to call wrong.` };
}
