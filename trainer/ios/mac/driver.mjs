// Builds the test program once and drives it from node.
import { spawn, execFileSync } from "node:child_process";
import { createInterface } from "node:readline";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const ios = path.dirname(here);
const out = path.join(ios, "build/mac");
const app = path.join(out, "PageTest.app/Contents");
export const web = path.join(out, "web");

export function build() {
  fs.mkdirSync(path.join(app, "MacOS"), { recursive: true });
  fs.mkdirSync(path.join(app, "Resources"), { recursive: true });
  const core = path.join(ios, "Pokey/Core");
  const swift = fs.readdirSync(core).filter((f) => f.endsWith(".swift")).map((f) => path.join(core, f));
  execFileSync("nice", ["-n", "15", "xcrun", "swiftc", "-swift-version", "5", "-O", "-j1", "-o", path.join(app, "MacOS/PageTest"), path.join(here, "main.swift"), ...swift], { stdio: "inherit" });
  fs.copyFileSync(path.join(here, "Info.plist"), path.join(app, "Info.plist"));
  fs.copyFileSync(path.join(core, "bridge.js"), path.join(app, "Resources/bridge.js"));
  execFileSync(path.join(ios, "build.sh"), ["copy", web], { stdio: "inherit" });
}

/** One run of the "app". `data` is its folder, so starting again with the same one is a restart. */
export async function launch(data, { size = [390, 797], env = {}, files = web } = {}) {
  const p = spawn(path.join(app, "MacOS/PageTest"), [files, data, ...size.map(String)], { stdio: ["pipe", "pipe", "inherit"], env: { ...process.env, ...env } });
  const waits = [];
  let gone = false;
  createInterface({ input: p.stdout }).on("line", (l) => waits.shift()?.res(JSON.parse(l)));
  p.on("exit", (c) => ((gone = true), waits.splice(0).forEach((w) => w.rej(new Error("the program ended with " + c)))));
  const send = async (c) => {
    if (gone) throw new Error("the program is not running");
    const r = await new Promise((res, rej) => {
      waits.push({ res, rej });
      p.stdin.write(JSON.stringify(c) + "\n");
    });
    if (r.error) throw new Error(r.error);
    return r.ok;
  };
  const js = (code) => send({ do: "js", code });
  await send({ do: "open" });
  return {
    pid: p.pid, send, js,
    /** On a locked Mac nothing moves, so a screen that fades in would stay at the start of it. */
    picture: async (to) => (await js("document.getAnimations().forEach((a) => a.effect.getComputedTiming().endTime < Infinity && a.finish()); return 1"), send({ do: "picture", to })),
    /** Wait until some code gives something true. */
    async until(code, ms = 60000) {
      for (const end = Date.now() + ms; ; await new Promise((r) => setTimeout(r, 150))) {
        const v = await js(code);
        if (v) return v;
        if (Date.now() > end) throw new Error("waited in vain for: " + code);
      }
    },
    quit: () => new Promise((r) => (gone ? r() : (p.on("exit", r), p.stdin.end()))),
  };
}
