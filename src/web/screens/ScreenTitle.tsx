import { Card } from "../components/index.js";

export function ScreenTitle({ title }: { title: string }) {
  return (
    <Card as="header" className="px-gutter-xl py-gutter-lg">
      <h1 className="text-display-lg-mobile text-on-surface md:text-display-md">{title}</h1>
    </Card>
  );
}
