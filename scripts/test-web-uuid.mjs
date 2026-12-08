import assert from 'node:assert/strict';
import { createUuid } from '../apps/web/src/lib/uuid.ts';
const original = Object.getOwnPropertyDescriptor(globalThis, 'crypto');
const crypto = globalThis.crypto;
const pattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
assert.match(createUuid(), pattern);
try {
  // Reproduce an HTTP LAN browser with no randomUUID API.
  Object.defineProperty(globalThis, 'crypto', { configurable: true, value: {
    getRandomValues: crypto.getRandomValues.bind(crypto),
  } });
  const ids = Array.from({length:1000}, () => createUuid());
  ids.forEach(id => assert.match(id, pattern));
  assert.equal(new Set(ids).size, ids.length);
  Object.defineProperty(globalThis, 'crypto', { configurable: true, value: {
    getRandomValues: bytes => bytes.fill(255),
  } });
  assert.equal(createUuid(), 'ffffffff-ffff-4fff-bfff-ffffffffffff');
} finally {
  Object.defineProperty(globalThis, 'crypto', original);
}
console.log('PASS native UUID and HTTP fallback: format, version/variant bits, distinct request IDs');
