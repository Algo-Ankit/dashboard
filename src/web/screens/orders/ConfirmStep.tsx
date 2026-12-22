import { Button } from "../../components/index.js";
import type { Pending } from "./steps.js";

interface Props {
  pending: Pending;
  sending: boolean;
  onConfirm: () => void;
  onBack: () => void;
}

export function ConfirmStep({ pending, sending, onConfirm, onBack }: Props) {
  return (
    <div className="flex flex-col gap-gutter-sm">
      <h3 className="text-title-md">{pending.title}</h3>
      {pending.lines.map((line) => (
        <p key={line} className="text-body-md">
          {line}
        </p>
      ))}
      <p className="text-body-md text-muted">{pending.note}</p>
      <div className="flex flex-wrap gap-gutter-md">
        <Button variant="primary" pending={sending} pendingLabel="Saving" onClick={onConfirm}>
          Confirm
        </Button>
        <Button variant="quiet" disabled={sending} onClick={onBack}>
          Back
        </Button>
      </div>
    </div>
  );
}
