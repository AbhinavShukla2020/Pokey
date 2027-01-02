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
import { classOf } from "./cards.js";
import { LINKS, readMark, showHelp, split } from "./tutor-marks.js";
import { Gone, NotSolved, crowdSay, findSpot } from "./tutor-spot.js";
import { tableOf } from "./tutor-facts.js";
import { roughAt } from "./tutor-crowd.js";
import { PICTURES, crowdRow, handList } from "./tutor-pictures.js";
import { CARDS, leaveFor } from "./tutor-cards.js";
import { MORE_CARDS } from "./tutor-more.js";
import { libraryIndex } from "./tree.js";
import * as store from "./store.js";
import { unit } from "./setup.js";

/** The house style has no em dashes; answers now and then do. */
export const tidy = (t) => String(t || "").replace(/\s*\u2014\s*/g, ", ");

/* ---------- keeping the place ---------- */

// Heights in px of the parts under a picture's title; "sq" is a chart, as high as it is wide.
const HOLES = {
  range: () => ["sq", 76], ranges: () => [50, 22, "sq", 22, 38], makeup: (a, post, n, street, fresh, live) => [22, live > 2 && (!a.who || /both|all/i.test(a.who)) ? (street > 2 ? 4 : 5) * crowdRow(live) : a.who && !/both|all/i.test(a.who) ? (post ? 220 : 308) : post ? 220 : 308, 22],
  plays: (a, post) => [post ? 220 : 308, 76], hand: (a, post, n) => (n > 1 ? [24 + n * 38] : [12, 76]),
  nextcard: () => [164, 22, 22], equity: (a, post, n, street, fresh, live) => [40, live > 2 && !a.a && !a.b && !a.board ? 26 * (live + 1) - 4 : 38], odds: () => [40, 26, 26], line: (a, post, n, street) => [(street + 1) * 45 + street],
  example: (a, post, n, street, fresh) => [...(post ? [40] : []), (a.kind || "opposite") === "opposite" && !a.drill ? 105 : 52],
  solve: () => [40], quiz: () => [56, 80, 48], walk: () => [56, 80, 48], coach: () => [56, 80, 48], played: (a) => (a.n === undefined ? [52, 52, 44] : [56, 90, 48]), choices: () => [22, 200, 38], plan: () => [22, 164, 22, 44, 110], whatif: () => [96, 44, 190, 170], against: () => [22, 240, 150], moment: () => [56, 72], spots: () => [22, 330, 100],
};
function skeleton(kind, a, ctx) {
  const d = ctx?.decision;
  const post = !a.line && (!!a.flop || !!d?.street || !!ctx?.place?.flop);
  const holes = LINKS.has(kind) && !HOLES[kind] ? null : HOLES[kind](a, post, handList(a, ctx || {}).length, d?.street || 0, null, d?.multi?.node.live.length || 0);
  if (d?.multi && ROUGH.has(kind) && holes && !a.line && !a.flop && !a.board && !a.range) holes.push(56);
  if (!holes) return h("div.tv.tv-link.tv-wait", { "aria-hidden": "true" }, h("div.tv-names", h("b.tv-title", "\u00a0"), h("span.tv-sub", "\u00a0")));
  return h("figure.tv.tv-wait", { class: "is-" + kind, "aria-hidden": "true" }, h("div.tv-head", h("div.tv-names", h("b.tv-title", "\u00a0"), h("span.tv-sub", "\u00a0"))),
    holes.map((x) => h("div.tv-hole", { class: x === "sq" ? "sq" : "", style: x === "sq" ? {} : { height: x + "px" } })));
}

/* ---------- one picture ---------- */

/** What a chat can tell a marker. A stored chat gets its hand back from the solver first, which can take a while. */
async function contextOf(chat, index) {
  if (!chat) return {};
  // An answer about a quiz question or a step of a hand draws that one.
  const about = await chat.aboutIn?.(index);
  if (about) return { ...about, place: null, table: chat.table };
  if (!chat.ctx.decision && chat.attempt) await chat.rebuild?.();
  return { decision: chat.ctx.decision || null, chosen: chat.ctx.chosen, place: chat.place || null, table: chat.table, attempt: chat.attempt || null, lost: !!chat.attempt && !chat.ctx.decision };
}
/** The pictures that show a solution or ranges taken from one. The price of a call and the betting so far are exact. */
const ROUGH = new Set(["range", "ranges", "makeup", "plays", "hand", "nextcard", "equity", "example"]);
/** Every picture of a pot with three or more players says how rough it is, to the player and to Claude. */
async function rough(x, a, ctx) {
  const t = a.board || a.range ? "" : crowdSay(await findSpot(ctx, a).catch(() => null));
  if (!t) return x;
  const add = (say) => `${say} How rough: ${t}`;
  if (x.el.matches("figure")) x.el.append(h("p.tm-rough", t));
  return { ...x, say: add(x.say), ...(x.more && { more: x.more.then(add) }) };
}
const build = async (seg, ctx, env) => {
  const f = PICTURES[seg.kind] || CARDS[seg.kind] || MORE_CARDS[seg.kind];
  try {
    const x = await f(seg.args, ctx, env);
    return ROUGH.has(seg.kind) && (ctx.decision?.multi || (!seg.args.flop && (seg.args.line !== undefined || ctx.place?.line))) ? await rough(x, seg.args, ctx) : x;
  } catch (e) {
    // A picture of a card that is not solved yet becomes the offer to solve it.
    if (e instanceof NotSolved && seg.kind !== "solve") return CARDS.solve({ then: seg.args.then, flop: seg.args.flop }, ctx, env);
    throw e;
  }
};

/** Study opens on the hand the talk is about, unless the marker leads to another spot. */
const ownHand = (a, q) => {
  if (!q || a.line || a.flop || a.then) return {};
  const k = q.place ? q.place.k : q.decision?.hero.cards?.length === 2 ? classOf(...q.decision.hero.cards) : undefined;
  return k === undefined ? {} : { k };
};
const gone = (words) => h("p.tv-gone", words);
/**
 * Cards are drawn in big blinds, which is also what Claude is told about them. A player who counts in dollars reads dollars: the
 * amounts in a card's text are changed on the page, also when it is drawn anew. A card of a hand in its own money has none left.
 */
function inUnit(slot) {
  if (!unit().money || typeof MutationObserver === "undefined") return;
  const pass = () => {
    const { text } = unit();
    const walk = document.createTreeWalker(slot, NodeFilter.SHOW_TEXT);
    for (let n; (n = walk.nextNode()); ) {
      const t = /\d/.test(n.data) ? text(n.data) : n.data;
      if (t !== n.data) n.data = t;
    }
    for (const k of ["aria-label", "title"]) for (const x of slot.querySelectorAll(`[${k}]`)) {
      const was = x.getAttribute(k);
      const t = text(was);
      if (t !== was) x.setAttribute(k, t);
    }
  };
  new MutationObserver(pass).observe(slot, { childList: true, subtree: true, characterData: true });
  pass();
}
function mount(seg, o) {
  const slot = h("div.tv-slot", { "data-kind": seg.kind });
  const { chat, index } = o;
  const quick = chat && { decision: chat.ctx.decision, place: chat.place, table: chat.table };
  fill(slot, skeleton(seg.kind, seg.args, quick));
  if (seg.open) return slot;
  if (!chat?.versions) inUnit(slot);
  const env = {
    chat, index,
    memo: () => chat?.shownIn?.(index)?.[seg.src],
    note: (x) => chat?.noteShown?.(index, seg.src, x),
    alive: () => slot.isConnected || Date.now() - born < 4000,
    go: (screen, opts) => leaveFor(screen, screen === "study" && opts?.combo === undefined ? { ...ownHand(seg.args, quick), ...opts } : opts, slot.leave?.()),
  };
  const born = Date.now();
  slot.leave = o.leave;
  (async () => {
    const ctx = await contextOf(chat, index);
    const x = await build(seg, ctx, env);
    fill(slot, x.el);
    if (PICTURES[seg.kind] && x.el.matches("figure:not(.is-solve)")) closer(x.el);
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

/* ---------- a closer look ---------- */

const LARGER = "M9.5 4H4v5.5M14.5 4H20v5.5M9.5 20H4v-5.5M14.5 20H20v-5.5";
const SHUT = "M6 6l12 12M18 6L6 18";
const line = (d) => {
  const s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  for (const [k, v] of Object.entries({ viewBox: "0 0 24 24", class: "ico", "aria-hidden": "true" })) s.setAttribute(k, v);
  const p = document.createElementNS(s.namespaceURI, "path");
  p.setAttribute("d", d);
  s.append(p);
  return s;
};
/** The picture itself moves into a large view and back, so a marked hand or an open tab stays as it was. */
function enlarge(fig) {
  const place = h("div", { style: { height: fig.offsetHeight + "px" } });
  const before = document.activeElement;
  // Everything behind stays still, also for a keyboard or a screen reader.
  const behind = [document.getElementById("app"), ...document.querySelectorAll(".tutor")].filter((x) => x && !x.inert);
  const close = () => {
    if (!room.isConnected) return;
    place.replaceWith(fig);
    room.remove();
    behind.forEach((x) => (x.inert = false));
    removeEventListener("hashchange", close);
    if (before?.isConnected) before.focus({ preventScroll: true });
  };
  fig.replaceWith(place);
  const shut = h("button.btn.quiet.ticon.tv-shut", { type: "button", "aria-label": "Close the large picture", onclick: close }, line(SHUT));
  const room = h("div.tv-large", { role: "dialog", "aria-modal": "true", "aria-label": fig.getAttribute("aria-label") || "Picture", onclick: (e) => (e.target === room || e.target.closest(".tv-open")) && close() }, h("div.tv-room", shut, h("div.tv-slot", fig)));
  room.addEventListener("keydown", (e) => {
    if (e.key === "Escape") e.preventDefault(), close();
    else if (e.key === "Tab") {
      const l = [...room.querySelectorAll("button:not([disabled])")].filter((x) => x.offsetParent);
      const edge = e.shiftKey ? l[0] : l.at(-1);
      if (document.activeElement === edge) e.preventDefault(), (e.shiftKey ? l.at(-1) : l[0]).focus();
    }
    e.stopPropagation();
  });
  document.body.append(room);
  behind.forEach((x) => (x.inert = true));
  addEventListener("hashchange", close);
  shut.focus({ preventScroll: true });
}
function closer(fig) {
  const large = () => !fig.closest(".tv-large") && enlarge(fig);
  fig.querySelector(".tv-head")?.append(h("button.tv-more", { type: "button", "aria-label": `Show large: ${fig.getAttribute("aria-label")}`, title: "Show large", onclick: large }, line(LARGER)));
  fig.addEventListener("click", (e) => !e.target.closest("button") && large());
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
export async function helpFor(ctx, place, table) {
  const d = ctx.decision;
  const ix = await libraryIndex().catch(() => []);
  const [dr, le] = await Promise.all([import("./drills.js").then((m) => [m.DRILLS, m.byName()]).catch(() => [[], []]), import("./lessons.js").then((m) => m.LESSONS).catch(() => [])]);
  const spot = d ? (d.multi ? "many" : d.street ? "post" : "pre") : place ? (place.line ? "pre" : "post") : null;
  // A few of every matchup are enough to name; the rest is found by seats and looks.
  const by = new Map();
  ix.forEach((x) => by.set(`${x.who}, ${x.pot_type}`, [...(by.get(`${x.who}, ${x.pot_type}`) || []), x.board]));
  return showHelp({
    table: tableOf({ decision: d, place, table }),
    spot, ...(d?.multi && { rough: roughAt(d.multi.node), ungraded: d.multi.node.doubt === null }), street: d?.street ?? (place?.steps || []).filter((x) => typeof x === "string").length + 1, facing: d ? d.toCall > 0 : false,
    drills: dr[0].map((x) => [x.id, x.name]), byName: dr[1].map((x) => [x.id, x.name]), lessons: le.map((x) => x.id), past: store.all("sessions").length > 0,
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
        const x = await build({ ...m, src }, await contextOf(chat, index), env);
        return { shows: (x.more ? await x.more : x.say).slice(0, 2500) };
      } catch (e) {
        throw new Error(e instanceof Gone ? `This cannot be shown: ${e.message}` : "This could not be drawn. Do without it.");
      }
    },
  };
}
