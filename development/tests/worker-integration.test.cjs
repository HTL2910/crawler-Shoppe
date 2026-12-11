'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const SCPolicy = require('../extension/policy.js');
const SCCategories = require('../extension/categories.js');
const SCController = require('../extension/controller.js');
const SCSync = require('../extension/sync-service.js');

test('Worker mode end-to-end: pulls task, crawls, pushes batches per page, and reports complete', async () => {
  const pushedBatches = [];
  const statusUpdates = [];
  let completedReport = null;

  // 1. Mock Server API endpoints
  const server = {
    async handle(url, opts) {
      const path = new URL(url).pathname;
      if (path === '/api/crawl/tasks/pending') {
        return {
          status: 200,
          body: {
            success: true,
            has_task: true,
            task: {
              id: 'task_worker_999',
              keyword: 'tỏi lý sơn',
              max_pages: 2
            }
          }
        };
      }
      if (path.endsWith('/status')) {
        statusUpdates.push(JSON.parse(opts.body));
        return { status: 200, body: { success: true } };
      }
      if (path.endsWith('/batches')) {
        const data = JSON.parse(opts.body);
        pushedBatches.push(data);
        return { status: 200, body: { success: true, received: data.batch_size } };
      }
      if (path.endsWith('/complete')) {
        completedReport = JSON.parse(opts.body);
        return { status: 200, body: { success: true } };
      }
      return { status: 404, body: { error: 'Not found' } };
    }
  };

  // 2. Setup SCSync client connected to mock server
  let configStore = {
    workerEnabled: true,
    serverUrl: 'https://api.team.internal/api/crawl',
    apiKey: 'worker-secret-token'
  };

  const syncService = SCSync.create({
    readConfig: async () => configStore,
    writeConfig: async cfg => { configStore = cfg; return cfg; },
    fetch: async (url, opts) => {
      assert.equal(opts.headers['Authorization'], 'Bearer worker-secret-token');
      const res = await server.handle(url, opts);
      return {
        ok: res.status >= 200 && res.status < 300,
        status: res.status,
        text: async () => JSON.stringify(res.body)
      };
    }
  });

  // 3. Setup Controller with sync hooks
  let persistedState = null;
  let navigatedUrl = null;

  const controller = SCController.create({
    read: async () => persistedState,
    write: async s => { persistedState = s; },
    sessionId: async () => 'session-worker-test',
    uuid: () => 'uuid-' + Math.random(),
    getTab: async () => ({ id: 99, url: 'https://shopee.vn/search?keyword=t%E1%BB%8Fi+l%C3%BD+s%C6%A1n' }),
    navigate: async (tabId, url) => { navigatedUrl = url; },
    cancel: async () => {},
    onPageSaved: async (state, batch) => {
      if (batch.syncTask) {
        await syncService.pushBatch(batch.syncTask.id, {
          page: batch.page,
          keyword: batch.keyword,
          products: batch.rows
        });
        await syncService.updateStatus(batch.syncTask.id, {
          status: 'RUNNING',
          currentPage: batch.page,
          itemsCollectedSoFar: batch.rows.length
        });
      }
    },
    onTaskCompleted: async (state, summary) => {
      if (summary.syncTask) {
        await syncService.completeTask(summary.syncTask.id, {
          totalPages: summary.totalPages,
          totalItems: summary.totalItems
        });
      }
    }
  });

  // 4. Worker fetches task
  const task = await syncService.fetchPendingTask();
  assert.notEqual(task, null);
  assert.equal(task.id, 'task_worker_999');
  assert.equal(task.keyword, 'tỏi lý sơn');

  // 5. Start crawl for this task
  await controller.handle({
    type: 'START',
    tabId: 99,
    categories: [task.keyword],
    replace: true,
    syncTask: task
  });

  const state1 = persistedState;
  assert.equal(state1.status, 'running');
  assert.equal(state1.syncTask.id, 'task_worker_999');

  // 6. Connect document (HELLO)
  const docId = 'doc-page-1';
  await controller.handle({ type: 'HELLO' }, { tab: { id: 99 }, frameId: 0, documentId: docId, url: 'https://shopee.vn/search?keyword=t%E1%BB%8Fi+l%C3%BD+s%C6%A1n&page=0' });

  // 7. Save Page 1 with 50 products
  const page1Rows = Array.from({ length: 50 }, (_, i) => ({
    shop_id: '1001',
    item_id: String(2000 + i),
    name: 'Tỏi Lý Sơn ' + (i + 1),
    price_vnd: 150000
  }));

  await controller.handle({
    type: 'PAGE',
    runId: persistedState.runId,
    scan: {
      page: 1,
      total: 5,
      rows: page1Rows,
      signature: page1Rows.map(r => r.item_id).join('|'),
      nextUrl: 'https://shopee.vn/search?keyword=t%E1%BB%8Fi+l%C3%BD+s%C6%A1n&page=1'
    }
  }, { tab: { id: 99 }, frameId: 0, documentId: docId, url: 'https://shopee.vn/search?keyword=t%E1%BB%8Fi+l%C3%BD+s%C6%A1n&page=0' });

  // Verify batch 1 was pushed
  assert.equal(pushedBatches.length, 1);
  assert.equal(pushedBatches[0].page, 1);
  assert.equal(pushedBatches[0].keyword, 'tỏi lý sơn');
  assert.equal(pushedBatches[0].products.length, 50);
  assert.equal(statusUpdates.length, 1);
  assert.equal(statusUpdates[0].current_page, 1);

  // 8. Connect Page 2 (Page 2 is max_pages: 2, so it should trigger task completion)
  const docId2 = 'doc-page-2';
  await controller.handle({ type: 'HELLO' }, { tab: { id: 99 }, frameId: 0, documentId: docId2, url: 'https://shopee.vn/search?keyword=t%E1%BB%8Fi+l%C3%BD+s%C6%A1n&page=1' });

  const page2Rows = Array.from({ length: 50 }, (_, i) => ({
    shop_id: '1001',
    item_id: String(3000 + i),
    name: 'Tỏi Lý Sơn Loại 2 - ' + (i + 1),
    price_vnd: 180000
  }));

  await controller.handle({
    type: 'PAGE',
    runId: persistedState.runId,
    scan: {
      page: 2,
      total: 5,
      rows: page2Rows,
      signature: page2Rows.map(r => r.item_id).join('|'),
      nextUrl: 'https://shopee.vn/search?keyword=t%E1%BB%8Fi+l%C3%BD+s%C6%A1n&page=2'
    }
  }, { tab: { id: 99 }, frameId: 0, documentId: docId2, url: 'https://shopee.vn/search?keyword=t%E1%BB%8Fi+l%C3%BD+s%C6%A1n&page=1' });

  // Verify batch 2 was pushed
  assert.equal(pushedBatches.length, 2);
  assert.equal(pushedBatches[1].page, 2);
  assert.equal(pushedBatches[1].products.length, 50);

  // Verify task completion was reported
  assert.notEqual(completedReport, null, 'Task completion must be reported to server');
  assert.equal(completedReport.status, 'COMPLETED');
  assert.equal(completedReport.total_items, 100);
  assert.equal(completedReport.total_pages, 2);
  assert.equal(persistedState.status, 'completed');
});
