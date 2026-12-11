const fs = require('fs');
const path = require('path');
const helper = require('./instabox-helper.js');

const MACHINE_ID = 'm_agqxwml5s7dchyqzywimkgnfry';
const zipPath = path.resolve(__dirname, '../../crawler-Shoppe-v1.3.0.zip');

async function deploy() {
  console.log('📦 Uploading updated crawler-Shoppe-v1.3.0.zip...');
  const zipBuf = fs.readFileSync(zipPath);
  await helper.uploadFile(MACHINE_ID, '/data/home/crawler.zip', zipBuf);
  console.log('📂 Unzipping on InstaBox...');
  await helper.execCommand(MACHINE_ID, 'unzip -qo /data/home/crawler.zip -d /data/home/crawler');
  console.log('🔄 Restarting Chromium...');
  await helper.execCommand(MACHINE_ID, 'pkill -9 -f chromium');
  await new Promise(r => setTimeout(r, 2000));
  await helper.execCommand(MACHINE_ID, 'nohup env DISPLAY=:1 chromium --no-sandbox --remote-debugging-port=9222 --load-extension=/data/home/crawler --user-data-dir=/data/home/chrome-profile https://shopee.vn > /data/home/chromium.log 2>&1 &');
  await new Promise(r => setTimeout(r, 4000));
  console.log('✅ Chromium restarted successfully with updated extension!');
}

deploy().catch(console.error);
