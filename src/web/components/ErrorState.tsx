import { Button } from "./Button.js";
import { AlertIcon } from "./icons.js";

export interface ErrorStateProps {
  title: string;
  description: string;
  onRetry: () => void;
  retrying?: boolean;
}

export function ErrorState({ title, description, onRetry, retrying = false }: ErrorStateProps) {
  return (
    <div role="alert" className="flex flex-col items-center gap-gutter-md p-gutter-xl text-center">
      <span className="text-danger">
        <AlertIcon />
      </span>
      <div className="flex flex-col gap-gutter-xs">
        <h2 className="font-headline text-headline-md text-on-surface">{title}</h2>
        <p className="font-body text-body-md text-muted">{description}</p>
      </div>
      <Button pending={retrying} pendingLabel="Retrying" onClick={onRetry}>
        Retry
      </Button>
    </div>
  );
}
