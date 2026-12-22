export default {
  forbidden: [
    {
      name: "web-never-imports-server",
      severity: "error",
      comment: "The browser code must not import server code.",
      from: { path: "^src/web" },
      to: { path: "^src/server" },
    },
    {
      name: "server-never-imports-web",
      severity: "error",
      comment: "The server must not import browser code.",
      from: { path: "^src/server" },
      to: { path: "^src/web" },
    },
    {
      name: "shared-imports-neither",
      severity: "error",
      comment: "Shared code must not import web or server code.",
      from: { path: "^src/shared" },
      to: { path: "^src/(web|server)" },
    },
    {
      name: "no-circular",
      severity: "error",
      from: {},
      to: { circular: true },
    },
  ],
  options: {
    tsConfig: { fileName: "tsconfig.json" },
    tsPreCompilationDeps: true,
    doNotFollow: { path: "node_modules" },
    enhancedResolveOptions: {
      exportsFields: ["exports"],
      conditionNames: ["import", "require", "node", "default"],
    },
  },
};
