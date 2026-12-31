// "Ask me": which hand the tutor asks about, and what it asks next about the same hand. No page elements and no Claude: every question is a
// decision out of a solution, and it is asked only when the solver has a sure answer for each play that can be chosen (sureStep).
//
//   sources({plan, analysis, thinking})   -> [{id, why, drill | hand}]   what the player gets wrong most, the surest first
//   firstHand({nth, avoid, signal})       -> {d, why}
//   nextStep(steps, {signal})             -> {d, ask, kind, trunk} or null when there is no sure question left
//        steps: [{d, kind, trunk}]   `trunk`: the hand itself goes on; the others change one thing and leave the hand where it was
//   sentence(steps), drillFor(step)       what to take along, and the drill for exactly this
//   readPlay(text, d)                     -> {i} | {kind, sizes} | null   the play in the player's own words
import { bb } from "./util.js";
import { classOf, pretty, prettyAll, suit } from "./cards.js";
import { STREETS, actLabel, attempt, counts, grade, isAggro, isHint, kindOf, mainOf, preKey, readPreKey } from "./model.js";
import { SURE } from "./trust.js";
import * as store from "./store.js";
import { eased, narrow, within } from "./beginner.js";
import { analyse, flatten, handKind } from "./leaks.js";
import { reasoning, reminder } from "./reasoning.js";
import { soundPlan } from "./tutor-plan.js";
import { topic, topicOfDrill, topicOfSpot } from "./tutor-topics.js";
import { neighbour } from "./tutor-contrast.js";
import { change, offers } from "./tutor-whatif.js";
import { turnKinds } from "./playbook.js";
import { held, notes } from "./notes.js";

export const MOST = 5; // questions about one hand
export const LEAST = 3;
const PATIENCE = 15000; // ms to look for a hand among the weak spots
const low = (t) => t[0].toLowerCase() + t.slice(1);
const drillsMod = () => import("./drills.js");

/* ---------- is the answer sure? ---------- */

/** Has the solver a sure answer to this decision, whichever play is chosen? The limits are those of Practice; nothing is loosened here. */
export function sureStep(d, isSure) {
  if (!d?.freq?.length || d.acts.length < 2 || d.proxy || d.rough || d.doubt || d.marks || d.multi || d.limits || isHint(d) || d.hero?.cards?.length !== 2) return false;
  // Also with "Every kind of spot" on: there Practice deals rougher ones on request, but a verdict on somebody's thinking needs a sure answer.
  if (!isSure({ k: d.key, c: d.hero.cards, p: d.seats[d.hero.seat].name, s: d.street, acts: [] })) return false;
  const l = asked(d);
  const g = l.map((i) => grade(d, i));
  // Before the flop most calls of the big blind have a raise beside them that cannot be judged. Fold or call is a sure question all the same, so that is what is asked.
  return (l.length === d.acts.length || !d.street) && l.length > 1 && l.includes(mainOf(d)) && grade(d, mainOf(d)).score === 100 && g.some((x) => x.score < 100);
}
/** The plays the solver has a sure verdict on. */
export const asked = (d) => d.acts.map((_, i) => i).filter((i) => ((g) => counts(g) && !g.tied)(grade(d, i)));
/** So one-sided that nobody has to think: the next best kind of play gives up more than a third of the pot. */
export function dull(d) {
  if (d.look?.trivial && !narrow()) return true;
  if (!d.street || !d.ev) return false;
  const k = kindOf(d.acts[mainOf(d)]);
  const best = (f) => Math.max(...d.ev.filter((_, i) => f(kindOf(d.acts[i]))));
  return best((x) => x === k) - best((x) => x !== k) > 0.35 * d.pot;
}

/* ---------- where to begin ---------- */

/** Pure. The kept plan first, then proven weaknesses, a proven kind of wrong reason, and the latest costly mistakes. */
export function sources({ plan = null, analysis: a, thinking = null }) {
  const out = [];
  const ok = (id) => id && SURE.has(id);
  const add = (x) => out.some((y) => (x.drill && y.drill === x.drill) || (x.hand && y.hand === x.hand)) || out.push(x);
  const t = soundPlan(plan) && plan.leak && !plan.early && topic(plan.topic); // one made without anything proven says nothing about the player
  const own = t && t.drills.find(ok);
  if (own) add({ id: "plan", why: `This is what you work on this week: ${t.name}.`, drill: own });
  for (const l of a?.leaks || []) {
    const dr = [l.drill, ...(l.drills || [])].find(ok);
    if (dr) add({ id: "leak", why: `This is one of your proven weaknesses: ${low(l.title)}.`, drill: dr });
  }
  const lead = thinking?.lead;
  const said = lead?.proof.map((p) => p.a).find((x) => ok(x.d));
  if (said) add({ id: "reason", why: `Your reasons go wrong here most: ${low(lead.title)}.`, hand: said });
  for (const m of (a?.mistakes || []).filter((x) => ok(x.d)).slice(0, 3)) add({ id: "mistake", why: "This is close to a hand you got wrong lately.", hand: m });
  return out;
}
/** Pocket cards of hands noted in the session that runs now: nothing is said about those before it has ended (notes.js). */
const quiet = () => new Set(notes().filter(held).filter((x) => x.cards).map((x) => classOf(...x.cards)));

export async function firstHand({ nth = 0, avoid = new Set(), signal } = {}) {
  const m = await drillsMod();
  const all = store.all("sessions");
  const analysis = analyse(all);
  const list = sources({ plan: store.get("meta", "plan")?.plan, analysis, thinking: reasoning(flatten(all)) });
  const off = quiet();
  const opt = { now: true, fast: true, signal, avoid, level: 2 };
  const good = async (d) => d && !off.has(classOf(...d.hero.cards)) && sureStep(d, m.isSure) && !dull(d) && (d.street !== 3 || (await offers(d)).filter((x) => TWISTS.includes(x.id)).length > 1);
  let left = null; // sure, but plain
  const until = Date.now() + PATIENCE;
  const order = list.map((_, i) => list[(i + nth) % list.length]);
  for (const s of [...order, null]) {
    for (let k = 0; k < (s ? 4 : 16); k++) {
      if (signal?.aborted) throw new Error("cancelled");
      if (left && Date.now() > until) return left;
      if (s && Date.now() > until) break; // nobody waits for minutes: then one that needs no solving
      let d;
      try {
        if (s?.hand) d = await m.similar(s.hand, { ...opt, other: k < 3 });
        else {
          const dr = s ? m.drill(s.drill) : m.choose(m.profile(all, analysis), [], within(m.DRILLS.filter((x) => x.quick && SURE.has(x.id))));
          if (!dr || dr.available === false || (s && narrow() && !within([dr, ...m.DRILLS]).includes(dr))) break;
          d = await dr.make(eased(dr, opt));
        }
      } catch (e) {
        if (signal?.aborted) throw e;
        if (!s && k > 3) throw e;
        break;
      }
      const why = s ? s.why : list.length ? "There is no sure question from your weak spots right now, so this is another one." : "Nothing about your play is proven yet, so this is an ordinary spot.";
      if (await good(d)) return { d, why, id: s?.id || "any" };
      if (!left && d && !off.has(classOf(...d.hero.cards)) && sureStep(d, m.isSure) && d.street < 3) left = { d, why, id: s?.id || "any" };
    }
  }
  if (left) return left;
  throw new Error("The solver found no hand it is sure enough about just now.");
}

/* ---------- one step deeper ---------- */

const TWISTS = ["size", "suit", "kicker"];
const seatOf = (d) => d.seats[d.hero.seat].name;
const foeOf = (d) => d.seats.find((s, i) => !s.folded && i !== d.hero.seat)?.name || "the other player";
const does = (who, a, pot) => (a.t === "x" ? `${who} checks` : a.t === "c" ? `${who} calls` : a.t === "f" ? `${who} folds` : a.allin ? `${who} goes all-in` : a.t === "b" ? `${who} bets ${bb(a.to)} bb` : `${who} raises to ${bb(a.to)} bb`);
const again = (d, over) => ({ k: d.key, c: d.hero.cards, p: seatOf(d), d: d.street ? "full-hand" : d.drill, ...over });
const top = (mix, ok) => mix.reduce((m, x, i) => (ok(i) && (m < 0 || x > mix[m]) ? i : m), -1);
const shuffled = (l, random) => l.map((x) => [random(), x]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);

/** The other player answers the solver's play with a bet or a raise. */
async function* back(d) {
  const i = mainOf(d);
  if (d.view.next(i) !== "node" || !d.tree.has([...d.steps, i])) return;
  const n = await d.tree.node([...d.steps, i]);
  const j = top(n.mix, (k) => isAggro(n.acts[k]) && n.next(k) === "node");
  if (j < 0 || n.mix[j] < 0.05) return;
  yield { path: [...d.path, i, j], ask: `And if ${does(foeOf(d), n.acts[j])}?` };
}
/** The next card, after the solver's play and the answer that keeps the pot open. */
async function* card(d, random) {
  if (d.street > 2) return;
  const i = mainOf(d);
  let path = [...d.path, i];
  let said = "";
  if (d.view.next(i) === "node") {
    if (!d.tree.has([...d.steps, i])) return;
    const n = await d.tree.node([...d.steps, i]);
    const j = top(n.mix, (k) => n.next(k) === "card");
    if (j < 0 || n.mix[j] < 0.05) return;
    path = [...path, j];
    said = `${does(foeOf(d), n.acts[j])} and `;
  } else if (d.view.next(i) !== "card") return;
  const kinds = new Map();
  const deck = shuffled([...Array(52).keys()].filter((c) => !d.board.includes(c) && !d.hero.cards.includes(c)), random);
  for (const c of deck) for (const k of turnKinds(d.board, c)) kinds.has(k) || kinds.set(k, c);
  const cards = [...new Set([...shuffled(["flush", "straight", "over", "pair"], random), "blank"].map((k) => kinds.get(k)).filter((c) => c !== undefined))].slice(0, 3);
  for (const c of cards) yield { path: [...path, "23456789TJQKA"[c >> 2] + "cdhs"[suit(c)]], ask: `And if ${said}the ${STREETS[d.street + 1].toLowerCase()} is the ${pretty(c)}?`, card: true };
}
/** From the start of a new street to the player's own decision: the other player does what the solver does there most. */
async function toMe(m, d, x) {
  const seat = seatOf(d);
  const at = await m.replay(again(d, { k: `${d.key.split("|")[0]}|${x.path.join(".")}`, p: seat })).catch(() => null);
  if (at?.view.player === d.view.player) return { d: at, ask: x.ask };
  if (!at || !x.card) return null;
  const v = at.view; // the other player is first to act there
  const j = top(v.mix, (k) => v.next(k) === "node");
  if (j < 0) return null;
  const on = await m.replay(again(d, { k: `${d.key.split("|")[0]}|${[...x.path, j].join(".")}` })).catch(() => null);
  return on && { d: on, ask: `${x.ask} ${does(foeOf(d), v.acts[j])}.` };
}
/** One thing changed: the size of the bet faced, the suits, or the side card. */
async function twist(m, d, done) {
  const can = (await offers(d)).map((x) => x.id);
  const out = [];
  for (const id of TWISTS.filter((x) => can.includes(x) && !done.includes(x))) {
    const x = await change(d, id).catch(() => null);
    const b = x?.sides[1].d;
    if (!b) continue;
    let k = d.key;
    if (id === "size") k = `${d.key.split("|")[0]}|${[...d.path.slice(0, -1), b.steps.at(-1)].join(".")}`;
    const at = await m.replay(again(d, { k, c: b.hero.cards })).catch(() => null);
    const last = (y) => y.trail.filter((t) => t.a).at(-1)?.a;
    if (at) out.push({ d: at, kind: id, ask: id === "size" ? `Back to your hand. And if ${foeOf(d)} had ${last(at).allin ? "gone all-in" : `made it ${bb(last(at).to)} bb`} instead of ${last(d).allin ? "going all-in" : `${bb(last(d).to)} bb`}?` : `Same spot, but you hold ${prettyAll(at.hero.cards)} instead of ${prettyAll(d.hero.cards)}. What now?` });
  }
  return out;
}
/** Before the flop: the same hand in another seat, or the nearest hand that is played the other way. */
async function before(m, d, done) {
  const { line, stack, players: n = 6, stacks } = readPreKey(d.key);
  const out = [];
  const put = async (o, x) => {
    const at = await m.replay({ ...again(d), ...o }).catch(() => null);
    if (at) out.push({ d: at, ...x(at) });
  };
  if (!done.includes("near")) {
    const x = neighbour(d);
    if (x) await put({ c: x.cards }, () => ({ kind: "near", ask: `Same seat, but you hold ${x.name}. What now?` }));
  }
  if (!done.includes("seat") && !stacks && n >= 6) {
    const up = line.findIndex((t) => t !== "f");
    const extra = n - 6;
    const l = [0, 1, 2, 3].map((i) => (up < 0 ? Array(extra + i).fill("f") : line.length === n - 1 && line.slice(up + 1).every((t) => t === "f") ? Object.assign(Array(n - 1).fill("f"), { [extra + i]: line[up] }) : null)).filter((x) => x && x.join() !== line.join());
    const far = (x) => Math.abs((up < 0 ? x.length - line.length : x.findIndex((t) => t !== "f") - up));
    for (const x of l.sort((p, q) => far(q) - far(p))) {
      const was = out.length;
      await put({ k: preKey(x, stack, n), p: undefined }, (at) => ({ kind: "seat", ask: up < 0 ? `Same hand, but you sit in ${seatOf(at)}. Everybody before you folds. What now?` : `Same hand, but ${raiserOf(at)} raises instead of ${raiserOf(d)}. What now?` }));
      if (out.length > was && kindOf(out.at(-1).d.acts[mainOf(out.at(-1).d)]) !== kindOf(d.acts[mainOf(d)])) break; // the answer turns: that is the one to ask
    }
    // Of the seats the one that turns the answer, or else the first.
    const seats = out.filter((x) => x.kind === "seat");
    if (seats.length > 1) out.splice(0, out.length, ...out.filter((x) => x.kind !== "seat"), seats.at(-1), ...seats.slice(0, -1));
  }
  if (!done.includes("same")) {
    const x = neighbour(d, { same: true });
    if (x) await put({ c: x.cards }, () => ({ kind: "same", ask: `And with ${x.name} in the same seat?` }));
  }
  return out;
}
const raiserOf = (d) => /^(\S+) raises/.exec([...(d.history || [])].reverse().find((t) => / raises/.test(t)) || "")?.[1];

const best = (d) => kindOf(d.acts[mainOf(d)]);
/** What comes after these steps. The hand itself goes on after every second question at the latest; in between one thing is changed. */
export async function nextStep(steps, { signal, random = Math.random } = {}) {
  if (steps.length >= MOST) return null;
  const m = await drillsMod();
  const trunk = steps.filter((x) => x.trunk).at(-1).d;
  const at = steps.findLastIndex((x) => x.trunk);
  const here = steps.slice(at + 1).map((x) => x.kind);
  const seen = new Set(steps.map((x) => `${x.d.key} ${x.d.hero.cards}`));
  const fine = (x) => x?.d && !seen.has(`${x.d.key} ${x.d.hero.cards}`) && sureStep(x.d, m.isSure);
  let plain = null;
  const take = (x, trunk) => {
    if (!fine(x)) return null;
    const y = { d: x.d, ask: x.ask, kind: x.kind, trunk };
    // Other suits that change nothing are a poor question: only when there is no better one.
    const idle = x.kind === "suit" && best(x.d) === best(steps.filter((s) => s.trunk).at(-1).d);
    if (!dull(x.d) && !idle) return y;
    plain ??= y;
    return null;
  };
  const stop = () => {
    if (signal?.aborted) throw new Error("cancelled");
  };
  if (!trunk.street) {
    for (const x of await before(m, trunk, here)) { const y = take(x, false); if (y) return y; }
    return plain;
  }
  const goOn = async () => {
    for (const [kind, gen] of random() < 0.4 ? [["back", back(trunk)], ["card", card(trunk, random)]] : [["card", card(trunk, random)], ["back", back(trunk)]]) {
      for await (const x of gen) {
        stop();
        const y = take({ ...(await toMe(m, trunk, x)), kind }, true);
        if (y) return y;
      }
    }
    return null;
  };
  const turn = async () => {
    for (const x of await twist(m, trunk, here)) { stop(); const y = take(x, false); if (y) return y; }
    return null;
  };
  // The same hand has to get further, so a street is not circled for long.
  const first = trunk.street < 3 && (here.length > 0 || random() < 0.5) ? [goOn, turn] : [turn, goOn];
  for (const f of first) { const y = await f(); if (y) return y; }
  return plain;
}

/* ---------- the play in the player's words ---------- */

const PLAYS = [["fold", /\b(?:fold(?:ing)?|muck|give (?:it )?up|let it go|lay (?:it )?down)\b/], ["check", /\bcheck(?:ing)?\b(?! ?-?rais)/], ["call", /\bcall(?:ing)?\b/], ["raise", /\b(?:rais(?:e|ing)|re-?rais(?:e|ing)|bet(?:ting)?|shov(?:e|ing)|jam(?:ming)?|all[- ]?in|check-?rais(?:e|ing)|[34]-?bet(?:ting)?|open(?:ing)?)\b/]];
const NOT = /\b(?:not|never|no|don't|dont|won't|wouldn't|can't|cannot|isn't|instead of|rather than|than|if|he|she|they|villain|people|opponents?|nobody|everybody|hands|to)\s+(?:\w+\s+){0,2}$/;
const REASON = /[,.;:!\n]|\b(?:because|cause|cuz|since|as|so that|to (?:get|make|protect|see|win))\b/;
/** Where there is one play that can be meant and nothing else, it is taken; everything else is asked back. */
export function readPlay(text, d) {
  const t = String(text).toLowerCase().replace(/’/g, "'");
  const find = (s) => [...new Set(PLAYS.flatMap(([k, re]) => [...s.matchAll(new RegExp(re, "g"))].filter((x) => !NOT.test(s.slice(0, x.index))).map(() => k)))];
  const head = t.split(REASON)[0];
  const l = find(head);
  const kinds = l.length ? l : find(t);
  if (kinds.length !== 1) return null;
  const all = d.acts.map((a, i) => ({ a, i })).filter(({ a }) => kindOf(a) === kinds[0]);
  if (!all.length) return { none: kinds[0] };
  if (all.length === 1) return { i: all[0].i };
  if (/\b(?:shov|jam|all[- ]?in)/.test(t)) return all.find(({ a }) => a.allin) || { sizes: all.map((x) => x.i) };
  const pot = d.pot;
  const share = /(\d+(?:\.\d+)?)\s?(?:%|percent)/.exec(head)?.[1] / 100 || (/\b(?:third|1\/3)\b/.test(head) ? 0.33 : /\bhalf\b|\b1\/2\b/.test(head) ? 0.5 : /\b(?:two[- ]thirds|2\/3)\b/.test(head) ? 0.67 : /\b(?:three[- ]quarters|3\/4)\b/.test(head) ? 0.75 : /\bpot\b/.test(head) ? 1 : 0);
  const to = +(/(\d+(?:\.\d+)?)\s?(?:bb|big blinds?)\b/.exec(head)?.[1] || 0) || (share && all.every(({ a }) => a.t === "b") ? share * pot : 0);
  if (!to) return { sizes: all.map((x) => x.i) };
  const best = all.filter(({ a }) => a.to).sort((x, y) => Math.abs(Math.log(x.a.to / to)) - Math.abs(Math.log(y.a.to / to)))[0];
  return best && Math.abs(Math.log(best.a.to / to)) < 0.3 ? { i: best.i } : { sizes: all.map((x) => x.i) };
}

/* ---------- the end ---------- */

const wrongPlay = (x) => counts(x.g) && x.g.score < 100;
const wrongReason = (x) => (x.why?.r || []).find((r) => r.i && r.v === "wrong");
/** The one thing to remember: from the dearest wrong play, else from a wrong reason behind a right one, else from the last question. {text, step} or null. */
export function sentence(steps) {
  const bad = steps.filter(wrongPlay).filter((x) => x.tip).sort((a, b) => a.g.score - b.g.score || (b.g.loss || 0) - (a.g.loss || 0))[0];
  if (bad) return { text: bad.tip, step: bad };
  for (const x of steps) {
    const r = wrongReason(x);
    const t = r && reminder(kindOf(x.d.acts[x.i]), r.i);
    if (t) return { text: t, step: x };
  }
  const last = steps.filter((x) => x.tip).at(-1);
  return last ? { text: last.tip, step: last } : null;
}
/** A drill of just such spots: same seats, same street, same kind of hand. {spec} or {drill, name}; null where there is nothing sure to deal. */
export async function drillFor(step) {
  const m = await drillsMod();
  const { d } = step;
  const kind = handKind(attempt(d, 0));
  const [me, foe] = [seatOf(d), foeOf(d)];
  const cap = (t) => t[0].toUpperCase() + t.slice(1);
  const tries = [];
  const six = d.seats.length > 6 ? { seats: d.seats.length } : {};
  if (d.street) {
    const street = STREETS[d.street].toLowerCase();
    const ups = d.trail.filter((x) => x.a && x.street === d.street && isAggro(x.a)).length;
    const facing = !(d.toCall > 0) ? "check" : ups > 1 ? "raise" : "bet";
    const what = `${facing === "check" ? "nobody has bet yet" : `facing a ${facing}`} on the ${street}`;
    const base = { street, hero: [me], villain: [foe], pot: ["raised"], facing, ...six };
    tries.push({ ...base, name: `${cap(kind)}, ${what}`, blurb: `${me} against ${foe}, with the kind of hand you were just asked about.`, hands: [kind] }, { ...base, name: `${me} against ${foe}, ${what}`, blurb: "The spot you were just asked about, with all kinds of hands." });
  } else {
    const up = readPreKey(d.key).line.filter((t) => /^[ra]/.test(t)).length;
    const spot = ["rfi", "vs_open", "vs_3bet"][up];
    const base = { street: "preflop", hero: [me], spots: [spot], ...(up && raiserOf(d) && { villain: [raiserOf(d)] }), ...six };
    if (spot) tries.push({ ...base, name: up ? `${me} facing a raise from ${raiserOf(d)}` : `Opening from ${me}`, blurb: "The spot you were just asked about, with all kinds of hands." });
  }
  for (const spec of tries) {
    const v = m.validateSpec(spec);
    if (v?.ok && m.sureOf(v.spec) !== "none") return { spec: v.spec };
  }
  const id = (topicOfDrill(d.drill) || topicOfSpot(d))?.drills.find((x) => m.drill(x)?.available !== false && SURE.has(x));
  return id ? { drill: id, name: m.drill(id).name } : null;
}
