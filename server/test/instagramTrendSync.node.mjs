import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractTagValue,
  isUserInstagramTrendPost,
  findDeletedInstagramTrendPostIds,
} from '../src/utils/instagramTrendSync.js';
import {
  buildSocialpilotPost,
  attachInstagramMetadataToSocialpilotPost,
  deleteSocialpilotPostsForBroadcasts,
} from '../src/services/socialpilotPublishing.js';

function createFakePostsDb(initialRows = []) {
  const rows = new Map(initialRows.map((row) => [row.id, { ...row }]));

  const from = () => ({
    select: () => {
      const state = { filters: [], limitCount: null };
      const chain = {
        eq(col, val) {
          state.filters.push((row) => row[col] === val);
          return chain;
        },
        order() {
          return chain;
        },
        limit(count) {
          state.limitCount = count;
          const filtered = [...rows.values()].filter((r) => state.filters.every((fn) => fn(r)));
          return Promise.resolve({
            data: typeof count === 'number' ? filtered.slice(0, count) : filtered,
            error: null,
          });
        },
        maybeSingle() {
          const filtered = [...rows.values()].filter((r) => state.filters.every((fn) => fn(r)));
          return Promise.resolve({ data: filtered[0] || null, error: null });
        },
      };
      return chain;
    },
    update(patch) {
      return {
        eq(col, val) {
          for (const [id, row] of rows.entries()) {
            if (row[col] === val) {
              rows.set(id, { ...row, ...patch });
            }
          }
          return Promise.resolve({ error: null });
        },
      };
    },
    delete() {
      return {
        in(col, values) {
          const targets = new Set(values);
          for (const [id, row] of rows.entries()) {
            if (targets.has(row[col])) {
              rows.delete(id);
            }
          }
          return Promise.resolve({ error: null });
        },
      };
    },
  });

  return { rows, from };
}

test('extractTagValue parses prefixed tags safely', () => {
  const tags = ['platform:instagram', 'user:hapfsunion', 'ig_media_id:18114302207579735'];
  assert.equal(extractTagValue(tags, 'platform:'), 'instagram');
  assert.equal(extractTagValue(tags, 'ig_media_id:'), '18114302207579735');
  assert.equal(extractTagValue(tags, 'author:'), null);
});

test('findDeletedInstagramTrendPostIds deletes removed ig_media_id posts and keeps live ones', () => {
  const userId = '019700c4-a83d-4789-88e5-bb91d9fe4506';
  const rows = [
    {
      id: 'post-deleted',
      source_platform: 'socialpilot',
      creator: '@hapfsunion',
      caption: 'Removed IG post',
      published_at: '2026-12-05T06:00:00Z',
      niche_tags: ['platform:instagram', `author:${userId}`, 'user:hapfsunion', 'ig_media_id:999'],
    },
    {
      id: 'post-live',
      source_platform: 'socialpilot',
      creator: '@hapfsunion',
      caption: 'Still live IG post',
      published_at: '2026-12-05T06:10:00Z',
      niche_tags: ['platform:instagram', `author:${userId}`, 'user:hapfsunion', 'ig_media_id:111'],
    },
  ];

  const snapshots = [
    {
      username: 'hapfsunion',
      limit: 50,
      mediaItems: [
        {
          id: '111',
          caption: 'Still live IG post',
          permalink: 'https://www.instagram.com/p/LIVE111/',
          timestamp: '2026-12-05T06:10:00Z',
        },
      ],
    },
  ];

  const deletedIds = findDeletedInstagramTrendPostIds(rows, userId, snapshots);
  assert.deepEqual(deletedIds, ['post-deleted']);
});

test('findDeletedInstagramTrendPostIds cleans up legacy rows without author or ig_media_id tags', () => {
  const userId = '019700c4-a83d-4789-88e5-bb91d9fe4506';
  const rows = [
    {
      id: 'f92a0f9d-62a1-4100-a83b-ba46a5318966',
      source_platform: 'socialpilot',
      creator: '@hapfsunion',
      caption: 'new post at mountain',
      published_at: '2026-12-05T05:00:00Z',
      niche_tags: ['platform:instagram', 'user:hapfsunion'],
    },
    {
      id: 'legacy-still-live',
      source_platform: 'socialpilot',
      creator: '@hapfsunion',
      caption: 'Building something special... #productivity',
      published_at: '2026-09-17T10:48:00Z',
      niche_tags: ['platform:instagram', 'user:hapfsunion'],
    },
  ];

  const snapshots = [
    {
      username: 'hapfsunion',
      limit: 50,
      mediaItems: [
        {
          id: '1800000000001',
          caption: 'Building something special... #productivity',
          permalink: 'https://www.instagram.com/p/ABC/',
          timestamp: '2026-09-17T10:48:00Z',
        },
      ],
    },
  ];

  const deletedIds = findDeletedInstagramTrendPostIds(rows, userId, snapshots);
  assert.deepEqual(deletedIds, ['f92a0f9d-62a1-4100-a83b-ba46a5318966']);
});

test('multi-user isolation preserves posts authored by another user', () => {
  const userA = 'user-a';
  const userB = 'user-b';
  const foreignRow = {
    id: 'foreign-post',
    source_platform: 'socialpilot',
    creator: '@hapfsunion',
    caption: 'Other creator post',
    published_at: '2026-12-05T05:00:00Z',
    niche_tags: ['platform:instagram', `author:${userB}`, 'user:hapfsunion', 'ig_media_id:777'],
  };

  assert.equal(isUserInstagramTrendPost(foreignRow, userA, ['hapfsunion']), false);
  const deletedIds = findDeletedInstagramTrendPostIds([foreignRow], userA, [
    { username: 'hapfsunion', limit: 50, mediaItems: [] },
  ]);
  assert.deepEqual(deletedIds, []);
});

test('incomplete-history window guard does not delete older posts beyond fetched 50-item window', () => {
  const userId = '019700c4-a83d-4789-88e5-bb91d9fe4506';
  const mediaItems = Array.from({ length: 50 }, (_, index) => ({
    id: `live-${index}`,
    caption: `Recent ${index}`,
    timestamp: new Date(Date.UTC(2026, 11, 5, 0, index)).toISOString(),
  }));

  const olderPost = {
    id: 'older-outside-window',
    source_platform: 'socialpilot',
    creator: '@hapfsunion',
    caption: 'Older still live post',
    published_at: '2026-11-01T00:00:00Z',
    niche_tags: ['platform:instagram', `author:${userId}`, 'ig_media_id:old-1'],
  };
  const missingInsideWindow = {
    id: 'missing-inside-window',
    source_platform: 'socialpilot',
    creator: '@hapfsunion',
    caption: 'Deleted inside window',
    published_at: '2026-12-05T00:30:00Z',
    niche_tags: ['platform:instagram', `author:${userId}`, 'ig_media_id:gone-1'],
  };

  const deletedIds = findDeletedInstagramTrendPostIds(
    [olderPost, missingInsideWindow],
    userId,
    [{ username: 'hapfsunion', limit: 50, mediaItems }]
  );
  assert.deepEqual(deletedIds, ['missing-inside-window']);
});

test('attachInstagramMetadataToSocialpilotPost and deleteSocialpilotPostsForBroadcasts update and remove matched posts', async () => {
  const userId = '11111111-1111-4111-a111-111111111111';
  const publicationKey = 'job-ig-sync-1';
  const post = buildSocialpilotPost({
    userId,
    publicationKey,
    caption: 'Mountain ride',
    mediaUrls: ['https://cdn.example/mountain.jpg'],
    mediaType: 'image',
    appUrl: 'https://getaipilot.in',
    now: new Date('2026-12-05T06:00:00Z'),
  });
  const otherUserPost = buildSocialpilotPost({
    userId: '22222222-2222-4222-a222-222222222222',
    publicationKey,
    caption: 'Different author',
    mediaUrls: ['https://cdn.example/mountain.jpg'],
    mediaType: 'image',
    appUrl: 'https://getaipilot.in',
    now: new Date('2026-12-05T06:05:00Z'),
  });

  const db = createFakePostsDb([post, otherUserPost]);

  await attachInstagramMetadataToSocialpilotPost(userId, publicationKey, {
    instagramMediaId: '18114302207579735',
    instagramUrl: 'https://www.instagram.com/p/DRTEST/',
    supabase: db,
  });

  const updated = db.rows.get(post.id);
  assert.ok(updated.niche_tags.includes('ig_media_id:18114302207579735'));
  assert.ok(updated.niche_tags.includes('ig_permalink:https://www.instagram.com/p/DRTEST'));

  const deletedIds = await deleteSocialpilotPostsForBroadcasts(
    userId,
    [
      {
        id: 'broadcast-1',
        instagram_post_id: '18114302207579735',
        media_url: 'https://cdn.example/mountain.jpg',
        platform_data: { sourceJobId: publicationKey },
      },
    ],
    { supabase: db }
  );

  assert.deepEqual(deletedIds, [post.id]);
  assert.equal(db.rows.has(post.id), false);
  assert.equal(db.rows.has(otherUserPost.id), true);
});
