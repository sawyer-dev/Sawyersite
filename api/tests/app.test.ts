import type { FastifyInstance } from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import type { Db } from '../src/db/pool.js';

const config = loadConfig({
  NODE_ENV: 'test',
  DB_HOST: 'postgres',
  DB_NAME: 'app',
  DB_USER: 'app',
  DB_PASSWORD: 'secret',
  CORS_ORIGINS: 'https://site.example',
});

interface Call {
  text: string;
  params: unknown[] | undefined;
}

function fakeDb(handler: (call: Call) => unknown[] | Error = () => []) {
  const calls: Call[] = [];
  const db: Db = {
    async query<T>(text: string, params?: unknown[]) {
      const call = { text, params };
      calls.push(call);
      const result = handler(call);
      if (result instanceof Error) throw result;
      return { rows: result as T[] };
    },
    async end() {},
  };
  return { db, calls };
}

let app: FastifyInstance | undefined;
async function start(db: Db) {
  app = await buildApp({ config, db });
  return app;
}

afterEach(async () => {
  await app?.close();
  app = undefined;
});

describe('health', () => {
  it('GET /api/health reports ok', async () => {
    const res = await (await start(fakeDb().db)).inject('/api/health');
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ status: 'ok' });
  });

  it('GET /api/db-health reports ok when the query succeeds', async () => {
    const res = await (await start(fakeDb().db)).inject('/api/db-health');
    expect(res.statusCode).toBe(200);
  });

  it('GET /api/db-health hides connection errors', async () => {
    const { db } = fakeDb(() => new Error('connect ECONNREFUSED 10.0.0.5:5432 password=secret'));
    const res = await (await start(db)).inject('/api/db-health');
    expect(res.statusCode).toBe(503);
    expect(res.body).not.toMatch(/ECONNREFUSED|secret|10\.0\.0\.5/);
  });
});

describe('notes', () => {
  const row = { id: '1', body: 'hi', author: null, created_at: new Date('2026-01-01T00:00:00Z') };

  it('GET /api/notes returns mapped rows and passes bound parameters', async () => {
    const { db, calls } = fakeDb(() => [row]);
    const res = await (await start(db)).inject('/api/notes?limit=5&offset=2');
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      notes: [{ id: '1', body: 'hi', author: null, createdAt: '2026-01-01T00:00:00.000Z' }],
      limit: 5,
      offset: 2,
    });
    expect(calls[0]?.params).toEqual([5, 2]);
  });

  it('GET /api/notes rejects an oversized limit', async () => {
    const res = await (await start(fakeDb().db)).inject('/api/notes?limit=1000');
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('validation_error');
  });

  it('POST /api/notes creates a trimmed note', async () => {
    const { db, calls } = fakeDb(() => [row]);
    const res = await (
      await start(db)
    ).inject({
      method: 'POST',
      url: '/api/notes',
      payload: { body: '  hi  ', author: '  ' },
    });
    expect(res.statusCode).toBe(201);
    expect(calls[0]?.params).toEqual(['hi', null]);
  });

  it.each([
    ['empty body', { body: '' }],
    ['missing body', {}],
    ['too long', { body: 'x'.repeat(501) }],
    ['unknown field', { body: 'ok', admin: true }],
    ['wrong type', { body: 42 }],
  ])('POST /api/notes rejects %s', async (_name, payload) => {
    const { db, calls } = fakeDb();
    const res = await (await start(db)).inject({ method: 'POST', url: '/api/notes', payload });
    expect(res.statusCode).toBe(400);
    expect(calls).toHaveLength(0);
  });

  it('POST /api/notes rejects a plain-text body', async () => {
    const res = await (
      await start(fakeDb().db)
    ).inject({
      method: 'POST',
      url: '/api/notes',
      headers: { 'content-type': 'text/plain' },
      payload: 'hello',
    });
    expect(res.statusCode).toBe(400);
  });

  it('returns a generic 500 when the database fails', async () => {
    const { db } = fakeDb(() => new Error('relation "notes" does not exist'));
    const res = await (await start(db)).inject('/api/notes');
    expect(res.statusCode).toBe(500);
    expect(res.json()).toEqual({
      error: { code: 'internal_error', message: 'Internal server error.' },
    });
  });

  it('rate limits note creation', async () => {
    const { db } = fakeDb(() => [row]);
    const server = await start(db);
    const post = () =>
      server.inject({ method: 'POST', url: '/api/notes', payload: { body: 'spam' } });
    for (let i = 0; i < 10; i++) expect((await post()).statusCode).toBe(201);
    expect((await post()).statusCode).toBe(429);
  });
});

describe('cors and unknown routes', () => {
  it('allows only configured origins', async () => {
    const server = await start(fakeDb().db);
    const allowed = await server.inject({
      url: '/api/health',
      headers: { origin: 'https://site.example' },
    });
    const denied = await server.inject({
      url: '/api/health',
      headers: { origin: 'https://evil.example' },
    });
    expect(allowed.headers['access-control-allow-origin']).toBe('https://site.example');
    expect(denied.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('returns a JSON 404', async () => {
    const res = await (await start(fakeDb().db)).inject('/nope');
    expect(res.statusCode).toBe(404);
    expect(res.json().error.code).toBe('not_found');
  });
});
