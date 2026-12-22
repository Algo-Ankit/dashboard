import { Field } from "../../components/index.js";
import type { OrderDetail } from "../../data/orders.js";

const couriers = [
  "Delhivery",
  "BlueDart",
  "DTDC",
  "India Post",
  "Xpressbees",
  "Ecom Express",
  "Ekart",
  "Shadowfax",
];

export function TrackingFields({ current }: { current: OrderDetail["tracking"] }) {
  return (
    <>
      <Field
        label="Courier"
        name="courier"
        list="couriers"
        autoComplete="off"
        maxLength={100}
        defaultValue={current?.courier_partner}
        required
      />
      <datalist id="couriers">
        {couriers.map((courier) => (
          <option key={courier} value={courier} />
        ))}
      </datalist>
      <Field
        label="Tracking number"
        name="number"
        autoComplete="off"
        maxLength={64}
        defaultValue={current?.awb_number}
        required
      />
      <Field
        label="Tracking link (optional)"
        name="link"
        inputMode="url"
        autoComplete="off"
        maxLength={500}
        hint="A link starting with https://"
        defaultValue={current?.tracking_url ?? ""}
      />
    </>
  );
}
