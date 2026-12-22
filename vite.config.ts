import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig(({ mode }) => ({
  base: "/dashboard/",
  plugins: [react(), tailwindcss()],
  define: { __PREVIEW__: JSON.stringify(mode !== "production") },
  build: {
    outDir: "dist/web",
    emptyOutDir: true,
    assetsInlineLimit: 0,
  },
}));
