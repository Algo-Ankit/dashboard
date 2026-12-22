import { spawn, spawnSync } from "node:child_process";
import path from "node:path";
import process from "node:process";

const cli = (name, bin) => path.resolve("node_modules", name, "bin", bin);
const compiler = [cli("typescript", "tsc"), "-p", "tsconfig.server.json"];
const vite = process.env.VITE_PORT ?? "5173";
const dashboard = process.env.PORT ?? "4000";
const fake = process.env.FAKE_BACKEND_PORT ?? "4100";
const origin = `http://localhost:${vite}`;
const env = {
  ...process.env,
  NODE_ENV: "development",
  PORT: dashboard,
  VITE_PORT: vite,
  FAKE_BACKEND_PORT: fake,
  PUBLIC_ORIGIN: process.env.PUBLIC_ORIGIN ?? origin,
  BACKEND_ORIGIN: process.env.BACKEND_ORIGIN ?? origin,
  BACKEND_URL: process.env.BACKEND_URL ?? `http://127.0.0.1:${fake}`,
};
const compilation = spawnSync(process.execPath, compiler, { env, stdio: "inherit" });
if (compilation.status !== 0) process.exit(compilation.status ?? 1);

const commands = [
  [...compiler, "--watch", "--preserveWatchOutput"],
  ["--watch", "dist/server/main.js"],
  ["--watch", "--experimental-strip-types", "dev/fake-backend/main.ts"],
  [cli("vite", "vite.js")],
];
const children = commands.map((args) => spawn(process.execPath, args, { env, stdio: "inherit" }));
let stopping = false;

function stop(code) {
  if (stopping) return;
  stopping = true;
  process.exitCode = code;
  for (const child of children) child.kill();
}

for (const child of children) {
  child.on("exit", (code) => stop(code ?? 1));
  child.on("error", () => stop(1));
}
process.on("SIGINT", () => stop(0));
process.on("SIGTERM", () => stop(0));
