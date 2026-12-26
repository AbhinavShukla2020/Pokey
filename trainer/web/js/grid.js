// The 13 by 13 chart of starting hands, coloured by what each hand does.
import { h, pct } from "./util.js";
import { className } from "./cards.js";
import { actColor, actLabel } from "./model.js";
import { barOf, mixSaid, saidShare } from "./close-opens.js";

/** Class index shown at a row and column (aces top left, suited above the diagonal). */
export const cellClass = (row, col) => (12 - row) * 13 + (12 - col);

/* Marks for players who cannot tell the colours of two actions apart: level lines on checks and calls, slanting ones on bets and
   raises, folds plain. settings.js puts `data-marks` on :root. Charts take them from `mixFill`; anything else that is painted in the
   colour of one action carries `data-m` with its `markOf`, and css/study.css draws the same lines there. */
const LINES = { flat: "repeating-linear-gradient(0deg,#0006 0 2px,#0000 2px 6px)", slant: "repeating-linear-gradient(135deg,#0006 0 2px,#0000 2px 6px)", jam: "repeating-linear-gradient(135deg,#fff4 0 2px,#0000 2px 6px)" };
const marked = () => globalThis.document?.documentElement?.dataset?.marks === "on";
/** Which lines an action carries: "flat", "slant", "jam" or undefined for a fold. */
export const markOf = (a) => ({ x: "flat", c: "flat", b: "slant", r: "slant", a: "jam" })[a.allin ? "a" : a.t];

/** Hard-stop gradient for a mix of actions, raises first as in every solver. With marks on, their lines lie over it. */
export function mixFill(freq, acts) {
  let at = 0;
  const parts = [];
  const over = [];
  const lines = marked();
  for (let i = acts.length - 1; i >= 0; i--) {
    if (freq[i] < 0.004) continue;
    const to = Math.min(100, at + freq[i] * 100);
    parts.push(`${actColor(acts[i], acts)} ${at.toFixed(1)}% ${to.toFixed(1)}%`);
    const m = lines && markOf(acts[i]);
    // A layer as wide as the share. Its place in percent counts from the room that is left over.
    if (m) over.push(`${LINES[m]} ${to - at > 99.5 ? 0 : ((at / (100 - to + at)) * 100).toFixed(1)}% 0/${(to - at).toFixed(1)}% 100% no-repeat`);
    at = to;
  }
  if (at < 99.5) parts.push(`transparent ${at.toFixed(1)}% 100%`);
  return parts.length ? [...over, `linear-gradient(90deg, ${parts.join(",")})`].join(",") : "none";
}

/** Whether a fill made by mixFill is all but a fold (the share the pale label needs, clear of the slivers on its left). */
const FOLDS = 0.85;
const folds = (x) => {
  const m = /var\(--fold\) ([\d.]+)% ([\d.]+)%/.exec(x?.fill || "");
  return !!m && m[2] - m[1] >= FOLDS * 100 && (x.weight ?? 1) > 0.9 && !x.loud;
};

/**
 * cells(k) -> {fill, weight 0..1, note, dim, loud, pale, near} | null for class k. `near` is a dot in the corner: a close hand. A hand that all but folds is drawn pale unless it is `loud`;
 * `pale` asks for the same with a fill that is not a mix of actions.
 * onPick(k), onHover(k|null); tips: false where a hover card says it better. `picked` marks one class. Returns the element; call .paint() to redraw.
 */
export function rangeGrid({ cells, onPick, onHover, picked, tips = true, label = "Starting hands" }) {
  const el = h("div.grid13", { role: "grid", "aria-label": label });
  let mark = picked;
  const tds = [];
  for (let r = 0; r < 13; r++) for (let c = 0; c < 13; c++) {
    const k = cellClass(r, c);
    const b = h("button", { type: "button", "data-k": k, tabindex: r + c ? -1 : 0 }, h("i"), h("b", className(k)), h("small"));
    tds.push(b);
    el.append(b);
  }
  if (onPick) el.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (b) onPick((mark = +b.dataset.k), b), el.paint();
  });
  if (onHover) {
    el.addEventListener("pointerover", (e) => e.pointerType === "mouse" && e.target.closest("button") && onHover(+e.target.closest("button").dataset.k));
    el.addEventListener("pointerleave", () => onHover(null));
  }
  el.addEventListener("keydown", (e) => {
    const d = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -13, ArrowDown: 13 }[e.key];
    const at = tds.indexOf(document.activeElement);
    if (d && at >= 0 && tds[at + d]) tds[at + d].focus(), e.preventDefault();
  });
  el.paint = () => {
    for (const b of tds) {
      const k = +b.dataset.k;
      const x = cells(k);
      b.classList.toggle("off", !x || x.weight === 0);
      b.classList.toggle("folds", folds(x));
      b.classList.toggle("pale", !!x?.pale);
      b.classList.toggle("dim", !!x?.dim);
      b.classList.toggle("near", !!x?.near && x.weight !== 0);
      b.classList.toggle("on", mark === k);
      const [bar, , note] = b.children;
      // Little of the hand is here: the empty part is pale and the label stands on it, in ink, clear of the fill below.
      b.classList.toggle("part", !!x?.weight && x.weight < 0.34 && !x.note);
      bar.style.background = x?.fill || "none";
      bar.style.height = x ? `${Math.round(Math.max(x.weight ?? 1, x.weight ? 0.08 : 0) * 100)}%` : "0";
      note.textContent = (x?.weight !== 0 && x?.note) || "";
      b.setAttribute("aria-label", `${className(k)}${x?.title ? ": " + x.title : ""}`);
      if (tips) b.title = x?.title || "";
    }
  };
  el.mark = (k) => ((mark = k), el.paint());
  el.paint();
  return el;
}

/** Cells for a preflop answer: colour by action, height by how much of the hand is still in range. */
/** `label` writes an action, so that amounts are in the player's own unit (setup.js). */
export const preflopCells = (pf, label = actLabel) => {
  const reach = pf.seats[pf.seat].reach;
  return (k) => {
    const q = pf.grid[k];
    if (!q) return null;
    return { fill: mixFill(q, pf.acts), weight: reach[k] < 0.02 ? 0 : reach[k], title: mixSaid(pf.acts.map((a) => label(a)), q) };
  };
};

/** Bars showing how often each action is taken: the summary next to every chart. `own` writes the amounts (table-money.js). */
export function mixBars(acts, freq, { ev, pot, chosen, onPick, own } = {}) {
  const best = ev && Math.max(...ev);
  return h("div.mix", acts.map((a, i) => {
    const row = h(onPick ? "button.mixrow" : "div.mixrow", { type: onPick ? "button" : undefined, class: chosen === i ? "chosen" : "", onclick: onPick && (() => onPick(i)) },
      h("span.mixname", own ? own.act(a, { pot }) : actLabel(a, { pot })),
      h("span.mixbar", h("i", { "data-m": markOf(a), style: { width: pct(barOf(freq, i), 1), background: actColor(a, acts) } })),
      h("span.mixpct", { class: freq.words ? "asword" : "" }, saidShare(freq, i, (x) => pct(x, x > 0 && x < 0.1 ? 1 : 0))),
      ev && h("span.mixev", { class: ev[i] >= best - 0.005 ? "top" : "" }, own?.money ? own.say(ev[i]) : `${ev[i].toFixed(2)} bb`));
    return row;
  }));
}
