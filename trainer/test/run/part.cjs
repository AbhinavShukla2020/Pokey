// A long browser suite can run as several jobs side by side: PART=2/3 takes every third step, from the second on. Without PART it is the whole
// suite. Every step belongs to exactly one part, so nothing can be left out by a list that somebody forgot to change.
//   for (const [w, h] of share(sizes)) ...          for a list
//   const step = steps(); ... if (!step()) return;  for named steps, one call for each
const [k, n] = (process.env.PART || "1/1").split("/").map(Number);
if (!(n >= 1 && k >= 1 && k <= n)) throw new Error("PART is k/n, for example 2/3");
exports.share = (list) => list.filter((_, i) => i % n === k - 1);
exports.steps = () => { let i = 0; return () => i++ % n === k - 1; };
exports.PART = n > 1 ? `${k}/${n}` : "";
