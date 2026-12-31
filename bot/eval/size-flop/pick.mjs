// The flops for the judgement on sizes: four of each pot that Practice deals, drawn from the stored ones with a fixed seed. Flops used for choosing or for the ranges are left out.
//   node pick.mjs FOLDER.. (stored .bin files)    prints the names
import fs from "node:fs";
const USED = new Set("AcJsTs AhJs5s As8c4c Kd7h6s KhQd3d 8d8c5s AdJh7s Js7h3h QdJcTc TsTh2h AsKh8h KhJs9s AhKdJc KcJs8h KsKhJh 8c5s3h AhQs8d 7h6h3h 9d8h6h Qs7h4h As6d4d KsJh4c Qh6c2d Td7c6c Qs8c3d Td3h2s Kh8c6d JsTd8s 9h3c2d Qh6h4c".split(" "));
let x = 20261230;
const next = () => (x = (x * 48271) % 2147483647) / 2147483647;
const names = [...new Set(process.argv.slice(2).flatMap((d) => fs.readdirSync(d)).filter((f) => f.endsWith(".bin")).map((f) => f.slice(0, -4)))].sort();
for (const pot of ["btn-bb", "co-bb", "hj-bb", "utg-bb"]) {
  const l = names.filter((n) => n.replace(/-[^-]*$/, "") === pot && !USED.has(n.split("-").pop()));
  console.log(...Array.from({ length: 4 }, () => l.splice(Math.floor(next() * l.length), 1)[0]), `(of ${l.length + 4})`);
}
