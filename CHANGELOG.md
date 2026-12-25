# Changelog

## 1.7.0 - 2026-12-25

### Added

- `WebcastPushConnection`: runs bots written for `tiktok-live-connector` with the common events under their existing names and flat user fields. See "Moving from tiktok-live-connector" in the README for what differs.
- `social` in the typed event map, with its `action` field.

### Fixed

- `follow` and `share` handlers now fire. The server sends both as `social`, so a handler on either name never ran. `social` still fires as before.
- `RoomUserSeqEvent.topViewers` is typed as it arrives: `{ rank, score, user }`.

## 1.6.0 - 2026-11-06

### Added

- `baseUrl` option on `TikTokLive` and `TikTokCaptions` (the REST client `TikTool` already had it). One https address covers REST and WebSocket; the wss address is derived from it. Paid plans can set `https://direct.tik.tools`.
- `TIKTOOL_BASE_URL` environment variable, used when no `baseUrl` is passed. The default stays `https://api.tik.tools`.

## 1.5.1 - 2026-10-27

### Removed

- `TikTool.chat()` (REST client) - the endpoint it called has been retired.

### Changed

- Leaner package: build comments are no longer shipped.

## 1.5.0 - 2026-10-27

### Added

- `TikTokUser.followStatus?: number` - whether the viewer follows the streamer: 0 = not following, 1 = follows, 2 = mutual (friends). Present on chat, like, member and social users; absent on gift senders and nested users. On a follow event it is the state before that follow.
- `GiftEvent.primaryEffectId?: number` - default animation effect id of the gift (absent when none).
- `GiftEvent.colorId?: number` - colour the sender picked (1-based), only on colour-selectable gifts such as Fireworks, Paper Crane, Sunglasses.
- `GiftEvent.colorName?: string` - name of the picked colour, e.g. "Starry Blue".
- `GiftEvent.effectId?: number` - animation effect id of the picked colour; overrides `primaryEffectId` for this send.

All fields are optional and additive. Nothing was renamed or removed.
