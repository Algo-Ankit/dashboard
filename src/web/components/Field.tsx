import { useId, type InputHTMLAttributes } from "react";
import { cx } from "./cx.js";

export interface FieldProps extends Omit<
  InputHTMLAttributes<HTMLInputElement>,
  "className" | "id"
> {
  label: string;
  hint?: string | undefined;
  error?: string | undefined;
}

export function Field({ label, hint, error, required, ...inputProps }: FieldProps) {
  const id = useId();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const describedBy = [hint ? hintId : null, error ? errorId : null].filter(Boolean).join(" ");

  return (
    <div className="flex min-w-0 flex-col gap-gutter-xs">
      <label htmlFor={id} className="font-label text-label-lg text-on-surface">
        {label}
        {required ? <span className="text-muted"> (required)</span> : null}
      </label>
      <input
        id={id}
        required={required}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy || undefined}
        className={cx(
          "min-h-11 w-full min-w-0 rounded-md border bg-surface px-gutter-md py-gutter-sm font-body text-body-md text-on-surface placeholder:text-muted",
          "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary",
          error ? "border-danger" : "border-outline",
        )}
        {...inputProps}
      />
      {hint ? (
        <p id={hintId} className="font-body text-body-sm text-muted">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={errorId} role="alert" className="font-label text-label-md text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}
