// The ten hands before a live session: which spots, and why. Built on the plan of the day (daily.js), leaning on what live tables ask for and on
// what goes wrong in the player's own hands. Pure but for warmed(), which reads what is kept:
//   meta/warmup  {kind: "warm", start, t, size, todo, why}: the warm-up begun last, `todo` what is left of it
import * as store from "./store.js";
import { plan } from "./daily.js";

export const HANDS = 10;
/** Left alone for that long, it is over: the next one is a new one. */
const GOES_ON = 2 * 36e5;
/** What a live table brings more of than a table online: limpers, several callers, blinds against small opens. */
const LIVE = { limpers: 0.6, "live-pots": 0.6, "bb-defend": 0.3, "vs-cbet": 0.3 };
/** Missed hands among the ten. A warm-up made of nothing but old mistakes would be a test. */
const BACK = 3;

/**
 * pr from drills.profile(), cards the missed ideas that are due, drills what can be dealt, own the leaks of ownLeaks() (with their early signs).
 * {todo, why} as in daily.js; the first two are before the flop, where every hand tonight begins.
 */
export function warmPlan(pr, cards, drills, alike, own = [], random = Math.random) {
  const boost = { ...pr.boost };
  const add = (id, much) => (boost[id] = (boost[id] || 0) + much);
  for (const d of drills) if (LIVE[d.id] || d.multi) add(d.id, LIVE[d.id] || 0.4);
  const mine = new Set();
  for (const l of own) {
    const id = [l.drill, ...(l.drills || [])].find((x) => drills.some((d) => d.id === x));
    if (id && !mine.has(id)) mine.add(id), add(id, l.early ? 0.8 : 1.6);
  }
  const { todo, why } = plan({ ...pr, boost, online: false }, cards.slice(0, BACK), drills, alike, { random, size: HANDS, asks: 0 });
  const pre = (x) => !drills.find((d) => d.id === x.id)?.street;
  const first = todo.filter((x) => x.t === "drill" && pre(x)).slice(0, 2);
  return {
    todo: [...first, ...todo.filter((x) => !first.includes(x))],
    why: why.map((w) => (mine.has(w.id) ? { ...w, text: "It went wrong in your own hands." } : w)),
  };
}

const read = () => ((d) => (d?.kind === "warm" && Array.isArray(d.todo) ? d : null))(store.get("meta", "warmup"));
/** The warm-up that can go on, or null. */
export const warmLeft = (now = Date.now()) => ((d) => (d && d.todo.length && now - d.t < GOES_ON ? d : null))(read());
/** What is left of it however long ago it was: a hand that lay open for hours still counts for this one only. */
export const rest = () => read()?.todo || [];
/** When the last whole one was finished, or 0. */
export const warmed = () => ((d) => (d && !d.todo.length ? d.t : 0))(read());
export const begin = ({ todo, why }, now = Date.now()) => ((d) => (store.put("meta", "warmup", d), d))({ kind: "warm", start: now, t: now, size: todo.length, todo, why });
export const tick = (todo) => ((d) => d && store.put("meta", "warmup", { ...d, todo, t: Date.now() }))(read());
