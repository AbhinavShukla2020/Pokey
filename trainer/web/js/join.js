// Documents that two devices may both change before they hear of each other. For most documents the later version stands;
// for these, what each device added counts, whichever version is the later one. Pure functions, used by store.js, and by the
// iPhone app's "Add a copy" (ios/Pokey/Core/History.swift), which reads this file by itself: so it imports nothing.
//
// JOIN["meta/<id>"](a, b): the newer version with what it lacks from the older one, or null when it lacks nothing. Joining the
// result with either version again must give null, or two devices would pass the document back and forth for ever.

/** Of two notes on one lesson the one that knows more: whichever was proved or checked last. */
export const later = (a, b) => (!a ? b : !b ? a : Math.max(b.at || 0, b.seen || 0) > Math.max(a.at || 0, a.seen || 0) ? b : a);

const obj = (x) => (x && typeof x === "object" && !Array.isArray(x) ? x : {});
const list = (x) => (Array.isArray(x) ? x : []);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
/** The larger number under each name. */
const most = (a, b) => Object.fromEntries([...new Set([...Object.keys(obj(a)), ...Object.keys(obj(b))])].sort().map((k) => [k, Math.max(+obj(a)[k] || 0, +obj(b)[k] || 0)]));

/** How many sentences of each kind the tutor remembers. */
export const MEMORY = { explained: 12, struggled: 6, likes: 4, own: 8 };
export const NOTES = 12;
/** Ways of explaining that rule each other out. */
const EITHER = [["l-short", "l-deep"]];
const lately = (x, y) => (y.t || 0) - (x.t || 0) || (x.id < y.id ? -1 : 1);

/**
 * Lists of {id, t} with deletions: `dropped` {id: t} by the player, `past` {id: t} by the app. The later sentence stands, but
 * words the player wrote (`own`, changed at `at`) stay over the app's.
 */
function sentences(a, b) {
  const [dropped, past] = [most(a.dropped, b.dropped), most(a.past, b.past)];
  const by = new Map();
  for (const x of [...list(a.list), ...list(b.list)]) {
    if (!x?.id) continue;
    const y = by.get(x.id);
    if (!y) by.set(x.id, x);
    else {
      const top = (x.t || 0) > (y.t || 0) ? x : y;
      const own = [y, x].filter((q) => q.own).sort((p, q) => (q.at || 0) - (p.at || 0))[0];
      by.set(x.id, { ...top, ...(own && { text: own.text, own: true, ...(own.at && { at: own.at }) }), ...((x.n || y.n) && typeof x.n === "number" && typeof y.n === "number" && { n: Math.max(x.n, y.n) }) });
    }
  }
  const stays = (x) => Math.max(dropped[x.id] || 0, past[x.id] || 0) < Math.max(x.t || 0, x.at || 0);
  return { dropped, past, list: [...by.values()].filter(stays).sort(lately) };
}
function joined(a, b, tidy) {
  const out = tidy(a, b);
  return same(out, tidy(a, a)) ? null : { ...a, ...out };
}

/* ---------- today's session ---------- */

const text = (x) => JSON.stringify(x);
/** Take one spot of the plan off: this one, or the first when the plan has no such spot. */
export function without(todo, item) {
  const i = todo.findIndex((x) => text(x) === text(item));
  return todo.filter((_, j) => j !== (i < 0 ? 0 : i));
}
const day = (d) => ({ day: d.day, done: d.done, right: d.right, work: obj(d.work).drill });
/** One line per day, the fuller one where both have it. */
function days(a, b, extra, but) {
  const by = new Map();
  for (const x of [...list(a.past), ...list(b.past), ...extra]) if (x?.day && x.day !== but && x.done && !((by.get(x.day)?.done || 0) >= x.done)) by.set(x.day, x);
  return [...by.values()].sort((x, y) => (x.day < y.day ? -1 : 1)).slice(-60);
}
function daily(a, b) {
  if (a.day !== b.day) {
    // Somebody went on past midnight: the later day is today's, and the other one goes into the past.
    const [late, early] = a.day > b.day ? [a, b] : [b, a];
    const past = days(late, early, [day(early)], late.day);
    return late === a && same(past, days(a, a, [], a.day)) ? null : { ...late, past };
  }
  const past = days(a, b, [], a.day);
  const [mine, theirs] = [obj(a.ticks), obj(b.ticks)];
  const more = Object.keys(theirs).filter((k) => !mine[k]);
  // Days counted by an older version of the app have no ticks to compare, and keep their count.
  const old = (d) => Math.max(0, (d.done || 0) - Object.keys(obj(d.ticks)).length);
  if (!more.length && old(b) <= old(a) && (a.work || !b.work) && same(past, days(a, a, [], a.day))) return null;
  const ticks = { ...mine, ...Object.fromEntries(more.map((k) => [k, theirs[k]])) };
  const right = (d) => (d.right || 0) - Object.values(obj(d.ticks)).filter((x) => x.right).length;
  const base = old(b) > old(a) ? b : a;
  return {
    ...a, past, ticks, work: a.work || b.work || null, todo: more.reduce((l, k) => without(l, theirs[k].item), list(a.todo)),
    done: old(base) + Object.keys(ticks).length, right: right(base) + Object.values(ticks).filter((x) => x.right).length,
  };
}

/**
 * A document as this version writes it. Until December 2026 the tutor's memory named what the player deleted `gone`, which a
 * store reads as a deleted document. Devices that have not updated still write it, and would delete what carries that name.
 */
export function mend(k, doc) {
  if (k !== "meta/tutor-memory" || !doc || typeof doc.gone !== "object" || !doc.gone) return doc;
  const { gone, ...rest } = doc;
  return { ...rest, dropped: most(doc.dropped, gone) };
}

/**
 * Were two answers worked out with the same rules and charts? `v` is "rules|names of the chart files", and a page whose files have no such names (our own server,
 * the iPhone app) says nothing about them: that is no reason to throw away what a computer has worked out.
 */
export const sameRules = (a, b) => {
  const [[r, x], [q, y]] = [a, b].map((v) => [String(v).split("|")[0], String(v).split("|").slice(1).join("|").replace(/,/g, "")]);
  return r === q && (x === y || !x || !y);
};
/** What was found out about a hand: verdicts behind a flop that one device has solved stay, though another device without that flop looked at the hand later. */
function judged(a, b) {
  if (a.kind !== "solved" || b.kind !== "solved" || a.of !== b.of || !sameRules(a.v, b.v)) return null;
  const own = list(b.spots).filter((x) => x?.from === "own" && !list(a.spots).some((y) => y?.at === x.at && y.from === "own"));
  if (!own.length) return null;
  const at = new Set(own.map((x) => x.at));
  return { ...a, spots: [...list(a.spots).filter((x) => x && !at.has(x.at)), ...own].sort((x, y) => x.at - y.at) };
}
/** Answers of one session given in two places at once: none is lost and none counts twice. An answer has its time and its spot; answers are changed (a star, a reason) but never taken out. */
function run(a, b) {
  if (!Array.isArray(a.hands) || !Array.isArray(b.hands)) return null;
  const name = (x) => `${x?.t}|${x?.k}|${x?.c}`;
  const have = new Set(a.hands.map(name));
  const more = b.hands.filter((x) => x?.t && !have.has(name(x)));
  return more.length ? { ...a, hands: [...a.hands, ...more].sort((x, y) => x.t - y.t) } : null;
}
/** What becomes of the version here (or none) when another one arrives: the joined document, or null when the later one stands. */
export function join(k, mine, doc) {
  const how = JOIN[k] || (k.startsWith("sessions/") && run) || (k.startsWith("meta/hs-") && judged);
  if (!how || !mine || doc.gone === true) return null;
  const newer = (doc.at || 0) > (mine.at || 0) ? doc : mine;
  const out = how(newer, newer === doc ? mine : doc);
  return out && { ...out, at: Math.max(mine.at || 0, doc.at || 0) + 1 };
}

export const JOIN = {
  "meta/lessons"(a, b) {
    const mastery = { ...b.mastery, ...a.mastery };
    // A check made on the other device is not asked again here: of two notes on one lesson the one that knows more counts.
    for (const x in mastery) mastery[x] = later(a.mastery?.[x], b.mastery?.[x]);
    const more = Object.keys(b.done || {}).some((x) => !a.done?.[x]) || Object.keys(mastery).some((x) => mastery[x] !== a.mastery?.[x]);
    return more ? { ...b, ...a, done: { ...b.done, ...a.done }, ...((a.mastery || b.mastery) && { mastery }) } : null;
  },
  "meta/quickfire"(a, b) {
    const best = { ...a.best };
    let more = false;
    for (const [game, x] of Object.entries(b.best || {})) for (const [k, v] of Object.entries(x || {})) {
      if (typeof v === "number" && v > (best[game]?.[k] || 0)) (best[game] = { ...best[game], [k]: v }), (more = true);
    }
    return more ? { ...a, best } : null;
  },
  "meta/review"(a, b) {
    if (!Array.isArray(a.done) || !Array.isArray(b.done)) return null;
    const old = b.done.filter((x) => !a.done.includes(x));
    // The list has an end (progress.js). Past it the later version stands, or two devices would pass it back and forth.
    return old.length && old.length + a.done.length <= 400 ? { ...a, done: [...old, ...a.done] } : null;
  },
  "meta/coach-notes": (a, b) => joined(a, b, (x, y) => {
    const { dropped, list: l } = sentences(x, y);
    return { list: l.slice(0, NOTES), dropped };
  }),
  "meta/tutor-memory": (a, b) => joined(a, b, (x, y) => {
    const { dropped, past, list: l } = sentences(x, y);
    const off = EITHER.flatMap((ids) => l.filter((q) => ids.includes(q.id) && !q.own).slice(1));
    return { list: Object.keys(MEMORY).flatMap((k) => l.filter((q) => q.kind === k && !off.includes(q)).slice(0, MEMORY[k])), dropped, past, heard: most(x.heard, y.heard) };
  }),
  "meta/daily": daily,
};
