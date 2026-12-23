// What the tutor remembers about the player: a short list of plain sentences in one `meta` document, written by the
// app (never by Claude) and open to the player to read, change and delete (tutor-memory-view.js).
//
//   list: [{id, kind, text, t, n, own}]   kind: "explained" | "struggled" | "likes" | "own"
//   own: the player wrote or changed it, so the app leaves the words alone.  dropped: {id: t} what the player deleted
//   past: {id: t} what the app took off by itself, so that another device takes it off too
import { day } from "./util.js";
import { MEMORY } from "./join.js";
import * as store from "./store.js";
import { settings } from "./settings.js";
import { topic, topicOf, topicOfSpot } from "./tutor-topics.js";

const DOC = "tutor-memory";
const MOST = MEMORY;
const LONG = 200;
const REST = 30 * 864e5; // something deleted does not come back by itself for this long

/* ---------- pure ---------- */

/** How players say what kind of explanation they want. `times`: how often before it counts as a habit. */
export const LIKES = [
  { id: "short", not: "deep", times: 1, re: /\b(shorter|too long|keep it short|in short|briefer|be brief|less text|tl;?dr)\b/i, text: "Prefers short answers", tell: "Keep answers under 70 words." },
  { id: "deep", not: "short", times: 1, re: /\b(more detail|in depth|go deeper|longer answer|explain (it )?fully)\b/i, text: "Likes detailed answers", tell: "Up to 180 words are welcome." },
  { id: "plain", times: 1, re: /\b(simpler|plain(er)? (words|english)|too technical|like i'?m (five|5|new)|eli5|less jargon|don'?t know what .{2,30} means)\b/i, text: "Prefers plain words without jargon", tell: "Avoid poker jargon, or explain it in the same sentence." },
  { id: "examples", times: 2, re: /\b(example|show me a (hand|spot)|similar hand)\b/i, text: "Learns from example hands", tell: "Use one concrete hand from the facts or an [[example]]." },
  { id: "numbers", times: 2, re: /\b(the (maths?|numbers|calculation)|how (do|did) you (calculate|work out)|exact numbers?)\b/i, text: "Likes to see the sums", tell: "Show the sum behind a price or a fold share." },
];
const LOST = /\b(i (still )?(don'?t|do not) (get|understand|follow)|makes no sense|confus(ed|ing)|i'?m lost|still unsure)\b/i;

const clean = (t) => String(t || "").replace(/\s+/g, " ").trim().slice(0, LONG);
const fix = (doc) => ({ list: (Array.isArray(doc?.list) ? doc.list : []).filter((x) => x && typeof x.id === "string" && typeof x.text === "string" && MOST[x.kind]), dropped: [doc?.dropped, doc?.gone].find((x) => x && typeof x === "object") || {}, // "gone" until December 2026, which an account reads as a deleted document
   past: doc?.past && typeof doc.past === "object" ? doc.past : {}, heard: doc?.heard && typeof doc.heard === "object" ? doc.heard : {} });
const trim = (list) => Object.keys(MOST).flatMap((k) => list.filter((x) => x.kind === k).sort((a, b) => b.t - a.t).slice(0, MOST[k]));

/** Add a sentence or refresh the one with the same id. */
function put(m, kind, id, text, now) {
  if (now - (m.dropped[id] || 0) < REST) return m;
  const was = m.list.find((x) => x.id === id);
  const x = { ...was, id, kind, text: was?.own ? was.text : text, t: now, n: (was?.n || 0) + 1 };
  return { ...m, list: trim([x, ...m.list.filter((y) => y.id !== id)]) };
}
export const explained = (m, id, now) => (topic(id) ? put(m, "explained", "e-" + id, cap(topic(id).name), now) : m);
export function struggled(m, id, now) {
  return topic(id) ? put(m, "struggled", "s-" + id, cap(topic(id).name), now) : m;
}
/** Good results take a struggle off the list. */
export const mastered = (m, id, now = Date.now()) => (m.list.some((x) => x.id === "s-" + id && !x.own) ? { ...m, list: m.list.filter((x) => x.id !== "s-" + id), past: { ...m.past, ["s-" + id]: now } } : m);
const cap = (s) => s[0].toUpperCase() + s.slice(1);

/** What a question of the player's says about how they like to be taught, and what they are stuck on. */
export function heard(m, text, topicId, now) {
  let out = m;
  for (const l of LIKES) {
    if (!l.re.test(text)) continue;
    const n = (out.heard[l.id] || 0) + 1;
    out = { ...out, heard: { ...out.heard, [l.id]: n } };
    if (n < l.times) continue;
    out = put({ ...out, list: out.list.filter((x) => x.id !== "l-" + l.not || x.own) }, "likes", "l-" + l.id, l.text, now);
  }
  return LOST.test(text) && topicId ? struggled(out, topicId, now) : out;
}

/** For the first message of a chat. Short, since it travels with every question. */
export function memoryLines(m, about) {
  const of = (k) => m.list.filter((x) => x.kind === k);
  const out = [];
  const seen = of("explained").sort((a, b) => (b.id === "e-" + about) - (a.id === "e-" + about)).slice(0, 6);
  if (seen.length) out.push(`explained before: ${seen.map((x) => `${x.text} (${day(x.t)}${x.n > 2 ? `, ${x.n} times` : ""})`).join("; ")}`);
  if (of("struggled").length) out.push(`has found hard: ${of("struggled").map((x) => x.text).join("; ")}`);
  if (of("likes").length) out.push(`likes: ${of("likes").map((x) => (x.own ? x.text : LIKES.find((l) => "l-" + l.id === x.id)?.tell || x.text)).join(" ")}`);
  if (of("own").length) out.push(`in the player's own words: ${of("own").map((x) => `"${x.text}"`).join("; ")}`);
  return out.length ? [`Your memory of this player: ${out.join(". ")}. Refer back to an idea explained before in a few words instead of explaining it again, unless they ask or found it hard.`] : [];
}

/* ---------- kept on the account ---------- */

export const remembers = () => settings().tutorMemory !== false;
export const memory = () => fix(store.get("meta", DOC));
const write = (m) => store.put("meta", DOC, { kind: DOC, list: m.list, dropped: m.dropped, past: m.past, heard: m.heard });
const change = (f) => {
  if (!remembers()) return;
  const was = memory();
  const now = f(was);
  if (now !== was) write(now);
};
export const noteStruggle = (id) => change((m) => struggled(m, id, Date.now()));
export const noteMastered = (id) => change((m) => mastered(m, id));
/** After an answer the player asked for. */
export function noteTalk(chat) {
  const asked = [...chat.turns].reverse().find((t) => t.role === "user")?.text || "";
  const about = topicOf(asked) || (chat.ctx?.decision ? topicOfSpot(chat.ctx.decision) : topicOf(chat.title));
  change((m) => {
    const x = about ? explained(m, about.id, Date.now()) : m;
    return heard(x, asked, about?.id, Date.now());
  });
}
export const factsFor = (chat) => (remembers() ? memoryLines(memory(), (chat.ctx?.decision ? topicOfSpot(chat.ctx.decision) : topicOf(chat.title))?.id) : []);

/** The player's own hand on it. */
export const edit = (id, text) => {
  const t = clean(text);
  const m = memory();
  write(t ? { ...m, list: m.list.map((x) => (x.id === id ? { ...x, text: t, own: true, at: Date.now() } : x)) } : without(m, id));
};
const without = (m, id) => ({ ...m, list: m.list.filter((x) => x.id !== id), dropped: { ...m.dropped, [id]: Date.now() } });
export const drop = (id) => write(without(memory(), id));
export function add(text) {
  const t = clean(text);
  if (!t) return;
  const m = memory();
  write({ ...m, list: trim([{ id: "o-" + Date.now().toString(36), kind: "own", text: t, t: Date.now(), n: 1, own: true }, ...m.list]) });
}
export const forgetAll = () => store.remove("meta", DOC);
