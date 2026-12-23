import { describe, it, expect } from 'vitest';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const serverRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const serverEntry = path.join(serverRoot, 'src', 'server.js');

function runServer(envOverrides) {
  return spawnSync(process.execPath, [serverEntry], {
    cwd: serverRoot,
    env: { ...process.env, ...envOverrides },
    encoding: 'utf8',
    timeout: 20_000,
  });
}

describe('server startup (entry point)', () => {
  it('exits with code 1 and a clear message on invalid environment configuration', () => {
    const result = runServer({
      NODE_ENV: 'development',
      MONGODB_URI: 'mongodb://127.0.0.1:27017/booktora',
      JWT_ACCESS_SECRET: 'too-short',
    });

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('Invalid environment configuration');
    expect(result.stderr).toContain('JWT_ACCESS_SECRET');
    expect(result.stdout).not.toContain('listening');
  });

  it('exits with code 1 when MONGODB_URI is missing', () => {
    const result = runServer({
      NODE_ENV: 'development',
      MONGODB_URI: '',
      JWT_ACCESS_SECRET: 'x'.repeat(40),
    });

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('Invalid environment configuration');
    expect(result.stderr).toContain('MONGODB_URI');
    expect(result.stdout).not.toContain('listening');
  });

  it('does not start listening when the database connection fails', () => {
    const result = runServer({
      NODE_ENV: 'development',
      PORT: '5099',
      MONGODB_URI: 'mongodb://127.0.0.1:1/booktora_unreachable',
      JWT_ACCESS_SECRET: 'x'.repeat(40),
    });

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('Failed to start server');
    expect(result.stdout).not.toContain('listening');
  });
});
