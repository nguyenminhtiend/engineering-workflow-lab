import { describe, expect, it } from 'vitest';
import app from '../src/index';

describe('API routes', () => {
  it('returns a JSON welcome message', async () => {
    const response = await app.request('/api/message');

    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toMatch(/application\/json/);
    expect(await response.json()).toEqual({
      message: 'Welcome to Engineering Workflow Lab!',
    });
  });

  it('keeps the health endpoint available', async () => {
    const response = await app.request('/api/health');

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: 'ok' });
  });

  it.each([
    ['/api/missing', 'GET'],
    ['/api/message', 'POST'],
  ])('returns 404 for %s %s', async (path, method) => {
    const response = await app.request(path, { method });

    expect(response.status).toBe(404);
  });
});
