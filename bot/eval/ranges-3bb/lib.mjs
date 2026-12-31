// Shared by the programs of ../RANGES-3BB.md.
export const R = "23456789TJQKA";
/** The families of the exact calls (`fam` in ../threebet_pots.py). */
export function famOf(h) {
  const [x, y] = [R.indexOf(h[0]), R.indexOf(h[1])];
  if (x === y) return x < 5 ? "22-66" : x < 8 ? "77-99" : "TT-AA";
  if (h[2] === "s") {
    if (y >= 8) return "suited big";
    if (x === 12) return y < 4 ? "A2s-A5s" : "A6s-A9s";
    return x <= 9 && x - y <= 2 && y >= 1 ? "suited conn" : "other suited";
  }
  return y >= 8 ? "offsuit big" : x === 12 ? "A2o-A9o" : "other offsuit";
}
export const kindOf = (h) => (h.length === 2 ? 0 : h[2] === "s" ? 1 : 2);
export const sizeOf = (h) => [6, 4, 12][kindOf(h)];
