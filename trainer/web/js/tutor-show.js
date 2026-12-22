// Draws the tutor's answers: words, and the pictures and links Claude placed between them.
//
//   render(text, {chat, index, live, into, keep, leave}) -> element
//     chat    the Chat the answer belongs to (its hand, and where picked examples are kept); without one, markers that
//             need a hand become a plain line
//     index   which turn of the chat this is
//     live    the answer is still being written: half a marker is held back and an unfinished one keeps its place
//     into    the element an earlier call gave for the same answer; only what changed is touched
//     keep    a Map that hands pictures over when an answer is drawn anew, so nothing blinks or loses its place
//     leave   called before another screen opens; may return the function that brings the chat back
//
// The markers are in tutor-marks.js, the lookups in tutor-spot.js, the pictures in tutor-pictures.js, the links in
// tutor-cards.js. All text ends up in text nodes.
import { h, fill, markdown } from "./util.js";
import { LINKS, readMark, showHelp, split } from "./tutor-marks.js";
import { Gone, NotSolved } from "./tutor-spot.js";
import { PICTURES, handList } from "./tutor-pictures.js";
import { CARDS, leaveFor } from "./tutor-cards.js";
import { MORE_CARDS } from "./tutor-more.js";
import { libraryIndex } from "./tree.js";
import * as store from "./store.js";

/** The house style has no em dashes; answers now and then do. */
export const tidy = (t) => String(t || "").replace(/\s*\u2014\s*/g, ", ");

/* ---------- keeping the place ---------- */

// Heights in px of the parts under a picture's title; "sq" is a chart, as high as it is wide.
const HOLES = {
  range: () => ["sq", 76], ranges: () => [50, 22, "sq", 22, 38], makeup: (a, post) => [22, a.who && !/both|all/i.test(a.who) ? (post ? 220 : 308) : post ? 220 : 308, 22],
  plays: (a, post) => [post ? 220 : 308, 76], hand: (a, post, n) => (n > 1 ? [24 + n * 38] : [12, 76]),
  nextcard: () => [164, 22, 22], equity: () => [40, 38], odds: () => [40, 26, 26], line: (a, post, n, street) => [(street + 1) * 45 + street],
  example: (a, post, n, street, fresh) => [...(post ? [40] : []), (a.kind || "opposite") === "opposite" && !a.drill ? 105 : 52],
  solve: () => [40], quiz: () => [56, 80, 48], moment: () => [56, 72], spots: () => [22, 330, 100],
};
function skeleton(kind, a, ctx) {
  const d = ctx?.decision;
  const post = !a.line && (!!a.flop || !!d?.street || !!ctx?.place?.flop);
  const holes = LINKS.has(kind) && !HOLES[kind] ? null : HOLES[kind](a, post, handList(a, ctx || {}).length, d?.street || 0);
  if (!holes) return h("div.tv.tv-link.tv-wait", { "aria-hidden": "true" }, h("div.tv-names", h("b.tv-title", "\u00a0"), h("span.tv-sub", "\u00a0")));
  return h("figure.tv.tv-wait", { class: "is-" + kind, "aria-hidden": "true" }, h("div.tv-head", h("div.tv-names", h("b.tv-title", "\u00a0"), h("span.tv-sub", "\u00a0"))),
    holes.map((x) => h("div.tv-hole", { class: x === "sq" ? "sq" : "", style: x === "sq" ? {} : { height: x + "px" } })));
}

/* ---------- one picture ---------- */

/** What a chat can tell a marker. A stored chat gets its hand back from the solver first, which can take a while. */
async function contextOf(chat) {
  if (!chat) return {};
  if (!chat.ctx.decision && chat.attempt) await chat.rebuild?.();
  return { decision: chat.ctx.decision || null, place: chat.place || null, attempt: chat.attempt || null, lost: !!chat.attempt && !chat.ctx.decision };
}
const build = async (seg, ctx, env) => {
  const f = PICTURES[seg.kind] || CARDS[seg.kind] || MORE_CARDS[seg.kind];
  try {
    return await f(seg.args, ctx, env);
  } catch (e) {
    // A picture of a card that is not solved yet becomes the offer to solve it.
    if (e instanceof NotSolved && seg.kind !== "solve") return CARDS.solve({ then: seg.args.then, flop: seg.args.flop }, ctx, env);
    throw e;
  }
};

const gone = (words) => h("p.tv-gone", words);
function mount(seg, o) {
  const slot = h("div.tv-slot", { "data-kind": seg.kind });
  const { chat, index } = o;
  const quick = chat && { decision: chat.ctx.decision, place: chat.place };
  fill(slot, skeleton(seg.kind, seg.args, quick));
  if (seg.open) return slot;
  const env = {
    chat, index,
    memo: () => chat?.shownIn?.(index)?.[seg.src],
    note: (x) => chat?.noteShown?.(index, seg.src, x),
    alive: () => slot.isConnected || Date.now() - born < 4000,
    go: (screen, opts) => leaveFor(screen, opts, slot.leave?.()),
  };
  const born = Date.now();
  slot.leave = o.leave;
  (async () => {
    const ctx = await contextOf(chat);
    const x = await build(seg, ctx, env);
    fill(slot, x.el);
    env.note({ say: x.say });
    slot.done = true;
    x.more?.then((say) => env.note({ say }), () => {});
  })().catch((e) => {
    if (!(e instanceof Gone)) console.warn("tutor picture", seg.kind, e);
    fill(slot, gone(e instanceof Gone ? e.message : "This picture could not be drawn."));
    env.note({ say: `Nothing: ${e instanceof Gone ? e.message : "it could not be drawn."}` });
  });
  return slot;
}

/* ---------- an answer ---------- */

/** A list that goes on after a picture keeps counting. */
function prose(text) {
  const el = markdown(text);
  const n = /^\s*(\d+)[.)]\s/.exec(text.trimStart());
  const ol = el.querySelector("ol");
  if (n && +n[1] > 1 && ol === el.firstChild) ol.start = +n[1];
  return el;
}

export function render(text, o = {}) {
  const el = o.into || h("div.tv-answer");
  const keep = o.keep || (el.keep ??= new Map());
  const segs = split(tidy(text), !!o.live);
  const was = el.segs || [];
  el.segs = segs.map((seg, i) => {
    const key = seg.text !== undefined ? "t" + seg.text : seg.open ? "o" + seg.kind : `${o.index ?? 0}|${seg.src}`;
    if (was[i]?.key === key) return was[i];
    let node;
    if (seg.text !== undefined) node = prose(seg.text);
    else {
      node = seg.open ? null : keep.get(key);
      // An answer asked for again starts afresh.
      if (node?.done && o.chat && !o.chat.shownIn?.(o.index)?.[seg.src]) node = null;
      if (!node) {
        node = mount(seg, o);
        if (!seg.open) keep.set(key, node);
      }
      node.leave = o.leave;
    }
    return { key, node };
  });
  // Pictures already in place are not moved, since moving one loses its scroll and focus.
  el.segs.forEach((x, i) => el.childNodes[i] !== x.node && (el.childNodes[i] ? (el.segs.some((y) => y.node === el.childNodes[i]) ? el.insertBefore(x.node, el.childNodes[i]) : el.replaceChild(x.node, el.childNodes[i])) : el.append(x.node)));
  while (el.childNodes.length > el.segs.length) el.lastChild.remove();
  return el;
}

/* ---------- for Claude ---------- */

/** The part of the first message about markers, fitted to what this chat and this library have. */
export async function helpFor(ctx, place) {
  const d = ctx.decision;
  const ix = await libraryIndex().catch(() => []);
  const [dr, le] = await Promise.all([import("./drills.js").then((m) => m.DRILLS || []).catch(() => []), import("./lessons.js").then((m) => m.LESSONS).catch(() => [])]);
  const spot = d ? (d.street ? "post" : "pre") : place ? (place.line ? "pre" : "post") : null;
  // A few of every matchup are enough to name; the rest is found by seats and looks.
  const by = new Map();
  ix.forEach((x) => by.set(`${x.who}, ${x.pot_type}`, [...(by.get(`${x.who}, ${x.pot_type}`) || []), x.board]));
  return showHelp({
    spot, street: d?.street ?? (place?.steps || []).filter((x) => typeof x === "string").length + 1, facing: d ? d.toCall > 0 : false,
    drills: dr.map((x) => [x.id, x.name]), lessons: le.map((x) => x.id), past: store.all("sessions").length > 0,
    flops: [...by].slice(0, 14).map(([k, l]) => `${k}: ${l.slice(0, 4).join(" ")}${l.length > 4 ? ` and ${l.length - 4} more` : ""}`),
  });
}

/** What came of the markers of an earlier answer, for the next question. */
export const shownNote = (t) => {
  const l = Object.values(t?.shown || {}).map((x) => x?.say).filter((x) => typeof x === "string").map((x) => x.slice(0, 700));
  return l.length ? `[From the app, on screen in your last answer: ${l.join(" | ")}]` : "";
};

/** Lets Claude see what a marker will show before writing it. */
export function checkTool(chat, index) {
  return {
    name: "check_visual",
    description: "Try a marker before you write it in your answer. Returns in words what the player will see, with the solver's numbers and the hands an example picked, or why it cannot be shown. The same marker then shows exactly that. It also answers questions the other tools cannot: a later turn or river (then=), or a stored flop (flop=).",
    inputSchema: { type: "object", properties: { marker: { type: "string", description: 'The whole marker, like [[hand hand="A5s, A4s"]].' } }, required: ["marker"] },
    async execute({ marker }) {
      const src = String(marker || "").replace(/^\s*\[\[|\]\]\s*$/g, "").trim().replace(/\s+/g, " ").slice(0, 500);
      const m = readMark(src);
      if (!m.kind) throw new Error("There is no such marker. Use one from the list in the first message.");
      const env = { memo: () => chat.shownIn(index)?.[src], note: (x) => chat.noteShown(index, src, x), alive: () => true, go() {} };
      try {
        const x = await build({ ...m, src }, await contextOf(chat), env);
        return { shows: (x.more ? await x.more : x.say).slice(0, 2500) };
      } catch (e) {
        throw new Error(e instanceof Gone ? `This cannot be shown: ${e.message}` : "This could not be drawn. Do without it.");
      }
    },
  };
}
