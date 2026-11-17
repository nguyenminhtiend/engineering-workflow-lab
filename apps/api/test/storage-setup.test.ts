import { describe, expect, it, vi } from 'vitest';
import config from '../cloudflare.config';
import { prepareStorage } from '../scripts/prepare-storage';

const name = config.worker.env.TODOS.name;
const existing = { name, uuid: '11111111-2222-4333-8444-555555555555' };

describe('D1 deployment preparation', () => {
  it('reuses the named database and migrates its ID before building', () => {
    const run = vi
      .fn()
      .mockReturnValueOnce(JSON.stringify([existing]))
      .mockReturnValueOnce('[]');
    expect(prepareStorage(run)).toBe(existing.uuid);
    expect(run.mock.calls).toEqual([
      [['d1', 'list', '--name', name, '--per-page', '100']],
      [['d1', 'migrations', 'apply', existing.uuid, '--dir', 'migrations']],
    ]);
  });
  it('creates a missing database and then applies migrations', () => {
    const run = vi
      .fn()
      .mockReturnValueOnce('[]')
      .mockReturnValueOnce(JSON.stringify(existing))
      .mockReturnValueOnce('[]');
    expect(prepareStorage(run)).toBe(existing.uuid);
    expect(run.mock.calls[1]).toEqual([['d1', 'create', '--name', name]]);
    expect(run.mock.calls[2]).toEqual([
      ['d1', 'migrations', 'apply', existing.uuid, '--dir', 'migrations'],
    ]);
  });
  it.each([
    '{}',
    'null',
    '[{}]',
    JSON.stringify([{ ...existing, uuid: 'bad\nID' }]),
    JSON.stringify([existing, existing]),
  ])('fails closed on unexpected CLI output %s', (output) => {
    const run = vi.fn().mockReturnValueOnce(output);
    expect(() => prepareStorage(run)).toThrow();
    expect(run).toHaveBeenCalledTimes(1);
  });
  it('does not reuse a partial name match', () => {
    const run = vi
      .fn()
      .mockReturnValueOnce(JSON.stringify([{ ...existing, name: `${name}-other` }]))
      .mockReturnValueOnce(JSON.stringify(existing))
      .mockReturnValueOnce('[]');
    expect(prepareStorage(run)).toBe(existing.uuid);
    expect(run.mock.calls[1]).toEqual([['d1', 'create', '--name', name]]);
  });
  it('stops when a migration fails', () => {
    const run = vi
      .fn()
      .mockReturnValueOnce(JSON.stringify([existing]))
      .mockImplementationOnce(() => {
        throw new Error('Migration failed');
      });
    expect(() => prepareStorage(run)).toThrow('Migration failed');
  });
  it.each(['[{"status":"❌"}]', '{}', 'null'])(
    'stops on an unsuccessful migration result %s',
    (output) => {
      const run = vi
        .fn()
        .mockReturnValueOnce(JSON.stringify([existing]))
        .mockReturnValueOnce(output);
      expect(() => prepareStorage(run)).toThrow('D1 migrations did not complete successfully.');
    },
  );
});
