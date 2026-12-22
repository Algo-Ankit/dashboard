import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig(({ mode }) => ({
  base: "/dashboard/",
  plugins: [react(), tailwindcss()],
  define: { __PREVIEW__: JSON.stringify(mode !== "production") },
  server: {
    host: "localhost",
    port: Number(process.env["VITE_PORT"] ?? 5173),
    strictPort: true,
    proxy: {
      "/api/dashboard": `http://127.0.0.1:${process.env["PORT"] ?? "4000"}`,
    },
  },
  build: {
    outDir: "dist/web",
    emptyOutDir: true,
    assetsInlineLimit: 0,
  },
}));
