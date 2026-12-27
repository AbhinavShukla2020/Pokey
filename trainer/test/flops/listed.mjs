// More pots in the list of solved flops, for tests of what Practice offers. There are no files behind them, so they can be offered but not dealt.
// Call it after what puts `fetch` in place and before anything loads the app's modules.
import { entries } from "../../web/js/stored.js";

const betting = { bet: [[0.33, 0.75], [0.5, 1], [0.75, 1.3]], raise: [[0.75], [0.75], [0.75]] };
const POTS = [
  ["btn-bb", "BTN vs BB", "f f f r2.5 f c", 5.5, 97.5], ["co-bb", "CO vs BB", "f f r2.5 f f c", 5.5, 97.5], ["utg-bb", "UTG vs BB", "r2.5 f f f f c", 5.5, 97.5],
  ["co-btn", "CO vs BTN", "f f r2.5 c f f", 6.5, 97.5], ["btn-bb3", "BTN vs BB", "f f f r2.5 f r10 c", 20.5, 90],
];
const SEATS = ["SB", "BB", "UTG", "HJ", "CO", "BTN"];
export const list = POTS.map(([match, who, line, pot, stack]) => ({
  id: `${match}-Qs7d2c`, match, who, pot_type: /3$/.test(match) ? "3-bet pot" : "raised pot", line: line.split(" "), seats: who.split(" vs ").map((s) => SEATS.indexOf(s)).sort((a, b) => a - b),
  board: "Qs7d2c", pot, stack, exploit: 0.001, ev: [0, 0], betting,
}));
export function listed() {
  const plain = globalThis.fetch;
  globalThis.fetch = async (u, o) => {
    if (!/flops\/index\.json$/.test(String(u))) return plain(u, o);
    const real = entries(await (await plain(u, o)).json());
    return { ok: true, json: async () => [...real, ...list] };
  };
}
