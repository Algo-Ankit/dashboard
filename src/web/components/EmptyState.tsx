import type { ReactNode } from "react";
import { BoxIcon } from "./icons.js";

export interface EmptyStateProps {
  title: string;
  description: string;
  action?: ReactNode;
}

export function EmptyState({ title, description, action }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center gap-gutter-sm p-gutter-xl text-center">
      <span className="text-muted">
        <BoxIcon />
      </span>
      <h2 className="font-headline text-headline-md text-on-surface">{title}</h2>
      <p className="font-body text-body-md text-muted">{description}</p>
      {action}
    </div>
  );
}
