/**
 * Mock Server API mẫu để team test thử nghiệm luồng Worker Mode v1.3.0
 * Chạy lệnh: node development/examples/mock-server.js
 * Truy cập: http://localhost:3000
 */
const http = require('http');

const PORT = process.env.PORT || 3000;
let taskQueue = [
  {
    id: 'task_' + Date.now(),
    keyword: 'tỏi lý sơn',
    max_pages: 2,
    created_at: new Date().toISOString()
  }
];

const server = http.createServer((req, res) => {
  // CORS Headers
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  const url = new URL(req.url, `http://localhost:${PORT}`);
  console.log(`[${new Date().toLocaleTimeString()}] ${req.method} ${url.pathname}`);

  // 1. GET /api/crawl/tasks/pending
  if (req.method === 'GET' && url.pathname.endsWith('/tasks/pending')) {
    const auth = req.headers['authorization'];
    console.log(`  🔑 Auth Token: ${auth || '(Trống)'}`);

    if (taskQueue.length > 0) {
      const task = taskQueue.shift();
      console.log(`  🎯 Cấp Task mới cho Worker: [ID: ${task.id}] Keyword: "${task.keyword}" (Tối đa ${task.max_pages} trang)`);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: true, has_task: true, task }));
    } else {
      console.log(`  ☕ Hàng đợi trống. Không có task nào cần cào.`);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: true, has_task: false }));
    }
    return;
  }

  let body = '';
  req.on('data', chunk => { body += chunk; });
  req.on('end', () => {
    let json = {};
    try { json = JSON.parse(body); } catch {}

    // 2. POST /api/crawl/tasks/:id/status
    if (req.method === 'POST' && url.pathname.includes('/status')) {
      console.log(`  📊 Cập nhật trạng thái: Trang ${json.current_page} - ${json.message || ''}`);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: true }));
      return;
    }

    // 3. POST /api/crawl/tasks/:id/batches
    if (req.method === 'POST' && url.pathname.includes('/batches')) {
      console.log(`  📦 NHẬN BATCH SẢN PHẨM: Trang ${json.page} · Thu được ${json.batch_size} sản phẩm cho từ khóa "${json.keyword}"!`);
      if (json.products && json.products.length > 0) {
        console.log(`     VD sản phẩm đầu: "${json.products[0].name}" - Giá: ${json.products[0].price_vnd?.toLocaleString('vi-VN')} đ`);
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: true, received: json.batch_size }));
      return;
    }

    // 4. POST /api/crawl/tasks/:id/complete
    if (req.method === 'POST' && url.pathname.includes('/complete')) {
      console.log(`  🎉 HOÀN THÀNH TASK: Tổng thu thập được ${json.total_items} sản phẩm qua ${json.total_pages} trang!`);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: true }));
      return;
    }

    // 5. POST /api/crawl/tasks/:id/fail
    if (req.method === 'POST' && url.pathname.includes('/fail')) {
      console.log(`  ❌ TASK THẤT BẠI: Lý do "${json.reason}" ở trang ${json.last_page}`);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: true }));
      return;
    }

    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Endpoint not found' }));
  });
});

server.listen(PORT, () => {
  console.log(`
=============================================================
🚀 MOCK SERVER BACKEND TEAM ĐANG CHẠY TẠI: http://localhost:${PORT}
=============================================================
Các endpoints đã sẵn sàng:
  - GET  http://localhost:${PORT}/api/crawl/tasks/pending
  - POST http://localhost:${PORT}/api/crawl/tasks/:id/status
  - POST http://localhost:${PORT}/api/crawl/tasks/:id/batches
  - POST http://localhost:${PORT}/api/crawl/tasks/:id/complete
  - POST http://localhost:${PORT}/api/crawl/tasks/:id/fail

👉 Trong Extension (Tab Trạm Cào API):
   Nhập Server API URL: http://localhost:${PORT}/api/crawl
   Nhập API Key: test-token-123
=============================================================
`);
});
