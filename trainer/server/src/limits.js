// Fixed-window counters in memory. A restart clears them, which is fine for slowing down guessing.
export class Limiter {
  constructor([max, ms]) {
    this.max = max;
    this.ms = ms;
    this.hits = new Map();
  }
  /** Count one try. Returns 0 when allowed, else the seconds to wait. */
  take(key, now = Date.now()) {
    if (this.hits.size > 50000) this.sweep(now);
    let h = this.hits.get(key);
    if (!h || h.until <= now) this.hits.set(key, (h = { n: 0, until: now + this.ms }));
    if (h.n >= this.max) return Math.max(1, Math.ceil((h.until - now) / 1000));
    h.n++;
    return 0;
  }
  clear(key) {
    this.hits.delete(key);
  }
  sweep(now = Date.now()) {
    for (const [k, h] of this.hits) if (h.until <= now) this.hits.delete(k);
  }
}

/** One IPv6 customer owns a whole /64, so that is what gets counted. */
export function ipKey(ip = "") {
  const v4 = ip.match(/(?:^|:)(\d+\.\d+\.\d+\.\d+)$/);
  if (v4) return v4[1];
  if (!ip.includes(":")) return ip;
  const [head, tail] = ip.split("::");
  const a = head ? head.split(":") : [];
  const b = tail ? tail.split(":") : [];
  const full = tail === undefined ? a : [...a, ...Array(Math.max(0, 8 - a.length - b.length)).fill("0"), ...b];
  return full.slice(0, 4).map((x) => parseInt(x || "0", 16).toString(16)).join(":");
}
