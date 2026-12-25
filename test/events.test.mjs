// Run after `npm run build`: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { WebSocketServer } = require('ws');
const { TikTokLive, WebcastPushConnection } = require('../dist/index.js');

const user = { id: '7', uniqueId: 'ann', nickname: 'Ann', profilePictureUrl: 'p.jpg' };
const roomInfo = { event: 'roomInfo', roomId: '99', uniqueId: 'creator' };

async function withServer(onConnection, run) {
  const wss = new WebSocketServer({ port: 0, host: '127.0.0.1' });
  await once(wss, 'listening');
  wss.on('connection', onConnection);
  try {
    return await run(`http://127.0.0.1:${wss.address().port}`);
  } finally {
    for (const c of wss.clients) c.terminate();
    wss.close();
  }
}
const sendAll = (events) => (ws) => {
  for (const e of [roomInfo, ...events, { event: 'done', data: {} }]) ws.send(JSON.stringify(e));
};

test('follow and share fire from social, once each, and social still fires', () =>
  withServer(sendAll([
    { event: 'social', data: { user, action: 'follow' } },
    { event: 'social', data: { user, action: 'share' } },
    { event: 'social', data: { user, action: 'repost' } },
  ]), async (baseUrl) => {
    const live = new TikTokLive('creator', { apiKey: 'k', baseUrl, autoReconnect: false });
    const seen = [];
    for (const n of ['social', 'follow', 'share', 'repost']) live.on(n, (d) => seen.push(`${n}:${d.action}`));
    const done = new Promise((r) => live.on('done', r));
    await live.connect();
    await done;
    live.disconnect();
    assert.deepEqual(seen, ['social:follow', 'follow:follow', 'social:share', 'share:share', 'social:repost']);
  }));

test('WebcastPushConnection: state, names and flat fields', () =>
  withServer(sendAll([
    { event: 'chat', data: { user, comment: 'hi' } },
    { event: 'like', data: { user, likeCount: 3, totalLikes: 50 } },
    { event: 'social', data: { user, action: 'follow' } },
    { event: 'roomUserSeq', data: { viewerCount: 5, topViewers: [{ rank: 1, score: 40, user }] } },
    { event: 'question', data: { user, questionText: 'why' } },
    { event: 'emoteChat', data: { user, emoteUrl: 'e.png' } },
    { event: 'battle', data: { battleId: 'b', teams: [{ hostUserId: '7', hostUser: user }, { hostUserId: '8' }] } },
    { event: 'battleArmies', data: { status: 1, hosts: [{ hostUserId: '7', teamTotalScore: 12, contributors: [] }] } },
    { event: 'error', data: { message: 'x' } },
  ]), async (baseUrl) => {
    const c = new WebcastPushConnection('https://www.tiktok.com/@creator/live', { signApiKey: 'k', baseUrl, processInitialData: true });
    const got = {};
    for (const n of ['chat', 'like', 'follow', 'roomUser', 'questionNew', 'emote', 'linkMicBattle', 'linkMicArmies']) c.once(n, (d) => { got[n] = d; });
    // events.once() would add an 'error' listener and hide a crash on unhandled 'error'.
    const done = new Promise((r) => c.once('done', r));
    const state = await c.connect();
    assert.equal(state.isConnected, true);
    assert.equal(state.roomId, '99');
    await assert.rejects(c.connect(), /Already/);
    await done;
    assert.equal(got.chat.uniqueId, 'ann');
    assert.equal(got.chat.userId, '7');
    assert.equal(got.chat.comment, 'hi');
    assert.equal(got.like.totalLikeCount, 50);
    assert.equal(got.follow.nickname, 'Ann');
    assert.equal(got.roomUser.topViewers[0].coinCount, 40);
    assert.equal(got.roomUser.topViewers[0].user.userId, '7');
    assert.equal(got.questionNew.questionText, 'why');
    assert.equal(got.emote.emoteImageUrl, 'e.png');
    assert.deepEqual(got.linkMicBattle.battleUsers.map((u) => u.uniqueId), ['ann']);
    assert.deepEqual(got.linkMicArmies.battleArmies, [{ hostUserId: '7', points: 12, participants: [] }]);
    const closed = once(c, 'disconnected');
    c.disconnect();
    assert.deepEqual(await closed, []);
    assert.equal(c.getState().isConnected, false);
  }));

test('WebcastPushConnection: a server error message reaches the listener once', () =>
  withServer(sendAll([{ event: 'error', data: { message: 'x' } }]), async (baseUrl) => {
    const c = new WebcastPushConnection('@creator', { apiKey: 'k', baseUrl });
    let errors = 0;
    c.on('error', () => { errors++; });
    const done = new Promise((r) => c.once('done', r));
    await c.connect();
    await done;
    c.disconnect();
    assert.equal(errors, 1);
  }));

test('WebcastPushConnection: connect rejects when the creator is not live', () =>
  withServer((ws) => ws.close(4404, 'not live'), async (baseUrl) => {
    const c = new WebcastPushConnection('@creator', { apiKey: 'k', baseUrl });
    let disconnected = 0;
    c.on('disconnected', () => { disconnected++; });
    await assert.rejects(c.connect(), /not live/);
    assert.equal(disconnected, 0);
  }));
