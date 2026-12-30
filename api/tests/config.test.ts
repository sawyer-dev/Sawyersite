import { describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config.js';

const base = {
  DB_HOST: 'postgres',
  DB_NAME: 'app',
  DB_USER: 'app',
  DB_PASSWORD: 'secret',
};

describe('loadConfig', () => {
  it('applies defaults', () => {
    const config = loadConfig(base);
    expect(config.host).toBe('0.0.0.0');
    expect(config.port).toBe(3000);
    expect(config.db.port).toBe(5432);
    expect(config.corsOrigins).toEqual([]);
    expect(config.trustProxy).toBe(false);
  });

  it('parses origins and booleans', () => {
    const config = loadConfig({
      ...base,
      CORS_ORIGINS: 'https://a.example/, https://b.example',
      TRUST_PROXY: 'true',
    });
    expect(config.corsOrigins).toEqual(['https://a.example', 'https://b.example']);
    expect(config.trustProxy).toBe(true);
  });

  it('reports missing variables without echoing values', () => {
    expect(() => loadConfig({ DB_PASSWORD: 'secret' })).toThrow(/DB_HOST/);
    expect(() => loadConfig({ DB_PASSWORD: 'secret' })).not.toThrow(/secret/);
  });

  it('rejects invalid ports', () => {
    expect(() => loadConfig({ ...base, API_PORT: '70000' })).toThrow(/API_PORT/);
  });
});
