// More solved spots than the lessons show, to see whether what they say holds on flops they were not written from.
// Only a list; lesson-data.mjs solves it (jobs.sh evidence) and test/learn/wide.mjs reads the result. Every range comes
// from the charts at the time of solving: R is the solver's raise there, L its larger one. Most useful spots first.
const FLOP = [["first", ""], ["cbet", "x"], ["small", "x b33"], ["big", "x b75"], ["raised", "x b33 r"]];
/** The turn after two checks. */
const quiet = (t) => [["quiet-first", `x x ${t}`], ["quiet-second", `x x ${t} x`], ["quiet-face", `x x ${t} b50`]];
/** The turn after a small bet and a call, then three rivers after a large bet and a call. */
const late = (t, rs) => [["turn-blank-bet", `x b33 c ${t} x`], ["turn-blank-face", `x b33 c ${t} x b100`],
  ...rs.flatMap((r, i) => [[`river${i}-bet`, `x b33 c ${t} x b100 c ${r} x`], [`river${i}-face`, `x b33 c ${t} x b100 c ${r} x b75`]])];

// Flop, the turn that follows, and three rivers. On the first four a flush draw is possible on the flop and never comes in.
const SRP = [
  ["Ks7s4d", "2c", ["Qh", "9d", "3h"]], ["Qh8h3c", "5s", ["Kd", "Jc", "2d"]], ["8s5s3h", "2d", ["Kh", "Td", "9c"]], ["AsTs6d", "3c", ["Kd", "8h", "3h"]],
  ["8s8d4c", "2h", ["Kd", "Jc", "6h"]], ["TcTh6h", "2d", ["As", "9c", "4s"]], ["Ah9h4h", "2c", ["Qd", "7s", "4c"]], ["Jd7d2d", "5c", ["Ah", "9s", "3h"]],
  ["6c4d2h", "9s", ["Kd", "Jh", "2s"]], ["AcKd6h", "3s", ["9d", "Jc", "3h"]],
].map(([board, t, rs]) => ({ id: "srp", line: "f f f R f c", board, nodes: [...FLOP, ...quiet(t), ...late(t, rs)] }));

const open = [["cbet", "x"], ["small", "x b33"], ["big", "x b75"]];
// The same open small and large, from an early and a late seat.
const OPENS = ["Ks7s4d", "8s5s3h", "AcKd6h"].flatMap((board) => [["utg", "R f f f f c"], ["utgL", "L f f f f c"], ["co", "f f R f f c"], ["coL", "f f L f f c"]].map(([id, line]) => ({ id, line, board, nodes: open })));

// 3-bet pots with a turn and a river: the 3-bettor first to act (BB against BTN), and in position (BTN against CO).
const blind = (t, r) => [["first", ""], ["face", "b33"], ["stab", "x"], ["turn-bet", `b33 c ${t}`], ["turn-face", `b33 c ${t} b66`], ["river-bet", `b33 c ${t} b66 c ${r}`]];
const button = (t, r) => [["first", ""], ["cbet", "x"], ["small", "x b33"], ["turn-bet", `x b33 c ${t} x`], ["turn-face", `x b33 c ${t} x b66`], ["river-bet", `x b33 c ${t} x b66 c ${r} x`]];
const THREE = [["Ks7s4d", "2c", "9d"], ["8s5s3h", "2d", "Kh"], ["AcKd6h", "3s", "9d"], ["TcTh6h", "2d", "9c"]].flatMap(([board, t, r]) => [
  { id: "3bet", line: "f f f R f R c", board, nodes: blind(t, r) }, { id: "3bip", line: "f f R R f f c", board, nodes: button(t, r) }]);

export const WIDE_JOBS = [...SRP, ...OPENS, ...THREE];
