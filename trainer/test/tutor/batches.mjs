// Turns built prompts into files for stand-in answerers.   node batches.mjs DIR N   writes DIR/batch<k>.txt
// Each case is the page's messages word for word. A stand-in is not the real app: no tools run, and the model that
// answers has its own standing instructions as an agent.
import fs from "node:fs";
const [dir, n = "4"] = process.argv.slice(2);
const ids = fs.readdirSync(`${dir}/prompts`).map((f) => f.slice(0, -5)).sort();
const out = Array.from({ length: +n }, () => []);
ids.forEach((id, i) => out[i % +n].push(id));
out.forEach((l, k) => {
  const text = l.map((id) => {
    const p = JSON.parse(fs.readFileSync(`${dir}/prompts/${id}.json`));
    return `################ CASE ${id} ################\n${p.messages.map((m) => `[${m.role}]\n${m.content}`).join("\n\n")}\n################ END ${id} ################`;
  }).join("\n\n\n");
  fs.writeFileSync(`${dir}/batch${k + 1}.txt`, text);
  console.log(`batch${k + 1}`, l.join(" "), text.length);
});
