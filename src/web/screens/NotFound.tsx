import { Card, EmptyState } from "../components/index.js";

export function NotFound() {
  return (
    <Card>
      <EmptyState title="Not found" description="There is nothing at this address." />
    </Card>
  );
}
