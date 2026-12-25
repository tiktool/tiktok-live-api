/**
 * Compatibility class for bots written against `WebcastPushConnection` from
 * `tiktok-live-connector`. Same method names, same event names and the same
 * flat user fields for the common events, on top of the TikTool API.
 *
 * ```diff
 * - const { WebcastPushConnection } = require('tiktok-live-connector');
 * + const { WebcastPushConnection } = require('tiktok-live-api');
 * ```
 *
 * Not provided: `sendMessage()`, `getAvailableGifts()`, `getRoomInfo()` and the
 * `rawData`, `decodedData` and `websocketConnected` events.
 *
 * @packageDocumentation
 */

import { EventEmitter } from 'node:events';
import { TikTokLive } from './client';

export interface WebcastPushConnectionOptions {
  /** Your TikTool API key. */
  apiKey?: string;
  /** Same as `apiKey`, for code that already passes `signApiKey`. */
  signApiKey?: string;
  /** Server base URL, see {@link TikTokLive}. */
  baseUrl?: string;
  /** Reconnect after a drop (default: false, the bot decides). */
  autoReconnect?: boolean;
  maxReconnectAttempts?: number;
  /** Other options are accepted and ignored, so existing code keeps running. */
  [option: string]: unknown;
}

export interface WebcastConnectionState {
  isConnected: boolean;
  upgradedToWebsocket: boolean;
  roomId: string | null;
  roomInfo: Record<string, any> | null;
}

const cleanUsername = (value: string): string =>
  value.trim()
    .replace(/^https?:\/\/(www\.)?tiktok\.com\//i, '')
    .replace(/^@/, '')
    .replace(/[/?].*$/, '');

const flatUser = (user: any) => ({
  userId: user?.userId ?? user?.id,
  uniqueId: user?.uniqueId,
  nickname: user?.nickname,
  profilePictureUrl: user?.profilePictureUrl ?? user?.avatarUrl,
});

/** Maps one TikTool event to the name and payload an existing bot expects. */
function translate(type: string, data: any): [string, any] {
  const flat = data.user ? { ...data, ...flatUser(data.user) } : data;
  switch (type) {
    case 'like':
      return ['like', { ...flat, totalLikeCount: data.totalLikes }];
    case 'roomUserSeq':
      return ['roomUser', {
        ...flat,
        topViewers: (data.topViewers ?? []).map((v: any) => ({
          user: v.user ? { ...v.user, ...flatUser(v.user) } : null,
          coinCount: v.score,
        })),
      }];
    case 'question':
      return ['questionNew', flat];
    case 'emoteChat':
      return ['emote', { ...flat, emoteImageUrl: data.emoteUrl }];
    case 'battle':
      return ['linkMicBattle', {
        ...flat,
        battleUsers: (data.teams ?? [])
          .filter((t: any) => t.hostUser)
          .map((t: any) => ({ ...t.hostUser, ...flatUser(t.hostUser) })),
      }];
    case 'battleArmies':
      return ['linkMicArmies', {
        ...flat,
        battleStatus: data.status,
        battleArmies: (data.hosts ?? []).map((h: any) => ({
          hostUserId: h.hostUserId,
          points: h.teamTotalScore,
          participants: h.contributors ?? [],
        })),
      }];
    default:
      return [type, flat];
  }
}

/**
 * @example
 * ```typescript
 * const { WebcastPushConnection } = require('tiktok-live-api');
 *
 * const connection = new WebcastPushConnection('username', { apiKey: 'YOUR_KEY' });
 * connection.on('chat', (data) => console.log(`${data.uniqueId}: ${data.comment}`));
 * connection.connect().then((state) => console.log(`Room ${state.roomId}`));
 * ```
 */
export class WebcastPushConnection extends EventEmitter {
  private readonly client: TikTokLive;
  private roomInfo: Record<string, any> | null = null;
  private isConnected = false;
  private pending: {
    resolve: (state: WebcastConnectionState) => void;
    reject: (err: Error) => void;
  } | null = null;

  constructor(uniqueId: string, options: WebcastPushConnectionOptions = {}) {
    super();
    this.client = new TikTokLive(cleanUsername(uniqueId), {
      apiKey: options.apiKey || options.signApiKey,
      baseUrl: options.baseUrl,
      autoReconnect: options.autoReconnect ?? false,
      maxReconnectAttempts: options.maxReconnectAttempts,
    });
    this.client.on('event', (event: any) => this.receive(event));
    this.client.on('disconnected', ({ code }: any) => this.closed(code));
    this.client.on('error', (err) => {
      // EventEmitter throws on an 'error' nobody listens to.
      if (this.listenerCount('error') > 0) this.emit('error', err);
    });
  }

  /** Resolves with the state once the room is joined; rejects when the creator is not live. */
  connect(): Promise<WebcastConnectionState> {
    if (this.pending || this.isConnected) {
      return Promise.reject(new Error('Already connecting or connected'));
    }
    return new Promise((resolve, reject) => {
      this.pending = { resolve, reject };
      this.client.connect().catch((err) => this.fail(err));
    });
  }

  disconnect(): void {
    this.client.disconnect();
  }

  getState(): WebcastConnectionState {
    return {
      isConnected: this.isConnected,
      upgradedToWebsocket: this.isConnected,
      roomId: this.roomInfo?.roomId ?? null,
      roomInfo: this.roomInfo,
    };
  }

  private receive(event: any): void {
    const type: string = event.event || 'unknown';
    // The client re-emits it as 'error', which the constructor already forwards.
    if (type === 'error') return;
    const data = event.data || event;
    if (type === 'roomInfo') {
      this.roomInfo = data;
      this.isConnected = true;
      this.pending?.resolve(this.getState());
      this.pending = null;
      this.emit('connected', this.getState());
      return;
    }
    const [name, payload] = translate(type, data);
    this.emit(name, payload);
    if (type === 'social' && (data.action === 'follow' || data.action === 'share')) {
      this.emit(data.action, payload);
    }
  }

  private closed(code: number): void {
    if (this.pending) {
      this.fail(new Error(code === 4404
        ? 'The creator is not live (close code 4404)'
        : `Connection closed before the room was joined (close code ${code})`));
      return;
    }
    if (!this.isConnected) return;
    this.isConnected = false;
    this.emit('disconnected');
  }

  private fail(err: Error): void {
    if (!this.pending) return;
    const { reject } = this.pending;
    this.pending = null;
    this.client.disconnect();
    reject(err);
  }
}
