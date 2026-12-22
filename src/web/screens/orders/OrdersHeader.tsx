import { Link } from "@tanstack/react-router";
import { useState, type ChangeEvent, type SyntheticEvent } from "react";
import { countBadge } from "../../../shared/count.js";
import { ordersHeading, searchProblem } from "../../../shared/order-text.js";
import { Card, cx } from "../../components/index.js";
import { useOrdersSummary, type OrderTab } from "../../data/orders.js";

const tabs: { tab: OrderTab; label: string }[] = [
  { tab: "to_pack", label: "To pack" },
  { tab: "shipped", label: "Shipped" },
  { tab: "delivered", label: "Delivered" },
  { tab: "refunds", label: "Refunds" },
  { tab: "cancelled", label: "Cancelled" },
  { tab: "all", label: "All" },
];

function Search({ onSearch }: { onSearch: (query: string) => void }) {
  const [problem, setProblem] = useState<string | null>(null);

  const submit = (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    const value = new FormData(event.currentTarget).get("query");
    const text = typeof value === "string" ? value.trim() : "";
    const found = searchProblem(text);
    setProblem(found);
    if (!found) onSearch(text);
  };
  const clear = (event: ChangeEvent<HTMLInputElement>) => {
    if (event.target.value !== "") return;
    setProblem(null);
    onSearch("");
  };

  return (
    <form role="search" className="flex w-full flex-col gap-gutter-xs sm:w-64" onSubmit={submit}>
      <input
        type="search"
        name="query"
        aria-label="Search by order number or full phone number"
        placeholder="Order # or phone"
        maxLength={32}
        className="min-h-11 w-full rounded-md border border-outline bg-surface px-gutter-md text-body-md text-on-surface placeholder:text-muted"
        onChange={clear}
      />
      {problem ? (
        <p role="alert" className="text-label-md text-danger">
          {problem}
        </p>
      ) : null}
    </form>
  );
}

interface Props {
  identity: string;
  tab: OrderTab;
  onSearch: (query: string) => void;
}

export function OrdersHeader({ identity, tab, onSearch }: Props) {
  const summary = useOrdersSummary(identity, true).data;
  const refunds = countBadge(summary?.refunds ?? 0);
  return (
    <Card
      as="header"
      className="flex flex-col gap-gutter-md px-gutter-lg py-gutter-lg md:px-gutter-xl"
    >
      <div className="flex flex-wrap items-center justify-between gap-gutter-lg">
        <div className="flex min-w-0 flex-col gap-gutter-xs">
          <h1 className="text-display-lg-mobile text-on-surface tabular-nums md:text-display-lg">
            {summary ? ordersHeading(summary.to_pack, summary.late) : "Orders"}
          </h1>
          <p className="text-body-md text-muted">All orders prepaid · No cash on delivery</p>
        </div>
        <Search onSearch={onSearch} />
      </div>
      <nav
        aria-label="Order status"
        className="flex flex-wrap gap-gutter-xs border-t border-outline-subtle pt-gutter-sm"
      >
        {tabs.map((item) => (
          <Link
            key={item.tab}
            to="/orders"
            search={{ tab: item.tab }}
            aria-current={tab === item.tab ? "page" : undefined}
            className={cx(
              "rounded-md border px-gutter-md py-gutter-sm text-label-md",
              tab === item.tab
                ? "border-primary bg-primary text-on-primary"
                : "border-outline text-on-surface hover:bg-surface-subtle",
            )}
          >
            {item.label}
            {item.tab === "refunds" && refunds ? (
              <span className="ml-gutter-xs tabular-nums">{refunds}</span>
            ) : null}
          </Link>
        ))}
      </nav>
    </Card>
  );
}
