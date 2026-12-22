import { Tag } from "../../components/index.js";

export function TestPayment({ mode }: { mode: string | null }) {
  return mode === "test" ? (
    <Tag tone="warning">This was a test payment. No real money was taken.</Tag>
  ) : null;
}
