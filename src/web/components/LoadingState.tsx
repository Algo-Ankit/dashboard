export interface LoadingStateProps {
  label?: string;
}

export function LoadingState({ label = "Loading" }: LoadingStateProps) {
  return (
    <div role="status" className="flex flex-col gap-gutter-md p-gutter-xl">
      <p className="font-label text-label-md text-muted">{label}</p>
      <div aria-hidden="true" className="flex flex-col gap-gutter-md">
        <div className="h-5 w-48 max-w-full rounded-sm bg-outline-subtle" />
        <div className="h-12 w-full rounded-sm bg-surface-subtle" />
        <div className="h-12 w-full rounded-sm bg-surface-subtle" />
        <div className="h-12 w-full rounded-sm bg-surface-subtle" />
      </div>
    </div>
  );
}
