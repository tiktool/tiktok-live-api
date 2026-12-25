// Run after `npm run build`: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { WebSocketServer } = require('ws');
const { TikTokLive, TikTokCaptions, TikTool, DEFAULT_BASE_URL } = require('../dist/index.js');

const withEnv = (value, fn) => {
  const prev = process.env.TIKTOOL_BASE_URL;
  if (value === undefined) delete process.env.TIKTOOL_BASE_URL;
  else process.env.TIKTOOL_BASE_URL = value;
  try { return fn(); } finally {
    if (prev === undefined) delete process.env.TIKTOOL_BASE_URL;
    else process.env.TIKTOOL_BASE_URL = prev;
  }
};

test('default host is unchanged', () => withEnv(undefined, () => {
  assert.equal(DEFAULT_BASE_URL, 'https://api.tik.tools');
  assert.equal(new TikTokLive('x', { apiKey: 'k' }).baseUrl, 'https://api.tik.tools');
  assert.equal(new TikTokCaptions('x', { apiKey: 'k' }).baseUrl, 'https://api.tik.tools');
}));

test('TIKTOOL_BASE_URL is used when no option is given', () => withEnv('https://direct.tik.tools/', () => {
  assert.equal(new TikTokLive('x', { apiKey: 'k' }).baseUrl, 'https://direct.tik.tools');
}));

test('option wins over env; wss and bare host normalise to https', () => withEnv('https://other.example', () => {
  assert.equal(new TikTokLive('x', { apiKey: 'k', baseUrl: 'https://direct.tik.tools' }).baseUrl, 'https://direct.tik.tools');
  assert.equal(new TikTokLive('x', { apiKey: 'k', baseUrl: 'wss://direct.tik.tools' }).baseUrl, 'https://direct.tik.tools');
  assert.equal(new TikTokLive('x', { apiKey: 'k', baseUrl: 'direct.tik.tools' }).baseUrl, 'https://direct.tik.tools');
}));

test('WebSocket and REST both go to the configured host', async () => {
  const server = http.createServer((req, res) => {
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({ path: req.url, key: req.headers['x-api-key'] }));
  });
  const wss = new WebSocketServer({ server });
  const seen = new Promise((resolve) => wss.on('connection', (_ws, req) => resolve(req.url)));
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const live = new TikTokLive('creator', { apiKey: 'k1', baseUrl: base, autoReconnect: false });
    await live.connect();
    assert.equal(await seen, '/?uniqueId=creator&apiKey=k1');
    live.disconnect();

    const rest = new TikTool({ apiKey: 'k2', baseUrl: base });
    const body = await rest.request('/webcast/ping');
    assert.deepEqual(body, { path: '/webcast/ping', key: 'k2' });
  } finally {
    for (const c of wss.clients) c.terminate();
    wss.close();
    server.close();
  }
});
