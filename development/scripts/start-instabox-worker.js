/**
 * Script điều khiển Trạm Cào Shopee trên InstaBox Cloud
 * Chạy lệnh: node development/scripts/start-instabox-worker.js
 */
const fs = require('fs');
const path = require('path');
const helper = require('./instabox-helper.js');

const MACHINE_ID = 'm_agqxwml5s7dchyqzywimkgnfry';

async function main() {
  console.log('🚀 Đang kiểm tra trạng thái máy InstaBox (4 vCPU, 8 GiB RAM, 20 GiB Disk)...');
  const mRes = await helper.getMachine(MACHINE_ID);
  if (!mRes.ok) {
    console.error('Lỗi lấy thông tin máy:', mRes);
    return;
  }
  const m = mRes.data;
  console.log(`📌 Trạng thái hiện tại: [${m.state}] - Template: ${m.template?.id}`);

  if (m.state === 'suspended' || m.state === 'stopped') {
    console.log('⏳ Đang đánh thức (resume/start) máy ảo...');
    await helper.resumeMachine(MACHINE_ID);
    // Chờ 5s cho máy sẵn sàng
    for (let i = 0; i < 6; i++) {
      await new Promise(r => setTimeout(r, 2000));
      const check = await helper.getMachine(MACHINE_ID);
      if (check.data?.state === 'running' && check.data?.runtime?.ready) {
        console.log('✅ Máy ảo đã sẵn sàng (running)!');
        break;
      }
    }
  }

  // Đồng bộ bản crawler mới nhất lên máy ảo
  const zipPath = path.resolve(__dirname, '../../crawler-Shoppe-v1.3.0.zip');
  if (fs.existsSync(zipPath)) {
    console.log('📦 Đang đồng bộ crawler v1.3.0 lên /data/home/crawler...');
    const zipBuf = fs.readFileSync(zipPath);
    await helper.uploadFile(MACHINE_ID, '/data/home/crawler.zip', zipBuf);
    await helper.execCommand(MACHINE_ID, 'mkdir -p /data/home/crawler && unzip -qo /data/home/crawler.zip -d /data/home/crawler');
    console.log('✅ Đã đồng bộ mã nguồn crawler v1.3.0 thành công!');
  }

  // Kiểm tra Chromium đang chạy chưa
  const psCheck = await helper.execCommand(MACHINE_ID, 'ps aux | grep "[c]hromium"');
  if (!psCheck.data?.stdout) {
    console.log('🌐 Đang khởi chạy Chromium với Extension v1.3.0...');
    await helper.execCommand(MACHINE_ID, 'nohup env DISPLAY=:1 chromium --no-sandbox --load-extension=/data/home/crawler --user-data-dir=/data/home/chrome-profile https://shopee.vn > /data/home/chromium.log 2>&1 &');
    console.log('✅ Chromium đã khởi chạy!');
  } else {
    console.log('🌐 Chromium đã đang chạy trên máy ảo.');
  }

  // Lấy link Desktop điều khiển trực tiếp
  console.log('🔗 Đang tạo link điều khiển màn hình máy ảo (Interactive Desktop Stream)...');
  const dRes = await helper.getDesktopUrl(MACHINE_ID);
  if (dRes.ok && dRes.data?.url) {
    console.log(`
=============================================================================
🎉 TRẠM CÀO SHOPEE TRÊN INSTABOX CLOUD ĐÃ SẴN SÀNG!
=============================================================================
🖥️ LINK MÀN HÌNH ĐIỀU KHIỂN TRỰC TIẾP (Bấm để xem và điều khiển chuột/phím):
👉 ${dRes.data.url}

📌 LƯU Ý KHI TRUY CẬP:
  1. Mở link trên bằng trình duyệt của bạn (Chrome, Cốc Cốc, Edge...).
  2. Bạn sẽ thấy ngay giao diện Shopee đang mở trên màn hình Linux.
  3. Nếu Shopee hiện yêu cầu trượt mảnh ghép (Slide CAPTCHA), hãy dùng chuột kéo trượt trên màn hình để xác minh 1 lần.
  4. Bấm vào icon Extension "crawler Shoppe" trên thanh công cụ Chromium để cấu hình Worker Mode kết nối tới website của team bạn!
=============================================================================
`);
  } else {
    console.error('Không lấy được link desktop:', dRes);
  }
}

main().catch(console.error);
