// A pretend Google on this computer: its own keys, its own people, and every way of lying a test may want.
import http from "node:http";
import crypto from "node:crypto";

const b64 = (v) => Buffer.from(typeof v === "string" ? v : JSON.stringify(v)).toString("base64url");
const pair = () => crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });

/** `t` may be null outside node:test. `person` is who signs in next; `bend` changes the claims, `forge` the whole token. */
export async function fakeGoogle(t) {
  const g = { person: { sub: "1001", email: "ana@example.com", email_verified: true, name: "Ana" }, bend: null, forge: null, tokens: 0, kid: "k1", key: pair(), other: pair(), seen: [], page: false, keysAsked: 0 };
  const codes = new Map();
  g.sign = (claims, { head = {}, key = g.key.privateKey } = {}) => {
    const body = b64({ alg: "RS256", kid: g.kid, typ: "JWT", ...head }) + "." + b64(claims);
    return body + "." + crypto.sign("RSA-SHA256", Buffer.from(body), key).toString("base64url");
  };
  const server = http.createServer(async (req, res) => {
    const u = new URL(req.url, g.issuer);
    const json = (v, s = 200) => (res.writeHead(s, { "content-type": "application/json", "cache-control": "max-age=3600" }), res.end(JSON.stringify(v)));
    if (u.pathname === "/.well-known/openid-configuration") return json({ issuer: g.issuer, authorization_endpoint: g.issuer + "/auth", token_endpoint: g.issuer + "/token", jwks_uri: g.issuer + "/certs" });
    if (u.pathname === "/certs") return g.keysAsked++, json({ keys: [{ ...g.key.publicKey.export({ format: "jwk" }), kid: g.kid, use: "sig", alg: "RS256" }] });
    if (u.pathname === "/auth") {
      const q = Object.fromEntries(u.searchParams);
      g.seen.push(q);
      const code = crypto.randomBytes(12).toString("hex");
      codes.set(code, { ...q, person: g.person });
      const to = new URL(q.redirect_uri);
      to.searchParams.set("state", q.state);
      to.searchParams.set("code", code);
      res.writeHead(302, { location: to.href });
      return res.end();
    }
    if (u.pathname === "/token") {
      let s = "";
      for await (const c of req) s += c;
      const b = Object.fromEntries(new URLSearchParams(s));
      const c = codes.get(b.code);
      codes.delete(b.code);
      g.tokens++;
      const proof = crypto.createHash("sha256").update(b.code_verifier || "").digest("base64url");
      if (!c || b.client_id !== "test-client" || b.client_secret !== "test-secret" || b.redirect_uri !== c.redirect_uri || proof !== c.code_challenge) return json({ error: "invalid_grant" }, 400);
      const now = Math.floor(Date.now() / 1000);
      const claims = { iss: g.issuer, aud: "test-client", azp: "test-client", iat: now, exp: now + 3600, nonce: c.nonce, ...c.person };
      g.bend?.(claims);
      return json({ access_token: "not-used", id_token: g.forge ? g.forge(claims) : g.sign(claims), token_type: "Bearer", expires_in: 3599 });
    }
    json({}, 404);
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  g.issuer = `http://localhost:${server.address().port}`;
  g.close = () => (server.closeAllConnections(), server.close());
  t?.after(g.close);
  /** Settings for a server that believes in this Google. */
  g.into = (cfg, base) => Object.assign(cfg.google, { id: "test-client", secret: "test-secret", issuer: g.issuer, redirect: base + "/api/google/callback" });
  return g;
}
