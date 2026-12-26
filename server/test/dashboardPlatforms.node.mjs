import test from 'node:test';
import assert from 'node:assert/strict';
import { summarizePlatforms } from '../src/services/dashboardPlatforms.js';

test('counts cross-posts once per platform, preserving idle accounts and partial results', () => {
  const post = { status: 'partially_sent', selected_channels: ['facebook', 'facebook:1', 'mastodon:2', 'x'],
    facebook_success: true, platform_data: { channelResults: { 'mastodon:2': { success: true }, x: { success: false } } } };
  const rows = summarizePlatforms([{ provider: 'youtube' }, { provider: 'youtube' }], [post], new Set([post]));
  assert.deepEqual(rows.map(r => [r.provider, r.accounts, r.sent, r.failed]), [
    ['facebook', 0, 1, 0], ['mastodon', 0, 1, 0], ['x', 0, 0, 1], ['youtube', 2, 0, 0],
  ]);
});

test('queue includes future posts, excluding completed destinations and old activity', () => {
  const rows = summarizePlatforms([{ provider: 'googleBusiness' }], [
    { status: 'sent', selected_channels: ['x'] },
    { status: 'queued', platform_data: { selectedChannels: ['google-business:1', 'threads'], completedChannels: ['threads'] } },
  ], new Set());
  assert.deepEqual(rows.filter(r => r.queued), [{ provider: 'googlebusiness', accounts: 1, sent: 0, failed: 0, queued: 1 }]);
  assert.ok(!rows.some(r => r.provider === 'x'));
});
