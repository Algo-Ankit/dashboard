import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { PREVIEW_PATH } from "../shared/paths.js";
import { FabricBackground } from "./components/index.js";
import "./styles/index.css";

function HomePlaceholder() {
  return (
    <>
      <FabricBackground />
      <main className="p-page-padding">
        <h1 className="font-display text-display-md-mobile text-on-surface">PersAI Dashboard</h1>
      </main>
    </>
  );
}

async function loadScreen() {
  if (__PREVIEW__ && window.location.pathname.replace(/\/$/, "") === PREVIEW_PATH) {
    const { PreviewPage } = await import("./preview/PreviewPage.js");
    return <PreviewPage />;
  }
  return <HomePlaceholder />;
}

const container = document.getElementById("root");
if (!container) {
  throw new Error("Missing #root element");
}

const root = createRoot(container);
void loadScreen().then((screen) => {
  root.render(<StrictMode>{screen}</StrictMode>);
});
