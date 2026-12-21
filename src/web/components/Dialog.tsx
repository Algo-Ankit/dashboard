import { useCallback, useId, useState, type ReactNode } from "react";

export interface DialogControl {
  attach: (element: HTMLDialogElement | null) => void;
  open: () => void;
  close: () => void;
}

export function useDialog(): DialogControl {
  const [element, attach] = useState<HTMLDialogElement | null>(null);
  const open = useCallback(() => {
    element?.showModal();
  }, [element]);
  const close = useCallback(() => {
    element?.close();
  }, [element]);
  return { attach, open, close };
}

export interface DialogProps {
  control: DialogControl;
  title: string;
  children: ReactNode;
  actions?: ReactNode;
}

export function Dialog({ control, title, children, actions }: DialogProps) {
  const titleId = useId();
  const { attach, close } = control;

  return (
    <dialog
      ref={attach}
      aria-labelledby={titleId}
      className="m-auto max-h-[calc(100dvh-32px)] w-[min(32rem,calc(100vw-32px))] max-w-full overflow-y-auto bg-transparent p-0 text-on-surface backdrop:bg-[var(--scrim)]"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          close();
        }
      }}
    >
      <div className="dialog-panel flex flex-col gap-gutter-lg rounded-lg border border-outline bg-surface p-gutter-xl [overflow-wrap:anywhere]">
        <h2 id={titleId} className="font-headline text-headline-md text-on-surface">
          {title}
        </h2>
        <div className="font-body text-body-md text-muted">{children}</div>
        {actions ? <div className="flex flex-wrap justify-end gap-gutter-md">{actions}</div> : null}
      </div>
    </dialog>
  );
}
