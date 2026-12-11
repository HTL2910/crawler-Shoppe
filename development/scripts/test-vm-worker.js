const helper = require('./instabox-helper.js');

const MACHINE_ID = 'm_agqxwml5s7dchyqzywimkgnfry';

const remoteCode = `
async function test() {
  const targets = await fetch('http://localhost:9222/json').then(r => r.json());
  const sw = targets.find(t => t.url && t.url.includes('background.js'));
  console.log('Extension SW found:', !!sw, sw?.id);
  if (!sw) return;

  const ws = new WebSocket(sw.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.onopen = () => resolve();
    ws.onerror = (e) => reject(e);
  });

  function evaluate(expr) {
    return new Promise((resolve) => {
      const id = Math.floor(Math.random() * 100000);
      const onMsg = (msg) => {
        const data = JSON.parse(msg.data);
        if (data.id === id) {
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

  const status = await evaluate('(async () => await controller.handle({ type: "STATUS" }))()');
  const s = status?.state;
  console.log('Controller status:', s?.status, '| Phase:', s?.phase, '| ExpectedPage:', s?.expectedPage);
  console.log('Rows collected:', s?.rows?.length);
  console.log('Note:', s?.note);
  console.log('--- Logs ---');
  for (const log of (s?.logs || []).slice(-10)) {
    console.log('[' + log.time + '] [' + log.level + '] [' + log.code + '] ' + log.message, log.details || '');
  }

  ws.close();
}

test().catch(console.error);
`;

async function run() {
  await helper.execCommand(MACHINE_ID, `cat << 'EOF' > /data/home/crawler/test-worker.mjs\n${remoteCode}\nEOF`);
  const res = await helper.execCommand(MACHINE_ID, 'node /data/home/crawler/test-worker.mjs');
  console.log(res.data?.stdout || res.raw);
  if (res.data?.stderr) console.error(res.data.stderr);
}

run().catch(console.error);
