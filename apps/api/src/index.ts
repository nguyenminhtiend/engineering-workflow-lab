import { Hono } from 'hono';
import lists from './lists.ts';

const app = new Hono<{ Bindings: Env }>();

app.get('/api/health', (context) => context.json({ status: 'ok' }));

app.get('/api/message', (context) =>
  context.json({ message: 'Welcome to Engineering Workflow Lab!' }),
);

app.route('/api/lists', lists);

export default app;
