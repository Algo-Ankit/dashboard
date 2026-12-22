import type { ReactNode } from "react";
import { Card, FabricBackground } from "../components/index.js";

export function CentredCard({ children }: { children: ReactNode }) {
  return (
    <>
      <FabricBackground />
      <main className="flex min-h-dvh w-full items-center justify-center p-gutter-lg">
        <Card as="section" className="flex w-full max-w-md flex-col gap-gutter-lg p-gutter-xl">
          {children}
        </Card>
      </main>
    </>
  );
}
