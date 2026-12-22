import { useState } from "react";
import { Button } from "./Button.js";

interface Props {
  label: string;
  value: string;
  done: string;
}

async function copy(value: string, done: string): Promise<string> {
  try {
    await navigator.clipboard.writeText(value);
    return done;
  } catch {
    return "Could not copy. Select the text and copy it.";
  }
}

export function CopyButton({ label, value, done }: Props) {
  const [result, setResult] = useState<string | null>(null);
  return (
    <span className="inline-flex flex-wrap items-center gap-gutter-sm">
      <Button onClick={() => void copy(value, done).then(setResult)}>{label}</Button>
      {result ? (
        <span role="status" className="text-body-md">
          {result}
        </span>
      ) : null}
    </span>
  );
}
