import { backendError } from "./errors.js";

const MAX_BYTES = 4 * 1_048_576;

export class OversizedBackendBody extends Error {}

export async function readJson(response: Response): Promise<unknown> {
  if (response.status === 204) return undefined;
  if (response.body === null) throw backendError();
  const reader: ReadableStreamDefaultReader<Uint8Array> = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (let next = await reader.read(); !next.done; next = await reader.read()) {
    size += next.value.byteLength;
    if (size > MAX_BYTES) {
      void reader.cancel().catch(() => undefined);
      throw new OversizedBackendBody();
    }
    chunks.push(next.value);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}
