import { FigureReadLimitError } from "./client.js";

export const MAX_NEW_DETAILS = 300;
const MAX_AT_ONCE = 8;

export async function loadDetails<Data>(
  keys: string[],
  known: (key: string) => Data | undefined,
  read: (key: string) => Promise<void>,
  limit = MAX_NEW_DETAILS,
): Promise<Map<string, Data | undefined>> {
  const found = new Map(keys.map((key) => [key, known(key)]));
  const queue = [...found.keys()].filter((key) => found.get(key) === undefined);
  let remaining = limit;
  let failed = false;

  async function work(): Promise<void> {
    for (let key = queue.shift(); key !== undefined && !failed; key = queue.shift()) {
      const cached = known(key);
      if (cached !== undefined) {
        found.set(key, cached);
        continue;
      }
      if (remaining === 0) continue;
      remaining -= 1;
      try {
        await read(key);
      } catch (error) {
        failed = true;
        if (error instanceof FigureReadLimitError) return;
        throw error;
      }
      found.set(key, known(key));
    }
  }

  await Promise.all(Array.from({ length: MAX_AT_ONCE }, work));
  return found;
}
