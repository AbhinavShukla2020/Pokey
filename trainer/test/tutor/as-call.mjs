/** A fold where the solver raises and a call earns the same: the words may say what speaks for the call. The facts as if the call were its play, or null. */
export function asCall(t, d, i) {
  const c = d.acts.findIndex((a) => a.t === "c");
  return t.does === "r" && d.acts[i]?.t === "f" && c >= 0 && d.ev && d.ev[t.at] - d.ev[c] <= 0.0101 * t.pot ? { ...t, does: "c", at: c } : null;
}
