import test from 'node:test';
import assert from 'node:assert/strict';
import {
  STARTER_TOPIC_IDS,
  TOPIC_META,
  RELATED_TOPIC_MAP,
  insertRelatedTopicsInGrid,
  buildInitialVisibleTopicIds,
  filterTopicsByQuery,
} from '../src/utils/trendTopicSuggestions.js';

const ALL_TOPIC_IDS = new Set(Object.keys(RELATED_TOPIC_MAP));
const STARTER_SET = new Set(STARTER_TOPIC_IDS);

test('starter topics are curated to 12 valid topics and all 54 topics have card metadata', () => {
  assert.equal(STARTER_TOPIC_IDS.length, 12);
  assert.equal(ALL_TOPIC_IDS.size, 54);
  for (const id of ALL_TOPIC_IDS) {
    assert.ok(TOPIC_META[id]?.subtitle, `Missing subtitle metadata for ${id}`);
    assert.ok(TOPIC_META[id]?.accent, `Missing accent metadata for ${id}`);
  }
});

test('every topic maps to at least 3 non-starter related suggestions', () => {
  for (const [id, related] of Object.entries(RELATED_TOPIC_MAP)) {
    assert.ok(Array.isArray(related) && related.length >= 4, `Topic ${id} should have >=4 related suggestions`);
    let nonStarterCount = 0;
    for (const neighbor of related) {
      assert.notEqual(neighbor, id, `Topic ${id} must not suggest itself`);
      assert.ok(ALL_TOPIC_IDS.has(neighbor), `Unknown neighbor ${neighbor} for ${id}`);
      if (!STARTER_SET.has(neighbor)) nonStarterCount += 1;
    }
    assert.ok(nonStarterCount >= 3, `Topic ${id} has only ${nonStarterCount} non-starter neighbors`);
  }
});

test('insertRelatedTopicsInGrid inserts 3 related topics directly after clicked card row without duplicates', () => {
  const afterRow1Click = insertRelatedTopicsInGrid({
    visibleIds: STARTER_TOPIC_IDS,
    clickedTopicId: 'ai_chatgpt',
    gridCols: 3,
  });
  assert.equal(afterRow1Click.length, 15);
  assert.deepEqual(afterRow1Click.slice(0, 3), ['ai_chatgpt', 'startups_saas', 'creator_economy']);
  assert.deepEqual(afterRow1Click.slice(3, 6), ['coding_dev', 'robotics_hardware', 'productivity_habits']);

  // Clicking one of the newly inserted Row 2 cards inserts its 3 neighbors directly after Row 2
  const afterRow2Click = insertRelatedTopicsInGrid({
    visibleIds: afterRow1Click,
    clickedTopicId: 'coding_dev',
    gridCols: 3,
  });
  assert.equal(afterRow2Click.length, 18);
  assert.deepEqual(afterRow2Click.slice(6, 9), ['cybersecurity_privacy', 'apple_ecosystem', 'business_strategy']);
});

test('insertRelatedTopicsInGrid respects 2-column mobile grid row alignment and search additions', () => {
  const mobileAfterClick = insertRelatedTopicsInGrid({
    visibleIds: STARTER_TOPIC_IDS,
    clickedTopicId: 'ai_chatgpt',
    gridCols: 2,
  });
  assert.equal(mobileAfterClick.length, 14);
  assert.deepEqual(mobileAfterClick.slice(2, 4), ['coding_dev', 'robotics_hardware']);

  const withSearchedTopic = insertRelatedTopicsInGrid({
    visibleIds: STARTER_TOPIC_IDS,
    clickedTopicId: 'anime_manga',
    gridCols: 3,
  });
  assert.ok(withSearchedTopic.includes('anime_manga'));
  assert.ok(withSearchedTopic.includes('animation_motion'));
});

test('buildInitialVisibleTopicIds keeps 12 starters when empty and expands pre-selected seeds', () => {
  assert.deepEqual(buildInitialVisibleTopicIds([], 3), STARTER_TOPIC_IDS);
  const seeded = buildInitialVisibleTopicIds(['ai_chatgpt'], 3);
  assert.equal(seeded.length, 15);
  assert.deepEqual(seeded.slice(3, 6), ['coding_dev', 'robotics_hardware', 'productivity_habits']);
});

test('filterTopicsByQuery matches across label, category, and keywords', () => {
  const topics = [
    { id: 'anime_manga', label: 'Anime & Manga', category: 'Entertainment', keywords: 'studio ghibli shonen' },
    { id: 'ai_chatgpt', label: 'AI & ChatGPT', category: 'Tech & AI', keywords: 'llm prompt openai' },
  ];
  assert.deepEqual(filterTopicsByQuery(topics, 'ghibli').map((t) => t.id), ['anime_manga']);
  assert.deepEqual(filterTopicsByQuery(topics, 'prompt').map((t) => t.id), ['ai_chatgpt']);
  assert.deepEqual(filterTopicsByQuery(topics, ''), []);
});
