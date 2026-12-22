import { useId, useRef, type ReactNode, type SyntheticEvent } from "react";
import { count, type StockMode } from "../../../shared/inventory-text.js";
import { Button, Field } from "../../components/index.js";
import type { StockFormState } from "./useStockForm.js";

const modes: { value: StockMode; label: string }[] = [
  { value: "change", label: "Add / remove" },
  { value: "set", label: "Set to" },
];

function Modes({ mode, onPick }: { mode: StockMode; onPick: (mode: StockMode) => void }) {
  const name = useId();
  return (
    <fieldset className="min-w-0">
      <legend className="mb-gutter-sm text-title-md">Adjust on hand</legend>
      <div className="grid grid-cols-2 gap-gutter-xs">
        {modes.map(({ value, label }) => (
          <label key={value} className="relative">
            <input
              type="radio"
              name={name}
              checked={mode === value}
              onChange={() => {
                onPick(value);
              }}
              className="peer absolute inset-0 size-full cursor-pointer opacity-0"
            />
            <span className="flex min-h-11 items-center justify-center rounded-md border border-outline px-gutter-sm text-label-md text-muted peer-checked:border-primary peer-checked:bg-surface-subtle peer-checked:text-on-surface peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-primary">
              {label}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

const fields = {
  change: { label: "Add or remove", hint: "Type 5 to add, −5 to remove." },
  set: { label: "Count on the shelf", hint: undefined },
};

interface Props {
  form: StockFormState;
  tracked: boolean;
  children: ReactNode;
}

export function StockForm({ form, tracked, children }: Props) {
  const box = useRef<HTMLFormElement>(null);
  const { mode, typed, problem, available, state } = form;
  const submit = async (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    const sent = await form.submit();
    if (!sent) box.current?.querySelector<HTMLElement>("input:not([type=radio])")?.focus();
  };
  return (
    <form
      ref={box}
      noValidate
      className="flex flex-col gap-gutter-md"
      onSubmit={(event) => void submit(event)}
    >
      {tracked ? <Modes mode={mode} onPick={form.pick} /> : null}
      {children}
      <div className="flex items-start gap-gutter-sm">
        <div className="min-w-0 flex-1">
          <Field
            {...fields[mode]}
            type="text"
            inputMode={mode === "set" ? "numeric" : "text"}
            autoComplete="off"
            maxLength={12}
            value={typed}
            error={problem ?? undefined}
            readOnly={state === "sending"}
            onChange={(event) => {
              form.type(event.target.value);
            }}
          />
        </div>
        <div className="shrink-0 pt-gutter-xl">
          <Button
            type="submit"
            variant="primary"
            pending={state === "sending"}
            pendingLabel="Saving"
          >
            {tracked ? "Save" : "Start tracking"}
          </Button>
        </div>
      </div>
      <p role="status" className="text-label-lg tabular-nums empty:hidden">
        {available === null ? "" : `New Available: ${count(available)}`}
      </p>
    </form>
  );
}
