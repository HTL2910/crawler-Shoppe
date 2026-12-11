const helper = require('./instabox-helper.js');

const MACHINE_ID = 'm_agqxwml5s7dchyqzywimkgnfry';

const remoteCode = `
async function checkTabUrl() {
  const targets = await fetch('http://localhost:9222/json').then(r => r.json());
  const shopeeTabs = targets.filter(t => t.type === 'page' && t.url && t.url.includes('shopee.vn'));
  console.log('Shopee tabs:', shopeeTabs.map(t => ({ id: t.id, url: t.url, title: t.title })));
}

checkTabUrl().catch(console.error);
`;

async function run() {
  await helper.execCommand(MACHINE_ID, `cat << 'EOF' > /data/home/crawler/check-url.mjs\n${remoteCode}\nEOF`);
  const res = await helper.execCommand(MACHINE_ID, 'node /data/home/crawler/check-url.mjs');
  console.log(res.data?.stdout || res.raw);
}

run().catch(console.error);
