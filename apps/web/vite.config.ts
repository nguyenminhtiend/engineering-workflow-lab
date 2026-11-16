import { cloudflare } from "@cloudflare/vite-plugin";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import apiConfig from "../api/cloudflare.config.ts";

export default defineConfig({
  plugins: [
    react(),
    cloudflare({
      auxiliaryWorkers: [
        {
          config: {
            ...apiConfig.worker,
            entrypoint: "../api/src/index.ts",
          },
          devOnly: true,
        },
      ],
    }),
  ],
});
