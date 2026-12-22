import { QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider } from "@tanstack/react-router";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { PREVIEW_PATH } from "../shared/paths.js";
import { router } from "./app/router.js";
import { queryClient } from "./data/client.js";
import "./styles/index.css";

async function loadScreen() {
  if (__PREVIEW__ && window.location.pathname.replace(/\/$/, "") === PREVIEW_PATH) {
    const { PreviewPage } = await import("./preview/PreviewPage.js");
    return <PreviewPage />;
  }
  return (
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  );
}

const container = document.getElementById("root");
if (!container) {
  throw new Error("Missing #root element");
}

const root = createRoot(container);
void loadScreen().then((screen) => {
  root.render(<StrictMode>{screen}</StrictMode>);
});
