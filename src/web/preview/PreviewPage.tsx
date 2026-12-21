import { Card, FabricBackground, ThemeControl } from "../components/index.js";
import { ButtonsSection, DialogSection, FieldsSection, TagsSection } from "./controls.js";
import { CardsSection, StatesSection, TypeSection } from "./surfaces.js";

export function PreviewPage() {
  return (
    <>
      <FabricBackground />
      <main
        data-preview-page
        className="mx-auto flex w-full max-w-6xl flex-col gap-gutter-lg p-gutter-lg md:p-gutter-xl"
      >
        <Card
          as="header"
          className="flex flex-wrap items-center justify-between gap-gutter-lg p-gutter-xl"
        >
          <div className="flex min-w-0 flex-col gap-gutter-xs">
            <h1 className="font-display text-display-md-mobile text-on-surface md:text-display-md">
              Component preview
            </h1>
            <p className="font-body text-body-md text-muted">
              Development and tests only. Every component and state on the fabric.
            </p>
          </div>
          <ThemeControl />
        </Card>
        <div className="grid grid-cols-1 gap-gutter-lg lg:grid-cols-2">
          <ButtonsSection />
          <TagsSection />
          <FieldsSection />
          <DialogSection />
          <CardsSection />
          <TypeSection />
        </div>
        <StatesSection />
      </main>
    </>
  );
}
