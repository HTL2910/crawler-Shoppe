const fs = require('fs');
const path = require('path');

function getApiKey() {
  const envPath = path.resolve(__dirname, '../../.env');
  if (!fs.existsSync(envPath)) throw new Error('.env file not found');
  const env = fs.readFileSync(envPath, 'utf8');
  const m = env.match(/INSTABOX_API_KEY=([^\r\n]+)/);
  if (!m) throw new Error('INSTABOX_API_KEY not found in .env');
  return m[1].trim();
}

const API_KEY = getApiKey();
const BASE_URL = 'https://api.instabox.sh';

async function request(endpoint, options = {}) {
  const url = BASE_URL + endpoint;
  const res = await fetch(url, {
    ...options,
    headers: {
      'X-API-Key': API_KEY,
      'Content-Type': 'application/json',
      ...(options.headers || {})
    }
  });
  const text = await res.text();
  try {
    return { ok: res.ok, status: res.status, data: JSON.parse(text) };
  } catch {
    return { ok: res.ok, status: res.status, raw: text };
  }
}

async function listMachines() {
  return request('/v1/machines');
}

async function getMachine(id) {
  return request(`/v1/machines/${id}`);
}

async function resumeMachine(id) {
  return request(`/v1/machines/${id}/resume`, {
    method: 'POST',
    headers: { 'Idempotency-Key': 'resume_' + Date.now() }
  });
}

async function startMachine(id) {
  return request(`/v1/machines/${id}/start`, {
    method: 'POST',
    headers: { 'Idempotency-Key': 'start_' + Date.now() }
  });
}

async function execCommand(id, cmd) {
  return request(`/v1/machines/${id}/exec`, {
    method: 'POST',
    body: JSON.stringify({ cmd })
  });
}

async function getDesktopUrl(id) {
  return request(`/v1/machines/${id}/desktop/stream`, {
    method: 'POST',
    body: JSON.stringify({ viewOnly: false, ttlSeconds: 7200 })
  });
}

async function uploadFile(id, remotePath, localBuffer) {
  const uploadRes = await request(`/v1/machines/${id}/files/upload-url`, {
    method: 'POST',
    body: JSON.stringify({ path: remotePath, parents: true })
  });
  if (!uploadRes.ok) throw new Error('Failed to get upload URL: ' + JSON.stringify(uploadRes));
  const putUrl = uploadRes.data.url;
  const putRes = await fetch(putUrl, {
    method: 'PUT',
    body: localBuffer,
    headers: { 'Content-Type': 'application/octet-stream' }
  });
  if (!putRes.ok) throw new Error('PUT upload failed: ' + putRes.status);
  return { ok: true };
}

module.exports = {
  listMachines,
  getMachine,
  resumeMachine,
  startMachine,
  execCommand,
  getDesktopUrl,
  uploadFile
};

if (require.main === module) {
  const action = process.argv[2] || 'list';
  (async () => {
    if (action === 'list') {
      const res = await listMachines();
      console.log('Machines:', JSON.stringify(res.data, null, 2));
    } else if (action === 'resume') {
      const id = process.argv[3];
      const res = await resumeMachine(id);
      console.log('Resume:', JSON.stringify(res, null, 2));
    } else if (action === 'exec') {
      const id = process.argv[3];
      const cmd = process.argv.slice(4).join(' ');
      const res = await execCommand(id, cmd);
      console.log('Exec:', JSON.stringify(res, null, 2));
    } else if (action === 'desktop') {
      const id = process.argv[3];
      const res = await getDesktopUrl(id);
      console.log('Desktop URL:', JSON.stringify(res, null, 2));
    }
  })().catch(console.error);
}
