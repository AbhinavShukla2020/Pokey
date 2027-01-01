// The ways into "Challenge a friend", for the front of Practice and for Home, and the talk with the server about challenges. Apart from challenge-view.js, so that nothing else has to load it.
import { go, icon } from "./app.js";
import { day, h } from "./util.js";
import * as store from "./store.js";

/** Is there a server with accounts, and somebody signed in on it? Only then can hands go to a friend by name. */
export const online = () => store.status.where === "server" && !!store.server.info?.user && !store.server.info.user.wait;
const me = () => store.server.info.user.id;
let last = null; // {user, t, got}: what the server said a moment ago
/** {on, people: [{id, name}], list: [challenge]}, see server/src/challenges.js; null without a server. */
export async function ask(fresh) {
  if (!online()) return null;
  const user = me();
  if (!fresh && last?.user === user && Date.now() - last.t < 60000) return last.got;
  const got = await store.server.call("challenges", undefined, user);
  last = { user, t: Date.now(), got };
  return got;
}
/** One thing done to a challenge. Gives the list as it is then. */
export async function act(body) {
  const user = me();
  const { list } = await store.server.call("challenge", body, user);
  if (last?.user === user) last.got = { ...last.got, list };
  return list;
}
/** The challenges that wait for an answer, once it is known who is signed in. */
function onWaiting(f) {
  let off = null;
  const look = () => {
    if (!online()) return;
    off?.();
    off = () => {};
    ask().then((got) => ((l) => l.length > 0 && f(l))(waiting(got)), () => {});
  };
  look();
  if (off) return;
  off = store.watch(look);
  setTimeout(() => off(), 20000); // a server that has not answered by then
}
const waiting = (got) => (got?.list || []).filter((c) => !c.sent && c.state === "asked");
const says = (l) => (l.length === 1 ? `${l[0].friend.name} challenges you.` : `${l.length} challenges are waiting for you.`);
const open = () => go("practice", { mode: "challenge" });

export function challengeRow() {
  const line = h("small", "The same ten hands for both of you. Who plays them better?");
  onWaiting((l) => line.replaceChildren(h("b.cg-new", says(l))));
  return h("button.morerow.cg-row", { type: "button", onclick: open }, h("span", h("b", "Challenge a friend"), line), icon("next"));
}
/** The last day there are hands for, as far as the page says so: the hosted copy does (pack.mjs). */
const lastDay = () => globalThis.window?.pokeyData?.day?.at(-1)?.[1];
export const isLast = (d) => !!lastDay() && d >= lastDay();
/** The ten hands of the day, the same for everybody (daily-view.js). */
export function dailyRow() {
  const doc = store.get("meta", `ten-${day()}`);
  const out = (doc?.hands || []).filter((a) => a.out).length; // those without a grade count for nobody
  const n = (doc?.hands?.length || 0) - out;
  const right = doc?.end && doc.hands.filter((a) => a.ks && a.ks[a.did]?.cost === 0).length;
  const line = doc?.end ? `Done: ${right} of ${doc.hands.filter((a) => a.ks).length} right.${isLast(day()) ? "" : " New hands at midnight."}` : n ? `${n} of ${10 - out} played.` : lastDay() && day() > lastDay() ? "No hands for today in this version of Pokey." : "Ten hands, the same for everybody. One go a day.";
  return h("button.morerow.cg-row10", { type: "button", onclick: () => go("practice", { mode: "daily10" }) }, h("span", h("b", "Daily challenge"), h("small", line)), icon("next"));
}
/** On Home only when a friend is waiting for an answer. */
export function challengeNews() {
  const at = h("div.hm-news", { hidden: true });
  onWaiting((l) => {
    at.replaceChildren(h("button.morerow", { type: "button", onclick: open }, h("span", h("b", says(l)), h("small", "Ten hands, the same for both of you.")), icon("next")));
    at.hidden = false;
  });
  return at;
}
