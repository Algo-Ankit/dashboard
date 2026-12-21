import { useId } from "react";
import { useTheme } from "../theme/useTheme.js";
import type { ThemePreference } from "../theme/theme.js";

const options: { value: ThemePreference; label: string }[] = [
  { value: "device", label: "Device" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
];

export function ThemeControl() {
  const { preference, setPreference } = useTheme();
  const name = useId();

  return (
    <fieldset className="flex min-w-0 flex-col gap-gutter-xs">
      <legend className="mb-gutter-xs font-label text-label-md text-muted">Theme</legend>
      <div className="inline-flex max-w-full rounded-md border border-outline bg-surface p-gutter-xs">
        {options.map((option) => (
          <label key={option.value} className="relative">
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={preference === option.value}
              onChange={() => {
                setPreference(option.value);
              }}
              className="peer absolute inset-0 size-full cursor-pointer opacity-0"
            />
            <span className="block min-h-9 rounded-sm px-gutter-md py-gutter-sm font-label text-label-md text-on-surface transition-colors peer-checked:bg-primary peer-checked:text-on-primary peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-primary">
              {option.label}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
