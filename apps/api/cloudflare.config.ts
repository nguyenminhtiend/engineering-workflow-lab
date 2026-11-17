import { bindings, defineConfig } from 'cf/config';

export default defineConfig({
  worker: {
    name: 'engineering-workflow-lab-api',
    entrypoint: './src/index.ts',
    compatibilityDate: '2026-11-16',
    workersDev: true,
    env: {
      TODOS: bindings.d1({
        name: 'engineering-workflow-lab-todos',
        // Local development ID; CI replaces it with the provisioned database UUID.
        id: process.env.TODO_DATABASE_ID ?? '00000000-0000-4000-8000-000000000016',
      }),
    },
    observability: {
      enabled: true,
      headSamplingRate: 0.01,
      traces: { enabled: true },
    },
  },
});
