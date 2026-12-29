// The places written down by nodes.mjs and charts.mjs as a stock to put tests together from, by the rules of web/js/skill-test.js.
import fs from "node:fs";
import { gunzipSync } from "node:zlib";
import { COMBOS } from "../../web/js/cards.js";
import { firstSight } from "../../web/js/skill-look.js";
import { JOBS, slotOf } from "../../web/js/skill-test.js";

const jobOf = Object.fromEntries(Object.entries(JOBS).flatMap(([job, j]) => j.drills.map((d) => [d, job])));
/** {slot: [[hands of one place, each {slot, kinds, best, cost, sight, w}]]} */
export function readPool(files) {
  const out = {};
  const places = {};
  for (const f of files) {
    const raw = fs.readFileSync(f);
    for (const l of (/\.gz$/.test(f) ? gunzipSync(raw) : raw).toString().trim().split("\n")) {
      const n = JSON.parse(l);
      const job = jobOf[n.d];
      const seen = {};
      places[job] = (places[job] || 0) + 1;
      for (const [c, w, best, cost] of n.h) {
        const cards = COMBOS[c];
        const sight = firstSight({ cards, board: n.b, bet: n.d === "bb-defend" || (n.s > 0 && n.kinds.includes("fold")), raiser: n.raiser });
        const slot = slotOf(job, { kinds: n.kinds, best, cost }, sight);
        if (slot) (seen[slot] ??= []).push({ slot, kinds: n.kinds, best, cost, sight, w, cards, at: n.at });
      }
      for (const [s, l2] of Object.entries(seen)) (out[s] ??= []).push(l2);
    }
  }
  return { by: out, places };
}
