import { Field } from "../../components/index.js";
import type { OrderDetail } from "../../data/orders.js";
import type { Entered } from "./steps.js";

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

interface Props {
  current: OrderDetail["tracking"];
  entered: Entered | undefined;
}

function saved(current: OrderDetail["tracking"]): Entered {
  return {
    courier: current?.courier_partner ?? "",
    number: current?.awb_number ?? "",
    link: current?.tracking_url ?? "",
  };
}

export function TrackingFields({ current, entered }: Props) {
  const values = entered ?? saved(current);
  return (
    <>
      <Field
        label="Courier"
        name="courier"
        list="couriers"
        autoComplete="off"
        maxLength={100}
        defaultValue={values.courier}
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
        defaultValue={values.number}
        required
      />
      <Field
        label="Tracking link (optional)"
        name="link"
        inputMode="url"
        autoComplete="off"
        maxLength={500}
        hint="A link starting with https://"
        defaultValue={values.link}
      />
    </>
  );
}
