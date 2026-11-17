import { bindings, defineConfig } from 'cf/config';

export default defineConfig({
  worker: {
    name: 'engineering-workflow-lab',
    entrypoint: './src/worker.ts',
    compatibilityDate: '2026-11-15',
    workersDev: true,
    assets: {
      notFoundHandling: 'single-page-application',
      runWorkerFirst: ['/api/*'],
    },
    env: {
      API: bindings.worker({ worker: 'engineering-workflow-lab-api' }),
      ASSETS: bindings.assets(),
    },
    observability: {
      enabled: true,
      headSamplingRate: 0.01,
      traces: { enabled: true },
    },
  },
});
