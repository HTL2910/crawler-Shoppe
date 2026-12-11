'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const SCSync = require('../extension/sync-service.js');

test('SCSync normalization and headers', () => {
  assert.equal(SCSync.normalizeUrl('https://api.team.com/v1/'), 'https://api.team.com/v1');
  assert.equal(SCSync.normalizeUrl('  http://localhost:3000/// '), 'http://localhost:3000');
  assert.equal(SCSync.normalizeUrl(''), '');
  assert.equal(SCSync.normalizeUrl(null), '');
});

test('testConnection handles valid and invalid servers', async () => {
  // Test invalid URL
  const client = SCSync.create({
    fetch: async () => assert.fail('should not call fetch on invalid url')
  });
  const r1 = await client.testConnection({ serverUrl: '' });
  assert.equal(r1.ok, false);
  assert.match(r1.error, /Vui lòng nhập/);

  const r2 = await client.testConnection({ serverUrl: 'ftp://not-http' });
  assert.equal(r2.ok, false);
  assert.match(r2.error, /http:\/\/ hoặc https:\/\//);

  // Test successful server response
  let calledUrl = '';
  let authHeader = '';
  const successClient = SCSync.create({
    fetch: async (url, opts) => {
      calledUrl = url;
      authHeader = opts?.headers?.['Authorization'] || '';
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify({ success: true, has_task: false })
      };
    }
  });

  const r3 = await successClient.testConnection({ serverUrl: 'https://api.team.com', apiKey: 'secret123' });
  assert.equal(r3.ok, true);
  assert.equal(calledUrl, 'https://api.team.com/tasks/pending');
  assert.equal(authHeader, 'Bearer secret123');

  // Test 401 auth failure
  const authFailClient = SCSync.create({
    fetch: async () => ({
      ok: false,
      status: 401,
      text: async () => JSON.stringify({ message: 'Unauthorized' })
    })
  });
  const r4 = await authFailClient.testConnection({ serverUrl: 'https://api.team.com', apiKey: 'bad-key' });
  assert.equal(r4.ok, false);
  assert.match(r4.error, /401/);
});

test('fetchPendingTask returns task only when worker is enabled', async () => {
  let inMemoryConfig = {
    workerEnabled: false,
    serverUrl: 'https://api.team.com',
    apiKey: 'key_1'
  };

  const client = SCSync.create({
    readConfig: async () => inMemoryConfig,
    writeConfig: async cfg => { inMemoryConfig = cfg; return cfg; },
    fetch: async () => ({
      ok: true,
      status: 200,
      text: async () => JSON.stringify({
        success: true,
        has_task: true,
        task: { id: 'task_101', keyword: 'tỏi lý sơn', max_pages: 5 }
      })
    })
  });

  // Disabled worker should return null without fetching
  const noTask = await client.fetchPendingTask();
  assert.equal(noTask, null);

  // Enable worker
  inMemoryConfig.workerEnabled = true;
  const task = await client.fetchPendingTask();
  assert.notEqual(task, null);
  assert.equal(task.id, 'task_101');
  assert.equal(task.keyword, 'tỏi lý sơn');
  assert.equal(task.max_pages, 5);
  assert.ok(inMemoryConfig.lastSync);
});

test('pushBatch sends exact contract payload and retries on 500', async () => {
  let inMemoryConfig = {
    workerEnabled: true,
    serverUrl: 'https://api.team.com',
    apiKey: 'my-token'
  };

  let attempts = 0;
  let receivedBody = null;

  const client = SCSync.create({
    readConfig: async () => inMemoryConfig,
    writeConfig: async cfg => { inMemoryConfig = cfg; return cfg; },
    sleep: async () => {}, // instant sleep for tests
    fetch: async (url, opts) => {
      attempts++;
      if (attempts === 1) {
        // First attempt fails with 502 Bad Gateway
        return {
          ok: false,
          status: 502,
          text: async () => 'Bad Gateway'
        };
      }
      // Second attempt succeeds
      receivedBody = JSON.parse(opts.body);
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify({ success: true, received: receivedBody.batch_size })
      };
    }
  });

  const res = await client.pushBatch('task_101', {
    page: 2,
    keyword: 'tỏi lý sơn',
    products: [
      { item_id: 111, name: 'Sản phẩm 1', price_vnd: 50000 },
      { item_id: 222, name: 'Sản phẩm 2', price_vnd: 90000 }
    ]
  });

  assert.equal(attempts, 2, 'Should have retried after 502 failure');
  assert.equal(res.success, true);
  assert.equal(receivedBody.page, 2);
  assert.equal(receivedBody.keyword, 'tỏi lý sơn');
  assert.equal(receivedBody.batch_size, 2);
  assert.equal(receivedBody.products.length, 2);
});

test('completeTask and failTask send proper termination payload', async () => {
  let inMemoryConfig = {
    workerEnabled: true,
    serverUrl: 'https://api.team.com',
    apiKey: 'my-token',
    currentTaskId: 'task_101'
  };

  let completedPayload = null;
  let failedPayload = null;

  const client = SCSync.create({
    readConfig: async () => inMemoryConfig,
    writeConfig: async cfg => { inMemoryConfig = cfg; return cfg; },
    fetch: async (url, opts) => {
      if (url.endsWith('/complete')) {
        completedPayload = JSON.parse(opts.body);
      } else if (url.endsWith('/fail')) {
        failedPayload = JSON.parse(opts.body);
      }
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify({ success: true })
      };
    }
  });

  await client.completeTask('task_101', {
    totalPages: 5,
    totalItems: 803,
    durationSeconds: 120
  });

  assert.equal(completedPayload.status, 'COMPLETED');
  assert.equal(completedPayload.total_pages, 5);
  assert.equal(completedPayload.total_items, 803);
  assert.equal(completedPayload.duration_seconds, 120);
  assert.equal(inMemoryConfig.currentTaskId, null);

  await client.failTask('task_102', {
    reason: 'CAPTCHA_TRIGGERED',
    lastPage: 3
  });

  assert.equal(failedPayload.status, 'FAILED');
  assert.equal(failedPayload.reason, 'CAPTCHA_TRIGGERED');
  assert.equal(failedPayload.last_page, 3);
  assert.equal(inMemoryConfig.lastError, 'CAPTCHA_TRIGGERED');
});
