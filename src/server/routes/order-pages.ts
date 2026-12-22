import { z } from "zod";
import { ApiError } from "../backend/client.js";

const PAGE_SIZE = 20;
const position = z.tuple([z.int(), z.string()]);
type Position = z.output<typeof position>;

function compare([leftTime, leftId]: Position, [rightTime, rightId]: Position): number {
  if (leftTime !== rightTime) return leftTime - rightTime;
  if (leftId === rightId) return 0;
  return leftId < rightId ? -1 : 1;
}

function decode(cursor: string): Position {
  try {
    return position.parse(JSON.parse(Buffer.from(cursor, "base64url").toString("utf8")));
  } catch {
    throw new ApiError(400, {
      code: "VALIDATION_ERROR",
      message: "Invalid request",
      details: null,
    });
  }
}

export function pageAfter<Item>(
  entries: { at: string; id: string; item: Item }[],
  order: "oldest" | "newest",
  cursor: string | undefined,
) {
  const direction = order === "oldest" ? 1 : -1;
  const unique = new Map(
    entries.map(({ at, id, item }) => [id, { key: [Date.parse(at), id] as Position, item }]),
  );
  const after = cursor === undefined ? undefined : decode(cursor);
  const rest = [...unique.values()]
    .filter((entry) => after === undefined || compare(entry.key, after) * direction > 0)
    .sort((left, right) => compare(left.key, right.key) * direction);
  const shown = rest.slice(0, PAGE_SIZE);
  const last = shown.at(-1);
  return {
    items: shown.map((entry) => entry.item),
    next_cursor:
      rest.length > PAGE_SIZE && last !== undefined
        ? Buffer.from(JSON.stringify(last.key)).toString("base64url")
        : null,
  };
}
