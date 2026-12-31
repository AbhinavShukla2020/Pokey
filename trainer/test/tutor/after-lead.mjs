/** A river with two players after a turn on which the first player bet or anybody raised, told from the way in the key: no grade there (RIVER-RIGHT.md). Worked out here again, not asked of the app. */
export const afterLead = (d) => {
  if (d.street !== 3 || d.limits) return false;
  const way = d.key.split("|")[1].split(".");
  const at = way.flatMap((x, i) => (/^[2-9TJQKA][cdhs]$/.test(x) ? [i] : []));
  const l = way.slice(at[0] + 1, at[1]).map(Number);
  const first = l.findIndex((x) => x > 0);
  return first >= 0 && (first % 2 === 0 || l.slice(first + 1).some((x) => x > 1));
};
