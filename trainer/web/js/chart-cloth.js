// The table's surface is the chart: 13 by 13 hands etched into it, which light up in a wave from the player's own hand once the solver
// has answered. A canvas that is drawn only while something changes.
import { cellClass } from "./grid.js";
import { className, classOf } from "./cards.js";
import { actColor } from "./model.js";
import { h } from "./util.js";

export const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const STEP = 58; // ms from one ring of cells to the next
const RISE = 300;
const out = (x) => 1 - (1 - x) ** 3;

/** Lays the chart of a decision before the flop into the table that shows it. {light(), stop()}, or null where there is no chart. */
export function clothOf(table, d) {
  const at = table.querySelector(".cloth");
  if (!at || d.street || !d.view?.grid) return null;
  const c = h("canvas.chartcloth", { "aria-hidden": "true" });
  at.append(c);
  const g = c.getContext("2d");
  const k0 = classOf(...d.hero.cards);
  const [r0, q0] = [12 - Math.floor(k0 / 13), 12 - (k0 % 13)];
  let [W, H, began, frame] = [0, 0, null, 0];
  let ink;
  let calm = []; // per cell, how much of it shows: nothing under or right beside what stands on the table
  /** The tokens as colours the canvas understands: the browser works them out when they colour something. */
  const colours = () => {
    const real = (v) => {
      c.style.color = v;
      return getComputedStyle(c).color;
    };
    ink = { line: real("var(--t-line)"), text: real("var(--t-ink)"), font: getComputedStyle(at).getPropertyValue("--disp"), acts: d.acts.map((a) => (a.t === "f" ? null : real(actColor(a, d.acts)))) };
  };
  /** Where seats, bets and the pot stand. Their own places count, not where an animation has them just now. */
  function clear() {
    const [x0, y0] = [at.offsetLeft + at.offsetParent.offsetLeft, at.offsetTop + at.offsetParent.offsetTop];
    const things = [...table.querySelectorAll(".seat, .bet, .pot")].filter((e) => e.offsetWidth).map((e) => {
      const m = new DOMMatrix(getComputedStyle(e).transform);
      const on = e.offsetParent === table ? [0, 0] : [e.offsetParent.offsetLeft, e.offsetParent.offsetTop];
      const [dx, dy = 0] = e.style.translate.split(" ").map((v) => parseFloat(v) || 0); // moved clear of its neighbours: settle() in table.js
      const [x, y] = [e.offsetLeft + on[0] + m.e + dx - x0, e.offsetTop + on[1] + m.f + dy - y0];
      return [x, y, x + e.offsetWidth, y + e.offsetHeight];
    });
    const [w, y] = [W / 13, H / 13];
    calm = Array.from({ length: 169 }, (_, i) => {
      const [r, q] = [Math.floor(i / 13), i % 13];
      if (r === r0 && q === q0) return 1; // the player's own hand always shows
      const far = things.map(([l, t, e, b]) => Math.hypot(Math.max(0, l - (q + 1) * w, q * w - e) / w, Math.max(0, t - (r + 1) * y, r * y - b) / y));
      return Math.min(1, Math.min(...far) / 0.5);
    });
  }
  function draw(now) {
    frame = 0;
    if (!W) return;
    const t = began === null ? -1 : began === 0 ? 1e6 : Math.max(0, now - began); // a frame's own time may lie a little before the call
    const [w, y] = [W / 13, H / 13];
    let busy = false;
    g.clearRect(0, 0, W, H);
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.font = `700 ${Math.min(w * 0.36, y * 0.5, 20)}px ${ink.font}`;
    for (let r = 0; r < 13; r++) for (let q = 0; q < 13; q++) {
      const k = cellClass(r, q);
      const from = Math.hypot(r - r0, q - q0) * STEP;
      const a = t < 0 ? 0 : out(Math.min(1, Math.max(0, (t - from) / RISE)));
      if (t >= 0 && t < from + RISE) busy = true;
      const f = d.view.grid[k];
      const seen = calm[r * 13 + q];
      let x = q * w;
      let plays = 0;
      if (a > 0 && f) for (let i = f.length - 1; i >= 0; i--) {
        if (!ink.acts[i] || f[i] < 0.01) continue;
        g.globalAlpha = 0.54 * a * (0.1 + 0.9 * seen);
        g.fillStyle = ink.acts[i];
        g.fillRect(x + 1, r * y + 1 + (1 - a) * y * 0.5, w * f[i] - 1.5, (y - 1.5) * a);
        x += w * f[i];
        plays += f[i];
      }
      g.globalAlpha = (0.07 + 0.6 * a * plays) * seen ** 2;
      g.fillStyle = ink.text;
      g.fillText(className(k), (q + 0.5) * w, (r + 0.54) * y);
    }
    g.globalAlpha = 0.6;
    g.strokeStyle = ink.line;
    g.lineWidth = 1;
    g.beginPath();
    for (let i = 1; i < 13; i++) {
      g.moveTo(Math.round(i * w) + 0.5, 0), g.lineTo(Math.round(i * w) + 0.5, H);
      g.moveTo(0, Math.round(i * y) + 0.5), g.lineTo(W, Math.round(i * y) + 0.5);
    }
    g.stroke();
    g.globalAlpha = 1;
    if (t >= 0) {
      g.strokeStyle = ink.text;
      g.lineWidth = 2;
      g.strokeRect(q0 * w + 1, r0 * y + 1, w - 1, y - 1);
    }
    if (busy) frame = requestAnimationFrame(draw);
  }
  const ask = () => (frame ||= requestAnimationFrame(draw));
  const size = new ResizeObserver(([e]) => {
    if (!at.offsetParent) return; // taken off the page
    const { width, height } = e.contentRect;
    const dpr = Math.min(2, devicePixelRatio || 1);
    [W, H] = [width, height];
    c.width = Math.round(W * dpr);
    c.height = Math.round(H * dpr);
    g.scale(dpr, dpr);
    colours();
    clear();
    if (began !== null && !frame) began = 0; // a turned phone does not play the wave again
    ask();
  });
  size.observe(at);
  const theme = new MutationObserver(() => ink && (colours(), ask()));
  theme.observe(document.documentElement, { attributeFilter: ["data-theme"] });
  return {
    light() {
      began = still() ? 0 : performance.now();
      ask();
    },
    stop() {
      size.disconnect();
      theme.disconnect();
      cancelAnimationFrame(frame);
    },
  };
}
