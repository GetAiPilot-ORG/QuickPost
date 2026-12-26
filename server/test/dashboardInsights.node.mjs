import test from 'node:test';
import assert from 'node:assert/strict';
import axios from 'axios';
import { readInstagramInsights } from '../src/services/dashboardOverview.js';

const account = { instagram_business_account_id: '123' };

test('requests totals for views and profile views while preserving daily reach', async t => {
  const get = t.mock.method(axios, 'get', async (_, { params }) => {
    const insight = params.metric === 'reach'
      ? { values: [{ value: 2 }, { value: 3 }] }
      : { total_value: { value: params.metric === 'views' ? 0 : 1 } };
    return { data: { data: [insight] } };
  });
  const result = await readInstagramInsights(account, 'test', 30);
  assert.deepEqual(get.mock.calls.map(({ arguments: [, { params }] }) =>
    [params.metric, params.period, params.metric_type]), [
    ['reach', 'day', undefined], ['views', 'day', 'total_value'], ['profile_views', 'day', 'total_value'],
  ]);
  assert.deepEqual(result, { values: { reach: 5, views: 0, profile_views: 1 }, unavailable: [] });
});

test('empty and null metrics stay unavailable', async t => {
  t.mock.method(axios, 'get', async (_, { params }) => ({
    data: { data: params.metric === 'reach' ? [{ values: [{ value: null }] }] : [] },
  }));
  const result = await readInstagramInsights(account, 'test', 7);
  assert.deepEqual(result.values, { reach: null, views: null, profile_views: null });
  assert.equal(result.unavailable.length, 3);
});
