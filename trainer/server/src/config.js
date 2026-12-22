// Every setting comes from the environment; the README lists them.
import { fileURLToPath } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));
const yes = (v) => /^(1|true|yes|on)$/i.test(v || "");
const num = (v, d) => (v !== undefined && v !== "" && Number.isFinite(+v) && +v >= 0 ? +v : d);

export function readConfig(env = process.env) {
  const codes = (env.INVITE_CODE || "").split(",").map((s) => s.trim()).filter(Boolean);
  const closed = /^(closed|off|no|false|0)$/i.test(env.SIGNUPS || "");
  return {
    port: num(env.PORT, 8080),
    host: env.HOST || "127.0.0.1",
    dataDir: env.DATA_DIR || path.join(here, "..", "data"),
    webDir: env.WEB_DIR || path.join(here, "..", "..", "web"),
    /** Address people open, such as https://pokey.example.com. Used for the Origin check and Secure cookies. */
    publicOrigin: (env.PUBLIC_ORIGIN || "").replace(/\/+$/, ""),
    /** Believe X-Forwarded-For and X-Forwarded-Host. Only right behind a proxy that sets them. */
    trustProxy: yes(env.TRUST_PROXY),
    signups: closed ? "closed" : codes.length ? "invite" : "open",
    inviteCodes: codes,
    maxUserBytes: num(env.MAX_USER_MB, 50) * 1024 * 1024,
    maxUserDocs: 20000,
    maxDocBytes: 512 * 1024,
    syncPageBytes: 4 * 1024 * 1024,
    sessionDays: 90,
    tutor: {
      on: !/^(0|off|no|false)$/i.test(env.TUTOR || ""),
      dailyRequests: num(env.TUTOR_DAILY_REQUESTS, 200),
      dailyTokens: num(env.TUTOR_DAILY_TOKENS, 1_000_000),
      /** For everybody together, so that new accounts cannot multiply what one of them may spend. */
      dailyTotal: num(env.TUTOR_DAILY_TOTAL, 3_000_000),
      maxTokens: num(env.TUTOR_MAX_TOKENS, 16000),
      maxBodyBytes: 512 * 1024,
      maxMillis: 5 * 60 * 1000,
      concurrent: 2,
    },
    limits: {
      // [how many, per how many milliseconds]
      authPerIp: [40, 15 * 60e3],
      loginPerAccount: [10, 15 * 60e3], // from one address, so a stranger cannot lock the owner out
      loginPerEmail: [100, 15 * 60e3], // from everywhere together
      signupPerIp: [6, 60 * 60e3],
      docPerUser: [3000, 60e3],
      syncPerUser: [240, 60e3],
      tutorPerUser: [30, 60e3],
    },
  };
}
