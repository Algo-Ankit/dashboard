import { Button } from "./Button.js";

interface Props {
  shown: boolean;
  retrying: boolean;
  onRetry: () => void;
}

export function RefreshFailed({ shown, retrying, onRetry }: Props) {
  if (!shown) return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-gutter-sm border-b border-outline-subtle p-gutter-lg">
      <p role="alert" className="text-label-md text-danger">
        Could not refresh. This list may be out of date.
      </p>
      <Button pending={retrying} onClick={onRetry}>
        Retry
      </Button>
    </div>
  );
}
