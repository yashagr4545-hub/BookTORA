import { describe, it, expect } from 'vitest';
import { parseEnv } from '../src/config/env.js';

const validEnv = {
  NODE_ENV: 'development',
  PORT: '5000',
  CLIENT_URL: 'http://localhost:5173',
  MONGODB_URI: 'mongodb://127.0.0.1:27017/booktora',
  JWT_ACCESS_SECRET: 'a'.repeat(32),
};

describe('environment validation', () => {
  it('parses a valid configuration and applies approved defaults', () => {
    const env = parseEnv(validEnv);

    expect(env.NODE_ENV).toBe('development');
    expect(env.PORT).toBe(5000);
    expect(env.CLIENT_URL).toBe('http://localhost:5173');
    expect(env.JWT_ACCESS_EXPIRES_IN).toBe('15m');
    expect(env.JWT_REFRESH_EXPIRES_IN).toBe('7d');
    expect(env.COOKIE_SECURE).toBe(false);
    expect(env.COOKIE_SAME_SITE).toBe('lax');
    expect(env.BCRYPT_ROUNDS).toBe(12);
    expect(env.HOLD_EXPIRY_MINUTES).toBe(10);
    expect(env.PLATFORM_FEE_PERCENT).toBe(0);
    expect(env.DEFAULT_CURRENCY).toBe('INR');
    expect(env.STRIPE_SECRET_KEY).toBeUndefined();
    expect(env.STRIPE_WEBHOOK_SECRET).toBeUndefined();
    expect(env.ADMIN_EMAIL).toBeUndefined();
  });

  it('treats empty optional values as undefined and parses typed values', () => {
    const env = parseEnv({
      ...validEnv,
      NODE_ENV: 'production',
      PORT: '8080',
      COOKIE_SECURE: 'true',
      DEFAULT_CURRENCY: ' usd ',
      STRIPE_SECRET_KEY: '',
      STRIPE_WEBHOOK_SECRET: '',
      ADMIN_EMAIL: '',
      ADMIN_PASSWORD: '',
      PLATFORM_FEE_PERCENT: '2.5',
    });

    expect(env.PORT).toBe(8080);
    expect(env.COOKIE_SECURE).toBe(true);
    expect(env.DEFAULT_CURRENCY).toBe('USD');
    expect(env.PLATFORM_FEE_PERCENT).toBe(2.5);
    expect(env.STRIPE_SECRET_KEY).toBeUndefined();
    expect(env.ADMIN_EMAIL).toBeUndefined();
    expect(env.ADMIN_PASSWORD).toBeUndefined();
  });

  it('accepts an admin email and password when both are valid', () => {
    const env = parseEnv({
      ...validEnv,
      ADMIN_EMAIL: 'admin@booktora.test',
      ADMIN_PASSWORD: 'Adm1nPass!',
    });
    expect(env.ADMIN_EMAIL).toBe('admin@booktora.test');
    expect(env.ADMIN_PASSWORD).toBe('Adm1nPass!');
  });

  it('fails when MONGODB_URI is missing', () => {
    expect(() => parseEnv({ ...validEnv, MONGODB_URI: '' })).toThrow(/Invalid environment configuration/);
    expect(() => parseEnv({ ...validEnv, MONGODB_URI: '' })).toThrow(/MONGODB_URI/);
  });

  it('fails when MONGODB_URI does not use a MongoDB scheme', () => {
    expect(() => parseEnv({ ...validEnv, MONGODB_URI: 'http://localhost:27017/booktora' })).toThrow(
      /MONGODB_URI/
    );
  });

  it('fails when JWT_ACCESS_SECRET is missing or too short', () => {
    expect(() => parseEnv({ ...validEnv, JWT_ACCESS_SECRET: '' })).toThrow(/JWT_ACCESS_SECRET/);
    expect(() => parseEnv({ ...validEnv, JWT_ACCESS_SECRET: 'short' })).toThrow(/JWT_ACCESS_SECRET/);
  });

  it('fails on an invalid NODE_ENV', () => {
    expect(() => parseEnv({ ...validEnv, NODE_ENV: 'staging' })).toThrow(/NODE_ENV/);
  });

  it('fails on an out-of-range PORT', () => {
    expect(() => parseEnv({ ...validEnv, PORT: '0' })).toThrow(/PORT/);
    expect(() => parseEnv({ ...validEnv, PORT: '70000' })).toThrow(/PORT/);
    expect(() => parseEnv({ ...validEnv, PORT: 'abc' })).toThrow(/PORT/);
  });

  it('fails on an invalid CLIENT_URL', () => {
    expect(() => parseEnv({ ...validEnv, CLIENT_URL: 'not-a-url' })).toThrow(/CLIENT_URL/);
  });

  it('fails on an invalid DEFAULT_CURRENCY', () => {
    expect(() => parseEnv({ ...validEnv, DEFAULT_CURRENCY: 'rupees' })).toThrow(/DEFAULT_CURRENCY/);
  });

  it('fails on an invalid expiry value', () => {
    expect(() => parseEnv({ ...validEnv, JWT_ACCESS_EXPIRES_IN: 'forever' })).toThrow(
      /JWT_ACCESS_EXPIRES_IN/
    );
  });

  it('fails on an invalid admin email or short admin password', () => {
    expect(() => parseEnv({ ...validEnv, ADMIN_EMAIL: 'not-an-email' })).toThrow(/ADMIN_EMAIL/);
    expect(() => parseEnv({ ...validEnv, ADMIN_PASSWORD: 'short' })).toThrow(/ADMIN_PASSWORD/);
  });

  it('accepts COOKIE_SAME_SITE values and rejects unknown ones', () => {
    expect(parseEnv({ ...validEnv, COOKIE_SAME_SITE: 'none' }).COOKIE_SAME_SITE).toBe('none');
    expect(parseEnv({ ...validEnv, COOKIE_SAME_SITE: 'Lax' }).COOKIE_SAME_SITE).toBe('lax');
    expect(parseEnv({ ...validEnv, LOG_LEVEL: 'warn' }).LOG_LEVEL).toBe('warn');
    expect(() => parseEnv({ ...validEnv, COOKIE_SAME_SITE: 'sometimes' })).toThrow(
      /COOKIE_SAME_SITE/
    );
  });
});
