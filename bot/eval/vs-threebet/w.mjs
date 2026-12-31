import fs from "node:fs";
const {weigh}=await import("../../../trainer/flop-set.mjs");
const m=JSON.parse(fs.readFileSync("boards.json"));const o={};
for(const k in m)o[k]=weigh(m[k]);
fs.writeFileSync("weights.json",JSON.stringify(o));
