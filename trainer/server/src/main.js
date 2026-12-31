import { hasGoogle, readConfig, refusal } from "./config.js";
import { createApp } from "./app.js";
import { restore } from "./restore.js";
import { stepDown } from "./step-down.js";

const cfg = readConfig();
stepDown(cfg.dataDir);
const stop = (why) => {
  console.error(why);
  process.exit(1);
};
const env = !!(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);
const early = refusal(cfg, env, process.env);
if (early) stop(early);
const back = restore(cfg.dataDir);
if (back) console.log(back);
const app = await createApp(cfg);
await new Promise((r) => setTimeout(r, 300)); // a saved Claude sign-in is looked up in the background
const late = refusal(cfg, app.coach.ready(), process.env);
if (late) stop(late);
app.server.on("error", (e) => stop(e.code === "EADDRINUSE" ? `Port ${cfg.port} is already in use. Set PORT to another number.` : e));
app.server.listen(cfg.port, cfg.host, () => {
  console.log(`Pokey is at ${cfg.publicOrigin || `http://${/^(0\.0\.0\.0|127\.0\.0\.1|::1?)$/.test(cfg.host) ? "localhost" : cfg.host}:${cfg.port}`}`);
  console.log(`Data in ${cfg.dataDir}. An account is ${cfg.requireAccount ? "required" : "not required"}. New accounts: ${cfg.signups}.`);
  console.log(hasGoogle(cfg) ? `Google sign-in: on. Its redirect address is ${cfg.google.redirect}` : "Google sign-in: off, GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET are not both set.");
  console.log(`Owners named: ${cfg.ownerEmails.length || "none, so nobody can open the Friends page"}.`);
  if (app.coach.ready()) app.coach.check().then((no) => console.log(no ? `Tutor: NOT WORKING. ${no}` : `Tutor: on, and Claude accepts the key. At most $${app.coach.limits().person} a day for each person, $${app.coach.limits().total} a day and $${app.coach.limits().month} a month together.`));
  else console.log(cfg.tutor.on ? "Tutor: off, no Claude credentials found (see the README)." : "Tutor: off (TUTOR=off).");
});
for (const s of ["SIGINT", "SIGTERM"]) process.once(s, () => app.close().then(() => process.exit(0)));
