// Every setting comes from the environment; the README lists them.
import { fileURLToPath } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));
const yes = (v) => /^(1|true|yes|on)$/i.test(v || "");
const num = (v, d) => (v !== undefined && v !== "" && Number.isFinite(+v) && +v >= 0 ? +v : d);

const list = (v) => (v || "").split(",").map((s) => s.normalize("NFKC").trim().toLowerCase()).filter(Boolean);
/** "none" and "off" mean no; nothing said means `d`. */
const flag = (v, d) => (v === undefined || v === "" ? d : yes(v));
const LOCAL = /^(localhost|127\.0\.0\.1|::1|\[::1\])$/;

/** The address Google may send people back to: ours exactly, over https unless it is this very computer. */
function originFor(origin, host, port) {
  const o = origin || (LOCAL.test(host) ? `http://localhost:${port}` : "");
  try {
    const u = new URL(o);
    return u.origin === o && (u.protocol === "https:" || (u.protocol === "http:" && LOCAL.test(u.hostname))) ? o : "";
  } catch {
    return "";
  }
}

/** Values are pasted by hand: spaces, line ends and quotes around them are not part of them. */
export const clean = (v) => (v || "").trim().replace(/^(["'])(.*)\1$/s, "$2").trim();
const TYPED = ["PUBLIC_ORIGIN", "OWNER_EMAILS", "ALLOW_EMAILS", "INVITE_CODE", "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "SIGNUPS", "CLIENT_IP_HEADER", "IPHONE_SIGNIN"];

export function readConfig(given = process.env) {
  const env = { ...given, ...Object.fromEntries(TYPED.filter((k) => given[k] !== undefined).map((k) => [k, clean(given[k])])) };
  const host = env.HOST || "127.0.0.1";
  const publicOrigin = (env.PUBLIC_ORIGIN || "").trim().replace(/\/+$/, "");
  const isPublic = !!publicOrigin || !LOCAL.test(host) || yes(env.TRUST_PROXY);
  const allowEmails = list(env.ALLOW_EMAILS);
  const googleOrigin = originFor(publicOrigin, host, num(env.PORT, 8080));
  const codes = (env.INVITE_CODE || "").split(",").map((s) => s.trim()).filter(Boolean);
  const closed = /^(closed|off|no|false|0)$/i.test(env.SIGNUPS || "");
  return {
    port: num(env.PORT, 8080),
    host,
    /** Can anybody but the person at this computer reach it? */
    isPublic,
    dataDir: env.DATA_DIR || path.join(here, "..", "data"),
    webDir: env.WEB_DIR || path.join(here, "..", "..", "web"),
    /** Address people open, such as https://pokey.example.com. Used for the Origin check and Secure cookies. */
    publicOrigin,
    /** Without an account there is only the sign-in screen: no tutor, no history, no solver data. */
    requireAccount: flag(env.REQUIRE_ACCOUNT, isPublic),
    /** Who may see what everybody does here. Being named is not enough: see isOwner in people.js. */
    ownerEmails: list(env.OWNER_EMAILS),
    google: {
      id: (env.GOOGLE_CLIENT_ID || "").trim(),
      secret: (env.GOOGLE_CLIENT_SECRET || "").trim(),
      issuer: "https://accounts.google.com",
      redirect: googleOrigin && googleOrigin + "/api/google/callback",
      /** The way in for the iPhone app. Any app on a phone can begin and end it in the same way (see google/app in app.js), so only a site whose players use the app has it. */
      app: yes(env.IPHONE_SIGNIN),
    },
    /** Believe X-Forwarded-For and X-Forwarded-Host. Only right behind a proxy that sets them. */
    trustProxy: yes(env.TRUST_PROXY),
    /** A header in which the host's own proxy puts the visitor's address, such as fly-client-ip or x-real-ip. */
    clientIpHeader: (env.CLIENT_IP_HEADER || "").trim().toLowerCase(),
    /** open; invite: with a code; list: only Google accounts whose address is in ALLOW_EMAILS; closed */
    signups: closed ? "closed" : codes.length ? "invite" : allowEmails.length ? "list" : "open",
    allowEmails,
    inviteCodes: codes,
    maxUserBytes: num(env.MAX_USER_MB, 50) * 1024 * 1024,
    maxUserDocs: 20000,
    /** Together with maxUserBytes this is what keeps the disk from filling up. */
    maxAccounts: num(env.MAX_ACCOUNTS, 50),
    maxDocBytes: 512 * 1024,
    syncPageBytes: 4 * 1024 * 1024,
    sessionDays: 90,
    tutor: {
      on: !/^(0|off|no|false)$/i.test(env.TUTOR || ""),
      dailyRequests: num(env.TUTOR_DAILY_REQUESTS, 200),
      /** What one person's questions may cost the owner in a UTC day, in US dollars, and everybody's together. The owner can change both in the app. */
      dailyDollars: num(env.TUTOR_DAILY_DOLLARS, 1),
      dailyTotalDollars: num(env.TUTOR_DAILY_TOTAL_DOLLARS, 5),
      /** Everybody's together in a calendar month (UTC). */
      monthlyDollars: num(env.TUTOR_MONTHLY_DOLLARS, 30),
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
      ownerPerUser: [600, 60e3],
      exportPerUser: [10, 60e3],
      challengePerUser: [120, 60e3],
      newChallengePerUser: [30, 24 * 60 * 60e3],
    },
    /** How many of one person's requests may be under way at once, each held in memory. The app itself sends four documents at a time. */
    atOnce: { sync: 8, doc: 12, tutor: 4, export: 1 },
    packDir: env.PACK_DIR || "",
  };
}

export const hasGoogle = (cfg) => !!(cfg.google.id && cfg.google.secret && cfg.google.redirect);

/** Something left standing from the instructions, or cut short while pasting. */
const SAMPLE = /^\.*$|\.\.\.|^(a |the |your)|pick-a-name|the-name-you-picked/i;
const isMail = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);

/** Why this server must not start as it is set up, or "". `key`: are there credentials that people's questions would be paid with? */
export function refusal(cfg, key, env = {}) {
  if (cfg.publicOrigin.includes("pick-a-name")) return "Not started: PUBLIC_ORIGIN still says pick-a-name. Put your own app's name in server/fly.toml, in both places, and deploy again.";
  const { id, secret } = cfg.google;
  if (!!id !== !!secret) return `Not started: ${id ? "GOOGLE_CLIENT_SECRET" : "GOOGLE_CLIENT_ID"} is missing. Google sign-in needs both.`;
  if (id && (SAMPLE.test(id) || SAMPLE.test(secret))) return "Not started: GOOGLE_CLIENT_ID or GOOGLE_CLIENT_SECRET is not a real value.";
  const typed = clean(env.ANTHROPIC_API_KEY);
  if (cfg.tutor.on && env.ANTHROPIC_API_KEY && (SAMPLE.test(typed) || /\s/.test(typed))) return "Not started: ANTHROPIC_API_KEY is not a whole key. Paste it again, on one line.";
  const odd = [...cfg.ownerEmails, ...cfg.allowEmails].find((e) => !isMail(e));
  if (odd) return "Not started: OWNER_EMAILS and ALLOW_EMAILS take full email addresses, with commas between them.";
  if (cfg.publicOrigin.startsWith("https:") && cfg.signups === "invite" && cfg.inviteCodes.some((c) => c.length < 10 || SAMPLE.test(c))) return "Not started: INVITE_CODE is too easy to guess. Use at least 10 characters that nobody would think of.";
  if (cfg.isPublic && cfg.tutor.on && key && cfg.signups === "open") {
    return "Not started: anybody could make an account here and spend your Claude credit. Set INVITE_CODE to a long random word, or ALLOW_EMAILS to the Google addresses that may join, or SIGNUPS=closed, or TUTOR=off.";
  }
  if (cfg.signups === "list" && !hasGoogle(cfg)) return "Not started: ALLOW_EMAILS lets in people who prove their address with Google, so it needs GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET, or an INVITE_CODE beside it.";
  if (cfg.google.id && !cfg.google.redirect) return "Not started: for Google sign-in PUBLIC_ORIGIN must be this site's exact https address, such as https://pokey.example.com, with nothing behind it.";
  return "";
}
