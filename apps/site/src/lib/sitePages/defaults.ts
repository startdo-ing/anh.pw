import type { Locale } from "../i18n/locale"
import { MESSAGES, type MessageKey } from "../i18n/messages"
import type { SitePageKey } from "../models/sitePages"

export interface SitePageFields {
  eyebrow: string | null
  title: string
  lede: string | null
  body: string
}

function t(locale: Locale, key: MessageKey): string {
  return MESSAGES[locale][key]
}

function aboutBody(locale: Locale): string {
  const tagsLabel = t(locale, "nav.tags")
  return [
    `## ${t(locale, "about.whatLivesHere")}`,
    "",
    `${t(locale, "about.whatLivesHereBody1")}[${tagsLabel}](/tags)${t(locale, "about.whatLivesHereBody2")}`,
    "",
    `## ${t(locale, "about.wip")}`,
    "",
    t(locale, "about.wipBody"),
  ].join("\n")
}

function affiliateBody(locale: Locale): string {
  return [
    `## ${t(locale, "affiliate.what")}`,
    "",
    t(locale, "affiliate.whatBody"),
    "",
    `## ${t(locale, "affiliate.cost")}`,
    "",
    t(locale, "affiliate.costBody"),
    "",
    `## ${t(locale, "affiliate.independence")}`,
    "",
    t(locale, "affiliate.independenceBody"),
  ].join("\n")
}

function legalBody(locale: Locale): string {
  const affiliateLabel = t(locale, "nav.affiliate")
  const aboutLabel = t(locale, "nav.about")
  return [
    `## ${t(locale, "legal.site")}`,
    "",
    t(locale, "legal.siteBody"),
    "",
    `## ${t(locale, "legal.ownership")}`,
    "",
    t(locale, "legal.ownershipBody"),
    "",
    `## ${t(locale, "legal.comments")}`,
    "",
    t(locale, "legal.commentsBody"),
    "",
    `## ${t(locale, "legal.warranties")}`,
    "",
    t(locale, "legal.warrantiesBody"),
    "",
    `## ${t(locale, "legal.liability")}`,
    "",
    t(locale, "legal.liabilityBody"),
    "",
    `## ${t(locale, "legal.links")}`,
    "",
    `${t(locale, "legal.linksBody1")}[${affiliateLabel}](/affiliate)${t(locale, "legal.linksBody2")}`,
    "",
    `## ${t(locale, "legal.changes")}`,
    "",
    t(locale, "legal.changesBody"),
    "",
    `## ${t(locale, "legal.contact")}`,
    "",
    `${t(locale, "legal.contactBody1")}[${aboutLabel}](/about)${t(locale, "legal.contactBody2")}`,
  ].join("\n")
}

function featuresBody(locale: Locale): string {
  if (locale === "vi") {
    return [
      "## 1. Dòng nội dung hợp nhất & 7 định dạng gốc",
      "",
      "- **7 định dạng**: Bài ngắn (`post`), bài dài (`article`), trích dẫn (`quote`), liên kết (`link`), hình ảnh (`image`), đoạn mã (`code`), video (`video`).",
      "- **Trạng thái linh hoạt**: Nháp, hẹn giờ tự động đăng (`scheduled`), công khai, ẩn danh mục (`unlisted`), và khóa mật khẩu Argon2id (`protected`).",
      "- **Điều hướng nhanh**: Bố cục 1–3 cột, rạp phim (`Films`), biểu đồ nhiệt 365 ngày (`/daily/YYYY-MM-DD`), và chuyển hướng 301 tự động khi đổi slug.",
      "",
      "## 2. Ghi chú cá nhân & Vườn tri thức",
      "",
      "- **Tiến hóa tri thức**: Ghi chú phát triển theo mức độ trưởng thành (`Seedling` → `Budding` → `Evergreen`) và có thể chuyển thành bài viết CMS bằng AI.",
      "- **Không gian làm việc**: Phân tách Space, khóa mã PIN 4 chữ số phía client, danh sách tác vụ dạng bảng/kéo thả, lịch, tệp đính kèm, thùng rác mềm và dán ảnh trực tiếp từ clipboard.",
      "- **Đồ thị tri thức**: Liên kết hai chiều (`[[ref]]`), backlinks tự động, thẻ xem trước khi rê chuột và ngăn đọc nhanh.",
      "",
      "## 3. AI có căn cứ & Web sẵn sàng cho Agent",
      "",
      "- **Ask anh.pw (`/ask`)**: Hỏi đáp ngữ nghĩa (RAG) chỉ dựa trên bài viết và ghi chú công khai, kèm trích dẫn nhấp mở trực tiếp.",
      "- **Đàm phán nội dung Markdown**: Mọi bài viết, trích dẫn, ghi chú công khai và trang hệ thống trả về Markdown sạch có YAML frontmatter qua `Accept: text/markdown` hoặc `?format=md`.",
      "- **Khám phá & Điều khiển**: `/llms.txt`, REST API có OpenAPI 3.1 (`/api/agent/openapi.json`), máy chủ MCP, token Bearer phân quyền và WebMCP (`@ui-sdk/svelte/agent`).",
      "",
      "## 4. Personal OS, POSSE & Tự vận hành",
      "",
      "- **Personal OS**: Trang `/now` tổng hợp tự động ghi chú `#now` + sách đang đọc, `/shelf` quản lý sách/video/khóa học gắn với ghi chú.",
      "- **POSSE & Tin cậy cộng đồng**: Đăng chéo 𝕏, Facebook, Zalo OA, LinkedIn; duyệt bình luận 1 chạm qua Telegram Bot và tự động duyệt sau 3 bình luận hợp lệ.",
      "- **Hạ tầng độc lập**: Bun, Astro SSR, Svelte 5, PostgreSQL + Drizzle ORM, Cloudflare R2 CDN, Keycloak OIDC hai lớp, Caddy reverse proxy và ảnh OG động bằng Resvg.",
    ].join("\n")
  }
  if (locale === "zh") {
    return [
      "## 1. 统一时间流与 7 种原生内容形态",
      "",
      "- **7 种形态**：短动态 (`post`)、长文章 (`article`)、摘录 (`quote`)、书签链接 (`link`)、影像 (`image`)、代码片段 (`code`)、视频 (`video`)。",
      "- **灵活可见性**：草稿、定时自动发布 (`scheduled`)、公开、不公开列表 (`unlisted`) 与 Argon2id 密码保护 (`protected`)。",
      "- **阅读体验**：1–3 列自由切换、影院模式 (`Films`)、365 天活跃热力图与每日归档 (`/daily/YYYY-MM-DD`)、以及历史 Slug 自动 301 重定向。",
      "",
      "## 2. 私人笔记工作台与数字花园",
      "",
      "- **知识成熟度**：笔记从 `Seedling`（幼苗）→ `Budding`（发芽）→ `Evergreen`（常青）演进，并支持借助 AI 一键升格为长文草稿。",
      "- **工作区能力**：独立 Space 分区、4 位客户端软 PIN 锁、表格与拖拽清单任务视图、日历/附件/回收站，以及剪贴板图片一键直传。",
      "- **双向知识图谱**：支持文章、笔记、摘录与书架条目互链，自动计算反向链接、悬停预览卡与快速阅读抽屉。",
      "",
      "## 3. 有据可查的 AI 与 Agent 原生 Web",
      "",
      "- **Ask anh.pw (`/ask`)**：基于已发布文章与公开笔记的语义检索问答（RAG），每条回答均附可点击溯源引用。",
      "- **Markdown 内容协商**：所有公开文章、摘录、笔记与系统页面均支持 `Accept: text/markdown` 或 `?format=md` 返回含 YAML Frontmatter 的纯 Markdown。",
      "- **机器发现与管理**：内置 `/llms.txt`、OpenAPI 3.1 规范、细粒度作用域 Bearer API、MCP 服务器，以及基于 `@ui-sdk/svelte/agent` 的 WebMCP 交互能力。",
      "",
      "## 4. Personal OS、POSSE 分发与自托管工艺",
      "",
      "- **个人操作系统**：`/now` 实时聚合 `#now` 笔记与在读书单；`/shelf` 管理书籍、论文、视频与播客并关联笔记。",
      "- **POSSE 与信任机制**：一键同步至 𝕏、Facebook、Zalo OA、LinkedIn；Telegram Bot 一键审核读者评论，累计 3 条通过自动升级为受信任读者。",
      "- **自托管技术栈**：Bun + Astro SSR + Svelte 5 + PostgreSQL + Drizzle ORM + Cloudflare R2 CDN + Keycloak 双端 OIDC + Caddy + Resvg 动态 OG 图。",
    ].join("\n")
  }
  return [
    "## 1. Unified Chronological Stream & 7 Native Formats",
    "",
    "- **7 Formats**: Short posts (`post`), long-form essays (`article`), quotes (`quote`), curated bookmarks (`link`), photography (`image`), code snippets (`code`), and videos (`video`).",
    "- **Flexible Publishing**: Drafts, auto-publishing schedules (`scheduled`), public, unlisted, and Argon2id password-protected (`protected`) entries.",
    "- **Workspace Navigation**: 1–3 column masonry & stream layouts, Cinema view (`Films`), 365-day activity heatmap (`/daily/YYYY-MM-DD`), and automatic 301 slug aliases.",
    "",
    "## 2. Private Notes Workspace & Digital Garden",
    "",
    "- **Knowledge Maturity**: Grow memos from `Seedling` → `Budding` → `Evergreen` and promote notes into full CMS article drafts with AI assistance.",
    "- **Full Workspace**: Isolated Spaces with client-side 4-digit soft PIN lock, drag-reorderable checklists & task table view, calendar & attachments views, soft-delete Recycle Bin, and instant clipboard image capture.",
    "- **Knowledge Graph**: Bidirectional `[[Knowledge Ref]]` links across posts, notes, quotes, and shelf items with hover cards, backlinks, and a Quick Reader Drawer.",
    "",
    "## 3. Grounded AI, RAG & Agent-First Web",
    "",
    "- **Ask anh.pw (`/ask`)**: Semantic RAG Q&A grounded strictly in published articles and public notes, with clickable source citations.",
    "- **Markdown Content Negotiation**: Every public post, quote, note, and system page serves clean YAML-frontmatter Markdown via `Accept: text/markdown` or `?format=md`.",
    "- **Agent Discovery & Control**: `/llms.txt`, scoped Bearer API with OpenAPI 3.1 (`/api/agent/openapi.json`), an MCP server, and WebMCP browser-agent hooks via `@ui-sdk/svelte/agent`.",
    "",
    "## 4. Personal OS, POSSE Syndication & Sovereign Stack",
    "",
    "- **Personal OS**: `/now` automatically surfaces `#now` notes and active reading; `/shelf` tracks books, papers, videos, podcasts, and courses linked directly to notes.",
    "- **POSSE & Reader Trust**: Cross-post with canonical links to 𝕏, Facebook, Zalo OA, and LinkedIn; 1-click Telegram Bot comment moderation that grants auto-approval after 3 approved comments.",
    "- **Self-Hosted Craft**: Bun, Astro SSR, Svelte 5 Runes, PostgreSQL + Drizzle ORM, Cloudflare R2 CDN, dual-client Keycloak OIDC, Caddy reverse proxy, trilingual `VI · EN · ZH` fallback engine, and dynamic Resvg OG cards.",
  ].join("\n")
}

export function defaultSitePageFields(pageKey: SitePageKey, locale: Locale): SitePageFields {
  switch (pageKey) {
    case "about":
      return {
        eyebrow: t(locale, "about.eyebrow"),
        title: t(locale, "about.title"),
        lede: t(locale, "about.lede"),
        body: aboutBody(locale),
      }
    case "now":
      return {
        eyebrow: locale === "vi" ? "Hiện tại" : locale === "zh" ? "此刻" : "Now",
        title:
          locale === "vi"
            ? "Mình đang làm gì lúc này"
            : locale === "zh"
              ? "我现在在专注什么"
              : "What I'm doing now",
        lede:
          locale === "vi"
            ? "Tổng quan ngắn về những việc mình đang xây dựng, đọc và suy ngẫm trong thời điểm hiện tại."
            : locale === "zh"
              ? "关于我现在正在构建、阅读和思考的内容快照。"
              : "A living snapshot of what I'm currently building, reading, and thinking about.",
        body:
          locale === "vi"
            ? "## Đang tập trung\n\nCập nhật trang này trong `/dash/pages/now/edit`, hoặc gắn thẻ `#now` cho các ghi chú công khai để chúng tự động hiển thị bên dưới."
            : locale === "zh"
              ? "## 当前专注\n\n可在 `/dash/pages/now/edit` 编辑此页面，或为公开笔记添加 `#now` 标签以自动显示在下方。"
              : "## Current Focus\n\nEdit this page in `/dash/pages/now/edit`, or tag public notes with `#now` to automatically surface them below.",
      }
    case "features":
      return {
        eyebrow:
          locale === "vi"
            ? "Kiến trúc hệ thống"
            : locale === "zh"
              ? "系统架构与能力"
              : "System Architecture",
        title:
          locale === "vi"
            ? "Giải phẫu một góc viết cá nhân"
            : locale === "zh"
              ? "个人数字工作台解剖图"
              : "Anatomy of a Personal Digital Desk",
        lede:
          locale === "vi"
            ? "anh.pw không chỉ là blog. Đây là không gian xuất bản đa định dạng, vườn tri thức kết nối, hệ thống ghi chú cá nhân và nền tảng sẵn sàng cho AI Agent."
            : locale === "zh"
              ? "anh.pw 不只是博客——它是多形态出版流、双向知识花园、私人笔记工作台，以及原生面向 AI Agent 设计的个人网络空间。"
              : "anh.pw is more than a blog — it is a multi-format publishing stream, connected digital garden, private notes workspace, and agent-native web platform.",
        body: featuresBody(locale),
      }
    case "affiliate":
      return {
        eyebrow: t(locale, "affiliate.eyebrow"),
        title: t(locale, "affiliate.title"),
        lede: t(locale, "affiliate.lede"),
        body: affiliateBody(locale),
      }
    case "legal":
      return {
        eyebrow: t(locale, "legal.eyebrow"),
        title: t(locale, "legal.title"),
        lede: t(locale, "legal.lede"),
        body: legalBody(locale),
      }
  }
}

export function backLinkKey(pageKey: SitePageKey): MessageKey {
  switch (pageKey) {
    case "about":
    case "now":
    case "features":
      return "about.back"
    case "affiliate":
      return "affiliate.back"
    case "legal":
      return "legal.back"
  }
}
