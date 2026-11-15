import { defineConfig } from "cf/config";

export default defineConfig({
  worker: {
    name: "engineering-workflow-lab",
    compatibilityDate: "2026-11-15",
    workersDev: true,
  },
});
