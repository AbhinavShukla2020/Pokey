// Small helpers shared by every screen.

/** Build an element: h("div.card", {onclick}, child, "text", [more]) */
export function h(tag, attrs, ...kids) {
  if (attrs instanceof Node || typeof attrs !== "object" || attrs === null || Array.isArray(attrs)) {
    kids.unshift(attrs);
    attrs = {};
  }
  const [name, ...cls] = tag.split(".");
  const el = document.createElement(name || "div");
  if (cls.length) el.className = cls.join(" ");
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "class") el.className += (el.className ? " " : "") + v;
    else if (k === "style" && typeof v === "object") for (const [p, x] of Object.entries(v)) el.style.setProperty(p, x);
    else if (k in el && !["list", "form", "type", "innerHTML", "outerHTML"].includes(k) && typeof v !== "string") el[k] = v;
    else el.setAttribute(k, v === true ? "" : v);
  }
  add(el, kids);
  return el;
}

export function add(el, kids) {
  for (const k of [kids].flat(9)) {
    if (k === undefined || k === null || k === false) continue;
    el.append(k instanceof Node ? k : String(k));
  }
  return el;
}

export function fill(el, ...kids) {
  el.replaceChildren();
  return add(el, kids);
}

/** In the app on a phone an answer is felt as well as seen: "right", "near" or "wrong". Nothing happens elsewhere. */
export const feel = (how) => window.pokeyApp?.feel?.(how);
export const felt = (score) => feel(score === 100 ? "right" : score < 50 ? "wrong" : "near");

export const sum = (a) => a.reduce((x, y) => x + y, 0);
export const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
export const pick = (a) => a[Math.floor(Math.random() * a.length)];
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
export const pct = (x, d = 0) => (x * 100).toFixed(d) + "%";
/** Big blinds as said at a table: 5.5, 12, 1.8. One decimal, but quarters (2.25) and amounts below one (0.25) in full. */
export const bb = (x) => {
  const fine = Math.abs(x) < 1 || (Math.abs(x) < 20 && Math.abs(x * 4 - Math.round(x * 4)) < 1e-6);
  const v = fine ? Math.round(x * 100) / 100 : Math.round(x * 10) / 10;
  return (Object.is(v, -0) ? 0 : v).toString();
};
export const signed = (x, d = 2) => (x > 0 ? "+" : x < 0 ? "\u2212" : "") + Math.abs(x).toFixed(d);

/** Pick an index with probability proportional to its weight. */
export function draw(weights) {
  let t = Math.random() * sum(weights);
  for (let i = 0; i < weights.length; i++) if ((t -= weights[i]) < 0) return i;
  return weights.reduce((b, w, i) => (w > weights[b] ? i : b), 0);
}

/** Local calendar day as YYYY-MM-DD. */
export function day(t = Date.now()) {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function ago(t) {
  const m = (Date.now() - t) / 60000;
  if (m < 1) return "just now";
  if (m < 60) return `${Math.floor(m)} min ago`;
  if (m < 1440) return `${Math.floor(m / 60)} h ago`;
  const d = Math.floor(m / 1440);
  return d === 1 ? "yesterday" : `${d} days ago`;
}

/** Plain, safe rendering of the small part of Markdown the tutor uses. */
export function markdown(text) {
  const root = h("div.md");
  const inline = (el, s) => {
    const re = /\*\*(.+?)\*\*|`([^`]+)`|\*([^*\s][^*]*)\*/g;
    let at = 0;
    for (let m; (m = re.exec(s)); at = re.lastIndex) {
      el.append(s.slice(at, m.index));
      el.append(m[1] !== undefined ? h("strong", m[1]) : m[2] !== undefined ? h("code", m[2]) : h("em", m[3]));
    }
    el.append(s.slice(at));
    return el;
  };
  let list = null;
  let table = null;
  for (const raw of text.split("\n")) {
    const line = raw.trimEnd();
    const li = line.match(/^\s*(?:[-*]|(\d+)[.)])\s+(.*)/);
    if (li) {
      const kind = li[1] ? "ol" : "ul";
      // A list that was broken off by a gap or by points of its own goes on with the number that was written.
      if (!list || list.localName !== kind) root.append((list = h(kind, li[1] > 1 && { start: li[1] })));
      list.append(inline(h("li"), li[2]));
      continue;
    }
    list = null;
    if (/^\s*\|.*\|\s*$/.test(line)) {
      if (/^[\s|:-]+$/.test(line)) continue;
      const head = !table;
      if (head) root.append(h("div.scroll", (table = h("table"))));
      const tr = h("tr");
      line.trim().slice(1, -1).split("|").forEach((c) => tr.append(inline(h(head ? "th" : "td"), c.trim())));
      table.append(tr);
      continue;
    }
    table = null;
    const hd = line.match(/^#{1,4}\s+(.*)/);
    if (hd) root.append(inline(h("h4"), hd[1]));
    else if (/^\s*(---+|\*\*\*+)\s*$/.test(line)) root.append(h("hr"));
    else if (line.trim()) root.append(inline(h("p"), line));
  }
  return root;
}

/** What a player reads when a hand could not be dealt: our own sentences as they are, never the words of a program error. */
export function troubleSay(e) {
  const say = String(e?.message || "");
  if (/fetch|import|network|load failed|timed out|abort/i.test(say)) return "Check your connection and try again. Your answers so far are safe.";
  // Most of all a page that was open while a new version arrived.
  if (e instanceof TypeError || e instanceof ReferenceError || e instanceof SyntaxError || e instanceof RangeError) return "Something in the app went wrong here. Load the page again. Your answers so far are safe.";
  return /^[A-Z]/.test(say) && !/Error/.test(say) ? say : "The solver could not make this one. Try again.";
}

let toastTimer;
export function toast(msg) {
  let el = document.getElementById("toast");
  if (!el) document.body.append((el = h("div", { id: "toast", role: "status" })));
  el.textContent = msg;
  el.classList.add("on");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("on"), Math.max(2600, String(msg).length * 70)); // long enough to be read
}
