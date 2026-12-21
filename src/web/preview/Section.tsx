import type { ReactNode } from "react";
import { Card } from "../components/index.js";

export interface SectionProps {
  title: string;
  children: ReactNode;
}

export function Section({ title, children }: SectionProps) {
  return (
    <Card as="section" className="flex flex-col gap-gutter-lg p-gutter-xl">
      <h2 className="font-headline text-headline-md text-on-surface">{title}</h2>
      {children}
    </Card>
  );
}
