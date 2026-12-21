import type { ButtonHTMLAttributes, MouseEvent, ReactNode } from "react";
import { cx } from "./cx.js";

type ButtonVariant = "primary" | "secondary" | "quiet";

export interface ButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "className"> {
  variant?: ButtonVariant;
  pending?: boolean;
  pendingLabel?: ReactNode;
}

const base =
  "inline-flex items-center justify-center gap-gutter-sm rounded-md font-label text-label-lg transition-colors";

const variants: Record<ButtonVariant, string> = {
  primary:
    "bg-accent px-gutter-xl py-gutter-md text-on-accent enabled:hover:bg-accent-hover aria-disabled:cursor-progress",
  secondary:
    "border border-outline bg-transparent px-gutter-lg py-gutter-sm text-on-surface enabled:hover:bg-surface-subtle aria-disabled:cursor-progress",
  quiet:
    "bg-transparent px-gutter-md py-gutter-sm text-on-surface enabled:hover:bg-surface-subtle aria-disabled:cursor-progress",
};

const disabledStyle =
  "disabled:cursor-not-allowed disabled:border disabled:border-outline-subtle disabled:bg-surface-subtle disabled:text-muted";

export function Button({
  variant = "secondary",
  pending = false,
  pendingLabel,
  type = "button",
  onClick,
  children,
  ...rest
}: ButtonProps) {
  const handleClick = (event: MouseEvent<HTMLButtonElement>) => {
    if (pending) {
      event.preventDefault();
      return;
    }
    onClick?.(event);
  };

  return (
    <button
      type={type}
      className={cx(base, variants[variant], disabledStyle)}
      aria-disabled={pending || undefined}
      aria-busy={pending || undefined}
      onClick={handleClick}
      {...rest}
    >
      {pending ? (pendingLabel ?? children) : children}
    </button>
  );
}
