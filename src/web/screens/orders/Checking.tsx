import { Button } from "../../components/index.js";
import type { WriteState } from "./writeStore.js";

interface Props {
  state: WriteState;
  what: "order" | "payment";
  onCheck: () => void;
}

export function Checking({ state, what, onCheck }: Props) {
  return (
    <>
      <p role="status" className="text-body-md">
        {state === "checking"
          ? `Checking what happened to the ${what}`
          : `We could not check the ${what}. Check your connection, then check again.`}
      </p>
      {state === "unchecked" ? (
        <div>
          <Button onClick={onCheck}>Check again</Button>
        </div>
      ) : null}
    </>
  );
}
