// After a round of "Facing a 3-bet": what the player did with the hands that have a clear answer, and the trap in this spot. Pure, no page.
//   threeSum(entries) -> sentences, [] when nothing measured was answered. entries: {d, i, g} of practice.js
// Only hands measured by themselves count (bot/eval/VS-THREEBET.md). What is said of all of them is held to the data file by test/core/vs-threebet.test.mjs.
import { className, classOf } from "./cards.js";
import { openOf } from "./close-opens.js";
import { counts, kindOf } from "./model.js";

const names = (l) => { const x = [...new Set(l.map((e) => className(classOf(...e.d.hero.cards))))].slice(0, 4); return x.length > 1 ? `${x.slice(0, -1).join(", ")} and ${x.at(-1)}` : x[0]; };
export const TRAP = "The trap here is a suited hand with a low card or a gap, such as J8s or 86s. It looks playable, but the pair it makes is mostly a weak one, and the pot is already big. Our own chart calls some of these too, and by our own check of solved flops that loses money.";
export const PAIRS = "Small pairs are the other way round: they look weak, but those we could measure well enough are all calls.";
export function threeSum(run) {
  const l = run.flatMap((e) => { const o = e.d.street ? null : openOf(e.d); return o?.three && o.how === "clear" ? [{ ...e, side: o.side, did: kindOf(e.d.acts[e.i]) }] : []; });
  if (!l.length) return [];
  const [stop, on] = ["fold", "call"].map((s) => l.filter((e) => e.side === s && counts(e.g)));
  const [loose, tight] = [stop.filter((e) => e.did === "call"), on.filter((e) => e.did === "fold")];
  const of = (n, m) => (m === 1 ? "the one hand" : `${n} of ${m} hands`);
  return [
    loose.length && `You called with ${of(loose.length, stop.length)} that should fold: ${names(loose)}.`,
    tight.length && `You folded ${of(tight.length, on.length)} that should call: ${names(tight)}.`,
    !loose.length && !tight.length && stop.length + on.length > 1 && "You called and folded the right ones.",
    TRAP, PAIRS,
  ].filter(Boolean);
}
