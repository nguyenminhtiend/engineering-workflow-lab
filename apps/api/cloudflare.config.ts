import { defineConfig } from "cf/config";

export default defineConfig({
  worker: {
    name: "engineering-workflow-lab-api",
    entrypoint: "./src/index.ts",
    compatibilityDate: "2026-11-16",
    workersDev: true,
    observability: {
      enabled: true,
      headSamplingRate: 0.01,
      traces: { enabled: true },
    },
  },
});
