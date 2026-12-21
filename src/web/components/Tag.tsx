import type { ReactNode } from "react";
import { cx } from "./cx.js";

type TagTone = "neutral" | "success" | "warning" | "danger";

export interface TagProps {
  tone?: TagTone;
  children: ReactNode;
}

const tones: Record<TagTone, string> = {
  neutral: "border border-outline-subtle bg-surface-subtle text-on-surface",
  success: "bg-success-bg text-success",
  warning: "bg-warning-bg text-warning",
  danger: "bg-danger-bg text-danger",
};

const dots: Record<TagTone, string> = {
  neutral: "bg-muted",
  success: "bg-success",
  warning: "bg-warning",
  danger: "bg-danger",
};

export function Tag({ tone = "neutral", children }: TagProps) {
  return (
    <span
      className={cx(
        "inline-flex max-w-full items-center gap-gutter-xs rounded-sm px-gutter-sm py-0.5 font-label text-label-md",
        tones[tone],
      )}
    >
      <span aria-hidden="true" className={cx("size-2 shrink-0 rounded-full", dots[tone])} />
      <span className="min-w-0 [overflow-wrap:anywhere]">{children}</span>
    </span>
  );
}
