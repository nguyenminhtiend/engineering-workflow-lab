import { Hono } from 'hono';

const app = new Hono();

app.get('/api/health', (context) => context.json({ status: 'ok' }));

app.get('/api/message', (context) =>
  context.json({ message: 'Welcome to Engineering Workflow Lab!' }),
);

export default app;
