// The daily challenge: ten hands for one day, the same for everybody. The lists are written weeks ahead by daily-ten.mjs into data/day/ and never change afterwards, so every device and every version
// of the app has the same ten on one day. This has the lists, the stored results and the text to send; daily-view.js shows them.
//
// A day is the player's own: it begins at midnight where they are. A run belongs to the day it was begun on.
// One document for each day: meta/ten-<YYYY-MM-DD>, {id, kind: "ten", v: 1, day, code, what: "all", start, end?, hands: as in a challenge (challenge-view.js)}. In no average and no streak.
import { day } from "./util.js";
import * as store from "./store.js";
import { LENGTH, unpack } from "./challenge.js";
import { readStreet } from "./late-ready.js";

// On the hosted copy the files have names made from their content, there are fourteen days in one, and the list says which (pack.mjs).
const get = (f) => fetch(new URL(`../${f}`, import.meta.url)).then((r) => (r.ok ? r.json() : r.status === 404 ? null : Promise.reject(new Error("The hands could not be loaded. Check your connection and try again."))));
let list = null;
const listed = () => (list ??= get(globalThis.window?.pokeyData?.day || "data/day/index.json").catch((e) => {
  list = null;
  throw e;
}));
const had = new Map();
/** The ten of a day: {day, code, hands, streets(q)}, or null where there is no list for it. `streets(q)`: what openHand() needs for a turn or river. */
export async function tenOf(d) {
  if (had.has(d)) return had.get(d);
  const l = await listed();
  if (!l?.days?.includes(d)) return null;
  const x = l.files ? (await get(l.files[d]))?.[d] : await get(`data/day/${d}.json`);
  if (!x) return null;
  const { code, hands } = unpack(x.code);
  const out = { day: d, code, hands, streets: (q) => x.streets[q]?.map(readStreet) };
  had.set(d, out);
  return out;
}

export const today = () => day();
export const docs = () => store.all("meta").filter((d) => d.kind === "ten" && Array.isArray(d.hands) && typeof d.code === "string" && /^\d{4}-\d\d-\d\d$/.test(d.day)).sort((a, b) => (a.day < b.day ? 1 : -1));
export const docOf = (d) => docs().find((x) => x.day === d);
export const save = (doc) => store.put("meta", doc.id, doc);
export const newDoc = (ten) => ({ id: "ten-" + ten.day, kind: "ten", v: 1, day: ten.day, code: ten.code, what: "all", start: Date.now(), hands: [] });
/** How many are still to play. */
export const toGo = (doc) => (doc.end ? 0 : LENGTH - doc.hands.length);
/** "31 December" */
export const say = (d, how = { day: "numeric", month: "long" }) => new Date(`${d}T12:00`).toLocaleDateString("en-GB", how);

/** Right or wrong, hard hands as squares: nothing in it says what the hands were or what was answered. */
export const marks = (rows) => rows.map((r) => (r.out || !r.mine ? "–" : (r.hard ? "■□" : "●○")[r.mine.ok ? 0 : 1])).join(" ");
/** x: compare() of the player's own answers. */
export function shareText(d, x, address) {
  const part = (s, name) => (s.n ? `${name} ${s.mine} of ${s.n}` : "");
  return [`Pokey, daily challenge of ${say(d, { day: "numeric", month: "long", year: "numeric" })}`, `${x.plain.mine + x.hard.mine} of ${x.left} right. ${[part(x.plain, "Plain hands"), part(x.hard, "hard hands")].filter(Boolean).join(", ")}.`, marks(x.rows), "● ■ right, ○ □ wrong, squares are hard hands", address].filter(Boolean).join("\n");
}
