/**
 * Script điều khiển cào Shopee trên InstaBox và tự động đẩy dữ liệu về Supabase
 * Sử dụng: node development/scripts/trigger-vm-crawl.js "tỏi lý sơn" 1
 */
const helper = require('./instabox-helper.js');

const MACHINE_ID = 'm_agqxwml5s7dchyqzywimkgnfry';
const KEYWORD = process.argv[2] || 'tỏi lý sơn';
const MAX_PAGES = parseInt(process.argv[3] || '1', 10);

const runnerScript = `
async function run() {
  const keyword = process.argv[2] || 'tỏi lý sơn';
  const maxPages = parseInt(process.argv[3] || '1', 10);
  console.log('Bắt đầu cào từ khóa:', keyword, '- Số trang tối đa:', maxPages);

  const targets = await fetch('http://localhost:9222/json').then(r => r.json());
  let shopeeTab = targets.find(t => t.type === 'page' && t.url && t.url.includes('shopee.vn'));
  if (!shopeeTab) {
    console.log('Mở tab Shopee mới...');
    shopeeTab = await fetch('http://localhost:9222/json/new?https://shopee.vn', { method: 'PUT' }).then(r => r.json());
    await new Promise(r => setTimeout(r, 3000));
  }

  const sw = targets.find(t => t.url && t.url.includes('background.js'));
  if (!sw) {
    console.error('Không tìm thấy Service Worker của Extension!');
    return;
  }

  const ws = new WebSocket(sw.webSocketDebuggerUrl);
  await new Promise(r => { ws.onopen = r; });

  function evaluate(expr) {
    return new Promise((resolve, reject) => {
      const id = Math.floor(Math.random() * 100000);
      const timer = setTimeout(() => reject(new Error('Eval timeout: ' + expr)), 60000);
      const onMsg = (msg) => {
        const data = JSON.parse(msg.data);
        if (data.id === id) {
          clearTimeout(timer);
          ws.removeEventListener('message', onMsg);
          resolve(data.result?.result?.value);
        }
      };
      ws.addEventListener('message', onMsg);
      ws.send(JSON.stringify({
        id,
        method: 'Runtime.evaluate',
        params: { expression: expr, awaitPromise: true, returnByValue: true }
      }));
    });
  }

  console.log('Gửi lệnh cào đến Controller...');
  const startExpr = \`
    (async () => {
      const tabs = await chrome.tabs.query({ url: ['https://shopee.vn/*', 'https://www.shopee.vn/*'] });
      let tab = tabs[0];
      if (!tab) {
        tab = await chrome.tabs.create({ url: 'https://shopee.vn', active: false });
        await new Promise(r => setTimeout(r, 3000));
      }
      return await controller.handle({
        type: 'START',
        tabId: tab.id,
        categories: [\${JSON.stringify(keyword)}],
        replace: true,
        syncTask: {
          id: 'manual_' + Date.now(),
          keyword: \${JSON.stringify(keyword)},
          max_pages: \${maxPages}
        }
      });
    })()
  \`;

  const startRes = await evaluate(startExpr);
  console.log('Controller START result:', JSON.stringify(startRes, null, 2));

  // Poll status for up to 90 seconds
  const startWait = Date.now();
  while (Date.now() - startWait < 90000) {
    await new Promise(r => setTimeout(r, 4000));
    const status = await evaluate('(async () => await controller.handle({ type: \"STATUS\" }))()');
    const s = status?.state;
    console.log(\`Trạng thái: \${s?.status} | Trang: \${s?.expectedPage || 0} | Đã cào: \${s?.rows?.length || 0} sản phẩm\`);
    if (s?.status === 'completed' || s?.status === 'error' || s?.status === 'stopped') {
      console.log('Tiến trình kết thúc với trạng thái:', s?.status);
      if (s?.note) console.log('Ghi chú:', s.note);
      break;
    }
  }

  ws.close();
}

run().catch(console.error);
`;

async function main() {
  console.log(`🚀 Đang gửi script cào từ khóa "${KEYWORD}" lên máy InstaBox...`);
  await helper.execCommand(MACHINE_ID, `cat << 'EOF' > /data/home/crawler/trigger-crawl.mjs\n${runnerScript}\nEOF`);
  console.log('⏳ Đang chạy trigger-crawl.mjs trên máy ảo (có thể mất 30-60 giây)...');
  const res = await helper.execCommand(MACHINE_ID, `node /data/home/crawler/trigger-crawl.mjs "${KEYWORD}" ${MAX_PAGES}`);
  console.log('=== KẾT QUẢ TỪ MÁY ẢO ===');
  console.log(res.data?.stdout || res.raw);
  if (res.data?.stderr) console.error('Stderr:', res.data.stderr);
}

main().catch(console.error);
