import { z } from "zod";
import { createFakeBackend } from "./app.ts";

const settings = z
  .object({
    FAKE_BACKEND_PORT: z.coerce.number().int().min(1).max(65_535).default(4100),
    FAKE_BACKEND_CLOCK: z.iso.datetime({ offset: true }).default("2026-01-02T00:00:00.000Z"),
    FAKE_BACKEND_MODE: z.enum(["normal", "slow", "down", "nonsense"]).default("normal"),
    FAKE_BACKEND_DELAY_MS: z.coerce.number().int().nonnegative().default(11_000),
    BACKEND_ORIGIN: z.url().default("http://localhost:5173"),
  })
  .parse(process.env);

const clock = Date.parse(settings.FAKE_BACKEND_CLOCK);
const fake = createFakeBackend({
  now: () => clock,
  origin: settings.BACKEND_ORIGIN,
  delayMs: settings.FAKE_BACKEND_DELAY_MS,
  mode: settings.FAKE_BACKEND_MODE,
});

fake.app.listen(settings.FAKE_BACKEND_PORT, "127.0.0.1", () => {
  process.stdout.write(`fake backend listening on ${String(settings.FAKE_BACKEND_PORT)}\n`);
});
