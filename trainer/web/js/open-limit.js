// Up to which open the charts' answers to a 3-bet hold. They were trained for the opener after a raise to 4.2 bb, and the engine reads any
// bigger open as that one. data/open-limit.json has the limit, where it comes from, and the name of the charts it was measured
// on: with other charts nothing changes.
//
//   openLimit()                the biggest open in bb that those answers hold for, or Infinity
//   tooBig(line, opt)          {seat, to, most, asks, went} when a 3-bet came after a bigger open, else null. `asks`: the opener is to
//                              answer now, `went`: the opener went on, so that range is a guess
import { ask } from "./files.js";
let limit;
export const openLimit = () => (limit ??= ask(new URL("../data/open-limit.json", import.meta.url))
  .then((r) => (r.ok ? r.json() : null))
  .then(async (m) => (m?.most && m.charts === (await (await import("./seats.js")).printOf()) ? m.most : Infinity))
  .catch(() => ((limit = undefined), Infinity)));

export async function tooBig(line, opt = {}) {
  const n = opt.stacks?.length || opt.players || 6;
  const up = line.findIndex((t) => t !== "f");
  const to = /^r[\d.]+$/.test(line[up] || "") ? parseFloat(line[up].slice(1)) : 0;
  // Measured at 100 bb with six seats, whose later seats bigger tables share.
  if (n < 6 || !to || up >= n || (opt.stacks ? Math.min(...opt.stacks) : opt.stack || 100) < 80) return null;
  if (!line.slice(up + 1).some((t) => /^[ra]/.test(t))) return null;
  const most = await openLimit();
  if (to <= most) return null;
  const seat = (up + 2) % n;
  const out = new Set();
  let [s, raises, went] = [2, 0, false];
  const skip = () => { while (out.has(s) && out.size < n) s = (s + 1) % n; };
  for (const t of line) {
    skip();
    if (t === "f") out.add(s);
    else if (s === seat && raises > 1) went = true;
    if (/^[ra]/.test(t)) raises++;
    s = (s + 1) % n;
  }
  skip();
  return out.has(seat) ? null : { seat, to, most, asks: s === seat, went };
}
