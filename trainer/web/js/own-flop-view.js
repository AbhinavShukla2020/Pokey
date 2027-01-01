// The panel "Solve this flop properly" under a hand the player really played, and the line about it on My hands. What it starts is in flop-job.js, what it may grade in own-flop.js.
import { h, fill, toast } from "./util.js";
import { combo } from "./cards.js";
import { STREETS } from "./model.js";
import { follow, fromHistory } from "./hand.js";
import { shrink } from "./hand-solve.js";
import { matchFlop } from "./playbot.js";
import { libraryIndex } from "./tree.js";
import { loadMore, plainFlop, planOf, rangesOf, requestOf } from "./own-flop.js";
import { ELSEWHERE, begin, busy, check, half, has, listen, phone, ready, roomFor, stateOf, stop } from "./flop-job.js";
import { lateBack, lateOwn, partOf } from "./trust.js";
import { again, known } from "./hand-results.js";
import * as store from "./store.js";
import { keyOf, kept } from "./own-hands.js";

const mins = (x) => (x < 1.5 ? "about a minute" : `about ${Math.round(x)} minutes`);
/** What is still to come, as a range, or that it is not known yet. */
const togoSay = (x) => {
  if (!x) return ". How long it takes shows after a minute or two.";
  if (x.late) return ". This flop takes longer than most, and how long is not known.";
  const [a, b] = [Math.floor(x.low), Math.ceil(x.high)];
  return b < 2 ? ", less than a minute to go." : a < 1 ? `, at most ${b} minutes to go.` : `, ${a} to ${b} minutes to go.`;
};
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
  // Up to an hour of work is offered only for a street that can get a grade (LATE_PARTS in trust.js).
  const all = follow(s.hand).steps;
  if (plan.can.every((at) => !lateOwn(partOf(all[at].street, all[at].toCall > 0)))) return { why: lateBack() };
  const mine = (await rangesOf(plan, s.hand.board))[plan.me];
  if (!(mine[combo(...s.hand.cards)] > 0.01 * Math.max(...mine))) return { why: "The ranges a solve would start from hardly ever hold your hand after this betting before the flop. So it would have nothing sound to say about your later play." };
  return { plan, board: s.hand.board, steps: all };
}

/** Once a flop is there, every kept hand on it is worked out again. */
function arrived(id, r) {
  if (!r.ok) return toast("The flop you asked for could not be solved. My hands says why.");
  toast(r.stays ? "Your flop is solved. The hand is being judged now." : "Your flop is solved, but this browser could not keep it. It is there until you close Pokey.");
  const flop = id.split("|")[1];
  wishes().filter((w) => w.flop === id).forEach((w) => store.remove("meta", w.id));
  again(kept().filter((x) => x.board.length > 3 && prettyless(x.board) === flop).map((x) => ({ hand: fromHistory(x).hand, key: keyOf(x) })).filter((x) => x.hand));
}
const prettyless = (b) => plainFlop(b).cards.map((c) => "23456789TJQKA"[c >> 2] + "cdhs"[c & 3]).join("");

/* A flop the phone cannot solve, or should not: the wish goes to the player's other devices with the hand, a computer solves the flop, and only the
   verdicts come back, the way every hand's do (`hs-...`, hand-results.js). With an account that happens by itself, else with a copy each way. */
const wishId = (key) => "fw-" + key.replace(/[^\w-]/g, "");
const wishes = () => store.all("meta").filter((d) => d.kind === "flop-wish" && d.flop);
const shares = () => store.status.where !== "device";
/** On a computer: solves what the phone asked for, one behind the other. */
async function grant() {
  for (const w of wishes()) {
    const x = kept().find((y) => keyOf(y) === w.key);
    const hand = x && fromHistory(x).hand;
    const it = hand && (await lookAt(hand).catch(() => null));
    if (!it?.plan) store.remove("meta", w.id); // the hand is gone, or its flop has come some other way
    else if (has(it.plan.id)) arrived(it.plan.id, { ok: true, stays: true });
    else begin(it.plan.id, await requestOf(it.plan, it.board), (r) => arrived(it.plan.id, r));
  }
}

/** {el, leave}. `solved()` is called when the flop of this hand has just become known. */
export function flopPanel(hand, key, solved) {
  const el = h("section.of-panel", { "aria-label": "Solve this flop", hidden: true });
  let it = null;
  let was = "";
  let off = () => {};
  const button = (cls, text, onclick) => h("button.btn" + cls, { type: "button", onclick }, text);
  const what = () => {
    const at = [...new Set(it.plan.can.map((k) => STREETS[it.steps[k].street].toLowerCase()))];
    return `your ${both(at)}`;
  };
  function draw(anew) {
    if (!el.isConnected && was && anew !== true) return;
    const s = stateOf(it.plan.id);
    if (was && was !== "kept" && s.state === "kept") solved();
    const same = was === s.state;
    was = s.state;
    el.hidden = s.state === "kept";
    if (el.hidden) return;
    const { id } = it.plan;
    const ask = async (then) => then(await requestOf(it.plan, it.board));
    const head = h("h3", "Solve this flop properly");
    const onPhone = phone();
    const asked = !!store.get("meta", wishId(key));
    const wish = (cls) => asked
      ? [h("p", "Noted for your computer. ", shares() ? "Open My hands there, with the same account, and press Solve. The verdicts then come to this phone." : "Bring your history there with Copy my data, press Solve in My hands, and bring it back the same way."), button(".quiet.small", "Never mind", () => (store.remove("meta", wishId(key)), again_()))]
      : button(cls, "Solve it on my computer", () => (store.put("meta", wishId(key), { kind: "flop-wish", key, flop: id, t: Date.now() }), again_()));
    const again_ = () => ((was = ""), draw(true));
    if (s.state === "no") return fill(el, h("h3", ELSEWHERE), h("p", `${s.why} A computer can solve it, and then ${what()} can be judged.`), wish(".main"));
    if (s.state === "running") {
      const bar = same && el.querySelector("[role=status]");
      const text = `${clock(s.ms)} so far${togoSay(s.left)}`;
      if (bar) return void (bar.textContent = text);
      return fill(el, h("h3", "Solving your flop"), h("p.of-time", { role: "status" }, text), h("p.soft", onPhone ? (s.saved === null ? "Keep Pokey open and in front. This phone has no room to write the work down, so it is lost if Pokey closes." : "Keep Pokey open and in front, best with the phone plugged in: it stops while the screen is dark or another app is open, and goes on when you come back. Every few minutes it is written down, so if the phone closes Pokey it goes on from there.") : "You can use the rest of Pokey while it runs. Keep Pokey open: if you close it, this starts again from the beginning."), button(".quiet.small", "Stop", () => stop(id)));
    }
    if (s.state === "checking") return fill(el, head, h("p", { role: "status" }, "Trying how fast this device is, about ten seconds."));
    if (s.state === "waiting") return fill(el, head, h("p", "It waits for the other flop that is being solved."), button(".quiet.small", "Do not solve it", () => stop(id)));
    if (s.state === "failed") return fill(el, h("h3", "This flop could not be solved"), h("p", s.why), button(".small", "Try again", () => ask((q) => begin(id, q, (r) => arrived(id, r)))), onPhone && wish(".quiet.small"));
    if (s.mb) return fill(el, head, h("p.of-time", "This device can do it. It takes many minutes, and how many shows once it has run for a minute or two."), h("p", `It takes about ${Math.round(s.mb / 50) * 50 || 50} MB of memory, ${onPhone ? "which is a lot for a phone" : "at times twice that"}, and ${onPhone ? "keeps one processor busy" : "most of the processor"}. On battery, plug it in first.`),
      h("p.soft", onPhone ? "It only runs while Pokey is in front. If you leave, it goes on when you come back. The solved flop stays on this phone. A computer is several times faster." : "Keep Pokey open until it is done. You can practise meanwhile. The solved flop stays on this device."), h("div.wrap", button(".main", "Start", () => ask((q) => begin(id, q, (r) => arrived(id, r))))), onPhone && wish(".quiet.small"));
    if (s.had) return fill(el, head, h("p", `${s.died ? "The phone closed Pokey while it solved this flop, most likely for want of memory." : "Pokey was closed while it solved this flop."} ${mins(s.had / 60000).replace(/^a/, "A")} of work ${s.had < 90000 ? "is" : "are"} kept, so it goes on from there.${s.died ? " Close other apps first. If it happens again, your computer has to do it." : ""}`),
      h("div.wrap", button(".main", "Go on", () => ask((q) => begin(id, q, (r) => arrived(id, r)))), button(".quiet", "Give it up", () => stop(id))), wish(".quiet.small"));
    fill(el, head, s.cut > 0 && h("p", s.cut > 1 ? "Pokey was closed twice while this ran. If you did not do that, this device probably has too little memory for it." : "Pokey was closed before this was done, so it has to start again."),
      h("p", `This flop is not in our library, but this device can solve it. Then ${what()} can be judged, where the answer is clear. About half of all plays are.`),
      h("p.soft", `Your play on the flop stays without a verdict: a solve on a device is not good enough for that.${it.plan.not.length ? ` ${it.plan.not[0].why}` : ""}`),
      h("div.wrap", button(".main", "Can this device do it?", (e) => {
        e.currentTarget.disabled = true;
        if (busy()) return ask((q) => begin(id, q, (r) => arrived(id, r))); // no room to try beside another solve
        ask((q) => check(id, q)).catch(() => toast("The charts could not be read. Try again."));
      })), onPhone && wish(".quiet.small"));
  }
  Promise.all([lookAt(hand), ready()]).then(async ([x]) => {
    if (!x) return;
    // Another device has solved it, and its verdicts are here.
    if (x.plan && !has(x.plan.id) && known(hand, key)?.some((y) => y.from === "own")) return;
    if (x.plan) await requestOf(x.plan, x.board).then((q) => roomFor(x.plan.id, q)).catch(() => {});
    if (x.why) return void ((el.hidden = false), fill(el, h("h3", "Why this hand has no verdict after the flop"), h("p", x.why)));
    it = x;
    was = stateOf(it.plan.id).state;
    off = listen(draw);
    draw();
  }).catch((e) => console.warn("own flop", e));
  return { el, leave: () => off() };
}

const cardsOf = (id) => id.split("|")[1].match(/../g).map((c) => c[0].replace("T", "10") + { c: "\u2663", d: "\u2666", h: "\u2665", s: "\u2660" }[c[1]]).join(" ");
/** One line on My hands while a flop is being solved: {el, leave}. */
export function flopLine() {
  const el = h("p.of-line", { role: "status", hidden: true });
  const draw = () => {
    const id = busy();
    const [rest, asked] = [half(), phone() ? [] : wishes()];
    el.hidden = !id && !rest && !asked.length;
    if (el.hidden) return;
    if (!id && rest) return fill(el, `The flop ${cardsOf(rest.id)} is half solved. `, h("button.btn.small", { type: "button", onclick: () => begin(rest.id, rest.req, (r) => arrived(rest.id, r)) }, "Go on"));
    if (!id) return fill(el, `Your phone asked for ${asked.length === 1 ? "a flop" : `${asked.length} flops`} to be solved here. It takes some minutes${asked.length === 1 ? "" : " each"}. `, h("button.btn.small", { type: "button", onclick: (e) => ((e.currentTarget.disabled = true), grant()) }, "Solve"));
    const s = stateOf(id);
    el.textContent = `Solving the flop ${cardsOf(id)}: ${clock(s.ms)} so far${togoSay(s.left)} Keep Pokey open.`;
  };
  draw();
  ready();
  return { el, leave: listen(draw) };
}
