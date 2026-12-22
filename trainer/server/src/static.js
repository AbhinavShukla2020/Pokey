// Serves the app's files: right types, compressed, checked by ETag, never outside the folder.
import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import zlib from "node:zlib";
import { promisify } from "node:util";

const br = promisify(zlib.brotliCompress);
const gz = promisify(zlib.gzip);
const TYPES = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8", ".webmanifest": "application/manifest+json; charset=utf-8", ".svg": "image/svg+xml; charset=utf-8", ".txt": "text/plain; charset=utf-8",
  ".wasm": "application/wasm", ".bin": "application/octet-stream", ".png": "image/png", ".ico": "image/x-icon", ".jpg": "image/jpeg", ".webp": "image/webp", ".woff2": "font/woff2",
};
const PACK = new Set([".html", ".js", ".mjs", ".css", ".json", ".webmanifest", ".svg", ".txt", ".wasm", ".bin"]);
const KEEP = 160 * 1024 * 1024; // memory for compressed copies

export function statics(root) {
  root = path.resolve(root);
  const known = new Map(); // file -> {stamp, hash}
  const packed = new Map(); // hash + encoding -> promise of bytes, oldest first
  let held = 0;

  async function hashOf(file, st) {
    const stamp = `${st.mtimeMs}:${st.size}`;
    const k = known.get(file);
    if (k?.stamp === stamp) return k.hash;
    const hash = crypto.createHash("sha256").update(await fs.readFile(file)).digest("base64url").slice(0, 22);
    known.set(file, { stamp, hash });
    return hash;
  }

  /** Compress once per version of a file and remember the result. */
  function pack(hash, enc, bytes) {
    const key = hash + enc;
    const hit = packed.get(key);
    if (hit) {
      packed.delete(key);
      packed.set(key, hit);
      return hit.p;
    }
    const big = bytes.length > 1 << 20;
    const p = enc === "br"
      ? br(bytes, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: big ? 6 : 10, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: bytes.length } })
      : gz(bytes, { level: big ? 6 : 9 });
    const item = { p, size: 0 };
    packed.set(key, item);
    p.then((b) => {
      item.size = b.length;
      held += b.length;
      for (const [k, v] of packed) {
        if (held <= KEEP) break;
        if (k === key || !v.size) continue;
        packed.delete(k);
        held -= v.size;
      }
    }, () => packed.delete(key));
    return p;
  }

  /** Turn a request path into a file inside root, or null. */
  async function locate(pathname) {
    let p;
    try {
      p = decodeURIComponent(pathname);
    } catch {
      return null;
    }
    if (/[\0\\]/.test(p) || p.split("/").some((s) => s.startsWith("."))) return null;
    if (p.endsWith("/")) p += "index.html";
    const file = path.join(root, p);
    if (!file.startsWith(root + path.sep) || !TYPES[path.extname(file)]) return null;
    try {
      const real = await fs.realpath(file);
      const base = await fs.realpath(root);
      if (!real.startsWith(base + path.sep)) return null;
      const st = await fs.stat(real);
      return st.isFile() ? { file: real, st } : null;
    } catch {
      return null;
    }
  }

  async function serve(req, res, pathname) {
    const at = await locate(pathname);
    if (!at) return false;
    const ext = path.extname(at.file);
    const bytes = await fs.readFile(at.file);
    const hash = await hashOf(at.file, at.st);
    const accepts = String(req.headers["accept-encoding"] || "").toLowerCase();
    const takes = (e) => new RegExp(`(^|,)\\s*${e}\\s*(;\\s*q=(?!0(\\.0*)?\\s*(,|$))[\\d.]+\\s*)?(,|$)`).test(accepts);
    const enc = PACK.has(ext) && bytes.length > 512 ? (takes("br") ? "br" : takes("gzip") ? "gzip" : "") : "";
    const etag = `W/"${hash}"`;
    res.setHeader("ETag", etag);
    res.setHeader("Vary", "Accept-Encoding");
    // Always ask whether the copy is current: an answer of "yes" costs almost nothing, and a
    // stale mix of modules would break the app. The service worker keeps launches instant.
    res.setHeader("Cache-Control", "no-cache, no-transform");
    if (String(req.headers["if-none-match"] || "").split(",").some((t) => t.trim().replace(/^W\//, "") === `"${hash}"`)) {
      res.writeHead(304).end();
      return true;
    }
    const body = enc ? await pack(hash, enc, bytes) : bytes;
    res.setHeader("Content-Type", TYPES[ext]);
    if (enc) res.setHeader("Content-Encoding", enc);
    res.setHeader("Content-Length", body.length);
    res.writeHead(200).end(req.method === "HEAD" ? undefined : body);
    return true;
  }

  /** What the service worker keeps: [path, version, bytes]; solved flops are listed apart, as they are fetched when opened. */
  let list = { until: 0 };
  async function precache() {
    if (list.until > Date.now()) return list.text;
    const shell = [];
    const flops = [];
    const walk = async (dir) => {
      for (const e of (await fs.readdir(path.join(root, dir), { withFileTypes: true })).sort((a, b) => (a.name < b.name ? -1 : 1))) {
        const rel = dir + e.name;
        if (e.name.startsWith(".") || e.name === "node_modules") continue;
        if (e.isDirectory()) await walk(rel + "/");
        else if (e.isFile() && TYPES[path.extname(e.name)] && rel !== "sw.js" && rel !== "package.json") {
          const file = path.join(root, rel);
          const st = await fs.stat(file);
          (/^data\/flops\/.*\.bin$/.test(rel) ? flops : shell).push([rel, await hashOf(file, st), st.size]);
        }
      }
    };
    await walk("");
    const version = crypto.createHash("sha256").update(JSON.stringify([shell, flops])).digest("base64url").slice(0, 16);
    list = { until: Date.now() + 2000, text: JSON.stringify({ version, shell, flops }) };
    return list.text;
  }

  return { serve, precache };
}
