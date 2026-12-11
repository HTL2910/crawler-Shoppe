const helper = require('./instabox-helper.js');

const MACHINE_ID = 'm_agqxwml5s7dchyqzywimkgnfry';

const remoteCode = `
async function nav() {
  const targets = await fetch('http://localhost:9222/json').then(r => r.json());
  const shopeeTab = targets.find(t => t.type === 'page' && t.url && t.url.includes('shopee.vn'));
  if (shopeeTab) {
    const ws = new WebSocket(shopeeTab.webSocketDebuggerUrl);
    await new Promise(r => { ws.onopen = r; });
    ws.send(JSON.stringify({
      id: 1,
      method: 'Page.navigate',
      params: { url: 'https://shopee.vn' }
    }));
    await new Promise(r => setTimeout(r, 4000));
    ws.close();
  }
}

nav().catch(console.error);
`;

async function run() {
  await helper.execCommand(MACHINE_ID, `cat << 'EOF' > /data/home/crawler/nav-home.mjs\n${remoteCode}\nEOF`);
  const res = await helper.execCommand(MACHINE_ID, 'node /data/home/crawler/nav-home.mjs');
  console.log(res.data?.stdout || res.raw);
}

run().catch(console.error);
