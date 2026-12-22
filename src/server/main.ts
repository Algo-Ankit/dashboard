import path from "node:path";
import { createApp } from "./app.js";
import { loadConfig } from "./config.js";

const config = loadConfig(process.env);
const webRoot = path.resolve(import.meta.dirname, "../web");
const app = createApp({ webRoot, previewEnabled: config.previewEnabled });

app.listen(config.port, () => {
  process.stdout.write(`dashboard listening on ${String(config.port)}\n`);
});
