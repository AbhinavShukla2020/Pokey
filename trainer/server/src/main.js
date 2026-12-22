import { readConfig } from "./config.js";
import { createApp } from "./app.js";

const cfg = readConfig();
const app = await createApp(cfg);
app.server.on("error", (e) => {
  console.error(e.code === "EADDRINUSE" ? `Port ${cfg.port} is already in use. Set PORT to another number.` : e);
  process.exit(1);
});
app.server.listen(cfg.port, cfg.host, async () => {
  console.log(`Pokey is at ${cfg.publicOrigin || `http://${/^(0\.0\.0\.0|127\.0\.0\.1|::1?)$/.test(cfg.host) ? "localhost" : cfg.host}:${cfg.port}`}`);
  console.log(`Data in ${cfg.dataDir}. New accounts: ${cfg.signups}.`);
  await new Promise((r) => setTimeout(r, 300)); // a saved Claude sign-in is looked up in the background
  console.log(app.coach.ready() ? "Tutor: on." : cfg.tutor.on ? "Tutor: off, no Claude credentials found (see the README)." : "Tutor: off (TUTOR=off).");
  if (app.coach.ready() && cfg.signups === "open" && cfg.host !== "127.0.0.1") {
    console.warn("Anyone who finds this address can make an account and use your Claude credit. Set INVITE_CODE or SIGNUPS=closed.");
  }
});
for (const s of ["SIGINT", "SIGTERM"]) process.once(s, () => app.close().then(() => process.exit(0)));
