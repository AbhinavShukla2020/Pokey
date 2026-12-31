// The panel "Solve this flop properly" under a hand the player really played, and the line about it on My hands. What it starts is in flop-job.js, what it may grade in own-flop.js.
import { h, fill, toast } from "./util.js";
import { combo } from "./cards.js";
import { STREETS } from "./model.js";
import { follow, fromHistory } from "./hand.js";
import { shrink } from "./hand-solve.js";
import { matchFlop } from "./playbot.js";
import { libraryIndex } from "./tree.js";
import { loadMore, plainFlop, planOf, rangesOf, requestOf } from "./own-flop.js";
import { begin, busy, check, listen, ready, stateOf, stop } from "./flop-job.js";
import { again } from "./hand-results.js";
import { keyOf, kept } from "./own-hands.js";

const mins = (x) => (x < 1.5 ? "about a minute" : `about ${Math.round(x)} minutes`);
const span = ({ low, high }) => (low === high ? mins(low) : `between ${low} and ${high} minutes`);
const clock = (ms) => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")}`;
const both = (l) => (l.length > 1 ? `${l.slice(0, -1).join(", ")} and ${l.at(-1)}` : l[0]);

/** What there is to do for this hand: null (nothing after the flop, or the flop is stored), {why}, or {plan, board}. */
async function lookAt(hand) {
  if (hand.board.length < 3) return null;
  if (hand.straddle) return null; // said already
  const s = await shrink(hand);
  if (s.why) return null;
  const [index] = await Promise.all([libraryIndex(), loadMore()]);
  const near = matchFlop({ ...follow(s.hand).h, board: s.hand.board }, index);
  if (near && !near.near) return null;
  const plan = planOf(s.hand, index);
  if (!plan.ok) return plan.why ? { why: plan.why } : null;
  const mine = (await rangesOf(plan, s.hand.board))[plan.me];
  if (!(mine[combo(...s.hand.cards)] > 0.01 * Math.max(...mine))) return { why: "The ranges a solve would start from hardly ever hold your hand after this betting before the flop. So it would have nothing sound to say about your later play." };
  return { plan, board: s.hand.board, steps: follow(s.hand).steps };
}

/** Once a flop is there, every kept hand on it is worked out again. */
function arrived(id, r) {
  if (!r.ok) return toast("The flop you asked for could not be solved. My hands says why.");
  toast(r.stays ? "Your flop is solved. The hand is being judged now." : "Your flop is solved, but this browser could not keep it. It is there until you close Pokey.");
  const flop = id.split("|")[1];
  again(kept().filter((x) => x.board.length > 3 && prettyless(x.board) === flop).map((x) => ({ hand: fromHistory(x).hand, key: keyOf(x) })).filter((x) => x.hand));
}
const prettyless = (b) => plainFlop(b).cards.map((c) => "23456789TJQKA"[c >> 2] + "cdhs"[c & 3]).join("");

/** {el, leave}. `solved()` is called when the flop of this hand has just become known. */
export function flopPanel(hand, solved) {
  const el = h("section.of-panel", { "aria-label": "Solve this flop", hidden: true });
  let it = null;
  let was = "";
  let off = () => {};
  const button = (cls, text, onclick) => h("button.btn" + cls, { type: "button", onclick }, text);
  const what = () => {
    const at = [...new Set(it.plan.can.map((k) => STREETS[it.steps[k].street].toLowerCase()))];
    return `your ${both(at)}`;
  };
  function draw() {
    if (!el.isConnected && was) return;
    const s = stateOf(it.plan.id);
    if (was && was !== "kept" && s.state === "kept") solved();
    const same = was === s.state;
    was = s.state;
    el.hidden = s.state === "kept";
    if (el.hidden) return;
    const { id } = it.plan;
    const ask = async (then) => then(await requestOf(it.plan, it.board));
    const head = h("h3", "Solve this flop properly");
    if (s.state === "running") {
      const bar = same && el.querySelector("[role=status]");
      const text = `${clock(s.ms)} so far${s.left === null ? "" : `, ${s.left < 1 ? "less than a minute" : mins(s.left)} to go`}.`;
      if (bar) return void (bar.textContent = text);
      return fill(el, h("h3", "Solving your flop"), h("p.of-time", { role: "status" }, text), h("p.soft", "You can use the rest of Pokey while it runs. Keep Pokey open: if you close it, this starts again from the beginning."), button(".quiet.small", "Stop", () => stop(id)));
    }
    if (s.state === "checking") return fill(el, head, h("p", { role: "status" }, "Trying how fast this device is, about ten seconds."));
    if (s.state === "waiting") return fill(el, head, h("p", "It waits for the other flop that is being solved."), button(".quiet.small", "Do not solve it", () => stop(id)));
    if (s.state === "failed") return fill(el, h("h3", "This flop could not be solved"), h("p", s.why), button(".small", "Try again", () => ask((q) => begin(id, q, (r) => arrived(id, r)))));
    if (s.mb) return fill(el, head, h("p.of-time", `On this device: ${span(s)}.`), h("p", `It takes about ${Math.round(s.mb / 50) * 50 || 50} MB of memory, at times twice that, and most of the processor. On battery, plug it in first.`),
      h("p.soft", "Keep Pokey open until it is done. You can practise meanwhile. The solved flop stays on this device."), h("div.wrap", button(".main", "Start", () => ask((q) => begin(id, q, (r) => arrived(id, r))))));
    fill(el, head, s.cut > 0 && h("p", s.cut > 1 ? "Pokey was closed twice while this ran. If you did not do that, this device probably has too little memory for it." : "Pokey was closed before this was done, so it has to start again."),
      h("p", `This flop is not in our library, but this device can solve it. Then ${what()} can be judged, where the answer is clear. About half of all plays are.`),
      h("p.soft", `Your play on the flop stays without a verdict: a solve on a device is not good enough for that.${it.plan.not.length ? ` ${it.plan.not[0].why}` : ""}`),
      h("div.wrap", button(".main", "How long would it take?", (e) => {
        e.currentTarget.disabled = true;
        if (busy()) return ask((q) => begin(id, q, (r) => arrived(id, r))); // no room to try beside another solve
        ask((q) => check(id, q)).catch(() => toast("The charts could not be read. Try again."));
      })));
  }
  Promise.all([lookAt(hand), ready()]).then(([x]) => {
    if (!x) return;
    if (x.why) return void ((el.hidden = false), fill(el, h("h3", "Why this hand has no verdict after the flop"), h("p", x.why)));
    it = x;
    was = stateOf(it.plan.id).state;
    off = listen(draw);
    draw();
  }).catch((e) => console.warn("own flop", e));
  return { el, leave: () => off() };
}

/** One line on My hands while a flop is being solved: {el, leave}. */
export function flopLine() {
  const el = h("p.of-line", { role: "status", hidden: true });
  const draw = () => {
    const id = busy();
    el.hidden = !id;
    if (!id) return;
    const s = stateOf(id);
    el.textContent = `Solving the flop ${id.split("|")[1].match(/../g).map((c) => c[0].replace("T", "10") + { c: "\u2663", d: "\u2666", h: "\u2665", s: "\u2660" }[c[1]]).join(" ")}: ${clock(s.ms)} so far${s.left === null ? "" : `, ${s.left < 1 ? "less than a minute" : mins(s.left)} to go`}. Keep Pokey open.`;
  };
  draw();
  return { el, leave: listen(draw) };
}
