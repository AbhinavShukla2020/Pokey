// A flop solved in the test itself with the full menu, for tests of what Practice does with stored flops. The app solves none (js/menu.js).
const LIBRARY = { flopBet: [0.33, 0.75], flopRaise: [0.75], turnBet: [0.5, 1], turnRaise: [0.75], riverBet: [0.75], riverRaise: [0.75] }; // the sizes of the library
/** From here on this test may solve and use flops of its own. */
export const allow = () => (globalThis.pokeyDeviceFlops = globalThis.pokeyOneRiver = true);
/** match: a pot of flop-pool.js, "co-btn4" is the smallest. Resolves to its entry, which is then on hand. */
export async function solved(match, board = "Kd8c5h") {
  allow();
  const P = await import("../../web/js/flop-pool.js");
  return P.solveFlop(await P.entryFor(await P.lineFor(P.MATCHUPS.find((x) => x.match === match)), 100, board), undefined, LIBRARY);
}
