import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const CONFIG_URL = new URL('../src/config.ts', import.meta.url).href;

// Loads src/config.ts in a fresh Node process, so every case starts from a clean environment.
// The process runs in a temporary folder, so it cannot pick up a developer's own backend/.env.
// Pass `dotenv` to put a .env file in that folder.
function loadConfig(env, dotenv) {
  const cwd = mkdtempSync(join(tmpdir(), 'clinicslot-config-'));
  if (dotenv !== undefined) writeFileSync(join(cwd, '.env'), dotenv);
  try {
    const script = `const { default: config } = await import(${JSON.stringify(CONFIG_URL)}); console.log(JSON.stringify(config));`;
    const stdout = execFileSync(process.execPath, ['--no-warnings', '--input-type=module', '-e', script], {
      cwd,
      env: { PATH: process.env.PATH, ...env },
      stdio: ['ignore', 'pipe', 'pipe'],
      encoding: 'utf8',
    });
    return { exitCode: 0, config: JSON.parse(stdout), stderr: '' };
  } catch (err) {
    return { exitCode: err.status, config: null, stderr: String(err.stderr) };
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}

describe('startup environment', () => {
  test('refuses to start without JWT_SECRET', () => {
    const result = loadConfig({ NODE_ENV: 'development' });
    expect(result.exitCode).not.toBe(0);
    expect(result.stderr).toContain('JWT_SECRET');
  });

  test('starts under NODE_ENV=test without JWT_SECRET', () => {
    expect(loadConfig({ NODE_ENV: 'test' }).exitCode).toBe(0);
  });

  test('starts in development with the .env.example value', () => {
    expect(loadConfig({ NODE_ENV: 'development', JWT_SECRET: 'change-me' }).exitCode).toBe(0);
  });

  test('refuses the .env.example placeholder in production', () => {
    const result = loadConfig({ NODE_ENV: 'production', JWT_SECRET: 'change-me' });
    expect(result.exitCode).not.toBe(0);
    expect(result.stderr).toContain('JWT_SECRET');
  });

  test('starts in production with a real secret', () => {
    const secret = 'a-long-random-production-secret-value';
    expect(loadConfig({ NODE_ENV: 'production', JWT_SECRET: secret }).exitCode).toBe(0);
  });
});

describe('.env file', () => {
  test('reads values from a .env file in the working directory', () => {
    const result = loadConfig({ NODE_ENV: 'development' }, 'PORT=4999\nJWT_SECRET=from-the-file\n');
    expect(result.exitCode).toBe(0);
    expect(result.config.port).toBe(4999);
    expect(result.config.jwtSecret).toBe('from-the-file');
  });

  test('lets the real environment win over the .env file', () => {
    const result = loadConfig({ NODE_ENV: 'development', PORT: '4001' }, 'PORT=4999\nJWT_SECRET=from-the-file\n');
    expect(result.exitCode).toBe(0);
    expect(result.config.port).toBe(4001);
  });

  test('starts when there is no .env file', () => {
    const result = loadConfig({ NODE_ENV: 'test' });
    expect(result.exitCode).toBe(0);
    expect(result.config.port).toBe(4000);
  });

  // The clinic's zone is fixed at Asia/Kolkata (D-020); CLINIC_TZ stays in .env.example, but another value is refused.
  test('refuses a CLINIC_TZ other than Asia/Kolkata', () => {
    const result = loadConfig({ NODE_ENV: 'test', CLINIC_TZ: 'Europe/London' });
    expect(result.exitCode).not.toBe(0);
    expect(result.stderr).toContain('CLINIC_TZ');
  });

  test('starts with CLINIC_TZ=Asia/Kolkata, or without it, and the clinic zone is Asia/Kolkata', () => {
    expect(loadConfig({ NODE_ENV: 'test', CLINIC_TZ: 'Asia/Kolkata' }).config.clinicTz).toBe('Asia/Kolkata');
    expect(loadConfig({ NODE_ENV: 'test' }).config.clinicTz).toBe('Asia/Kolkata');
  });
});
