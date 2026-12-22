import { useLayoutEffect, useRef } from "react";

export function useRefocus(step: string) {
  const ref = useRef<HTMLDivElement>(null);
  const last = useRef(step);
  useLayoutEffect(() => {
    if (last.current === step) return;
    last.current = step;
    if (document.activeElement === document.body) ref.current?.focus();
  }, [step]);
  return ref;
}
