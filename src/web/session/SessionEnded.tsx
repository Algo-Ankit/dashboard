import { useState } from "react";
import { Button } from "../components/index.js";
import { CentredCard } from "./CentredCard.js";
import { SignInForm } from "./SignInForm.js";

function showAsModal(dialog: HTMLDialogElement | null): void {
  dialog?.showModal();
}

export function SessionEnded({ storeName }: { storeName: string }) {
  const [asking, setAsking] = useState(false);
  return (
    <dialog
      ref={showAsModal}
      aria-labelledby="session-ended-title"
      className="m-0 h-dvh max-h-none w-screen max-w-none overflow-y-auto bg-background p-0 text-on-surface"
      onCancel={(event) => {
        event.preventDefault();
      }}
      onClose={(event) => {
        event.currentTarget.showModal();
      }}
    >
      <CentredCard>
        <div className="flex flex-col items-center gap-gutter-lg text-center">
          <span className="text-label-md text-muted">PersAI · {storeName}</span>
          <h1 id="session-ended-title" className="text-headline-lg text-on-surface">
            Your session ended. Log in again
          </h1>
          {asking ? (
            <SignInForm />
          ) : (
            <Button
              variant="primary"
              onClick={() => {
                setAsking(true);
              }}
            >
              Log in
            </Button>
          )}
        </div>
      </CentredCard>
    </dialog>
  );
}
