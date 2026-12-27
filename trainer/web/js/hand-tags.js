// The player's own tags on hands. Each hand with tags has a small document of its own, so that two devices never overwrite each other's:
//   meta/ht-<key>  {kind: "tags", of: key of the hand, tags: ["Tough spot", ...]}
// The hands themselves are left as they are. An answer from practice has tags in the same way, under practiceKey().
import * as store from "./store.js";
import { sameTag, tidyTags } from "./hand-filter.js";

const idOf = (key) => "ht-" + key.replace(/[^\w-]/g, "").slice(0, 120);
const docs = () => store.all("meta").filter((d) => d.kind === "tags" && typeof d.of === "string");
/** Every hand with tags: Map(key -> tags). */
export const allTags = () => new Map(docs().map((d) => [d.of, tidyTags(d.tags)]).filter(([, l]) => l.length));
export const tagsOf = (key) => ((d) => (d?.kind === "tags" && d.of === key ? tidyTags(d.tags) : []))(store.get("meta", idOf(key)));
/** Returns the tags as they are kept. */
export function setTags(key, tags) {
  const l = tidyTags(tags);
  const id = idOf(key);
  if (l.length) store.put("meta", id, { ...store.get("meta", id), kind: "tags", of: key, tags: l });
  else if (store.get("meta", id)) store.remove("meta", id);
  return l;
}
export const dropTags = (keys) => keys.forEach((k) => store.get("meta", idOf(k)) && store.remove("meta", idOf(k)));
/** Tags in use, the commonest first. */
export function usedTags(all = allTags()) {
  const n = [];
  for (const l of all.values()) for (const t of l) {
    const x = n.find((y) => sameTag(y[0], t));
    x ? x[1]++ : n.push([t, 1]);
  }
  return n.sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).map(([t]) => t);
}
