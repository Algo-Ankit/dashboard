import { useState } from "react";
import { Button, Dialog, Field, Tag, useDialog } from "../components/index.js";
import { Section } from "./Section.js";

export function ButtonsSection() {
  return (
    <Section title="Buttons">
      <div className="flex flex-wrap gap-gutter-md">
        <Button variant="primary">Start packing</Button>
        <Button variant="secondary">Review order</Button>
        <Button variant="quiet">Not now</Button>
      </div>
      <div className="flex flex-wrap gap-gutter-md">
        <Button variant="primary" pending pendingLabel="Booking">
          Book shipment
        </Button>
        <Button variant="secondary" pending pendingLabel="Saving">
          Save
        </Button>
        <Button variant="secondary" disabled>
          Disabled
        </Button>
        <Button variant="primary" disabled>
          Disabled main
        </Button>
      </div>
    </Section>
  );
}

export function TagsSection() {
  return (
    <Section title="Tags">
      <div className="flex flex-wrap gap-gutter-md">
        <Tag>Draft</Tag>
        <Tag tone="success">Delivered</Tag>
        <Tag tone="warning">Ready to pack in 12 min</Tag>
        <Tag tone="danger">Late, waiting 29h 15m</Tag>
      </div>
    </Section>
  );
}

export function FieldsSection() {
  const [value, setValue] = useState("");
  const tooShort = value.length > 0 && value.length < 3;
  return (
    <Section title="Fields">
      <Field label="Product title" hint="Shown to shoppers." placeholder="Linen Camp Shirt" />
      <Field
        label="SKU"
        required
        value={value}
        onChange={(event) => {
          setValue(event.target.value);
        }}
        error={tooShort ? "Use at least 3 characters." : undefined}
        hint="Type two letters to see the error."
      />
      <Field label="Phone" error="Enter a 10 digit number." defaultValue="98765" />
    </Section>
  );
}

export function DialogSection() {
  const dialog = useDialog();
  return (
    <Section title="Dialog">
      <div>
        <Button variant="secondary" onClick={dialog.open}>
          Open dialog
        </Button>
      </div>
      <Dialog
        control={dialog}
        title="Confirm: book and print labels"
        actions={
          <>
            <Button variant="quiet" onClick={dialog.close} autoFocus>
              Cancel
            </Button>
            <Button variant="primary" onClick={dialog.close}>
              Confirm
            </Button>
          </>
        }
      >
        Books 7 pickups and prints 7 labels. Nothing runs until you confirm.
      </Dialog>
    </Section>
  );
}
