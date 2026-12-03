# Redmine MCP Server

MCP (Model Context Protocol) server giúp AI (như Claude, Cursor, v.v.) có thể đọc trực tiếp các dự án, danh sách task từ Redmine của bạn, hỗ trợ đọc chi tiết mô tả và tạo các subtasks (phân rã task) trực tiếp trên Redmine.

## Các tính năng (Tools) hỗ trợ
1. `list_projects`: Xem danh sách toàn bộ các dự án trên Redmine.
2. `list_project_issues`: Xem tất cả issues/tasks trong một dự án theo ID.
3. `get_issue_details`: Xem chi tiết một issue (bao gồm đầy đủ mô tả công việc và các subtasks con hiện tại).
4. `create_subtask`: Tạo một subtask mới làm con của một task cha chỉ định.

---

## Cấu hình

Server hỗ trợ 2 chế độ chạy:
1. **Mock Mode (Mặc định):** Nếu không cấu hình `.env`, server sẽ tự động dùng dữ liệu giả lập giống hệt dự án **"Hệ thống Lý lịch Khoa học"** và các task con từ hình ảnh mô tả bạn đã cung cấp. Điều này giúp bạn dễ dàng chạy test thử quy trình phân tích mà không cần kết nối thật.
2. **Real Mode (Kết nối thật):** Kết nối trực tiếp đến Redmine thật của bạn qua API.

Để kết nối với Redmine thật, hãy chỉnh sửa file `.env` tại thư mục gốc:

```env
REDMINE_URL=http://redmine.cua-ban.com
REDMINE_API_KEY=api_key_cua_ban_lay_trong_tai_khoan_redmine
```

---

## Cài đặt & Build

Chạy các lệnh sau tại thư mục `/Users/admin/Desktop/tindinh00/Redmine` để cài đặt dependencies và compile mã nguồn TypeScript:

```bash
# Cài đặt dependencies
npm install

# Build dự án
npm run build
```

---

## Tích hợp vào các MCP Client

### 1. Cursor
1. Mở Cursor, truy cập **Settings** (biểu tượng bánh răng ở góc trên bên phải) -> **Features** -> **MCP**.
2. Nhấp vào **+ Add New MCP Server**.
3. Điền cấu hình:
   - **Name:** `Redmine`
   - **Type:** `command`
   - **Command:** `node /Users/admin/Desktop/tindinh00/Redmine/build/index.js`
4. Lưu lại. Trạng thái hiển thị màu xanh lá là kết nối thành công.

### 2. Claude Desktop
Mở hoặc tạo file cấu hình Claude Desktop tại đường dẫn:
`~/Library/Application Support/Claude/claude_desktop_config.json`

Thêm cấu hình server này vào khóa `mcpServers`:

```json
{
  "mcpServers": {
    "redmine": {
      "command": "node",
      "args": [
        "/Users/admin/Desktop/tindinh00/Redmine/build/index.js"
      ],
      "env": {
        "REDMINE_URL": "http://redmine.cua-ban.com",
        "REDMINE_API_KEY": "your_api_key_here"
      }
    }
  }
}
```

---

## Thử nghiệm cục bộ (Kiểm thử)
Bạn có thể chạy thử script giả lập client gửi nhận JSON-RPC để kiểm tra phản hồi từ server:
```bash
npx ts-node scratch/test-mcp-server.ts
```
 Dữ liệu khi tạo subtask ở chế độ Mock sẽ được lưu tạm thời trong RAM của tiến trình server đó.
