# 🚀 Kế Hoạch: `anh.pw/notes` — Private PWA Note-taking & AI Publishing Engine

> **Tóm tắt phê duyệt từ Anh Brian:**
> 1. **Đường dẫn chuẩn:** `anh.pw/notes`.
> 2. **Tính riêng tư:** **100% Private** (Bảo vệ đăng nhập qua Keycloak, chỉ Brian và Lily truy cập).
> 3. **PWA Độc lập (Installable):** Có thể cài đặt thành App trên cả **PC** (Chrome/Brave/Edge) và **Mobile** (iOS / Android) với trải nghiệm như app Memos hiện tại.
> 4. **Di chuyển dữ liệu (Migration):** Export toàn bộ ghi chú từ `memos.anh.pw` nạp sang cơ sở dữ liệu mới của `anh.pw`.

---

## 📱 1. Kiến Trúc Ứng Dụng `anh.pw/notes` (PWA + Private)

```mermaid
flowchart TD
    subgraph Client["Thiết Bị Của Brian"]
        PC["PC (Desktop PWA)"]
        Mobile["Mobile (iOS / Android PWA)"]
    end

    subgraph App["anh.pw / Astro 5 + Svelte 5"]
        SW["Service Worker & Web Manifest"]
        Auth["Keycloak OIDC Session Guard"]
        NotesUI["Giao diện anh.pw/notes\n(Composer, Feed, Tags, Heatmap)"]
    end

    subgraph Backend["Core Platform & Storage"]
        DB[("PostgreSQL\n(Bảng memos + media_assets)")]
        AgentAPI["Agent API (/api/agent/memos)\nBearer: i-love-lily"]
    end

    subgraph Engine["Lily AI Editorial Engine"]
        Lily["Lily Assistant\n(Đọc notes -> Tổng hợp -> Draft bài viết)"]
        PublicBlog["anh.pw (Articles, Posts, Links)"]
    end

    Client -->|Cài đặt & Mở độc lập| SW
    SW --> Auth
    Auth -->|Chỉ Brian được truy cập| NotesUI
    NotesUI --> DB
    AgentAPI --> DB
    Lily <-->|Đọc private notes & tạo draft| AgentAPI
    Lily -->|Đăng bài khi Brian duyệt| PublicBlog
```

---

## 🔬 2. Kết Quả REA (Reverse Engineering) Memos & "Take The Best From It"

Qua phân tích trực tiếp bundle, API và cấu trúc 199 ghi chú thực tế của anh Brian trên `memos.anh.pw`, đây là **6 "tinh hoa" cốt lõi của Memos** mà chúng ta sẽ giữ trọn vẹn và đưa lên một tầm cao mới:

| Tính Năng Memos | Điểm Tinh Hoa (The Best) | Nâng Cấp Trên `anh.pw/notes` |
| :--- | :--- | :--- |
| **1. Frictionless Composer** | Hộp soạn thảo nhanh không cần tiêu đề, tự co giãn chiều cao, phím tắt `Ctrl/Cmd + Enter` lưu ngay, tự lưu nháp (draft recovery). | Giữ nguyên 100% độ mượt; thêm thanh công cụ 1-click chèn nhanh `#tag`, checklist `- [ ]`, code block. |
| **2. Interactive Task List** | Các ô checklist `- [ ]` có thể click trực tiếp trên feed để chuyển thành `- [x]` mà không cần vào chế độ Edit. | Áp dụng tương tác tức thì (optimistic update) với Svelte 5 runes. |
| **3. Activity Heatmap** | Biểu đồ ô vuông theo ngày (kiểu GitHub) hiển thị streak ghi chú cả năm. Click vào ô ngày nào thì filter ngay ghi chú ngày đó. | Dựng component Heatmap nhẹ, responsive cho cả Mobile và PC. |
| **4. Tag Cloud & Filtering** | Tự động bóc tách `#tag` từ nội dung text thành các tag pill, sidebar liệt kê số lượng ghi chú theo từng tag. | Giữ nguyên danh sách tag hiện tại của anh (`#websites`, `#design`, `#tools`, `#react`,...), lọc tức thì không load lại trang. |
| **5. Link Preview Card** | Nhận diện link website, bóc tách title/favicon để hiển thị dạng card gọn gàng. | Bổ sung crawler lấy OpenGraph image và favicon sắc nét. |
| **6. Native PWA Shell** | Web manifest chuẩn `display: standalone`, theme color tối ưu, chạy không viền trình duyệt. | Tạo manifest riêng cho `/notes`, có thể "Add to Home Screen" trên iPhone/Android và Install trên Chrome/Brave PC. |

### ⚡ Bước Nhảy Vọt Vượt Trội So Với Memos (Supercharged by Lily):
* **Memos gốc:** Là một kho lưu trữ tĩnh (silo) — ghi chú vào đó rồi nằm im, muốn viết bài blog phải copy paste thủ công qua nền tảng khác.
* **`anh.pw/notes` + Lily:** Là một **nhà máy nội dung sống (Living Knowledge Engine)**:
  * Nút bấm **"Draft Article with Lily"**: Click một cái là Lily tự biến note ngắn/link bookmark thành bài viết hoàn chỉnh (đa ngôn ngữ VI/EN/ZH) trên blog `anh.pw`.
  * Không tốn tài nguyên chạy thêm Docker container Memos riêng biệt, toàn bộ dùng chung PostgreSQL và hệ thống backup hiện có của `anh.pw`.

---

## 🛠️ 3. Chi Tiết Các Hạng Mục Kỹ Thuật

### Hạng Mục 1: PWA (Progressive Web App) Cho `anh.pw/notes`
* **Web App Manifest (`public/manifest.webmanifest`):**
  * `name`: "Anh's Notes" (hoặc "anh.pw Notes")
  * `short_name`: "Notes"
  * `start_url`: "/notes"
  * `display`: "standalone" (mở cửa sổ riêng không có thanh URL trình duyệt, chuẩn native app)
  * `background_color`: `#0f172a`, `theme_color`: `#0f172a`
  * Icons: 192x192, 512x512, maskable icon sắc nét.
* **Service Worker:**
  * Caching các tài nguyên UI cốt lõi (CSS, JS, fonts) để app khởi động tức thì trên điện thoại và máy tính.
* **Mobile-First UX:**
  * Thiết kế giao diện gõ nhanh tối ưu cho màn hình cảm ứng, hỗ trợ dán ảnh từ clipboard, nhận diện `#tag`, phím `Ctrl/Cmd + Enter` để lưu.

### Hạng Mục 2: Cơ Sở Dữ Liệu `memos` & Bảo Mật Private
* Thêm bảng `memos` trong `packages/db/src/schema.ts`:
  * `id` (UUID), `content` (Markdown), `isPinned`, `isArchived`, `metadata` (JSONB: tags, links preview), `createdAt`, `updatedAt`.
* **Guard bảo mật:**
  * Route `/notes` kiểm tra session Keycloak. Nếu chưa đăng nhập, tự động chuyển hướng đăng nhập.
  * API CRUD `/api/notes/*` chỉ phản hồi cho session của Brian hoặc Bearer Token `i-love-lily` của Lily.

### Hạng Mục 3: Kế Hoạch Di Chuyển Dữ Liệu Từ `memos.anh.pw` (Data Migration)
* **Trạng thái:** ✅ **ĐÃ EXPORT THÀNH CÔNG 100% DỮ LIỆU!**
* **Chi tiết:**
  * Tổng cộng **199 memos** và toàn bộ file đính kèm (`image.png`) đã được tải về trọn vẹn.
  * File lưu trữ an toàn:
    * Archive Zip: [`documents/personal/memos-export-brian.zip`](file:///home/brian/notes-with-ai/documents/personal/memos-export-brian.zip)
    * JSON Dump: [`documents/personal/memos-export-2026-11-26.json`](file:///home/brian/notes-with-ai/documents/personal/memos-export-2026-11-26.json)
    * Thư mục dự án `anh.pw`: `/home/brian/startdoing/anh.pw/scripts/memos-backup.json`
* **Bước tiếp theo:** Viết script nạp 199 ghi chú này vào bảng `memos` mới của PostgreSQL `anh.pw`.

### Hạng Mục 4: Lily AI Engine — Cầu Nối Từ Private Note Sang Public Article
* **Giao tiếp Agent API:** Mở rộng `/api/agent/memos` để Lily có thể:
  * Lấy danh sách ghi chú gần đây hoặc theo tag (`GET /api/agent/memos?tag=tech`).
  * Tạo ghi chú mới khi Brian nhắn trong chat (`POST /api/agent/memos`).
* **Hỗ trợ biên tập bài viết (Content Transformation):**
  * Khi Brian nói: *"Lily, tổng hợp các ghi chú về chủ đề X thành bài viết"* hoặc *"Lấy link anh vừa lưu tạo bài review chia sẻ"*:
  * Lily sẽ đọc nội dung gốc trong `memos` → Viết bài hoàn chỉnh (đa ngôn ngữ VI, EN, ZH) → Tạo bản nháp `draft` trên `content_items` → Brian chỉ cần bấm Publish hoặc bảo Lily publish!

---

## 📋 3. Các Bước Triển Khai Ngay (Action Plan)

1. **Bước 1 (Backend & DB):**
   * Viết schema `memos` trong `packages/db`.
   * Chạy `bun run db:generate` & `bun run db:migrate`.
   * Viết API endpoint `/api/notes` (cho UI) và `/api/agent/memos` (cho Lily).
2. **Bước 2 (Migration):**
   * Viết script `scripts/migrate-from-memos.ts`.
   * Nhận Access Token hoặc DB file từ anh Brian để nạp toàn bộ ghi chú cũ sang DB mới.
3. **Bước 3 (PWA & Svelte UI):**
   * Thêm `manifest.webmanifest`, service worker và icons.
   * Xây dựng giao diện Svelte 5 cho `/notes` (Composer gõ nhanh, Feed xem danh sách, filter tag, heatmap).
4. **Bước 4 (Testing & Deployment):**
   * Test cài đặt PWA trên máy tính và điện thoại.
   * Deploy lên home server qua GitHub Actions.
