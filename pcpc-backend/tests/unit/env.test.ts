import { describe, expect, it } from 'vitest';
import { parseEnv } from '../../src/config/env.js';

const validEnv = {
  NODE_ENV: 'test', PORT: '5000', DATABASE_URL: 'postgresql://user:pass@localhost:5432/db',
  CORS_ORIGINS: 'http://localhost:3000, https://example.com', LOG_LEVEL: 'silent', COOKIE_SECURE: 'false',
};

describe('environment validation', () => {
  it('parses valid values and freezes the result', () => {
    const result = parseEnv(validEnv);
    expect(result.PORT).toBe(5000);
    expect(result.COOKIE_SECURE).toBe(false);
    expect(result.CORS_ORIGINS).toEqual(['http://localhost:3000', 'https://example.com']);
    expect(Object.isFrozen(result)).toBe(true);
  });
  it('lists invalid environment variables', () => {
    expect(() => parseEnv({ NODE_ENV: 'invalid', DATABASE_URL: 'not-a-url', PORT: 'abc' })).toThrow(/NODE_ENV/);
    expect(() => parseEnv({ NODE_ENV: 'invalid', DATABASE_URL: 'not-a-url', PORT: 'abc' })).toThrow(/DATABASE_URL/);
  });
});
