# crawler Shoppe

Extension Chrome Manifest V3 dùng để thu thập sản phẩm Shopee Việt Nam theo danh mục, từ khóa hoặc URL tìm kiếm.

Phiên bản hiện tại: **1.3.0**

## Tính năng

- Quét nhiều danh mục hoặc từ khóa trong cùng một phiên.
- Tự chuyển trang và chuyển sang mục tiếp theo.
- Hỗ trợ URL danh mục, URL tìm kiếm và bộ lọc có sẵn.
- Lưu checkpoint để dừng và tiếp tục đúng trang đang dở.
- Xuất dữ liệu ra Excel `.xlsx` hoặc CSV.
- Ghi nhật ký cảnh báo/lỗi và tải log JSON để chẩn đoán.
- Chế độ **Trạm Cào (Worker)** nhận task từ API hoặc Supabase và đồng bộ sản phẩm.
- Dữ liệu được lưu trên máy bằng Chrome Storage; không tải dữ liệu sang server trong chế độ thủ công.

## Cài đặt

Yêu cầu Chrome 120 trở lên.

1. Tải hoặc clone repository này.
2. Mở `chrome://extensions`.
3. Bật **Developer mode**.
4. Chọn **Load unpacked**.
5. Chọn thư mục gốc chứa `manifest.json`.
6. Mở trang `https://shopee.vn/`, đăng nhập nếu cần, rồi mở popup extension.

Không chọn thư mục `development/` hoặc chỉ một file ZIP; thư mục cài đặt phải chứa `manifest.json` ở cấp cao nhất.

## Sử dụng thủ công

1. Mở popup extension.
2. Chọn một hoặc nhiều danh mục; có thể nhập:
   - Từ khóa, ví dụ `áo thun nam`
   - URL danh mục Shopee
   - URL tìm kiếm có bộ lọc
3. Bấm **Bắt đầu quét**.
4. Mở tab Log để theo dõi trang, cảnh báo và lỗi.
5. Dùng **Dừng** để giữ dữ liệu và checkpoint; dùng **Tiếp tục** để chạy lại từ trang còn dở.
6. Xuất **Excel .xlsx** để có mỗi mục trong một sheet, hoặc **CSV** để có một bảng dữ liệu chung.

Nếu không chọn danh mục hay nhập nội dung, extension quét danh mục hoặc trang tìm kiếm đang mở trong tab hiện tại.

## Dữ liệu thu thập

Mỗi bản ghi gồm:

- Tên sản phẩm
- Giá hiển thị, giá VND, giá tối thiểu/tối đa
- Số đã bán và loại số bán
- URL sản phẩm và URL ảnh
- Mã shop và mã sản phẩm
- Danh mục hoặc từ khóa nguồn
- Trang xuất hiện đầu và thời điểm thu thập/cập nhật

Bản ghi trùng được loại theo cặp `shop_id + item_id`. Dữ liệu đọc được vẫn được lưu nếu trang còn ô đang tải; extension không chuyển trang khi chưa xác nhận được trang mới.

## Chế độ Trạm Cào (Worker)

Tab **Trạm Cào (API)** cho phép extension nhận task tự động và đẩy dữ liệu lên máy chủ team.

1. Nhập **Server API Base URL**.
2. Nhập Bearer/API key nếu máy chủ yêu cầu.
3. Bấm **Kiểm Tra Kết Nối**.
4. Bật công tắc Worker và bấm **Lưu Cấu Hình**.

Hai kiểu API được hỗ trợ:

### API backend tùy chỉnh

URL cơ sở được sử dụng với các endpoint:

```text
GET  /tasks/pending
POST /tasks/{taskId}/status
POST /tasks/{taskId}/batches
POST /tasks/{taskId}/complete
POST /tasks/{taskId}/fail
```

Request và response có header `Authorization: Bearer <API_KEY>` và `apikey: <API_KEY>` khi API key được cấu hình.

### Supabase

Nếu Server API Base URL chứa tên miền `supabase.co`, `supabase.in` hoặc `supabase.net`, extension sử dụng REST API cho:

- `crawl_tasks`: đọc task pending, cập nhật trạng thái và kết quả.
- `shopee_products`: chèn/cập nhật sản phẩm.

Ví dụ URL cần nhập:

```text
https://<project-ref>.supabase.co
```

Worker mặc định kiểm tra task mới mỗi 15 giây; popup cho phép chọn 10 giây, 30 giây hoặc 1 phút.

## Phát triển

Extension chạy trực tiếp, không cần build.

```bash
cd development
npm ci
npm test
```

Yêu cầu Node.js 20 trở lên.

Các file kiểm thử nằm trong `development/tests/`. Tài liệu kiểm chứng và giới hạn hiện tại nằm trong [KIEM-THU.md](KIEM-THU.md).

## Cập nhật extension

Không gỡ extension trong lúc muốn giữ dữ liệu cũ vì thao tác gỡ có thể xóa Chrome Storage.

1. Xuất dữ liệu cần giữ.
2. Dừng phiên quét đang chạy.
3. Cập nhật file trong thư mục extension đã cài.
4. Mở `chrome://extensions`, bấm **Reload** trên crawler Shoppe.
5. F5 tab Shopee.
6. Mở popup và bấm **Tiếp tục** nếu muốn hồi checkpoint.

## Quyền và bảo mật

Manifest yêu cầu:

- `storage`: lưu dữ liệu, checkpoint, log và cấu hình Worker.
- `tabs`: điều hướng và theo dõi tab Shopee.
- `alarms`: polling task Worker.
- `unlimitedStorage`: hỗ trợ phiên dữ liệu lớn.
- Host permission Shopee và các host HTTP/HTTPS cần thiết cho Worker.

Extension không đọc cookie, không chèn SDK/CDN từ bên thứ ba và không gửi dữ liệu tới server trong chế độ thủ công.

## Xử lý sự cố

- **0 sản phẩm:** F5 tab Shopee sau khi cài extension và chờ trang tải xong.
- **Nút chuyển trang không hoạt động:** kiểm tra tab Log, xử lý CAPTCHA/đăng nhập thủ công rồi bấm Tiếp tục.
- **Ô chờ tải:** extension chờ tối đa 3 phút mỗi trang. Không coi trang hoàn tất nếu còn thiếu dữ liệu bắt buộc.
- **Không xác nhận được trang mới:** extension giữ checkpoint và không đánh dấu trang hoàn tất.
- **Worker không nhận task:** kiểm tra URL, API key, định dạng task và kết quả **Kiểm Tra Kết Nối**.

Giá và dữ liệu Shopee có thể thay đổi theo thời gian, biến thể, voucher hoặc cấu trúc trang. Đây là công cụ thu thập quan sát; không đảm bảo tạo ra ảnh chụp toàn bộ sàn.
