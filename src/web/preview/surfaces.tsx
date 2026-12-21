import { useState } from "react";
import { Button, Card, EmptyState, ErrorState, LoadingState } from "../components/index.js";
import { Section } from "./Section.js";

const longWord =
  "Pneumonoultramicroscopicsilicovolcanoconiosis-HandBlockPrintedCottonKurta-ExtraLongSKU1234567890";

export function CardsSection() {
  return (
    <Section title="Cards">
      <p className="font-body text-body-md text-muted">
        A card on a card is flattened to a solid surface.
      </p>
      <Card className="flex flex-col gap-gutter-sm p-gutter-lg" data-testid="nested-card">
        <h3 className="font-title text-title-md text-on-surface">Nested card</h3>
        <p data-testid="long-word" className="font-body text-body-md text-on-surface">
          {longWord}
        </p>
      </Card>
    </Section>
  );
}

export function TypeSection() {
  return (
    <Section title="Type and rupees">
      <p className="font-display text-display-md-mobile text-on-surface">₹1,24,500</p>
      <p className="font-body text-body-md text-on-surface">
        Order amount ₹30,400 of orders waiting, 2 are late.
      </p>
      <p className="font-body text-body-sm text-muted">Smallest text is 13px.</p>
    </Section>
  );
}

export function StatesSection() {
  const [retrying, setRetrying] = useState(false);
  return (
    <div className="grid grid-cols-1 gap-gutter-lg lg:grid-cols-3">
      <Card as="section" aria-labelledby="state-loading-title">
        <h2
          id="state-loading-title"
          className="px-gutter-xl pt-gutter-xl font-headline text-headline-md text-on-surface"
        >
          Loading state
        </h2>
        <LoadingState label="Loading orders" />
      </Card>
      <Card as="section" aria-labelledby="state-empty-title">
        <h2
          id="state-empty-title"
          className="px-gutter-xl pt-gutter-xl font-headline text-headline-md text-on-surface"
        >
          Empty state
        </h2>
        <EmptyState
          title="No orders yet"
          description="New prepaid orders will appear here as soon as customers pay."
          action={<Button variant="secondary">Add a product</Button>}
        />
      </Card>
      <Card as="section" aria-labelledby="state-error-title">
        <h2
          id="state-error-title"
          className="px-gutter-xl pt-gutter-xl font-headline text-headline-md text-on-surface"
        >
          Error state
        </h2>
        <ErrorState
          title="Could not load orders"
          description="Check your connection and try again."
          retrying={retrying}
          onRetry={() => {
            setRetrying(true);
            window.setTimeout(() => {
              setRetrying(false);
            }, 600);
          }}
        />
      </Card>
    </div>
  );
}
