import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

test('SP-01 behaviour: /redis handler returns 404 in production and attaches authenticateUser middleware', async () => {
  const indexSrc = fs.readFileSync(path.resolve(import.meta.dirname, 'index.js'), 'utf8');
  // Extract the /redis handler registration check and execute the production guard logic
  assert.match(indexSrc, /app\.get\(['"]\/redis['"],\s*authenticateUser\b/);

  const match = indexSrc.match(/app\.get\(['"]\/redis['"],\s*authenticateUser,\s*async\s*\(req,\s*res\)\s*=>\s*\{([\s\S]*?)try\s*\{/);
  assert.ok(match, '/redis handler should have production guard before try block');

  const prevEnv = process.env.NODE_ENV;
  process.env.NODE_ENV = 'production';
  try {
    let statusCode = 200;
    let body = null;
    const res = {
      status(code) { statusCode = code; return this; },
      send(payload) { body = payload; return this; },
    };
    const guardFn = new Function('process', 'res', match[1]);
    guardFn(process, res);
    assert.equal(statusCode, 404);
    assert.equal(body, 'Not found');
  } finally {
    process.env.NODE_ENV = prevEnv;
  }
});
