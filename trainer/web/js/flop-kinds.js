// Kinds of flops, the same in Study and in the drills it makes. No page.
import { rank, texture } from "./cards.js";

const highest = (b) => Math.max(...b.map(rank));
const twin = (b) => new Set(b.map(rank)).size < b.length; // a pair or three of a kind
const has = (t) => (b) => texture(b).includes(t);
/** Ways to sort flops, in groups. Choices within a group add up, groups narrow each other down: [title, [[key, label, test]]] */
export const FACETS = [
  ["High card", [["ace", "Ace-high", (b) => highest(b) === 12], ["king", "King-high", (b) => highest(b) === 11], ["mid", "Queen or jack-high", (b) => highest(b) === 10 || highest(b) === 9], ["low", "Ten-high or lower", (b) => highest(b) <= 8]]],
  ["Suits", [["rainbow", "Rainbow", has("rainbow")], ["two-tone", "Two-tone", has("two-tone")], ["monotone", "Monotone", has("monotone")]]],
  ["Shape", [["paired", "Paired", twin], ["connected", "Connected", (b) => texture(b).some((t) => t === "connected" || t.startsWith("one card"))], ["dry", "Neither", (b) => !twin(b) && !texture(b).some((t) => t === "connected" || t.startsWith("one card"))]]],
];
/** Whether a flop passes the chosen keys. */
export const fitsFacets = (board, keys) => FACETS.every(([, l]) => {
  const on = l.filter(([k]) => keys.includes(k));
  return !on.length || on.some(([, , f]) => f(board));
});
