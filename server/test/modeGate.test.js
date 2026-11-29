// The two routes that can reach a gateway (POST /api/mode real, POST /api/gateway-check) are gated by the run mode. The served app is Mock only:
// both answer 409 mock_mode before any settings are read, any netguard origin is opened or any socket is tried, even when AAT_* settings exist.
// In the real mode (only a test starts it: startHttpServer({ source: 'real' })) they work as before, against a stub gateway on loopback.
import assert from 'node:assert/strict';
import http from 'node:http';
import { test } from 'node:test';
import { installNetguard, setAllowedOrigins } from '../src/netguard.js';
import { startHttpServer } from '../src/app.js';
import { mkRuntime, request } from './helpers.js';

const KEY = 'test-agent-key-not-a-secret';

async function withSettings(url, fn) {
  const saved = {};
  for (const k of Object.keys(process.env)) if (k.startsWith('AAT_GW_') || k === 'STANDALONE_ENV') { saved[k] = process.env[k]; delete process.env[k]; }
  Object.assign(process.env, { STANDALONE_ENV: '/nonexistent/aat-gate.env', AAT_GW_URL: url, AAT_GW_APPS: 'lab-banking-limited', AAT_GW_KEY_LAB_AGENT: KEY });
  try { return await fn(); } finally {
    for (const k of Object.keys(process.env)) if (k.startsWith('AAT_GW_') || k === 'STANDALONE_ENV') delete process.env[k];
    Object.assign(process.env, saved);
  }
}

async function stubGateway() {
  const hits = [];
  const srv = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      hits.push(`${req.method} ${req.url}`);
      if (req.method !== 'POST') return res.writeHead(200).end();
      const m = JSON.parse(body || '{}');
      const reply = (result, error) => res.writeHead(200, { 'content-type': 'application/json', 'mcp-session-id': 's1' }).end(JSON.stringify({ jsonrpc: '2.0', id: m.id, ...(error ? { error } : { result }) }));
      if (m.method === 'initialize') return reply({ protocolVersion: '2025-06-18', serverInfo: { name: 'stub-gateway', version: '0' }, capabilities: {} });
      if (m.id === undefined) return res.writeHead(202).end();
      if (m.method === 'tools/list') return reply({ tools: [{ name: 'whoami', description: 'who am i' }] });
      return reply(undefined, { code: -32001, message: 'refused by policy: no grant for this tool' });
    });
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  return { hits, url: `http://127.0.0.1:${srv.address().port}`, close: () => new Promise((r) => { srv.closeAllConnections?.(); srv.close(r); }) };
}

async function withServer(opts, fn) {
  const srv = await startHttpServer({ port: 0, host: '127.0.0.1', runtime: mkRuntime(), webDist: null, ...opts });
  try { await fn({ get: (p) => request(srv.port, 'GET', p), post: (p, body) => request(srv.port, 'POST', p, { body }) }); } finally { await srv.close(); }
}

test('Mock with gateway settings present: /api/mode real and /api/gateway-check answer 409 mock_mode, the real netguard stays shut and records no attempt', async () => {
  const guard = installNetguard();
  try {
    await withSettings('https://gateway.example', () => withServer({}, async ({ get, post }) => {
      for (const [path, body] of [['/api/mode', { source: 'real' }], ['/api/gateway-check', {}], ['/api/gateway-check', { app: 'lab-banking-limited', caller: 'lab_agent' }]]) {
        const r = await post(path, body);
        assert.equal(r.status, 409, path);
        assert.equal(r.json.error, 'mock_mode', path);
        assert.equal(r.json.source, 'mock'); assert.equal(r.json.realAvailable, false);
      }
      assert.equal((await post('/api/mode', { source: 'mock' })).status, 200);
      const info = (await get('/api/info')).json;
      assert.equal(info.source, 'mock'); assert.equal(info.realAvailable, false);
      assert.match(info.realReason, /Mock only/);
    }));
    assert.deepEqual(guard.attempts, [], 'no outbound attempt in Mock');
    // The refused mode switch did not open the gateway origin: a call to it is still blocked (and recorded).
    await assert.rejects(fetch('https://gateway.example/lab-banking-limited/mcp'), /network blocked/);
    assert.deepEqual(guard.attempts, ['fetch:gateway.example']);
  } finally { setAllowedOrigins([]); guard.restore(); }
});

test('Mock with a reachable stub gateway: the stub is never contacted', async () => {
  const gw = await stubGateway();
  const guard = installNetguard();
  try {
    await withSettings(gw.url, () => withServer({}, async ({ post }) => {
      assert.equal((await post('/api/mode', { source: 'real' })).status, 409);
      assert.equal((await post('/api/gateway-check', {})).status, 409);
    }));
  } finally { setAllowedOrigins([]); guard.restore(); await gw.close(); }
  assert.deepEqual(gw.hits, []);
});

test('real mode (test-only source option): /api/mode real answers with the doors and /api/gateway-check lists the tools and shows the refusal', async () => {
  const gw = await stubGateway();
  const guard = installNetguard();
  try {
    await withSettings(gw.url, () => withServer({ source: 'real' }, async ({ get, post }) => {
      const info = (await get('/api/info')).json;
      assert.equal(info.source, 'real'); assert.equal(info.realAvailable, true);
      const m = await post('/api/mode', { source: 'real' });
      assert.equal(m.status, 200);
      assert.deepEqual(m.json, { source: 'real', realAvailable: true, doors: ['lab-banking-limited'], gateway: gw.url });
      const r = await post('/api/gateway-check', {});
      assert.equal(r.status, 200);
      assert.equal(r.json.listing.ok, true);
      assert.deepEqual(r.json.listing.tools.map((t) => t.name), ['whoami']);
      assert.equal(r.json.refusal.ok, false);
      assert.equal(r.json.refusal.refusal.layer, 'policy');
      assert.ok(!r.raw.includes(KEY), 'the key never appears in a reply');
    }));
  } finally { setAllowedOrigins([]); guard.restore(); await gw.close(); }
  assert.ok(gw.hits.length > 0, 'the stub gateway was called');
  assert.deepEqual(guard.attempts, []);
});
